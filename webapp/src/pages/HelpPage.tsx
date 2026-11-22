import { useState } from "react";
import Mermaid from "../components/Mermaid";

const TABS = [
	{ id: "concepts", label: "KY004 Architecture" },
	{ id: "wrappee", label: "WiFi Ports & mTLS" },
	{ id: "api", label: "API & Ports" },
	{ id: "errors", label: "Error Fix-It" },
	{ id: "faq", label: "FAQ" },
] as const;

const CHAIN_CHART = `flowchart LR
    A["Operator / Agent"] --> B["loona-mcp :11069"]
    B --> C{"Attack Track"}
    C -->|Track 1a: ADB| D["USB-C or WiFi :5555\\nloona_shell(recon_system)"]
    C -->|Track 1b: Binary TCP| E["Ports 13579 / 24680 / 49152\\n0xFF .. 0x7F Frames"]
    C -->|Track 1c: mTLS 1.3| F["Port 9676 (CN=KY004)\\nFrida / Client Cert"]
    E --> G[("Loona 6-DOF + Boomy Dance")]`;

const BRINGUP_CHART = `sequenceDiagram
    participant A as Operator / Agent
    participant L as loona-mcp
    participant P as packetsniffer-mcp
    participant R as Loona (KY004)
    A->>L: loona_probe(scan_lan)
    L->>R: TCP probe 9676, 13579, 24680, 5555
    R-->>L: 13579 greeting: ff 00 00 00 00 00 00 00 01 7f
    L-->>A: Found Loona IP (likely_loona=true)
    A->>P: start_capture(tcp port 13579 or 24680)
    Note over R: Move joystick / ear wiggle in Hello Loona app
    P-->>A: Saved dance_moves.pcap
    A->>L: loona_protocol(parse_loona_pcap)
    L-->>A: Extracted app_to_loona 0xFF..0x7F frames
    A->>L: loona_protocol(send_binary_frame)
    L->>R: Replay 0xFF..0x7F movement frame`;

