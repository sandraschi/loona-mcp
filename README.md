# Loona MCP

FastMCP 3.2+ server for the KEYi Loona Petbot — hardware reverse engineering, motor/sensor control, and AI companion stack.

**Status: Phase 1 Operational — Live USB/WiFi ADB, LAN Scanner, & `KY004` Protocol Suite**

## Active MCP Tool Surface (5 Portmanteau Tools)

| Tool | Operations | Purpose |
|------|-----------|---------|
| `loona_status` | `status` | Live ADB readiness (`v37.0.3`), known `KY004` ports, attack vector status, fleet assets |
| `loona_probe` | `adb_devices`, `adb_connect_wifi`, `scan_lan`, `probe_ports`, `tls_cert_info` | Auto-discover Loona on the `/24` LAN, verify the 10-byte greeting on `13579`/`24680`/`49152`, and inspect the `KY004` TLS 1.3 cert on `9676` |
| `loona_shell` | `shell`, `recon_system`, `pull`, `push`, `extract_hello_loona_apk` | Run live ADB commands, execute a one-shot hardware/daemon recon battery, or pull the *Hello Loona* APK from an Android phone |
| `loona_protocol` | `capture_greeting`, `send_binary_frame`, `mtls_request`, `parse_loona_pcap`, `frida_mtls_script` | Capture/replay `0xFF..0x7F` binary movement frames, query port `9676` over mTLS, parse Loona PCAPs, and generate Frida mTLS unpinning hooks |
| `loona_hardware` | `adb_probe`, `motor_sniff`, `sensor_identify`, `pinout_map` | Hardware pinouts, sensor bus mappings, and logic-analyzer setup plans |

## Dual-Track Architecture

| Track | Approach | Goal |
|-------|----------|------|
| **Software (`KY004` WiFi & ADB)** | LAN scan → ADB (`5555`/USB-C) or `13579`/`24680` binary replay & `9676` mTLS via Frida + `packetsniffer-mcp` | Full wireless motor/ear/expression control (e.g., synchronized dance with Boomy via `yahboom-mcp`) without opening the shell |
| **Hardware** | UART → eMMC dump → motor protocol sniff → RPi gut+replace | Full hardware takeover with local AI stack |

## Attack Vectors (Priority Order)

1. **USB-C & WiFi ADB (`5555`)** — `loona_probe(operation="adb_devices")` / `loona_shell(operation="recon_system")`
2. **`KY004` WiFi Protocol (`9676` mTLS & `13579`/`24680`/`49152` Binary Streams)** — `loona_probe(operation="scan_lan")` + `loona_protocol` + `packetsniffer-mcp`
3. **UART test pads** — scan PCB for TX/RX/GND near SoC + CP2102 adapter
4. **eMMC ISP clip / chip-off** — last resort if software & UART paths are locked

## Fleet Tooling

| Tool | Port | Use |
|------|------|-----|
| `packetsniffer-mcp` | stdio/HTTP | Live WiFi/Hotspot capture, USBPcap, TShark `SSLKEYLOGFILE` TLS 1.3 decode, stream diffing |
| `reversing-mcp` (`revops`) | 10750 | Frida 17.23.3 dynamic hooks, Ghidra 12.1.3, Detect It Easy (`diec 3.21`), capa |
| `logic-analyzer-mcp` | 10985 | Motor protocol sniffing via sigrok |
| `oscilloscope-mcp` | 10936 | Analog probing of motor/sensor rails |
| `yahboom-mcp` | 10892 | Boomy robocar motion/dance choreography partner |
| `robotics-mcp` | 10706 | Unified multi-robot orchestration (Loona + Boomy) |

## Hardware

- **SoC**: 5 TOPS BPU, likely Rockchip RV1126
- **RAM**: LPDDR4 2GB
- **Storage**: eMMC 8GB
- **Sensors**: 720p RGB cam, 3D ToF, 4-mic array, accel/gyro/mag
- **Actuators**: 2x BLDC (wheels), 2x brushed DC (body), 2x brushed DC (ears)
- **Ports**: USB-C (data lines unconfirmed)

## Quick Start

```powershell
# Install
uv sync

# Run MCP server (stdio for Claude Desktop/Cursor)
just serve

# Run HTTP server
just serve-http

# Run tests
just test
```

## Documentation

- [SPEC.md](docs/SPEC.md) — architecture, active 5-tool surface, open questions
- [WIFI_PROTOCOL.md](docs/WIFI_PROTOCOL.md) — `KY004` WiFi ports (`9676` mTLS, `13579`/`24680`/`49152` `0xFF..0x7F` binary streams), Frida hooks, and Hotspot/PCAPdroid workflows
- [ATTACK_PLAN.md](docs/ATTACK_PLAN.md) — Phase 1-3 attack vectors with tooling lists
- [HARDWARE_RE.md](docs/HARDWARE_RE.md) — known hardware, PCB photos, community RE status
- [MOTOR_PROTOCOL.md](docs/MOTOR_PROTOCOL.md) — motor inventory, protocol hypotheses, RPi driver candidates
- [PINOUT.md](docs/PINOUT.md) — head & body board connector pinouts

## Ports

- Backend: 11069 (FastAPI + FastMCP HTTP)
- Frontend: 11070 (Vite React, future)

## References

- Teardown blog: https://vector.thedroidyouarelookingfor.info/category/loona/
- Ear motor replacement (PCB photos): https://vector.thedroidyouarelookingfor.info/2023/03/12/changing-loonas-ear-motors-with-lots-of-pictures/
- Loona Discord: https://discord.gg/loona
- loona-api (deleted from GitHub, need mirror)
