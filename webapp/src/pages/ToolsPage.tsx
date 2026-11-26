import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../utils/api";

interface ToolEntry {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
}

function enumOperations(schema: Record<string, unknown>): string[] {
	const props = (schema?.properties ?? {}) as Record<string, { enum?: string[] }>;
	return props.operation?.enum ?? [];
}

function isPortmanteau(schema: Record<string, unknown>): boolean {
	return enumOperations(schema).length > 1;
}

/** Dynamic tool catalogue with portmanteau drill-down + try-it runner. */
export default function ToolsPage() {
	const [params, setParams] = useSearchParams();
	const [tools, setTools] = useState<ToolEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState(params.get("q") ?? "");
	const [expanded, setExpanded] = useState<string | null>(null);
	const [argsText, setArgsText] = useState("{}");
	const [running, setRunning] = useState("");
	const [result, setResult] = useState<unknown>(null);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const res = await apiFetch<{ tools: ToolEntry[] }>("/api/tools");
				if (!cancelled) setTools(res.tools ?? []);
			} catch (e) {
				if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load tools");
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	const filtered = useMemo(() => {
		const q = search.toLowerCase();
		return tools.filter(
			(t) => !q || t.name.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q),
		);
	}, [tools, search]);

	function onSearch(v: string) {
		setSearch(v);
		setParams(v ? { q: v } : {}, { replace: true });
	}

	async function tryCall(name: string) {
		setRunning(name);
		setError("");
		setResult(null);
		try {
			const args = JSON.parse(argsText || "{}");
			const res = await apiFetch<{ success: boolean; data: unknown }>(`/api/tools/${name}/call`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ arguments: args }),
				timeoutMs: 60000,
			});
			setResult(res.data);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Tool call failed");
		} finally {
			setRunning("");
		}
	}

	const portmanteaus = filtered.filter((t) => isPortmanteau(t.inputSchema));
	const solos = filtered.filter((t) => !isPortmanteau(t.inputSchema));

	return (
		<div className="space-y-4" data-testid="tools-page">
			<div className="flex items-center gap-2">
				<input
					data-testid="tools-search"
					value={search}
					onChange={(e) => onSearch(e.target.value)}
					placeholder="Search tools…"
					className="w-64 rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
				/>
				<span className="text-xs text-zinc-500" data-testid="tools-count">
					{filtered.length} of {tools.length} tools · {portmanteaus.length} portmanteau
				</span>
			</div>

			{loading ? (
				<p className="text-sm text-zinc-500">Loading tool catalogue…</p>
			) : error && tools.length === 0 ? (
				<div className="rounded border border-red-500/30 bg-red-950/20 p-4 text-sm text-red-200">{error}</div>
			) : filtered.length === 0 ? (
				<p className="text-sm text-zinc-500">No tools match.</p>
			) : (
				<div className="space-y-2" data-testid="tools-list">
					{[...portmanteaus, ...solos].map((t) => {
						const ops = enumOperations(t.inputSchema);
						const open = expanded === t.name;
						return (
							<div
								key={t.name}
								data-testid={`tool-card-${t.name}`}
								className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
							>
								<div className="flex items-center gap-2">
									<span className="font-mono text-sm font-semibold text-amber-300">{t.name}</span>
									{ops.length > 1 && (
										<span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-300">
											portmanteau · {ops.length} ops
										</span>
									)}
									<button
										type="button"
										onClick={() => setExpanded(open ? null : t.name)}
										className="ml-auto rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
									>
										{open ? "Hide" : "Drill down"}
									</button>
								</div>
								<p className="mt-1 text-sm text-zinc-400">{t.description}</p>
								{ops.length > 0 && (
									<div className="mt-2 flex flex-wrap gap-1">
										{ops.map((op) => (
											<button
												key={op}
												type="button"
												onClick={() => {
													const props = (t.inputSchema.properties ?? {}) as Record<string, unknown>;
													const required = ((t.inputSchema.required ?? []) as string[]).includes("operation");
													const template: Record<string, unknown> = { ...(JSON.parse(argsText || "{}") as object) };
													if (required || "operation" in props) template.operation = op;
													setArgsText(JSON.stringify(template));
													setExpanded(t.name);
												}}
												className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300 hover:bg-zinc-700"
											>
												{op}
											</button>
										))}
									</div>
								)}
								{open && (
									<div className="mt-3 space-y-2 border-t border-zinc-800 pt-3">
										<details className="text-xs text-zinc-500">
											<summary className="cursor-pointer hover:text-zinc-300">JSON schema</summary>
											<pre className="mt-1 overflow-auto rounded bg-zinc-950 p-2 font-mono text-xs text-zinc-400">
												{JSON.stringify(t.inputSchema, null, 2)}
											</pre>
										</details>
										<label className="block text-xs text-zinc-400">
											Arguments (JSON)
											<textarea
												value={argsText}
												onChange={(e) => setArgsText(e.target.value)}
												rows={3}
												spellCheck={false}
												className="mt-1 w-full rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
											/>
										</label>
										<button
											type="button"
											data-testid={`tool-try-${t.name}`}
											onClick={() => void tryCall(t.name)}
											disabled={running !== ""}
											className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
										>
											{running === t.name ? "Running…" : `Call ${t.name}`}
										</button>
									</div>
								)}
							</div>
						);
					})}
				</div>
			)}

			{error && tools.length > 0 && (
				<div className="rounded border border-red-500/30 bg-red-950/20 p-3 text-sm text-red-200">{error}</div>
			)}
			{result !== null && (
				<pre
					className="overflow-auto rounded border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-300"
					data-testid="tool-result"
				>
					{JSON.stringify(result, null, 2)}
				</pre>
			)}
		</div>
	);
}
