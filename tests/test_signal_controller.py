import unittest

from signal_controller import (
    Ntcip1202ReadOnlyAdapter,
    SimulatorControllerAdapter,
    create_controller_adapter,
)


class SignalControllerAdapterTests(unittest.TestCase):
    def test_simulator_never_claims_physical_hardware(self):
        status = create_controller_adapter("simulator").describe()
        self.assertTrue(status["connected"])
        self.assertFalse(status["hardware_connected"])
        self.assertFalse(status["write_commands_enabled"])

    def test_ntcip_adapter_is_read_only_and_inactive_without_hardware(self):
        adapter = create_controller_adapter("ntcip1202", "controller.local")
        self.assertIsInstance(adapter, Ntcip1202ReadOnlyAdapter)
        status = adapter.describe()
        self.assertFalse(status["connected"])
        self.assertTrue(status["read_only"])
        self.assertFalse(status["write_commands_enabled"])

    def test_unknown_provider_is_not_silently_replaced(self):
        with self.assertRaisesRegex(ValueError, "SIGNAL_CONTROLLER_PROVIDER"):
            create_controller_adapter("unknown")


if __name__ == "__main__":
    unittest.main()
