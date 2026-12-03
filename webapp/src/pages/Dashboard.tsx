import { motion } from "framer-motion";
import { Activity, Bot, Cpu, PlugZap, Timer, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchOnboarding } from "../lib/provider";
import { apiFetch } from "../utils/api";
import type { DashboardKpis } from "../utils/api";

interface Onboarding {
	recommended: { path: string; provider: string; model: string; message: string };
}

/** Hero + live KPIs + KY004 quick-start + LLM onboarding cue. */
export default function Dashboard() {
	const [kpis, setKpis] = useState<DashboardKpis | null>(null);
	const [version, setVersion] = useState("");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [onboarding, setOnboarding] = useState<Onboarding | null>(null);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const [dash, onb] = await Promise.all([
					apiFetch<{ kpis: DashboardKpis; version: string }>("/api/dashboard"),
					fetchOnboarding().catch(() => null),
				]);
				if (cancelled) return;
				setKpis(dash.kpis);
				setVersion(dash.version);
				setOnboarding(onb);
			} catch (e) {
				if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load dashboard");
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	const cards = kpis
		? [
				{ testid: "kpi-target", label: "Target Robot", value: kpis.target, icon: Cpu },
				{
					testid: "kpi-adb",
					label: "ADB Platform Tools",
					value: kpis.adb_ready ? "Ready (v37)" : "Missing",
					icon: PlugZap,
				},
				{ testid: "kpi-tools", label: "MCP Tools", value: `${kpis.tools} (20 ops)`, icon: Wrench },
				{ testid: "kpi-partner", label: "Dance Partner", value: kpis.partner, icon: Bot },
				{ testid: "kpi-uptime", label: "Uptime", value: `${Math.round(kpis.uptime_s)}s`, icon: Timer },
			]
		: [];

	return (
		<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6" data-testid="dashboard-page">
			{/* Hero */}
			<section
				className="rounded-xl border border-amber-500/20 bg-gradient-to-br from-zinc-900 to-zinc-950 p-6 md:p-8"
				data-testid="dashboard-hero"
			>
				<div className="text-xs font-semibold uppercase tracking-widest text-amber-400">
					loona-mcp {version && `· v${version}`} · KEYi Tech Loona (KY004)
				</div>
				<h2 className="mt-2 text-2xl font-bold text-zinc-50 md:text-3xl">
					Lovely hardware. Open protocol. Dance with Boomy.
				</h2>
				<p className="mt-2 max-w-2xl text-sm text-zinc-400">
					Loona packs <strong className="font-semibold text-zinc-200">6 degrees of freedom</strong> (2x BLDC wheels, 2x
					body posture actuators, 2x planetary-gear ears), a 2.4&quot; expression LCD, 3D ToF depth, and a 5 TOPS BPU —
					locked behind a closed cloud app. On your LAN, Loona exposes{" "}
					<strong className="font-semibold text-zinc-200">port 9676</strong> (TLS 1.3{" "}
					<span className="font-mono">KY004</span> mTLS),{" "}
					<strong className="font-semibold text-zinc-200">ports 13579 / 24680 / 49152</strong> (10-byte{" "}
					<span className="font-mono">ff 00 00 00 00 00 00 00 01 7f</span> binary stream greeting), and{" "}
					<strong className="font-semibold text-zinc-200">port 5555</strong> (wireless ADB). Probe, sniff, replay, and
					choreograph synchronized routines with Boomy (<span className="font-mono">yahboom-mcp</span>).
				</p>
				<div className="mt-4 flex flex-wrap gap-2">
					<Link
						to="/devices"
						className="rounded bg-amber-500 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-400"
						data-testid="hero-cta"
					>
						Scan LAN &amp; ADB
					</Link>
					<Link
						to="/run"
						className="rounded border border-amber-500/40 px-4 py-2 text-sm text-amber-300 hover:bg-amber-500/10"
					>
						Open KY004 Protocol Lab
					</Link>
					<Link
						to="/viewer"
						className="rounded border border-zinc-700 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800"
					>
						Boomy Dance Studio
					</Link>
					<Link to="/chat" className="rounded border border-zinc-700 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800">
						Ask the RE Assistant
					</Link>
				</div>
			</section>

			{/* LLM onboarding cue */}
			{onboarding && onboarding.recommended.path === "install" && (
				<section className="rounded-xl border border-red-500/40 bg-red-950/30 p-4" data-testid="onboarding-cue">
					<div className="text-sm font-semibold text-red-200">No local LLM detected</div>
					<p className="mt-1 text-sm text-red-200/80">{onboarding.recommended.message}</p>
					<Link
						to="/settings"
						className="mt-2 inline-block rounded bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-400"
					>
						Set up a provider
					</Link>
				</section>
			)}

			{/* KPIs */}
			{loading ? (
				<p className="text-sm text-zinc-500">Loading bench state…</p>
			) : error ? (
				<div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 text-sm text-red-200">
					Backend unreachable: {error}{" "}
					<button type="button" onClick={() => window.location.reload()} className="underline">
						Retry
					</button>
				</div>
			) : (
				<section className="grid grid-cols-2 gap-3 md:grid-cols-5">
					{cards.map((c) => {
						const Icon = c.icon ?? Activity;
						return (
							<div
								key={c.testid}
								data-testid={c.testid}
								className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4"
							>
								<div className="flex items-center gap-2 text-xs text-zinc-500">
									<Icon size={14} className="text-amber-400" />
									{c.label}
								</div>
								<div className="mt-1 truncate text-xl font-bold text-zinc-50">{c.value}</div>
							</div>
						);
					})}
				</section>
			)}

			{/* Quick start */}
			<section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5" data-testid="quickstart">
				<h3 className="text-sm font-semibold text-zinc-100">Zero-screwdriver takeover in five calls</h3>
				<ol className="mt-2 list-decimal space-y-1 pl-5 font-mono text-xs text-zinc-400">
					<li>loona_probe(operation=&quot;scan_lan&quot;) — locate Loona on your /24 WiFi via signature ports</li>
					<li>loona_probe(operation=&quot;adb_devices&quot;) — check USB-C or port 5555 wireless ADB</li>
					<li>
						loona_protocol(operation=&quot;capture_greeting&quot;, host=&quot;192.168.1.X&quot;, port=13579) — verify{" "}
						<span className="text-amber-300">ff 00 00 00 00 00 00 00 01 7f</span>
					</li>
					<li>
						loona_protocol(operation=&quot;parse_loona_pcap&quot;, pcap_path=&quot;...&quot;) — extract sniffed Remote
						Control / Blockly dance frames
					</li>
					<li>
						loona_protocol(operation=&quot;send_binary_frame&quot;, host=&quot;192.168.1.X&quot;,
						payload_hex=&quot;...&quot;) — replay movements alongside Boomy
					</li>
				</ol>
			</section>
		</motion.div>
	);
}
