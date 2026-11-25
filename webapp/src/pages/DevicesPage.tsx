import { useEffect, useState } from "react";
import { apiFetch } from "../utils/api";

async function callTool<T>(name: string, args: Record<string, unknown>, timeoutMs = 45000): Promise<T> {
	const res = await apiFetch<{ success: boolean; data: T }>(`/api/tools/${name}/call`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ arguments: args }),
		timeoutMs,
	});
	return res.data;
}

/** LAN & ADB Scanner for Loona (KY004): adb_devices, scan_lan, probe_ports, tls_cert_info, extract_hello_loona_apk. */
export default function DevicesPage() {
	const [host, setHost] = useState("192.168.1.100");
	const [subnet, setSubnet] = useState("");
	const [adbData, setAdbData] = useState<Record<string, unknown> | null>(null);
	const [result, setResult] = useState<unknown>(null);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");

	async function checkAdb() {
		setBusy("adb_devices");
		setError("");
		try {
			const res = await callTool<Record<string, unknown>>("loona_probe", { operation: "adb_devices" });
			setAdbData(res);
			setResult(res);
		} catch (e) {
			setError(e instanceof Error ? e.message : "ADB check failed");
		} finally {
			setBusy("");
		}
	}

	useEffect(() => {
		void checkAdb();
	}, []);

	async function runOp(tool: string, label: string, args: Record<string, unknown>) {
		setBusy(label);
		setError("");
		try {
			const res = await callTool<unknown>(tool, args, 60000);
			setResult(res);
		} catch (e) {
			setError(e instanceof Error ? e.message : `${label} failed`);
		} finally {
			setBusy("");
		}
	}

	return (
		<div className="space-y-4" data-testid="devices-page">
			<div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
				<h2 className="text-sm font-semibold text-zinc-100">Loona (`KY004`) Target &amp; Subnet</h2>
				<div className="mt-3 flex flex-wrap items-center gap-3">
					<label className="text-xs text-zinc-400">
						Loona IP
						<input
							data-testid="loona-host-input"
							value={host}
							onChange={(e) => setHost(e.target.value)}
							placeholder="192.168.1.100"
							className="ml-2 w-40 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
						/>
					</label>
					<label className="text-xs text-zinc-400">
						Subnet (optional, blank = auto /24)
						<input
							data-testid="loona-subnet-input"
							value={subnet}
							onChange={(e) => setSubnet(e.target.value)}
							placeholder="auto /24"
							className="ml-2 w-40 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
						/>
					</label>
				</div>

				<div className="mt-4 flex flex-wrap gap-2">
					<button
						type="button"
						data-testid="devices-refresh"
						onClick={() => void checkAdb()}
						disabled={busy !== ""}
						className="rounded bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
					>
						{busy === "adb_devices" ? "Checking ADB…" : "1. Check USB/WiFi ADB"}
					</button>
					<button
						type="button"
						data-testid="devices-scan-lan"
						onClick={() =>
							void runOp("loona_probe", "scan_lan", {
								operation: "scan_lan",
								...(subnet.trim() ? { subnet: subnet.trim() } : {}),
							})
						}
						disabled={busy !== ""}
						className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
					>
						{busy === "scan_lan" ? "Scanning /24 LAN…" : "2. Scan LAN for Loona (9676/13579)"}
					</button>
					<button
						type="button"
						data-testid="devices-probe-ports"
						onClick={() => void runOp("loona_probe", "probe_ports", { operation: "probe_ports", host })}
						disabled={busy !== "" || !host.trim()}
						className="rounded border border-amber-500/40 px-3 py-1.5 text-xs text-amber-300 hover:bg-amber-500/10 disabled:opacity-40"
					>
						{busy === "probe_ports" ? "Probing…" : "3. Probe 5 Ports & 0xFF..0x7F Greeting"}
					</button>
					<button
						type="button"
						data-testid="devices-tls-cert"
						onClick={() => void runOp("loona_probe", "tls_cert_info", { operation: "tls_cert_info", host, port: 9676 })}
						disabled={busy !== "" || !host.trim()}
						className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
					>
						{busy === "tls_cert_info" ? "Probing TLS…" : "4. Inspect Port 9676 KY004 TLS 1.3"}
					</button>
					<button
						type="button"
						data-testid="devices-adb-wifi"
						onClick={() =>
							void runOp("loona_probe", "adb_connect_wifi", { operation: "adb_connect_wifi", host, port: 5555 })
						}
						disabled={busy !== "" || !host.trim()}
						className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
					>
						5. Connect WiFi ADB (:5555)
					</button>
					<button
						type="button"
						data-testid="devices-recon"
						onClick={() => void runOp("loona_shell", "recon_system", { operation: "recon_system" })}
						disabled={busy !== ""}
						className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
					>
						6. Run ADB System Recon
					</button>
					<button
						type="button"
						data-testid="devices-extract-apk"
						onClick={() =>
							void runOp("loona_shell", "extract_hello_loona_apk", { operation: "extract_hello_loona_apk" })
						}
						disabled={busy !== ""}
						className="rounded border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-40"
					>
						7. Pull Hello Loona APK from Phone
					</button>
				</div>
			</div>

			{error && <div className="rounded border border-red-500/30 bg-red-950/20 p-3 text-sm text-red-200">{error}</div>}

			<div className="grid gap-3 md:grid-cols-5">
				{[
					{ port: 5555, name: "Wireless ADB", desc: "Android Debug Bridge shell" },
					{ port: 9676, name: "KY004 mTLS 1.3", desc: "Server CN=KY004, requires client cert" },
					{ port: 13579, name: "Binary Stream A", desc: "10B greeting: ff 00 00 00 00 00 00 00 01 7f" },
					{ port: 24680, name: "Binary Stream B", desc: "10B greeting: ff 00 00 00 00 00 00 00 01 7f" },
					{ port: 49152, name: "Binary Stream C", desc: "10B greeting: ff 00 00 00 00 00 00 00 01 7f" },
				].map((p) => (
					<div key={p.port} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
						<div className="font-mono text-sm font-bold text-amber-300">TCP :{p.port}</div>
						<div className="text-xs font-semibold text-zinc-200">{p.name}</div>
						<div className="mt-1 font-mono text-[11px] text-zinc-500">{p.desc}</div>
					</div>
				))}
			</div>

			{result !== null ? (
				<pre
					className="overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-zinc-300"
					data-testid="devices-status-json"
				>
					{JSON.stringify(result, null, 2)}
				</pre>
			) : (
				adbData && (
					<pre className="overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-zinc-300">
						{JSON.stringify(adbData, null, 2)}
					</pre>
				)
			)}
		</div>
	);
}
