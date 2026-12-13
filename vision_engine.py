import json
import logging
import os
import sys
import time
from math import isfinite
from typing import Any

import cv2
import numpy as np
import requests
from dotenv import load_dotenv
from ultralytics import YOLO

# Load environment variables from .env file
load_dotenv()

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
logger = logging.getLogger("traffic-vision")

VEHICLE_CLASS_NAMES = {"car", "bus", "truck", "motorcycle"}
EMERGENCY_CLASS_NAMES = {"ambulance", "police", "fire_engine"}
EMERGENCY_CONFIDENCE = 0.75
LOW_AI_CONFIDENCE = 0.75
RETRY_DELAYS_SECONDS = (1, 2, 4)
VISION_MAX_FPS = max(1.0, float(os.getenv("VISION_MAX_FPS", "10")))

# Default 4-lane configuration (normalized ROI polygons 0.0 to 1.0 relative to frame size)
DEFAULT_LANE_CONFIG = {
    "northbound": {
        "intersection_id": "demo-junction",
        "capacity": 30,
        "roi": [[0.0, 0.0], [0.5, 0.0], [0.5, 0.5], [0.0, 0.5]],
    },
    "eastbound": {
        "intersection_id": "demo-junction",
        "capacity": 30,
        "roi": [[0.5, 0.0], [1.0, 0.0], [1.0, 0.5], [0.5, 0.5]],
    },
    "southbound": {
        "intersection_id": "demo-junction",
        "capacity": 30,
        "roi": [[0.5, 0.5], [1.0, 0.5], [1.0, 1.0], [0.5, 1.0]],
    },
    "westbound": {
        "intersection_id": "demo-junction",
        "capacity": 30,
        "roi": [[0.0, 0.5], [0.5, 0.5], [0.5, 1.0], [0.0, 1.0]],
    },
}


def load_lane_config() -> dict[str, dict[str, Any]]:
    """Loads lane configuration from environment or falls back to standard 4-lane configuration."""
    raw = os.getenv("LANE_CONFIG", "")
    if not raw:
        logger.info("LANE_CONFIG not found in .env; utilizing default 4-lane setup.")
        return DEFAULT_LANE_CONFIG
    try:
        config = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"LANE_CONFIG is not valid JSON: {exc}") from exc
    if not isinstance(config, dict) or not config:
        raise RuntimeError("LANE_CONFIG must be a non-empty JSON object.")
    for lane_id, lane in config.items():
        valid_roi = (
            isinstance(lane, dict)
            and isinstance(lane.get("roi"), list)
            and len(lane["roi"]) >= 3
            and all(
                isinstance(point, list)
                and len(point) == 2
                and all(
                    isinstance(coordinate, (int, float))
                    and isfinite(coordinate)
                    and 0 <= coordinate <= 1
                    for coordinate in point
                )
                for point in lane["roi"]
            )
        )
        if (
            not isinstance(lane, dict)
            or not lane.get("intersection_id")
            or not isinstance(lane.get("capacity"), int)
            or lane["capacity"] < 1
            or not valid_roi
        ):
            raise RuntimeError(
                f"Lane {lane_id} must define intersection_id, positive integer capacity, and polygon roi."
            )
    return config


def density_level(score: float) -> str:
    """Categorizes traffic density scores into operational levels."""
    if score <= 25:
        return "LOW"
    if score <= 50:
        return "MEDIUM"
    if score <= 75:
        return "HIGH"
    return "CRITICAL"


def normalize_camera_source(raw_source: str) -> int | str:
    source = raw_source.strip()
    if not source:
        raise RuntimeError("CAMERA_SOURCE cannot be empty.")
    if source.isdigit():
        return int(source)

    if "://" in source:
        from urllib.parse import urlparse

        parsed = urlparse(source)
        if parsed.scheme.lower() not in {"http", "https", "rtsp", "rtsps"}:
            raise RuntimeError(
                f"Unsupported CAMERA_SOURCE URL scheme '{parsed.scheme}'. "
                "Use http://, https://, rtsp://, or rtsps://."
            )
        if not parsed.hostname:
            raise RuntimeError(f"Invalid CAMERA_SOURCE URL: {source}")
    return source


