"""Local + cloud LLM provider registry, discovery, and chat proxy for loona-mcp.

The webapp Chat page talks ONLY to these helpers through the REST surface in
:mod:`loona_mcp.web`. The browser never fetches a provider directly (that
breaks Tauri, leaks keys, and bypasses CORS handling).

Local engines are probed server-side with short timeouts. Cloud providers use
keys from ``data/llm_keys.json`` (0600, gitignored) or the environment
(environment wins). Keys are never returned by any function in this module.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import stat
import subprocess
from pathlib import Path
from typing import Any

import httpx

from loona_mcp import llm_detect
from loona_mcp.config import config

logger = logging.getLogger(__name__)

_PROBE_TIMEOUT_S = 3.0
_CHAT_TIMEOUT_S = 120.0

LOCAL_PROVIDERS: list[dict[str, Any]] = [
    {
        "id": "ollama",
        "label": "Ollama",
        "kind": "local",
        "base_url": "http://127.0.0.1:11434",
        "models_path": "/api/tags",
        "models_key": ("models", "name"),
        "ps_path": "/api/ps",
        "paid": False,
    },
    {
        "id": "lmstudio",
        "label": "LM Studio",
        "kind": "local",
        "base_url": "http://127.0.0.1:1234",
        "models_path": "/v1/models",
        "models_key": ("data", "id"),
        "ps_path": None,
        "paid": False,
    },
    {
        "id": "vllm",
        "label": "vLLM",
        "kind": "local",
        "base_url": "http://127.0.0.1:8000",
        "models_path": "/v1/models",
        "models_key": ("data", "id"),
        "ps_path": None,
        "paid": False,
    },
]

CLOUD_PROVIDERS: list[dict[str, Any]] = [
    {
        "id": "openai",
        "label": "OpenAI",
        "kind": "cloud",
        "base_url": "https://api.openai.com/v1",
        "key_env": "OPENAI_API_KEY",
        "models": ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
        "paid": True,
    },
    {
        "id": "anthropic",
        "label": "Anthropic",
        "kind": "cloud",
        "base_url": "https://api.anthropic.com",
        "key_env": "ANTHROPIC_API_KEY",
        "models": ["claude-haiku-4-5", "claude-sonnet-4-5", "claude-opus-4-1"],
        "paid": True,
    },
    {
        "id": "deepseek",
        "label": "DeepSeek",
        "kind": "cloud",
        "base_url": "https://api.deepseek.com/v1",
        "key_env": "DEEPSEEK_API_KEY",
        "models": ["deepseek-chat", "deepseek-reasoner"],
        "paid": True,
    },
    {
        "id": "gemini",
        "label": "Google Gemini (OpenAI compat)",
        "kind": "cloud",
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "key_env": "GEMINI_API_KEY",
        "models": ["gemini-2.5-flash", "gemini-2.5-pro"],
        "paid": True,
    },
]


class LlmError(RuntimeError):
    """User-facing LLM failure (bad provider, missing key, engine down)."""


def _keys_path() -> Path:
    data_dir = config.data_dir
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir / "llm_keys.json"


def load_keys() -> dict[str, str]:
    try:
        raw = _keys_path().read_text(encoding="utf-8")
        data = json.loads(raw)
        return {k: v for k, v in data.items() if isinstance(v, str) and v}
    except (OSError, ValueError):
        return {}


def get_key(provider_id: str) -> str | None:
    for provider in CLOUD_PROVIDERS:
        if provider["id"] == provider_id and provider.get("key_env"):
            env_value = os.environ.get(provider["key_env"], "").strip()
            if env_value:
                return env_value
    return load_keys().get(provider_id)


def save_key(provider_id: str, api_key: str) -> None:
    if provider_id not in {p["id"] for p in CLOUD_PROVIDERS}:
        raise LlmError(f"Unknown cloud provider: {provider_id!r}.")
    if not api_key or not api_key.strip():
        raise LlmError("API key must not be empty.")
    path = _keys_path()
    keys = load_keys()
    keys[provider_id] = api_key.strip()
    path.write_text(json.dumps(keys), encoding="utf-8")
    try:
        os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        logger.debug("Could not chmod keystore", exc_info=True)


def delete_key(provider_id: str) -> bool:
    keys = load_keys()
    if provider_id not in keys:
        return False
    del keys[provider_id]
    _keys_path().write_text(json.dumps(keys), encoding="utf-8")
    return True


async def _get_json(url: str, timeout: float = _PROBE_TIMEOUT_S) -> dict[str, Any] | None:
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.get(url)
            if response.status_code != 200:
                return None
            data = response.json()
            return data if isinstance(data, dict) else None
    except (httpx.HTTPError, ValueError):
        return None


async def _post_json(
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str] | None = None,
    timeout: float = _CHAT_TIMEOUT_S,
) -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(url, json=payload, headers=headers or {})
            if response.status_code >= 400:
                raise LlmError(f"Provider returned HTTP {response.status_code}.")
            data = response.json()
            if not isinstance(data, dict):
                raise LlmError("Provider returned an unexpected response shape.")
            return data
    except httpx.HTTPError as exc:
        raise LlmError(f"Provider request failed: {exc}.") from exc


def _local_by_id(provider_id: str) -> dict[str, Any] | None:
    return next((p for p in LOCAL_PROVIDERS if p["id"] == provider_id), None)


def _cloud_by_id(provider_id: str) -> dict[str, Any] | None:
    return next((p for p in CLOUD_PROVIDERS if p["id"] == provider_id), None)


def _extract_models(payload: dict[str, Any], spec: dict[str, Any]) -> list[str]:
    list_key, item_key = spec["models_key"]
    items = payload.get(list_key) or []
    names = [item.get(item_key) for item in items if isinstance(item, dict)]
    seen: list[str] = []
    for name in names:
        if name and name not in seen:
            seen.append(name)
    return seen


async def discover_providers() -> dict[str, Any]:
    """Probe local engines; report local + cloud availability (never keys)."""
    results: dict[str, Any] = {}
    for spec in LOCAL_PROVIDERS:
        data = await _get_json(spec["base_url"] + spec["models_path"])
        models = _extract_models(data, spec) if data else []
        loaded: list[str] = []
        if data and spec.get("ps_path"):
            ps = await _get_json(spec["base_url"] + spec["ps_path"])
            if ps:
                loaded = _extract_models(ps, spec)
        results[spec["id"]] = {
            "id": spec["id"],
            "label": spec["label"],
            "kind": "local",
            "base_url": spec["base_url"],
            "detected": data is not None,
            "models": models,
            "loaded": loaded,
        }
    for spec in CLOUD_PROVIDERS:
        results[spec["id"]] = {
            "id": spec["id"],
            "label": spec["label"],
            "kind": "cloud",
            "base_url": spec["base_url"],
            "detected": False,
            "configured": bool(get_key(spec["id"])),
            "models": list(spec["models"]),
        }
    return {"providers": results}


async def list_providers() -> list[dict[str, Any]]:
    discovered = await discover_providers()
    providers = list(discovered["providers"].values())
    for entry in providers:
        if entry["kind"] == "cloud":
            entry.pop("models", None)
    return providers


async def list_models(provider_id: str) -> dict[str, Any]:
    spec = _local_by_id(provider_id)
    if spec is not None:
        data = await _get_json(spec["base_url"] + spec["models_path"])
        if data is None:
            return {"models": [], "loaded": [], "source": "live"}
        models = _extract_models(data, spec)
        loaded: list[str] = []
        if spec.get("ps_path"):
            ps = await _get_json(spec["base_url"] + spec["ps_path"])
            if ps:
                loaded = _extract_models(ps, spec)
        return {"models": models, "loaded": loaded, "source": "live"}
    cloud = _cloud_by_id(provider_id)
    if cloud is not None:
        return {"models": list(cloud["models"]), "source": "curated"}
    raise LlmError(f"Unknown provider: {provider_id!r}.")


def _openai_messages(messages: list[dict[str, str]], system: str | None) -> list[dict[str, str]]:
    cleaned: list[dict[str, str]] = []
    if system:
        cleaned.append({"role": "system", "content": system})
    for message in messages:
        role = message.get("role", "user")
        if role not in ("user", "assistant", "system"):
            role = "user"
        content = str(message.get("content", ""))
        cleaned.append({"role": role, "content": content})
    if not cleaned:
        raise LlmError("Chat needs at least one message.")
    return cleaned


async def chat(
    provider_id: str,
    model: str,
    messages: list[dict[str, str]],
    system: str | None = None,
) -> str:
    """Non-streaming completion through any configured provider."""
    if not model:
        raise LlmError("Chat needs a model.")
    if provider_id == "anthropic":
        key = get_key("anthropic")
        if not key:
            raise LlmError("Anthropic is not configured: add an API key in Settings.")
        payload: dict[str, Any] = {
            "model": model,
            "max_tokens": 1024,
            "messages": [
                {"role": m.get("role", "user"), "content": str(m.get("content", ""))}
                for m in messages
                if m.get("role", "user") in ("user", "assistant")
            ],
        }
        if system:
            payload["system"] = system
        data = await _post_json(
            "https://api.anthropic.com/v1/messages",
            payload,
            headers={
                "x-api-key": key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
        )
        blocks = data.get("content") or []
        texts = [b.get("text", "") for b in blocks if isinstance(b, dict)]
        return "\n".join(t for t in texts if t).strip() or "(empty reply)"
    spec = _local_by_id(provider_id)
    base_url = spec["base_url"] if spec else None
    headers: dict[str, str] = {}
    if base_url is None:
        cloud = _cloud_by_id(provider_id)
        if cloud is None:
            raise LlmError(f"Unknown provider: {provider_id!r}.")
        key = get_key(provider_id)
        if not key:
            raise LlmError(f"{cloud['label']} is not configured: add an API key in Settings.")
        base_url = cloud["base_url"]
        headers = {"authorization": f"Bearer {key}"}
    data = await _post_json(
        base_url + "/v1/chat/completions",
        {"model": model, "messages": _openai_messages(messages, system)},
        headers=headers,
    )
    choices = data.get("choices") or []
    if choices and isinstance(choices[0], dict):
        content = ((choices[0].get("message") or {}).get("content")) or ""
        return str(content).strip() or "(empty reply)"
    raise LlmError("Provider returned an unexpected response shape.")


async def chat_stream(
    provider_id: str,
    model: str,
    messages: list[dict[str, str]],
    system: str | None = None,
):
    """Yield OpenAI-style chunk dicts (works for every provider)."""
    if provider_id == "anthropic":
        text = await chat(provider_id, model, messages, system)
        yield {"choices": [{"delta": {"content": text}, "finish_reason": "stop"}]}
        return
    spec = _local_by_id(provider_id)
    base_url = spec["base_url"] if spec else None
    headers: dict[str, str] = {}
    if base_url is None:
        cloud = _cloud_by_id(provider_id)
        if cloud is None:
            raise LlmError(f"Unknown provider: {provider_id!r}.")
        key = get_key(provider_id)
        if not key:
            raise LlmError(f"{cloud['label']} is not configured: add an API key in Settings.")
        base_url = cloud["base_url"]
        headers = {"authorization": f"Bearer {key}"}
    payload = {
        "model": model,
        "messages": _openai_messages(messages, system),
        "stream": True,
    }
    try:
        async with httpx.AsyncClient(timeout=_CHAT_TIMEOUT_S) as client:
            async with client.stream(
                "POST", base_url + "/v1/chat/completions", json=payload, headers=headers
            ) as response:
                if response.status_code >= 400:
                    raise LlmError(f"Provider returned HTTP {response.status_code}.")
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    text = line[5:].strip()
                    if text == "[DONE]":
                        return
                    try:
                        chunk = json.loads(text)
                    except ValueError:
                        continue
                    if isinstance(chunk, dict):
                        yield chunk
    except httpx.HTTPError as exc:
        raise LlmError(f"Provider request failed: {exc}.") from exc


def list_gpus() -> list[dict[str, Any]]:
    """Enumerate NVIDIA GPUs via nvidia-smi (empty list when unavailable)."""
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=index,name,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return []
    if out.returncode != 0:
        return []
    gpus: list[dict[str, Any]] = []
    for line in out.stdout.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 3:
            continue
        try:
            gpus.append({"index": int(parts[0]), "name": parts[1], "vramMb": int(parts[2])})
        except ValueError:
            continue
    return gpus


async def get_onboarding() -> dict[str, Any]:
    """Fresh-install starter facts + recommended path for the under-hero cue."""
    discovered = await discover_providers()
    providers = discovered["providers"]
    detected_locals = [p for p in providers.values() if p["kind"] == "local" and p["detected"]]
    configured_clouds = [p for p in providers.values() if p["kind"] == "cloud" and p["configured"]]
    gpu = await asyncio.to_thread(llm_detect.detect_gpu)
    if detected_locals:
        first = detected_locals[0]
        recommended = {
            "path": "local",
            "provider": first["id"],
            "model": (first.get("models") or [""])[0],
            "message": f"{first['label']} is running. Pick a model to enable chat.",
        }
    elif configured_clouds:
        first = configured_clouds[0]
        recommended = {
            "path": "cloud",
            "provider": first["id"],
            "model": (first.get("models") or [""])[0],
            "message": f"{first['label']} key configured. Chat is ready.",
        }
    else:
        recommended = {
            "path": "install",
            "provider": "ollama",
            "model": "",
            "message": "No local engine or cloud key. Install Ollama for free local chat.",
        }
    return {
        "detected_locals": [p["id"] for p in detected_locals],
        "configured_clouds": [p["id"] for p in configured_clouds],
        "gpu": {"name": gpu.name, "vram_gb": gpu.vram_gb, "available": gpu.available},
        "recommended": recommended,
    }
