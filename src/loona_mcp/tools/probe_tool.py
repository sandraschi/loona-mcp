"""Loona live network, ADB, and protocol reconnaissance tool (KY004).

Operations:
- adb_devices: Run real `adb devices -l` using the auto-resolved Android Platform Tools path.
- adb_connect_wifi: Attempt `adb connect <host>:5555` over WiFi.
- scan_lan: Scan a local /24 subnet for Loona's known signature ports (9676, 13579, 24680, 49152, 5555).
- probe_ports: Connect to Loona's open TCP ports on a target IP, read the 10-byte binary greeting
  (`ff 00 00 00 00 00 00 00 01 7f`) on 13579/24680/49152, and inspect port 5555.
- tls_cert_info: Perform a TLS 1.3 handshake probe against Loona's port 9676 (`KY004` mTLS endpoint)
  and extract the server certificate metadata and mTLS requirements.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
import ssl
import subprocess
from pathlib import Path
from typing import Annotated, Literal

from fastmcp import FastMCP
from pydantic import Field

from loona_mcp.config import config

LOONA_KNOWN_PORTS: dict[int, str] = {
    5555: "Android ADB over WiFi",
    9676: "KY004 mTLS 1.3 Control / API Channel",
    13579: "Loona Binary Stream A (10-byte greeting)",
    24680: "Loona Binary Stream B (10-byte greeting)",
    49152: "Loona Binary Stream C (10-byte greeting)",
}
LOONA_EXPECTED_GREETING_HEX = "ff 00 00 00 00 00 00 00 01 7f"


def register(mcp: FastMCP):
    @mcp.tool()
    async def loona_probe(
        operation: Annotated[
            Literal[
                "adb_devices",
                "adb_connect_wifi",
                "scan_lan",
                "probe_ports",
                "tls_cert_info",
            ],
            Field(description="Live reconnaissance operation to run."),
        ] = "adb_devices",
        host: Annotated[
            str | None,
            Field(
                description="Target Loona IP address (defaults to LOONA_MCP_LOONA_IP if set). Required for 'adb_connect_wifi', 'probe_ports', and 'tls_cert_info'."
            ),
        ] = None,
        subnet: Annotated[
            str | None,
            Field(
                description="CIDR subnet to scan for 'scan_lan' (e.g. '192.168.1.0/24'). If omitted, auto-detects the local LAN /24."
            ),
        ] = None,
        port: Annotated[
            int,
            Field(description="Port for 'tls_cert_info' (default: 9676) or 'adb_connect_wifi' (default: 5555)."),
        ] = 9676,
        timeout: Annotated[
            float,
            Field(description="Per-host connection timeout in seconds (default: 1.5)."),
        ] = 1.5,
    ) -> dict:
        """Live USB-C ADB and WiFi protocol probing for the KEYi Tech Loona (KY004) petbot.

        Operations:
        - adb_devices: Execute `adb devices -l` to check for USB-C or wireless ADB sessions.
        - adb_connect_wifi: Connect wireless ADB to `<host>:5555` (or custom port).
        - scan_lan: Fast async TCP scan across the local /24 subnet for Loona's signature ports
          (9676 mTLS, 13579/24680/49152 binary streams, 5555 ADB).
        - probe_ports: Probe all known Loona ports on `host` and verify the 10-byte binary greeting
          (`ff 00 00 00 00 00 00 00 01 7f`) on ports 13579, 24680, and 49152.
        - tls_cert_info: Probe the TLS 1.3 service on port 9676 to inspect the `KY004` certificate
          and verify whether mTLS client certificate authentication is enforced.
        """
        target_host = host or config.loona_ip or None

        if operation == "adb_devices":
            return await asyncio.to_thread(_run_adb_devices)
        if operation == "adb_connect_wifi":
            adb_port = 5555 if port == 9676 else port
            return await asyncio.to_thread(_run_adb_connect, target_host, adb_port)
        if operation == "scan_lan":
            return await _scan_lan(subnet, timeout=min(max(0.2, timeout), 5.0))
        if operation == "probe_ports":
            return await _probe_ports(target_host, timeout=min(max(0.5, timeout), 10.0))
        if operation == "tls_cert_info":
            return await asyncio.to_thread(_tls_cert_info, target_host, port, min(max(0.5, timeout), 10.0))
        return {"success": False, "error": f"Unknown operation: {operation}"}


def _run_adb_devices() -> dict:
    adb = config.resolved_adb
    if not Path(adb).is_file() and adb == "adb":
        return {
            "success": False,
            "operation": "adb_devices",
            "error": "adb executable not found. Install Android Platform Tools (winget install Google.PlatformTools).",
        }
    try:
        proc = subprocess.run(
            [adb, "devices", "-l"],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
    except Exception as exc:
        return {"success": False, "operation": "adb_devices", "adb_path": adb, "error": str(exc)}

    lines = [line.strip() for line in (proc.stdout or "").splitlines() if line.strip()]
    devices = []
    for line in lines:
        if line.lower().startswith("list of devices") or line.startswith("*"):
            continue
        parts = line.split()
        if len(parts) >= 2:
            devices.append(
                {
                    "serial": parts[0],
                    "state": parts[1],
                    "details": " ".join(parts[2:]),
                }
            )
    return {
        "success": proc.returncode == 0,
        "operation": "adb_devices",
        "data": {
            "adb_path": adb,
            "device_count": len(devices),
            "devices": devices,
            "raw_output": (proc.stdout or "").strip(),
        },
    }


def _run_adb_connect(host: str | None, port: int) -> dict:
    if not host:
        return {"success": False, "operation": "adb_connect_wifi", "error": "host IP address is required"}
    adb = config.resolved_adb
    target = f"{host}:{port}"
    try:
        proc = subprocess.run(
            [adb, "connect", target],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        connected = "connected to" in output.lower()
        return {
            "success": proc.returncode == 0 and connected,
            "operation": "adb_connect_wifi",
            "data": {
                "adb_path": adb,
                "target": target,
                "connected": connected,
                "output": output,
            },
        }
    except Exception as exc:
        return {"success": False, "operation": "adb_connect_wifi", "error": str(exc)}


def _detect_local_subnet() -> str:
    """Detect the primary active LAN IPv4 /24 subnet."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("1.1.1.1", 80))
        local_ip = s.getsockname()[0]
    except Exception:
        local_ip = "192.168.1.1"
    finally:
        s.close()
    net = ipaddress.ip_network(f"{local_ip}/24", strict=False)
    return str(net)