def post_with_retry(
    session: requests.Session,
    url: str,
    payload: dict[str, Any],
) -> requests.Response:
    last_error: requests.RequestException | None = None
    for attempt, delay in enumerate((*RETRY_DELAYS_SECONDS, None)):
        try:
            response = session.post(url, json=payload, timeout=(3, 8))
            if response.status_code not in {429, 500, 502, 503, 504}:
                response.raise_for_status()
                return response
            last_error = requests.HTTPError(
                f"Transient HTTP {response.status_code} from {url}",
                response=response,
            )
        except requests.RequestException as exc:
            last_error = exc
        if delay is not None:
            logger.warning(
                "Traffic API request failed (%s); retrying in %s seconds.",
                last_error,
                delay,
            )
            time.sleep(delay)
    if last_error is None:
        raise RuntimeError("Traffic API retry loop ended without a result.")
    raise last_error


def load_camera_sources(lane_config: dict[str, dict[str, Any]]) -> dict[str, int | str] | None:
    raw = os.getenv("CAMERA_SOURCES", "").strip()
    if not raw:
        return None
    try:
        mapping = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError("CAMERA_SOURCES must be a valid JSON object.") from exc
    if not isinstance(mapping, dict) or not mapping:
        raise RuntimeError("CAMERA_SOURCES must contain at least one lane source.")

    sources: dict[str, int | str] = {}
    unknown = set(mapping) - set(lane_config)
    if unknown:
        raise RuntimeError(f"CAMERA_SOURCES contains unknown lanes: {', '.join(sorted(unknown))}")
    for lane_id, raw_source in mapping.items():
        if not isinstance(raw_source, str) or not raw_source.strip():
            raise RuntimeError(f"CAMERA_SOURCES has an invalid source for lane {lane_id}")
        sources[lane_id] = normalize_camera_source(raw_source)
    return sources


