import json
import logging
import os
import sys
import uuid

import requests
from dotenv import load_dotenv

load_dotenv()
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
logger = logging.getLogger("traffic-sumo")


def _required_lanes() -> list[str]:
    lane_ids = [lane.strip() for lane in os.getenv("SUMO_LANES", "").split(",") if lane.strip()]
    if not lane_ids or len(lane_ids) != len(set(lane_ids)):
        raise RuntimeError("SUMO_LANES must contain unique, comma-separated lane IDs.")
    return lane_ids


def _load_phase_map(lane_ids: list[str]) -> dict[str, int]:
    raw = os.getenv("SUMO_PHASE_MAP", "")
    try:
        phase_map = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError("SUMO_PHASE_MAP must be a JSON object of lane IDs to phase indexes.") from exc
    if not isinstance(phase_map, dict):
        raise RuntimeError("SUMO_PHASE_MAP must be a JSON object of lane IDs to phase indexes.")

    unknown_lanes = set(phase_map) - set(lane_ids)
    if unknown_lanes:
        raise RuntimeError(
            f"SUMO_PHASE_MAP contains lanes not listed in SUMO_LANES: {', '.join(sorted(unknown_lanes))}."
        )

    parsed: dict[str, int] = {}
    for lane_id in lane_ids:
        try:
            raw_index = phase_map[lane_id]
            phase_index = int(raw_index)
        except (KeyError, TypeError, ValueError) as exc:
            raise RuntimeError(f"SUMO_PHASE_MAP needs a non-negative phase index for {lane_id}.") from exc
        if (
            isinstance(raw_index, bool)
            or phase_index < 0
            or phase_index != raw_index
        ):
            raise RuntimeError(f"SUMO_PHASE_MAP phase index for {lane_id} must be a non-negative integer.")
        parsed[lane_id] = phase_index
    if len(set(parsed.values())) != len(parsed):
        raise RuntimeError("Each SUMO lane must map to a distinct traffic-light phase.")
    return parsed


def _load_capacities(lane_ids: list[str]) -> dict[str, int]:
    try:
        default_capacity = int(os.getenv("SUMO_LANE_CAPACITY", "30"))
    except ValueError as exc:
        raise RuntimeError("SUMO_LANE_CAPACITY must be a positive integer.") from exc
    if default_capacity < 1:
        raise RuntimeError("SUMO_LANE_CAPACITY must be a positive integer.")
    capacities = {lane_id: default_capacity for lane_id in lane_ids}
    for entry in os.getenv("SUMO_LANE_CAPACITIES", "").split(","):
        if not entry.strip():
            continue
        try:
            lane_id, raw_capacity = entry.split("=", 1)
            capacity = int(raw_capacity)
        except ValueError as exc:
            raise RuntimeError("SUMO_LANE_CAPACITIES entries must use lane_id=positive_integer.") from exc
        lane_id = lane_id.strip()
        if lane_id not in capacities or capacity < 1:
            raise RuntimeError(f"Invalid SUMO_LANE_CAPACITIES entry for lane {lane_id!r}.")
        capacities[lane_id] = capacity
    return capacities


def _density_level(score: float) -> str:
    if score <= 25:
        return "LOW"
    if score <= 50:
        return "MEDIUM"
    if score <= 75:
        return "HIGH"
    return "CRITICAL"


def _traffic_payload(traci, lane_ids: list[str], capacities: dict[str, int], intersection_id: str) -> dict:
    lanes = []
    for lane_id in lane_ids:
        count = traci.lane.getLastStepVehicleNumber(lane_id)
        score = min(100.0, count / capacities[lane_id] * 100.0)
        lanes.append(
            {
                "lane_id": lane_id,
                "intersection_id": intersection_id,
                "vehicle_count": count,
                "capacity": capacities[lane_id],
                "density": round(score, 2),
                "density_level": _density_level(score),
                "emergency_detected": False,
                "emergency_confidence": 0.0,
            }
        )
    return {
        "source": "sumo",
        "simulation_time": traci.simulation.getTime(),
        "lanes": lanes,
    }


