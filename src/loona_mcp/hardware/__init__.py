"""KEYi Tech Loona (KY004) hardware specifications and actuator/sensor maps."""

from __future__ import annotations

from loona_mcp.models import MotorSpec, SensorSpec

KY004_SPECS: dict[str, object] = {
    "model": "KY004",
    "manufacturer": "KEYi Tech",
    "soc": "Rockchip RV1126",
    "os": "Android (Linux kernel)",
    "dof": 6,
    "footprint_m": 0.21,
    "wireless": "WiFi 2.4GHz + BLE",
}

KNOWN_PORTS: dict[int, str] = {
    5555: "Wireless ADB (open on select firmwares)",
    9676: "TLS 1.3 mTLS control endpoint (CN=KY004, O=KEYi)",
    13579: "Binary TCP stream (10-byte greeting ff..017f)",
    24680: "Binary TCP stream (10-byte greeting ff..017f)",
    49152: "Binary TCP stream (10-byte greeting ff..017f)",
}

KNOWN_MOTORS: tuple[MotorSpec, ...] = (
    MotorSpec("left_wheel", "wheels", "brushless DC", "3-phase driver IC"),
    MotorSpec("right_wheel", "wheels", "brushless DC", "3-phase driver IC"),
    MotorSpec("body_pitch", "body", "brushed DC", "H-bridge with encoder", axis="head"),
    MotorSpec("body_posture", "body", "brushed DC", "H-bridge with encoder"),
    MotorSpec("left_ear", "ears", "brushed DC planetary", "H-bridge", axis="left-ear"),
    MotorSpec("right_ear", "ears", "brushed DC planetary", "H-bridge", axis="right-ear"),
)

KNOWN_SENSORS: tuple[SensorSpec, ...] = (
    SensorSpec("720p RGB Camera", "MIPI CSI", "head board"),
    SensorSpec("3D ToF Sensor", "I2C + MIPI", "head board"),
    SensorSpec("4-Mic Array", "I2S/TDM", "head board"),
    SensorSpec("6-Axis IMU", "I2C/SPI", "body board"),
    SensorSpec("Touch Sensors", "Capacitive / GPIO", "head & body shell"),
    SensorSpec("Cliff / Drop Sensors", "IR / ADC", "chassis underside"),
)


def get_motor_spec(motor_id: str) -> MotorSpec | None:
    """Return the MotorSpec matching `motor_id`, or None if unknown."""
    for spec in KNOWN_MOTORS:
        if spec.id == motor_id:
            return spec
    return None


def get_sensor_spec(name: str) -> SensorSpec | None:
    """Return the first SensorSpec whose name contains `name` (case-insensitive)."""
    needle = name.lower()
    for spec in KNOWN_SENSORS:
        if needle in spec.name.lower():
            return spec
    return None


__all__ = [
    "KNOWN_MOTORS",
    "KNOWN_PORTS",
    "KNOWN_SENSORS",
    "KY004_SPECS",
    "get_motor_spec",
    "get_sensor_spec",
]
