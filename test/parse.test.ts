import { strict as assert } from "node:assert";
import { test } from "node:test";
import { matchUser, parseTitle } from "../src/parse.ts";

const SAT = new Date(2026, 11, 5); // Saturday 2026-12-05

const cases: [string, string, string | undefined, string?][] = [
	// input, title, dueOn, mention
	["Ring Peter i morgen", "Ring Peter", "2026-12-06"],
	["Ring Peter i morgen @mads", "Ring Peter", "2026-12-06", "mads"],
	["@Sofie send tilbud fredag", "send tilbud", "2026-12-11", "Sofie"],
	["Send faktura på mandag", "Send faktura", "2026-12-07"],
	["Møde i dag", "Møde", "2026-12-05"],
	["Opfølgning i overmorgen", "Opfølgning", "2026-12-07"],
	["Plan næste uge", "Plan", "2026-12-07"],
	["Call John tomorrow", "Call John", "2026-12-06"],
	["Call John day after tomorrow", "Call John", "2026-12-07"],
	["Review on friday", "Review", "2026-12-11"],
	["Weekly report saturday", "Weekly report", "2026-12-05"],
	["Llamar a Ana mañana", "Llamar a Ana", "2026-12-06"],
	["Appeler Paul demain", "Appeler Paul", "2026-12-06"],
	["Rendu après-demain", "Rendu", "2026-12-07"],
	["明天给Peter打电话", "给Peter打电话", "2026-12-06"],
	["कल पीटर को फोन करें", "पीटर को फोन करें", "2026-12-06"],
	["Julegave 24.12", "Julegave", "2026-12-24"],
	["Budget 2027-01-15", "Budget", "2027-01-15"],
	["Moms 1/3", "Moms", "2027-03-01"],
	["Ingen dato her", "Ingen dato her", undefined],
	["Mandagsmøde forberedelse", "Mandagsmøde forberedelse", undefined],
	["i morgen", "i morgen", "2026-12-06"],
	["Version 2.0 release", "Version 2.0 release", undefined],
	["Mail til kunde@firma.dk i dag", "Mail til kunde@firma.dk", "2026-12-05"],
];

for (const [input, title, due, mention] of cases) {
	test(input, () => {
		const r = parseTitle(input, SAT);
		assert.equal(r.title, title);
		assert.equal(r.dueOn, due);
		assert.equal(r.mention, mention);
	});
}

test("US month-first slash", () => {
	assert.equal(parseTitle("Taxes 3/1", SAT, true).dueOn, "2027-03-01");
	assert.equal(parseTitle("Taxes 12/24", SAT, true).dueOn, "2026-12-24");
});

const USERS = [
	{ gid: "1", name: "Mads Hansen", email: "mh@firma.dk" },
	{ gid: "2", name: "Mads Jensen", email: "mads.j@firma.dk" },
	{ gid: "3", name: "Sofie Berg", email: "sofie@firma.dk" },
	{ gid: "4", name: "Peter Ørsted" },
];

test("matchUser", () => {
	assert.equal(matchUser("mig", USERS), "me");
	assert.equal(matchUser("sofie", USERS), "3");
	assert.equal(matchUser("Sof", USERS), "3");
	assert.equal(matchUser("mads", USERS), undefined, "ambiguous first name");
	assert.equal(matchUser("madshansen", USERS), "1");
	assert.equal(matchUser("mh", USERS), "1", "email local part");
	assert.equal(matchUser("peter", USERS), "4");
	assert.equal(matchUser("nobody", USERS), undefined);
});