/** Full Help page: KY004 architecture, Mermaid diagrams, API/ports, troubleshooting, FAQ. */
export default function HelpPage() {
	const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("concepts");

	return (
		<div className="max-w-3xl space-y-4" data-testid="help-page">
			<div className="flex flex-wrap gap-1">
				{TABS.map((t) => (
					<button
						key={t.id}
						type="button"
						data-testid={`help-tab-${t.id}`}
						onClick={() => setTab(t.id)}
						className={`rounded px-3 py-1.5 text-sm ${
							tab === t.id ? "bg-amber-500 font-semibold text-black" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
						}`}
					>
						{t.label}
					</button>
				))}
			</div>

			{tab === "concepts" && (
				<section className="space-y-4 text-sm text-zinc-300">
					<div>
						<h2 className="text-lg font-bold text-zinc-50">Why Reverse-Engineer Loona (`KY004`)?</h2>
						<p className="mt-1">
							The <strong className="text-zinc-100">KEYi Tech Loona</strong> petbot has top-tier consumer mechatronics:
							two brushless DC wheels, two brushed DC body posture actuators, two planetary-gear ears, a 2.4&quot; LCD
							face, 3D ToF sensor, and 5 TOPS BPU — but no official SDK. By targeting Loona&apos;s local WiFi ports and
							ADB bridge, we get full control without prying open its ultrasonically welded drive housings.
						</p>
					</div>
					<div>
						<h3 className="text-sm font-semibold text-zinc-100">Attack &amp; Choreography Signal Chain</h3>
						<div className="mt-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
							<Mermaid chart={CHAIN_CHART} testid="concepts-chain" />
						</div>
					</div>
					<div>
						<h3 className="text-sm font-semibold text-zinc-100">Sniff &amp; Replay Sequence</h3>
						<div className="mt-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
							<Mermaid chart={BRINGUP_CHART} testid="concepts-bringup" />
						</div>
					</div>
				</section>
			)}

			{tab === "wrappee" && (
				<section className="space-y-3 text-sm text-zinc-300">
					<h2 className="text-lg font-bold text-zinc-50">Loona (`KY004`) Open TCP Ports</h2>
					<ul className="list-disc space-y-1.5 pl-5">
						<li>
							<span className="font-mono text-xs text-amber-300">Port 5555</span> — Standard Android Debug Bridge over
							WiFi. Test with{" "}
							<span className="font-mono text-xs">loona_probe(operation=&quot;adb_connect_wifi&quot;)</span>.
						</li>
						<li>
							<span className="font-mono text-xs text-amber-300">Port 9676</span> — TLS 1.3 control endpoint presenting
							a server certificate for <span className="font-mono text-xs">CN=KY004, O=KEYi</span>. Enforces mTLS client
							certificates.
						</li>
						<li>
							<span className="font-mono text-xs text-amber-300">Ports 13579, 24680, 49152</span> — Raw TCP binary
							stream ports that greet every connection with{" "}
							<span className="font-mono text-xs">ff 00 00 00 00 00 00 00 01 7f</span>.
						</li>
					</ul>
				</section>
			)}

			{tab === "api" && (
				<section className="space-y-3 text-sm text-zinc-300">
					<h2 className="text-lg font-bold text-zinc-50">REST API &amp; Reserved Ports</h2>
					<table className="w-full text-sm">
						<tbody>
							<tr className="border-t border-zinc-800">
								<td className="py-1 pr-3 font-mono text-xs">GET /health · /api/health</td>
								<td className="py-1 text-zinc-400">Liveness check</td>
							</tr>
							<tr className="border-t border-zinc-800">
								<td className="py-1 pr-3 font-mono text-xs">GET /api/status · /api/dashboard</td>
								<td className="py-1 text-zinc-400">Tools, ADB status, and KPIs</td>
							</tr>
							<tr className="border-t border-zinc-800">
								<td className="py-1 pr-3 font-mono text-xs">GET /api/tools · POST /api/tools/{"{name}"}/call</td>
								<td className="py-1 text-zinc-400">Tool catalogue &amp; direct invocation</td>
							</tr>
							<tr className="border-t border-zinc-800">
								<td className="py-1 pr-3 font-mono text-xs">GET /api/skills[/{"{name}"}]</td>
								<td className="py-1 text-zinc-400">Skill catalogue (`loona-re`) &amp; markdown</td>
							</tr>
							<tr className="border-t border-zinc-800">
								<td className="py-1 pr-3 font-mono text-xs">GET /api/llm/* · POST /api/llm/chat[/stream]</td>
								<td className="py-1 text-zinc-400">Local (Ollama/LM Studio/vLLM) &amp; Cloud LLM proxy</td>
							</tr>
							<tr className="border-t border-zinc-800">
								<td className="py-1 pr-3 font-mono text-xs">/mcp</td>
								<td className="py-1 text-zinc-400">FastMCP streamable-HTTP endpoint</td>
							</tr>
						</tbody>
					</table>
					<p>
						Backend <span className="font-mono text-xs">11069</span> · Frontend{" "}
						<span className="font-mono text-xs">11070</span>.
					</p>
				</section>
			)}

			{tab === "errors" && (
				<section className="space-y-3 text-sm text-zinc-300">
					<h2 className="text-lg font-bold text-zinc-50">Error Fix-It</h2>
					<ul className="space-y-2">
						<li>
							<span className="font-mono text-xs text-amber-300">scan_lan finds 0 candidates</span> — Ensure Loona is
							powered on and joined to the same 2.4 GHz WiFi subnet as your PC.
						</li>
						<li>
							<span className="font-mono text-xs text-amber-300">Port 9676 SSL alert / handshake failure</span> —
							Expected when connecting without the client certificate; use{" "}
							<span className="font-mono text-xs">loona_protocol(operation=&quot;frida_mtls_script&quot;)</span> to
							extract the keystore from the *Hello Loona* app.
						</li>
						<li>
							<span className="font-mono text-xs text-amber-300">No local LLM detected</span> — Start Ollama (:11434) or
							LM Studio (:1234), or save a cloud API key in Settings.
						</li>
					</ul>
				</section>
			)}

			{tab === "faq" && (
				<section className="space-y-3 text-sm text-zinc-300">
					<h2 className="text-lg font-bold text-zinc-50">FAQ</h2>
					<ul className="space-y-2">
						<li>
							<strong>How do I capture traffic between my phone and Loona?</strong> Enable Windows Mobile Hotspot on
							your PC, connect Loona to it, and run <span className="font-mono text-xs">packetsniffer-mcp</span> on the
							hotspot adapter.
						</li>
						<li>
							<strong>How does Loona dance with Boomy?</strong> The Boomy Dance Studio sequences{" "}
							<span className="font-mono text-xs">0xFF..0x7F</span> binary frames to Loona alongside synchronized moves
							on <span className="font-mono text-xs">yahboom-mcp (:10892)</span>.
						</li>
					</ul>
				</section>
			)}
		</div>
	);
}
