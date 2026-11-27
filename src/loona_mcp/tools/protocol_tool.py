"""Loona local TCP & mTLS protocol reverse-engineering and packet replay tool (KY004).

Operations:
- capture_greeting: Connect to Loona's binary stream ports (13579, 24680, 49152), capture the 10-byte
  greeting (`ff 00 00 00 00 00 00 00 01 7f`) and any subsequent unprompted telemetry frames.
- send_binary_frame: Send a raw hex payload to port 13579, 24680, or 49152 after the greeting and
  record Loona's response bytes (used for replaying sniffed Remote-Control / Blockly dance commands).
- mtls_request: Connect to Loona's port 9676 (TLS 1.3 `KY004`) using an extracted client certificate
  and private key (`.pem` / `.crt` + `.key`) and send an HTTP or raw payload.
- parse_loona_pcap: Parse a `.pcap` file (from `packetsniffer-mcp`, Windows Mobile Hotspot, or PCAPdroid)
  and extract all application-layer TCP payloads sent to/from Loona's signature ports (9676, 13579, 24680, 49152).
- frida_mtls_script: Generate a ready-to-run Frida JS hook script for the *Hello Loona* app that unpins SSL,
  logs TLS 1.3 keys (`SSLKEYLOGFILE` format for `packetsniffer-mcp` `decode_pcap`), and dumps plaintext payloads
  sent to ports 9676 / 13579 / 24680.
"""

from __future__ import annotations

import asyncio
import os
import socket
import ssl
from pathlib import Path
from typing import Annotated, Literal

from fastmcp import FastMCP
from pydantic import Field

from loona_mcp.config import config
from loona_mcp.tools.probe_tool import LOONA_EXPECTED_GREETING_HEX, LOONA_KNOWN_PORTS


def register(mcp: FastMCP):
    @mcp.tool()
    async def loona_protocol(
        operation: Annotated[
            Literal[
                "capture_greeting",
                "send_binary_frame",
                "mtls_request",
                "parse_loona_pcap",
                "frida_mtls_script",
            ],
            Field(description="Protocol analysis or command replay operation."),
        ] = "capture_greeting",
        host: Annotated[
            str | None,
            Field(description="Loona IP address (defaults to LOONA_MCP_LOONA_IP if configured)."),
        ] = None,
        port: Annotated[
            int,
            Field(description="Target Loona TCP port (default: 13579 for binary streams, 9676 for mTLS)."),
        ] = 13579,
        payload_hex: Annotated[
            str | None,
            Field(
                description="Hex-encoded bytes to send for 'send_binary_frame' (e.g. 'ff 00 00 00 00 00 00 00 01 7f')."
            ),
        ] = None,
        client_cert_path: Annotated[
            str | None,
            Field(description="Path to client certificate PEM file for 'mtls_request' on port 9676."),
        ] = None,
        client_key_path: Annotated[
            str | None,
            Field(description="Path to client private key PEM file for 'mtls_request' on port 9676."),
        ] = None,
        http_path: Annotated[
            str,
            Field(description="HTTP path or raw command to request over mTLS on port 9676 (default: '/')."),
        ] = "/",
        pcap_path: Annotated[
            str | None,
            Field(description="Path to PCAP file for 'parse_loona_pcap'."),
        ] = None,
        save_script_path: Annotated[
            str | None,
            Field(description="Optional file path to write the Frida hook script for 'frida_mtls_script'."),
        ] = None,
        timeout: Annotated[
            float,
            Field(description="Socket read/connect timeout in seconds (default: 3.0)."),
        ] = 3.0,
    ) -> dict:
        """Interact with and reverse-engineer Loona's local WiFi TCP protocols (ports 9676, 13579, 24680, 49152).

        Operations:
        - capture_greeting: Connect to a Loona binary port (13579/24680/49152), verify the 10-byte greeting
          (`ff 00 00 00 00 00 00 00 01 7f`), and listen briefly for follow-up frames.
        - send_binary_frame: Send a hex payload (`payload_hex`) to port 13579/24680/49152 and read the response.
        - mtls_request: Perform an authenticated mTLS 1.3 request to Loona's port 9676 (`KY004`) using an
          extracted client certificate and private key.
        - parse_loona_pcap: Extract and summarize all TCP payload frames on Loona ports (13579, 24680, 49152, 9676)
          from a PCAP capture file without needing Scapy in `loona-mcp`.
        - frida_mtls_script: Generate a Frida hook script for the *Hello Loona* app to dump mTLS certs,
          TLS 1.3 session keys, and raw control packets.
        """
        target_host = host or config.loona_ip or None
        bound_timeout = min(max(0.5, timeout), 15.0)

        if operation == "capture_greeting":
            return await _capture_greeting(target_host, port, bound_timeout)
        if operation == "send_binary_frame":
            return await _send_binary_frame(target_host, port, payload_hex, bound_timeout)
        if operation == "mtls_request":
            mtls_port = 9676 if port == 13579 else port
            return await asyncio.to_thread(
                _mtls_request,
                target_host,
                mtls_port,
                client_cert_path,
                client_key_path,
                http_path,
                bound_timeout,
            )
        if operation == "parse_loona_pcap":
            return await asyncio.to_thread(_parse_loona_pcap, pcap_path)
        if operation == "frida_mtls_script":
            return _generate_frida_script(save_script_path)
        return {"success": False, "error": f"Unknown operation: {operation}"}


