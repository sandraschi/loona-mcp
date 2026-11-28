/** Hardware & Pinouts reference (mirrors docs/HARDWARE_RE.md, MOTOR_PROTOCOL.md, PINOUT.md). */
export default function HardwarePage() {
	return (
		<div className="max-w-4xl space-y-6" data-testid="hardware-page">
			<section data-testid="hardware-guide">
				<h2 className="text-lg font-bold text-zinc-50">KEYi Tech Loona (`KY004`) Hardware &amp; Pinout Architecture</h2>
				<p className="mt-1 text-sm text-zinc-400">
					Dual-board internal architecture (Head Board + Body Board joined by a high-density multi-signal ribbon).
					Always prefer non-destructive WiFi/ADB probing first — Loona&apos;s drive motor housings are ultrasonically
					welded/glued shut.
				</p>
			</section>

			<section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
				<h3 className="text-sm font-semibold text-zinc-100">6-DOF Actuator Inventory</h3>
				<table className="mt-2 w-full text-sm">
					<thead>
						<tr className="text-left text-xs text-zinc-500">
							<th className="py-1 pr-3">Actuator</th>
							<th className="py-1 pr-3">Count</th>
							<th className="py-1 pr-3">Type</th>
							<th className="py-1">Control &amp; Feedback</th>
						</tr>
					</thead>
					<tbody className="text-zinc-300">
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3 font-semibold">Drive Wheels (L/R)</td>
							<td className="py-1.5 pr-3 font-mono text-xs">2x</td>
							<td className="py-1.5 pr-3">Brushless DC (BLDC)</td>
							<td className="py-1.5 text-xs text-zinc-400">3-phase driver IC + Hall sensor feedback (Body Board)</td>
						</tr>
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3 font-semibold">Body Posture / Tilt</td>
							<td className="py-1.5 pr-3 font-mono text-xs">2x</td>
							<td className="py-1.5 pr-3">Brushed DC</td>
							<td className="py-1.5 text-xs text-zinc-400">Dual H-bridge + encoder feedback (Body Board)</td>
						</tr>
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3 font-semibold">Expressive Ears (L/R)</td>
							<td className="py-1.5 pr-3 font-mono text-xs">2x</td>
							<td className="py-1.5 pr-3">Brushed DC + Planetary Gear</td>
							<td className="py-1.5 text-xs text-zinc-400">2-pin JST on Head Board (Confirmed in teardown)</td>
						</tr>
					</tbody>
				</table>
			</section>

			<section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
				<h3 className="text-sm font-semibold text-zinc-100">SoC, Compute &amp; Sensors</h3>
				<table className="mt-2 w-full text-sm">
					<thead>
						<tr className="text-left text-xs text-zinc-500">
							<th className="py-1 pr-3">Subsystem</th>
							<th className="py-1 pr-3">Specification</th>
							<th className="py-1">Bus / Interface</th>
						</tr>
					</thead>
					<tbody className="font-mono text-xs text-zinc-300">
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3">SoC / BPU</td>
							<td className="py-1.5 pr-3">Quad-core Cortex-A53 + 5 TOPS BPU (Suspected Rockchip RV1126)</td>
							<td className="py-1.5 text-zinc-400">UART 115200 8N1 3.3V test pads near SoC</td>
						</tr>
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3">Memory / Flash</td>
							<td className="py-1.5 pr-3">2 GB LPDDR4 · 8 GB eMMC</td>
							<td className="py-1.5 text-zinc-400">BGA153 eMMC (DAT0-3, CMD, CLK)</td>
						</tr>
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3">Vision</td>
							<td className="py-1.5 pr-3">720p RGB Camera + 3D ToF Depth Sensor</td>
							<td className="py-1.5 text-zinc-400">MIPI CSI + I2C (Head Board)</td>
						</tr>
						<tr className="border-t border-zinc-800">
							<td className="py-1.5 pr-3">Audio</td>
							<td className="py-1.5 pr-3">4-Mic Beamforming Array + Body Noise-Cancel Mic + Speaker</td>
							<td className="py-1.5 text-zinc-400">I2S / TDM</td>
						</tr>
					</tbody>
				</table>
			</section>

			<section className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4">
				<h3 className="text-sm font-semibold text-amber-200">Hardware Probing Precautions</h3>
				<ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-amber-200/90">
					<li>
						Always test <span className="font-mono text-xs">loona_probe</span> (WiFi ports 9676/13579/24680/5555 and
						USB-C ADB) before opening Loona&apos;s shell.
					</li>
					<li>
						When opening the underside screw under the rubber cap, release the top plastic tabs gently — the
						head-to-body ribbon connectors are tiny and easily unseated.
					</li>
					<li>
						Use <span className="font-mono text-xs">logic-analyzer-mcp (:10985)</span> at 24 MHz on the head-body ribbon
						before attempting any direct motor driver injection.
					</li>
				</ol>
			</section>
		</div>
	);
}
