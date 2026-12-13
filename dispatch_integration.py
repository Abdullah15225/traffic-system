import json
import logging
import os
import re
import threading
from collections.abc import Callable
from typing import Any
from urllib.parse import urlparse

import paho.mqtt.client as mqtt

logger = logging.getLogger("traffic-dispatch")

APPROACH_DIRECTIONS = {"northbound", "southbound", "eastbound", "westbound"}
REQUIRED_EVENT_FIELDS = {
    "incident_id",
    "unit_type",
    "approach_direction",
    "eta_seconds",
    "priority_level",
    "clear_event",
}

_mqtt_status_lock = threading.Lock()
_mqtt_status: dict[str, str] = {"state": "disabled", "topic": ""}


def validate_dispatch_event(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("A JSON object is required.")
    missing = REQUIRED_EVENT_FIELDS - payload.keys()
    if missing:
        raise ValueError(f"Missing dispatch field(s): {', '.join(sorted(missing))}.")

    incident_id = payload["incident_id"]
    unit_type = payload["unit_type"]
    direction = payload["approach_direction"]
    eta = payload["eta_seconds"]
    priority = payload["priority_level"]
    clear_event = payload["clear_event"]

    if not isinstance(incident_id, str) or not incident_id.strip() or len(incident_id) > 128:
        raise ValueError("incident_id must be a non-empty string of at most 128 characters.")
    if not isinstance(unit_type, str) or not unit_type.strip() or len(unit_type) > 80:
        raise ValueError("unit_type must be a non-empty string of at most 80 characters.")
    if not isinstance(direction, str) or direction.lower() not in APPROACH_DIRECTIONS:
        raise ValueError("approach_direction must identify a configured junction approach.")
    if isinstance(eta, bool) or not isinstance(eta, int) or not 0 <= eta <= 86400:
        raise ValueError("eta_seconds must be an integer between 0 and 86400.")
    if isinstance(priority, bool) or not isinstance(priority, int) or not 1 <= priority <= 5:
        raise ValueError("priority_level must be an integer from 1 to 5.")
    if not isinstance(clear_event, bool):
        raise ValueError("clear_event must be a boolean.")

    return {
        "incident_id": incident_id.strip(),
        "unit_type": unit_type.strip(),
        "approach_direction": direction.lower(),
        "eta_seconds": eta,
        "priority_level": priority,
        "clear_event": clear_event,
    }


def mqtt_status() -> dict[str, str]:
    with _mqtt_status_lock:
        return dict(_mqtt_status)


def start_mqtt_dispatch_listener(
    on_event: Callable[[str, dict[str, Any]], None],
) -> mqtt.Client | None:
    broker_url = os.getenv("MQTT_BROKER_URL", "").strip()
    if not broker_url:
        return None

    parsed = urlparse(broker_url)
    if parsed.scheme not in {"mqtt", "mqtts"} or not parsed.hostname:
        raise ValueError("MQTT_BROKER_URL must use mqtt:// or mqtts:// and include a host.")
    secure = parsed.scheme == "mqtts"
    username = os.getenv("MQTT_USERNAME", "")
    password = os.getenv("MQTT_PASSWORD", "")
    if (username or password) and not secure:
        raise ValueError("MQTT credentials require a TLS broker URL (mqtts://).")
    if not secure and parsed.hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("Non-local MQTT brokers must use TLS (mqtts://).")

    topic = os.getenv("MQTT_DISPATCH_TOPIC", "dispatch/junction/+/preemption").strip()
    topic_parts = topic.split("/")
    if (
        len(topic_parts) != 4
        or topic_parts[0:2] != ["dispatch", "junction"]
        or topic_parts[3] != "preemption"
        or (
            topic_parts[2] != "+"
            and not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", topic_parts[2])
        )
    ):
        raise ValueError(
            "MQTT_DISPATCH_TOPIC must be dispatch/junction/{id}/preemption "
            "or dispatch/junction/+/preemption."
        )
    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
        client_id=os.getenv("MQTT_CLIENT_ID", "traffic-system-dispatch"),
    )
    if username or password:
        client.username_pw_set(username, password)
    if secure:
        client.tls_set()

    def on_connect(client, _userdata, _flags, reason_code, _properties):
        with _mqtt_status_lock:
            _mqtt_status.update(
                state="connected" if not reason_code.is_failure else "connection_failed",
                topic=topic,
            )
        if reason_code.is_failure:
            logger.error("MQTT dispatch broker connection was rejected.")
            return
        result = client.subscribe(topic, qos=1)[0]
        if result != mqtt.MQTT_ERR_SUCCESS:
            logger.error("Could not subscribe to the configured MQTT dispatch topic.")
            with _mqtt_status_lock:
                _mqtt_status["state"] = "subscription_failed"

    def on_disconnect(client, _userdata, _disconnect_flags, reason_code, _properties):
        with _mqtt_status_lock:
            _mqtt_status.update(state="disconnected", topic=topic)
        if reason_code.is_failure:
            logger.warning("MQTT dispatch broker disconnected; the client will reconnect.")

    def on_message(client, _userdata, message):
        if len(message.payload) > 8192:
            logger.warning("Ignoring oversized MQTT dispatch event.")
            return
        parts = message.topic.split("/")
        if len(parts) != 4 or parts[0] != "dispatch" or parts[1] != "junction" or parts[3] != "preemption":
            logger.warning("Ignoring MQTT message on an unexpected dispatch topic.")
            return
        try:
            payload = json.loads(message.payload.decode("utf-8"))
            event = validate_dispatch_event(payload)
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
            logger.warning("Ignoring invalid MQTT dispatch event: %s", exc)
            return
        on_event(parts[2], event)

    client.on_connect = on_connect
    client.on_disconnect = on_disconnect
    client.on_message = on_message
    with _mqtt_status_lock:
        _mqtt_status.update(state="connecting", topic=topic)
    port = parsed.port or (8883 if secure else 1883)
    client.connect_async(parsed.hostname, port, keepalive=30)
    client.loop_start()
    return client
