import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

function daily() {
	const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
	return {
		time: Array.from({ length: 8 }, (_, i) => new Date(Date.parse(today + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10)),
		weather_code: Array(8).fill(3),
		temperature_2m_max: Array(8).fill(32),
		temperature_2m_min: Array(8).fill(24),
		precipitation_probability_max: Array(8).fill(40),
		precipitation_sum: Array(8).fill(2),
	};
}

function request(path = "/weather?location=northern&language=en") {
	return new Request("https://worker.test" + path);
}

test("weather validates location, language and method", async () => {
	assert.equal((await worker.fetch(request("/weather?location=bad&language=en"), {})).status, 400);
	assert.equal((await worker.fetch(request("/weather?location=bangkok&language=fr"), {})).status, 400);
	assert.equal((await worker.fetch(new Request("https://worker.test/weather", { method: "POST" }), {})).status, 405);
});

test("additional provinces request forecasts at their city coordinates", async (t) => {
	const locations = {
		songkhla: [7.1897, 100.5951],
		ubon: [15.2448, 104.8473],
		nakhonphanom: [17.4108, 104.7784],
		chumphon: [10.493, 99.18],
		tak: [16.8839, 99.1258],
		phitsanulok: [16.8211, 100.2659],
		phuket: [7.8804, 98.3923],
		chonburi: [13.3611, 100.9847],
	};
	const urls = [];
	t.mock.method(globalThis, "fetch", async (url) => {
		urls.push(new URL(url));
		return Response.json({ daily: daily() });
	});
	for (const [location, coordinates] of Object.entries(locations)) {
		const response = await worker.fetch(request(`/weather?location=${location}&language=th`), {});
		assert.equal(response.status, 200);
		assert.equal((await response.json()).location, location);
		const url = urls.pop();
		assert.equal(Number(url.searchParams.get("latitude")), coordinates[0]);
		assert.equal(Number(url.searchParams.get("longitude")), coordinates[1]);
	}
});

test("weather uses real forecast data to ground Groq and caches by location and language", async (t) => {
	const calls = [];
	const cache = new Map();
	const kv = {
		get: async (key, type) => type === "json" ? JSON.parse(cache.get(key) || "null") : cache.get(key),
		put: async (key, value) => { cache.set(key, value); },
	};
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push({ url: String(url), options });
		if (String(url).includes("open-meteo")) return Response.json({ daily: daily() });
		return Response.json({ choices: [{ message: { content: "Cloudy with a chance of rain." } }] });
	});
	const env = { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model", KV: kv };
	const response = await worker.fetch(request(), env);
	const body = await response.json();
	assert.equal(response.status, 200);
	assert.equal(body.daily.time.length, 8);
	assert.equal(body.summary, "Cloudy with a chance of rain.");
	const url = new URL(calls[0].url);
	assert.equal(url.searchParams.get("latitude"), "18.7883");
	assert.equal(url.searchParams.get("forecast_days"), "8");
	assert.equal(url.searchParams.get("timezone"), "Asia/Bangkok");
	const prompt = JSON.parse(calls[1].options.body);
	assert.deepEqual(JSON.parse(prompt.messages[1].content).daily, body.daily);
	assert.match(prompt.messages[0].content, /English/);
	await worker.fetch(request(), env);
	assert.equal(calls.length, 2);
	await worker.fetch(request("/weather?location=northern&language=th"), env);
	assert.equal(calls.length, 4);
});

test("missing Groq summary remains explicit without hiding forecast", async (t) => {
	t.mock.method(globalThis, "fetch", async () => Response.json({ daily: daily() }));
	const response = await worker.fetch(request(), {});
	const body = await response.json();
	assert.equal(response.status, 200);
	assert.equal(body.summary, "");
	assert.equal(body.daily.time.length, 8);
});

test("truncated Groq summaries are not displayed and the next model is tried", async (t) => {
	let attempts = 0;
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("open-meteo")) return Response.json({ daily: daily() });
		attempts++;
		return Response.json({ choices: [{ finish_reason: attempts === 1 ? "length" : "stop", message: { content: attempts === 1 ? "Incomplete" : "Clear skies." } }] });
	});
	const response = await worker.fetch(request(), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second" });
	assert.equal((await response.json()).summary, "Clear skies.");
	assert.equal(attempts, 2);
});

test("incomplete or failed weather provider does not return a forecast", async (t) => {
	const incomplete = daily();
	incomplete.time[3] = incomplete.time[2];
	t.mock.method(globalThis, "fetch", async () => Response.json({ daily: incomplete }));
	const response = await worker.fetch(request(), {});
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_unavailable");
});
