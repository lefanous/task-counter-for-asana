// Builds Marketplace images (1920x960) from the plugin's real key renderers.
// Run: npm run images  (needs rsvg-convert, e.g. `brew install librsvg`)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = path.dirname(new URL(import.meta.url).pathname);
const tmp = process.env.TMPDIR ?? "/tmp";
const out = process.argv[2];
const { keyImage, taskImage, feedbackImage } = await import(path.join(dir, ".shared.mjs"));

const W = 1920;
const H = 960;
const BG = "#141414";
const TEXT = "#f2f2f2";
const MUTED = "#9a9a9a";
const LINE = "#5a5a5a";
const FONT = `font-family="Helvetica Neue, Helvetica, Arial"`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
let uid = 0;

/** Inline a key's data-URI SVG at x,y,size with rounded corners. */
function key(uri, x, y, size, radius = 14) {
	const svg = decodeURIComponent(uri.split(",")[1]);
	const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
	const id = `k${uid++}`;
	return `<defs><clipPath id="${id}"><rect width="144" height="144" rx="${(radius * 144) / size}"/></clipPath></defs>
<g transform="translate(${x} ${y}) scale(${size / 144})"><g clip-path="url(#${id})">${inner}</g></g>`;
}

const blank = (x, y, s, r = 14) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${r}" fill="#0a0a0a"/>`;

/** Plain text block; lines split on \n. */
function text(x, y, str, { size = 30, color = TEXT, weight = 400, lh = 1.35, anchor = "start" } = {}) {
	return str
		.split("\n")
		.map(
			(l, i) =>
				`<text x="${x}" y="${y + i * size * lh}" text-anchor="${anchor}" ${FONT} font-size="${size}" font-weight="${weight}" fill="${color}">${esc(l)}</text>`,
		)
		.join("");
}

/** 15-key Stream Deck, keys given row by row (null = unused key). Returns svg + key positions. */
function device(x, y, keys, k = 150, gap = 22) {
	const pad = 40;
	const w = 5 * k + 4 * gap + 2 * pad;
	const h = 3 * k + 2 * gap + 2 * pad;
	const id = `d${uid++}`;
	let s = `
<defs>
	<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color="#2a2a2b"/><stop offset="1" stop-color="#1b1b1c"/>
	</linearGradient>
	<filter id="${id}s" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="18"/></filter>
</defs>
<rect x="${x + 6}" y="${y + 26}" width="${w - 12}" height="${h}" rx="34" fill="#000" opacity=".55" filter="url(#${id}s)"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="34" fill="url(#${id})"/>
<rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" rx="33" fill="none" stroke="#3a3a3b" stroke-width="1.5"/>`;
	const pos = [];
	keys.forEach((uri, i) => {
		const kx = x + pad + (i % 5) * (k + gap);
		const ky = y + pad + Math.floor(i / 5) * (k + gap);
		pos.push({ x: kx, y: ky, s: k });
		s += uri ? key(uri, kx, ky, k) : blank(kx, ky, k);
	});
	return { svg: s, pos, w, h };
}

/** Manual-style callout: starts under the key, drops down, then runs right to the label. */
function callout(p, lx, ly, title, note) {
	const cx = p.x + p.s / 2;
	const top = p.y + p.s + 10;
	const elbowY = ly - 9;
	return `
<circle cx="${cx}" cy="${top}" r="5" fill="${TEXT}"/>
<polyline points="${cx},${top} ${cx},${elbowY} ${lx - 16},${elbowY}" fill="none" stroke="${LINE}" stroke-width="2"/>
${text(lx, ly, title, { size: 28, weight: 700 })}
${note ? text(lx, ly + 36, note, { size: 24, color: MUTED }) : ""}`;
}

const footer = () =>
	text(60, H - 40, "Not affiliated with Asana, Inc.", { size: 18, color: "#555" }) +
	text(W - 60, H - 40, "Task Counter for Asana", { size: 18, color: "#555", anchor: "end" });

function render(name, body) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${BG}"/>${body}${footer()}</svg>`;
	const svgPath = path.join(tmp, `taskcounter-${name}.svg`);
	fs.writeFileSync(svgPath, svg);
	execFileSync("rsvg-convert", ["-w", String(W), "-h", String(H), svgPath, "-o", path.join(out, `${name}.png`)]);
}

