/**
 * Smart quick-add titles: pulls a due date and an @mention out of free text.
 *
 *   "Ring Peter i morgen @mads"  →  { title: "Ring Peter", dueOn: <tomorrow>, mention: "mads" }
 *
 * Keywords from all supported languages are always recognised (da, en, zh, hi, es, fr),
 * independent of the UI language. Self-contained (no imports) so it can be unit tested.
 */

export type ParsedTitle = { title: string; dueOn?: string; mention?: string };

/** Relative day keywords → days from today. */
const RELATIVE: Record<string, number> = {
	// da
	"i dag": 0, "idag": 0, "i morgen": 1, "imorgen": 1, "i overmorgen": 2, "overmorgen": 2,
	// en
	"today": 0, "tonight": 0, "tomorrow": 1, "tmrw": 1, "day after tomorrow": 2,
	// es
	"hoy": 0, "mañana": 1, "pasado mañana": 2,
	// fr
	"aujourd'hui": 0, "aujourd’hui": 0, "demain": 1, "après-demain": 2, "apres-demain": 2,
	// hi
	"आज": 0, "कल": 1, "परसों": 2,
	// zh
	"今天": 0, "明天": 1, "后天": 2, "後天": 2,
};

/** "Next week" keywords → next Monday. */
const NEXT_WEEK = [
	"næste uge", "next week", "la próxima semana", "próxima semana", "la semana que viene",
	"la semaine prochaine", "semaine prochaine", "अगले हफ्ते", "अगले सप्ताह", "下周", "下週",
];

/** Weekday names, index 0 = Sunday … 6 = Saturday. */
const WEEKDAYS: string[][] = [
	["søndag", "sunday", "domingo", "dimanche", "रविवार", "周日", "星期日", "星期天"],
	["mandag", "monday", "lunes", "lundi", "सोमवार", "周一", "星期一"],
	["tirsdag", "tuesday", "martes", "mardi", "मंगलवार", "周二", "星期二"],
	["onsdag", "wednesday", "miércoles", "miercoles", "mercredi", "बुधवार", "周三", "星期三"],
	["torsdag", "thursday", "jueves", "jeudi", "गुरुवार", "周四", "星期四"],
	["fredag", "friday", "viernes", "vendredi", "शुक्रवार", "周五", "星期五"],
	["lørdag", "saturday", "sábado", "sabado", "samedi", "शनिवार", "周六", "星期六"],
];

/** Optional filler words before a date keyword ("on friday", "på fredag", "el viernes"). */
const PREFIX = "(?:(?:on|by|på|til|el|le|pour|para|due)\\s+)?";

const isCjk = (s: string) => /[㐀-鿿]/.test(s);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function iso(d: Date): string {
	return d.toLocaleDateString("sv-SE");
}

function addDays(d: Date, n: number): Date {
	const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
	r.setDate(r.getDate() + n);
	return r;
}

/**
 * Find a keyword and remove it from the text. Latin/Devanagari keywords need word boundaries;
 * CJK keywords match anywhere (no spaces in CJK text).
 */
function take(text: string, keyword: string): string | null {
	const kw = escapeRe(keyword).replace(/ /g, "\\s+");
	const re = isCjk(keyword)
		? new RegExp(kw, "u")
		: new RegExp(`(^|\\s)${PREFIX}${kw}(?=$|\\s|[,.!?;:])`, "iu");
	const m = re.exec(text);
	if (!m) return null;
	return (text.slice(0, m.index) + (m[1] ?? "") + " " + text.slice(m.index + m[0].length)).trim();
}

