import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const script = await readFile(new URL("../../app/public/wp-content/themes/gypsy-tarot/assets/js/weather-forecast.js", import.meta.url), "utf8");

async function render(codes) {
	function element() {
		return {
			children: [], attributes: {}, dataset: {}, classList: { contains: () => false },
			setAttribute(name, value) { this.attributes[name] = value; },
			append(...children) { this.children.push(...children); },
			appendChild(child) { this.children.push(child); },
			replaceChildren() { this.children = []; },
			addEventListener() {},
		};
	}
	const elements = Object.fromEntries(["weather-status", "weather-forecast", "weather-days", "weather-location", "weather-updated", "weather-summary", "language-toggle", "weather-question-form", "weather-question", "weather-question-submit", "weather-answer"].map((id) => [id, element()]));
	const result = element();
	const document = {
		documentElement: { lang: "en" },
		querySelectorAll: () => [],
		querySelector: () => result,
		getElementById: (id) => elements[id],
		createElement: element,
		createElementNS: element,
	};
	const daily = {
		time: Array.from({ length: 8 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`),
		weather_code: codes,
		temperature_2m_max: Array(8).fill(30),
		temperature_2m_min: Array(8).fill(20),
		precipitation_probability_max: Array(8).fill(0),
		precipitation_sum: Array(8).fill(0),
	};
	vm.runInNewContext(script, {
		document, URL, Date, Intl, AbortController, console,
		window: { gypsyWeatherConfig: { workerUrl: "https://worker.test/weather" }, location: { href: "https://site.test/" } },
		fetch: async () => ({ ok: true, json: async () => ({ daily, fetched_at: "2026-12-01T00:00:00Z", summary: "Forecast" }) }),
	});
	await new Promise((resolve) => setImmediate(resolve));
	return elements["weather-days"].children.map((card) => ({
		icon: card.children[1].children[0].attributes.href,
		hidden: card.children[1].attributes["aria-hidden"],
		description: card.children[2].textContent,
	}));
}

test("daily weather icons match their conditions and retain text labels", async () => {
	const cards = await render([0, 1, 3, 45, 51, 61, 71, 80]);
	assert.deepEqual(cards.map((card) => card.icon), ["#weather-icon-clear", "#weather-icon-partly-cloudy", "#weather-icon-cloudy", "#weather-icon-fog", "#weather-icon-drizzle", "#weather-icon-rain", "#weather-icon-snow", "#weather-icon-showers"]);
	assert.deepEqual(cards.map((card) => card.description), ["Clear", "Partly cloudy", "Cloudy", "Fog", "Drizzle", "Rain", "Snow", "Rain showers"]);
	assert.ok(cards.every((card) => card.hidden === "true"));
});

test("snow showers, thunderstorms and unknown codes get matching graphics", async () => {
	const cards = await render([85, 95, 999, -1, 2, 48, 67, 99]);
	assert.deepEqual(cards.map((card) => card.icon), ["#weather-icon-snow-showers", "#weather-icon-storm", "#weather-icon-unknown", "#weather-icon-unknown", "#weather-icon-partly-cloudy", "#weather-icon-fog", "#weather-icon-rain", "#weather-icon-storm"]);
	assert.equal(cards[2].description, "Conditions unavailable");
});