def run_multi_camera(lane_config: dict[str, dict[str, Any]], camera_sources: dict[str, int | str]) -> None:
    api_url = os.getenv("TRAFFIC_API_URL", "http://127.0.0.1:5001/api/traffic-update")
    frame_api_url = api_url.rsplit("/", 1)[0] + "/camera-frame"
    api_key = os.getenv("TRAFFIC_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("TRAFFIC_API_KEY is required to authenticate with the traffic API.")

    model_path = os.getenv("YOLO_MODEL", "yolov8n.pt")
    model = YOLO(model_path)
    confidence_threshold = float(os.getenv("YOLO_CONFIDENCE", "0.35"))
    if not 0 < confidence_threshold <= 1:
        raise RuntimeError("YOLO_CONFIDENCE must be greater than 0 and at most 1.")

    captures: dict[str, cv2.VideoCapture] = {}
    frame_delays: dict[str, float] = {lane_id: 1.0 / 25.0 for lane_id in camera_sources}
    last_frame_read_at: dict[str, float] = {}
    interval = max(0.2, float(os.getenv("UPDATE_INTERVAL_SECONDS", "1")))
    show_window = os.getenv("SHOW_WINDOW", "true").lower() in ("true", "1")
    session = requests.Session()
    session.headers.update({"X-API-Key": api_key})
    last_api_post = 0.0

    try:
        while True:
            started = time.monotonic()
            lane_frames: dict[str, tuple[Any, list[dict[str, Any]], float, float, str]] = {}

            for lane_id, source in camera_sources.items():
                capture = captures.get(lane_id)
                if capture is None or not capture.isOpened():
                    if capture is not None:
                        capture.release()
                    capture = cv2.VideoCapture(source)
                    captures[lane_id] = capture
                    if not capture.isOpened():
                        logger.error(
                            "Lane %s: unable to open camera source %s. Verify the device, URL, IP, port, stream path, and network.",
                            lane_id,
                            source,
                        )
                        lane_frames[lane_id] = (None, [], 0.0, 0.0, "unknown")
                        continue
                    fps = capture.get(cv2.CAP_PROP_FPS)
                    if fps and fps > 0:
                        frame_delays[lane_id] = 1.0 / fps

                is_local_file = isinstance(source, str) and "://" not in source and os.path.isfile(source)
                previous_read_at = last_frame_read_at.get(lane_id)
                if is_local_file and previous_read_at is not None:
                    frames_to_skip = max(
                        0,
                        int((time.monotonic() - previous_read_at) / frame_delays[lane_id]) - 1,
                    )
                    for _ in range(frames_to_skip):
                        if not capture.grab():
                            capture.set(cv2.CAP_PROP_POS_FRAMES, 0)
                            break

                ok, frame = capture.read()
                if not ok:
                    is_network_source = isinstance(source, str) and "://" in source
                    if is_local_file:
                        capture.set(cv2.CAP_PROP_POS_FRAMES, 0)
                        ok, frame = capture.read()
                    if not ok:
                        logger.error(
                            "Lane %s: source %s stopped returning frames.", lane_id, source
                        )
                        capture.release()
                        captures.pop(lane_id, None)
                        lane_frames[lane_id] = (None, [], 0.0, 0.0, "unknown")
                        continue
                last_frame_read_at[lane_id] = time.monotonic()

                detections: list[dict[str, Any]] = []
                emergency_confidence = 0.0
                emergency_class = "unknown"
                confidence_values: list[float] = []

                results = model.predict(
                    source=frame,
                    conf=confidence_threshold,
                    device=os.getenv("YOLO_DEVICE") or None,
                    imgsz=320,
                    verbose=False,
                )
                for result in results:
                    if result.boxes is None:
                        continue
                    for box in result.boxes:
                        class_id = int(box.cls.item())
                        confidence = float(box.conf.item())
                        label = str(model.names[class_id]).strip().lower().replace(" ", "_")
                        if label not in VEHICLE_CLASS_NAMES and label not in EMERGENCY_CLASS_NAMES:
                            continue
                        x1, y1, x2, y2 = (int(value) for value in box.xyxy[0].tolist())
                        cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                        cv2.putText(
                            frame,
                            f"{label} {confidence:.2f}",
                            (x1, max(15, y1 - 5)),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.5,
                            (0, 255, 0),
                            2,
                        )
                        detections.append({"vehicle_class": label, "confidence": round(confidence, 4)})
                        confidence_values.append(confidence)
                        if label in EMERGENCY_CLASS_NAMES and confidence >= EMERGENCY_CONFIDENCE:
                            if confidence > emergency_confidence:
                                emergency_confidence = confidence
                                emergency_class = label

                ai_confidence = sum(confidence_values) / len(confidence_values) if confidence_values else 0.0
                lane_frames[lane_id] = (frame, detections, ai_confidence, emergency_confidence, emergency_class)

            now = time.monotonic()
            if now - last_api_post >= interval:
                last_api_post = now
                lanes = []
                for lane_id, lane in lane_config.items():
                    frame, detections, ai_confidence, emergency_confidence, emergency_class = lane_frames.get(
                        lane_id, (None, [], 0.0, 0.0, "unknown")
                    )
                    count = len(detections)
                    score = min(100.0, count / lane["capacity"] * 100.0)
                    lanes.append({
                        "lane_id": lane_id,
                        "intersection_id": str(lane["intersection_id"]),
                        "vehicle_count": count,
                        "detections": detections,
                        "capacity": lane["capacity"],
                        "density": round(score, 2),
                        "density_level": density_level(score),
                        "ai_confidence": round(ai_confidence, 4),
                        "low_ai_confidence": ai_confidence > 0 and ai_confidence < LOW_AI_CONFIDENCE,
                        "emergency_detected": emergency_confidence >= EMERGENCY_CONFIDENCE,
                        "emergency_confidence": round(emergency_confidence, 4),
                        "emergency_class": emergency_class,
                    })
                try:
                    post_with_retry(session, api_url, {"source": "vision", "lanes": lanes})
                except requests.RequestException as err:
                    logger.error("Failed to send lane-specific vision traffic update: %s", err)

            files_payload = {}
            for lane_id, (frame, detections, *_rest) in lane_frames.items():
                if frame is None:
                    continue
                ok_frame, frame_buffer = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 68])
                if ok_frame:
                    files_payload[lane_id] = (f"{lane_id}.jpg", frame_buffer.tobytes(), "image/jpeg")
            if files_payload:
                try:
                    session.post(
                        frame_api_url,
                        files=files_payload,
                        timeout=0.35,
                    )
                except requests.RequestException:
                    pass

            if show_window:
                first_frame = next(
                    (frame for frame, *_rest in lane_frames.values() if frame is not None),
                    None,
                )
                if first_frame is not None:
                    try:
                        cv2.imshow("AI Traffic Vision Engine", first_frame)
                        if cv2.waitKey(1) & 0xFF == ord("q"):
                            break
                    except Exception:
                        pass

            target_frame_delay = max(
                1.0 / VISION_MAX_FPS,
                min(frame_delays.values(), default=1.0 / 25.0),
            )
            delay = target_frame_delay - (time.monotonic() - started)
            if delay > 0:
                time.sleep(delay)
    finally:
        for capture in captures.values():
            capture.release()
        if show_window:
            try:
                cv2.destroyAllWindows()
            except Exception:
                pass
        session.close()


