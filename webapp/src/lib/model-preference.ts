/**
 * Resident-first local LLM model selection for fleet webapps.
 *
 * Canonical source: mcp-central-docs/templates/llm-detect/model-preference.ts
 * Python twin: mcp-central-docs/templates/llm-detect/detect.py (pick_model)
 *
 * The rule: NEVER load a different model while a preferred one is resident in
 * Ollama. Loading a second big model evicts the first and forces a ~30s cold
 * reload for every client using it. So the chat/settings default must be
 * resolved resident-first:
 *
 *   1. Probe Ollama /api/ps (models loaded right now)
 *   2. Use the highest-preference model that is already loaded
 *   3. If nothing loaded, use the highest-preference INSTALLED model (/api/tags)
 *   4. Fall back to the old default only if the preference list is not installed
 *
 * Multi-GPU (dual NVIDIA, e.g. 4090 + 16 GB secondary):
 *   The primary 4090 is typically occupied by resident Muse Glimmer (~21 GB).
 *   Webapp models must land on the SECONDARY card. `pickTargetGpu` resolves
 *   that target (default = index > 0, i.e. GPU #2); `pickPreferredModel` only
 *   considers models that FIT the target card's VRAM, so a 27B model is never
 *   selected for a 16 GB secondary.
 */

export const FLEET_MODEL_PREFERENCE = [
	"qwen3.8:27b",
	"gemma4:12b",
	"qwen2.5-coder:32b-instruct-q4_K_M",
	"deepseek-r1:32b",
	"gemma4:26b",
	"qwen2.5-coder:14b",
	"llama3.1:8b",
	"qwen2.5-coder:7b",
	"mistral:7b",
	"llama3.2:3b",
] as const;

/** Approx. minimum VRAM (MB) per model tier - matches TIERS in detect.py. */
const MODEL_TIER_MIN_VRAM_MB: Record<string, number> = {
	"qwen3.8:27b": 20000,
	"gemma4:12b": 20000,
	"qwen2.5-coder:32b-instruct-q4_K_M": 32000,
	"deepseek-r1:32b": 32000,
	"gemma4:26b": 32000,
	"qwen2.5-coder:14b": 20000,
	"llama3.1:8b": 20000,
	"qwen2.5-coder:7b": 14000,
	"mistral:7b": 14000,
	"llama3.2:3b": 14000,
};

export interface GpuInfo {
	index: number;
	name: string;
	vramMb: number;
}

/**
 * Pick the GPU where local models should live.
 * Default = the SECONDARY card (index > 0), because the primary 4090 holds
 * resident Glimmer. Falls back to GPU 0 on a single-card machine.
 */
export function pickTargetGpu(gpus: GpuInfo[], preferred?: number): GpuInfo | null {
	if (gpus.length === 0) return null;
	if (preferred !== undefined) {
		const hit = gpus.find((g) => g.index === preferred);
		if (hit) return hit;
	}
	return gpus.find((g) => g.index > 0) ?? gpus[0];
}

/** True when a model's tier fits the target GPU's VRAM. */
export function fitsTarget(model: string, target: GpuInfo | null): boolean {
	if (!target || !target.vramMb) return true;
	const minVram = MODEL_TIER_MIN_VRAM_MB[model];
	if (minVram === undefined) return true;
	return target.vramMb >= minVram;
}

/**
 * Pick the default model, resident-first AND target-GPU-aware.
 * Returns "" if none available. Models that do not fit the target card
 * (e.g. a 27B on a 16 GB secondary) are skipped entirely.
 */
export function pickPreferredModel(psModels: string[], tagsModels: string[], targetGpu?: GpuInfo | null): string {
	const installedOrder = FLEET_MODEL_PREFERENCE.filter(
		(m) => tagsModels.includes(m) && fitsTarget(m, targetGpu ?? null),
	);
	const loaded = new Set(psModels);
	for (const m of installedOrder) {
		if (loaded.has(m)) return m; // resident wins - never evict it
	}
	return installedOrder[0] ?? ""; // fallback: highest-preference installed that fits
}
