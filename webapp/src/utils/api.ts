/** True inside the Tauri webview (backend is a sidecar on 127.0.0.1:11009). */
function isTauri(): boolean {
	return typeof window !== "undefined" && ("__TAURI__" in window || "__TAURI_INTERNALS__" in window);
}

/**
 * Same-origin (vite proxy) everywhere EXCEPT inside Tauri, where the webview
 * origin cannot use the dev proxy and must call the sidecar absolutely.
 * Hardcoded absolute backend URLs outside a Tauri gate die on CORS from any
 * non-localhost tab (LAN name, Tailscale MagicDNS).
 */
export const API_BASE = isTauri() ? "http://127.0.0.1:11069" : "";
const DEFAULT_TIMEOUT = 8000;

export class ApiError extends Error {
	constructor(
		message: string,
		public status?: number,
		public data?: unknown,
	) {
		super(message);
		this.name = "ApiError";
	}
}

export async function apiFetch<T>(path: string, options?: RequestInit & { timeoutMs?: number }): Promise<T> {
	const { timeoutMs = DEFAULT_TIMEOUT, ...fetchOptions } = options ?? {};
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(`${API_BASE}${path}`, {
			...fetchOptions,
			signal: controller.signal,
		});
		if (!res.ok) throw new ApiError(`HTTP ${res.status}`, res.status);
		return (await res.json()) as T;
	} finally {
		clearTimeout(timeout);
	}
}

export interface BackendHealth {
	status: string;
	server: string;
	version: string;
}

export interface DashboardKpis {
	target: string;
	adb_ready: boolean;
	tools: number;
	uptime_s: number;
	partner: string;
}

export interface ActivityEvent {
	ts: string;
	kind: string;
	summary: string;
	detail: string | null;
}

export interface LogEntry {
	ts: string;
	level: string;
	logger: string;
	message: string;
}

export interface SkillEntry {
	name: string;
	channel: string;
	description: string;
}

export interface LlmProviderInfo {
	id: string;
	label: string;
	kind: "local" | "cloud";
	base_url: string;
	detected?: boolean;
	configured?: boolean;
	models?: string[];
}

export interface GpuInfo {
	index: number;
	name: string;
	vramMb: number;
}

export async function fetchHealth(): Promise<BackendHealth> {
	return apiFetch<BackendHealth>("/api/health");
}
