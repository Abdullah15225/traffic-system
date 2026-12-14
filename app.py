import hmac
import json
import logging
import math
import os
import re
import threading
import uuid
from pathlib import Path
import time
from datetime import timedelta
from typing import Any

import subprocess
import sys
import psutil
import pymysql
from dotenv import load_dotenv
from flask import Flask, jsonify, request, Response
from flask_cors import CORS
from flask_jwt_extended import (
    JWTManager,
    create_access_token,
    get_jwt,
    jwt_required,
)
from flask_socketio import SocketIO, emit
from werkzeug.security import check_password_hash, generate_password_hash
from dispatch_integration import (
    APPROACH_DIRECTIONS,
    mqtt_status,
    start_mqtt_dispatch_listener,
    validate_dispatch_event,
)
from signal_controller import create_controller_adapter

load_dotenv()

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
logger = logging.getLogger("traffic-control")

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.environ.get("JWT_SECRET_KEY", "")
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(
    minutes=int(os.getenv("JWT_ACCESS_TOKEN_MINUTES", "60"))
)
jwt = JWTManager(app)

allowed_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]
CORS(app, resources={r"/api/*": {"origins": allowed_origins}})
socketio = SocketIO(app, cors_allowed_origins=allowed_origins, async_mode="threading")

MIN_TIME = int(os.getenv("MIN_GREEN_SECONDS", "10"))
MAX_TIME = int(os.getenv("MAX_GREEN_SECONDS", "60"))
YELLOW_TIME = 3
MANUAL_OVERRIDE_SECONDS = max(1, int(os.getenv("MANUAL_OVERRIDE_SECONDS", "300")))
FIXED_GREEN_SECONDS = max(1, int(os.getenv("FIXED_GREEN_SECONDS", "30")))
TRAFFIC_STALE_SECONDS = max(1, int(os.getenv("TRAFFIC_STALE_SECONDS", "5")))
API_KEY = os.getenv("TRAFFIC_API_KEY", "")
EMERGENCY_SIMULATION_ENABLED = os.getenv("ENABLE_EMERGENCY_SIMULATION", "false").strip().lower() in {
    "1",
    "true",
    "yes",
}
DISPATCH_WEBHOOK_SECRET = os.getenv("DISPATCH_WEBHOOK_SECRET", "")
signal_controller_adapter = create_controller_adapter(
    os.getenv("SIGNAL_CONTROLLER_PROVIDER", "simulator"),
    os.getenv("NTCIP_HOST", ""),
)
dispatch_mqtt_client = None
state_lock = threading.RLock()
traffic_state: dict[str, dict[str, Any]] = {}
intersection_runtime: dict[str, dict[str, Any]] = {}
manual_overrides: dict[str, dict[str, Any]] = {}
emergency_lanes: dict[str, set[str]] = {}
traffic_last_update: dict[str, float] = {}
system_alerts: list[dict[str, Any]] = []
source_states: dict[str, dict[str, Any]] = {}
low_confidence_lanes: set[str] = set()
registered_lanes_loaded = False
last_lane_load_attempt = 0.0
signal_thread_started = False
latest_camera_frames: dict[str, bytes] = {}
latest_camera_timestamps: dict[str, float] = {}
latest_camera_frame: bytes | None = None
latest_camera_timestamp: float = 0.0
camera_frame_condition = threading.Condition()
current_camera_source = os.getenv("CAMERA_SOURCE", "0")
vision_process_pid: int | None = None
registered_cameras: list[dict[str, Any]] = []
analytics_overview_cache: tuple[float, dict[str, Any]] | None = None
analytics_overview_cache_lock = threading.Lock()
ANALYTICS_OVERVIEW_CACHE_SECONDS = 60

camera_aliases = {
    "cam-north": "northbound",
    "cam-south": "southbound",
    "cam-east": "eastbound",
    "cam-west": "westbound",
    "northbound": "cam-north",
    "southbound": "cam-south",
    "eastbound": "cam-east",
    "westbound": "cam-west",
}


def _required_environment() -> None:
    missing = [
        name
        for name in ("JWT_SECRET_KEY", "TRAFFIC_API_KEY", "DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME")
        if not os.getenv(name)
    ]
    if missing:
        raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")
    if MIN_TIME < 1 or MAX_TIME < MIN_TIME or MAX_TIME > 65535:
        raise RuntimeError("Green timing requires 1 <= MIN_GREEN_SECONDS <= MAX_GREEN_SECONDS <= 65535.")


def db_connection():
    return pymysql.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", ""),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "traffic_control_db"),
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=5,
        read_timeout=10,
        write_timeout=10,
        autocommit=False,
    )


def density_level(score: float) -> str:
    if score <= 25:
        return "LOW"
    if score <= 50:
        return "MEDIUM"
    if score <= 75:
        return "HIGH"
    return "CRITICAL"


def green_duration(score: float, minimum: int = MIN_TIME, maximum: int = MAX_TIME) -> int:
    return round(minimum + (score / 100.0) * (maximum - minimum))


def _snapshot_locked() -> dict[str, Any]:
    now = time.time()
    return {
        "lanes": [dict(lane) for lane in traffic_state.values()],
        "updated_at": now,
        "fallback_active": any(
            runtime.get("fallback_active", False)
            or now - traffic_last_update.get(intersection_id, 0) > TRAFFIC_STALE_SECONDS
            for intersection_id, runtime in intersection_runtime.items()
        ),
        "sources": [dict(source) for source in source_states.values()],
        "cameras": [dict(c) for c in registered_cameras],
        "alerts": [dict(alert) for alert in system_alerts],
    }


def _record_system_alert(
    alert_type: str,
    severity: str,
    message: str,
    intersection_id: str | None = None,
) -> dict[str, Any]:
    alert = {
        "alert_id": f"{alert_type}:{intersection_id or 'system'}:{time.time_ns()}",
        "alert_type": alert_type,
        "severity": severity,
        "message": message,
        "intersection_id": intersection_id,
        "created_at": time.time(),
    }
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO system_alert_log
                  (intersection_id, alert_type, severity, message)
                VALUES (%s, %s, %s, %s)
                """,
                (intersection_id, alert_type, severity, message[:1000]),
            )
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to persist system alert %s", alert_type)
    finally:
        if connection is not None:
            connection.close()
    with state_lock:
        system_alerts.append(alert)
        del system_alerts[:-100]
    socketio.emit("system_alert", alert)
    return alert


def _load_registered_lanes() -> None:
    global registered_lanes_loaded
    connection = db_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT lane.lane_id, lane.intersection_id, lane.capacity,
                       lane.min_green_seconds, lane.max_green_seconds
                FROM lane
                INNER JOIN intersection
                  ON intersection.intersection_id = lane.intersection_id
                """
            )
            rows = cursor.fetchall()
    finally:
        connection.close()

    with state_lock:
        for row in rows:
            lane_id = row["lane_id"]
            intersection_id = row["intersection_id"]
            traffic_state.setdefault(
                lane_id,
                {
                    "lane_id": lane_id,
                    "intersection_id": intersection_id,
                    "vehicle_count": 0,
                    "capacity": row["capacity"],
                    "density": 0.0,
                    "density_level": "LOW",
                    "ai_confidence": None,
                    "low_ai_confidence": False,
                    "emergency_detected": False,
                    "emergency_confidence": 0.0,
                    "emergency_class": "unknown",
                    "green_time_seconds": green_duration(
                        0, row["min_green_seconds"], row["max_green_seconds"]
                    ),
                    "signal_state": "RED",
                    "control_mode": "AI",
                },
            )
            traffic_last_update.setdefault(intersection_id, 0.0)
        registered_lanes_loaded = bool(rows)
    try:
        _load_registered_cameras()
    except Exception:
        pass


def _load_registered_cameras() -> None:
    global registered_cameras
    connection = db_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT camera_id, lane_id, source_uri, is_active, created_at
                FROM camera
                ORDER BY camera_id
                """
            )
            rows = cursor.fetchall()
            for r in rows:
                if "created_at" in r and hasattr(r["created_at"], "isoformat"):
                    r["created_at"] = r["created_at"].isoformat()
            registered_cameras = list(rows)
    finally:
        connection.close()


def _resolve_system_alert(alert_type: str, intersection_id: str | None = None) -> None:
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                UPDATE system_alert_log
                SET resolved_at = CURRENT_TIMESTAMP
                WHERE alert_type = %s AND resolved_at IS NULL
                  AND ((intersection_id IS NULL AND %s IS NULL) OR intersection_id = %s)
                """,
                (alert_type, intersection_id, intersection_id),
            )
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to resolve system alert %s", alert_type)
    finally:
        if connection is not None:
            connection.close()
    with state_lock:
        resolved = [
            alert
            for alert in system_alerts
            if alert["alert_type"] == alert_type
            and alert.get("intersection_id") == intersection_id
        ]
        system_alerts[:] = [
            alert for alert in system_alerts
            if alert["alert_type"] != alert_type
            or alert.get("intersection_id") != intersection_id
        ]
    for alert in resolved:
        socketio.emit("system_alert_resolved", {"alert_id": alert["alert_id"]})


def _choose_lane(intersection_id: str, lanes: list[dict[str, Any]]) -> dict[str, Any] | None:
    if not lanes:
        return None
    previous = intersection_runtime.get(intersection_id, {}).get("lane_id")
    ordered = sorted(lanes, key=lambda lane: (-lane["density"], lane["lane_id"]))
    highest_score = ordered[0]["density"]
    tied = [lane for lane in ordered if lane["density"] == highest_score]
    if len(tied) > 1 and previous:
        for index, lane in enumerate(tied):
            if lane["lane_id"] == previous:
                return tied[(index + 1) % len(tied)]
    return ordered[0]


