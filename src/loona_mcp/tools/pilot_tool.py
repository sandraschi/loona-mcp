"""Loona pilot tool backed by the vendored Loona-Robot controller (MIT).

The controller (external/Loona-Robot, loona_robot.controller) owns the TLS session, the
heartbeat, the operations queue and all safety gating. This module only exposes it to MCP.

Operations: status, setup_info, read_state, open_pilot, close_pilot, stop, move, preset,
head, pose, stand, brightness, dance, operation, events, note.

Safety:
- Every operation that moves the robot needs observed_ready=True. An agent must only set it
  after the human operator has confirmed, in this conversation, that the floor is clear.
- STOP and close_pilot always take priority over anything pending.
- If nothing calls this tool for 30 seconds, the controller closes the session by itself
  (PANEL_TIMEOUT). Each call refreshes it, so poll operation="status" while a session is open.
- A sent command means the frame was sent, not that the robot moved. Watch the robot.
"""

from __future__ import annotations

import asyncio
import atexit
import os
import threading
from pathlib import Path
from typing import Any, Literal

from fastmcp import FastMCP

from loona_mcp.config import config

MOVE_ACTIONS = {
    "forward": "forward-stop",
    "backward": "backward-stop",
    "right": "turn-stop",
    "left": "opposite-turn-stop",
}
PRESET_ACTIONS = ("make-a-face", "shy")
HEAD_ACTIONS = {"raise": "raise-head", "lower": "lower-head"}
POSE_AXES = ("head", "left-ear", "right-ear")
DANCES = (101, 201, 301, 401)
MOTION_OPERATIONS = {"move", "preset", "head", "pose", "stand", "dance"}

# Upstream messages are in Polish. Fragments are ASCII-only so they survive any encoding.
# Order matters: more specific entries come first. Unknown messages are returned unchanged.
_TRANSLATIONS: tuple[tuple[tuple[str, ...], str], ...] = (
    (("Wpisz obserwacj",), "Enter an observation of up to 280 characters."),
    (("Poczekaj na zamkni",), "Wait until the current session has closed."),
    (("Poczekaj", "programu Blockly"), "Wait until the Blockly program has finished."),
    (("Poczekaj", "poprzedniej komendy"), "Wait for a ready pilot session and for the previous command to finish."),
    (("Poczekaj", "komendy"), "Wait until the current command has finished."),
    (("Poczekaj", "wideo"), "Wait until the video switch has finished."),
    (("Poczekaj na zatrzymanie",), "Wait until the robot has stopped moving."),
    (("Poczekaj na gotow",), "Wait for a ready pilot session."),
    (("Sesja jest ju",), "A session is already open or opening."),
    (("Wybierz wariant pokazu",), "Choose a dance number: 101, 201, 301 or 401."),
    (("wolne miejsce",), "Confirm that the robot is ready and the floor is clear (observed_ready)."),
    (("Nieznana akcja",), "Unknown action."),
    (("Najpierw u",), "Loona reported the folded posture (40000). Use stand first."),
    (("Przycisk Wsta",), "Stand is only available after the folded posture (40000)."),
    (("Wybierz jasno",), "Choose a brightness between 10 and 100."),
    (("lub jedno ucho",), "Choose the head or one ear."),
    (("Wybierz pozycj",), "The position is outside the range for that axis."),
    (("Audio i wideo s",), "Audio and video are open or another action is running."),
    (("Brak potwierdzenia trybu pilota",), "Loona did not confirm pilot mode."),
    (("Loona nie potwierdzi", "pilota"), "Loona did not confirm entering pilot mode."),
    (("Loona potwierdzi", "tryb pilota"), "Loona confirmed pilot mode."),
    (("Loona potwierdzi", "sesj", "pilota"), "Loona confirmed the pilot session."),
    (("Robot odrzuci",), "The robot rejected the account authorization."),
    (("Brak odpowiedzi na logowanie",), "No reply to the local sign-in."),
    (("Odcisk urz",), "The device fingerprint does not match the local configuration."),
    (("Loona zmieni", "pilota"), "Loona left pilot mode."),
    (("Czas sesji up",), "The session timed out (no tool call for 30 seconds)."),
    (("Brak aktywnej sesji",), "No active session. The drive state is unknown."),
    (("Sesja zako",), "Session ended. The drive state is unknown."),
    (("Sesja si", "zako"), "The session ended."),
    (("Wys", "polecenie ruchu"), "Movement command sent."),
    (("Wys", "STOP"), "STOP sent."),
    (("Wys", "zapytania o stan"), "Status requests sent."),
    (("Zako", "odczyt stanu"), "Status read finished."),
    (("Loona nie zwr", "stanu"), "Loona did not return its status."),
    (("Otwieranie sesji pilota",), "Opening pilot session."),
    (("Odczyt stanu",), "Reading status."),
    (("czenie zamkni",), "Connection closed."),
)

