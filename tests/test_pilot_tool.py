"""Tests for loona_pilot (vendored Loona-Robot controller). No hardware, no network."""

import pytest

from loona_mcp.config import config
from loona_mcp.tools import pilot_tool


@pytest.fixture
def isolated(tmp_path, monkeypatch):
    """Point the controller at an empty temp config and temp LOCALAPPDATA."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(config, "robot_config", tmp_path / "loona.local.toml")
    pilot_tool.reset_controller()
    yield tmp_path
    pilot_tool.reset_controller()


def test_translate_known_and_unknown():
    text, ok = pilot_tool.translate("Nieznana akcja.")
    assert ok and text == "Unknown action."
    text, ok = pilot_tool.translate("Loona nie potwierdziła wejścia w tryb pilota.")
    assert ok and text == "Loona did not confirm entering pilot mode."
    text, ok = pilot_tool.translate("Loona potwierdziła tryb pilota.")
    assert ok and text == "Loona confirmed pilot mode."
    text, ok = pilot_tool.translate("something new")
    assert not ok and text == "something new"


@pytest.mark.parametrize("operation", sorted(pilot_tool.MOTION_OPERATIONS))
def test_motion_requires_observed_ready(operation):
    result = pilot_tool.run_operation(
        operation, direction="forward", name="shy", axis="head", position=700, number=101, observed_ready=False
    )
    assert result["success"] is False
    assert "observed_ready" in result["error"]


def test_parameter_validation():
    with pytest.raises(ValueError):
        pilot_tool._to_action("move", {"direction": "up", "observed_ready": True})
    with pytest.raises(ValueError):
        pilot_tool._to_action("dance", {"number": 999, "observed_ready": True})
    assert pilot_tool._to_action("move", {"direction": "left", "observed_ready": True}) == (
        "opposite-turn-stop",
        {"observed_ready": True},
    )
    assert pilot_tool._to_action("head", {"name": "raise", "observed_ready": True})[0] == "raise-head"
    assert pilot_tool._to_action("brightness", {"level": 50}) == ("brightness", {"level": 50})


def test_unconfigured_controller(isolated):
    info = pilot_tool.run_operation("setup_info")
    assert info["success"] is True
    assert info["data"]["configured"] is False
    assert info["data"]["config_exists"] is False

    status = pilot_tool.run_operation("status")
    assert status["success"] is True
    assert status["data"]["phase"] == "idle"

    opened = pilot_tool.run_operation("open_pilot")
    assert opened["success"] is False
    assert "setup" in opened["error"].lower()


def test_submit_translates_operation_detail(monkeypatch):
    class FakeController:
        def submit(self, action, message):
            self.last = (action, message)
            return {
                "id": "op-1",
                "action": action,
                "state": "completed",
                "detail": "Brak aktywnej sesji. Stan napędu jest nieznany.",
            }

    fake = FakeController()
    monkeypatch.setattr(pilot_tool, "_controller", fake)
    result = pilot_tool.run_operation("stop")
    assert result["success"] is True
    assert fake.last == ("stop", {})
    assert result["data"]["detail"] == "No active session. The drive state is unknown."
    assert "detail_original" in result["data"]

    result = pilot_tool.run_operation("move", direction="forward", observed_ready=True)
    assert fake.last == ("forward-stop", {"observed_ready": True})
    monkeypatch.setattr(pilot_tool, "_controller", None)


async def test_pilot_tool_registered():
    from fastmcp import FastMCP

    mcp = FastMCP("test-pilot")
    pilot_tool.register(mcp)
    names = [t.name for t in await mcp.list_tools()]
    assert names == ["loona_pilot"]
