import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const script = await readFile(new URL("../../app/public/wp-content/themes/gypsy-tarot/assets/js/weather-forecast.js", import.meta.url), "utf8");
const markdown = await readFile(new URL("../../app/public/wp-content/themes/gypsy-tarot/assets/js/markdown.js", import.meta.url), "utf8");

async function page(askResponse) {
	function element(tagName = "div") {
		return {
			tagName: tagName.toUpperCase(), children: [], attributes: {}, listeners: {}, listenerCounts: {}, dataset: {}, classList: { contains: () => true },
			_text: "",
			get textContent() { return this._text + this.children.map((child) => child.textContent).join(""); },
			set textContent(value) { this._text = String(value); this.children = []; },
			get rows() { return this.children.filter((child) => child.tagName === "TR"); },
			setAttribute(name, value) { this.attributes[name] = value; },
			append(...children) { this.children.push(...children); },
			appendChild(child) { this.children.push(child); },
			replaceChildren() { this.children = []; },
			addEventListener(type, handler) { this.listeners[type] = handler; this.listenerCounts[type] = (this.listenerCounts[type] || 0) + 1; },
		};
	}
	const elements = Object.fromEntries(["weather-status", "weather-forecast", "weather-days", "weather-location", "weather-updated", "weather-summary", "language-toggle", "weather-question-form", "weather-question", "weather-question-submit", "weather-answer"].map((id) => [id, element()]));
	const marker = element();
	marker.dataset.location = "chonburi";
	const result = element();
	const calls = [];
	const document = {
		documentElement: { lang: "en" },
		querySelectorAll: () => [marker],
		querySelector: () => result,
		getElementById: (id) => elements[id],
		createElement: element,
		createElementNS: (_namespace, tagName) => element(tagName),
		createTextNode: (text) => ({ textContent: text }),
	};
	const daily = {
		time: Array.from({ length: 8 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`),
		weather_code: Array(8).fill(0),
		temperature_2m_max: Array(8).fill(30),
		temperature_2m_min: Array(8).fill(20),
		precipitation_probability_max: Array(8).fill(0),
		precipitation_sum: Array(8).fill(0),
	};
	const context = {
		document, URL, Date, Intl, AbortController, console,
		window: { gypsyWeatherConfig: { workerUrl: "https://worker.test/weather" }, location: { href: "https://site.test/" } },
		fetch: async (url, options) => {
			calls.push({ url: String(url), options });
			if (options.method === "POST") return askResponse();
			return { ok: true, json: async () => ({ daily, fetched_at: "2026-12-01T00:00:00Z", summary: "Forecast" }) };
		},
	};
	vm.runInNewContext(markdown, context);
	vm.runInNewContext(script, context);
	await new Promise((resolve) => setImmediate(resolve));
	return { elements, marker, calls };
}

test("weather form sends the question and default map location, then displays the answer", async () => {
	const ui = await page(async () => ({ ok: true, json: async () => ({ answer: "Rain is possible.", fetched_at: "2026-12-01T00:00:00Z" }) }));
	ui.marker.listeners.click();
	await new Promise((resolve) => setImmediate(resolve));
	ui.elements["weather-question"].value = " Will it rain in London? ";
	await ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	const sent = ui.calls.find((call) => call.options.method === "POST");
	assert.equal(sent.url, "https://worker.test/weather/ask");
	assert.deepEqual(JSON.parse(sent.options.body), { location: "chonburi", language: "en", question: "Will it rain in London?" });
	assert.match(ui.elements["weather-answer"].textContent, /Rain is possible/);
	assert.match(ui.elements["weather-answer"].textContent, /Fetched:/);
	assert.equal(ui.elements["weather-question-submit"].disabled, false);
	assert.equal(ui.elements["weather-question-form"].listenerCounts.submit, 1);
});

test("weather answers render Markdown as safe structured content", async () => {
	const response = "### Forecast\n\n**Rain is possible** <img src=x onerror=alert(1)>\n\n- Bring an umbrella\n- Stay dry\n\n| Time | Chance |\n| --- | --- |\n| Tonight | **40%** |";
	const ui = await page(async () => ({ ok: true, json: async () => ({ answer: response, fetched_at: "2026-12-01T00:00:00Z" }) }));
	ui.elements["weather-question"].value = "Rain?";
	await ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	const answer = ui.elements["weather-answer"];
	assert.deepEqual(answer.children.map((child) => child.tagName), ["H4", "P", "UL", "TABLE", "P"]);
	assert.equal(answer.children[0].textContent, "Forecast");
	assert.equal(answer.children[1].children[0].tagName, "STRONG");
	assert.match(answer.children[1].textContent, /<img src=x onerror=alert\(1\)>/);
	assert.deepEqual(answer.children[2].children.map((child) => child.textContent), ["Bring an umbrella", "Stay dry"]);
	const rows = answer.children[3].rows;
	assert.deepEqual(rows.map((row) => row.children.map((cell) => cell.tagName)), [["TH", "TH"], ["TD", "TD"]]);
	assert.equal(rows[1].children[1].textContent, "40%");
	assert.equal(rows[1].children[1].children[0].tagName, "STRONG");
	assert.equal(answer.children[4].className, "weather-answer-updated");
	assert.match(answer.children[4].textContent, /^Fetched:/);
});

test("changing the map location does not cancel an unrelated question", async () => {
	let resolveAnswer;
	const ui = await page(() => new Promise((resolve) => { resolveAnswer = resolve; }));
	ui.elements["weather-question"].value = "Rain?";
	const pending = ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	ui.marker.listeners.click();
	resolveAnswer({ ok: true, json: async () => ({ answer: "London answer", fetched_at: "2026-12-01T00:00:00Z" }) });
	await pending;
	assert.match(ui.elements["weather-answer"].textContent, /London answer/);
	assert.equal(ui.elements["weather-answer"].attributes["aria-busy"], "false");
	assert.equal(ui.elements["weather-question-submit"].disabled, false);
});

test("changing language clears an in-flight answer and ignores its late response", async () => {
	let resolveAnswer;
	const ui = await page(() => new Promise((resolve) => { resolveAnswer = resolve; }));
	ui.elements["weather-question"].value = "Rain in London?";
	const pending = ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	ui.elements["language-toggle"].listeners.click();
	resolveAnswer({ ok: true, json: async () => ({ answer: "Old answer", fetched_at: null }) });
	await pending;
	assert.equal(ui.elements["weather-answer"].textContent, "");
	assert.equal(ui.elements["weather-question-submit"].disabled, false);
});

test("weather question reports site rate limits and permits retrying", async () => {
	const ui = await page(async () => ({ ok: false, status: 429, json: async () => ({ code: "weather_rate_limited" }) }));
	ui.elements["weather-question"].value = "Rain?";
	await ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	assert.match(ui.elements["weather-answer"].textContent, /Too many requests/);
	assert.equal(ui.elements["weather-question-submit"].disabled, false);
});

test("weather question distinguishes Groq rate limits and shows the retry time", async () => {
	const ui = await page(async () => ({ ok: false, status: 429, json: async () => ({ code: "weather_groq_rate_limited", data: { retry_after: 90 } }) }));
	ui.elements["weather-question"].value = "Rain?";
	await ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	assert.match(ui.elements["weather-answer"].textContent, /Groq.*2 minutes/);
	assert.equal(ui.elements["weather-question-submit"].disabled, false);
});

test("weather question handles a Groq rate limit without a retry time", async () => {
	const ui = await page(async () => ({ ok: false, status: 429, json: async () => ({ code: "weather_groq_rate_limited", data: {} }) }));
	ui.elements["weather-question"].value = "Rain?";
	await ui.elements["weather-question-form"].listeners.submit({ preventDefault() {} });
	assert.match(ui.elements["weather-answer"].textContent, /Groq.*try again later/i);
});