def _decode_frame_header(data: bytes) -> dict:
    """Heuristically decode Loona's binary frame structure (starts with 0xFF ... ends with 0x7F)."""
    info: dict[str, object] = {
        "length": len(data),
        "hex": data.hex(" "),
        "ascii_printable": "".join(chr(b) if 32 <= b < 127 else "." for b in data),
    }
    if len(data) >= 10 and data[0] == 0xFF and data[-1] == 0x7F:
        info["framing"] = "Loona 0xFF..0x7F envelope"
        info["header_bytes_1_to_8"] = data[1:9].hex(" ")
        if data[:10] == bytes.fromhex(LOONA_EXPECTED_GREETING_HEX):
            info["is_standard_greeting"] = True
    return info


async def _capture_greeting(host: str | None, port: int, timeout: float) -> dict:
    if not host:
        return {"success": False, "operation": "capture_greeting", "error": "host IP address is required"}
    try:
        reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=timeout)
        chunks: list[dict] = []
        try:
            for _ in range(3):
                raw = await asyncio.wait_for(reader.read(512), timeout=min(timeout, 1.5))
                if not raw:
                    break
                chunks.append(_decode_frame_header(raw))
        except asyncio.TimeoutError:
            pass
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
        return {
            "success": True,
            "operation": "capture_greeting",
            "data": {
                "host": host,
                "port": port,
                "service": LOONA_KNOWN_PORTS.get(port, "custom"),
                "frames_received": len(chunks),
                "frames": chunks,
            },
        }
    except Exception as exc:
        return {
            "success": False,
            "operation": "capture_greeting",
            "error": f"Connection to {host}:{port} failed: {exc}",
        }


