import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../utils/api";
import type { ActivityEvent } from "../utils/api";

const PAGE_SIZE = 20;

/** Domain inbox: recent tool-call activity (newest first). */
export default function InboxPage() {
	const [events, setEvents] = useState<ActivityEvent[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const [kind, setKind] = useState("all");
	const [sort, setSort] = useState<"newest" | "oldest">("newest");
	const [page, setPage] = useState(1);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const res = await apiFetch<{ events: ActivityEvent[] }>("/api/activity?limit=100");
				if (!cancelled) setEvents(res.events ?? []);
			} catch (e) {
				if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load activity");
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	const kinds = useMemo(() => ["all", ...Array.from(new Set(events.map((e) => e.kind)))], [events]);

	const filtered = useMemo(() => {
		const q = search.toLowerCase();
		let list = events.filter(
			(e) =>
				(kind === "all" || e.kind === kind) &&
				(!q || e.summary.toLowerCase().includes(q) || (e.detail ?? "").toLowerCase().includes(q)),
		);
		list = [...list].sort((a, b) => (sort === "newest" ? (a.ts < b.ts ? 1 : -1) : a.ts < b.ts ? -1 : 1));
		return list;
	}, [events, search, kind, sort]);

	const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

	useEffect(() => {
		setPage(1);
	}, [search, kind, sort]);

	return (
		<div className="space-y-4" data-testid="inbox-page">
			<div className="flex flex-wrap items-center gap-2">
				<input
					data-testid="inbox-search"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search activity…"
					className="w-56 rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
				/>
				<select
					data-testid="inbox-filter"
					value={kind}
					onChange={(e) => setKind(e.target.value)}
					className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
				>
					{kinds.map((k) => (
						<option key={k} value={k}>
							{k}
						</option>
					))}
				</select>
				<select
					data-testid="inbox-sort"
					value={sort}
					onChange={(e) => setSort(e.target.value as "newest" | "oldest")}
					className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
				>
					<option value="newest">Newest first</option>
					<option value="oldest">Oldest first</option>
				</select>
				<span className="ml-auto text-xs text-zinc-500" data-testid="inbox-count">
					{filtered.length} of {events.length} events
				</span>
			</div>

			{loading ? (
				<p className="text-sm text-zinc-500">Loading activity…</p>
			) : error ? (
				<div className="rounded border border-red-500/30 bg-red-950/20 p-4 text-sm text-red-200">
					{error}{" "}
					<button type="button" onClick={() => window.location.reload()} className="underline">
						Retry
					</button>
				</div>
			) : filtered.length === 0 ? (
				<div className="rounded border border-zinc-800 bg-zinc-900/60 p-8 text-center" data-testid="inbox-empty">
					<p className="text-sm text-zinc-400">No activity yet.</p>
					<p className="mt-1 text-xs text-zinc-600">Run a tool from Devices or Run Control and it will show up here.</p>
				</div>
			) : (
				<>
					<ul className="space-y-2" data-testid="inbox-list">
						{pageItems.map((e, i) => (
							<li key={i} className="rounded border border-zinc-800 bg-zinc-900/60 p-3">
								<div className="flex items-center gap-2 text-xs">
									<span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-amber-300">{e.kind}</span>
									<span className="text-zinc-500">{new Date(e.ts).toLocaleString()}</span>
								</div>
								<div className="mt-1 font-mono text-xs text-zinc-200">{e.summary}</div>
								{e.detail && <div className="mt-0.5 text-xs text-zinc-400">{e.detail}</div>}
							</li>
						))}
					</ul>
					<div className="flex items-center gap-2 text-xs text-zinc-400" data-testid="inbox-pagination">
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
				</>
			)}
		</div>
	);
}
