import { X } from "lucide-react";
import { useEffect } from "react";
import { useBackend } from "../store/backend";

interface Props {
	open: boolean;
	onClose: () => void;
}

/** Global logger modal: ring-buffer log output with level filter + export. */
export default function LoggerModal({ open, onClose }: Props) {
	const { logs, refreshLogs } = useBackend();

	useEffect(() => {
		if (open) void refreshLogs();
	}, [open, refreshLogs]);

	useEffect(() => {
		function onKey(e: KeyboardEvent) {
			if (e.key === "Escape") onClose();
		}
		if (open) window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	function exportTxt() {
		const lines = logs.map((l) => `${l.ts} [${l.level}] ${l.logger}: ${l.message}`);
		const blob = new Blob([lines.join("\n")], { type: "text/plain" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "jtag-swd-logs.txt";
		a.click();
		URL.revokeObjectURL(url);
	}

	const errors = logs.filter((l) => l.level === "ERROR" || l.level === "CRITICAL").length;
	const warnings = logs.filter((l) => l.level === "WARNING").length;

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
			data-testid="logger-modal"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") onClose();
			}}
		>
			<div className="flex max-h-[80vh] w-full max-w-3xl flex-col rounded-lg border border-zinc-800 bg-zinc-950">
				<div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
					<div className="text-sm font-semibold text-zinc-100">
						Server logs
						<span className="ml-2 text-xs font-normal text-zinc-400">
							{logs.length} entries · {errors} errors · {warnings} warnings
						</span>
					</div>
					<div className="flex gap-2">
						<button
							type="button"
							data-testid="logger-export"
							onClick={exportTxt}
							disabled={logs.length === 0}
							className="rounded bg-zinc-800 px-3 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
						>
							Export .txt
						</button>
						<button
							type="button"
							data-testid="logger-close"
							onClick={onClose}
							className="rounded bg-zinc-800 p-1 text-zinc-300 hover:bg-zinc-700"
							aria-label="Close logs"
						>
							<X size={16} />
						</button>
					</div>
				</div>
				<div className="flex-1 overflow-auto p-4 font-mono text-xs">
					{logs.length === 0 ? (
						<p className="text-zinc-500">No log entries yet.</p>
					) : (
						logs.map((l, i) => (
							<div key={i} className="whitespace-pre-wrap break-words py-0.5">
								<span className="text-zinc-500">{l.ts}</span>{" "}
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
								<span className="text-zinc-300">{l.message}</span>
							</div>
						))
					)}
				</div>
			</div>
		</div>
	);
}
