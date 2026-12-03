import { API_BASE, apiFetch } from "../utils/api";
import type { GpuInfo, LlmProviderInfo } from "../utils/api";

export interface ChatMessage {
	role: "user" | "assistant" | "system";
	content: string;
}

/**
 * All LLM traffic goes through the backend proxy — the browser never fetches
 * a provider directly (Tauri CORS, key safety). Timeouts: discovery is quick,
 * chat can stream for minutes.
 */
export async function fetchDiscovery(): Promise<{
	providers: Record<string, LlmProviderInfo & { loaded?: string[] }>;
}> {
	return apiFetch("/api/llm/discover", { timeoutMs: 12000 });
}

export async function fetchProviders(): Promise<{
	providers: LlmProviderInfo[];
}> {
	return apiFetch("/api/llm/providers", { timeoutMs: 12000 });
}

export async function fetchModels(provider: string): Promise<{
	provider: string;
	models: string[];
	loaded?: string[];
	source: "live" | "curated";
}> {
	return apiFetch(`/api/llm/models?provider=${encodeURIComponent(provider)}`, {
		timeoutMs: 12000,
	});
}

export async function fetchGpus(): Promise<{ gpus: GpuInfo[] }> {
	return apiFetch("/api/llm/gpus", { timeoutMs: 8000 });
}

export async function fetchOnboarding(): Promise<{
	detected_locals: string[];
	configured_clouds: string[];
	gpu: { name: string; vram_gb: number; available: boolean };
	recommended: { path: string; provider: string; model: string; message: string };
}> {
	return apiFetch("/api/llm/onboarding", { timeoutMs: 12000 });
}

export async function postChat(args: {
	provider: string;
	model: string;
	messages: ChatMessage[];
	system?: string;
}): Promise<{ success: boolean; reply: string }> {
	return apiFetch("/api/llm/chat", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(args),
		timeoutMs: 180000,
	});
}

export interface LlmKeyFlag {
	id: string;
	label: string;
	keys_configured: boolean;
}

export async function fetchKeyFlags(): Promise<{ providers: LlmKeyFlag[] }> {
	return apiFetch("/api/settings/llm");
}

export async function saveKey(provider: string, api_key: string): Promise<{ success: boolean; message: string }> {
	return apiFetch("/api/settings/llm", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ provider, api_key }),
	});
}

export async function deleteKey(provider: string): Promise<unknown> {
	return apiFetch(`/api/settings/llm/key?provider=${encodeURIComponent(provider)}`, {
		method: "DELETE",
	});
}

export { API_BASE };
