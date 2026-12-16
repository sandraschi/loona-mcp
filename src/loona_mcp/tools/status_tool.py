"""Loona status and discovery tool.

Operations: status, attack_vectors, fleet_assets.
"""

import os

from fastmcp import FastMCP

from loona_mcp.config import config


def register(mcp: FastMCP):
    @mcp.tool()
    async def loona_status() -> dict:
        """Check Loona MCP server status and connectivity to the robot.

        Returns current phase, hardware connection state, and attack vector progress.

        ## Return Format
        {"success": bool, "phase": str, "hardware": dict, "attack_vectors": dict}

        ## Examples
        await loona_status()
        """
        adb_exe = config.resolved_adb
        adb_ready = os.path.isfile(adb_exe)
        return {
            "success": True,
            "phase": "phase-1-adb-and-wifi-probe",
            "hardware": {
                "loona_connected": False,
                "adb_available": adb_ready,
                "adb_path": adb_exe,
                "wifi_api_available": False,
                "known_wifi_ports": [5555, 9676, 13579, 24680, 49152],
                "uart_accessible": False,
                "emmc_dumped": False,
            },
            "attack_vectors": [
                {
                    "priority": 1,
                    "name": "USB-C / WiFi ADB (port 5555)",
                    "status": "ready_to_probe",
                    "description": "Run loona_probe(operation='adb_devices') or loona_probe(operation='adb_connect_wifi')",
                },
                {
                    "priority": 2,
                    "name": "WiFi Protocol & Port Probe (KY004)",
                    "status": "ready_to_probe",
                    "description": "Scan LAN for ports 9676 (mTLS 1.3) and 13579/24680/49152 (10-byte greeting ff 00..01 7f) + Frida/packetsniffer-mcp",
                },
                {
                    "priority": 3,
                    "name": "UART test pads",
                    "status": "not_probed",
                    "description": "Scan PCB for TX/RX/GND clusters near SoC (115200 8N1 3.3V)",
                },
                {
                    "priority": 4,
                    "name": "Motor protocol sniff",
                    "status": "pending",
                    "description": "Logic analyzer on head-body ribbon to reverse motor control protocol",
                },
                {
                    "priority": 5,
                    "name": "eMMC ISP clip",
                    "status": "not_attempted",
                    "description": "In-circuit eMMC read via ISP clip (non-destructive)",
                },
                {
                    "priority": 6,
                    "name": "eMMC chip-off",
                    "status": "not_attempted",
                    "description": "Destructive last resort - desolder eMMC, read externally",
                },
            ],
            "fleet_assets": {
                "packetsniffer_mcp": {"ready": True, "use": "Sniff WiFi / USBPcap / TShark TLS keylog decode"},
                "reversing_mcp": {
                    "port": 10750,
                    "ready": True,
                    "use": "Frida 17.23.3 SSL unpinning, Ghidra 12.1.3, DIE",
                },
                "logic_analyzer_mcp": {"port": 10985, "ready": True, "use": "Sniff motor controller / UART"},
                "oscilloscope_mcp": {"port": 10936, "ready": True, "use": "Analog probing of motor PWM / sensor rails"},
                "yahboom_mcp": {"port": 10892, "ready": True, "use": "Motion/sensor patterns to clone"},
                "robotics_mcp": {"port": 10706, "ready": True, "use": "Unified robot control abstraction"},
            },
            "tooling_required": {
                "logic_analyzer": "FX2 clone 16ch ~€15",
                "oscilloscope": "FNIRSI 1014D ~€70",
                "usb_uart": "CP2102 ~€3",
                "emmc_isp_clip": "BGA153 adapter ~€10",
            },
            "docs": {
                "spec": "docs/SPEC.md",
                "attack_plan": "docs/ATTACK_PLAN.md",
                "hardware_re": "docs/HARDWARE_RE.md",
                "motor_protocol": "docs/MOTOR_PROTOCOL.md",
                "pinout": "docs/PINOUT.md",
            },
        }