_lock = threading.Lock()
_controller: Any = None
_controller_error: str | None = None


def translate(message: str | None) -> tuple[str | None, bool]:
    """Return (English text, True) for known upstream messages, else (original, False)."""
    if not message:
        return message, False
    for fragments, english in _TRANSLATIONS:
        if all(fragment in message for fragment in fragments):
            return english, True
    return message, False


def default_robot_config() -> Path:
    """Robot config: LOONA_MCP_ROBOT_CONFIG, else %LOCALAPPDATA%/LoonaRobot/loona.local.toml."""
    if config.robot_config:
        return Path(os.path.expandvars(str(config.robot_config))).expanduser()
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".local" / "share"))
    return base / "LoonaRobot" / "loona.local.toml"


def get_controller() -> Any:
    """Create the single LoonaController lazily. Raises RuntimeError with a readable reason."""
    global _controller, _controller_error
    with _lock:
        if _controller is not None:
            return _controller
        try:
            from loona_robot import LoonaController
        except ImportError as error:
            _controller_error = f"loona-robot package is not installed: {error}. Run uv sync."
            raise RuntimeError(_controller_error) from None
        try:
            _controller = LoonaController(default_robot_config())
        except (OSError, ValueError) as error:
            text, _ = translate(str(error))
            _controller_error = f"Could not load the robot configuration: {text}"
            raise RuntimeError(_controller_error) from None
        _controller_error = None
        return _controller


def reset_controller() -> None:
    """Close and forget the controller (tests, config reload)."""
    global _controller
    with _lock:
        controller, _controller = _controller, None
    if controller is not None:
        controller.close(timeout=5)


atexit.register(reset_controller)


def _clean_operation(operation: dict | None) -> dict | None:
    if operation is None:
        return None
    result = dict(operation)
    detail, translated = translate(result.get("detail"))
    if translated:
        result["detail_original"] = result["detail"]
        result["detail"] = detail
    return result


def _clean_events(events: list[dict], after: int = 0) -> list[dict]:
    cleaned = []
    for event in events:
        if event.get("id", 0) <= after:
            continue
        text, translated = translate(event.get("message"))
        item = dict(event)
        if translated:
            item["message_original"] = item["message"]
            item["message"] = text
        cleaned.append(item)
    return cleaned


def _status(controller: Any) -> dict:
    status = dict(controller.status(touch=True))
    status["events"] = _clean_events(status.get("events", []))[-20:]
    return status


def _error(operation: str, message: str) -> dict:
    text, translated = translate(message)
    result = {"success": False, "operation": operation, "error": text}
    if translated:
        result["error_original"] = message
    return result


def run_operation(operation: str, **params: Any) -> dict:
    """Synchronous core of loona_pilot. Called in a worker thread."""
    if operation in MOTION_OPERATIONS and params.get("observed_ready") is not True:
        return _error(
            operation,
            "observed_ready=True is required. Ask the human operator to confirm that the robot is "
            "on the floor with clear space around it, then call again.",
        )

    try:
        controller = get_controller()
    except RuntimeError as error:
        return _error(operation, str(error))

    try:
        if operation == "status":
            return {"success": True, "operation": operation, "data": _status(controller)}
        if operation == "setup_info":
            info = dict(controller.info())
            info["config_path"] = str(default_robot_config())
            info["config_exists"] = default_robot_config().is_file()
            return {"success": True, "operation": operation, "data": info}
        if operation == "operation":
            if not params.get("operation_id"):
                return _error(operation, "operation_id is required.")
            found = controller.operation(params["operation_id"])
            if found is None:
                return _error(operation, "Unknown operation id (the controller keeps the last 150).")
            return {"success": True, "operation": operation, "data": _clean_operation(found)}
        if operation == "events":
            events = controller.status(touch=True).get("events", [])
            return {
                "success": True,
                "operation": operation,
                "data": _clean_events(events, after=int(params.get("after") or 0)),
            }

        action, message = _to_action(operation, params)
        submitted = controller.submit(action, message)
        return {
            "success": True,
            "operation": operation,
            "action": action,
            "data": _clean_operation(submitted),
            "note": "Poll operation='operation' with this id. Sent is not the same as moved.",
        }
    except (ValueError, TypeError, OSError) as error:
        return _error(operation, str(error))