def _apply_signals_locked(intersection_id: str, now: float) -> None:
    lanes = [
        lane
        for lane in traffic_state.values()
        if lane["intersection_id"] == intersection_id
    ]
    if not lanes:
        return

    runtime = intersection_runtime.setdefault(intersection_id, {})
    emergency = [lane for lane in lanes if lane["emergency_detected"]]
    previous_emergency = emergency_lanes.get(intersection_id, set())
    current_emergency = {lane["lane_id"] for lane in emergency}
    desired_mode = "AI"
    desired_lane: dict[str, Any] | None = None
    desired_state = "GREEN"
    source_statuses = [
        source["status"]
        for source in source_states.values()
        if source["intersection_id"] == intersection_id
    ]
    source_offline = bool(source_statuses) and all(
        status == "offline" for status in source_statuses
    )
    fallback = (
        now - traffic_last_update.get(intersection_id, 0) > TRAFFIC_STALE_SECONDS
        or source_offline
    )
    override = manual_overrides.get(intersection_id)

    if emergency:
        desired_lane = max(
            emergency,
            key=lambda lane: (lane["emergency_confidence"], lane["lane_id"]),
        )
        desired_mode = "EMERGENCY"
        if current_emergency != previous_emergency:
            if current_emergency:
                if manual_overrides.pop(intersection_id, None) is not None:
                    _resolve_system_alert("MANUAL_OVERRIDE", intersection_id)
                lane_id = desired_lane["lane_id"]
                message = f"Emergency vehicle detected on lane {lane_id}."
                socketio.emit(
                    "emergency_alert",
                    {
                        "intersection_id": intersection_id,
                        "lane_id": lane_id,
                        "message": message,
                        "occurred_at": now,
                    },
                )
                _record_system_alert("EMERGENCY_PRIORITY", "CRITICAL", message, intersection_id)
            else:
                _resolve_system_alert("EMERGENCY_PRIORITY", intersection_id)
        emergency_lanes[intersection_id] = current_emergency
    else:
        emergency_lanes[intersection_id] = set()
        if override and now >= float(override["expires_at"]):
            manual_overrides.pop(intersection_id, None)
            override = None
            _resolve_system_alert("MANUAL_OVERRIDE", intersection_id)
        if override:
            desired_lane = next(
                (lane for lane in lanes if lane["lane_id"] == override["lane_id"]),
                None,
            )
            desired_state = override["signal_state"]
            desired_mode = "MANUAL"
            if desired_lane is None:
                manual_overrides.pop(intersection_id, None)
                override = None
        if desired_lane is None and fallback:
            desired_mode = "AI"
            runtime["fallback_active"] = True
            ordered = sorted(lanes, key=lambda lane: lane["lane_id"])
            current_index = next(
                (
                    index
                    for index, lane in enumerate(ordered)
                    if lane["lane_id"] == runtime.get("lane_id")
                ),
                -1,
            )
            if (
                runtime.get("mode") == "FALLBACK"
                and now < runtime.get("until", 0)
                and current_index >= 0
            ):
                desired_lane = ordered[current_index]
            else:
                desired_lane = ordered[(current_index + 1) % len(ordered)]
            if not runtime.get("fallback_alerted"):
                runtime["fallback_alerted"] = True
                _record_system_alert(
                    "TRAFFIC_SOURCE_STALE",
                    "HIGH",
                    f"Traffic source is stale at intersection {intersection_id}; fixed-time fallback is active.",
                    intersection_id,
                )
        elif desired_lane is None:
            runtime["fallback_active"] = False
            runtime["fallback_alerted"] = False
            desired_lane = _choose_lane(intersection_id, lanes)
            if runtime.get("mode") == "FALLBACK":
                _resolve_system_alert("TRAFFIC_SOURCE_STALE", intersection_id)
            if (
                desired_lane is not None
                and runtime.get("mode") == "AI"
                and runtime.get("lane_id") == desired_lane["lane_id"]
                and now < runtime.get("until", 0)
            ):
                desired_lane = next(
                    (lane for lane in lanes if lane["lane_id"] == runtime["lane_id"]),
                    desired_lane,
                )

    transition_until = runtime.get("transition_until")
    if (
        transition_until is not None
        and not emergency
        and not override
        and runtime.get("transition_mode") == desired_mode
    ):
        transition_target = runtime.get("transition_to_lane_id")
        desired_lane = next(
            (lane for lane in lanes if lane["lane_id"] == transition_target),
            None,
        )
        desired_state = runtime.get("transition_to_state", "GREEN")

    if transition_until is not None:
        runtime["transition_to_lane_id"] = desired_lane["lane_id"] if desired_lane else None
        runtime["transition_to_state"] = desired_state
        runtime["transition_mode"] = desired_mode
        if now < transition_until:
            for lane in lanes:
                lane["signal_state"] = (
                    "YELLOW" if lane["lane_id"] == runtime.get("transition_from_lane_id") else "RED"
                )
                lane["control_mode"] = desired_mode
                lane["transition_to_lane_id"] = runtime["transition_to_lane_id"]
            return
        runtime.pop("transition_until", None)
        runtime.pop("transition_from_lane_id", None)
        runtime.pop("transition_to_lane_id", None)
        runtime.pop("transition_to_state", None)
        runtime.pop("transition_mode", None)
        if desired_lane is not None:
            runtime["lane_id"] = desired_lane["lane_id"]
            runtime["mode"] = (
                "FALLBACK"
                if runtime.get("fallback_active") and desired_mode == "AI"
                else desired_mode
            )
            duration = (
                FIXED_GREEN_SECONDS
                if runtime.get("fallback_active") and desired_mode == "AI"
                else desired_lane["green_time_seconds"]
            )
            runtime["until"] = (
                float(manual_overrides[intersection_id]["expires_at"])
                if desired_mode == "MANUAL" and desired_state == "GREEN"
                else now + duration
            )

    active_green = next((lane for lane in lanes if lane["signal_state"] == "GREEN"), None)
    target_changed = (
        active_green is not None
        and (
            desired_lane is None
            or desired_state != "GREEN"
            or active_green["lane_id"] != desired_lane["lane_id"]
        )
    )
    if target_changed:
        runtime["transition_from_lane_id"] = active_green["lane_id"]
        runtime["transition_to_lane_id"] = desired_lane["lane_id"] if desired_lane else None
        runtime["transition_to_state"] = desired_state
        runtime["transition_mode"] = desired_mode
        runtime["transition_until"] = now + YELLOW_TIME
        for lane in lanes:
            lane["signal_state"] = "YELLOW" if lane is active_green else "RED"
            lane["control_mode"] = desired_mode
            lane["transition_to_lane_id"] = runtime["transition_to_lane_id"]
        return

    for lane in lanes:
        lane["signal_state"] = (
            desired_state if lane is desired_lane else "RED"
        ) if desired_lane is not None else "RED"
        lane["control_mode"] = desired_mode
        lane.pop("transition_to_lane_id", None)

    if desired_lane is not None and not runtime.get("transition_until"):
        runtime["lane_id"] = desired_lane["lane_id"]
        runtime["mode"] = (
            "FALLBACK"
            if runtime.get("fallback_active") and desired_mode == "AI"
            else desired_mode
        )
        if desired_mode == "MANUAL" and desired_state == "GREEN":
            runtime["until"] = float(manual_overrides[intersection_id]["expires_at"])
        elif desired_mode == "EMERGENCY":
            runtime["until"] = now + desired_lane["green_time_seconds"]
        elif runtime.get("fallback_active") and desired_mode == "AI":
            runtime["until"] = now + FIXED_GREEN_SECONDS
        elif now >= runtime.get("until", 0):
            runtime["mode"] = desired_mode
            runtime["until"] = now + desired_lane["green_time_seconds"]


def _advance_signals() -> None:
    global last_lane_load_attempt
    while True:
        changed_lanes: list[dict[str, Any]] = []
        with state_lock:
            now = time.time()
            should_load_lanes = (
                not registered_lanes_loaded
                and now - last_lane_load_attempt >= 30
            )
            if should_load_lanes:
                last_lane_load_attempt = now
            previous_states = {
                lane_id: (lane["signal_state"], lane["control_mode"])
                for lane_id, lane in traffic_state.items()
            }
        if should_load_lanes:
            try:
                _load_registered_lanes()
            except pymysql.MySQLError:
                logger.exception("Unable to load registered lanes for fixed-time fallback")

        with state_lock:
            now = time.time()
            for intersection_id in {
                lane["intersection_id"] for lane in traffic_state.values()
            }:
                _apply_signals_locked(intersection_id, now)
            changed_lanes = [
                dict(lane)
                for lane_id, lane in traffic_state.items()
                if previous_states.get(lane_id) != (lane["signal_state"], lane["control_mode"])
            ]
            snapshot = _snapshot_locked()
        if changed_lanes:
            _persist_signal_changes(changed_lanes)
        socketio.emit("traffic_data_stream", snapshot)
        socketio.sleep(1)


def _persist_signal_changes(lanes: list[dict[str, Any]], changed_by: int | None = None) -> None:
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            for lane in lanes:
                cursor.execute(
                    """
                    INSERT INTO signal_control_log
                      (lane_id, signal_state, green_time_seconds, control_mode, changed_by)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        lane["lane_id"],
                        lane["signal_state"],
                        lane["green_time_seconds"],
                        lane["control_mode"],
                        changed_by,
                    ),
                )
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to persist signal state changes")
    finally:
        if connection is not None:
            connection.close()


def _persist_manual_control(lanes: list[dict[str, Any]], changed_by: int) -> None:
    connection = db_connection()
    try:
        with connection.cursor() as cursor:
            for lane in lanes:
                cursor.execute(
                    """
                    INSERT INTO signal_control_log
                      (lane_id, signal_state, green_time_seconds, control_mode, changed_by)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        lane["lane_id"],
                        lane["signal_state"],
                        lane["green_time_seconds"],
                        lane["control_mode"],
                        changed_by,
                    ),
                )
        connection.commit()
    except pymysql.MySQLError:
        connection.rollback()
        logger.exception("Unable to persist manual signal control")
        raise
    finally:
        connection.close()


