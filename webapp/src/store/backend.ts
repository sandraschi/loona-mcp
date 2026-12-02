import { create } from "zustand";
import { apiFetch } from "../utils/api";
import type { ActivityEvent, DashboardKpis, LogEntry } from "../utils/api";

interface BackendState {
	kpis: DashboardKpis | null;
	version: string;
	tools: string[];
	activity: ActivityEvent[];
	logs: LogEntry[];
	refreshCore: () => Promise<void>;
	refreshActivity: () => Promise<void>;
	refreshLogs: () => Promise<void>;
}

/** Shared backend snapshot: KPIs, tools, activity ring, log ring. */
export const useBackend = create<BackendState>((set) => ({
	kpis: null,
	version: "",
	tools: [],
	activity: [],
	logs: [],

	refreshCore: async () => {
		try {
			const [dashboard, status] = await Promise.all([
				apiFetch<{ kpis: DashboardKpis; version: string }>("/api/dashboard"),
				apiFetch<{ tools: string[] }>("/api/status"),
			]);
			set({
				kpis: dashboard.kpis,
				version: dashboard.version,
				tools: status.tools ?? [],
			});
		} catch {
			set({ kpis: null });
		}
	},

	refreshActivity: async () => {
		try {
			const res = await apiFetch<{ events: ActivityEvent[] }>("/api/activity?limit=100");
			set({ activity: res.events ?? [] });
		} catch {
			set({ activity: [] });
		}
	},

	refreshLogs: async () => {
		try {
			const res = await apiFetch<{ entries: LogEntry[] }>("/api/logs?limit=200");
			set({ logs: res.entries ?? [] });
		} catch {
			set({ logs: [] });
		}
	},
}));
