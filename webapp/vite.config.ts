import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), "");
	const apiTarget = env.VITE_API_TARGET || "http://127.0.0.1:11069";
	return {
		plugins: [react()],
		server: {
			allowedHosts: ["goliath"],
			port: 11070,
			strictPort: true,
			host: true,
			proxy: {
				"/api": {
					target: apiTarget,
					changeOrigin: true,
				},
				"/health": {
					target: apiTarget,
					changeOrigin: true,
				},
				"/mcp": {
					target: apiTarget,
					changeOrigin: true,
				},
				"/docs": {
					target: apiTarget,
					changeOrigin: true,
				},
				"/openapi.json": {
					target: apiTarget,
					changeOrigin: true,
				},
				"/redoc": {
					target: apiTarget,
					changeOrigin: true,
				},
			},
		},
	};
});