def run() -> None:
    lane_config = load_lane_config()
    camera_sources = load_camera_sources(lane_config)
    if camera_sources is not None:
        run_multi_camera(lane_config, camera_sources)
        return

    camera_source = os.getenv("CAMERA_SOURCE", "0")
    source = normalize_camera_source(camera_source)

    api_url = os.getenv("TRAFFIC_API_URL", "http://127.0.0.1:5001/api/traffic-update")
    frame_api_url = api_url.rsplit("/", 1)[0] + "/camera-frame"
    show_window = os.getenv("SHOW_WINDOW", "true").lower() in ("true", "1")
    
    # Retrieve API key matching app.py settings
    api_key = os.getenv("TRAFFIC_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("TRAFFIC_API_KEY is required to authenticate with the traffic API.")

    model_path = os.getenv("YOLO_MODEL", "yolov8n.pt")
    model = YOLO(model_path)
    
    capture: cv2.VideoCapture | None = None
    interval = max(0.2, float(os.getenv("UPDATE_INTERVAL_SECONDS", "1")))
    confidence_threshold = float(os.getenv("YOLO_CONFIDENCE", "0.35"))
    if not 0 < confidence_threshold <= 1:
        raise RuntimeError("YOLO_CONFIDENCE must be greater than 0 and at most 1.")
    
    session = requests.Session()
    session.headers.update({
        "X-API-Key": api_key,
    })
    status = "offline"
    last_status_error: str | None = None
    last_api_post = 0.0
    last_frame_post = 0.0
    frame_delay = 1.0 / 25.0

    def report_source_status(source_status: str, message: str = "") -> None:
        nonlocal status, last_status_error
        if source_status == status and message == last_status_error:
            return
        for intersection_id in {
            str(lane["intersection_id"]) for lane in lane_config.values()
        }:
            try:
                post_with_retry(
                    session,
                    api_url.rsplit("/", 1)[0] + "/source-status",
                    {
                        "source": "vision",
                        "intersection_id": intersection_id,
                        "status": source_status,
                        "message": message,
                    },
                )
            except requests.RequestException as err:
                logger.error("Unable to report vision source status: %s", err)
                return
        status = source_status
        last_status_error = message

    logger.info("Vision engine started using model %s and source %s", model_path, source)

    try:
        while True:
            started = time.monotonic()
            if capture is None or not capture.isOpened():
                if capture is not None:
                    capture.release()
                capture = cv2.VideoCapture(source)
                if not capture.isOpened():
                    if isinstance(source, str) and "://" in source:
                        message = (
                            f"Unable to open mobile/network camera URL '{source}'. "
                            "Verify the phone IP, port, stream path, Wi-Fi network, and firewall."
                        )
                    elif isinstance(source, str):
                        message = f"Unable to open local camera/video source '{source}'. Verify the path or device index."
                    else:
                        message = f"Unable to open camera device index {source}. Verify that the camera is connected."
                    logger.error(message)
                    report_source_status("offline", message)
                    time.sleep(2)
                    continue
                fps = capture.get(cv2.CAP_PROP_FPS)
                if fps and fps > 0:
                    frame_delay = 1.0 / fps

            ok, frame = capture.read()
            if not ok:
                is_network_source = isinstance(source, str) and "://" in source
                is_local_file = isinstance(source, str) and not is_network_source and os.path.isfile(source)

                # Loop ordinary local video files; reconnect live URLs and webcams instead.
                if is_local_file:
                    capture.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    ok, frame = capture.read()
                if not ok:
                    if is_network_source:
                        message = (
                            f"Mobile/network camera URL '{source}' stopped returning frames. "
                            "Reconnect the phone stream and verify its IP and stream path."
                        )
                    else:
                        message = f"Camera/video source '{source}' stopped returning frames."
                    logger.error(message)
                    report_source_status("offline", message)
                    capture.release()
                    capture = None
                    time.sleep(2)
                    continue

            report_source_status("online")
            height, width = frame.shape[:2]
            polygons = {
                lane_id: [
                    (int(float(point[0]) * width), int(float(point[1]) * height))
                    for point in lane["roi"]
                ]
                for lane_id, lane in lane_config.items()
            }
            
            counts = {lane_id: 0 for lane_id in lane_config}
            detections = {lane_id: [] for lane_id in lane_config}
            emergency_confidence = {lane_id: 0.0 for lane_id in lane_config}
            emergency_class = {lane_id: "" for lane_id in lane_config}
            confidence_totals = {lane_id: 0.0 for lane_id in lane_config}
            confidence_counts = {lane_id: 0 for lane_id in lane_config}

            results = model.predict(
                source=frame,
                conf=confidence_threshold,
                device=os.getenv("YOLO_DEVICE") or None,
                imgsz=320,
                verbose=False,
            )
            
            for result in results:
                if result.boxes is None:
                    continue
                for box in result.boxes:
                    class_id = int(box.cls.item())
                    confidence = float(box.conf.item())
                    label = str(model.names[class_id]).strip().lower().replace(" ", "_")
                    
                    if label not in VEHICLE_CLASS_NAMES and label not in EMERGENCY_CLASS_NAMES:
                        continue
                        
                    x1, y1, x2, y2 = (int(value) for value in box.xyxy[0].tolist())
                    center = ((x1 + x2) // 2, (y1 + y2) // 2)
                    
                    # Draw bounding box on output display frame
                    cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                    cv2.putText(frame, f"{label} {confidence:.2f}", (x1, max(15, y1 - 5)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2)

                    for lane_id, polygon in polygons.items():
                        contour = np.array(polygon, dtype="int32")
                        if cv2.pointPolygonTest(contour, center, False) < 0:
                            continue
                        counts[lane_id] += 1
                        detections[lane_id].append(
                            {
                                "vehicle_class": label,
                                "confidence": round(confidence, 4),
                            }
                        )
                        confidence_totals[lane_id] += confidence
                        confidence_counts[lane_id] += 1
                        if label in EMERGENCY_CLASS_NAMES and confidence >= EMERGENCY_CONFIDENCE:
                            if confidence > emergency_confidence[lane_id]:
                                emergency_confidence[lane_id] = confidence
                                emergency_class[lane_id] = label
                        break

            # Color and Camera map for 4-lane / 4-camera view
            lane_meta = {
                "northbound": {"name": "CAM-01 [NORTH]", "color": (255, 190, 60)},
                "eastbound": {"name": "CAM-03 [EAST]", "color": (80, 240, 120)},
                "southbound": {"name": "CAM-02 [SOUTH]", "color": (50, 150, 255)},
                "westbound": {"name": "CAM-04 [WEST]", "color": (240, 80, 180)},
            }

            # Draw lane ROI polygon lines
            for lane_id, polygon in polygons.items():
                pts = np.array(polygon, np.int32).reshape((-1, 1, 2))
                meta = lane_meta.get(lane_id, {"name": lane_id.upper(), "color": (255, 100, 0)})
                color = meta["color"]
                cv2.polylines(frame, [pts], isClosed=True, color=color, thickness=2)
                pos_x = min(polygon, key=lambda p: p[1])[0] + 8
                pos_y = min(polygon, key=lambda p: p[1])[1] + 24
                cv2.putText(frame, f"{meta['name']}: {counts[lane_id]}", (pos_x, pos_y),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.52, color, 2)

            now = time.monotonic()
            if now - last_api_post >= interval:
                last_api_post = now
                lanes = []
                for lane_id, lane in lane_config.items():
                    score = min(100.0, counts[lane_id] / lane["capacity"] * 100.0)
                    confidence = emergency_confidence[lane_id]
                    ai_confidence = (
                        confidence_totals[lane_id] / confidence_counts[lane_id]
                        if confidence_counts[lane_id]
                        else 0.0
                    )
                    lanes.append(
                        {
                            "lane_id": lane_id,
                            "intersection_id": str(lane["intersection_id"]),
                            "vehicle_count": counts[lane_id],
                            "detections": detections[lane_id],
                            "capacity": lane["capacity"],
                            "density": round(score, 2),
                            "density_level": density_level(score),
                            "ai_confidence": round(ai_confidence, 4),
                            "low_ai_confidence": (
                                confidence_counts[lane_id] > 0
                                and ai_confidence < LOW_AI_CONFIDENCE
                            ),
                            "emergency_detected": confidence >= EMERGENCY_CONFIDENCE,
                            "emergency_confidence": round(confidence, 4),
                            "emergency_class": emergency_class[lane_id] or "unknown",
                        }
                    )

                try:
                    response = post_with_retry(
                        session,
                        api_url,
                        {"source": "vision", "lanes": lanes},
                    )
                except requests.RequestException as err:
                    logger.error("Failed to send vision traffic update: %s", err)

            # Stream live annotated camera frames (master + 4 individual lane cameras) at ~15-20 FPS
            if now - last_frame_post >= 1.0 / VISION_MAX_FPS:
                last_frame_post = now
                files_payload = {}

                # 1. Master overview frame
                ok_master, master_buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 65])
                if ok_master:
                    files_payload["master"] = ("master.jpg", master_buf.tobytes(), "image/jpeg")

                # 2. Individual cropped camera feeds for each of the 4 lanes
                for lane_id, lane in lane_config.items():
                    polygon = polygons.get(lane_id, [])
                    if not polygon:
                        continue
                    min_x = max(0, min(p[0] for p in polygon))
                    max_x = min(width, max(p[0] for p in polygon))
                    min_y = max(0, min(p[1] for p in polygon))
                    max_y = min(height, max(p[1] for p in polygon))
                    if max_x > min_x and max_y > min_y:
                        crop = frame[min_y:max_y, min_x:max_x]
                        crop_disp = cv2.resize(crop, (400, 240), interpolation=cv2.INTER_LINEAR)
                        meta = lane_meta.get(lane_id, {"name": lane_id.upper(), "color": (255, 100, 0)})
                        color = meta["color"]
                        # Top HUD banner on the lane camera
                        cv2.rectangle(crop_disp, (0, 0), (400, 28), (15, 22, 32), -1)
                        cv2.rectangle(crop_disp, (0, 0), (400, 28), color, 1)
                        cv2.circle(crop_disp, (12, 14), 4, (0, 240, 100), -1)
                        cv2.putText(crop_disp, f"{meta['name']} · {lane_id.upper()}", (22, 19),
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.42, (225, 235, 250), 1)
                        cv2.putText(crop_disp, f"COUNT: {counts[lane_id]}", (295, 19),
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.42, color, 2)

                        # Bottom HUD bar
                        score = min(100.0, counts[lane_id] / lane["capacity"] * 100.0)
                        cv2.rectangle(crop_disp, (0, 218), (400, 240), (12, 18, 26), -1)
                        cv2.putText(crop_disp, f"DENSITY: {score:.1f}% ({density_level(score)})", (8, 233),
                                    cv2.FONT_HERSHEY_SIMPLEX, 0.38, (160, 180, 205), 1)

                        ok_crop, crop_buf = cv2.imencode(".jpg", crop_disp, [cv2.IMWRITE_JPEG_QUALITY, 68])
                        if ok_crop:
                            data_bytes = crop_buf.tobytes()
                            files_payload[lane_id] = (f"{lane_id}.jpg", data_bytes, "image/jpeg")

                if files_payload:
                    try:
                        session.post(
                            frame_api_url,
                            files=files_payload,
                            headers={"X-API-Key": api_key},
                            timeout=0.35,
                        )
                    except Exception:
                        pass

            if show_window:
                try:
                    cv2.imshow("AI Traffic Vision Engine", frame)
                    if cv2.waitKey(1) & 0xFF == ord("q"):
                        logger.info("Quit command pressed.")
                        break
                except Exception:
                    pass

            delay = max(frame_delay, 1.0 / VISION_MAX_FPS) - (time.monotonic() - started)
            if delay > 0:
                time.sleep(delay)

    finally:
        if capture is not None:
            capture.release()
        if show_window:
            try:
                cv2.destroyAllWindows()
            except Exception:
                pass
        session.close()


if __name__ == "__main__":
    try:
        run()
    except KeyboardInterrupt:
        logger.info("Vision engine stopped.")
    except Exception:
        logger.exception("Vision engine failed")
        sys.exit(1)