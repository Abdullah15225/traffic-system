import unittest
from unittest.mock import patch

from flask_jwt_extended import create_access_token

import app as traffic_app


class SignalConfirmationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with traffic_app.app.app_context():
            cls.token = create_access_token(
                identity="confirmation-test",
                additional_claims={"role": "ADMIN"},
            )
        cls.client = traffic_app.app.test_client()
        cls.headers = {"Authorization": f"Bearer {cls.token}"}

    def test_manual_override_requires_operator_confirmation(self):
        response = self.client.post(
            "/api/manual-override",
            headers=self.headers,
            json={
                "intersection_id": "demo-junction",
                "lane_id": "northbound",
                "signal_state": "GREEN",
            },
        )
        self.assertEqual(response.status_code, 428)

    def test_release_override_requires_operator_confirmation(self):
        response = self.client.post(
            "/api/release-override",
            headers=self.headers,
            json={"intersection_id": "demo-junction"},
        )
        self.assertEqual(response.status_code, 428)

    def test_emergency_resolution_requires_operator_confirmation(self):
        response = self.client.post(
            "/api/emergency-resolution",
            headers=self.headers,
            json={"intersection_id": "demo-junction", "lane_id": "northbound"},
        )
        self.assertEqual(response.status_code, 428)

    def test_dispatch_webhook_rejects_an_invalid_secret(self):
        with patch.object(traffic_app, "DISPATCH_WEBHOOK_SECRET", "test-secret"):
            response = self.client.post(
                "/api/dispatch/webhook/demo-junction",
                headers={"X-Dispatch-Secret": "wrong-secret"},
                json={},
            )
        self.assertEqual(response.status_code, 401)

    def test_dispatch_events_post_records_review_only_event(self):
        event = {
            "intersection_id": "demo-junction",
            "incident_id": "test-incoming-event",
            "unit_type": "ambulance",
            "approach_direction": "northbound",
            "eta_seconds": 60,
            "priority_level": 3,
            "clear_event": False,
        }
        recorded = {
            "dispatch_event_id": 41,
            **event,
            "source": "REST",
            "operator_confirmation_required": True,
            "automatic_preemption": False,
        }
        with (
            patch.object(traffic_app, "DISPATCH_WEBHOOK_SECRET", "test-secret"),
            patch.object(traffic_app, "_record_dispatch_event", return_value=recorded),
            patch.object(traffic_app, "_apply_signals_locked") as apply_signals,
        ):
            response = self.client.post(
                "/api/dispatch/events",
                headers={"X-Dispatch-Secret": "test-secret"},
                json=event,
            )
        self.assertEqual(response.status_code, 202)
        self.assertFalse(response.json["automatic_preemption"])
        apply_signals.assert_not_called()

    def test_emergency_simulation_is_disabled_by_default(self):
        with patch.object(traffic_app, "EMERGENCY_SIMULATION_ENABLED", False):
            response = self.client.post(
                "/api/emergency/simulate",
                headers=self.headers,
                json={"operator_confirmed": True},
            )
        self.assertEqual(response.status_code, 404)

    def test_emergency_simulation_requires_operator_confirmation(self):
        with patch.object(traffic_app, "EMERGENCY_SIMULATION_ENABLED", True):
            response = self.client.post(
                "/api/emergency/simulate",
                headers=self.headers,
                json={
                    "intersection_id": "demo-junction",
                    "lane_id": "northbound",
                    "vehicle_class": "ambulance",
                },
            )
        self.assertEqual(response.status_code, 428)


if __name__ == "__main__":
    unittest.main()