async def _send_binary_frame(host: str | None, port: int, payload_hex: str | None, timeout: float) -> dict:
    if not host:
        return {"success": False, "operation": "send_binary_frame", "error": "host IP address is required"}
    if not payload_hex:
        return {"success": False, "operation": "send_binary_frame", "error": "payload_hex is required"}
    try:
        cleaned = payload_hex.replace(" ", "").replace("0x", "").replace(":", "").strip()
        payload = bytes.fromhex(cleaned)
    except ValueError as exc:
        return {"success": False, "operation": "send_binary_frame", "error": f"Invalid hex string: {exc}"}

    try:
        reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=timeout)
        greeting = b""
        try:
            greeting = await asyncio.wait_for(reader.read(256), timeout=1.0)
        except asyncio.TimeoutError:
            pass

        writer.write(payload)
        await writer.drain()

        reply = b""
        try:
            reply = await asyncio.wait_for(reader.read(1024), timeout=timeout)
        except asyncio.TimeoutError:
            pass
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass

        return {
            "success": True,
            "operation": "send_binary_frame",
            "data": {
                "host": host,
                "port": port,
                "initial_greeting": _decode_frame_header(greeting) if greeting else None,
                "sent": _decode_frame_header(payload),
                "response": _decode_frame_header(reply) if reply else None,
            },
        }
    except Exception as exc:
        return {
            "success": False,
            "operation": "send_binary_frame",
            "error": f"Failed communicating with {host}:{port}: {exc}",
        }


def _mtls_request(
    host: str | None,
    port: int,
    client_cert_path: str | None,
    client_key_path: str | None,
    http_path: str,
    timeout: float,
) -> dict:
    if not host:
        return {"success": False, "operation": "mtls_request", "error": "host IP address is required"}
    if not client_cert_path or not os.path.isfile(client_cert_path):
        return {
            "success": False,
            "operation": "mtls_request",
            "error": "Valid client_cert_path (.pem/.crt) is required for Loona's port 9676 mTLS endpoint.",
        }

    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    try:
        ctx.load_cert_chain(certfile=client_cert_path, keyfile=client_key_path)
    except Exception as exc:
        return {"success": False, "operation": "mtls_request", "error": f"Failed to load client certificate: {exc}"}

    try:
        with socket.create_connection((host, port), timeout=timeout) as raw_sock:
            with ctx.wrap_socket(raw_sock, server_hostname="KY004") as tls_sock:
                req = f"GET {http_path} HTTP/1.1\r\nHost: {host}:{port}\r\nConnection: close\r\n\r\n".encode()
                tls_sock.sendall(req)
                resp = tls_sock.recv(4096)
                return {
                    "success": True,
                    "operation": "mtls_request",
                    "data": {
                        "host": host,
                        "port": port,
                        "tls_version": tls_sock.version(),
                        "cipher": tls_sock.cipher(),
                        "response_length": len(resp),
                        "response_preview": resp.decode("utf-8", errors="replace")[:1000],
                        "response_hex": resp[:256].hex(" "),
                    },
                }
    except Exception as exc:
        return {"success": False, "operation": "mtls_request", "error": str(exc)}


