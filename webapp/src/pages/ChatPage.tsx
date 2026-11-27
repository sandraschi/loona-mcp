import { useEffect, useRef, useState } from "react";
import { postChat } from "../lib/provider";
import type { ChatMessage } from "../lib/provider";
import { useLlm } from "../store/llm";
import { apiFetch } from "../utils/api";

const LS_HISTORY = "chat_history";
const HISTORY_CAP = 100;

const PERSONALITIES = [
	{
		id: "ky004-hacker",
		label: "KY004 Protocol Hacker",
		system:
			"You are the reverse-engineering specialist for the KEYi Tech Loona (KY004) petbot. Reference exact ports (9676 mTLS 1.3, 13579/24680/49152 0xFF..0x7F binary streams, 5555 ADB) and recommend exact loona_probe, loona_protocol, loona_shell, packetsniffer_ops, and revops tool calls.",
	},
	{
		id: "boomy-choreographer",
		label: "Boomy Dance Choreographer",
		system:
			"You design synchronized multi-robot dance routines between Loona (6-DOF: 2x BLDC wheels, 2x body tilt, 2x planetary ears, LCD eyes) via loona-mcp and Boomy (4WD mecanum + camera gimbal) via yahboom-mcp.",
	},
	{
		id: "hardware-bench",
		label: "Hardware Bench Tech",
		system:
			"You guide non-destructive hardware probing on Loona (Rockchip RV1126, head-to-body ribbon, logic-analyzer-mcp at 24MHz, UART 115200 8N1). Warn against opening the ultrasonically welded drive housings.",
	},
	{
		id: "custom",
		label: "Custom",
		system: "",
	},
];

const EXAMPLE_PROMPTS = [
	"How do I find Loona on my WiFi and check its 5 open ports?",
	"Explain the 10-byte ff 00 00 00 00 00 00 00 01 7f greeting on ports 13579 and 24680",
	"How do we defeat mTLS on port 9676 (KY004) using Frida and packetsniffer-mcp?",
	"Design a 4-beat synchronized dance routine for Loona and Boomy",
	"How do I pull the Hello Loona APK from my Android phone with loona_shell?",
	"How do I capture Remote Control moves using Windows Mobile Hotspot?",
];

interface UiMessage extends ChatMessage {
	streaming?: boolean;
}

