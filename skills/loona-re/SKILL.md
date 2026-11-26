---
name: loona-re
description: KEYi Tech Loona (KY004) reverse engineering, WiFi protocol analysis (ports 9676 mTLS & 13579/24680/49152 binary streams), USB/WiFi ADB recon, and Boomy multi-robot dance choreography
---

# Loona Reverse Engineering & Control Skill (`loona-re`)

Full-stack software and hardware reverse-engineering bench for the **KEYi Tech Loona (`KY004`)** petbot. Designed to unlock local control over Loona's 6 degrees of freedom (2x BLDC wheels, 2x body posture motors, 2x planetary-gear ears, plus 2.4" LCD eyes) without opening the ultrasonically welded drive housings, so Loona can perform synchronized routines with **Boomy** (`yahboom-mcp`).

## Tool Surface (5 Portmanteau Tools)

| Tool | Operations (`operation=`) | When to Use |
|------|---------------------------|-------------|
| `loona_status` | — | Check `adb.exe` readiness, `KY004` ports, attack vector status, and sibling fleet tools |
| `loona_probe` | `adb_devices` / `adb_connect_wifi` / `scan_lan` / `probe_ports` / `tls_cert_info` | First step whenever Loona is powered on: find its LAN IP, check ADB, verify the 10-byte `ff 00 00 00 00 00 00 00 01 7f` greeting, and inspect port `9676` TLS 1.3 |
| `loona_shell` | `shell` / `recon_system` / `pull` / `push` / `extract_hello_loona_apk` | When ADB is connected to Loona (run `recon_system`) OR when an Android phone with *Hello Loona* is plugged into USB (run `extract_hello_loona_apk`) |
| `loona_protocol` | `capture_greeting` / `send_binary_frame` / `mtls_request` / `parse_loona_pcap` / `frida_mtls_script` | Capture/replay `0xFF..0x7F` binary movement packets on ports `13579`/`24680`/`49152`, query port `9676` with mTLS certs, parse captured `.pcap` files, or generate Frida hooks |
| `loona_hardware` | `adb_probe` / `motor_sniff` / `sensor_identify` / `pinout_map` | Hardware teardown reference, 6-motor specs, 9-sensor map, and logic-analyzer ribbon probing |

## Workflow 1 — Zero-Screwdriver Live Discovery (When Loona is Switched On)

1. `loona_probe(operation="adb_devices")` → Check if USB-C ADB enumerates Loona directly.
2. `loona_probe(operation="scan_lan")` → Async TCP scan across the local `/24` subnet for ports `9676`, `13579`, `24680`, `5555`. Automatically flags any host returning the `ff 00 00 00 00 00 00 00 01 7f` greeting as `likely_loona: True`.
3. `loona_probe(operation="probe_ports", host="<loona_ip>")` → Confirm all 5 signature ports on Loona's IP.
4. If port `5555` is open: `loona_probe(operation="adb_connect_wifi", host="<loona_ip>")` followed by `loona_shell(operation="recon_system")`.

## Workflow 2 — Capturing & Replaying Remote-Control / Blockly Dance Moves

1. Turn on **Windows Mobile Hotspot** on the host PC and connect Loona (or the phone running *Hello Loona*) to it.
2. In `packetsniffer-mcp`, start a filtered background capture:
   `packetsniffer_ops(operation="start_capture", filter_expr="tcp port 9676 or tcp port 13579 or tcp port 24680 or tcp port 49152", save_path="D:/Dev/repos/loona-mcp/assets/captures/dance.pcap")`
3. In the *Hello Loona* app, trigger one distinct movement (e.g., **Wiggle Ears**, **Body Tilt Up**, **Spin Left**).
4. Stop the capture in `packetsniffer-mcp` and extract the Loona binary frames:
   `loona_protocol(operation="parse_loona_pcap", pcap_path="D:/Dev/repos/loona-mcp/assets/captures/dance.pcap")`
5. Replay the `app_to_loona` `0xFF..0x7F` hex payload directly to Loona:
   `loona_protocol(operation="send_binary_frame", host="<loona_ip>", port=13579, payload_hex="<captured_hex>")`

## Workflow 3 — Defeating Port `9676` mTLS (`KY004`) via APK + Frida

1. Plug the Android phone with *Hello Loona* into the PC and run:
   `loona_shell(operation="extract_hello_loona_apk")`
2. Generate the Frida hook script:
   `loona_protocol(operation="frida_mtls_script", save_script_path="D:/Dev/repos/loona-mcp/assets/frida/loona_mtls_hook.js")`
3. Run Frida (`frida -U -f <package> -l loona_mtls_hook.js`) or inspect the pulled APK with `revops` (`die`, `extract_strings`, `ghidra`) to recover the client `.p12`/`.pem` certificate and password.
4. Test authenticated requests against port `9676`:
   `loona_protocol(operation="mtls_request", host="<loona_ip>", client_cert_path="...", client_key_path="...")`

## Workflow 4 — Synchronized Loona + Boomy Dance Choreography

Once movement frames (`send_binary_frame` or `mtls_request`) are mapped:
- Trigger Loona's ear wiggle, body bow, and wheel spin via `loona_protocol(operation="send_binary_frame", ...)` in parallel with Boomy's mecanum strafe and gimbal nod via `yahboom-mcp` (`:10892`) or `robotics-mcp` (`:10706`).