def _persist_traffic(updated: list[dict[str, Any]], changed_by: int | None = None) -> None:
    connection = db_connection()
    try:
        with connection.cursor() as cursor:
            for lane in updated:
                cursor.execute(
                    """
                    INSERT INTO traffic_density
                      (lane_id, vehicle_count, density_score, density_level, emergency_detected)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        lane["lane_id"],
                        lane["vehicle_count"],
                        lane["density"],
                        lane["density_level"],
                        lane["emergency_detected"],
                    ),
                )
                for detection in lane.get("detections", []):
                    cursor.execute(
                        """
                        INSERT INTO vehicle_detection_log
                          (lane_id, vehicle_class, confidence)
                        VALUES (%s, %s, %s)
                        """,
                        (
                            lane["lane_id"],
                            detection["vehicle_class"],
                            detection["confidence"],
                        ),
                    )
                if lane["emergency_detected"]:
                    cursor.execute(
                        """
                        SELECT emergency_log_id FROM emergency_vehicle_log
                        WHERE lane_id = %s AND cleared_at IS NULL
                        LIMIT 1
                        """,
                        (lane["lane_id"],),
                    )
                    if cursor.fetchone() is None:
                        cursor.execute(
                            """
                            INSERT INTO emergency_vehicle_log
                              (lane_id, vehicle_class, confidence)
                            VALUES (%s, %s, %s)
                            """,
                            (
                                lane["lane_id"],
                                lane.get("emergency_class", "unknown"),
                                lane["emergency_confidence"],
                            ),
                        )

            for lane in updated:
                cursor.execute(
                    """
                    INSERT INTO signal_control_log
                      (lane_id, signal_state, green_time_seconds, control_mode, changed_by)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (
                        lane["lane_id"],
                        lane["signal_state"],
                        lane["green_time_seconds"],
                        lane["control_mode"],
                        changed_by,
                    ),
                )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _authorized_traffic_source() -> bool:
    supplied = request.headers.get("X-API-Key", "")
    return bool(API_KEY) and hmac.compare_digest(supplied, API_KEY)


def _validate_traffic_payload(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, dict) or not isinstance(payload.get("lanes"), list):
        raise ValueError("Request body must contain a lanes array.")
    if not payload["lanes"] or len(payload["lanes"]) > 500:
        raise ValueError("lanes must contain between 1 and 500 entries.")

    updated = []
    seen = set()
    total_detections = 0
    emergency_classes = {"ambulance", "police", "fire_engine"}
    vehicle_classes = {"car", "bus", "truck", "motorcycle"} | emergency_classes
    for item in payload["lanes"]:
        if not isinstance(item, dict):
            raise ValueError("Each lane must be an object.")
        lane_id = str(item.get("lane_id", "")).strip()
        intersection_id = str(item.get("intersection_id", "")).strip()
        if not lane_id or not intersection_id or len(lane_id) > 100 or len(intersection_id) > 80:
            raise ValueError("Each lane requires valid lane_id and intersection_id values.")
        if lane_id in seen:
            raise ValueError(f"Duplicate lane_id: {lane_id}")
        seen.add(lane_id)
        try:
            count = item["vehicle_count"]
            capacity = item["capacity"]
            min_green = item.get("min_green_seconds", MIN_TIME)
            max_green = item.get("max_green_seconds", MAX_TIME)
            confidence = item.get("emergency_confidence", 0)
            ai_confidence = item.get("ai_confidence")
            if any(
                isinstance(value, bool) or not isinstance(value, int)
                for value in (count, capacity, min_green, max_green)
            ):
                raise TypeError("integer value required")
            if any(
                isinstance(value, bool) or not isinstance(value, (int, float))
                for value in (confidence, ai_confidence)
                if value is not None
            ):
                raise TypeError("numeric confidence required")
            confidence = float(confidence)
            ai_confidence = float(ai_confidence) if ai_confidence is not None else None
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Invalid numeric values for lane {lane_id}.") from exc
        if (
            count < 0
            or count > 65535
            or capacity <= 0
            or capacity > 65535
            or min_green < 1
            or max_green < min_green
            or max_green > 65535
        ):
            raise ValueError(f"Invalid count, capacity, or green-time range for lane {lane_id}.")
        if not math.isfinite(confidence) or not 0 <= confidence <= 1:
            raise ValueError(f"Invalid emergency confidence for lane {lane_id}.")
        if ai_confidence is not None and (
            not math.isfinite(ai_confidence) or not 0 <= ai_confidence <= 1
        ):
            raise ValueError(f"Invalid AI confidence for lane {lane_id}.")
        emergency_detected = item.get("emergency_detected", False)
        if not isinstance(emergency_detected, bool):
            raise ValueError(f"emergency_detected must be a boolean for lane {lane_id}.")
        emergency_class = str(item.get("emergency_class", "unknown")).strip().lower().replace(" ", "_")
        if emergency_detected and emergency_class not in emergency_classes:
            raise ValueError(f"Unrecognized emergency vehicle class for lane {lane_id}.")
        raw_detections = item.get("detections", [])
        if not isinstance(raw_detections, list):
            raise ValueError(f"detections must be an array for lane {lane_id}.")
        if len(raw_detections) > 1000:
            raise ValueError(f"Too many detections for lane {lane_id}.")
        total_detections += len(raw_detections)
        if total_detections > 5000:
            raise ValueError("Request contains too many vehicle detections.")
        detections = []
        for detection in raw_detections:
            if not isinstance(detection, dict):
                raise ValueError(f"Each detection must be an object for lane {lane_id}.")
            vehicle_class = (
                str(detection.get("vehicle_class", "")).strip().lower().replace(" ", "_")
            )
            detection_confidence = detection.get("confidence")
            if (
                vehicle_class not in vehicle_classes
                or isinstance(detection_confidence, bool)
                or not isinstance(detection_confidence, (int, float))
                or not math.isfinite(detection_confidence)
                or not 0 <= detection_confidence <= 1
            ):
                raise ValueError(f"Invalid vehicle detection for lane {lane_id}.")
            detections.append(
                {
                    "vehicle_class": vehicle_class,
                    "confidence": float(detection_confidence),
                }
            )
        if "detections" in item and len(detections) != count:
            raise ValueError(
                f"Detection count does not match vehicle_count for lane {lane_id}."
            )

        score = min(100.0, count / capacity * 100.0)
        is_emergency = emergency_detected and confidence >= 0.75
        updated.append(
            {
                "lane_id": lane_id,
                "intersection_id": intersection_id,
                "vehicle_count": count,
                "capacity": capacity,
                "density": round(score, 2),
                "density_level": density_level(score),
                "ai_confidence": ai_confidence,
                "low_ai_confidence": (
                    ai_confidence is not None and 0 < ai_confidence < 0.75
                ),
                "emergency_detected": is_emergency,
                "emergency_confidence": confidence if is_emergency else 0.0,
                "emergency_class": emergency_class[:80],
                "detections": detections,
                "green_time_seconds": green_duration(score, min_green, max_green),
                "signal_state": "RED",
                "control_mode": "AI",
            }
        )
    return updated


@app.get("/api/health")
def health():
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return jsonify({"status": "ok", "database": "ok"})
    except pymysql.MySQLError:
        logger.exception("Health check failed because MySQL is unavailable")
        return jsonify({"status": "degraded", "database": "unavailable"}), 503
    finally:
        if connection is not None:
            connection.close()


@app.post("/api/register")
def register_account():
    payload = request.get_json(silent=True) or {}
    username = str(payload.get("username", "")).strip()
    password = payload.get("password", "")
    role = str(payload.get("role", "WARDEN")).upper()

    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,80}", username):
        return jsonify({"error": "Username must be 3-80 characters using letters, numbers, dots, underscores, or hyphens."}), 400
    if not isinstance(password, str) or len(password) < 12:
        return jsonify({"error": "Password must be at least 12 characters."}), 400
    if role != "WARDEN":
        return jsonify({"error": "Public account creation is restricted to the WARDEN role. Contact an administrator for ADMIN access."}), 403

    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute("SELECT user_id FROM `user` WHERE username = %s LIMIT 1", (username,))
            if cursor.fetchone() is not None:
                return jsonify({"error": "That username is already registered."}), 409
            cursor.execute(
                "INSERT INTO `user` (username, password_hash, role) VALUES (%s, %s, %s)",
                (username, generate_password_hash(password), role),
            )
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to create account")
        return jsonify({"error": "Account creation could not be completed."}), 503
    finally:
        if connection is not None:
            connection.close()

    return jsonify({"status": "created", "user": {"username": username, "role": role}}), 201


@app.post("/api/password-recovery-request")
def password_recovery_request():
    payload = request.get_json(silent=True) or {}
    username = str(payload.get("username", "")).strip()

    if re.fullmatch(r"[A-Za-z0-9_.-]{3,80}", username):
        connection = None
        try:
            connection = db_connection()
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT user_id, role FROM `user` WHERE username = %s AND is_active = TRUE LIMIT 1",
                    (username,),
                )
                user = cursor.fetchone()
            if user is not None:
                _record_system_alert(
                    "PASSWORD_RECOVERY_REQUEST",
                    "MEDIUM",
                    f"Password recovery requested for Warden account '{username}'. Administrator reset is required.",
                    None,
                )
        except pymysql.MySQLError:
            logger.exception("Unable to process password recovery request")
        finally:
            if connection is not None:
                connection.close()

    return jsonify({
        "status": "received",
        "message": "If that account exists, an administrator-assisted recovery request has been recorded."
    }), 200