def _validate_signal_configuration(traci, lane_ids: list[str], tls_id: str, phase_map: dict[str, int]) -> None:
    if tls_id not in traci.trafficlight.getIDList():
        raise RuntimeError(f"SUMO traffic light {tls_id!r} is not present in the configured network.")
    program_id = traci.trafficlight.getProgram(tls_id)
    programs = traci.trafficlight.getAllProgramLogics(tls_id)
    program = next((item for item in programs if item.programID == program_id), None)
    if program is None:
        raise RuntimeError(f"Could not read the active SUMO program for traffic light {tls_id!r}.")
    for lane_id in lane_ids:
        if phase_map[lane_id] >= len(program.phases):
            raise RuntimeError(
                f"SUMO phase index {phase_map[lane_id]} for lane {lane_id!r} is outside "
                f"the active program ({len(program.phases)} phases)."
            )
        controlled_links = traci.trafficlight.getControlledLinks(tls_id)
        link_indexes = [
            index
            for index, links in enumerate(controlled_links)
            if any(link[0] == lane_id for link in links)
        ]
        if not link_indexes:
            raise RuntimeError(f"SUMO traffic light {tls_id!r} does not control lane {lane_id!r}.")
        phase_state = program.phases[phase_map[lane_id]].state
        if not any(phase_state[index] in {"G", "g"} for index in link_indexes):
            raise RuntimeError(
                f"Configured phase {phase_map[lane_id]} does not give lane {lane_id!r} a green signal."
            )


def _yellow_phase_index(traci, tls_id: str, lane_id: str) -> int:
    program_id = traci.trafficlight.getProgram(tls_id)
    program = next(
        (
            item
            for item in traci.trafficlight.getAllProgramLogics(tls_id)
            if item.programID == program_id
        ),
        None,
    )
    if program is None:
        raise RuntimeError(f"Could not read the active SUMO program for traffic light {tls_id!r}.")
    controlled_links = traci.trafficlight.getControlledLinks(tls_id)
    lane_indexes = [
        index
        for index, links in enumerate(controlled_links)
        if any(link[0] == lane_id for link in links)
    ]
    if not lane_indexes:
        raise RuntimeError(f"SUMO traffic light {tls_id!r} does not control lane {lane_id!r}.")
    for phase_index, phase in enumerate(program.phases):
        if all(index < len(phase.state) and phase.state[index] in {"y", "Y"} for index in lane_indexes):
            return phase_index
    raise RuntimeError(f"No yellow phase is configured for SUMO lane {lane_id!r}.")


def _apply_adaptive_signals(
    traci,
    lane_states: list[dict],
    intersection_id: str,
    tls_id: str,
    phase_map: dict[str, int],
    applied_lanes: dict[str, str],
) -> None:
    intersection_lanes = [
        lane for lane in lane_states if lane.get("intersection_id") == intersection_id
    ]
    unsupported_modes = {
        lane.get("control_mode")
        for lane in intersection_lanes
        if lane.get("control_mode") not in (None, "AI", "EMERGENCY")
    }
    if unsupported_modes:
        raise RuntimeError(
            "Adaptive simulation cannot include a manual override; "
            f"backend mode(s): {', '.join(sorted(unsupported_modes))}."
        )

    yellow_lanes = [
        lane for lane in intersection_lanes if lane.get("signal_state") == "YELLOW"
    ]
    green_lanes = [
        lane for lane in intersection_lanes if lane.get("signal_state") == "GREEN"
    ]
    if yellow_lanes:
        if len(yellow_lanes) != 1:
            raise RuntimeError(
                f"Expected exactly one transitioning lane at {intersection_id!r}; "
                f"received {len(yellow_lanes)}."
            )
        outgoing_lane = yellow_lanes[0]["lane_id"]
        target_lane = yellow_lanes[0].get("transition_to_lane_id")
        if target_lane not in phase_map:
            raise RuntimeError(
                f"Backend did not return a mapped target lane during transition at {intersection_id!r}."
            )
        transition_key = f"yellow:{outgoing_lane}:{target_lane}"
        if applied_lanes.get(tls_id) != transition_key:
            traci.trafficlight.setPhase(
                tls_id, _yellow_phase_index(traci, tls_id, outgoing_lane)
            )
            traci.trafficlight.setPhaseDuration(tls_id, 1_000_000)
            applied_lanes[tls_id] = transition_key
        return
    if len(green_lanes) != 1:
        raise RuntimeError(
            f"Expected exactly one AI-controlled GREEN lane at {intersection_id!r}; "
            f"received {len(green_lanes)}."
        )
    chosen = green_lanes[0]
    lane_id = chosen.get("lane_id")
    if lane_id not in phase_map:
        raise RuntimeError(f"No SUMO phase is configured for AI-selected lane {lane_id!r}.")
    try:
        green_seconds = int(chosen["green_time_seconds"])
    except (KeyError, TypeError, ValueError) as exc:
        raise RuntimeError(f"Backend returned invalid green timing for lane {lane_id!r}.") from exc
    if green_seconds < 1:
        raise RuntimeError(f"Backend returned non-positive green timing for lane {lane_id!r}.")

    if applied_lanes.get(tls_id) != lane_id:
        traci.trafficlight.setPhase(tls_id, phase_map[lane_id])
        traci.trafficlight.setPhaseDuration(tls_id, green_seconds)
        applied_lanes[tls_id] = lane_id


