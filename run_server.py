"""Dual-transport launcher: HTTP when a port is configured, stdio otherwise.

HTTP wins when ``--http`` is passed or ``MCP_PORT`` / ``LOONA_MCP_PORT`` is
set. Run:

    uv run python run_server.py --stdio          # Claude Desktop / local agents
    LOONA_MCP_PORT=11069 uv run python run_server.py  # HTTP backend (Tauri, webapp)
"""

from loona_mcp.server import main

if __name__ == "__main__":
    main()
