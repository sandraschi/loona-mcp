import { X } from "lucide-react";
import { Link } from "react-router-dom";

interface Props {
	open: boolean;
	onClose: () => void;
}

/** Quick help modal — the full guide lives on the Help page. */
export default function HelpModal({ open, onClose }: Props) {
	if (!open) return null;
	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
			data-testid="help-modal"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") onClose();
			}}
		>
			<div className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-950 p-5">
				<div className="mb-3 flex items-center justify-between">
					<h2 className="text-sm font-semibold text-zinc-100">Loona KY004 quick help</h2>
					<button
						type="button"
						data-testid="help-close"
						onClick={onClose}
						className="rounded bg-zinc-800 p-1 text-zinc-300 hover:bg-zinc-700"
						aria-label="Close help"
					>
						<X size={16} />
					</button>
				</div>
				<ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-300">
					<li>
						<span className="font-mono text-xs">LAN &amp; ADB Probe → Scan LAN</span> locates Loona on your WiFi via
						signature ports <span className="font-mono text-xs">9676 / 13579 / 24680 / 5555</span>.
					</li>
					<li>
						<span className="font-mono text-xs">KY004 Protocol Lab</span> captures the 10-byte{" "}
						<span className="font-mono text-xs">ff 00..01 7f</span> greeting, replays hex movement frames, and generates
						Frida mTLS hooks.
					</li>
					<li>
						<span className="font-mono text-xs">Boomy Dance Studio</span> sequences Loona 6-DOF moves alongside Boomy (
						<span className="font-mono text-xs">yahboom-mcp</span>).
					</li>
				</ol>
				<Link
					to="/help"
					onClick={onClose}
					className="mt-4 inline-block rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400"
				>
					Open full Help page
				</Link>
			</div>
		</div>
	);
}