// ---- keys (English, realistic data) ----
const K = {
	today: keyImage({ value: "7", label: "Today", sub: "2 overdue", alert: true }),
	next: taskImage({ title: "Review launch video edit", due: "Today", position: "1/7" }),
	nextOverdue: taskImage({ title: "Send March invoice", due: "Overdue", overdue: true, position: "1/3" }),
	nextAfter: taskImage({ title: "Draft sprint goals", due: "Tomorrow", position: "1/6" }),
	toReview: keyImage({ value: "9", label: "To review", sub: "+2 new", highlight: true }),
	reviewPlain: keyImage({ value: "9", label: "To review" }),
	bugs: keyImage({ value: "12", label: "Bugs", alert: true }),
	shipped: keyImage({ value: "4", label: "Shipped" }),
	ideas: keyImage({ value: "6", label: "Ideas" }),
	add: keyImage({ value: "+", label: "New task" }),
	addBug: keyImage({ value: "+", label: "New bug" }),
	ok: feedbackImage("ok"),
};

// 00 — Thumbnail: big device cropped by the right edge, one plain line.
{
	const d = device(820, 150, [K.today, K.next, K.toReview, K.bugs, K.add, K.shipped, K.nextOverdue, K.ideas, null, K.addBug, null, null, null, null, null], 176, 26);
	render(
		"00-thumbnail",
		text(110, 420, "Task Counter\nfor Asana", { size: 76, weight: 700, lh: 1.1 }) +
			text(110, 600, "Due dates, your next task and\nboard columns, live on Stream Deck.", { size: 32, color: MUTED }) +
			d.svg,
	);
}

// 01 — What each key does, as labelled callouts (rightmost key gets the top label, so lines never cross).
{
	const d = device(110, 230, [K.today, K.next, K.toReview, K.add, null, null, null, null, null, null, null, null, null, null, null]);
	const [a, b, c, e] = d.pos;
	render(
		"01-overview",
		text(110, 140, "Four keys, each doing one thing", { size: 52, weight: 700 }) +
			d.svg +
			callout(e, 1100, 470, "Quick add", "Type a title, the task is created.") +
			callout(c, 1100, 570, "Column counter", "Open tasks in a column, e.g. To review.") +
			callout(b, 1100, 670, "Next task", "Press to open it, hold to mark it done.") +
			callout(a, 1100, 770, "My tasks today", "Due today. Turns red when something is overdue."),
	);
}

// 02 — Next task: three frames, plain captions.
{
	const s = 270;
	const y = 330;
	const xs = [760, 1110, 1460];
	render(
		"02-next-task",
		text(110, 360, "Hold the key\nto finish a task", { size: 64, weight: 700, lh: 1.12 }) +
			text(110, 530, "It shows your next task by due date.\nA short press opens it in Asana.\nHold for half a second to complete it,\nand the following task takes its place.", {
				size: 30,
				color: MUTED,
			}) +
			key(K.next, xs[0], y, s, 22) +
			key(K.ok, xs[1], y, s, 22) +
			key(K.nextAfter, xs[2], y, s, 22) +
			text(xs[0], y + s + 50, "Hold 0.6 s", { size: 26, color: MUTED }) +
			text(xs[1], y + s + 50, "Completed", { size: 26, color: MUTED }) +
			text(xs[2], y + s + 50, "Next one up", { size: 26, color: MUTED }),
	);
}

// 03 — Column counter: three states as a list.
{
	const rows = [
		[K.toReview, "New tasks since you last looked", "Press the key to clear the +2."],
		[K.bugs, "Over your limit", "Set a number, e.g. 10 bugs. Above it the key turns red."],
		[K.shipped, "Just the count", "Hold the key to open the project board."],
	];
	const s = 190;
	render(
		"03-column-counter",
		text(110, 330, "Keep an eye on\na board column", { size: 64, weight: 700, lh: 1.12 }) +
			text(110, 500, "Pick a project and a column.\nThe key shows how many open\ntasks are in it, every minute.", { size: 30, color: MUTED }) +
			rows
				.map(([uri, t, n], i) => {
					const y = 110 + i * 240;
					return key(uri, 900, y, s, 18) + text(1140, y + 82, t, { size: 32, weight: 700 }) + text(1140, y + 126, n, { size: 26, color: MUTED });
				})
				.join(""),
	);
}