def _to_action(operation: str, params: dict) -> tuple[str, dict]:
    ready = {"observed_ready": params.get("observed_ready") is True}
    if operation == "read_state":
        return "read-state", {}
    if operation == "open_pilot":
        return "open", {}
    if operation == "close_pilot":
        return "close", {}
    if operation == "stop":
        return "stop", {}
    if operation == "move":
        direction = params.get("direction")
        if direction not in MOVE_ACTIONS:
            raise ValueError("direction must be forward, backward, left or right.")
        return MOVE_ACTIONS[direction], ready
    if operation == "preset":
        name = params.get("name")
        if name not in PRESET_ACTIONS:
            raise ValueError("name must be make-a-face or shy.")
        return name, ready
    if operation == "head":
        name = params.get("name")
        if name not in HEAD_ACTIONS:
            raise ValueError("name must be raise or lower.")
        return HEAD_ACTIONS[name], ready
    if operation == "pose":
        axis, position = params.get("axis"), params.get("position")
        if axis not in POSE_AXES:
            raise ValueError("axis must be head, left-ear or right-ear.")
        if type(position) is not int:
            raise ValueError("position must be an integer (head 100-1300, ears 600-2400).")
        return "pose", {**ready, "axis": axis, "position": position}
    if operation == "stand":
        return "stand", ready
    if operation == "brightness":
        level = params.get("level")
        if type(level) is not int:
            raise ValueError("level must be an integer between 10 and 100.")
        return "brightness", {"level": level}
    if operation == "dance":
        number = params.get("number")
        if number not in DANCES:
            raise ValueError("number must be 101, 201, 301 or 401.")
        return "dance", {**ready, "number": number}
    if operation == "note":
        return "note", {"text": params.get("text")}
    raise ValueError(f"Unknown operation: {operation}")


def register(mcp: FastMCP):
    @mcp.tool()
    async def loona_pilot(
        operation: Literal[
            "status",
            "setup_info",
            "read_state",
            "open_pilot",
            "close_pilot",
            "stop",
            "move",
            "preset",
            "head",
            "pose",
            "stand",
            "brightness",
            "dance",
            "operation",
            "events",
            "note",
        ],
        direction: Literal["forward", "backward", "left", "right"] | None = None,
        name: str | None = None,
        axis: Literal["head", "left-ear", "right-ear"] | None = None,
        position: int | None = None,
        level: int | None = None,
        number: int | None = None,
        observed_ready: bool = False,
        operation_id: str | None = None,
        after: int = 0,
        text: str | None = None,
    ) -> dict:
        """Drive and read a KEYi Loona on the LAN through the vendored Loona-Robot controller.

        Needs a robot config (LOONA_MCP_ROBOT_CONFIG, default %LOCALAPPDATA%/LoonaRobot/loona.local.toml)
        with host, certificate_sha256, TLS files and an account profile, as set up by Loona-Robot.

        SAFETY: move, preset, head, pose, stand and dance need observed_ready=True. Only set it after
        the human operator has confirmed in this conversation that the robot is on the floor with clear
        space. Never set it on your own. stop and close_pilot always win. If no call arrives for 30 s
        the session closes itself, so poll operation="status" while a session is open.

        Operations:
        - status: session phase, mode, posture, readings, last events (also keeps the session alive)
        - setup_info: whether the robot config is present and loaded
        - read_state: one-shot status read (battery, firmware, mode, volume)
        - open_pilot / close_pilot: enter or leave pilot mode
        - stop: stop wheels now
        - move: direction forward|backward|left|right (short pulse or turn profile)
        - preset: name make-a-face|shy
        - head: name raise|lower
        - pose: axis head|left-ear|right-ear, position (head 100-1300, ears 600-2400)
        - stand: stand up after the folded posture 40000
        - brightness: level 10-100 (no observed_ready needed)
        - dance: number 101|201|301|401 (opens its own session; robot must be idle)
        - operation: operation_id, returns queued|sent|confirmed|completed|cancelled|failed
        - events: events with id greater than after
        - note: text, an operator observation added to the event log

        ## Return Format
        {"success": bool, "operation": str, "data": dict | list, "error": str (on failure)}

        ## Examples
        await loona_pilot(operation="setup_info")
        await loona_pilot(operation="read_state")
        await loona_pilot(operation="open_pilot")
        await loona_pilot(operation="move", direction="forward", observed_ready=True)
        await loona_pilot(operation="stop")
        """
        return await asyncio.to_thread(
            run_operation,
            operation,
            direction=direction,
            name=name,
            axis=axis,
            position=position,
            level=level,
            number=number,
            observed_ready=observed_ready,
            operation_id=operation_id,
            after=after,
            text=text,
        )
