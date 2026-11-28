import { useCallback, useEffect, useState } from "react";

const LEVELS = [0.5, 0.6, 0.7, 0.8, 1.0, 1.25, 1.5, 2.0, 3.0];
const LS_KEY = "tauri-zoom";

/** Ctrl+Scroll / Ctrl+plus / Ctrl+0 zoom, persisted to localStorage. */
export function useZoom() {
	const [zoom, setZoom] = useState<number>(() => {
		const saved = Number(localStorage.getItem(LS_KEY) ?? "1");
		return LEVELS.includes(saved) ? saved : 1.0;
	});

	const apply = useCallback((value: number) => {
		const clamped = LEVELS.reduce((prev, curr) => (Math.abs(curr - value) < Math.abs(prev - value) ? curr : prev));
		setZoom(clamped);
		localStorage.setItem(LS_KEY, String(clamped));
		const root = document.getElementById("root");
		if (root) root.style.zoom = String(clamped);
	}, []);

	useEffect(() => {
		apply(zoom);
	}, [apply, zoom]);

	useEffect(() => {
		function onKey(e: KeyboardEvent) {
			if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
			if (e.key === "0") {
				e.preventDefault();
				apply(1.0);
			} else if (e.key === "=" || e.key === "+") {
				e.preventDefault();
				apply(zoom + 0.05);
			} else if (e.key === "-") {
				e.preventDefault();
				apply(zoom - 0.05);
			}
		}
		function onWheel(e: WheelEvent) {
			if (!e.ctrlKey) return;
			e.preventDefault();
			apply(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
		}
		window.addEventListener("keydown", onKey);
		window.addEventListener("wheel", onWheel, { passive: false });
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("wheel", onWheel);
		};
	}, [apply, zoom]);

	return { zoom, setZoom: apply, percent: `${Math.round(zoom * 100)}%` };
}
