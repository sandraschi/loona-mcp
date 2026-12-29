"""Unit tests for loona_mcp.services, models, and hardware specs."""

from __future__ import annotations

import subprocess
from unittest.mock import patch

from loona_mcp.hardware import KNOWN_MOTORS, KNOWN_PORTS, KNOWN_SENSORS, KY004_SPECS, get_motor_spec, get_sensor_spec
from loona_mcp.models import ADBDevice, MotorState, ProtocolFrame
from loona_mcp.services import ADBBridge, ADBMotorController, PilotMotorController


def test_models_and_hardware_specs():
    assert KY004_SPECS["model"] == "KY004"
    assert len(KNOWN_MOTORS) == 6
    assert 9676 in KNOWN_PORTS
    assert len(KNOWN_SENSORS) >= 4
    assert get_motor_spec("left_wheel") is not None
    assert get_motor_spec("nonexistent") is None
    assert get_sensor_spec("tof") is not None
    assert get_sensor_spec("lidar") is None

    frame = ProtocolFrame.from_bytes(bytes.fromhex("ff00000000000000017f"))
    assert frame.is_greeting is True
    assert frame.starts_with_ff is True
    assert frame.ends_with_7f is True
    assert frame.length == 10


def test_adb_bridge_devices_and_available():
    fake_out = "List of devices attached\n192.168.1.50:5555\tdevice product:ky004\n"
    completed = subprocess.CompletedProcess(args=["adb", "devices", "-l"], returncode=0, stdout=fake_out, stderr="")
    bridge = ADBBridge(adb_path="adb")
    with (
        patch.object(bridge, "_resolve_binary", return_value="/usr/bin/adb"),
        patch("loona_mcp.services.subprocess.run", return_value=completed),
    ):
        devs = bridge.devices()
        assert len(devs) == 1
        assert devs[0] == ADBDevice(serial="192.168.1.50:5555", state="device", details="product:ky004")
        assert bridge.available is True


def test_adb_bridge_unavailable_when_missing_binary():
    bridge = ADBBridge(adb_path="definitely_not_installed_adb_bin")
    with patch.object(bridge, "_resolve_binary", return_value=None):
        assert bridge.devices() == []
        assert bridge.available is False
        res = bridge.shell("uname -a")
        assert res["success"] is False
        assert "not found" in res["error"]


def test_adb_bridge_shell_and_connect():
    bridge = ADBBridge(adb_path="adb", serial="KY004-01")
    ok_proc = subprocess.CompletedProcess(args=[], returncode=0, stdout="Linux rv1126\n", stderr="")
    conn_proc = subprocess.CompletedProcess(args=[], returncode=0, stdout="connected to 10.0.0.5:5555\n", stderr="")
    with patch.object(bridge, "_resolve_binary", return_value="/usr/bin/adb"):
        with patch("loona_mcp.services.subprocess.run", return_value=ok_proc) as mock_run:
            res = bridge.shell("uname -a")
            assert res["success"] is True
            assert res["stdout"] == "Linux rv1126"
            assert mock_run.call_args.args[0] == ["/usr/bin/adb", "-s", "KY004-01", "shell", "uname -a"]

        with patch("loona_mcp.services.subprocess.run", return_value=conn_proc):
            conn = bridge.connect("10.0.0.5", 5555)
            assert conn["success"] is True


def test_adb_motor_controller_safety_and_offline():
    bridge = ADBBridge(adb_path="adb")
    ctrl = ADBMotorController(bridge=bridge)
    with patch.object(bridge, "_resolve_binary", return_value=None):
        state = ctrl.read_state()
        assert isinstance(state, MotorState)
        assert state.connected is False
        assert ctrl.stop()["success"] is False
        assert "observed_ready" in ctrl.move("forward")["error"]
        assert "observed_ready" in ctrl.pose("head", 50)["error"]


def test_pilot_motor_controller_delegates():
    ctrl = PilotMotorController()
    with patch(
        "loona_mcp.tools.pilot_tool.run_operation",
        return_value={"success": True, "connected": True, "session_open": True},
    ) as mock_op:
        state = ctrl.read_state()
        assert state.connected is True
        assert state.session_open is True
        ctrl.stop()
        ctrl.move("forward", observed_ready=True)
        ctrl.pose("head", 40, observed_ready=True)
        assert mock_op.call_count == 4
