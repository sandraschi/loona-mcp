import { useEffect, useMemo, useState } from "react";
import { useBackend } from "../store/backend";

const PAGE_SIZE = 50;

/** Full log viewer: search + level filter + paginate + count. */
export default function LogsPage() {
	const { logs, refreshLogs } = useBackend();
	const [search, setSearch] = useState("");
	const [level, setLevel] = useState("all");
	const [page, setPage] = useState(1);

	useEffect(() => {
		void refreshLogs();
		const timer = setInterval(() => void refreshLogs(), 5000);
		return () => clearInterval(timer);
	}, [refreshLogs]);

	const levels = useMemo(() => ["all", ...Array.from(new Set(logs.map((l) => l.level)))], [logs]);

	const filtered = useMemo(() => {
		const q = search.toLowerCase();
		return logs.filter(
			(l) =>
				(level === "all" || l.level === level) &&
				(!q || l.message.toLowerCase().includes(q) || l.logger.toLowerCase().includes(q)),
		);
	}, [logs, search, level]);

	const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const items = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	useEffect(() => {
		setPage(1);
	}, [search, level]);

	return (
		<div className="space-y-3" data-testid="logs-page">
			<div className="flex flex-wrap items-center gap-2">
				<input
					data-testid="logs-search"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search logs…"
					className="w-56 rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
				/>
				<select
					data-testid="logs-filter"
					value={level}
					onChange={(e) => setLevel(e.target.value)}
					className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
				>
					{levels.map((l) => (
						<option key={l} value={l}>
							{l}
						</option>
					))}
				</select>
				<button
					type="button"
					onClick={() => void refreshLogs()}
					className="rounded bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
				>
					Refresh
				</button>
				<span className="ml-auto text-xs text-zinc-500" data-testid="logs-count">
					{filtered.length} of {logs.length} entries
				</span>
			</div>
			<div className="rounded border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs" data-testid="logs-list">
				{items.length === 0 ? (
					<p className="text-zinc-500">No log entries match.</p>
				) : (
					items.map((l, i) => (
						<div key={i} className="whitespace-pre-wrap break-words py-0.5">
							<span className="text-zinc-600">{l.ts}</span>{" "}
							<span
								className={
									l.level === "ERROR" || l.level === "CRITICAL"
										? "text-red-400"
										: l.level === "WARNING"
											? "text-amber-300"
											: "text-sky-300"
								}
							>
								[{l.level}]
							</span>{" "}
							<span className="text-zinc-500">{l.logger}:</span> <span className="text-zinc-300">{l.message}</span>
						</div>
					))
				)}
			</div>
			<div className="flex items-center gap-2 text-xs text-zinc-400">
				<button
					type="button"
					disabled={page <= 1}
					onClick={() => setPage((p) => p - 1)}
					className="rounded bg-zinc-800 px-2 py-1 disabled:opacity-40"
				>
					Prev
				</button>
				<span>
					Page {page} of {pageCount}
				</span>
				<button
					type="button"
					disabled={page >= pageCount}
					onClick={() => setPage((p) => p + 1)}
					className="rounded bg-zinc-800 px-2 py-1 disabled:opacity-40"
				>
					Next
				</button>
			</div>
		</div>
	);
}
