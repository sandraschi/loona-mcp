import { useState } from "react";

const QUICK_REF = [
	"GET /health",
	"GET /api/status",
	"GET /api/dashboard",
	"GET /api/tools",
	"POST /api/tools/{name}/call",
	"GET /api/skills",
	"GET /api/activity",
	"GET /api/logs",
	"GET /api/llm/providers",
	"POST /api/llm/chat",
	"GET /api/v1/diagnostics",
	"POST /api/shutdown",
];

/** Embedded Swagger UI + ReDoc through the vite proxy + quick-ref strip. */
export default function ApiDocsPage() {
	const [view, setView] = useState<"swagger" | "redoc">("swagger");
	const src = view === "swagger" ? "/docs" : "/redoc";

	return (
		<div className="flex h-[calc(100vh-200px)] min-h-[520px] flex-col gap-2" data-testid="api-docs-page">
			<div className="flex flex-wrap items-center gap-2">
				<div className="flex rounded border border-zinc-800" data-testid="api-docs-toggle">
					{(["swagger", "redoc"] as const).map((v) => (
						<button
							key={v}
							type="button"
							onClick={() => setView(v)}
							className={`px-3 py-1.5 text-xs ${view === v ? "bg-amber-500 font-semibold text-black" : "text-zinc-300 hover:bg-zinc-800"}`}
						>
							{v === "swagger" ? "Swagger UI" : "ReDoc"}
						</button>
					))}
				</div>
				<a
					href="http://127.0.0.1:11069/docs"
					target="_blank"
					rel="noreferrer"
					data-testid="api-docs-open"
					className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
				>
					Open in browser ↗
				</a>
			</div>
			<div className="flex gap-2 overflow-x-auto pb-1" data-testid="api-docs-quickref">
				{QUICK_REF.map((r) => (
					<code key={r} className="whitespace-nowrap rounded bg-zinc-900 px-2 py-1 font-mono text-xs text-amber-300/90">
						{r}
					</code>
				))}
			</div>
			<iframe
				title={view === "swagger" ? "Swagger UI" : "ReDoc"}
				src={src}
				className="min-h-0 flex-1 rounded border border-zinc-800 bg-white"
				data-testid="api-docs-frame"
			/>
		</div>
	);
}