/** Explicit dates: 2026-12-24, 24.12(.2026), 24/12 (12/24 when monthFirst). */
function takeDate(text: string, today: Date, monthFirst: boolean): { text: string; date: Date } | null {
	const isoRe = /(^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?=$|\s|[,.!?;:])/u;
	let m = isoRe.exec(text);
	if (m) {
		const d = new Date(+m[2], +m[3] - 1, +m[4]);
		if (d.getMonth() === +m[3] - 1) return { text: cut(text, m), date: d };
	}
	const dm = /(^|\s)(\d{1,2})([./])(\d{1,2})(?:\3(\d{2,4}))?\.?(?=$|\s|[,!?;:])/u;
	m = dm.exec(text);
	if (m) {
		const slash = m[3] === "/";
		const [day, month] = slash && monthFirst ? [+m[4], +m[2]] : [+m[2], +m[4]];
		let year = m[5] ? +m[5] : today.getFullYear();
		if (year < 100) year += 2000;
		let d = new Date(year, month - 1, day);
		if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
		// No year given and the date already passed → next year.
		if (!m[5] && d < addDays(today, 0)) d = new Date(year + 1, month - 1, day);
		return { text: cut(text, m), date: d };
	}
	return null;
}

function cut(text: string, m: RegExpExecArray): string {
	return (text.slice(0, m.index) + (m[1] ?? "") + " " + text.slice(m.index + m[0].length)).trim();
}

/**
 * @param monthFirst Interpret "a/b" as month/day (US style). Dots are always day.month.
 */
export function parseTitle(input: string, today = new Date(), monthFirst = false): ParsedTitle {
	let text = ` ${input.trim()} `.replace(/\s+/g, " ").trim();
	let due: Date | undefined;

	// @mention (first one wins)
	let mention: string | undefined;
	const mm = /(^|\s)@([\p{L}\p{N}._-]+)/u.exec(text);
	if (mm) {
		mention = mm[2];
		text = cut(text, mm);
	}

	// Longest keywords first so "day after tomorrow" beats "tomorrow".
	const relative = Object.keys(RELATIVE).sort((a, b) => b.length - a.length);
	for (const kw of relative) {
		const rest = take(text, kw);
		if (rest !== null) {
			due = addDays(today, RELATIVE[kw]);
			text = rest;
			break;
		}
	}
	if (!due) {
		for (const kw of [...NEXT_WEEK].sort((a, b) => b.length - a.length)) {
			const rest = take(text, kw);
			if (rest !== null) {
				const toMonday = ((8 - today.getDay()) % 7) || 7;
				due = addDays(today, toMonday);
				text = rest;
				break;
			}
		}
	}
	if (!due) {
		outer: for (let wd = 0; wd < 7; wd++) {
			for (const kw of [...WEEKDAYS[wd]].sort((a, b) => b.length - a.length)) {
				const rest = take(text, kw);
				if (rest !== null) {
					// Same weekday as today → today; otherwise the next one.
					due = addDays(today, (wd - today.getDay() + 7) % 7);
					text = rest;
					break outer;
				}
			}
		}
	}
	if (!due) {
		const d = takeDate(text, today, monthFirst);
		if (d) {
			due = d.date;
			text = d.text;
		}
	}

	const title = text.replace(/\s+/g, " ").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
	return {
		// Never return an empty title: fall back to the original input.
		title: title || input.trim(),
		dueOn: due ? iso(due) : undefined,
		mention,
	};
}

const SELF = new Set(["me", "mig", "moi", "yo", "मैं", "我"]);

/**
 * Resolve an @mention to a user gid: "me" words → "me"; otherwise a unique match on
 * first name, full name (spaces removed), email local part, or first-name prefix.
 * Returns undefined when there is no single clear match.
 */
export function matchUser(
	mention: string,
	users: { gid: string; name: string; email?: string }[],
): string | undefined {
	const q = mention.toLocaleLowerCase();
	if (SELF.has(q)) return "me";
	const norm = (s: string) => s.toLocaleLowerCase().replace(/\s+/g, "");
	const first = (u: { name: string }) => u.name.trim().split(/\s+/)[0]?.toLocaleLowerCase() ?? "";
	const local = (u: { email?: string }) => u.email?.split("@")[0]?.toLocaleLowerCase() ?? "";
	const tiers = [
		users.filter((u) => norm(u.name) === q || local(u) === q),
		users.filter((u) => first(u) === q),
		users.filter((u) => first(u).startsWith(q) || norm(u.name).startsWith(q)),
	];
	for (const hits of tiers) {
		if (hits.length === 1) return hits[0].gid;
		if (hits.length > 1) return undefined; // ambiguous
	}
	return undefined;
}
