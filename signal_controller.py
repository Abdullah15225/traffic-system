from dataclasses import dataclass
from typing import Protocol


class SignalControllerAdapter(Protocol):
    def describe(self) -> dict[str, str | bool]:
        """Return provider capability and connection status without issuing commands."""


@dataclass(frozen=True)
class SimulatorControllerAdapter:
    def describe(self) -> dict[str, str | bool]:
        return {
            "provider": "simulator",
            "label": "Software simulator",
            "status": "active",
            "connected": True,
            "read_only": True,
            "hardware_connected": False,
            "write_commands_enabled": False,
            "message": "Software state only; no physical signal controller is connected.",
        }


@dataclass(frozen=True)
class Ntcip1202ReadOnlyAdapter:
    host: str

    def describe(self) -> dict[str, str | bool]:
        configured = bool(self.host)
        return {
            "provider": "ntcip1202",
            "label": "NTCIP 1202 read-only adapter",
            "status": "staged" if configured else "not_configured",
            "connected": False,
            "read_only": True,
            "hardware_connected": False,
            "write_commands_enabled": False,
            "message": (
                "A controller host is configured, but polling remains inactive until an "
                "approved device and OID map are configured."
                if configured
                else "No controller is installed; telemetry polling is inactive."
            ),
        }


def create_controller_adapter(provider: str, host: str = "") -> SignalControllerAdapter:
    normalized_provider = provider.strip().lower()
    if normalized_provider == "simulator":
        return SimulatorControllerAdapter()
    if normalized_provider == "ntcip1202":
        return Ntcip1202ReadOnlyAdapter(host=host.strip())
    raise ValueError("SIGNAL_CONTROLLER_PROVIDER must be 'simulator' or 'ntcip1202'.")
