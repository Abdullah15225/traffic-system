import os
import unittest
from unittest.mock import patch

from dispatch_integration import start_mqtt_dispatch_listener, validate_dispatch_event


class DispatchEventValidationTests(unittest.TestCase):
    def setUp(self):
        self.payload = {
            "incident_id": "incident-123",
            "unit_type": "ambulance",
            "approach_direction": "NORTHBOUND",
            "eta_seconds": 45,
            "priority_level": 5,
            "clear_event": False,
        }

    def test_valid_event_is_normalized(self):
        event = validate_dispatch_event(self.payload)
        self.assertEqual(event["approach_direction"], "northbound")
        self.assertEqual(event["incident_id"], "incident-123")

    def test_missing_fields_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "Missing dispatch field"):
            validate_dispatch_event({"incident_id": "incident-123"})

    def test_bool_is_not_accepted_as_numeric_priority_or_eta(self):
        for field in ("eta_seconds", "priority_level"):
            with self.subTest(field=field):
                payload = {**self.payload, field: True}
                with self.assertRaises(ValueError):
                    validate_dispatch_event(payload)

    def test_unknown_approach_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "approach_direction"):
            validate_dispatch_event({**self.payload, "approach_direction": "unknown"})


class MqttConfigurationTests(unittest.TestCase):
    def test_empty_broker_disables_mqtt_listener(self):
        with patch.dict(os.environ, {"MQTT_BROKER_URL": ""}):
            self.assertIsNone(start_mqtt_dispatch_listener(lambda _intersection, _event: None))

    def test_remote_plaintext_broker_rejects_credentials(self):
        environment = {
            "MQTT_BROKER_URL": "mqtt://broker.example:1883",
            "MQTT_USERNAME": "dispatch",
            "MQTT_PASSWORD": "not-a-real-secret",
        }
        with patch.dict(os.environ, environment):
            with self.assertRaisesRegex(ValueError, "require a TLS broker URL"):
                start_mqtt_dispatch_listener(lambda _intersection, _event: None)


if __name__ == "__main__":
    unittest.main()