@app.post("/api/reset-password")
@jwt_required()
def reset_password():
    if get_jwt().get("role") != "ADMIN":
        return jsonify({"error": "Only administrators may reset passwords."}), 403

    payload = request.get_json(silent=True) or {}
    username = str(payload.get("username", "")).strip()
    password = payload.get("password", "")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,80}", username):
        return jsonify({"error": "Valid username is required."}), 400
    if not isinstance(password, str) or len(password) < 12:
        return jsonify({"error": "Password must be at least 12 characters."}), 400

    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute("UPDATE `user` SET password_hash = %s WHERE username = %s AND is_active = TRUE", (
                generate_password_hash(password), username,
            ))
            if cursor.rowcount == 0:
                return jsonify({"error": "No active account exists for that username."}), 404
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to reset password")
        return jsonify({"error": "Password could not be reset."}), 503
    finally:
        if connection is not None:
            connection.close()

    _resolve_system_alert("PASSWORD_RECOVERY_REQUEST", None)
    return jsonify({"status": "reset", "message": "Password reset successfully."}), 200


@app.post("/api/login")
def login():
    payload = request.get_json(silent=True) or {}
    username = str(payload.get("username", "")).strip()
    password = payload.get("password", "")
    role = str(payload.get("role", "")).upper()
    if not username or not isinstance(password, str) or role not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Username, password, and a valid role are required."}), 400
    try:
        connection = db_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT user_id, username, password_hash, role, is_active
                    FROM `user` WHERE username = %s LIMIT 1
                    """,
                    (username,),
                )
                user = cursor.fetchone()
        finally:
            connection.close()
    except pymysql.MySQLError:
        logger.exception("Unable to query user credentials")
        return jsonify({"error": "Authentication service is temporarily unavailable."}), 503

    if (
        not user
        or not user["is_active"]
        or user["role"] != role
        or not check_password_hash(user["password_hash"], password)
    ):
        return jsonify({"error": "Invalid username, password, or role."}), 401
    token = create_access_token(
        identity=str(user["user_id"]),
        additional_claims={"role": user["role"], "username": user["username"]},
    )
    return jsonify(
        {"access_token": token, "user": {"username": user["username"], "role": user["role"]}}
    )


@app.get("/api/state")
@jwt_required()
def get_state():
    with state_lock:
        return jsonify(_snapshot_locked())


@app.post("/api/traffic-update")
def traffic_update():
    if not _authorized_traffic_source():
        return jsonify({"error": "Unauthorized traffic source."}), 401
    try:
        updated = _validate_traffic_payload(request.get_json(silent=True))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        with state_lock:
            now = time.time()
            for lane in updated:
                traffic_state[lane["lane_id"]] = lane
            intersections = {lane["intersection_id"] for lane in updated}
            for intersection_id in intersections:
                traffic_last_update[intersection_id] = now
                _apply_signals_locked(intersection_id, now)
            snapshot = _snapshot_locked()
            persisted = [dict(traffic_state[lane["lane_id"]]) for lane in updated]
        for lane in updated:
            if lane["low_ai_confidence"]:
                if lane["lane_id"] not in low_confidence_lanes:
                    low_confidence_lanes.add(lane["lane_id"])
                    _record_system_alert(
                        f"LOW_AI_CONFIDENCE:{lane['lane_id']}",
                        "MEDIUM",
                        f"AI detection confidence is low on lane {lane['lane_id']}.",
                        lane["intersection_id"],
                    )
            elif lane["lane_id"] in low_confidence_lanes:
                low_confidence_lanes.discard(lane["lane_id"])
                _resolve_system_alert(
                    f"LOW_AI_CONFIDENCE:{lane['lane_id']}",
                    lane["intersection_id"],
                )
        _persist_traffic(persisted)
    except pymysql.MySQLError:
        logger.exception("Unable to persist traffic update")
        return jsonify({"error": "Traffic update could not be stored; check database configuration."}), 503
    except Exception:
        logger.exception("Unexpected failure while processing traffic update")
        return jsonify({"error": "Traffic update failed."}), 500

    socketio.emit("traffic_data_stream", snapshot)
    return jsonify(snapshot), 200


@app.post("/api/source-status")
def source_status():
    if not _authorized_traffic_source():
        return jsonify({"error": "Unauthorized traffic source."}), 401
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400
    source = str(payload.get("source", "")).strip()
    intersection_id = str(payload.get("intersection_id", "")).strip()
    status = str(payload.get("status", "")).strip().lower()
    message = str(payload.get("message", "")).strip()
    if (
        source not in {"vision", "sumo"}
        or not intersection_id
        or len(intersection_id) > 80
        or status not in {"online", "offline"}
        or len(message) > 1000
    ):
        return jsonify({"error": "Valid source, intersection_id, status, and message are required."}), 400

    source_key = f"{source}:{intersection_id}"
    with state_lock:
        previous = source_states.get(source_key, {}).get("status")
        source_states[source_key] = {
            "source": source,
            "intersection_id": intersection_id,
            "status": status,
            "message": message,
            "updated_at": time.time(),
        }
        _apply_signals_locked(intersection_id, time.time())
        snapshot = _snapshot_locked()
    alert_type = f"TRAFFIC_SOURCE_{source.upper()}_OFFLINE"
    try:
        if status == "offline" and previous != "offline":
            _record_system_alert(
                alert_type,
                "HIGH",
                message or f"{source} traffic source is offline at {intersection_id}.",
                intersection_id,
            )
        elif status == "online" and previous == "offline":
            _resolve_system_alert(alert_type, intersection_id)
    except pymysql.MySQLError:
        logger.exception("Unable to record traffic source status")
    socketio.emit("traffic_data_stream", snapshot)
    return jsonify(snapshot)


@app.post("/api/simulation-metrics")
def simulation_metrics():
    if not _authorized_traffic_source():
        return jsonify({"error": "Unauthorized simulation source."}), 401
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a JSON object."}), 400
    simulation_id = str(payload.get("simulation_id", "")).strip()
    scenario = str(payload.get("scenario", "")).strip().lower()
    intersection_id = str(payload.get("intersection_id", "")).strip()
    metrics = payload.get("metrics")
    try:
        seed = payload["seed"]
        departed = metrics["vehicles_departed"]
        completed = metrics["vehicles_completed"]
        if any(
            isinstance(value, bool) or not isinstance(value, int)
            for value in (seed, departed, completed)
        ):
            raise TypeError("integer metrics required")
        simulation_seconds = float(metrics["simulation_seconds"])
        average_wait = float(metrics["average_wait_seconds_per_vehicle"])
        average_queue = float(metrics["average_queue_length_vehicles"])
        throughput = float(metrics["throughput_vehicles_per_minute"])
    except (KeyError, TypeError, ValueError, OverflowError):
        return jsonify({"error": "Simulation metrics contain missing or invalid numeric values."}), 400
    numeric_metrics = (
        simulation_seconds,
        average_wait,
        average_queue,
        throughput,
    )
    if (
        not simulation_id
        or len(simulation_id) > 64
        or scenario not in {"fixed-time", "ai-adaptive"}
        or not intersection_id
        or len(intersection_id) > 80
        or seed < 0
        or simulation_seconds < 0
        or departed < 0
        or completed < 0
        or completed > departed
        or any(not math.isfinite(value) or value < 0 for value in numeric_metrics)
    ):
        return jsonify({"error": "Simulation metrics are outside the permitted range."}), 400

    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO simulation_run_log
                  (simulation_id, scenario, seed, intersection_id, simulation_seconds,
                   vehicles_departed, vehicles_completed, average_wait_seconds,
                   average_queue_length, throughput_per_minute)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    simulation_id,
                    scenario,
                    seed,
                    intersection_id,
                    simulation_seconds,
                    departed,
                    completed,
                    average_wait,
                    average_queue,
                    throughput,
                ),
            )
            run_id = cursor.lastrowid
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to persist SUMO simulation metrics")
        return jsonify({"error": "Simulation metrics could not be stored."}), 503
    finally:
        if connection is not None:
            connection.close()
    return jsonify({"simulation_run_id": run_id, "status": "stored"}), 201


@app.post("/api/manual-override")
@jwt_required()
def manual_override():
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403
    payload = request.get_json(silent=True) or {}
    if payload.get("operator_confirmed") is not True:
        return jsonify({"error": "Operator confirmation is required for a signal override."}), 428
    intersection_id = str(payload.get("intersection_id", "")).strip()
    lane_id = str(payload.get("lane_id", "")).strip()
    signal_state = str(payload.get("signal_state", "")).upper()
    if not intersection_id or not lane_id or signal_state not in {"GREEN", "RED"}:
        return jsonify({"error": "intersection_id, lane_id, and GREEN or RED are required."}), 400
    replacing_override = False
    with state_lock:
        if any(
            lane["intersection_id"] == intersection_id and lane["emergency_detected"]
            for lane in traffic_state.values()
        ):
            return jsonify({"error": "Manual override is blocked during emergency priority."}), 409
        lane = traffic_state.get(lane_id)
        if not lane or lane["intersection_id"] != intersection_id:
            return jsonify({"error": "Lane is not present in the current traffic state."}), 404
        replacing_override = intersection_id in manual_overrides
        manual_overrides[intersection_id] = {
            "lane_id": lane_id,
            "signal_state": signal_state,
            "expires_at": time.time() + MANUAL_OVERRIDE_SECONDS,
        }
        _apply_signals_locked(intersection_id, time.time())
        snapshot = _snapshot_locked()
    try:
        _persist_manual_control(
            [
                lane
                for lane in snapshot["lanes"]
                if lane["intersection_id"] == intersection_id
            ],
            changed_by=int(get_jwt()["sub"]),
        )
    except pymysql.MySQLError:
        logger.exception("Unable to persist manual signal override")
        return jsonify({"error": "Override was applied but could not be logged."}), 503
    if replacing_override:
        _resolve_system_alert("MANUAL_OVERRIDE", intersection_id)
    _record_system_alert(
        "MANUAL_OVERRIDE",
        "MEDIUM",
        f"Manual {signal_state} override applied to lane {lane_id} by user {get_jwt()['sub']}.",
        intersection_id,
    )
    socketio.emit("traffic_data_stream", snapshot)
    return jsonify(snapshot)


@app.post("/api/release-override")
@jwt_required()
def release_override():
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403
    payload = request.get_json(silent=True) or {}
    if payload.get("operator_confirmed") is not True:
        return jsonify({"error": "Operator confirmation is required to release overrides."}), 428
    intersection_id = str(payload.get("intersection_id", "")).strip()
    if not intersection_id:
        return jsonify({"error": "intersection_id is required."}), 400
    with state_lock:
        manual_overrides.pop(intersection_id, None)
        intersection_runtime.pop(intersection_id, None)
        _apply_signals_locked(intersection_id, time.time())
        snapshot = _snapshot_locked()
    _resolve_system_alert("MANUAL_OVERRIDE", intersection_id)
    try:
        _persist_manual_control(
            [
                lane
                for lane in snapshot["lanes"]
                if lane["intersection_id"] == intersection_id
            ],
            changed_by=int(get_jwt()["sub"]),
        )
    except pymysql.MySQLError:
        logger.exception("Unable to persist manual override release")
        return jsonify({"error": "Override was released but could not be logged."}), 503
    socketio.emit("traffic_data_stream", snapshot)
    return jsonify(snapshot)


@app.post("/api/emergency-resolution")
@jwt_required()
def resolve_emergency():
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403
    payload = request.get_json(silent=True) or {}
    if payload.get("operator_confirmed") is not True:
        return jsonify({"error": "Operator confirmation is required to clear emergency priority."}), 428
    intersection_id = str(payload.get("intersection_id", "")).strip()
    lane_id = str(payload.get("lane_id", "")).strip()
    if not intersection_id or not lane_id:
        return jsonify({"error": "intersection_id and lane_id are required."}), 400

    with state_lock:
        lane = traffic_state.get(lane_id)
        if lane is None or lane["intersection_id"] != intersection_id:
            return jsonify({"error": "Lane is not present in the current traffic state."}), 404
        if lane["emergency_detected"]:
            if payload.get("force", True):
                lane["emergency_detected"] = False
                lane["emergency_confidence"] = 0.0
                lane["emergency_class"] = "unknown"
                _resolve_system_alert("EMERGENCY_PRIORITY", intersection_id)
            else:
                return jsonify(
                    {"error": "The source still detects an emergency; priority cannot be cleared."}
                ), 409

        connection = None
        try:
            connection = db_connection()
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    UPDATE emergency_vehicle_log
                    SET cleared_at = CURRENT_TIMESTAMP
                    WHERE lane_id = %s AND cleared_at IS NULL
                    """,
                    (lane_id,),
                )
                resolved_count = cursor.rowcount
            if resolved_count == 0:
                connection.rollback()
                return jsonify({"error": "No unresolved emergency record exists for this lane."}), 404
            connection.commit()
        except pymysql.MySQLError:
            if connection is not None:
                connection.rollback()
            logger.exception("Unable to resolve emergency record")
            return jsonify({"error": "Emergency resolution could not be stored."}), 503
        finally:
            if connection is not None:
                connection.close()

        snapshot = _snapshot_locked()

    socketio.emit(
        "emergency_resolved",
        {"intersection_id": intersection_id, "lane_id": lane_id, "resolved_at": time.time()},
    )
    socketio.emit("traffic_data_stream", snapshot)
    return jsonify(snapshot)


