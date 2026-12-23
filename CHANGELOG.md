# Changelog

All notable changes to `loona-mcp` will be documented in this file.

## [Unreleased]

### Changed
- The desktop app's backend port is now 11317 (was 11000, which is cursor-mcp). Registered as `loona-mcp-native`. The frontend called the dev port 11069 and now calls 11317.

### Fixed
- The Tauri shell passed the port in `PORT`, which the server does not read, so the backend would have started in stdio mode. It now passes `MCP_PORT`.

## [0.1.0] - 2026-11-20

### Added
- **5 Active Portmanteau MCP Tools (`20` operations)**:
  - `loona_status`: Live Android Platform Tools (`adb.exe`) resolution, `KY004` port inventory (`5555`, `9676`, `13579`, `24680`, `49152`), and fleet asset mapping.
  - `loona_probe`: Live USB-C/WiFi ADB detection, `/24` async LAN signature port scanner, 10-byte `ff 00 00 00 00 00 00 00 01 7f` greeting verifier, and port `9676` TLS 1.3 certificate inspector.
  - `loona_shell`: Live ADB command execution, 7-step automated hardware/daemon recon battery, file pull/push, and *Hello Loona* APK extractor.
  - `loona_protocol`: Binary stream greeting capture, `0xFF..0x7F` frame replay, port `9676` mTLS 1.3 client, pure-Python Loona PCAP payload extractor, and Frida mTLS/socket hook generator.
  - `loona_hardware`: Head/body PCB connector pinouts, 6-DOF motor inventory, 9-sensor bus map, and logic-analyzer setup guide.
- **Full-Featured Operator Webapp (`webapp/`, port `11070`)**:
  - 14 pages including Dashboard, Inbox, LAN & ADB Scanner, Protocol Lab, Loona + Boomy Dance Studio, Hardware & Pinouts, Tools Runner, Skills Viewer, Skill-First Streaming AI Chat (Local Ollama/LM Studio/vLLM + Cloud OpenAI/Anthropic/DeepSeek/Gemini), Swagger/ReDoc API Docs, Live Logs, Apps Hub, Settings (with NVIDIA GPU VRAM tiering), and Help (with Mermaid diagrams).
- **Fleet SOTA Metadata & CI**:
  - Added `PRD.md`, `CONTRIBUTING.md`, `glama.json`, `llms.txt`, `llms-full.txt`, `skills/loona-re/SKILL.md`, `.github/workflows/ci.yml`, `fleet-start.config.ps1`, `start.ps1`, and `scripts/Test-Ps51Parse.ps1`.
