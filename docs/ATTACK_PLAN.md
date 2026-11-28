# Loona MCP — Attack Plan

## Phase 1: Software Access (non-destructive)

### 1a. USB-C & Wireless ADB Probe (PRIORITY 1)
```
Hardware: Loona → USB-C cable → Goliath (Windows) OR Loona on WiFi (port 5555)
Tool:     loona_probe(operation="adb_devices") / loona_probe(operation="adb_connect_wifi", host=...)
Recon:    loona_shell(operation="recon_system")
```

Expected outcomes:
- **Device shows 'device'**: Root shell via `loona_shell(operation="recon_system")`. Identify SoC, running KEYi daemons, `/dev` buses, and dump partitions.
- **Device shows 'unauthorized'**: Loona screen may show RSA fingerprint prompt. Accept, retry.
- **No device**: USB-C may be charging-only and port 5555 closed → proceed immediately to Phase 1b (`KY004` WiFi protocol).
- **Device in fastboot/recovery**: Bootloader access — can flash custom images if bootloader unlocked.

### 1b. WiFi Protocol Reverse Engineering (`KY004` — Ports 9676, 13579, 24680, 49152)
Community port scans of Loona (`KY004` / `KY004LN01`) revealed 5 open TCP ports on Loona's local IP:
- **Port `5555`**: Wireless ADB (on some firmware versions).
- **Port `9676`**: TLS 1.3 control/API service presenting a server cert with CN=`KY004` (Issuer=`KEYi`) and enforcing **mTLS client certificate authentication**.
- **Ports `13579`, `24680`, `49152`**: Proprietary binary TCP streams that immediately emit a 10-byte greeting (`ff 00 00 00 00 00 00 00 01 7f`) upon connection. Used for low-latency local remote control, Blockly execution, and telemetry.

Attack workflow (implemented in `loona_probe`, `loona_protocol`, `loona_shell`, and `packetsniffer-mcp`):
1. **LAN Discovery**: Run `loona_probe(operation="scan_lan")` to locate Loona on the `/24` subnet by its signature ports and 10-byte greeting.
2. **APK & mTLS Extraction**: Run `loona_shell(operation="extract_hello_loona_apk")` on a connected Android phone, or hook the app with Frida (`loona_protocol(operation="frida_mtls_script")`) to extract the `KY004` mTLS client cert and `0xFF..0x7F` command packets.
3. **Hotspot / PCAPdroid Capture & Replay**: Route Loona through Windows Mobile Hotspot, capture Remote Control / Blockly moves with `packetsniffer-mcp`, parse with `loona_protocol(operation="parse_loona_pcap")`, and replay dance moves via `loona_protocol(operation="send_binary_frame")`.

## Phase 2: Hardware Reverse Engineering (non-destructive)

### 2a. UART Test Pad Probe
- Open Loona (one screw under rubber cap on underside)
- Scan both PCBs for 3-4 pin unpopulated headers near SoC
- Typical Rockchip UART: 115200 8N1, 3.3V logic level
- Connect CP2102 → Goliath, open serial terminal

### 2b. Motor Controller Protocol Sniffing
- Target: Head-board ↔ Body-board ribbon connector
- Tool: logic-analyzer-mcp (FX2 clone 16ch)
- Decode: UART, I2C, SPI, CAN, custom serial
- Goal: Understand how head board commands motor drivers on body board

### 2c. Sensor Bus Mapping
- I2C scan on accessible buses (if ADB or UART gives access)
- Document I2C addresses for each sensor
- Identify sensor driver ICs from PCB photos

## Phase 3: Full Gut + Replace (RPi/CM5)

### 3a. Keep
- Chassis, shell, ears, wheels
- Motors (2x BLDC wheels, 2x brushed body, 2x brushed ears)
- Battery (Li-Ion pack + BMS)
- Sensors (720p cam, 3D ToF, 4-mic array, IMU)
- Display (if protocol documented or replaceable)

### 3b. Replace
- Mainboard: RPi 5 or CM5 + custom carrier
- Motor controller: off-the-shelf BLDC + brushed DC drivers (e.g. DRV8833, TB6612, ODrive)
- AI stack: Ollama on Goliath or local Coral TPU via USB

### 3c. New AI Stack
```
RPi 5 / CM5
├── Camera: 720p RGB + ToF depth → OpenCV + depth perception
├── Audio: 4-mic array → Whisper/DeepSpeech for wake word + STT
├── Motors: I2C/UART motor drivers → ROS 2 /custom control
├── Display: LCD/OLED for eyes/expression
├── AI: Ollama (remote) + local Coral TPU for vision
└── Connectivity: WiFi for remote brain, USB serial for debug
```
