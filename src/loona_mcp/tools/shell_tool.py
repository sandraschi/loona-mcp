"""Loona ADB shell, system reconnaissance, and APK extraction tool.

Operations:
- shell: Run a shell command on Loona via ADB (e.g., `ps -A`, `netstat -tulnp`, `ls /dev`).
- recon_system: Automated one-shot reconnaissance over ADB (SoC/CPU info, kernel, running KEYi daemons,
  listening TCP/UDP sockets, serial/I2C/GPIO nodes in `/dev`, and network interfaces).
- pull: Pull a file or directory from Loona (or an Android phone running Hello Loona) to the host PC.
- push: Push a file (such as `frida-server` or a test script) to Loona or an Android phone.
- extract_hello_loona_apk: Locate and pull the installed Hello Loona companion app APK(s) from a connected
  Android phone so we can extract the KY004 mTLS client certificate and binary protocol framing.
"""

from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path
from typing import Annotated, Literal

from fastmcp import FastMCP
from pydantic import Field

from loona_mcp.config import config


def register(mcp: FastMCP):
    @mcp.tool()
    async def loona_shell(
        operation: Annotated[
            Literal[
                "shell",
                "recon_system",
                "pull",
                "push",
                "extract_hello_loona_apk",
            ],
            Field(description="ADB shell or file/APK extraction operation."),
        ] = "recon_system",
        command: Annotated[
            str | None,
            Field(description="Shell command to execute on the target device for 'shell'."),
        ] = None,
        remote_path: Annotated[
            str | None,
            Field(description="Path on the Android/Loona device for 'pull' or 'push'."),
        ] = None,
        local_path: Annotated[
            str | None,
            Field(description="Local path on the Windows PC for 'pull', 'push', or 'extract_hello_loona_apk'."),
        ] = None,
        serial: Annotated[
            str | None,
            Field(description="Optional ADB device serial or 'IP:5555' when multiple devices are connected."),
        ] = None,
        timeout: Annotated[
            int,
            Field(description="Command timeout in seconds (default: 20)."),
        ] = 20,
    ) -> dict:
        """Execute ADB commands, run automated Loona hardware/daemon reconnaissance, or pull the Hello Loona APK.

        Operations:
        - shell: Execute an arbitrary shell command on Loona via ADB.
        - recon_system: Run a safe battery of reconnaissance commands over ADB to identify the SoC,
          partitions, running KEYi services/daemons, listening ports (9676/13579/24680), and `/dev` hardware buses.
        - pull: Pull a file or folder from the device (`remote_path` -> `local_path`).
        - push: Push a local file to the device (`local_path` -> `remote_path`).
        - extract_hello_loona_apk: Search a connected Android phone for the Hello Loona package (`com.keyi.*` / `loona`)
          and pull its APK file(s) into `local_path` for static/Frida reverse engineering.
        """
        bound_timeout = min(max(3, timeout), 120)
        if operation == "shell":
            if not command:
                return {"success": False, "operation": "shell", "error": "command is required for 'shell'"}
            return await asyncio.to_thread(_adb_shell, command, serial, bound_timeout)
        if operation == "recon_system":
            return await asyncio.to_thread(_recon_system, serial, bound_timeout)
        if operation == "pull":
            return await asyncio.to_thread(_adb_pull, remote_path, local_path, serial, bound_timeout)
        if operation == "push":
            return await asyncio.to_thread(_adb_push, local_path, remote_path, serial, bound_timeout)
        if operation == "extract_hello_loona_apk":
            return await asyncio.to_thread(_extract_hello_loona_apk, local_path, serial, bound_timeout)
        return {"success": False, "error": f"Unknown operation: {operation}"}


def _adb_base_cmd(serial: str | None = None) -> list[str]:
    cmd = [config.resolved_adb]
    if serial:
        cmd.extend(["-s", serial])
    return cmd


def _adb_shell(command: str, serial: str | None, timeout: int) -> dict:
    cmd = [*_adb_base_cmd(serial), "shell", command]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
        return {
            "success": proc.returncode == 0,
            "operation": "shell",
            "data": {
                "command": command,
                "returncode": proc.returncode,
                "stdout": (proc.stdout or "").strip(),
                "stderr": (proc.stderr or "").strip(),
            },
        }
    except Exception as exc:
        return {"success": False, "operation": "shell", "error": str(exc)}


