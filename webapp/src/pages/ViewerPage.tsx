import { useState } from "react";
import { apiFetch } from "../utils/api";

interface DanceStep {
	id: string;
	beat: number;
	name: string;
	loonaMove: string;
	loonaHex: string;
	boomyMove: string;
	durationMs: number;
}

const DEFAULT_ROUTINE: DanceStep[] = [
	{
		id: "step-1",
		beat: 1,
		name: "Opening Greeting & Ear Perk",
		loonaMove: "Ears Up + Happy Eyes + Greeting Handshake",
		loonaHex: "ff 00 00 00 00 00 00 00 01 7f",
		boomyMove: "Gimbal Nod Up + RGB Pulse Amber",
		durationMs: 1200,
	},
	{
		id: "step-2",
		beat: 2,
		name: "Synchronized Spin & Strafe",
		loonaMove: "BLDC Wheel Pirouette Left + Body Pitch Forward",
		loonaHex: "ff 01 00 02 00 64 00 64 02 7f",
		boomyMove: "Mecanum Strafe Left + Counter-Spin",
		durationMs: 1500,
	},
	{
		id: "step-3",
		beat: 3,
		name: "Ear Wiggle Wave",
		loonaMove: "Alternating Planetary Ear Gear Wiggle (L/R)",
		loonaHex: "ff 02 00 01 00 32 00 32 03 7f",
		boomyMove: "Chassis Shimmy + Buzzer Arpeggio",
		durationMs: 1000,
	},
	{
		id: "step-4",
		beat: 4,
		name: "Finale Bow",
		loonaMove: "Body Posture Dip + Ears Fold + Heart Eyes",
		loonaHex: "ff 03 00 00 00 10 00 00 04 7f",
		boomyMove: "Reverse 15cm + Camera Tilt Bow",
		durationMs: 1500,
	},
];

