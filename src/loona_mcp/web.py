"""REST surface for loona-mcp (health, status, capabilities, diagnostics, tools, skills, LLM proxy, dance choreography)."""

from __future__ import annotations

import json
import os
import platform
import sys
import threading
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Query
from fastapi.responses import JSONResponse, StreamingResponse

from loona_mcp import __version__, observability
from loona_mcp.config import config

_SKILL_ROOTS = ("skills", ".opencode/skills", ".agents/skills")


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _skill_entries() -> list[dict[str, str]]:
    """Scan the IDE skill channels for SKILL.md files (same source as MCP)."""
    root = _repo_root()
    entries: list[dict[str, str]] = []
    for channel in _SKILL_ROOTS:
        channel_dir = root / channel
        if not channel_dir.is_dir():
            continue
        for skill_file in sorted(channel_dir.glob("*/SKILL.md")):
            try:
                text = skill_file.read_text(encoding="utf-8")
            except OSError:
                continue
            description = ""
            if text.startswith("---"):
                end = text.find("---", 3)
                if end != -1:
                    for line in text[3:end].splitlines():
                        if line.lower().startswith("description:"):
                            description = line.split(":", 1)[1].strip()
                            break
            if not description:
                for line in text.splitlines():
                    stripped = line.strip("# ").strip()
                    if stripped:
                        description = stripped[:160]
                        break
            entries.append(
                {
                    "name": skill_file.parent.name,
                    "channel": channel,
                    "description": description,
                }
            )
    return entries


def _skill_content(name: str) -> str | None:
    root = _repo_root()
    for channel in _SKILL_ROOTS:
        candidate = root / channel / name / "SKILL.md"
        if candidate.is_file():
            try:
                return candidate.read_text(encoding="utf-8")
            except OSError:
                return None
    return None


