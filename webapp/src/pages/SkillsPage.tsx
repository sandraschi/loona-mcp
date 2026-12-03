import { useEffect, useState } from "react";
import { apiFetch } from "../utils/api";
import type { SkillEntry } from "../utils/api";

/** Skill catalogue: list + render SKILL.md (human mirror of skill:// resources). */
export default function SkillsPage() {
	const [skills, setSkills] = useState<SkillEntry[]>([]);
	const [selected, setSelected] = useState("");
	const [content, setContent] = useState("");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const res = await apiFetch<{ skills: SkillEntry[] }>("/api/skills");
				if (cancelled) return;
				setSkills(res.skills ?? []);
				if (res.skills?.length > 0) setSelected(res.skills[0].name);
			} catch (e) {
				if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load skills");
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!selected) return;
		let cancelled = false;
		(async () => {
			try {
				const res = await apiFetch<{ content: string }>(`/api/skills/${encodeURIComponent(selected)}`);
				if (!cancelled) setContent(res.content ?? "");
			} catch {
				if (!cancelled) setContent("");
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [selected]);

	return (
		<div className="grid gap-4 md:grid-cols-[240px_1fr]" data-testid="skills-page">
			<div>
				<h2 className="mb-2 text-sm font-semibold text-zinc-300">Skills ({skills.length})</h2>
				{loading ? (
					<p className="text-sm text-zinc-500">Loading…</p>
				) : error ? (
					<p className="text-sm text-red-300">{error}</p>
				) : skills.length === 0 ? (
					<p className="text-sm text-zinc-500">No skills exposed.</p>
				) : (
					<ul className="space-y-1" data-testid="skills-list">
						{skills.map((s) => (
							<li key={s.name}>
								<button
									type="button"
									data-testid={`skill-select-${s.name}`}
									onClick={() => setSelected(s.name)}
									className={`w-full rounded px-2 py-2 text-left text-sm ${
										selected === s.name ? "bg-amber-500/15 text-amber-300" : "text-zinc-300 hover:bg-zinc-800"
									}`}
								>
									<div className="font-mono text-xs">{s.name}</div>
									<div className="truncate text-xs text-zinc-500">{s.description}</div>
								</button>
							</li>
						))}
					</ul>
				)}
			</div>
			<div className="min-w-0">
				{selected && (
					<pre
						className="overflow-auto whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 font-mono text-xs leading-relaxed text-zinc-300"
						data-testid="skill-content"
					>
						{content || "Loading skill…"}
					</pre>
				)}
			</div>
		</div>
	);
}
