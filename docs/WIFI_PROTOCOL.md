# Loona (`KY004`) WiFi & Network Protocol Reference

## Overview

Community network reconnaissance and port scanning of the **KEYi Tech Loona** petbot (internal model and certificate Common Name: `KY004` / `KY004LN01`) revealed 5 open TCP ports on Loona's local WiFi IP address.

| Port | Transport | Framing / Certificate | Purpose |
|------|-----------|-----------------------|---------|
| `5555` | TCP | Android ADB protocol | Wireless Android Debug Bridge (open on several firmware revisions) |
| `9676` | TLS 1.3 | Server CN=`KY004`, Issuer=`KEYi` (enforces **mTLS** client cert) | Primary authenticated control & API channel |
| `13579` | Raw TCP | Immediate 10-byte greeting: `ff 00 00 00 00 00 00 00 01 7f` | Binary Stream A (low-latency local commands / telemetry) |
| `24680` | Raw TCP | Immediate 10-byte greeting: `ff 00 00 00 00 00 00 00 01 7f` | Binary Stream B (remote control / Blockly / sensor stream) |
| `49152` | Raw TCP | Immediate 10-byte greeting: `ff 00 00 00 00 00 00 00 01 7f` | Binary Stream C (auxiliary media/control channel) |

---

## 1. The `0xFF .. 0x7F` Binary Stream Framing (Ports `13579`, `24680`, `49152`)

Upon establishing a TCP connection to ports `13579`, `24680`, or `49152`, Loona immediately transmits a 10-byte greeting frame:

```text
Offset:  00 01 02 03 04 05 06 07 08 09
Bytes:   ff 00 00 00 00 00 00 00 01 7f
```

### Frame Hypothesis
- **Byte `0` (`0xFF`)**: Start-of-frame marker.
- **Bytes `1..7`**: Header / payload length / sequence / command class.
- **Byte `8` (`0x01`)**: Opcode or handshake version/ACK.
- **Byte `9` (`0x7F`)**: End-of-frame marker.

### Live Probing & Replay with `loona-mcp`
1. **Verify Greeting & Read Unprompted Telemetry**:
   ```python
   await loona_protocol(operation="capture_greeting", host="192.168.1.XXX", port=13579)
   ```
2. **Replay Captured Movement / Dance Primitives**:
   ```python
   await loona_protocol(
       operation="send_binary_frame",
       host="192.168.1.XXX",
       port=13579,
       payload_hex="ff 00 00 00 00 00 00 00 01 7f",
   )
   ```

---

## 2. Port `9676` (`KY004` mTLS 1.3 Control Channel)

Port `9676` uses TLS 1.3 and presents a server certificate with Common Name `KY004` issued by `KEYi`. During the TLS handshake, Loona sends a `CertificateRequest` frame requiring a valid client certificate from the *Hello Loona* companion app.

### How to Extract the mTLS Client Certificate & Keys

#### Track A: Static APK Extraction (`loona_shell` + `revops`)
1. Connect the Android phone with *Hello Loona* installed via USB debugging.
2. Pull the APK(s) directly into `D:\Dev\repos\loona-mcp\assets\apk`:
   ```python
   await loona_shell(operation="extract_hello_loona_apk")
   ```
3. Inspect the APK contents for `.p12`, `.pfx`, `.bks`, `.pem`, or `.crt`/`.key` files in `assets/` or `res/raw/`, or use `revops` (`die`, `extract_strings`, `ghidra`) on native `.so` libraries.
4. Once extracted, call Loona's port `9676` directly:
   ```python
   await loona_protocol(
       operation="mtls_request",
       host="192.168.1.XXX",
       client_cert_path="D:/Dev/repos/loona-mcp/assets/certs/client.pem",
       client_key_path="D:/Dev/repos/loona-mcp/assets/certs/client.key",
       http_path="/",
   )
   ```

#### Track B: Dynamic Frida Hooking (`loona_protocol` + Frida 17.23.3)
If the APK is packed (e.g., Jiagu 360) or builds the KeyStore dynamically in memory:
1. Generate the Frida hook script:
   ```python
   await loona_protocol(
       operation="frida_mtls_script",
       save_script_path="D:/Dev/repos/loona-mcp/assets/frida/loona_mtls_hook.js",
   )
   ```
2. Run Frida against the app on the phone to intercept `KeyStore.load()` passwords and raw `0xFF` binary commands on sockets.
3. Alternatively, dump a TLS keylog file (`SSLKEYLOGFILE`) with `friTap` and pass it to `packetsniffer-mcp`:
   ```python
   await packetsniffer_ops(
       operation="decode_pcap",
       file_path="C:/captures/loona_session.pcap",
       sslkeylog_path="C:/captures/loona_sslkeys.log",
   )
   ```

---

## 3. Capturing Phone ↔ Loona WiFi Traffic (Remote Control & Blockly Dance Moves)

To capture the exact packets sent when using the *Hello Loona* **Remote Control** joystick or **Google Blockly** routines:

1. **Windows Mobile Hotspot Method (Recommended)**:
   - Enable Windows Mobile Hotspot on the host PC and connect Loona (or the phone) to it.
   - Start a background capture in `packetsniffer-mcp`:
     ```python
     await packetsniffer_ops(
         operation="start_capture",
         filter_expr="tcp port 9676 or tcp port 13579 or tcp port 24680 or tcp port 49152",
         count=1000,
         timeout=120,
         save_path="D:/Dev/repos/loona-mcp/assets/captures/dance_moves.pcap",
     )
     ```
   - Trigger discrete actions in the app (e.g., **Drive Forward**, **Ears Up**, **Body Tilt**).
   - Stop the capture and parse the Loona frames:
     ```python
     await loona_protocol(
         operation="parse_loona_pcap",
         pcap_path="D:/Dev/repos/loona-mcp/assets/captures/dance_moves.pcap",
     )
     ```
2. **PCAPdroid Method (No Root on Android)**:
   - Run PCAPdroid on the Android phone targetting the *Hello Loona* app, export the `.pcap`, and feed it into `loona_protocol(operation="parse_loona_pcap")`.