def setup_webapp(app: FastAPI, mcp: Any) -> None:
    @app.get("/health")
    @app.get("/api/health")
    async def health():
        return {"status": "ok", "server": "loona-mcp", "version": __version__}

    @app.get("/api/status")
    @app.get("/api/v1/status")
    async def status():
        tools = await mcp.list_tools()
        adb_exe = config.resolved_adb
        return {
            "status": "ok",
            "server": "loona-mcp",
            "version": __version__,
            "phase": "phase-1-adb-and-wifi-probe",
            "tools": [t.name for t in tools],
            "hardware_status": {
                "loona_connected": bool(config.loona_ip),
                "loona_ip": config.loona_ip or "auto-discover",
                "adb_available": os.path.isfile(adb_exe),
                "adb_path": adb_exe,
                "known_wifi_ports": [5555, 9676, 13579, 24680, 49152],
            },
        }

    @app.get("/api/capabilities")
    async def capabilities():
        tools = await mcp.list_tools()
        return {
            "status": "ok",
            "server": {"name": "loona-mcp", "version": __version__},
            "tool_surface": {"total": len(tools), "tools": [t.name for t in tools]},
            "runtime": {"backend_port": config.port, "frontend_port": config.webapp_port},
        }

    @app.get("/api/v1/diagnostics")
    async def diagnostics():
        tools = await mcp.list_tools()
        return {
            "status": "ok",
            "server": "loona-mcp",
            "version": __version__,
            "tools": [{"name": t.name, "description": t.description} for t in tools],
            "system": {
                "python": sys.version.split()[0],
                "platform": platform.platform(),
                "adb_path": config.resolved_adb,
            },
            "config": {
                "port": config.port,
                "webapp_port": config.webapp_port,
                "loona_ip": config.loona_ip,
            },
            "errors": [],
        }

    @app.post("/api/shutdown")
    async def shutdown():
        def _exit_later() -> None:
            time.sleep(0.5)
            os._exit(0)

        threading.Thread(target=_exit_later, daemon=True).start()
        return {"status": "ok", "message": "shutting down"}

    @app.get("/api/tools")
    async def api_tools():
        tools = await mcp.list_tools()
        return {
            "tools": [
                {
                    "name": t.name,
                    "description": t.description or "",
                    "inputSchema": t.parameters,
                }
                for t in tools
            ]
        }

    @app.get("/api/dashboard")
    async def dashboard():
        tools = await mcp.list_tools()
        adb_ready = os.path.isfile(config.resolved_adb)
        return {
            "status": "ok",
            "server": "loona-mcp",
            "version": __version__,
            "kpis": {
                "target": "KY004 (Loona)",
                "adb_ready": adb_ready,
                "tools": len(tools),
                "uptime_s": round(observability.uptime_seconds(), 1),
                "partner": "Boomy (:10892)",
            },
        }

    @app.get("/api/activity")
    async def activity(limit: int = Query(default=100, ge=1, le=200)):
        return {"events": observability.get_activity(limit)}

    @app.get("/api/logs")
    async def logs(limit: int = Query(default=200, ge=1, le=500)):
        return {"entries": observability.get_logs(limit)}

    @app.get("/api/skills")
    async def skills():
        return {"skills": _skill_entries()}

    @app.get("/api/skills/{name}")
    async def skill_content(name: str):
        content = _skill_content(name)
        if content is None:
            return JSONResponse(
                {"success": False, "message": f"Unknown skill: {name!r}."},
                status_code=404,
            )
        return {"name": name, "content": content}

    @app.post("/api/tools/{name}/call", response_model=None)
    async def api_tool_call(name: str, body: dict[str, Any]):
        args = body.get("arguments", {})
        observability.record_activity("tool_call", f"{name}({json.dumps(args)[:120]})", None)
        try:
            result = await mcp.call_tool(name, args)
            content = result.content if hasattr(result, "content") else result
            if isinstance(content, list) and content:
                item = content[0]
                text = item.text if hasattr(item, "text") else str(item)
                try:
                    parsed = json.loads(text)
                    return {"success": True, "data": parsed}
                except (json.JSONDecodeError, TypeError):
                    return {"success": True, "data": text}
            return {"success": True, "data": content}
        except Exception as exc:
            return JSONResponse({"success": False, "message": str(exc)}, status_code=500)

    @app.get("/api/llm/discover")
    async def llm_discover():
        from loona_mcp import llm

        return await llm.discover_providers()

    @app.get("/api/llm/providers")
    async def llm_providers():
        from loona_mcp import llm

        return {"providers": await llm.list_providers()}

    @app.get("/api/llm/models")
    async def llm_models(provider: str = Query(default="ollama")):
        from loona_mcp import llm

        try:
            result = await llm.list_models(provider)
            return {"provider": provider, **result}
        except llm.LlmError as exc:
            return JSONResponse({"success": False, "message": str(exc)}, status_code=400)

    @app.get("/api/llm/gpus")
    async def llm_gpus():
        from loona_mcp import llm

        return {"gpus": llm.list_gpus()}

    @app.get("/api/llm/onboarding")
    async def llm_onboarding():
        from loona_mcp import llm

        return await llm.get_onboarding()

    @app.get("/api/settings/llm")
    async def llm_settings():
        from loona_mcp import llm

        return {
            "providers": [
                {"id": p["id"], "label": p["label"], "keys_configured": bool(llm.get_key(p["id"]))}
                for p in llm.CLOUD_PROVIDERS
            ]
        }

    @app.post("/api/settings/llm")
    async def llm_settings_save(body: dict[str, Any]):
        from loona_mcp import llm

        try:
            llm.save_key(str(body.get("provider", "")), str(body.get("api_key", "")))
            observability.record_activity("settings", "LLM key saved", None)
            return {"success": True, "message": "Key saved."}
        except llm.LlmError as exc:
            return JSONResponse({"success": False, "message": str(exc)}, status_code=400)

    @app.delete("/api/settings/llm/key")
    async def llm_settings_delete(provider: str = Query(default="")):
        from loona_mcp import llm

        if llm.delete_key(provider):
            return {"success": True, "message": "Key removed."}
        return JSONResponse(
            {"success": False, "message": f"No stored key for {provider!r}."},
            status_code=404,
        )

    @app.post("/api/llm/chat")
    async def llm_chat(body: dict[str, Any]):
        from loona_mcp import llm

        try:
            reply = await llm.chat(
                str(body.get("provider", "ollama")),
                str(body.get("model", "")),
                body.get("messages") or [],
                body.get("system"),
            )
            observability.record_activity("chat", f"Chat completion via {body.get('provider')}:{body.get('model')}")
            return {"success": True, "reply": reply}
        except llm.LlmError as exc:
            return JSONResponse({"success": False, "message": str(exc)}, status_code=502)

    @app.post("/api/llm/chat/stream")
    async def llm_chat_stream(body: dict[str, Any]):
        from loona_mcp import llm

        async def _events():
            try:
                async for chunk in llm.chat_stream(
                    str(body.get("provider", "ollama")),
                    str(body.get("model", "")),
                    body.get("messages") or [],
                    body.get("system"),
                ):
                    yield f"data: {json.dumps(chunk)}\n\n"
            except llm.LlmError as exc:
                yield f"data: {json.dumps({'error': str(exc)})}\n\n"
            yield "data: [DONE]\n\n"

        return StreamingResponse(_events(), media_type="text/event-stream")
