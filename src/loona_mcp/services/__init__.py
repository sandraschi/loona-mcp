"""Hardware reverse engineering services - ADB bridge and motor controller backends."""

from __future__ import annotations

import shutil
import subprocess
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from loona_mcp.config import config
from loona_mcp.models import ADBDevice, MotorState


class ADBBridge:
    """Bridge to ADB for Loona's Android OS.

    Resolves the configured ADB binary (or `config.resolved_adb`) and executes
    `adb devices`, `adb connect`, and `adb shell` commands with bounded timeouts.
    """

    def __init__(self, adb_path: str | None = None, serial: str | None = None, timeout: int = 15):
        self.adb_path: str = adb_path or config.resolved_adb
        self.serial: str | None = serial
        self.timeout: int = timeout

    def _resolve_binary(self) -> str | None:
        if Path(self.adb_path).is_file():
            return self.adb_path
        return shutil.which(self.adb_path)

    def _base_cmd(self, serial: str | None = None) -> list[str]:
        binary = self._resolve_binary()
        if not binary:
            raise FileNotFoundError(
                f"adb executable not found ({self.adb_path}). "
                "Install Android Platform Tools (winget install Google.PlatformTools)."
            )
        cmd = [binary]
        target_serial = serial or self.serial
        if target_serial:
            cmd.extend(["-s", target_serial])
        return cmd

    def devices(self) -> list[ADBDevice]:
        """Return parsed devices from `adb devices -l`."""
        binary = self._resolve_binary()
        if not binary:
            return []
        try:
            proc = subprocess.run(
                [binary, "devices", "-l"],
                capture_output=True,
                text=True,
                timeout=self.timeout,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            return []
        if proc.returncode != 0:
            return []

        found: list[ADBDevice] = []
        for raw_line in (proc.stdout or "").splitlines():
            line = raw_line.strip()
            if not line or line.lower().startswith("list of devices") or line.startswith("*"):
                continue
            parts = line.split()
            if len(parts) >= 2:
                found.append(
                    ADBDevice(
                        serial=parts[0],
                        state=parts[1],
                        details=" ".join(parts[2:]),
                    )
                )
        return found

    @property
    def available(self) -> bool:
        """True if the adb binary is reachable and at least one device is in `device` state."""
        return any(dev.is_ready for dev in self.devices())

    def connect(self, host: str, port: int = 5555) -> dict[str, Any]:
        """Connect to a wireless ADB target (`host:port`)."""
        try:
            binary = self._resolve_binary()
            if not binary:
                return {"success": False, "error": f"adb executable not found: {self.adb_path}"}
            proc = subprocess.run(
                [binary, "connect", f"{host}:{port}"],
                capture_output=True,
                text=True,
                timeout=self.timeout,
                check=False,
            )
            stdout = (proc.stdout or "").strip()
            stderr = (proc.stderr or "").strip()
            connected = proc.returncode == 0 and (
                "connected to" in stdout.lower() or "already connected" in stdout.lower()
            )
            return {
                "success": connected,
                "target": f"{host}:{port}",
                "returncode": proc.returncode,
                "stdout": stdout,
                "stderr": stderr,
            }
        except (OSError, subprocess.TimeoutExpired) as exc:
            return {"success": False, "target": f"{host}:{port}", "error": str(exc)}

    def shell(self, command: str, serial: str | None = None, timeout: int | None = None) -> dict[str, Any]:
        """Run a shell command on the connected Loona device via ADB."""
        try:
            cmd = [*self._base_cmd(serial=serial), "shell", command]
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout or self.timeout,
                check=False,
            )
            return {
                "success": proc.returncode == 0,
                "command": command,
                "returncode": proc.returncode,
                "stdout": (proc.stdout or "").strip(),
                "stderr": (proc.stderr or "").strip(),
            }
        except (FileNotFoundError, OSError, subprocess.TimeoutExpired) as exc:
            return {"success": False, "command": command, "error": str(exc)}


