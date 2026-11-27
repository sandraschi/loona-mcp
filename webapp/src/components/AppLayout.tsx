import {
	ChevronLeft,
	ChevronRight,
	CircleHelp,
	CircuitBoard,
	Code2,
	Cpu,
	Globe,
	GraduationCap,
	Inbox,
	LayoutDashboard,
	Menu,
	MessageSquare,
	Orbit,
	Play,
	ScrollText,
	Search,
	Settings,
	TerminalSquare,
	Wrench,
	X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useZoom } from "../hooks/useZoom";
import { useBackendStatus } from "../lib/backend";
import HelpModal from "./HelpModal";
import LoggerModal from "./LoggerModal";

const NAV = [
	{ to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
	{ to: "/inbox", label: "Inbox", icon: Inbox },
	{ to: "/devices", label: "LAN & ADB Probe", icon: Cpu },
	{ to: "/run", label: "KY004 Protocol Lab", icon: Play },
	{ to: "/viewer", label: "Boomy Dance Studio", icon: Orbit },
	{ to: "/hardware", label: "Hardware & Pinouts", icon: CircuitBoard },
	{ to: "/tools", label: "Tools", icon: Wrench },
	{ to: "/skills", label: "Skills", icon: GraduationCap },
	{ to: "/chat", label: "AI Chat", icon: MessageSquare },
	{ to: "/api-docs", label: "API Docs", icon: Code2 },
	{ to: "/logs", label: "Logs", icon: ScrollText },
	{ to: "/apps", label: "Apps Hub", icon: Globe, badge: "exp" },
	{ to: "/settings", label: "Settings", icon: Settings },
	{ to: "/help", label: "Help", icon: CircleHelp },
];

const TITLES: Record<string, string> = {
	"/": "Dashboard",
	"/inbox": "Inbox",
	"/devices": "LAN & ADB Probe (KY004)",
	"/run": "KY004 Protocol Lab (9676 mTLS & 0xFF..0x7F)",
	"/viewer": "Loona + Boomy Dance Studio",
	"/hardware": "Hardware & Pinouts (RV1126 / 6-DOF)",
	"/tools": "Tools",
	"/skills": "Skills",
	"/chat": "Skill-First AI Chat",
	"/api-docs": "API Docs",
	"/logs": "Logs",
	"/apps": "Apps Hub",
	"/settings": "Settings (Local & Cloud LLM)",
	"/help": "Help",
};

export default function AppLayout() {
	const [collapsed, setCollapsed] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const [loggerOpen, setLoggerOpen] = useState(false);
	const [helpOpen, setHelpOpen] = useState(false);
	const [query, setQuery] = useState("");
	const { state, health } = useBackendStatus();
	const { percent } = useZoom();
	const location = useLocation();
	const navigate = useNavigate();

	useEffect(() => {
		function onKey(e: KeyboardEvent) {
			const tag = (e.target as HTMLElement)?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
			if (e.ctrlKey && (e.key === "l" || e.key === "L")) {
				e.preventDefault();
				setLoggerOpen((v) => !v);
			} else if (e.ctrlKey && (e.key === "h" || e.key === "H")) {
				e.preventDefault();
				setHelpOpen((v) => !v);
			} else if (e.ctrlKey && (e.key === "k" || e.key === "K")) {
				e.preventDefault();
				document.getElementById("topbar-search")?.focus();
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	function submitSearch(e: React.FormEvent) {
		e.preventDefault();
		navigate(`/tools${query ? `?q=${encodeURIComponent(query)}` : ""}`);
	}

	const dot = state === "ready" ? "bg-emerald-400" : state === "probing" ? "bg-amber-400 animate-pulse" : "bg-red-500";

	return (
		<div className="flex min-h-screen bg-zinc-950 text-zinc-100" data-testid="dashboard">
			{/* Sidebar */}
			<aside
				className={`${collapsed ? "w-16" : "w-60"} hidden shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/60 backdrop-blur md:flex`}
			>
				<div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-3">
					<Cpu size={22} className="shrink-0 text-amber-400" />
					{!collapsed && (
						<div className="min-w-0 flex-1">
							<div className="truncate text-sm font-bold">Loona KY004 Bench</div>
							<div className="text-xs text-zinc-500">v{health?.version ?? "…"}</div>
						</div>
					)}
					<button
						type="button"
						onClick={() => setCollapsed((v) => !v)}
						className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
						aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
						data-testid="sidebar-toggle"
					>
						{collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
					</button>
				</div>
				<nav className="flex-1 overflow-y-auto p-2">
					{NAV.map((item) => {
						const active = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
						const Icon = item.icon;
						return (
							<Link
								key={item.to}
								to={item.to}
								className={`mb-0.5 flex items-center gap-2 rounded px-2 py-2 text-sm ${
									active ? "bg-amber-500/15 text-amber-300" : "text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
								}`}
								title={item.label}
							>
								<Icon size={18} className="shrink-0" />
								{!collapsed && <span className="flex-1 truncate">{item.label}</span>}
								{!collapsed && item.badge && (
									<span className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-400">{item.badge}</span>
								)}
							</Link>
						);
					})}
				</nav>
				<div className="border-t border-zinc-800 p-3 text-xs text-zinc-500">
					{!collapsed && (
						<>
							<div className="mb-1 flex items-center gap-2" data-testid="backend-dot">
								<span className={`inline-block h-2 w-2 rounded-full ${dot}`} />
								<span>
									{state === "ready"
										? "Backend connected"
										: state === "probing"
											? "Connecting…"
											: "Backend unreachable"}
								</span>
							</div>
							<div data-testid="zoom-indicator">Zoom {percent}</div>
						</>
					)}
				</div>
			</aside>

			{/* Mobile drawer */}
			{mobileOpen && (
				<div className="fixed inset-0 z-40 md:hidden">
					<div
						className="absolute inset-0 bg-black/70"
						onClick={() => setMobileOpen(false)}
						onKeyDown={(e) => {
							if (e.key === "Escape") setMobileOpen(false);
						}}
						aria-label="Close menu"
					/>
					<div className="absolute left-0 top-0 h-full w-60 overflow-y-auto border-r border-zinc-800 bg-zinc-900 p-2">
						<button
							type="button"
							onClick={() => setMobileOpen(false)}
							className="mb-2 rounded p-1 text-zinc-400 hover:bg-zinc-800"
							aria-label="Close menu"
						>
							<X size={18} />
						</button>
						{NAV.map((item) => {
							const Icon = item.icon;
							return (
								<Link
									key={item.to}
									to={item.to}
									onClick={() => setMobileOpen(false)}
									className="mb-0.5 flex items-center gap-2 rounded px-2 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
								>
									<Icon size={18} />
									<span>{item.label}</span>
								</Link>
							);
						})}
					</div>
				</div>
			)}

			{/* Main column */}
			<div className="flex min-w-0 flex-1 flex-col">
				<header
					className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-2 backdrop-blur"
					data-testid="topbar"
				>
					<button
						type="button"
						className="rounded p-1 text-zinc-300 hover:bg-zinc-800 md:hidden"
						onClick={() => setMobileOpen(true)}
						aria-label="Open menu"
						data-testid="mobile-menu"
					>
						<Menu size={18} />
					</button>
					<h1 className="truncate text-sm font-semibold" data-testid="topbar-title">
						{TITLES[location.pathname] ?? "Loona KY004 Bench"}
					</h1>
					<div className="flex-1" />
					<form onSubmit={submitSearch} className="hidden items-center sm:flex">
						<div className="relative">
							<Search
								size={14}
								className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-zinc-500"
							/>
							<input
								id="topbar-search"
								data-testid="topbar-search"
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder="Search tools… (Ctrl+K)"
								className="w-48 rounded border border-zinc-800 bg-zinc-950 py-1.5 pl-7 pr-2 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
							/>
						</div>
					</form>
					<button
						type="button"
						data-testid="topbar-logs"
						onClick={() => setLoggerOpen(true)}
						className="rounded p-2 text-zinc-300 hover:bg-zinc-800"
						title="Logs (Ctrl+L)"
						aria-label="Open logs"
					>
						<TerminalSquare size={17} />
					</button>
					<button
						type="button"
						data-testid="topbar-help"
						onClick={() => setHelpOpen(true)}
						className="rounded p-2 text-zinc-300 hover:bg-zinc-800"
						title="Help (Ctrl+H)"
						aria-label="Open help"
					>
						<CircleHelp size={17} />
					</button>
				</header>
				<main className="min-w-0 flex-1 p-4 md:p-6">
					<Outlet />
				</main>
				<footer className="border-t border-zinc-800/70 px-4 py-2 text-xs text-zinc-600">
					loona-mcp · KEYi Tech Loona (KY004) Reverse Engineering &amp; Boomy Choreography Bench · Vienna
				</footer>
			</div>

			<LoggerModal open={loggerOpen} onClose={() => setLoggerOpen(false)} />
			<HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
		</div>
	);
}
