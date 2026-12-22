// Synthetic keys never get thread IDs and cannot be opened as chats.
export function examples(now) {
	return [
		["INPUT", "Choose a plan"],
		["ALLOW", "Approve edit"],
		["FAILED", "Build failed"],
	].map(([state, name], slot) => ({
		type: "sample",
		slot,
		flash: state,
		t: { state, name, projectName: "DEMO", machine: "Local", badge: "L", time: now, children: [] },
	}));
}

export function previewAllowed(board, until, now) {
	return (
		now < until &&
		board.page.kind === "home" &&
		!board.page.offset &&
		!board.host &&
		!Object.keys(board.filters).length &&
		!board.view.keys.some((k) => k?.flash)
	);
}
