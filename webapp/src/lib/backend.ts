import { useEffect, useState } from "react";
import { API_BASE, apiFetch } from "../utils/api";
import type { BackendHealth } from "../utils/api";

export type BackendState = "probing" | "ready" | "down";

/**
 * Backend health with exponential backoff (1s, 2s, 4s, 8s, 16s) plus the
 * Tauri `backend-status` event when running inside the desktop shell.
 * Consumers read `state` for the topbar dot and `health` for version text.
 */
export function useBackendStatus(pollMs = 15000) {
	const [state, setState] = useState<BackendState>("probing");
	const [health, setHealth] = useState<BackendHealth | null>(null);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout>;

		async function probe() {
			try {
				const h = await apiFetch<BackendHealth>("/api/health", {
					timeoutMs: 4000,
				});
				if (cancelled) return;
				setHealth(h);
				setState("ready");
				setAttempt(0);
				timer = setTimeout(probe, pollMs);
			} catch {
				if (cancelled) return;
				setState("down");
				const backoff = Math.min(1000 * 2 ** attempt, 16000);
				setAttempt((a) => a + 1);
				timer = setTimeout(probe, backoff);
			}
		}

		let detach = () => {};
		(async () => {
			try {
				const tauriEvent = await import("@tauri-apps/api/event");
				const unlisten = await tauriEvent.listen("backend-status", () => {
					if (!cancelled) void probe();
				});
				detach = () => {
					unlisten();
				};
			} catch {
				// Not in Tauri (dev browser) — HTTP polling covers it.
			}
		})();
		void probe();

		return () => {
			cancelled = true;
			clearTimeout(timer);
			detach();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [pollMs]);

	return { state, health, apiBase: API_BASE };
}