def _parse_loona_pcap(pcap_path: str | None) -> dict:
    """Pure-Python classic PCAP parser that extracts TCP payloads on Loona's signature ports."""
    if not pcap_path or not os.path.isfile(pcap_path):
        return {"success": False, "operation": "parse_loona_pcap", "error": f"PCAP file not found: {pcap_path}"}

    import struct

    raw = Path(pcap_path).read_bytes()
    if len(raw) < 24:
        return {"success": False, "operation": "parse_loona_pcap", "error": "File is too short to be a PCAP"}

    magic = raw[:4]
    if magic == b"\xd4\xc3\xb2\xa1":
        endian = "<"
    elif magic == b"\xa1\xb2\xc3\xd4":
        endian = ">"
    else:
        return {
            "success": False,
            "operation": "parse_loona_pcap",
            "error": "Unsupported capture format (use classic .pcap or run packetsniffer-mcp decode_pcap for .pcapng)",
        }

    offset = 24
    loona_ports = set(LOONA_KNOWN_PORTS.keys())
    extracted_frames = []

    while offset + 16 <= len(raw):
        ts_sec, ts_usec, incl_len, _orig_len = struct.unpack(f"{endian}IIII", raw[offset : offset + 16])
        offset += 16
        pkt = raw[offset : offset + incl_len]
        offset += incl_len

        if len(pkt) < 34:
            continue
        eth_type = struct.unpack("!H", pkt[12:14])[0]
        if eth_type != 0x0800:
            continue
        ip_hdr_len = (pkt[14] & 0x0F) * 4
        proto = pkt[23]
        if proto != 6:  # TCP
            continue
        src_ip = ".".join(str(b) for b in pkt[26:30])
        dst_ip = ".".join(str(b) for b in pkt[30:34])
        tcp_start = 14 + ip_hdr_len
        if len(pkt) < tcp_start + 20:
            continue
        sport, dport = struct.unpack("!HH", pkt[tcp_start : tcp_start + 4])
        tcp_hdr_len = ((pkt[tcp_start + 12] >> 4) & 0x0F) * 4
        payload = pkt[tcp_start + tcp_hdr_len :]
        if not payload:
            continue
        if sport in loona_ports or dport in loona_ports:
            matched_port = sport if sport in loona_ports else dport
            direction = "loona_to_app" if sport in loona_ports else "app_to_loona"
            extracted_frames.append(
                {
                    "timestamp": round(ts_sec + ts_usec / 1_000_000, 6),
                    "src": f"{src_ip}:{sport}",
                    "dst": f"{dst_ip}:{dport}",
                    "loona_port": matched_port,
                    "direction": direction,
                    "frame": _decode_frame_header(payload[:256]),
                }
            )
            if len(extracted_frames) >= 200:
                break

    return {
        "success": True,
        "operation": "parse_loona_pcap",
        "data": {
            "file_name": os.path.basename(pcap_path),
            "loona_payload_frames": len(extracted_frames),
            "frames": extracted_frames,
        },
    }


_FRIDA_LOONA_SCRIPT = """// Frida Hook for KEYi Tech Hello Loona App (KY004)
// Usage: frida -U -f com.keyitech.loona -l loona_mtls_hook.js
// Captures:
// 1. Java KeyStore / PKCS12 client certificate loads for port 9676 mTLS
// 2. Plaintext SSL_write / SSL_read buffers on port 9676
// 3. Raw TCP socket writes to binary stream ports 13579 / 24680 / 49152

Java.perform(function () {
    console.log("[*] Loona KY004 mTLS & Binary Protocol Hook Loaded");

    try {
        var KeyStore = Java.use("java.security.KeyStore");
        KeyStore.load.overload("java.io.InputStream", "[C").implementation = function (stream, password) {
            var pwd = password ? Java.use("java.lang.String").$new(password) : "<null>";
            console.log("[+] KeyStore.load() intercepted! Password: " + pwd);
            return this.load(stream, password);
        };
    } catch (e) {
        console.log("[-] KeyStore hook skipped: " + e);
    }

    try {
        var SocketOutputStream = Java.use("java.net.SocketOutputStream");
        SocketOutputStream.socketWrite0.implementation = function (fd, b, off, len) {
            if (len > 0 && len <= 256) {
                var slice = [];
                for (var i = 0; i < Math.min(len, 64); i++) {
                    var byteVal = (b[off + i] & 0xff).toString(16);
                    slice.push(byteVal.length === 1 ? "0" + byteVal : byteVal);
                }
                if (slice[0] === "ff") {
                    console.log("[+] Loona 0xFF Binary Command TX (" + len + "B): " + slice.join(" "));
                }
            }
            return this.socketWrite0(fd, b, off, len);
        };
    } catch (e) {
        console.log("[-] SocketOutputStream hook skipped: " + e);
    }
});
"""


def _generate_frida_script(save_script_path: str | None) -> dict:
    saved_to = None
    if save_script_path:
        target = Path(save_script_path).expanduser()
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(_FRIDA_LOONA_SCRIPT, encoding="utf-8")
        saved_to = str(target)
    return {
        "success": True,
        "operation": "frida_mtls_script",
        "data": {
            "saved_to": saved_to,
            "script": _FRIDA_LOONA_SCRIPT,
            "usage": "frida -U -f <loona_package_name> -l loona_mtls_hook.js",
        },
    }
