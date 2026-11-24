# Loona MCP — Technical Specification

## Status: Phase 1 Ready (Live ADB, LAN Scanner, & `KY004` Protocol Tools)

## Architecture

```
loona-mcp/
├── src/loona_mcp/
│   ├── server.py            # FastMCP 3.2+ dual transport (stdio + HTTP)
│   ├── web.py               # FastAPI web app (health, diagnostics, REST API)
│   ├── config.py            # Pydantic settings + auto-resolved WinGet/SDK adb.exe path
│   ├── tools/
│   │   ├── __init__.py      # Tool registration (5 active tools)
│   │   ├── status_tool.py   # Loona status, live ADB readiness, attack vectors, fleet assets
│   │   ├── hardware_tool.py # ADB probe guide, motor sniff, sensor identify, pinout
│   │   ├── probe_tool.py    # Live ADB detection, WiFi ADB connect, /24 LAN scanner, port & TLS 9676 cert prober
│   │   ├── shell_tool.py    # Live ADB shell, one-shot hardware/daemon recon, pull/push, Hello Loona APK extractor
│   │   └── protocol_tool.py # Live binary greeting capture, 0xFF..0x7F frame sender, port 9676 mTLS client, PCAP parser, Frida hook generator
├── webapp/                  # React + Vite + Tailwind dashboard (future)
├── docs/
│   ├── SPEC.md              # This file
│   ├── WIFI_PROTOCOL.md     # KY004 ports (9676 mTLS, 13579/24680/49152 binary streams) & Frida/PCAP workflows
│   ├── ATTACK_PLAN.md       # Phase 1-3 attack vectors with tooling lists
│   ├── HARDWARE_RE.md       # Known hardware, PCB photos, community RE status
│   ├── MOTOR_PROTOCOL.md    # Motor controller protocol analysis (TBD)
│   └── PINOUT.md            # Connector pinouts from teardown (TBD)
├── tests/
├── justfile                 # serve, serve-http, lint, test, mcpb-pack
├── pyproject.toml
└── .env.example
```

## Ports
- Backend: **11069** (FastAPI + FastMCP HTTP `/mcp`)
- Frontend: **11070** (Vite React dev server, future)

## Active Tool Surface (5 Portmanteau Tools)

| Tool | Operations | Status |
|------|-----------|--------|
| `loona_status` | `status` (live ADB path resolution, known WiFi ports, attack vectors, fleet assets) | **Live** |
| `loona_probe` | `adb_devices`, `adb_connect_wifi`, `scan_lan`, `probe_ports`, `tls_cert_info` | **Live** |
| `loona_shell` | `shell`, `recon_system`, `pull`, `push`, `extract_hello_loona_apk` | **Live** |
| `loona_protocol` | `capture_greeting`, `send_binary_frame`, `mtls_request`, `parse_loona_pcap`, `frida_mtls_script` | **Live** |
| `loona_hardware` | `adb_probe`, `motor_sniff`, `sensor_identify`, `pinout_map` | **Live (reference/planning)** |

## Future Tool Surface (Phase 2 & 3 — Post-Capture / Hardware Mods)

| Tool | Operations | Depends On |
|------|-----------|------------|
| `loona_motor` | `move`, `stop`, `ears`, `body_tilt`, `dance_with_boomy` | Opcode mapping from `loona_protocol` or ADB shell |
| `loona_sensor` | `camera_snapshot`, `tof_depth`, `imu_read`, `mic_record` | Sensor interfaces / stream ports mapped |
| `loona_rpi` | `status`, `reboot`, `update_code` | Phase 3 RPi gut+replace |

## Fleet Integration

- `logic-analyzer-mcp` (10985): Motor protocol sniffing via sigrok
- `oscilloscope-mcp` (10936): Analog probing of motor/sensor rails
- `reversing-mcp` (10750): Firmware binary analysis
- `yahboom-mcp` (10892): Motion/sensor patterns to clone
- `robotics-mcp` (10706): Unified robot control abstraction
- `FreeCAD MCP` (10944): Custom RPi carrier board design
- `KiCad MCP` (11016): Schematic + PCB for replacement mainboard

## Open Questions

1. Are USB-C data lines connected or charging-only?
2. What protocol runs between head board and body board?
3. Is the motor controller on the body board proprietary or standard (UART/CAN/I2C)?
4. Can the display (eye animation LCD) be reused or does it need replacement?
5. Does the battery BMS communicate over I2C/SMBus or is it dumb?
6. What is the actual SoC? (RV1126 suspected, not confirmed)
7. Is the eMMC using standard BGA153 pinout?
8. Logic analyzer MCP — ready for motor protocol capture workflows?