def _recon_system(serial: str | None, timeout: int) -> dict:
    probes = {
        "uname": "uname -a",
        "cpuinfo": "cat /proc/cpuinfo | head -n 30",
        "properties": "getprop | grep -iE 'keyi|loona|ky004|ro.product|ro.board|ro.hardware'",
        "keyi_processes": "ps -A | grep -iE 'keyi|loona|motor|cam|tof|ai|daemon'",
        "listening_ports": "netstat -tulnp 2>/dev/null || ss -tulnp",
        "dev_buses": "ls -l /dev/ttyS* /dev/ttyUSB* /dev/i2c* /dev/spidev* /dev/video* 2>/dev/null",
        "partitions": "cat /proc/partitions",
    }
    report: dict[str, str] = {}
    any_ok = False
    for key, shell_cmd in probes.items():
        res = _adb_shell(shell_cmd, serial, timeout=min(timeout, 15))
        if res.get("success"):
            any_ok = True
            report[key] = res["data"]["stdout"]
        else:
            err = res.get("error") or res.get("data", {}).get("stderr", "")
            report[key] = f"[error] {err}"
            if "no devices" in err.lower() or "not found" in err.lower():
                return {
                    "success": False,
                    "operation": "recon_system",
                    "error": f"No ADB device connected ({err}). Connect Loona via USB-C or run loona_probe(operation='adb_connect_wifi').",
                }
    return {
        "success": any_ok,
        "operation": "recon_system",
        "data": report,
    }


def _adb_pull(remote_path: str | None, local_path: str | None, serial: str | None, timeout: int) -> dict:
    if not remote_path or not local_path:
        return {"success": False, "operation": "pull", "error": "remote_path and local_path are required"}
    target = Path(local_path).expanduser()
    target.parent.mkdir(parents=True, exist_ok=True)
    cmd = [*_adb_base_cmd(serial), "pull", remote_path, str(target)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
        return {
            "success": proc.returncode == 0,
            "operation": "pull",
            "data": {
                "remote_path": remote_path,
                "local_path": str(target),
                "output": ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip(),
            },
        }
    except Exception as exc:
        return {"success": False, "operation": "pull", "error": str(exc)}


def _adb_push(local_path: str | None, remote_path: str | None, serial: str | None, timeout: int) -> dict:
    if not local_path or not remote_path:
        return {"success": False, "operation": "push", "error": "local_path and remote_path are required"}
    src = Path(local_path).expanduser()
    if not src.exists():
        return {"success": False, "operation": "push", "error": f"Local file not found: {src}"}
    cmd = [*_adb_base_cmd(serial), "push", str(src), remote_path]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
        return {
            "success": proc.returncode == 0,
            "operation": "push",
            "data": {
                "local_path": str(src),
                "remote_path": remote_path,
                "output": ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip(),
            },
        }
    except Exception as exc:
        return {"success": False, "operation": "push", "error": str(exc)}


def _extract_hello_loona_apk(local_path: str | None, serial: str | None, timeout: int) -> dict:
    """Find the Hello Loona package on a connected Android phone and pull all split/base APKs."""
    out_dir = Path(local_path or "D:/Dev/repos/loona-mcp/assets/apk").expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)

    pkg_res = _adb_shell("pm list packages", serial, timeout)
    if not pkg_res.get("success"):
        return {
            "success": False,
            "operation": "extract_hello_loona_apk",
            "error": pkg_res.get("error") or pkg_res.get("data", {}).get("stderr", "Failed to list packages"),
        }

    packages = [
        line.replace("package:", "").strip()
        for line in pkg_res["data"]["stdout"].splitlines()
        if any(k in line.lower() for k in ("keyi", "loona", "helloloona"))
    ]
    if not packages:
        return {
            "success": False,
            "operation": "extract_hello_loona_apk",
            "error": "No KEYi / Hello Loona package found on the connected Android device.",
        }

    pulled_files = []
    for pkg in packages:
        path_res = _adb_shell(f"pm path {pkg}", serial, timeout)
        apk_paths = [
            line.replace("package:", "").strip()
            for line in path_res.get("data", {}).get("stdout", "").splitlines()
            if line.strip().startswith("package:")
        ]
        for idx, remote_apk in enumerate(apk_paths):
            dest = out_dir / f"{pkg}_{idx}_{Path(remote_apk).name}"
            pull_res = _adb_pull(remote_apk, str(dest), serial, timeout=timeout)
            pulled_files.append(
                {
                    "package": pkg,
                    "remote_apk": remote_apk,
                    "local_apk": str(dest),
                    "success": pull_res.get("success", False),
                }
            )

    return {
        "success": any(f["success"] for f in pulled_files),
        "operation": "extract_hello_loona_apk",
        "data": {
            "packages_matched": packages,
            "output_directory": str(out_dir),
            "pulled_apks": pulled_files,
            "next_step": "Analyze pulled APKs with revops (extract_strings / die / Ghidra) to extract KY004 mTLS certs and port 13579/24680 packet builders.",
        },
    }