def _run_scenario(
    traci,
    binary: str,
    config_file: str,
    mode: str,
    lane_ids: list[str],
    capacities: dict[str, int],
    intersection_id: str,
    api_url: str,
    session: requests.Session,
    tls_id: str,
    phase_map: dict[str, int],
    seed: int,
    simulation_id: str,
) -> dict[str, float | int]:
    output_prefix = "baseline-" if mode == "fixed-time" else "adaptive-"
    traci.start([binary, "-c", config_file, "--seed", str(seed), "--output-prefix", output_prefix])
    logger.info("Started %s SUMO scenario with seed %d.", mode, seed)
    try:
        if mode == "ai-adaptive":
            _validate_signal_configuration(traci, lane_ids, tls_id, phase_map)

        departed: set[str] = set()
        completed = 0
        waiting_seconds = 0.0
        queue_length_total = 0
        queue_samples = 0
        previous_waiting: dict[str, float] = {}
        elapsed = 0.0
        last_update = float("-inf")
        update_interval = max(0.2, float(os.getenv("UPDATE_INTERVAL_SECONDS", "1")))
        applied_lanes: dict[str, str] = {}

        while traci.simulation.getMinExpectedNumber() > 0:
            traci.simulationStep()
            elapsed = float(traci.simulation.getTime())
            departed.update(traci.simulation.getDepartedIDList())
            completed += len(traci.simulation.getArrivedIDList())
            queue_length_total += sum(
                traci.lane.getLastStepHaltingNumber(lane_id) for lane_id in lane_ids
            )
            queue_samples += len(lane_ids)

            for vehicle_id in traci.vehicle.getIDList():
                waiting = max(0.0, float(traci.vehicle.getWaitingTime(vehicle_id)))
                previous = previous_waiting.get(vehicle_id, 0.0)
                waiting_seconds += max(0.0, waiting - previous)
                previous_waiting[vehicle_id] = waiting

            if mode == "ai-adaptive" and elapsed - last_update >= update_interval:
                response = session.post(
                    api_url,
                    json=_traffic_payload(traci, lane_ids, capacities, intersection_id),
                    timeout=(3, 8),
                )
                response.raise_for_status()
                result = response.json()
                lane_states = result.get("lanes") if isinstance(result, dict) else None
                if not isinstance(lane_states, list):
                    raise RuntimeError("Traffic API response does not contain a lanes array.")
                _apply_adaptive_signals(
                    traci, lane_states, intersection_id, tls_id, phase_map, applied_lanes
                )
                last_update = elapsed

        average_wait = waiting_seconds / len(departed) if departed else 0.0
        throughput = completed / elapsed * 60.0 if elapsed > 0 else 0.0
        metrics: dict[str, float | int] = {
            "simulation_seconds": round(elapsed, 2),
            "vehicles_departed": len(departed),
            "vehicles_completed": completed,
            "average_wait_seconds_per_vehicle": round(average_wait, 3),
            "average_queue_length_vehicles": round(
                queue_length_total / queue_samples if queue_samples else 0.0, 3
            ),
            "throughput_vehicles_per_minute": round(throughput, 3),
        }
        response = session.post(
            api_url.rsplit("/", 1)[0] + "/simulation-metrics",
            json={
                "simulation_id": simulation_id,
                "scenario": mode,
                "seed": seed,
                "intersection_id": intersection_id,
                "metrics": metrics,
            },
            timeout=(3, 8),
        )
        response.raise_for_status()
        logger.info("%s metrics: %s", mode, json.dumps(metrics, sort_keys=True))
        return metrics
    finally:
        traci.close()
        logger.info("Closed %s SUMO scenario.", mode)


