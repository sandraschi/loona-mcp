import { create } from "zustand";
import { fitsTarget, pickPreferredModel, pickTargetGpu } from "../lib/model-preference";
import { fetchDiscovery, fetchGpus, fetchModels } from "../lib/provider";
import type { GpuInfo, LlmProviderInfo } from "../utils/api";

interface LlmState {
	providers: LlmProviderInfo[];
	providerStatus: Record<string, "probing" | "detected" | "not_found">;
	gpus: GpuInfo[];
	targetGpuIndex: number;
	availableModels: string[];
	selectedProvider: string;
	selectedModel: string;
	probing: boolean;
	refresh: () => Promise<void>;
	selectProvider: (id: string) => Promise<void>;
	selectModel: (name: string) => void;
	selectGpu: (index: number) => void;
}

const LS_PROVIDER = "llm_provider";
const LS_MODEL = "llm_model";
const LS_GPU = "llm_gpu";

/**
 * Global LLM state (fleet WEBAPP_SOTA_STANDARDS §VI). Detection runs
 * server-side (GET /api/llm/discover) so the browser never probes
 * provider ports. Model default is resident-first + target-GPU-aware.
 */
export const useLlm = create<LlmState>((set, get) => ({
	providers: [],
	providerStatus: {},
	gpus: [],
	targetGpuIndex: 0,
	availableModels: [],
	selectedProvider: localStorage.getItem(LS_PROVIDER) ?? "",
	selectedModel: localStorage.getItem(LS_MODEL) ?? "",
	probing: false,

	refresh: async () => {
		set({ probing: true });
		try {
			const [discovery, gpuRes] = await Promise.all([
				fetchDiscovery(),
				fetchGpus().catch(() => ({ gpus: [] as GpuInfo[] })),
			]);
			const infos = Object.values(discovery.providers);
			const locals = infos.filter((p) => p.kind === "local");
			const status: Record<string, "probing" | "detected" | "not_found"> = {};
			for (const p of infos) {
				status[p.id] =
					p.kind === "cloud" ? (p.configured ? "detected" : "not_found") : p.detected ? "detected" : "not_found";
			}
			const gpus = gpuRes.gpus ?? [];
			const savedGpu = Number(localStorage.getItem(LS_GPU) ?? Number.NaN);
			const target = pickTargetGpu(gpus, Number.isNaN(savedGpu) ? undefined : savedGpu) ?? null;
			set({
				providers: infos,
				providerStatus: status,
				gpus,
				targetGpuIndex: target ? target.index : 0,
			});

			// Resolve provider: saved if still usable, else first detected local.
			let provider = get().selectedProvider;
			const usable = (id: string) => status[id] === "detected";
			if (!usable(provider)) {
				provider = locals.find((p) => p.detected)?.id ?? infos.find((p) => status[p.id] === "detected")?.id ?? "";
				localStorage.setItem(LS_PROVIDER, provider);
				set({ selectedProvider: provider });
			} else {
				set({ selectedProvider: provider });
			}
			if (provider) await get().selectProvider(provider);
		} catch {
			set({ providerStatus: {}, providers: [] });
		} finally {
			set({ probing: false });
		}
	},

	selectProvider: async (id: string) => {
		localStorage.setItem(LS_PROVIDER, id);
		set({ selectedProvider: id, availableModels: [], selectedModel: "" });
		if (!id) return;
		try {
			const res = await fetchModels(id);
			const target = get().gpus.find((g) => g.index === get().targetGpuIndex) ?? null;
			const fitting = res.models.filter((m) => fitsTarget(m, target));
			const loaded = (res.loaded ?? []).filter((m) => fitsTarget(m, target));
			const saved = localStorage.getItem(LS_MODEL) ?? "";
			const model =
				saved && fitting.includes(saved) ? saved : pickPreferredModel(loaded, fitting, target) || fitting[0] || "";
			localStorage.setItem(LS_MODEL, model);
			set({ availableModels: fitting, selectedModel: model });
		} catch {
			set({ availableModels: [], selectedModel: "" });
		}
	},

	selectModel: (name: string) => {
		localStorage.setItem(LS_MODEL, name);
		set({ selectedModel: name });
	},

	selectGpu: (index: number) => {
		localStorage.setItem(LS_GPU, String(index));
		set({ targetGpuIndex: index });
		// Re-resolve the model against the new target card.
		void get().selectProvider(get().selectedProvider);
	},
}));