@socketio.on("connect")
def socket_connect(auth=None):
    token = auth.get("token") if isinstance(auth, dict) else None
    if not token:
        return False
    try:
        from flask_jwt_extended import decode_token

        decode_token(token)
    except Exception:
        return False
    with state_lock:
        emit("traffic_data_stream", _snapshot_locked())


def _generate_placeholder_frame(message: str = "Vision Engine Standby") -> bytes:
    try:
        import cv2
        import numpy as np
        img = np.zeros((360, 640, 3), dtype=np.uint8)
        img[:] = (24, 32, 45)  # Dark theme matching UI
        cv2.rectangle(img, (8, 8), (631, 351), (40, 56, 80), 1)
        cv2.putText(img, "TRAFFIC AI VISION", (24, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (113, 184, 250), 2)
        cv2.putText(img, message, (170, 175), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (232, 238, 248), 2)
        cv2.putText(img, "Select camera source and start vision engine to stream", (110, 215), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (145, 162, 186), 1)
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 80])
        if ok:
            return buf.tobytes()
    except Exception:
        pass
    return b""


def _find_vision_process():
    for proc in psutil.process_iter(["pid", "name", "cmdline"]):
        try:
            cmd = proc.info.get("cmdline") or []
            cmd_str = " ".join(cmd)
            if "vision_engine.py" in cmd_str:
                return proc
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    return None


@app.post("/api/camera-frame")
def upload_camera_frame():
    if not _authorized_traffic_source():
        return jsonify({"error": "Unauthorized traffic source."}), 401
    global latest_camera_frame, latest_camera_timestamp

    now = time.time()
    with camera_frame_condition:
        if request.files:
            # Multipart upload with multiple camera views (e.g. master, northbound, southbound, eastbound, westbound)
            for key, file_storage in request.files.items():
                data = file_storage.read()
                if data and len(data) > 50:
                    latest_camera_frames[key] = data
                    latest_camera_timestamps[key] = now
                    if key in camera_aliases:
                        alias = camera_aliases[key]
                        latest_camera_frames[alias] = data
                        latest_camera_timestamps[alias] = now
            if "master" in latest_camera_frames:
                latest_camera_frame = latest_camera_frames["master"]
                latest_camera_timestamp = now
        else:
            frame_data = request.get_data()
            if not frame_data or len(frame_data) < 50:
                return jsonify({"error": "Invalid frame data."}), 400
            camera_id = request.args.get("camera_id") or request.args.get("lane_id") or "master"
            latest_camera_frames[camera_id] = frame_data
            latest_camera_timestamps[camera_id] = now
            if camera_id in camera_aliases:
                alias = camera_aliases[camera_id]
                latest_camera_frames[alias] = frame_data
                latest_camera_timestamps[alias] = now
            if camera_id == "master":
                latest_camera_frame = frame_data
                latest_camera_timestamp = now

        camera_frame_condition.notify_all()
    return jsonify({"status": "ok"}), 200


@app.get("/api/camera/stream")
def camera_stream():
    token = request.args.get("token")
    if token:
        try:
            from flask_jwt_extended import decode_token
            decode_token(token)
        except Exception:
            return jsonify({"error": "Invalid or expired token."}), 401

    target = request.args.get("camera_id") or request.args.get("lane_id") or "master"

    def generate():
        label = f"Camera {target.upper()} Offline" if target != "master" else "Vision Engine Offline"
        placeholder = _generate_placeholder_frame(label)
        target_keys = [target]
        if target in camera_aliases:
            target_keys.append(camera_aliases[target])

        while True:
            frame_to_send = None
            with camera_frame_condition:
                now = time.time()
                for camera_key in target_keys:
                    if (now - latest_camera_timestamps.get(camera_key, 0)) < 5.0:
                        frame_to_send = latest_camera_frames.get(camera_key)
                        if frame_to_send is not None:
                            break
                if frame_to_send is None:
                    camera_frame_condition.wait(timeout=0.6)
                    now2 = time.time()
                    for camera_key in target_keys:
                        if (now2 - latest_camera_timestamps.get(camera_key, 0)) < 5.0:
                            frame_to_send = latest_camera_frames.get(camera_key)
                            if frame_to_send is not None:
                                break

            if frame_to_send is None:
                frame_to_send = placeholder

            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + frame_to_send + b"\r\n"
            )
            time.sleep(0.1)

    return Response(generate(), mimetype="multipart/x-mixed-replace; boundary=frame")


@app.get("/api/camera/frame")
def camera_frame():
    token = request.args.get("token")
    if token:
        try:
            from flask_jwt_extended import decode_token
            decode_token(token)
        except Exception:
            return jsonify({"error": "Invalid or expired token."}), 401

    target = request.args.get("camera_id") or request.args.get("lane_id") or "master"
    target_keys = [target]
    if target in camera_aliases:
        target_keys.append(camera_aliases[target])
    with camera_frame_condition:
        now = time.time()
        for camera_key in target_keys:
            if (now - latest_camera_timestamps.get(camera_key, 0)) < 5.0:
                frame = latest_camera_frames.get(camera_key)
                if frame is not None:
                    return Response(frame, mimetype="image/jpeg")
    return Response(_generate_placeholder_frame(f"{target.upper()} Standby"), mimetype="image/jpeg")
    return Response(_generate_placeholder_frame("No Active Camera Stream"), mimetype="image/jpeg")


