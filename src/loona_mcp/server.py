"""Loona MCP server - FastMCP 3.4+ dual transport (stdio + FastAPI HTTP)."""

from __future__ import annotations

import argparse
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastmcp import FastMCP

from loona_mcp import __version__, observability
from loona_mcp.config import config
from loona_mcp.tools import register_tools
from loona_mcp.web import setup_webapp

observability.install()

mcp = FastMCP(
    "loona-mcp",
    instructions=(
        "KEYi Tech Loona (KY004) reverse engineering, WiFi protocol analysis (ports 9676 mTLS & "
        "13579/24680/49152 binary streams), USB/WiFi ADB recon, and Boomy multi-robot dance choreography. "
        "Portmanteau tools: loona_status, loona_probe, loona_shell, loona_protocol, loona_hardware. "
        "loona_pilot drives a configured Loona on the LAN through the vendored Loona-Robot controller "
        "(status, pilot session, move, pose, presets, dances). Motion needs observed_ready=True, which "
        "may only be set after the human confirms a clear floor; poll status while a session is open."
    ),
    on_duplicate="replace",
)

try:
    from fastmcp.server.providers.skills import SkillsDirectoryProvider

    _skills_root = Path(__file__).resolve().parents[2] / "skills"
    if _skills_root.is_dir():
        mcp.add_provider(SkillsDirectoryProvider(roots=[_skills_root], reload=True))
except ImportError:
    pass

register_tools(mcp)


@mcp.resource("resource://loona/quickstart")
def quickstart() -> str:
    return (
        "1. loona_probe(operation='scan_lan') to discover Loona on WiFi\n"
        "2. loona_probe(operation='adb_devices') or loona_probe(operation='adb_connect_wifi', host=ip)\n"
        "3. loona_protocol(operation='capture_greeting', host=ip, port=13579) to read 0xFF..0x7F frames\n"
        "4. loona_protocol(operation='send_binary_frame', host=ip, port=13579, payload_hex=...)"
    )


@mcp.resource("resource://loona/wifi-protocol")
def wifi_protocol_resource() -> str:
    return (
        "# Loona KY004 Network Ports\n"
        "- Port 5555: Wireless ADB\n"
        "- Port 9676: TLS 1.3 (CN=KY004, O=KEYi), enforces mTLS client certificate\n"
        "- Ports 13579, 24680, 49152: Raw TCP binary streams emitting 10-byte greeting 'ff 00 00 00 00 00 00 00 01 7f'"
    )


@mcp.prompt()
def loona_re_bringup_guide() -> str:
    """Guide for non-destructive Loona (KY004) WiFi & ADB reconnaissance and Boomy dance replay."""
    return (
        "Bring up Loona without opening the chassis: "
        "1) Run loona_probe(operation='scan_lan') to find Loona's IP on the /24 subnet via ports 9676/13579/24680/5555. "
        "2) Run loona_probe(operation='probe_ports', host='<ip>') to verify the 10-byte 'ff 00 00 00 00 00 00 00 01 7f' greeting. "
        "3) If port 5555 or USB-C ADB is active, run loona_shell(operation='recon_system'). "
        "4) Otherwise, capture Remote Control / Blockly moves over Windows Mobile Hotspot with packetsniffer-mcp, "
        "extract payloads via loona_protocol(operation='parse_loona_pcap'), and replay them via loona_protocol(operation='send_binary_frame')."
    )


_cors_origins = [
    f"http://localhost:{config.webapp_port}",
    f"http://127.0.0.1:{config.webapp_port}",
    f"http://localhost:{config.port}",
    f"http://127.0.0.1:{config.port}",
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
]

_cors_regex = (
    r"https?://(?:[a-zA-Z0-9-]+\.ts\.net|.*?\.tail-[a-f0-9]+\.ts\.net"
    r"|tauri\.localhost|localhost|127\.0\.0\.1"
    r"|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}"
    r"|100\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::\d+)?$|^tauri://localhost$"
)

_mcp_app = mcp.http_app(path="/")


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with _mcp_app.router.lifespan_context(app):
        yield


app = FastAPI(title="Loona MCP", version=__version__, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
setup_webapp(app, mcp)
app.mount("/mcp", _mcp_app)


def main():
    parser = argparse.ArgumentParser(description="Loona MCP server")
    parser.add_argument("--stdio", action="store_true", default=False)
    parser.add_argument("--http", action="store_true", default=False)
    parser.add_argument("--host", default=config.host)
    parser.add_argument("--port", type=int, default=0)
    args, _unknown = parser.parse_known_args()

    env_port = os.environ.get("MCP_PORT") or os.environ.get("LOONA_MCP_PORT")
    target_port = args.port or (int(env_port) if env_port else 0)

    if args.stdio or (not args.http and not target_port):
        mcp.run(transport="stdio")
    else:
        import uvicorn

        uvicorn.run(app, host=args.host, port=target_port or config.port, log_level="info")


if __name__ == "__main__":
    main()