/** Loona + Boomy (yahboom-mcp) Dance Studio & 6-DOF Choreography Sequencer. */
export default function ViewerPage() {
	const [host, setHost] = useState("192.168.1.100");
	const [port, setPort] = useState(13579);
	const [steps, setSteps] = useState<DanceStep[]>(DEFAULT_ROUTINE);
	const [activeBeat, setActiveBeat] = useState<number | null>(null);
	const [earAngle, setEarAngle] = useState(45);
	const [bodyTilt, setBodyTilt] = useState(15);
	const [wheelSpeed, setWheelSpeed] = useState(0);
	const [log, setLog] = useState<string[]>([]);

	function appendLog(msg: string) {
		setLog((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev.slice(0, 29)]);
	}

	async function fireStep(step: DanceStep) {
		setActiveBeat(step.beat);
		appendLog(`Beat ${step.beat} (${step.name}): TX Loona :${port} [${step.loonaHex}] | Boomy [${step.boomyMove}]`);
		try {
			const res = await apiFetch<{ success: boolean; data: { success?: boolean; error?: string } }>(
				"/api/tools/loona_protocol/call",
				{
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						arguments: {
							operation: "send_binary_frame",
							host,
							port,
							payload_hex: step.loonaHex,
							timeout: 1.0,
						},
					}),
					timeoutMs: 10000,
				},
			);
			if (res.data?.success) {
				appendLog(`Beat ${step.beat} ACK received from Loona (${host}:${port})`);
			} else {
				appendLog(`Beat ${step.beat} simulated (Loona offline at ${host}:${port}: ${res.data?.error ?? "no link"})`);
			}
		} catch (e) {
			appendLog(`Beat ${step.beat} dry-run: ${e instanceof Error ? e.message : "offline"}`);
		}
	}

	async function playFullRoutine() {
		appendLog("=== Starting Synchronized Loona + Boomy Dance Routine ===");
		for (const step of steps) {
			await fireStep(step);
			await new Promise((r) => setTimeout(r, 450));
		}
		setActiveBeat(null);
		appendLog("=== Dance Routine Complete ===");
	}

	function updateHex(id: string, hex: string) {
		setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, loonaHex: hex } : s)));
	}

	return (
		<div className="space-y-6" data-testid="viewer-page">
			{/* Top controls & 6-DOF Visualizer */}
			<div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
				<div className="rounded-xl border border-amber-500/20 bg-zinc-900/60 p-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<div className="text-xs font-semibold uppercase tracking-widest text-amber-400">
								Multi-Robot Choreography · loona-mcp × yahboom-mcp
							</div>
							<h2 className="mt-1 text-lg font-bold text-zinc-50">Loona (`KY004`) + Boomy Dance Studio</h2>
						</div>
						<button
							type="button"
							data-testid="dance-play-all"
							onClick={() => void playFullRoutine()}
							className="rounded bg-amber-500 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-400"
						>
							▶ Run Dance Sequence
						</button>
					</div>

					<div className="mt-3 flex flex-wrap gap-3">
						<label className="text-xs text-zinc-400">
							Loona IP
							<input
								value={host}
								onChange={(e) => setHost(e.target.value)}
								className="ml-2 w-36 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200"
							/>
						</label>
						<label className="text-xs text-zinc-400">
							Stream Port
							<select
								value={port}
								onChange={(e) => setPort(Number(e.target.value))}
								className="ml-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-200"
							>
								<option value={13579}>13579</option>
								<option value={24680}>24680</option>
								<option value={49152}>49152</option>
							</select>
						</label>
					</div>

					{/* Interactive 6-DOF sliders */}
					<div className="mt-4 grid gap-3 sm:grid-cols-3">
						<div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
							<div className="flex justify-between text-xs text-zinc-400">
								<span>Planetary Ears (2x)</span>
								<span className="font-mono text-amber-300">{earAngle}°</span>
							</div>
							<input
								type="range"
								min={0}
								max={90}
								value={earAngle}
								onChange={(e) => setEarAngle(Number(e.target.value))}
								className="mt-2 w-full accent-amber-500"
							/>
						</div>
						<div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
							<div className="flex justify-between text-xs text-zinc-400">
								<span>Body Posture (2x)</span>
								<span className="font-mono text-amber-300">{bodyTilt}°</span>
							</div>
							<input
								type="range"
								min={-30}
								max={45}
								value={bodyTilt}
								onChange={(e) => setBodyTilt(Number(e.target.value))}
								className="mt-2 w-full accent-amber-500"
							/>
						</div>
						<div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
							<div className="flex justify-between text-xs text-zinc-400">
								<span>BLDC Wheels (2x)</span>
								<span className="font-mono text-amber-300">{wheelSpeed}%</span>
							</div>
							<input
								type="range"
								min={-100}
								max={100}
								value={wheelSpeed}
								onChange={(e) => setWheelSpeed(Number(e.target.value))}
								className="mt-2 w-full accent-amber-500"
							/>
						</div>
					</div>
				</div>

				{/* Stage Preview */}
				<div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-5">
					<div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Live 6-DOF Stage Telemetry</div>
					<div className="my-4 grid grid-cols-2 gap-4 text-center">
						<div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
							<div className="text-xs font-bold text-amber-300">LOONA (KY004)</div>
							<div className="mt-2 font-mono text-xs text-zinc-300">
								Ears: {earAngle}° · Body: {bodyTilt}°
							</div>
							<div className="mt-1 font-mono text-[11px] text-zinc-500">
								{activeBeat ? `Performing Beat #${activeBeat}` : "Idle · Ready"}
							</div>
						</div>
						<div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
							<div className="text-xs font-bold text-sky-300">BOOMY (:10892)</div>
							<div className="mt-2 font-mono text-xs text-zinc-300">Mecanum 4WD + Gimbal</div>
							<div className="mt-1 font-mono text-[11px] text-zinc-500">
								{activeBeat ? `Synced Beat #${activeBeat}` : "yahboom-mcp peer"}
							</div>
						</div>
					</div>
					<div className="text-[11px] text-zinc-500">
						Tip: Replace each step&apos;s <span className="font-mono text-zinc-300">0xFF..0x7F</span> hex frame with
						packets extracted via <span className="font-mono text-zinc-300">parse_loona_pcap</span> from a Hotspot or
						PCAPdroid capture.
					</div>
				</div>
			</div>

			{/* Choreography Sequencer Table */}
			<div className="space-y-2">
				<h3 className="text-sm font-semibold text-zinc-100">Choreography Beat Sequencer</h3>
				<div className="grid gap-2">
					{steps.map((s) => (
						<div
							key={s.id}
							className={`rounded-xl border p-3 ${
								activeBeat === s.beat ? "border-amber-400 bg-amber-500/10" : "border-zinc-800 bg-zinc-900/60"
							}`}
						>
							<div className="flex flex-wrap items-center gap-2">
								<span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
									Beat {s.beat}
								</span>
								<span className="text-sm font-semibold text-zinc-100">{s.name}</span>
								<span className="text-xs text-zinc-500">({s.durationMs} ms)</span>
								<button
									type="button"
									onClick={() => void fireStep(s)}
									className="ml-auto rounded bg-zinc-800 px-3 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
								>
									Test Beat
								</button>
							</div>
							<div className="mt-2 grid gap-2 md:grid-cols-3 text-xs">
								<div className="text-zinc-300">
									<span className="text-zinc-500">Loona 6-DOF:</span> {s.loonaMove}
								</div>
								<div className="text-zinc-300">
									<span className="text-zinc-500">Boomy Sync:</span> {s.boomyMove}
								</div>
								<div>
									<input
										value={s.loonaHex}
										onChange={(e) => updateHex(s.id, e.target.value)}
										aria-label={`Hex frame for ${s.name}`}
										className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs text-amber-300"
									/>
								</div>
							</div>
						</div>
					))}
				</div>
			</div>

			{/* Telemetry log */}
			{log.length > 0 && (
				<pre className="max-h-48 overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-300">
					{log.join("\n")}
				</pre>
			)}
		</div>
	);
}
