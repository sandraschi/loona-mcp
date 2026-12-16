"""Tests for loona-mcp — pre-alpha placeholder."""

import pytest


def test_import():
    """Server package should be importable."""
    import loona_mcp

    assert loona_mcp.__version__ == "0.1.0"


def test_config():
    """Config should load with defaults."""
    from loona_mcp.config import config

    assert config.port == 11069
    assert config.host == "127.0.0.1"


async def test_tools_register():
    """Tool registration should register tools correctly."""
    from fastmcp import FastMCP

    from loona_mcp.tools import register_tools

    mcp = FastMCP("test-loona")
    register_tools(mcp)

    tools = await mcp.list_tools()
    tool_names = [t.name for t in tools]
    assert "loona_status" in tool_names
    assert "loona_hardware" in tool_names
    assert "loona_probe" in tool_names
    assert "loona_shell" in tool_names
    assert "loona_protocol" in tool_names
    assert "loona_pilot" in tool_names


@pytest.mark.integration
def test_adb_resolution_and_probe():
    """resolved_adb should locate the installed adb.exe and _run_adb_devices should succeed."""
    from pathlib import Path

    from loona_mcp.config import config
    from loona_mcp.tools.probe_tool import _run_adb_devices

    if not Path(config.resolved_adb).is_file():
        pytest.skip("adb is not installed on this machine (CI runner)")
    assert Path(config.resolved_adb).is_file()
    res = _run_adb_devices()
    assert res["success"]
    assert "devices" in res["data"]


def test_protocol_helpers_and_pcap_parser(tmp_path):
    """Verify 0xFF..0x7F frame decoding, Frida script generation, and classic PCAP Loona payload extraction."""
    import struct

    from loona_mcp.tools.protocol_tool import (
        _decode_frame_header,
        _generate_frida_script,
        _parse_loona_pcap,
    )

    greeting = bytes.fromhex("ff 00 00 00 00 00 00 00 01 7f")
    decoded = _decode_frame_header(greeting)
    assert decoded["is_standard_greeting"] is True
    assert decoded["framing"] == "Loona 0xFF..0x7F envelope"

    script_file = tmp_path / "loona_hook.js"
    frida_res = _generate_frida_script(str(script_file))
    assert frida_res["success"]
    assert script_file.is_file()
    assert "KeyStore" in script_file.read_text(encoding="utf-8")

    # Build a minimal classic PCAP containing 1 TCP packet from Loona port 13579 with the 10-byte greeting
    eth = b"\x00" * 12 + b"\x08\x00"
    ip = struct.pack(
        "!BBHHHBBH4s4s",
        0x45,
        0,
        20 + 20 + len(greeting),
        1,
        0,
        64,
        6,
        0,
        b"\xc0\xa8\x01\x32",  # 192.168.1.50 (Loona)
        b"\xc0\xa8\x01\x0a",  # 192.168.1.10 (App)
    )
    tcp = struct.pack("!HHIIBBHHH", 13579, 54321, 1, 1, 0x50, 0x18, 8192, 0, 0)
    frame = eth + ip + tcp + greeting
    pcap_hdr = struct.pack("<IHHiIII", 0xA1B2C3D4, 2, 4, 0, 0, 65535, 1)
    pkt_hdr = struct.pack("<IIII", 1700000000, 500000, len(frame), len(frame))
    pcap_file = tmp_path / "loona_sample.pcap"
    pcap_file.write_bytes(pcap_hdr + pkt_hdr + frame)

    parsed = _parse_loona_pcap(str(pcap_file))
    assert parsed["success"]
    assert parsed["data"]["loona_payload_frames"] == 1
    first = parsed["data"]["frames"][0]
    assert first["loona_port"] == 13579
    assert first["direction"] == "loona_to_app"
    assert first["frame"]["is_standard_greeting"] is True


def test_webapp_rest_and_llm_surface():
    """Verify the FastAPI webapp REST endpoints (dashboard, tools, skills, diagnostics, llm)."""
    from fastapi.testclient import TestClient

    from loona_mcp.server import app

    client = TestClient(app)

    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["server"] == "loona-mcp"

    dash = client.get("/api/dashboard")
    assert dash.status_code == 200
    assert dash.json()["kpis"]["tools"] == 6

    tools = client.get("/api/tools")
    assert tools.status_code == 200
    assert len(tools.json()["tools"]) == 6

    skills = client.get("/api/skills")
    assert skills.status_code == 200
    skill_names = [s["name"] for s in skills.json()["skills"]]
    assert "loona-re" in skill_names

    skill_doc = client.get("/api/skills/loona-re")
    assert skill_doc.status_code == 200
    assert "KY004" in skill_doc.json()["content"]

    diag = client.get("/api/v1/diagnostics")
    assert diag.status_code == 200
    assert len(diag.json()["tools"]) == 6

    llm_settings = client.get("/api/settings/llm")
    assert llm_settings.status_code == 200
    provider_ids = {p["id"] for p in llm_settings.json()["providers"]}
    assert {"openai", "anthropic", "deepseek", "gemini"} <= provider_ids
