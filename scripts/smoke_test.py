#!/usr/bin/env python3
import json
import os
import sys
import uuid
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))
load_dotenv(PROJECT_ROOT / ".env")

API_BASE_URL = os.getenv("API_BASE_URL", "http://127.0.0.1:5001").rstrip("/")
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
results: list[tuple[str, bool, str]] = []


def report(name: str, passed: bool, detail: str) -> None:
    results.append((name, passed, detail))
    print(f"[{'PASS' if passed else 'FAIL'}] {name}: {detail}")


def finish() -> int:
    passed = sum(result[1] for result in results)
    failed = len(results) - passed
    print(f"\nSmoke test summary: {passed} passed, {failed} failed.")
    return 0 if failed == 0 else 1


def request_json(
    path: str,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: dict[str, Any] | None = None,
) -> tuple[int, dict[str, Any]]:
    request_headers = dict(headers or {})
    payload = None
    if body is not None:
        payload = json.dumps(body).encode("utf-8")
        request_headers["Content-Type"] = "application/json"
    request = Request(
        f"{API_BASE_URL}{path}",
        data=payload,
        headers=request_headers,
        method=method,
    )
    try:
        with urlopen(request, timeout=8) as response:
            response_body = response.read()
            return response.status, json.loads(response_body) if response_body else {}
    except HTTPError as exc:
        response_body = exc.read()
        try:
            parsed_body = json.loads(response_body) if response_body else {}
        except json.JSONDecodeError:
            parsed_body = {}
        return exc.code, parsed_body


def main() -> int:
    parsed_base = urlparse(API_BASE_URL)
    if parsed_base.scheme != "http" or parsed_base.hostname not in LOCAL_HOSTS:
        report(
            "Local API target",
            False,
            "API_BASE_URL must use http://localhost, 127.0.0.1, or ::1.",
        )
        return finish()
    report("Local API target", True, API_BASE_URL)

    try:
        status, health = request_json("/api/health")
        health_ok = status == 200 and health.get("status") == "ok" and health.get("database") == "ok"
        report(
            "API and database health",
            health_ok,
            f"HTTP {status}; API={health.get('status')}, database={health.get('database')}",
        )
    except (OSError, URLError, json.JSONDecodeError) as exc:
        report("API and database health", False, str(exc))
        return finish()

    try:
        from flask_jwt_extended import create_access_token
        from app import app

        with app.app_context():
            token = create_access_token(
                identity="local-smoke-test",
                additional_claims={"role": "ADMIN"},
            )
    except (ImportError, RuntimeError, ValueError) as exc:
        report("Local API authentication", False, f"Could not create a local test token: {exc}")
        return finish()

    auth_headers = {"Authorization": f"Bearer {token}"}
    try:
        status, controller = request_json("/api/controller/status", headers=auth_headers)
        controller_ok = (
            status == 200
            and controller.get("provider") in {"simulator", "ntcip1202"}
            and controller.get("hardware_connected") is False
            and controller.get("write_commands_enabled") is False
        )
        report(
            "Controller status and safety",
            controller_ok,
            f"HTTP {status}; provider={controller.get('provider')}, "
            f"hardware_connected={controller.get('hardware_connected')}, "
            f"writes={controller.get('write_commands_enabled')}",
        )
    except (OSError, URLError, json.JSONDecodeError) as exc:
        report("Controller status and safety", False, str(exc))

    try:
        status, vision = request_json("/api/vision-engine/status", headers=auth_headers)
        streaming_lanes = vision.get("streaming_lanes") or []
        vision_ok = status == 200 and vision.get("running") is True and vision.get("streaming") is True
        report(
            "Vision engine and camera stream",
            vision_ok,
            f"HTTP {status}; running={vision.get('running')}, "
            f"streaming={vision.get('streaming')}, active lanes={len(streaming_lanes)}",
        )
    except (OSError, URLError, json.JSONDecodeError) as exc:
        report("Vision engine and camera stream", False, str(exc))

    webhook_secret = os.getenv("DISPATCH_WEBHOOK_SECRET", "").strip()
    if not webhook_secret:
        report("Dispatch webhook and audit log", False, "Set DISPATCH_WEBHOOK_SECRET in .env.")
    else:
        incident_id = f"local-smoke-{uuid.uuid4().hex[:12]}"
        event = {
            "intersection_id": os.getenv("SMOKE_TEST_INTERSECTION_ID", "demo-junction"),
            "incident_id": incident_id,
            "unit_type": "ambulance",
            "approach_direction": "northbound",
            "eta_seconds": 60,
            "priority_level": 3,
            "clear_event": False,
        }
        try:
            status, dispatch = request_json(
                "/api/dispatch/events",
                method="POST",
                headers={"X-Dispatch-Secret": webhook_secret},
                body=event,
            )
            accepted = (
                status == 202
                and dispatch.get("operator_confirmation_required") is True
                and dispatch.get("automatic_preemption") is False
            )
            if not accepted:
                report(
                    "Dispatch webhook and audit log",
                    False,
                    f"POST returned HTTP {status}; event was not accepted as review-only.",
                )
            else:
                status, history = request_json("/api/dispatch/events", headers=auth_headers)
                logged = status == 200 and any(
                    row.get("incident_id") == incident_id
                    for row in history.get("events", [])
                )
                report(
                    "Dispatch webhook and audit log",
                    logged,
                    f"POST HTTP 202; operator confirmation required; "
                    f"automatic preemption={dispatch.get('automatic_preemption')}; "
                    f"event recorded={logged}",
                )
        except (OSError, URLError, json.JSONDecodeError) as exc:
            report("Dispatch webhook and audit log", False, str(exc))

    return finish()


if __name__ == "__main__":
    raise SystemExit(main())
