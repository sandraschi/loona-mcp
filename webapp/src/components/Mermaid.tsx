import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";

let initialized = false;

/** Render a mermaid chart as SVG (dark theme to match the bench UI). */
export default function Mermaid({ chart, testid }: { chart: string; testid: string }) {
	const ref = useRef<HTMLDivElement>(null);
	const id = useId().replace(/[^a-zA-Z0-9]/g, "");
	const [error, setError] = useState("");

	useEffect(() => {
		let cancelled = false;
		if (!initialized) {
			mermaid.initialize({ startOnLoad: false, theme: "dark", securityLevel: "strict" });
			initialized = true;
		}
		(async () => {
			try {
				const { svg } = await mermaid.render(`mermaid-${id}`, chart);
				if (!cancelled && ref.current) ref.current.innerHTML = svg;
			} catch (e) {
				if (!cancelled) setError(e instanceof Error ? e.message : "Diagram failed to render");
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [chart, id]);

	if (error) {
		return (
			<div
				className="rounded border border-red-500/30 bg-red-950/20 p-3 text-xs text-red-200"
				data-testid={`${testid}-error`}
			>
				Diagram error: {error}
				<pre className="mt-1 whitespace-pre-wrap font-mono text-xs">{chart}</pre>
			</div>
		);
	}
	return <div ref={ref} className="mermaid-chart overflow-x-auto" data-testid={testid} />;
}
