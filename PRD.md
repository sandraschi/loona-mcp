# Product Requirements Document (PRD) — Loona MCP (`loona-mcp`)

**Version:** `0.1.0`  
**Ports:** Backend HTTP `11069` (`/mcp` + REST API) · Frontend Vite `11070`  
**Target Hardware:** KEYi Tech Loona Petbot (`KY004` / `KY004LN01`)

---

## 1. Vision & Problem Statement

The KEYi Tech Loona petbot features exceptional mechatronics (6 degrees of freedom: 2x BLDC wheels, 2x brushed DC body posture motors, 2x planetary-gear ear motors, 2.4" LCD eyes, 720p RGB camera, 3D ToF depth sensor, 4-mic array, IMU, and 5 TOPS BPU SoC) locked inside a cloud-tethered software ecosystem with no official SDK.

`loona-mcp` provides an agentic Model Context Protocol (MCP) server and full-featured operator webapp to:
1. **Discover & Probe Loona Non-Destructively** over USB-C ADB, Wireless ADB (`:5555`), and Loona's local WiFi ports (`:9676` mTLS 1.3 and `:13579` / `:24680` / `:49152` `0xFF..0x7F` binary streams).
2. **Extract & Replay Control Protocols** by pulling the *Hello Loona* APK, generating Frida unpinning/keystore hooks, parsing `.pcap` captures from `packetsniffer-mcp`, and replaying binary movement/expression frames.
3. **Choreograph Multi-Robot Routines** such as synchronized dances between Loona and **Boomy** (the Yahboom robocar driven by `yahboom-mcp`) orchestrated via `robotics-mcp`.
4. **Support Phase 2/3 Hardware Takeover** with documented PCB pinouts, UART/logic-analyzer capture plans, and Raspberry Pi 5 / CM5 carrier replacement specifications.

---

## 2. Active MCP Tool Surface (5 Portmanteau Tools)

| Tool | Operations | Description |
|------|-----------|-------------|
| `loona_status` | `status` | Live `adb.exe` (`v37.0.3`) resolution, `KY004` port inventory, attack vector tracker, and sibling fleet assets. |
| `loona_probe` | `adb_devices`, `adb_connect_wifi`, `scan_lan`, `probe_ports`, `tls_cert_info` | Async `/24` LAN scanner for signature ports (`9676`, `13579`, `24680`, `49152`, `5555`), 10-byte `ff 00 00 00 00 00 00 00 01 7f` greeting verifier, and port `9676` TLS 1.3 certificate inspector. |
| `loona_shell` | `shell`, `recon_system`, `pull`, `push`, `extract_hello_loona_apk` | Live ADB command runner, 7-step automated hardware/daemon recon battery, file transfer, and *Hello Loona* APK puller from connected Android phones. |
| `loona_protocol` | `capture_greeting`, `send_binary_frame`, `mtls_request`, `parse_loona_pcap`, `frida_mtls_script` | Binary stream greeting capture, `0xFF..0x7F` hex frame replay, authenticated mTLS 1.3 client for port `9676`, pure-Python Loona PCAP payload extractor, and Frida hook generator. |
| `loona_hardware` | `adb_probe`, `motor_sniff`, `sensor_identify`, `pinout_map` | Head/body PCB connector pinouts, 6-motor specs, 9-sensor bus map, and logic-analyzer setup plans. |

---

## 3. Operator Webapp & LLM Architecture (`webapp/`)

The React 19 + Vite 6 + Tailwind CSS operator console on port `11070` (backed by FastAPI on `11069`) adheres to Fleet Webapp SOTA standards:
- **14 Operator Views:** Dashboard, Inbox (Activity Ring), LAN & ADB Scanner, Protocol Lab (`0xFF..0x7F` & mTLS `9676`), Dance Studio (Loona + Boomy choreography), Hardware & Pinouts, Tools Runner, Skills Viewer, Skill-First AI Chat, API Docs (Swagger/ReDoc), Live Server Logs, Fleet Apps Hub, Settings (Local & Cloud LLM + GPU placement), and Help (Mermaid architecture diagrams).
- **Local & Cloud LLM Proxy (`/api/llm/*`):**
  - Auto-discovers local engines (**Ollama** `:11434`, **LM Studio** `:1234`, **vLLM** `:8000`) with resident-first, target-GPU-aware model selection (`nvidia-smi` VRAM tiering).
  - Supports cloud providers (**OpenAI**, **Anthropic**, **DeepSeek**, **Gemini**) with server-side-only keystore (`data/llm_keys.json`, `0600` permissions, environment variable override).
  - Streaming SSE chat (`/api/llm/chat/stream`) pre-loaded with the `loona-re` skill context and selectable personalities (*KY004 Protocol Hacker*, *Boomy Dance Choreographer*, *Hardware Bench Tech*, *Custom*).
- **Skills & Workflows:** Served identically over MCP (`SkillsDirectoryProvider` from `skills/`) and REST (`/api/skills`).