@app.post("/api/cameras/update")
@jwt_required()
def update_camera():
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403
    payload = request.get_json(silent=True) or {}
    lane_id = str(payload.get("lane_id", "")).strip()
    source_uri = str(payload.get("source_uri", "")).strip()
    is_active = payload.get("is_active", True)
    if not lane_id or not source_uri:
        return jsonify({"error": "lane_id and source_uri are required."}), 400
    if source_uri.isdigit():
        pass
    elif re.match(r"^(https?|rtsps?)://", source_uri, re.IGNORECASE):
        pass
    elif not os.path.isfile(source_uri):
        return jsonify({"error": f"Local camera source file does not exist: {source_uri}"}), 400
    if not isinstance(is_active, bool):
        return jsonify({"error": "is_active must be a boolean."}), 400
    camera_id = f"cam-{lane_id.replace('bound', '')}" if lane_id.endswith("bound") else f"cam-{lane_id}"
    try:
        connection = db_connection()
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT lane_id FROM lane WHERE lane_id = %s", (lane_id,))
                if cursor.fetchone() is None:
                    return jsonify({"error": "Unknown lane."}), 404
                cursor.execute(
                    """
                    INSERT INTO camera (camera_id, lane_id, source_uri, is_active)
                    VALUES (%s, %s, %s, %s)
                    ON DUPLICATE KEY UPDATE
                        lane_id = VALUES(lane_id),
                        source_uri = VALUES(source_uri),
                        is_active = VALUES(is_active)
                    """,
                    (camera_id, lane_id, source_uri, is_active),
                )
            connection.commit()
        finally:
            connection.close()
        _load_registered_cameras()
    except pymysql.MySQLError:
        logger.exception("Unable to update camera source")
        return jsonify({"error": "Camera source could not be saved."}), 503
    return jsonify({"status": "saved", "camera_id": camera_id, "lane_id": lane_id, "source_uri": source_uri}), 200


@app.post("/api/cameras/upload")
@jwt_required()
def upload_camera_video():
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403
    lane_id = str(request.form.get("lane_id", "")).strip()
    video = request.files.get("file")
    if not lane_id:
        return jsonify({"error": "lane_id is required."}), 400
    if video is None or not video.filename:
        return jsonify({"error": "A video file is required."}), 400

    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", os.path.basename(video.filename)).strip("._")
    if not safe_name:
        return jsonify({"error": "Invalid video filename."}), 400
    extension = Path(safe_name).suffix.lower()
    if extension not in {".mp4", ".mov", ".avi", ".mkv", ".m4v", ".webm"}:
        return jsonify({"error": "Supported video formats: MP4, MOV, AVI, MKV, M4V, and WebM."}), 400

    upload_dir = Path(os.path.dirname(os.path.abspath(__file__))) / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    destination = upload_dir / f"{lane_id}_{uuid.uuid4().hex}_{safe_name}"
    video.save(destination)

    source_uri = str(destination.resolve())
    try:
        connection = db_connection()
        try:
            with connection.cursor() as cursor:
                camera_id = f"cam-{lane_id.replace('bound', '')}" if lane_id.endswith("bound") else f"cam-{lane_id}"
                cursor.execute("SELECT lane_id FROM lane WHERE lane_id = %s", (lane_id,))
                if cursor.fetchone() is None:
                    return jsonify({"error": "Unknown lane."}), 404
                cursor.execute(
                    """
                    INSERT INTO camera (camera_id, lane_id, source_uri, is_active)
                    VALUES (%s, %s, %s, TRUE)
                    ON DUPLICATE KEY UPDATE
                        lane_id = VALUES(lane_id),
                        source_uri = VALUES(source_uri),
                        is_active = TRUE
                    """,
                    (camera_id, lane_id, source_uri),
                )
            connection.commit()
        finally:
            connection.close()
        _load_registered_cameras()
    except pymysql.MySQLError:
        logger.exception("Unable to save uploaded camera source")
        return jsonify({"error": "Video was uploaded but camera source could not be saved."}), 503

    return jsonify({"status": "uploaded", "lane_id": lane_id, "source_uri": source_uri}), 201


@app.get("/api/cameras")
@jwt_required()
def get_cameras():
    try:
        _load_registered_cameras()
    except Exception:
        pass
    return jsonify({"cameras": registered_cameras}), 200


@app.get("/api/map/locations")
@jwt_required()
def map_locations():
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT intersection_id, name, latitude, longitude
                FROM intersection
                ORDER BY name, intersection_id
                """
            )
            intersections = cursor.fetchall()
            cursor.execute(
                """
                SELECT camera.camera_id, camera.lane_id, lane.intersection_id,
                       camera.source_uri, camera.is_active,
                       camera.latitude, camera.longitude
                FROM camera
                INNER JOIN lane ON lane.lane_id = camera.lane_id
                ORDER BY lane.intersection_id, camera.lane_id
                """
            )
            cameras = cursor.fetchall()
        for item in [*intersections, *cameras]:
            for coordinate in ("latitude", "longitude"):
                if item[coordinate] is not None:
                    item[coordinate] = float(item[coordinate])
    except pymysql.MySQLError:
        logger.exception("Unable to load map locations")
        return jsonify({"error": "Map locations could not be loaded."}), 503
    finally:
        if connection is not None:
            connection.close()
    return jsonify({"intersections": intersections, "cameras": cameras}), 200


@app.put("/api/map/locations")
@jwt_required()
def update_map_location():
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "A JSON object is required."}), 400
    target_type = payload.get("target_type")
    latitude = payload.get("latitude")
    longitude = payload.get("longitude")
    if (
        not isinstance(target_type, str)
        or target_type not in {"intersection", "camera"}
        or isinstance(latitude, bool)
        or isinstance(longitude, bool)
        or not isinstance(latitude, (int, float))
        or not isinstance(longitude, (int, float))
    ):
        return jsonify({"error": "A valid map target and latitude/longitude are required."}), 400
    try:
        latitude = float(latitude)
        longitude = float(longitude)
    except (OverflowError, ValueError):
        return jsonify({"error": "A valid map target and latitude/longitude are required."}), 400
    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):
        return jsonify({"error": "A valid map target and latitude/longitude are required."}), 400

    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            if target_type == "intersection":
                intersection_id = str(payload.get("intersection_id", "")).strip()
                if not intersection_id:
                    return jsonify({"error": "intersection_id is required."}), 400
                cursor.execute(
                    """
                    UPDATE intersection
                    SET latitude = %s, longitude = %s
                    WHERE intersection_id = %s
                    """,
                    (latitude, longitude, intersection_id),
                )
                if cursor.rowcount == 0:
                    cursor.execute(
                        "SELECT 1 FROM intersection WHERE intersection_id = %s",
                        (intersection_id,),
                    )
                    if cursor.fetchone() is None:
                        return jsonify({"error": "Intersection not found."}), 404
            else:
                lane_id = str(payload.get("lane_id", "")).strip()
                if not lane_id:
                    return jsonify({"error": "lane_id is required for a camera location."}), 400
                cursor.execute(
                    """
                    UPDATE camera
                    SET latitude = %s, longitude = %s
                    WHERE lane_id = %s
                    """,
                    (latitude, longitude, lane_id),
                )
                if cursor.rowcount == 0:
                    cursor.execute(
                        "SELECT 1 FROM camera WHERE lane_id = %s",
                        (lane_id,),
                    )
                    if cursor.fetchone() is None:
                        return jsonify({"error": "Camera not found for this lane."}), 404
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to save map location")
        return jsonify({"error": "Map location could not be saved."}), 503
    finally:
        if connection is not None:
            connection.close()
    return jsonify({"status": "saved"}), 200


@app.get("/api/vision-engine/status")
@jwt_required()
def vision_engine_status():
    proc = _find_vision_process()
    is_running = proc is not None
    pid = proc.pid if proc else None
    with camera_frame_condition:
        now = time.time()
        streaming_lanes = [
            lane_id
            for lane_id in ("northbound", "southbound", "eastbound", "westbound")
            if any(
                now - latest_camera_timestamps.get(camera_key, 0) < 5.0
                for camera_key in (lane_id, camera_aliases[lane_id])
            )
        ]
        has_recent_feed = any(
            now - timestamp < 5.0 for timestamp in latest_camera_timestamps.values()
        )
    try:
        configured_sources = json.loads(current_camera_source)
    except (TypeError, json.JSONDecodeError):
        configured_sources = current_camera_source
    if isinstance(configured_sources, dict):
        source_items = configured_sources.items()
    else:
        source_items = (
            (lane_id, configured_sources)
            for lane_id in ("northbound", "southbound", "eastbound", "westbound")
        )
    source_types = {
        lane_id: (
            "camera"
            if str(source).strip().isdigit()
            else "live"
            if re.match(r"^https?://|^rtsps?://", str(source), re.IGNORECASE)
            else "replay"
        )
        for lane_id, source in source_items
    }
    return jsonify({
        "running": is_running,
        "pid": pid,
        "source": current_camera_source,
        "streaming": has_recent_feed,
        "streaming_lanes": streaming_lanes,
        "source_types": source_types,
        "model": os.getenv("YOLO_MODEL", "yolov8n.pt"),
        "timestamp": time.time(),
    })


@app.get("/api/controller/status")
@jwt_required()
def controller_status():
    with state_lock:
        lanes = [dict(lane) for lane in traffic_state.values()]
    return jsonify({
        **signal_controller_adapter.describe(),
        "telemetry": lanes,
        "dispatch_mqtt": mqtt_status(),
        "operator_confirmation_required": True,
    }), 200


@app.post("/api/vision-engine/start")
@jwt_required()
def vision_engine_start():
    global current_camera_source, vision_process_pid
    payload = request.get_json(silent=True) or {}
    sources = payload.get("sources")
    source = str(payload.get("source", current_camera_source)).strip()
    if not source:
        source = os.getenv("CAMERA_SOURCE", "0")

    source_mapping: dict[str, str] | None = None
    if isinstance(sources, dict):
        source_mapping = {}
        for lane_id in ("northbound", "southbound", "eastbound", "westbound"):
            lane_source = str(sources.get(lane_id, "")).strip()
            if lane_source:
                source_mapping[lane_id] = lane_source
        if not source_mapping:
            return jsonify({"error": "At least one lane camera source is required."}), 400
        source_lanes: dict[str, str] = {}
        for lane_id, lane_source in source_mapping.items():
            if lane_source.isdigit():
                source_key = f"camera-index:{int(lane_source)}"
            elif "://" in lane_source:
                source_key = f"network:{lane_source}"
            else:
                source_key = f"file:{os.path.realpath(lane_source)}"
            if source_key in source_lanes:
                return jsonify({
                    "error": (
                        f"{lane_id} and {source_lanes[source_key]} use the same camera or video source. "
                        "Choose a different source for each lane."
                    )
                }), 400
            source_lanes[source_key] = lane_id
        source = json.dumps(source_mapping)
    current_camera_source = source

    existing = _find_vision_process()
    if existing:
        try:
            existing.terminate()
            existing.wait(timeout=2)
        except Exception:
            try:
                existing.kill()
            except Exception:
                pass

    base_dir = os.path.dirname(os.path.abspath(__file__))
    venv_python = os.path.join(base_dir, ".venv", "bin", "python")
    python_exec = venv_python if os.path.exists(venv_python) else sys.executable
    script_path = os.path.join(base_dir, "vision_engine.py")

    env = os.environ.copy()
    if source_mapping is not None:
        env["CAMERA_SOURCES"] = json.dumps(source_mapping)
        env.pop("CAMERA_SOURCE", None)
    else:
        env["CAMERA_SOURCE"] = source
        env.pop("CAMERA_SOURCES", None)
    env["SHOW_WINDOW"] = "0"

    proc = subprocess.Popen(
        [python_exec, script_path],
        cwd=base_dir,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    vision_process_pid = proc.pid

    socketio.emit("system_alert", {
        "alert_id": f"vision-started-{time.time_ns()}",
        "alert_type": "VISION_ENGINE",
        "severity": "LOW",
        "message": "Vision engine started with lane-specific camera sources." if source_mapping is not None else f"Vision engine started with camera source: {source}",
        "created_at": time.time(),
    })

    return jsonify({
        "status": "started",
        "pid": proc.pid,
        "source": source,
        "sources": source_mapping,
    }), 200


@app.post("/api/vision-engine/stop")
@jwt_required()
def vision_engine_stop():
    global vision_process_pid
    stopped = False
    proc = _find_vision_process()
    if proc:
        try:
            proc.terminate()
            proc.wait(timeout=2)
            stopped = True
        except Exception:
            try:
                proc.kill()
                stopped = True
            except Exception:
                pass
    vision_process_pid = None

    socketio.emit("system_alert", {
        "alert_id": f"vision-stopped-{time.time_ns()}",
        "alert_type": "VISION_ENGINE",
        "severity": "MEDIUM",
        "message": "Vision engine stopped by operator.",
        "created_at": time.time(),
    })

    return jsonify({"status": "stopped", "was_running": stopped}), 200


def _record_dispatch_event(
    intersection_id: str,
    event: dict[str, Any],
    source: str,
) -> dict[str, Any]:
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT 1 FROM intersection WHERE intersection_id = %s",
                (intersection_id,),
            )
            if cursor.fetchone() is None:
                raise LookupError("Intersection not found.")
            cursor.execute(
                """
                INSERT INTO dispatch_event_log
                  (intersection_id, incident_id, unit_type, approach_direction,
                   eta_seconds, priority_level, clear_event, source)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    intersection_id,
                    event["incident_id"],
                    event["unit_type"],
                    event["approach_direction"],
                    event["eta_seconds"],
                    event["priority_level"],
                    event["clear_event"],
                    source,
                ),
            )
            dispatch_event_id = cursor.lastrowid
        connection.commit()
    except pymysql.MySQLError:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to persist incoming dispatch event")
        raise
    finally:
        if connection is not None:
            connection.close()

    event_type = "DISPATCH_CLEAR" if event["clear_event"] else "DISPATCH_REQUEST"
    severity = "LOW" if event["clear_event"] else "HIGH"
    action = "clear event" if event["clear_event"] else "priority request"
    message = (
        f"Dispatch {action} {event['incident_id']} for {event['unit_type']} on "
        f"{event['approach_direction']} (ETA {event['eta_seconds']}s, priority "
        f"{event['priority_level']}) received via {source}. No signal command was sent."
    )
    _record_system_alert(event_type, severity, message, intersection_id)
    result = {
        "dispatch_event_id": dispatch_event_id,
        "intersection_id": intersection_id,
        **event,
        "source": source,
        "received_at": time.time(),
        "operator_confirmation_required": not event["clear_event"],
        "automatic_preemption": False,
    }
    socketio.emit("dispatch_event", result)
    return result


