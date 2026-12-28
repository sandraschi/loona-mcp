"""Typed data models for Loona (KY004) hardware, ADB, and protocol state."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class ADBDevice:
    """A single device row parsed from `adb devices -l`."""

    serial: str
    state: str
    details: str = ""

    @property
    def is_ready(self) -> bool:
        return self.state == "device"


@dataclass(frozen=True)
class MotorSpec:
    """Static specification for one of Loona's 6 actuators."""

    id: str
    group: str
    motor_type: str
    control: str
    axis: str | None = None


@dataclass(frozen=True)
class SensorSpec:
    """Static specification for an onboard KY004 sensor."""

    name: str
    interface: str
    location: str
    driver_chip: str = "unknown"


@dataclass
class MotorState:
    """Live or queried actuator state snapshot."""

    backend: str
    connected: bool
    session_open: bool = False
    head_pos: int | None = None
    left_ear_pos: int | None = None
    right_ear_pos: int | None = None
    battery_pct: int | None = None
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ProtocolFrame:
    """Decoded framing header for Loona's binary TCP stream (ports 13579/24680/49152)."""

    raw_hex: str
    length: int
    starts_with_ff: bool
    ends_with_7f: bool
    is_greeting: bool

    @classmethod
    def from_bytes(cls, data: bytes) -> ProtocolFrame:
        greeting = bytes.fromhex("ff00000000000000017f")
        return cls(
            raw_hex=data.hex(),
            length=len(data),
            starts_with_ff=len(data) > 0 and data[0] == 0xFF,
            ends_with_7f=len(data) > 0 and data[-1] == 0x7F,
            is_greeting=data.startswith(greeting),
        )


__all__ = [
    "ADBDevice",
    "MotorSpec",
    "MotorState",
    "ProtocolFrame",
    "SensorSpec",
]