class MotorController(ABC):
    """Abstract motor controller interface for Loona's 6-DOF actuators.

    Concrete backends:
    - `PilotMotorController`: WiFi/TLS pilot protocol via the vendored Loona-Robot controller.
    - `ADBMotorController`: Phase 1 sysfs PWM / I2C inspection and control via `ADBBridge`.
    """

    @abstractmethod
    def read_state(self) -> MotorState:
        """Query current motor / session state."""

    @abstractmethod
    def stop(self) -> dict[str, Any]:
        """Immediately halt all motion."""

    @abstractmethod
    def move(self, direction: str, *, observed_ready: bool = False) -> dict[str, Any]:
        """Drive wheels (`forward`, `backward`, `left`, `right`)."""

    @abstractmethod
    def pose(self, axis: str, position: int, *, observed_ready: bool = False) -> dict[str, Any]:
        """Position an expressive axis (`head`, `left-ear`, `right-ear`)."""


class PilotMotorController(MotorController):
    """Motor controller backed by `loona_mcp.tools.pilot_tool.run_operation`."""

    def read_state(self) -> MotorState:
        from loona_mcp.tools.pilot_tool import run_operation

        res = run_operation("status")
        if not res.get("success"):
            return MotorState(backend="pilot", connected=False, raw=res)
        return MotorState(
            backend="pilot",
            connected=bool(res.get("connected", False)),
            session_open=bool(res.get("session_open", False)),
            raw=res,
        )

    def stop(self) -> dict[str, Any]:
        from loona_mcp.tools.pilot_tool import run_operation

        return run_operation("stop")

    def move(self, direction: str, *, observed_ready: bool = False) -> dict[str, Any]:
        from loona_mcp.tools.pilot_tool import run_operation

        return run_operation("move", direction=direction, observed_ready=observed_ready)

    def pose(self, axis: str, position: int, *, observed_ready: bool = False) -> dict[str, Any]:
        from loona_mcp.tools.pilot_tool import run_operation

        return run_operation("pose", axis=axis, position=position, observed_ready=observed_ready)


class ADBMotorController(MotorController):
    """Phase 1 motor controller inspecting/driving sysfs PWM & I2C nodes over ADB."""

    def __init__(self, bridge: ADBBridge | None = None):
        self.bridge = bridge or ADBBridge()

    def probe_sysfs(self) -> dict[str, Any]:
        """List PWM chips and I2C buses exposed by Loona's Linux kernel."""
        if not self.bridge.available:
            return {"success": False, "error": "No ready ADB device connected."}
        pwm = self.bridge.shell("ls -la /sys/class/pwm 2>&1")
        i2c = self.bridge.shell("ls -la /dev/i2c* 2>&1")
        return {
            "success": pwm["success"] or i2c["success"],
            "pwm": pwm.get("stdout", ""),
            "i2c": i2c.get("stdout", ""),
        }

    def read_state(self) -> MotorState:
        if not self.bridge.available:
            return MotorState(backend="adb_sysfs", connected=False, raw={"error": "No ready ADB device"})
        probe = self.probe_sysfs()
        return MotorState(backend="adb_sysfs", connected=True, raw=probe)

    def stop(self) -> dict[str, Any]:
        if not self.bridge.available:
            return {"success": False, "error": "No ready ADB device connected."}
        # Disable all exported PWM channels safely (best-effort kernel stop).
        return self.bridge.shell('for p in /sys/class/pwm/pwmchip*/pwm*/enable; do [ -w "$p" ] && echo 0 > "$p"; done')

    def move(self, direction: str, *, observed_ready: bool = False) -> dict[str, Any]:
        if not observed_ready:
            return {
                "success": False,
                "error": "Confirm the floor is clear by passing observed_ready=True before moving.",
            }
        if not self.bridge.available:
            return {"success": False, "error": "No ready ADB device connected."}
        return {
            "success": False,
            "error": (
                f"Direct ADB sysfs drive for '{direction}' requires mapped PWM/I2C register IDs from "
                "probe_sysfs(); use PilotMotorController for verified motion."
            ),
        }

    def pose(self, axis: str, position: int, *, observed_ready: bool = False) -> dict[str, Any]:
        if not observed_ready:
            return {
                "success": False,
                "error": "Confirm the floor is clear by passing observed_ready=True before posing.",
            }
        if not self.bridge.available:
            return {"success": False, "error": "No ready ADB device connected."}
        return {
            "success": False,
            "error": (
                f"Direct ADB sysfs pose for '{axis}'={position} requires mapped actuator channels from "
                "probe_sysfs(); use PilotMotorController for verified motion."
            ),
        }


__all__ = [
    "ADBBridge",
    "ADBMotorController",
    "MotorController",
    "PilotMotorController",
]