def _handle_mqtt_dispatch(intersection_id: str, event: dict[str, Any]) -> None:
    try:
        _record_dispatch_event(intersection_id, event, "MQTT")
    except LookupError:
        logger.warning("Ignoring MQTT dispatch event for an unknown intersection.")
    except pymysql.MySQLError:
        logger.exception("MQTT dispatch event could not be stored")


def _receive_dispatch_event(intersection_id: str, payload: Any):
    intersection_id = intersection_id.strip() if isinstance(intersection_id, str) else ""
    if not intersection_id or len(intersection_id) > 80:
        return jsonify({"error": "A valid intersection_id is required."}), 400
    if not DISPATCH_WEBHOOK_SECRET:
        return jsonify({"error": "Dispatch webhook is not configured."}), 503
    supplied_secret = request.headers.get("X-Dispatch-Secret", "")
    if not hmac.compare_digest(supplied_secret, DISPATCH_WEBHOOK_SECRET):
        return jsonify({"error": "Unauthorized dispatch source."}), 401
    try:
        event = validate_dispatch_event(payload)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        recorded = _record_dispatch_event(intersection_id, event, "REST")
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except pymysql.MySQLError:
        return jsonify({"error": "Dispatch event could not be stored."}), 503
    return jsonify(recorded), 202


@app.post("/api/dispatch/webhook/<intersection_id>")
def dispatch_webhook(intersection_id: str):
    return _receive_dispatch_event(intersection_id, request.get_json(silent=True))


@app.post("/api/dispatch/events")
def dispatch_event_webhook():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "A JSON object is required."}), 400
    intersection_id = payload.get("intersection_id", "demo-junction")
    return _receive_dispatch_event(intersection_id, payload)


@app.get("/api/dispatch/events")
@jwt_required()
def dispatch_events():
    connection = None
    try:
        connection = db_connection()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT dispatch_event_id, intersection_id, incident_id, unit_type,
                       approach_direction, eta_seconds, priority_level, clear_event,
                       source, received_at
                FROM dispatch_event_log
                ORDER BY received_at DESC, dispatch_event_id DESC
                LIMIT 50
                """
            )
            events = cursor.fetchall()
        for event in events:
            event["received_at"] = event["received_at"].isoformat()
            event["operator_confirmation_required"] = not bool(event["clear_event"])
            event["automatic_preemption"] = False
    except pymysql.MySQLError:
        logger.exception("Unable to load dispatch event history")
        return jsonify({"error": "Dispatch event history is unavailable."}), 503
    finally:
        if connection is not None:
            connection.close()
    return jsonify({"events": events}), 200


@app.get("/api/analytics/overview")
@jwt_required()
def analytics_overview():
    global analytics_overview_cache
    try:
        with analytics_overview_cache_lock:
            now = time.monotonic()
            if (
                analytics_overview_cache is not None
                and now - analytics_overview_cache[0] < ANALYTICS_OVERVIEW_CACHE_SECONDS
            ):
                return jsonify(analytics_overview_cache[1]), 200

            conn = db_connection()
            try:
                with conn.cursor() as cur:
                    cur.execute("SELECT COUNT(*) AS total_detections FROM vehicle_detection_log")
                    row = cur.fetchone()
                    total_detections = row["total_detections"] if row else 0

                    cur.execute(
                        "SELECT vehicle_class, COUNT(*) AS count FROM vehicle_detection_log GROUP BY vehicle_class ORDER BY count DESC LIMIT 10"
                    )
                    vehicle_classes = cur.fetchall() or []

                    cur.execute("SELECT COUNT(*) AS total_density_records FROM traffic_density")
                    row = cur.fetchone()
                    total_density_records = row["total_density_records"] if row else 0

                    cur.execute("SELECT COUNT(*) AS total_signal_changes FROM signal_control_log")
                    row = cur.fetchone()
                    total_signal_changes = row["total_signal_changes"] if row else 0

                    cur.execute("SELECT COUNT(*) AS total_emergency FROM emergency_vehicle_log")
                    row = cur.fetchone()
                    total_emergency = row["total_emergency"] if row else 0

                    cur.execute(
                        "SELECT signal_log_id, lane_id, signal_state, green_time_seconds, control_mode, changed_by, changed_at FROM signal_control_log ORDER BY signal_log_id DESC LIMIT 15"
                    )
                    recent_signal_logs = cur.fetchall() or []
                    for r in recent_signal_logs:
                        if r.get("changed_at"):
                            r["changed_at"] = r["changed_at"].isoformat()

                    cur.execute(
                        """
                        SELECT lane_id, AVG(density_score) AS avg_density, MAX(vehicle_count) AS peak_vehicles, COUNT(*) AS samples
                        FROM traffic_density
                        GROUP BY lane_id
                        """
                    )
                    lane_stats = cur.fetchall() or []
                    for ls in lane_stats:
                        if ls.get("avg_density") is not None:
                            ls["avg_density"] = float(round(ls["avg_density"], 2))
            finally:
                conn.close()

            analytics_overview_cache = (
                time.monotonic(),
                {
                    "total_detections": total_detections,
                    "total_density_records": total_density_records,
                    "total_signal_changes": total_signal_changes,
                    "total_emergency_events": total_emergency,
                    "vehicle_classes": vehicle_classes,
                    "lane_stats": lane_stats,
                    "recent_signal_logs": recent_signal_logs,
                },
            )
            return jsonify(analytics_overview_cache[1]), 200
    except Exception as e:
        logger.exception("Error in analytics overview")
        return jsonify({"error": str(e)}), 500


@app.get("/api/analytics/trends")
@jwt_required()
def analytics_trends():
    try:
        conn = db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT density_id, lane_id, vehicle_count, density_score, density_level, observed_at
                    FROM traffic_density
                    ORDER BY density_id DESC
                    LIMIT 80
                    """
                )
                rows = cur.fetchall() or []
                for r in rows:
                    if r.get("observed_at"):
                        r["observed_at"] = r["observed_at"].strftime("%H:%M:%S")
                    if r.get("density_score") is not None:
                        r["density_score"] = float(r["density_score"])
        finally:
            conn.close()

        rows.reverse()
        return jsonify({"trends": rows}), 200
    except Exception as e:
        logger.exception("Error in analytics trends")
        return jsonify({"error": str(e)}), 500