/** Skill-first chat: system prompt = skill content + personality. */
export default function ChatPage() {
	const { selectedProvider, selectedModel, providers, providerStatus } = useLlm();
	const [messages, setMessages] = useState<UiMessage[]>(() => {
		try {
			const raw = localStorage.getItem(LS_HISTORY);
			const parsed = raw ? (JSON.parse(raw) as UiMessage[]) : [];
			return Array.isArray(parsed) ? parsed.slice(-HISTORY_CAP) : [];
		} catch {
			return [];
		}
	});
	const [input, setInput] = useState("");
	const [personality, setPersonality] = useState("ky004-hacker");
	const [customSystem, setCustomSystem] = useState("");
	const [skillContext, setSkillContext] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const bottomRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const res = await apiFetch<{ skills: { name: string }[] }>("/api/skills");
				const first = res.skills?.find((s) => s.name === "loona-re") ?? res.skills?.[0];
				if (!first || cancelled) return;
				const doc = await apiFetch<{ content: string }>(`/api/skills/${encodeURIComponent(first.name)}`);
				if (!cancelled) setSkillContext(doc.content ?? "");
			} catch {
				// Chat works without the skill preprompt; personalities still apply.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		localStorage.setItem(LS_HISTORY, JSON.stringify(messages.slice(-HISTORY_CAP)));
		bottomRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages]);

	function systemPrompt(): string {
		const p = PERSONALITIES.find((x) => x.id === personality);
		const base = skillContext ? `Bench skill:\n${skillContext}\n\n` : "";
		const extra = personality === "custom" ? customSystem : (p?.system ?? "");
		return `${base}${extra}`;
	}

	async function send(text: string) {
		const content = text.trim();
		if (!content || busy) return;
		if (!selectedProvider || !selectedModel) {
			setError("No provider/model selected. Pick one in Settings first.");
			return;
		}
		setError("");
		const next = [...messages, { role: "user", content } as UiMessage];
		setMessages(next);
		setInput("");
		setBusy(true);
		try {
			// Try streaming first; fall back to the plain completion endpoint.
			const res = await fetch("/api/llm/chat/stream", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					provider: selectedProvider,
					model: selectedModel,
					messages: next.map((m) => ({ role: m.role, content: m.content })),
					system: systemPrompt(),
				}),
			});
			if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let acc = "";
			setMessages([...next, { role: "assistant", content: "", streaming: true }]);
			let streamed = false;
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				for (const line of decoder.decode(value).split("\n")) {
					if (!line.startsWith("data:")) continue;
					const text = line.slice(5).trim();
					if (text === "[DONE]") continue;
					try {
						const chunk = JSON.parse(text);
						const delta: string = chunk.choices?.[0]?.delta?.content ?? chunk.error ?? "";
						if (delta && !chunk.error) {
							streamed = true;
							acc += delta;
							const snapshot = acc;
							setMessages([...next, { role: "assistant", content: snapshot, streaming: true }]);
						}
					} catch {
						// Partial chunk — keep waiting for the rest.
					}
				}
			}
			setMessages([...next, { role: "assistant", content: acc || "(empty reply)" }]);
			if (!streamed) throw new Error("stream unavailable");
		} catch {
			// Fallback: non-streaming completion (works for every provider).
			try {
				const res = await postChat({
					provider: selectedProvider,
					model: selectedModel,
					messages: next.map((m) => ({ role: m.role, content: m.content })),
					system: systemPrompt(),
				});
				setMessages([...next, { role: "assistant", content: res.reply }]);
			} catch (e) {
				setError(e instanceof Error ? e.message : "Chat failed");
				setMessages(next);
			}
		} finally {
			setBusy(false);
		}
	}

	function clear() {
		setMessages([]);
		localStorage.removeItem(LS_HISTORY);
		setError("");
	}

	function exportTxt() {
		const lines = messages.map((m) => `${m.role.toUpperCase()}:\n${m.content}\n`);
		const blob = new Blob([lines.join("\n")], { type: "text/plain" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "loona-ky004-chat.txt";
		a.click();
		URL.revokeObjectURL(url);
	}

	const providerLabel = providers.find((p) => p.id === selectedProvider)?.label ?? selectedProvider;
	const statusDot = providerStatus[selectedProvider] === "detected" ? "bg-emerald-400" : "bg-red-500";

	return (
		<div className="flex h-[calc(100vh-220px)] min-h-[480px] flex-col" data-testid="chat-page">
			{/* Controls bar */}
			<div
				className="mb-2 flex flex-wrap items-center gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-2"
				data-testid="chat-controls"
			>
				<select
					data-testid="personality-select"
					value={personality}
					onChange={(e) => setPersonality(e.target.value)}
					className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200"
					aria-label="Personality"
				>
					{PERSONALITIES.map((p) => (
						<option key={p.id} value={p.id}>
							{p.label}
						</option>
					))}
				</select>
				<span className="flex items-center gap-1.5 text-xs text-zinc-400" data-testid="chat-provider-status">
					<span className={`inline-block h-2 w-2 rounded-full ${statusDot}`} />
					{providerLabel || "no provider"} · {selectedModel || "no model"}
				</span>
				<span className="ml-auto flex gap-2">
					<button
						type="button"
						data-testid="chat-export"
						onClick={exportTxt}
						disabled={messages.length === 0}
						className="rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
					>
						Export
					</button>
					<button
						type="button"
						data-testid="chat-clear"
						onClick={clear}
						disabled={messages.length === 0}
						className="rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
					>
						Clear
					</button>
				</span>
			</div>

			{personality === "custom" && (
				<input
					value={customSystem}
					onChange={(e) => setCustomSystem(e.target.value)}
					placeholder="Custom system prompt…"
					className="mb-2 rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
				/>
			)}

			{/* Messages */}
			<div
				className="flex-1 space-y-2 overflow-y-auto rounded border border-zinc-800 bg-zinc-950/60 p-3"
				data-testid="chat-messages"
			>
				{messages.length === 0 ? (
					<div className="py-6 text-center">
						<p className="text-sm text-zinc-400">Ask the bench anything — bring-up, wiring, or run-control.</p>
						<div className="mx-auto mt-3 grid max-w-lg gap-1" data-testid="example-prompts">
							{EXAMPLE_PROMPTS.map((ex) => (
								<button
									key={ex}
									type="button"
									onClick={() => void send(ex)}
									className="rounded border border-zinc-800 px-2 py-1.5 text-left text-xs text-zinc-300 hover:bg-zinc-800"
								>
									{ex}
								</button>
							))}
						</div>
					</div>
				) : (
					messages.map((m, i) => (
						<div
							key={i}
							className={`max-w-[85%] rounded px-3 py-2 text-sm ${
								m.role === "user" ? "ml-auto bg-amber-500/15 text-amber-100" : "bg-zinc-800/80 text-zinc-200"
							}`}
						>
							<div className="mb-0.5 text-xs uppercase tracking-wide text-zinc-500">{m.role}</div>
							<div className="whitespace-pre-wrap">{m.content}</div>
						</div>
					))
				)}
				<div ref={bottomRef} />
			</div>

			{error && <p className="mt-1 text-xs text-red-300">{error}</p>}

			{/* Input */}
			<form
				className="mt-2 flex gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					void send(input);
				}}
			>
				<input
					data-testid="chat-input"
					value={input}
					onChange={(e) => setInput(e.target.value)}
					placeholder="Message the bench…"
					className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
				/>
				<button
					type="submit"
					data-testid="chat-send"
					disabled={busy || !input.trim()}
					className="rounded bg-amber-500 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-400 disabled:opacity-40"
				>
					{busy ? "…" : "Send"}
				</button>
			</form>
		</div>
	);
}