def run() -> None:
    try:
        import sumolib
        import traci
    except ImportError as exc:
        raise RuntimeError(
            "SUMO Python tools are unavailable. Install SUMO and configure SUMO_HOME."
        ) from exc

    config_file = os.getenv("SUMO_CONFIG")
    if not config_file:
        raise RuntimeError("SUMO_CONFIG is required.")
    lane_ids = _required_lanes()
    capacities = _load_capacities(lane_ids)
    api_key = os.getenv("TRAFFIC_API_KEY", "")
    if not api_key:
        raise RuntimeError("TRAFFIC_API_KEY is required to post traffic updates.")

    tls_id = os.getenv("SUMO_TLS_ID", "")
    if not tls_id:
        raise RuntimeError("SUMO_TLS_ID must identify the intersection traffic light.")
    phase_map = _load_phase_map(lane_ids)
    intersection_id = os.getenv("SUMO_INTERSECTION_ID", "sumo-intersection")
    api_url = os.getenv("TRAFFIC_API_URL", "http://127.0.0.1:5000/api/traffic-update")
    try:
        seed = int(os.getenv("SUMO_SEED", "42"))
    except ValueError as exc:
        raise RuntimeError("SUMO_SEED must be an integer.") from exc

    binary = sumolib.checkBinary(os.getenv("SUMO_BINARY", "sumo"))
    session = requests.Session()
    session.headers.update({"X-API-Key": api_key, "Content-Type": "application/json"})
    simulation_id = str(uuid.uuid4())
    try:
        fixed_metrics = _run_scenario(
            traci,
            binary,
            config_file,
            "fixed-time",
            lane_ids,
            capacities,
            intersection_id,
            api_url,
            session,
            tls_id,
            phase_map,
            seed,
            simulation_id,
        )
        adaptive_metrics = _run_scenario(
            traci,
            binary,
            config_file,
            "ai-adaptive",
            lane_ids,
            capacities,
            intersection_id,
            api_url,
            session,
            tls_id,
            phase_map,
            seed,
            simulation_id,
        )
    finally:
        session.close()

    comparison = {
        "fixed_time_baseline": fixed_metrics,
        "ai_adaptive": adaptive_metrics,
        "change": {
            "average_wait_seconds_per_vehicle": round(
                adaptive_metrics["average_wait_seconds_per_vehicle"]
                - fixed_metrics["average_wait_seconds_per_vehicle"],
                3,
            ),
            "throughput_vehicles_per_minute": round(
                adaptive_metrics["throughput_vehicles_per_minute"]
                - fixed_metrics["throughput_vehicles_per_minute"],
                3,
            ),
        },
    }
    logger.info("SUMO comparison: %s", json.dumps(comparison, sort_keys=True))


if __name__ == "__main__":
    try:
        run()
    except KeyboardInterrupt:
        logger.info("SUMO comparison stopped.")
    except Exception:
        logger.exception("SUMO comparison failed")
        sys.exit(1)