async def _check_port(ip: str, port: int, timeout: float, read_banner: bool = False) -> dict | None:
    try:
        reader, writer = await asyncio.wait_for(asyncio.open_connection(ip, port), timeout=timeout)
        banner_hex = None
        if read_banner:
            try:
                data = await asyncio.wait_for(reader.read(32), timeout=min(timeout, 1.5))
                if data:
                    banner_hex = data.hex(" ")
            except asyncio.TimeoutError:
                banner_hex = ""
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        return {
            "port": port,
            "service": LOONA_KNOWN_PORTS.get(port, "tcp"),
            "banner_hex": banner_hex,
            "matches_loona_greeting": banner_hex == LOONA_EXPECTED_GREETING_HEX if banner_hex else False,
        }
    except Exception:
        return None


async def _scan_lan(subnet: str | None, timeout: float = 0.6) -> dict:
    cidr = subnet or _detect_local_subnet()
    try:
        network = ipaddress.ip_network(cidr, strict=False)
    except ValueError as exc:
        return {"success": False, "operation": "scan_lan", "error": f"Invalid subnet '{cidr}': {exc}"}

    if network.num_addresses > 1024:
        return {
            "success": False,
            "operation": "scan_lan",
            "error": f"Subnet {cidr} is too large ({network.num_addresses} addresses); specify a /24 or smaller.",
        }

    # Scan signature ports 9676 (KY004 mTLS) and 13579 (binary stream) first across all hosts
    signature_ports = (9676, 13579, 24680, 5555)
    sem = asyncio.Semaphore(128)
    candidates: dict[str, list[dict]] = {}

    async def probe_host_port(ip_str: str, p: int):
        async with sem:
            res = await _check_port(ip_str, p, timeout=timeout, read_banner=(p in (13579, 24680)))
            if res is not None:
                candidates.setdefault(ip_str, []).append(res)

    tasks = [
        probe_host_port(str(host_ip), p)
        for host_ip in network.hosts()
        for p in signature_ports
    ]
    await asyncio.gather(*tasks)

    results = []
    for ip_str, open_ports in sorted(candidates.items()):
        ports_set = {item["port"] for item in open_ports}
        is_loona = bool(ports_set & {9676, 13579, 24680}) or any(
            item.get("matches_loona_greeting") for item in open_ports
        )
        results.append(
            {
                "ip": ip_str,
                "likely_loona": is_loona,
                "open_ports": sorted(open_ports, key=lambda x: x["port"]),
            }
        )

    return {
        "success": True,
        "operation": "scan_lan",
        "data": {
            "subnet": str(network),
            "hosts_scanned": sum(1 for _ in network.hosts()),
            "matches_found": len(results),
            "candidates": results,
        },
    }