// 04 — Quick add: native-looking macOS dialog, then the key confirms.
{
	const x = 110;
	const y = 330;
	const dlg = `
<filter id="qs" x="-10%" y="-10%" width="120%" height="140%"><feGaussianBlur stdDeviation="20"/></filter>
<rect x="${x + 10}" y="${y + 30}" width="720" height="330" rx="14" fill="#000" opacity=".6" filter="url(#qs)"/>
<rect x="${x}" y="${y}" width="720" height="330" rx="14" fill="#2c2c2e"/>
<rect x="${x + .5}" y="${y + .5}" width="719" height="329" rx="13.5" fill="none" stroke="#48484a"/>
<rect x="${x + 36}" y="${y + 40}" width="64" height="64" rx="15" fill="#14B8A6"/>
<path d="M${x + 68} ${y + 56}v32M${x + 52} ${y + 72}h32" stroke="#0b2b28" stroke-width="7" stroke-linecap="round"/>
${text(x + 124, y + 64, "New Asana task", { size: 24, weight: 700 })}
${text(x + 124, y + 98, "Task title:", { size: 22, color: "#d0d0d0" })}
<rect x="${x + 124}" y="${y + 124}" width="560" height="52" rx="7" fill="#1c1c1e" stroke="#2f7cf6" stroke-width="3"/>
${text(x + 140, y + 160, "Draft newsletter friday @emma", { size: 26 })}
<rect x="${x + 404}" y="${y + 248}" width="128" height="44" rx="8" fill="#48484a"/>
${text(x + 468, y + 278, "Cancel", { size: 22, anchor: "middle" })}
<rect x="${x + 556}" y="${y + 248}" width="128" height="44" rx="8" fill="#2f7cf6"/>
${text(x + 620, y + 278, "Create", { size: 22, weight: 700, anchor: "middle" })}`;
	render(
		"04-quick-add",
		text(110, 170, "Add a task without leaving what you're doing", { size: 52, weight: 700 }) +
			dlg +
			key(K.ok, 1040, 345, 230, 20) +
			text(1310, 410, "Draft newsletter", { size: 34, weight: 700 }) +
			text(1310, 460, "Due Friday\nAssigned to Emma Larsen", { size: 28, color: MUTED }) +
			text(110, 790, "Words like tomorrow, friday, next week or 24.12 set the due date. @name assigns it.", {
				size: 26,
				color: MUTED,
			}),
	);
}

// 05 — Settings panel as it really looks.
{
	const px = 900;
	const py = 150;
	const pw = 900;
	const row = (i, label, control) => {
		const y = py + 70 + i * 78;
		return text(px + 40, y + 34, label, { size: 24, color: "#c8c8c8" }) + control(px + 290, y);
	};
	const select = (v) => (x, y) =>
		`<rect x="${x}" y="${y + 6}" width="560" height="46" rx="6" fill="#3d3d3d"/>${text(x + 16, y + 38, v, { size: 24 })}<path d="M${x + 530} ${y + 24}l8 9 8-9" fill="none" stroke="#c8c8c8" stroke-width="2.5"/>`;
	const status = (v) => (x, y) => text(x, y + 38, v, { size: 24 });
	const button = (v) => (x, y) => `<rect x="${x}" y="${y + 6}" width="160" height="46" rx="6" fill="#3d3d3d"/>${text(x + 80, y + 38, v, { size: 22, anchor: "middle" })}`;
	const panel = `
<rect x="${px}" y="${py}" width="${pw}" height="620" rx="12" fill="#2d2d2d"/>
<rect x="${px}" y="${py}" width="${pw}" height="56" rx="12" fill="#262626"/>
<rect x="${px}" y="${py + 40}" width="${pw}" height="16" fill="#262626"/>
${text(px + 40, py + 37, "Next task", { size: 22, weight: 700, color: "#e0e0e0" })}
${row(0, "Language", select("English"))}
${row(1, "Account", status("Signed in as Alex Morgan"))}
${row(2, "", button("Sign out"))}
${row(3, "Workspace", select("Brightline Studio"))}
${row(4, "Show", select("All my tasks"))}
${text(px + 40, py + 520, "Shows your next task (earliest due date first).", { size: 20, color: MUTED })}
${text(px + 40, py + 550, "Press: open it. Hold: mark it complete.", { size: 20, color: MUTED })}`;
	render(
		"05-settings",
		text(110, 330, "Sign in with Asana,\nonce", { size: 64, weight: 700, lh: 1.12 }) +
			text(110, 500, "No tokens to copy. Every key uses the\nsame account and it renews by itself.\n\nEnglish, Dansk, Español, Français,\n中文 and हिन्दी.\n\nFree and open source (MIT).", {
				size: 30,
				color: MUTED,
			}) +
			panel,
	);
}

console.log("ok");
