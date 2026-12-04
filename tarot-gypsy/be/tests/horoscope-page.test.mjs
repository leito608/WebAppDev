import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const script = await readFile(new URL("../../app/public/wp-content/themes/gypsy-tarot/assets/js/daily-horoscope.js", import.meta.url), "utf8");

async function runPage(renderedDate, workerDate = "2026-12-04", saveOk = true, href = "https://site.test/daily-horoscope/") {
	const requests = [];
	const content = { hidden: false };
	const date = { hidden: false };
	let status;
	let replacement;
	const main = {
		dataset: { horoscopeDate: renderedDate },
		querySelector: (selector) => selector === ".horo-content" ? content : date,
		appendChild: (element) => { status = element; },
	};
	class FixedDate extends Date {
		static now() { return Date.parse("2026-12-03T17:00:00Z"); }
	}
	const context = {
		Date: FixedDate,
		URL,
		URLSearchParams,
		console: { error() {} },
		document: {
			querySelector: () => main,
			createElement: () => ({ setAttribute() {} }),
		},
		window: {
			gypsyHoroConfig: { workerUrl: "https://worker.test/horoscope", ajaxUrl: "/admin-ajax.php" },
			location: { href, replace: (url) => { replacement = url; } },
		},
		fetch: async (url, options) => {
			requests.push({ url, options });
			if (url.startsWith("https://worker.test")) {
				return { ok: true, json: async () => ({ date: workerDate, days: {} }) };
			}
			return { ok: saveOk, status: 403, json: async () => ({ success: saveOk }) };
		},
	};
	vm.runInNewContext(script, context);
	await new Promise((resolve) => setImmediate(resolve));
	return { requests, content, date, status, replacement };
}

test("today's result does not call the worker", async () => {
	const result = await runPage("2026-12-04");
	assert.equal(result.requests.length, 0);
	assert.equal(result.content.hidden, false);
});

test("missing result requests and saves today's worker response", async () => {
	const result = await runPage("");
	assert.equal(result.requests.length, 2);
	assert.equal(result.requests[1].options.body.get("action"), "gypsy_tarot_save_horoscope");
	assert.equal(JSON.parse(result.requests[1].options.body.get("payload")).date, "2026-12-04");
	assert.match(result.replacement, /horo_refresh=/);
});

test("stale cached result is hidden and refreshed with a cache-busting URL", async () => {
	const result = await runPage("2026-12-03");
	assert.equal(result.requests.length, 0);
	assert.equal(result.content.hidden, true);
	assert.equal(result.date.hidden, true);
	const url = new URL(result.replacement);
	assert.equal(url.searchParams.get("horo_refresh_date"), "2026-12-04");
	assert.ok(url.searchParams.get("horo_refresh"));
});

test("still-stale cached result reports failure without a refresh loop", async () => {
	const result = await runPage("2026-12-03", "2026-12-04", true, "https://site.test/daily-horoscope/?horo_refresh_date=2026-12-04");
	assert.equal(result.requests.length, 0);
	assert.equal(result.content.hidden, true);
	assert.match(result.status.textContent, /ยังไม่พร้อม/);
	assert.equal(result.replacement, undefined);
});

test("missing result rejects a worker response for yesterday", async () => {
	const result = await runPage("", "2026-12-03");
	assert.equal(result.requests.length, 1);
	assert.match(result.status.textContent, /ยังไม่พร้อม/);
	assert.equal(result.replacement, undefined);
});

test("a failed save does not reload and reports unavailability", async () => {
	const result = await runPage("", "2026-12-04", false);
	assert.equal(result.requests.length, 2);
	assert.match(result.status.textContent, /ยังไม่พร้อม/);
	assert.equal(result.replacement, undefined);
});
