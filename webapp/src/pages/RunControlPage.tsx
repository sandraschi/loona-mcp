import { useState } from "react";
import { apiFetch } from "../utils/api";

const OPS = ["capture_greeting", "send_binary_frame", "mtls_request", "parse_loona_pcap", "frida_mtls_script"] as const;

const PRESET_FRAMES = [
	{ label: "Standard 10B Greeting / Heartbeat", hex: "ff 00 00 00 00 00 00 00 01 7f" },
	{ label: "Opcode 0x02 Probe Frame", hex: "ff 00 00 00 00 00 00 00 02 7f" },
	{ label: "Opcode 0x10 Status Query Probe", hex: "ff 00 00 00 00 00 00 00 10 7f" },
];

/** KY004 Protocol Lab: 0xFF..0x7F binary stream capture/replay, port 9676 mTLS client, PCAP parser, Frida hook generator. */
export default function RunControlPage() {
	const [operation, setOperation] = useState<(typeof OPS)[number]>("capture_greeting");
	const [host, setHost] = useState("192.168.1.100");
	const [port, setPort] = useState(13579);
	const [payloadHex, setPayloadHex] = useState("ff 00 00 00 00 00 00 00 01 7f");
	const [pcapPath, setPcapPath] = useState("D:/Dev/repos/loona-mcp/assets/captures/dance_moves.pcap");
	const [certPath, setCertPath] = useState("D:/Dev/repos/loona-mcp/assets/certs/client.pem");
	const [keyPath, setKeyPath] = useState("D:/Dev/repos/loona-mcp/assets/certs/client.key");
	const [running, setRunning] = useState(false);
	const [error, setError] = useState("");
	const [result, setResult] = useState<unknown>(null);

	async function run() {
		setRunning(true);
		setError("");
		setResult(null);
		try {
			const res = await apiFetch<{ success: boolean; data: unknown }>("/api/tools/loona_protocol/call", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					arguments: {
						operation,
						host,
						port,
						payload_hex: payloadHex,
						pcap_path: pcapPath,
						client_cert_path: certPath,
						client_key_path: keyPath,
					},
				}),
				timeoutMs: 60000,
			});
			setResult(res.data);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Protocol operation failed");
		} finally {
			setRunning(false);
		}
	}

	return (
		<div className="space-y-4" data-testid="run-page">
			<div className="flex flex-wrap items-center gap-2">
				{OPS.map((op) => (
					<button
						key={op}
						type="button"
						data-testid={`run-${op.replace(/_/g, "-")}`}
						onClick={() => {
							setOperation(op);
							if (op === "mtls_request") setPort(9676);
							else if (port === 9676) setPort(13579);
						}}
						className={`rounded px-3 py-1.5 font-mono text-xs ${
							operation === op ? "bg-amber-500 font-semibold text-black" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
						}`}
					>
						{op}
					</button>
				))}
			</div>

			<div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
				{(operation === "capture_greeting" || operation === "send_binary_frame" || operation === "mtls_request") && (
					<div className="flex flex-wrap gap-3">
						<label className="text-xs text-zinc-400">
							Loona IP
							<input
								data-testid="run-host"
								value={host}
								onChange={(e) => setHost(e.target.value)}
								className="ml-2 w-40 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200"
							/>
						</label>
						<label className="text-xs text-zinc-400">
							TCP Port
							<select
								value={port}
								onChange={(e) => setPort(Number(e.target.value))}
								className="ml-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200"
							>
								<option value={13579}>13579 (Binary Stream A)</option>
								<option value={24680}>24680 (Binary Stream B)</option>
								<option value={49152}>49152 (Binary Stream C)</option>
								<option value={9676}>9676 (KY004 mTLS 1.3)</option>
							</select>
						</label>
					</div>
				)}

				{operation === "send_binary_frame" && (
					<div className="space-y-2">
						<label className="block text-xs text-zinc-400">
							Hex Frame (<span className="font-mono">0xFF .. 0x7F</span> envelope)
							<input
								data-testid="run-payload-hex"
								value={payloadHex}
								onChange={(e) => setPayloadHex(e.target.value)}
								className="mt-1 w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-amber-300"
							/>
						</label>
						<div className="flex flex-wrap gap-1.5">
							{PRESET_FRAMES.map((p) => (
								<button
									key={p.label}
									type="button"
									onClick={() => setPayloadHex(p.hex)}
									className="rounded bg-zinc-800 px-2 py-1 font-mono text-[11px] text-zinc-300 hover:bg-zinc-700"
								>
									{p.label}
								</button>
							))}
						</div>
					</div>
				)}

				{operation === "mtls_request" && (
					<div className="grid gap-2 md:grid-cols-2">
						<label className="text-xs text-zinc-400">
							Client Certificate (.pem/.crt)
							<input
								value={certPath}
								onChange={(e) => setCertPath(e.target.value)}
								className="mt-1 w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200"
							/>
						</label>
						<label className="text-xs text-zinc-400">
							Client Private Key (.key)
							<input
								value={keyPath}
								onChange={(e) => setKeyPath(e.target.value)}
								className="mt-1 w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200"
							/>
						</label>
					</div>
				)}

				{operation === "parse_loona_pcap" && (
					<label className="block text-xs text-zinc-400">
						PCAP Capture Path (from <span className="font-mono">packetsniffer-mcp</span> / Windows Mobile Hotspot /
						PCAPdroid)
						<input
							value={pcapPath}
							onChange={(e) => setPcapPath(e.target.value)}
							className="mt-1 w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-200"
						/>
					</label>
				)}

				<button
					type="button"
					data-testid="run-execute"
					onClick={() => void run()}
					disabled={running}
					className="rounded bg-amber-500 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
				>
					{running ? "Executing…" : `Execute ${operation}`}
				</button>
			</div>

			{error && <div className="rounded border border-red-500/30 bg-red-950/20 p-3 text-sm text-red-200">{error}</div>}
			{result !== null && (
				<pre
					className="overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-zinc-300"
					data-testid="run-result"
				>
					{JSON.stringify(result, null, 2)}
				</pre>
			)}
		</div>
	);
}
