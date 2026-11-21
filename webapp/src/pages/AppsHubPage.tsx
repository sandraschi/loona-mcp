/**
 * Apps Hub — EXPERIMENTAL stub.
 *
 * Fleet rule: ship the stub labeled Experimental and file a follow-up instead
 * of dropping real pages to "finish faster". Full dynamic fleet discovery
 * (GET /api/fleet/apps filtered against the WEBAPP_PORTS.md registry) is the
 * follow-up; the bench pages above were not cut to make room for it.
 */
export default function AppsHubPage() {
	return (
		<div className="max-w-2xl space-y-4" data-testid="apps-hub-page">
			<div
				className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/40 p-6"
				data-testid="apps-hub-experimental"
			>
				<div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">Experimental</div>
				<h2 className="mt-1 text-lg font-bold text-zinc-100">Fleet Apps Hub</h2>
				<p className="mt-2 text-sm text-zinc-400">
					This slot will discover every active fleet webapp (dynamic fleet discovery filtered against the port registry,
					unknown apps relegated to an Experimental section). The discovery helper is not vendored yet, so this page
					stays an honest stub.
				</p>
				<p className="mt-2 font-mono text-xs text-zinc-500">
					Follow-up: vendor the fleet discovery helper, add GET /api/fleet/apps, filter against
					mcp-central-docs/operations/WEBAPP_PORTS.md.
				</p>
			</div>
		</div>
	);
}
