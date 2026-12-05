// Account section: "Sign in with Asana" / sign out / status. Talks to the plugin via sendToPlugin.
(() => {
	const { streamDeckClient } = SDPIComponents;
	let status = null;
	let waiting = false;

	function render() {
		const t = window.taskCounterI18n.t;
		const el = document.getElementById("auth-status");
		const login = document.getElementById("login");
		const logout = document.getElementById("logout");
		const advanced = document.getElementById("advanced");
		if (!el || !status) return;

		let text;
		if (status.loggedIn) text = status.userName ? t.loggedInAs.replace("{name}", status.userName) : t.loggedIn;
		else if (status.result === "failed") text = t.loginFailed;
		else if (waiting) text = t.loginWaiting;
		else if (status.hasToken) text = t.tokenInUse;
		else text = t.notLoggedIn;
		el.textContent = text;
		el.style.color = status.result === "failed" && !status.loggedIn ? "#EF4444" : "#d0d0d0";

		login.style.display = !status.loggedIn && status.configured ? "" : "none";
		logout.style.display = status.loggedIn ? "" : "none";
		// No OAuth app configured (dev build) or already using a token → show the token field.
		if (!status.configured || (status.hasToken && !status.loggedIn)) advanced.open = true;
	}

	window.addEventListener("DOMContentLoaded", () => {
		document.getElementById("login")?.addEventListener("click", () => {
			waiting = true;
			if (status) status.result = null;
			render();
			streamDeckClient.send("sendToPlugin", { event: "login" });
		});
		document.getElementById("logout")?.addEventListener("click", () => {
			streamDeckClient.send("sendToPlugin", { event: "logout" });
		});

		streamDeckClient.sendToPropertyInspector.subscribe((ev) => {
			if (ev.payload?.event !== "authStatus") return;
			status = ev.payload;
			if (status.loggedIn || status.result === "failed") waiting = false;
			render();
		});
		window.taskCounterI18n.onChange(render);

		streamDeckClient.send("sendToPlugin", { event: "getAuthStatus" });
	});
})();