@app.get("/api/alerts/history")
@jwt_required()
def alerts_history():
    try:
        conn = db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT alert_id, intersection_id, alert_type, severity, message, created_at, resolved_at
                    FROM system_alert_log
                    ORDER BY alert_id DESC
                    LIMIT 50
                    """
                )
                alerts = cur.fetchall() or []
                for a in alerts:
                    if a.get("created_at"):
                        a["created_at"] = a["created_at"].isoformat()
                    if a.get("resolved_at"):
                        a["resolved_at"] = a["resolved_at"].isoformat()

                cur.execute(
                    """
                    SELECT emergency_log_id, lane_id, vehicle_class, confidence, detected_at, cleared_at
                    FROM emergency_vehicle_log
                    ORDER BY emergency_log_id DESC
                    LIMIT 30
                    """
                )
                emergencies = cur.fetchall() or []
                for em in emergencies:
                    if em.get("detected_at"):
                        em["detected_at"] = em["detected_at"].isoformat()
                    if em.get("cleared_at"):
                        em["cleared_at"] = em["cleared_at"].isoformat()
                    if em.get("confidence") is not None:
                        em["confidence"] = float(em["confidence"])
        finally:
            conn.close()

        return jsonify({"alerts": alerts, "emergencies": emergencies}), 200
    except Exception as e:
        logger.exception("Error in alerts history")
        return jsonify({"error": str(e)}), 500


@app.get("/api/database/stats")
@jwt_required()
def database_stats():
    try:
        conn = db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute("SHOW TABLES")
                tables = [list(r.values())[0] for r in cur.fetchall()]
                table_counts = {}
                for t in tables:
                    cur.execute(f"SELECT COUNT(*) AS c FROM `{t}`")
                    table_counts[t] = cur.fetchone()["c"]

                cur.execute("SELECT user_id, username, role, is_active, created_at, updated_at FROM `user`")
                users = cur.fetchall() or []
                for u in users:
                    if u.get("created_at"):
                        u["created_at"] = u["created_at"].isoformat()
                    if u.get("updated_at"):
                        u["updated_at"] = u["updated_at"].isoformat()
        finally:
            conn.close()

        return jsonify({
            "database": os.getenv("DB_NAME", "traffic_control_db"),
            "host": os.getenv("DB_HOST", "127.0.0.1"),
            "status": "connected",
            "tables": table_counts,
            "users": users,
            "total_tables": len(table_counts),
        }), 200
    except Exception as e:
        logger.exception("Error in database stats")
        return jsonify({"error": str(e)}), 500


@app.get("/api/lanes/details")
@jwt_required()
def lanes_details():
    try:
        conn = db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT lane_id, intersection_id, name, capacity, min_green_seconds, max_green_seconds, created_at FROM lane")
                lanes = cur.fetchall() or []
                for l in lanes:
                    if l.get("created_at"):
                        l["created_at"] = l["created_at"].isoformat()
        finally:
            conn.close()
        return jsonify({"lanes": lanes}), 200
    except Exception as e:
        logger.exception("Error in lanes details")
        return jsonify({"error": str(e)}), 500


@app.post("/api/lanes/update")
@jwt_required()
def lanes_update():
    claims = get_jwt()
    if claims.get("role") != "ADMIN":
        return jsonify({"error": "Admin role required to configure lanes."}), 403
    payload = request.get_json(silent=True) or {}
    lane_id = payload.get("lane_id")
    capacity = payload.get("capacity")
    min_green = payload.get("min_green_seconds")
    max_green = payload.get("max_green_seconds")
    if not lane_id or capacity is None:
        return jsonify({"error": "lane_id and capacity are required."}), 400
    try:
        conn = db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE lane
                    SET capacity = %s, min_green_seconds = %s, max_green_seconds = %s
                    WHERE lane_id = %s
                    """,
                    (int(capacity), int(min_green or 10), int(max_green or 60), lane_id),
                )
            conn.commit()
            _load_registered_lanes()
        finally:
            conn.close()

        with state_lock:
            if lane_id in traffic_state:
                traffic_state[lane_id]["capacity"] = int(capacity)

        return jsonify({"status": "ok", "message": f"Lane {lane_id} updated successfully."}), 200
    except Exception as e:
        logger.exception("Error updating lane")
        return jsonify({"error": str(e)}), 500


@app.post("/api/emergency/simulate")
@jwt_required()
def emergency_simulate():
    if not EMERGENCY_SIMULATION_ENABLED:
        return jsonify({"error": "Emergency simulation is disabled on this system."}), 404
    if get_jwt().get("role") not in {"ADMIN", "WARDEN"}:
        return jsonify({"error": "Insufficient role."}), 403
    payload = request.get_json(silent=True) or {}
    if payload.get("operator_confirmed") is not True:
        return jsonify({"error": "Operator confirmation is required for emergency simulation."}), 428
    lane_id = payload.get("lane_id", "northbound")
    vehicle_class = payload.get("vehicle_class", "ambulance")
    intersection_id = payload.get("intersection_id", "demo-junction")
    if (
        not isinstance(lane_id, str)
        or lane_id not in APPROACH_DIRECTIONS
        or not isinstance(vehicle_class, str)
        or not vehicle_class.strip()
        or len(vehicle_class) > 80
        or not isinstance(intersection_id, str)
        or not intersection_id.strip()
        or len(intersection_id) > 80
    ):
        return jsonify({"error": "Invalid intersection, lane, or emergency vehicle type."}), 400
    claims = get_jwt()
    changed_by = claims.get("username", "admin")

    conn = None
    try:
        conn = db_connection()
        with conn.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM lane WHERE lane_id = %s AND intersection_id = %s",
                (lane_id, intersection_id),
            )
            if cur.fetchone() is None:
                return jsonify({"error": "Lane not found for this intersection."}), 404
            cur.execute(
                """
                INSERT INTO emergency_vehicle_log (lane_id, vehicle_class, confidence, detected_at)
                VALUES (%s, %s, %s, NOW())
                """,
                (lane_id, vehicle_class.strip(), 0.98),
            )
            cur.execute(
                """
                INSERT INTO system_alert_log (intersection_id, alert_type, severity, message, created_at)
                VALUES (%s, %s, %s, %s, NOW())
                """,
                (
                    intersection_id,
                    "EMERGENCY_PREEMPTION",
                    "CRITICAL",
                    f"Simulated {vehicle_class.strip().upper()} preemption triggered on {lane_id} by {changed_by}.",
                )
            )
        conn.commit()
    except pymysql.MySQLError:
        if conn is not None:
            conn.rollback()
        logger.exception("Could not persist the confirmed emergency simulation.")
        return jsonify({"error": "Emergency simulation could not be recorded."}), 503
    finally:
        if conn is not None:
            conn.close()

    with state_lock:
        if lane_id in traffic_state:
            traffic_state[lane_id]["emergency_detected"] = True
            traffic_state[lane_id]["emergency_confidence"] = 0.98
            traffic_state[lane_id]["emergency_class"] = vehicle_class.strip().lower()
        _apply_signals_locked(intersection_id, time.time())

    socketio.emit("system_alert", {
        "alert_id": f"sim-emergency-{time.time_ns()}",
        "alert_type": "EMERGENCY_PREEMPTION",
        "severity": "CRITICAL",
        "message": f"EMERGENCY DISPATCH: {vehicle_class.upper()} detected on {lane_id.upper()}! Priority preemption active.",
        "created_at": time.time(),
    })

    return jsonify({
        "status": "ok",
        "message": f"Simulated emergency {vehicle_class} on {lane_id} activated.",
        "lane_id": lane_id,
        "vehicle_class": vehicle_class,
    }), 200


@app.cli.command("create-user")
def create_user():
    """Create an ADMIN or WARDEN account using interactive password entry."""
    import getpass

    username = input("Username: ").strip()
    role = input("Role (ADMIN/WARDEN): ").strip().upper()
    password = getpass.getpass("Password: ")
    if not username or role not in {"ADMIN", "WARDEN"} or len(password) < 12:
        raise SystemExit("Provide a username, valid role, and password of at least 12 characters.")
    connection = db_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO `user` (username, password_hash, role) VALUES (%s, %s, %s)",
                (username, generate_password_hash(password), role),
            )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
    print(f"Created {role} account {username}.")


if not app.config["JWT_SECRET_KEY"]:
    logger.warning("JWT_SECRET_KEY is not set; authenticated requests will not be usable.")

if __name__ == "__main__":
    _required_environment()
    try:
        _load_registered_lanes()
        _load_registered_cameras()
    except Exception as e:
        logger.warning("Could not pre-load lanes or cameras on boot: %s", e)
    if not signal_thread_started:
        socketio.start_background_task(_advance_signals)
        signal_thread_started = True
    dispatch_mqtt_client = start_mqtt_dispatch_listener(_handle_mqtt_dispatch)
    host = os.getenv("HOST", "127.0.0.1")
    socketio.run(
        app,
        host=host,
        port=int(os.getenv("PORT", "5000")),
        debug=False,
        use_reloader=False,
        allow_unsafe_werkzeug=host in {"127.0.0.1", "localhost", "::1"},
    )