async def _probe_ports(host: str | None, timeout: float = 1.5) -> dict:
    if not host:
        return {"success": False, "operation": "probe_ports", "error": "host IP address is required"}

    tasks = [
        _check_port(host, p, timeout=timeout, read_banner=(p in (13579, 24680, 49152)))
        for p in sorted(LOONA_KNOWN_PORTS.keys())
    ]
    checked = await asyncio.gather(*tasks)
    open_ports = [res for res in checked if res is not None]
    closed_ports = [p for p in sorted(LOONA_KNOWN_PORTS.keys()) if p not in {r["port"] for r in open_ports}]

    return {
        "success": True,
        "operation": "probe_ports",
        "data": {
            "host": host,
            "open_ports": open_ports,
            "closed_ports": closed_ports,
            "expected_greeting_hex": LOONA_EXPECTED_GREETING_HEX,
        },
    }


def _tls_cert_info(host: str | None, port: int = 9676, timeout: float = 3.0) -> dict:
    """Inspect Loona's port 9676 TLS 1.3 endpoint and server certificate."""
    if not host:
        return {"success": False, "operation": "tls_cert_info", "error": "host IP address is required"}

    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    try:
        with socket.create_connection((host, port), timeout=timeout) as raw_sock:
            with ctx.wrap_socket(raw_sock, server_hostname=host) as tls_sock:
                version = tls_sock.version()
                cipher = tls_sock.cipher()
                der_cert = tls_sock.getpeercert(binary_form=True)
                pem_cert = ssl.DER_cert_to_PEM_cert(der_cert) if der_cert else None
                return {
                    "success": True,
                    "operation": "tls_cert_info",
                    "data": {
                        "host": host,
                        "port": port,
                        "tls_version": version,
                        "cipher": cipher,
                        "mtls_required_during_handshake": False,
                        "server_cert_pem": pem_cert,
                    },
                }
    except ssl.SSLError as ssl_err:
        return {
            "success": True,
            "operation": "tls_cert_info",
            "data": {
                "host": host,
                "port": port,
                "mtls_or_handshake_alert": str(ssl_err),
                "note": (
                    "TLS alert during handshake typically confirms Loona's port 9676 mTLS requirement "
                    "(requires client certificate issued to Hello Loona app for KY004)."
                ),
            },
        }
    except Exception as exc:
        return {
            "success": False,
            "operation": "tls_cert_info",
            "error": f"Could not connect to {host}:{port}: {exc}",
        }
