"""Configuration for loona-mcp - loaded from env vars via pydantic-settings."""

from __future__ import annotations

import os
import shutil
from pathlib import Path

from pydantic_settings import BaseSettings

_WINGET_ADB = (
    Path(os.environ.get("LOCALAPPDATA", ""))
    / "Microsoft"
    / "WinGet"
    / "Packages"
    / "Google.PlatformTools_Microsoft.Winget.Source_8wekyb3d8bbwe"
    / "platform-tools"
    / "adb.exe"
)
_ADB_CANDIDATES = (
    str(_WINGET_ADB),
    r"C:\platform-tools\adb.exe",
    r"C:\Users\sandr\AppData\Local\Android\Sdk\platform-tools\adb.exe",
)


def resolve_adb_path(configured: str = "adb") -> str:
    """Resolve the adb executable path from configuration, PATH, or WinGet/Android SDK locations."""
    if configured and configured != "adb" and Path(configured).is_file():
        return configured
    found = shutil.which(configured or "adb") or shutil.which("adb")
    if found:
        return found
    for candidate in _ADB_CANDIDATES:
        if candidate and Path(candidate).is_file():
            return candidate
    return configured or "adb"


class LoonaConfig(BaseSettings):
    """Loona MCP configuration - all fields from LOONA_MCP_ prefixed env vars."""

    model_config = {"env_prefix": "LOONA_MCP_", "env_file": ".env", "extra": "ignore", "case_sensitive": False}

    port: int = 11069
    webapp_port: int = 11070
    host: str = "127.0.0.1"
    log_level: str = "INFO"
    data_dir: Path = Path(__file__).resolve().parents[2] / "data"

    # ADB
    adb_path: str = "adb"

    # WiFi API fallback
    loona_ip: str = ""
    loona_api_token: str = ""

    # Loona-Robot controller config (vendored external/Loona-Robot). Unset: %LOCALAPPDATA%/LoonaRobot/loona.local.toml
    robot_config: Path | None = None

    # Hardware tooling
    sigrok_cli: str = "sigrok-cli"

    # RPi target
    rpi_host: str = "raspberrypi.local"
    rpi_user: str = "pi"

    # Ollama
    ollama_base_url: str = "http://localhost:11434"

    @property
    def resolved_adb(self) -> str:
        return resolve_adb_path(self.adb_path)


config = LoonaConfig()

