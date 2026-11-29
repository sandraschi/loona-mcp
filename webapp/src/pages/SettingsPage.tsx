import { useEffect, useState } from "react";
import { deleteKey, fetchKeyFlags, fetchModels, saveKey } from "../lib/provider";
import { useLlm } from "../store/llm";
import { apiFetch } from "../utils/api";
import type { GpuInfo, LlmProviderInfo } from "../utils/api";

const LOCAL_INFO: Record<string, { endpoint: string; price: string }> = {
	ollama: { endpoint: "http://127.0.0.1:11434", price: "Local · free" },
	lmstudio: { endpoint: "http://127.0.0.1:1234", price: "Local · free" },
	vllm: { endpoint: "http://127.0.0.1:8000", price: "Local · free" },
};

/** Backend health + LLM provider/model/GPU probe UI. */
export default function SettingsPage() {
	const {
		providers,
		providerStatus,
		gpus,
		targetGpuIndex,
		availableModels,
		selectedProvider,
		selectedModel,
		probing,
		refresh,
		selectProvider,
		selectModel,
		selectGpu,
	} = useLlm();
	const [status, setStatus] = useState<Record<string, unknown> | null>(null);
	const [keys, setKeys] = useState<Record<string, boolean>>({});
	const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
	const [testResult, setTestResult] = useState<Record<string, string>>({});
	const [testing, setTesting] = useState("");

	useEffect(() => {
		void refresh();
		apiFetch<Record<string, unknown>>("/api/status")
			.then(setStatus)
			.catch(() => {});
		fetchKeyFlags()
			.then((r) => {
				const flags: Record<string, boolean> = {};
				for (const p of r.providers) flags[p.id] = p.keys_configured;
				setKeys(flags);
			})
			.catch(() => {});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	async function testProvider(p: LlmProviderInfo) {
		setTesting(p.id);
		setTestResult((m) => ({ ...m, [p.id]: "…" }));
		try {
			const res = await fetchModels(p.id);
			setTestResult((m) => ({
				...m,
				[p.id]: `OK — ${(res.models ?? []).length} models (${res.source})`,
			}));
		} catch (e) {
			setTestResult((m) => ({
				...m,
				[p.id]: e instanceof Error ? e.message : "Test failed",
			}));
		} finally {
			setTesting("");
		}
	}

	async function save(id: string) {
		const value = (keyInputs[id] ?? "").trim();
		if (!value) return;
		await saveKey(id, value);
		setKeyInputs((m) => ({ ...m, [id]: "" }));
		const flags = await fetchKeyFlags();
		const next: Record<string, boolean> = {};
		for (const p of flags.providers) next[p.id] = p.keys_configured;
		setKeys(next);
		void refresh();
	}

	async function clear(id: string) {
		await deleteKey(id);
		const flags = await fetchKeyFlags();
		const next: Record<string, boolean> = {};
		for (const p of flags.providers) next[p.id] = p.keys_configured;
		setKeys(next);
		void refresh();
	}

	const locals = providers.filter((p) => p.kind === "local");
	const clouds = providers.filter((p) => p.kind === "cloud");

	return (
		<div className="max-w-3xl space-y-6" data-testid="settings-page">
			<section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4" data-testid="backend-health">
				<h2 className="text-sm font-semibold text-zinc-100">Backend health</h2>
				<pre className="mt-2 overflow-auto font-mono text-xs text-zinc-400">
					{status ? JSON.stringify(status, null, 2) : "Loading…"}
				</pre>
			</section>

			<section data-testid="llm-onboarding">
				<h2 className="mb-2 text-sm font-semibold text-zinc-100">Active pair</h2>
				<div className="flex flex-wrap gap-2">
					<label className="text-xs text-zinc-400">
						Provider
						<select
							data-testid="llm-provider-select"
							value={selectedProvider}
							onChange={(e) => void selectProvider(e.target.value)}
							className="ml-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
						>
							<option value="" disabled>
								{probing ? "Probing…" : "No local LLM detected"}
							</option>
							{providers.map((p) => (
								<option key={p.id} value={p.id}>
									{p.label} ({providerStatus[p.id]})
								</option>
							))}
						</select>
					</label>
					<label className="text-xs text-zinc-400">
						Model
						<select
							data-testid="llm-model-select"
							value={selectedModel}
							onChange={(e) => selectModel(e.target.value)}
							className="ml-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
						>
							<option value="" disabled>
								{availableModels.length === 0 ? "No models" : "Pick a model"}
							</option>
							{availableModels.map((m) => (
								<option key={m} value={m}>
									{m}
								</option>
							))}
						</select>
					</label>
					{gpus.length > 1 && (
						<label className="text-xs text-zinc-400">
							GPU
							<select
								data-testid="llm-gpu-select"
								value={targetGpuIndex}
								onChange={(e) => selectGpu(Number(e.target.value))}
								className="ml-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
							>
								{gpus.map((g: GpuInfo) => (
									<option key={g.index} value={g.index}>
										GPU {g.index} - {g.name} ({Math.round(g.vramMb / 1024)} GB)
									</option>
								))}
							</select>
						</label>
					)}
				</div>
				{gpus.length === 0 && (
					<p className="mt-2 text-xs text-zinc-500">
						No NVIDIA GPU reported — model placement filter is off, and the GPU opportunity prompt stays hidden until
						one appears.
					</p>
				)}
			</section>

			<section>
				<h2 className="mb-2 text-sm font-semibold text-zinc-100">Local engines</h2>
				<div className="grid gap-3 md:grid-cols-3">
					{locals.map((p) => (
						<div
							key={p.id}
							data-testid={`llm-provider-card-${p.id}`}
							className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
						>
							<div className="flex items-center gap-2">
								<span
									className={`inline-block h-2 w-2 rounded-full ${providerStatus[p.id] === "detected" ? "bg-emerald-400" : providerStatus[p.id] === "probing" ? "animate-pulse bg-amber-400" : "bg-zinc-600"}`}
								/>
								<span className="text-sm font-semibold text-zinc-100">{p.label}</span>
								<span className="ml-auto rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-300">
									{LOCAL_INFO[p.id]?.price ?? "Local"}
								</span>
							</div>
							<div className="mt-1 font-mono text-xs text-zinc-500">{LOCAL_INFO[p.id]?.endpoint}</div>
							<button
								type="button"
								data-testid={`llm-test-${p.id}`}
								onClick={() => void testProvider(p)}
								disabled={testing === p.id}
								className="mt-2 rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
							>
								{testing === p.id ? "Testing…" : "Test"}
							</button>
							{testResult[p.id] && <div className="mt-1 text-xs text-zinc-400">{testResult[p.id]}</div>}
						</div>
					))}
					{locals.length === 0 && <p className="text-sm text-zinc-500">Probing local engines…</p>}
				</div>
			</section>

			<section>
				<h2 className="mb-2 text-sm font-semibold text-zinc-100">Cloud providers</h2>
				<div className="grid gap-3 md:grid-cols-2">
					{clouds.map((p) => (
						<div
							key={p.id}
							data-testid={`llm-provider-card-${p.id}`}
							className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
						>
							<div className="flex items-center gap-2">
								<span
									className={`inline-block h-2 w-2 rounded-full ${keys[p.id] ? "bg-emerald-400" : "bg-zinc-600"}`}
								/>
								<span className="text-sm font-semibold text-zinc-100">{p.label}</span>
								<span className="ml-auto rounded bg-sky-500/15 px-1.5 py-0.5 text-xs text-sky-300">Cloud · paid</span>
							</div>
							{keys[p.id] ? (
								<div className="mt-2 flex gap-2">
									<span className="text-xs text-emerald-300">Key configured (server-side only).</span>
									<button
										type="button"
										onClick={() => void clear(p.id)}
										className="rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
									>
										Clear
									</button>
								</div>
							) : (
								<div className="mt-2 flex gap-2">
									<input
										type="password"
										data-testid={`llm-key-${p.id}`}
										value={keyInputs[p.id] ?? ""}
										onChange={(e) => setKeyInputs((m) => ({ ...m, [p.id]: e.target.value }))}
										placeholder="Paste API key…"
										className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
									/>
									<button
										type="button"
										data-testid={`llm-test-${p.id}`}
										onClick={() => void save(p.id)}
										className="rounded bg-amber-500 px-2 py-1 text-xs font-semibold text-black hover:bg-amber-400"
									>
										Save
									</button>
								</div>
							)}
							{testResult[p.id] && <div className="mt-1 text-xs text-zinc-400">{testResult[p.id]}</div>}
						</div>
					))}
				</div>
				<p className="mt-2 text-xs text-zinc-600">
					Keys are stored in <span className="font-mono">data/llm_keys.json</span> (0600, gitignored) or read from the
					environment (env wins). Never in localStorage.
				</p>
			</section>
		</div>
	);
}
