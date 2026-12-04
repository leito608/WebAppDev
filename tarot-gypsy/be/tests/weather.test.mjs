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

function ask(body) {
	return new Request("https://worker.test/weather/ask", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ location: "bangkok", ...body }),
	});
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

test("weather questions validate input and require Groq configuration", async () => {
	for (const body of [
		{ location: "invalid", language: "en", question: "Rain?" },
		{ language: "fr", question: "Rain?" },
		{ language: "en", question: "  " },
		{ language: "en", question: "x".repeat(601) },
	]) {
		assert.equal((await worker.fetch(ask(body), {})).status, 400);
	}
	assert.equal((await worker.fetch(ask({ language: "en", question: "Rain?" }), {})).status, 503);
	assert.equal((await worker.fetch(request("/weather/ask"), {})).status, 405);
	assert.equal((await worker.fetch(new Request("https://worker.test/weather/ask", { method: "POST", body: "bad json" }), {})).status, 400);
});

function worldwideForecast(timezone) {
	const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
	const value = (type) => parts.find((p) => p.type === type).value;
	const today = `${value("year")}-${value("month")}-${value("day")}`;
	return {
		timezone,
		current: { time: `${today}T12:00`, temperature_2m: 20, apparent_temperature: 19, precipitation: 0, weather_code: 3, wind_speed_10m: 4 },
		hourly: { time: Array.from({ length: 192 }, (_, i) => `${new Date(Date.parse(today + "T00:00:00Z") + Math.floor(i / 24) * 86400000).toISOString().slice(0, 10)}T${String(i % 24).padStart(2, "0")}:00`), temperature_2m: Array(192).fill(20), precipitation_probability: Array.from({ length: 192 }, (_, i) => i % 101), precipitation: Array(192).fill(0), weather_code: Array(192).fill(3), wind_speed_10m: Array(192).fill(4) },
		daily: { ...daily(), time: Array.from({ length: 8 }, (_, i) => new Date(Date.parse(today + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10)) },
	};
}

function groq(content, finish_reason = "stop") {
	return Response.json({ choices: [{ finish_reason, message: { content } }] });
}

test("weather questions resolve a city worldwide and ground Groq in its local forecast", async (t) => {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push({ url: String(url), options });
		if (String(url).includes("/v1/get")) return Response.json({ id: 1850147, name: "โตเกียว", admin1: "จังหวัดโตเกียว", country: "ญี่ปุ่น" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1850147, name: "Tokyo", admin1: "Tokyo", country: "Japan", country_code: "JP", latitude: 35.6895, longitude: 139.6917, population: 9000000 }] });
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Tokyo"));
		if (JSON.parse(options.body).response_format) return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Tokyo", country_code: "JP", admin1: "" }] }));
		return groq("พรุ่งนี้อาจมีฝนที่ [LOCATION_1]");
	});
	const response = await worker.fetch(ask({ language: "th", question: " พรุ่งนี้โตเกียวฝนจะตกไหม " }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	const result = await response.json();
	assert.equal(response.status, 200);
	assert.equal(result.answer, "พรุ่งนี้อาจมีฝนที่ โตเกียว, จังหวัดโตเกียว, ญี่ปุ่น");
	assert.ok(!Number.isNaN(Date.parse(result.fetched_at)));
	assert.equal(new URL(calls[4].url).searchParams.get("latitude"), "35.6895");
	assert.equal(new URL(calls[4].url).searchParams.get("timezone"), "auto");
	const prompt = JSON.parse(calls[5].options.body);
	const supplied = JSON.parse(prompt.messages[1].content);
	assert.equal(supplied.forecasts[0].timezone, "Asia/Tokyo");
	const hourly = supplied.forecasts[0].hourly;
	const originalHourly = worldwideForecast("Asia/Tokyo").hourly;
	assert.equal(hourly.length, 8);
	assert.deepEqual(hourly.flatMap((day) => day.time.map((time) => `${day.date}T${time}`)), originalHourly.time);
	assert.deepEqual(hourly.flatMap((day) => day.precipitation_probability), originalHourly.precipitation_probability);
	assert.equal(supplied.forecasts[0].location, "[LOCATION_1]");
	assert.equal(supplied.question, "พรุ่งนี้โตเกียวฝนจะตกไหม");
	assert.equal(supplied.fetched_at, result.fetched_at);
	assert.match(prompt.messages[0].content, /Thai/);
	assert.match(prompt.messages[0].content, /Do not invent observations/);
});

test("Thai district questions use the district in the named province rather than the selected map location", async (t) => {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push({ url: String(url), options });
		if (String(url).includes("/v1/get")) return Response.json({ id: 1611324, name: "จะนะ", admin1: "จังหวัดสงขลา", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [
			{ name: "Chana", country: "Thailand", country_code: "TH", admin1: "Other", latitude: 10, longitude: 100 },
			{ id: 1611324, name: "Chana", country: "Thailand", country_code: "TH", admin1: "Songkhla", latitude: 6.91542, longitude: 100.74039 },
		] });
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		if (JSON.parse(options.body).response_format) return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Chana", country_code: "TH", admin1: "Songkhla" }] }));
		return groq("ฝนอาจตกบริเวณ [LOCATION_1]");
	});
	const result = await (await worker.fetch(ask({ location: "phuket", language: "th", question: "คืนนี้ อ จะนะ สงขลาฝนจะตกไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" })).json();
	assert.match(result.answer, /จะนะ/);
	const extraction = JSON.parse(calls[0].options.body);
	assert.match(extraction.messages[0].content, /districts.*landmarks/);
	const geocode = new URL(calls[2].url);
	assert.equal(geocode.searchParams.get("name"), "Chana");
	assert.equal(geocode.searchParams.get("countryCode"), "TH");
	assert.equal(new URL(calls[3].url).searchParams.get("id"), "1611324");
	const forecast = new URL(calls[4].url);
	assert.equal(forecast.searchParams.get("latitude"), "6.91542");
	assert.equal(forecast.searchParams.get("longitude"), "100.74039");
	const prompt = JSON.parse(calls[5].options.body);
	assert.equal(JSON.parse(prompt.messages[1].content).forecasts[0].location, "[LOCATION_1]");
	assert.match(prompt.messages[0].content, /point, not an entire district/);
	assert.equal(result.answer, "ฝนอาจตกบริเวณ จะนะ, จังหวัดสงขลา, ไทย");
});

test("a review corrects a province-only extraction to the district in the question", async (t) => {
	let forecastUrl;
	const models = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1611324, name: "จะนะ", admin1: "จังหวัดสงขลา", country: "ไทย" });
		if (String(url).includes("geocoding-api")) {
			assert.equal(new URL(url).searchParams.get("name"), "Chana");
			return Response.json({ results: [{ id: 1611324, name: "Chana", country: "Thailand", country_code: "TH", admin1: "Songkhla", latitude: 6.91542, longitude: 100.74039 }] });
		}
		if (String(url).includes("api.open-meteo")) {
			forecastUrl = new URL(url);
			return Response.json(worldwideForecast("Asia/Bangkok"));
		}
		const prompt = JSON.parse(options.body);
		if (!prompt.response_format) return groq("ฝนอาจตกบริเวณ [LOCATION_1]");
		models.push(prompt.model);
		if (prompt.messages[0].content.startsWith("Decide which locations")) return groq(JSON.stringify({ indices: [0] }));
		if (prompt.messages[0].content.includes("Review the proposed extraction")) {
			assert.equal(JSON.parse(prompt.messages[1].content).proposed.places[0].name, "Songkhla");
			assert.ok(JSON.parse(prompt.messages[1].content).words.includes("จะนะ"));
			return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [
				{ name: "Chana", original_name: "จะนะ", country_code: "TH", admin1: "Songkhla" },
				{ name: "Songkhla", original_name: "สงขลา", country_code: "TH", admin1: "" },
			] }));
		}
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Songkhla", original_name: "สงขลา", country_code: "TH", admin1: "Songkhla" }] }));
	});
	const response = await worker.fetch(ask({ location: "phuket", language: "th", question: "คืนนี้ที่จะนะ สงขลา ฝนตกไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second" });
	const result = await response.json();
	assert.equal(response.status, 200);
	assert.match(result.answer, /จะนะ, จังหวัดสงขลา/);
	assert.deepEqual(models, ["first", "second", "first"]);
	assert.equal(forecastUrl.searchParams.get("latitude"), "6.91542");
	assert.equal(forecastUrl.searchParams.get("longitude"), "100.74039");
});

test("separately compared district and province both receive forecasts", async (t) => {
	const forecastLatitudes = [];
	const places = [
		{ name: "Chana", original_name: "จะนะ", country_code: "TH", admin1: "Songkhla" },
		{ name: "Songkhla", original_name: "สงขลา", country_code: "TH", admin1: "" },
	];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) {
			const id = Number(new URL(url).searchParams.get("id"));
			return Response.json({ id, name: id === 1 ? "จะนะ" : "สงขลา", country: "ไทย" });
		}
		if (String(url).includes("geocoding-api")) {
			const isDistrict = new URL(url).searchParams.get("name") === "Chana";
			return Response.json({ results: [{ id: isDistrict ? 1 : 2, name: isDistrict ? "Chana" : "Songkhla", admin1: "Songkhla", country: "Thailand", country_code: "TH", latitude: isDistrict ? 6.91 : 7.19, longitude: 100.7 }] });
		}
		if (String(url).includes("api.open-meteo")) {
			forecastLatitudes.push(new URL(url).searchParams.get("latitude"));
			return Response.json(worldwideForecast("Asia/Bangkok"));
		}
		const prompt = JSON.parse(options.body);
		if (!prompt.response_format) return groq("เปรียบเทียบ [LOCATION_1] กับ [LOCATION_2]");
		if (prompt.messages[0].content.startsWith("Decide which locations")) return groq(JSON.stringify({ indices: [0, 1] }));
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places }));
	});
	const response = await worker.fetch(ask({ language: "th", question: "เปรียบเทียบฝนที่ จะนะ กับ สงขลา" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	assert.equal(response.status, 200);
	assert.match((await response.json()).answer, /จะนะ.*สงขลา/);
	assert.deepEqual(forecastLatitudes, ["6.91", "7.19"]);
});

test("a Thai source name conflicting with the localized geocoder result is not forecast", async (t) => {
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1, name: "นครศรีธรรมราช", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1, name: "Nakhon Si Thammarat", country: "Thailand", country_code: "TH", latitude: 8.43, longitude: 99.96 }] });
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Nakhon Si Thammarat", original_name: "จะนะ", country_code: "TH", admin1: "" }] }));
	});
	const response = await worker.fetch(ask({ language: "en", question: "Weather in จะนะ?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	const result = await response.json();
	assert.match(result.answer, /Could not uniquely identify/);
	assert.equal(result.fetched_at, null);
});

test("a reviewed location absent from the question is rejected", async (t) => {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push(String(url));
		const prompt = JSON.parse(options.body);
		return prompt.messages[0].content.includes("Review the proposed extraction") ?
			groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Chana", original_name: "จะนะ", country_code: "TH", admin1: "Songkhla" }] })) :
			groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Songkhla", original_name: "สงขลา", country_code: "TH", admin1: "Songkhla" }] }));
	});
	const response = await worker.fetch(ask({ language: "th", question: "สงขลาฝนตกไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_ai_unavailable");
	assert.equal(calls.some((url) => url.includes("open-meteo")), false);
});

test("ambiguous same-name locations display their distinguishing district", async (t) => {
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("geocoding-api")) return Response.json({ results: [
			{ name: "Songkhla", admin2: "Mueang Songkhla", admin1: "Songkhla", country: "Thailand", country_code: "TH", latitude: 7.19882, longitude: 100.5951 },
			{ name: "Songkhla", admin2: "Hat Yai", admin1: "Songkhla", country: "Thailand", country_code: "TH", latitude: 7.13333, longitude: 100.53333 },
		] });
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Songkhla", original_name: "สงขลา", country_code: "TH", admin1: "Songkhla" }] }));
	});
	const response = await worker.fetch(ask({ language: "th", question: "สงขลาฝนตกไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	const result = await response.json();
	assert.match(result.answer, /Mueang Songkhla.*Hat Yai/);
	assert.equal(result.fetched_at, null);
});

test("Thai shorthand and longer similar place names resolve to their own forecast points", async (t) => {
	const cases = [
		{ question: "คืนนี้ที่ปทุมฝนจะตกไหม", name: "Pathum Thani", admin1: "Pathum Thani", id: 1607983, thai: "ปทุมธานี", lat: 14.01346, lon: 100.53049 },
		{ question: "คืนนี้ที่ปทุมวันฝนจะตกไหม", name: "Pathum Wan", admin1: "Bangkok", id: 7026842, thai: "ปทุมวัน", lat: 13.73822, lon: 100.53248 },
	];
	let current;
	let forecastUrl;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) {
			assert.equal(new URL(url).searchParams.get("id"), String(current.id));
			return Response.json({ id: current.id, name: current.thai, country: "ไทย" });
		}
		if (String(url).includes("geocoding-api")) {
			assert.equal(new URL(url).searchParams.get("name"), current.name);
			return Response.json({ results: [{ id: current.id, name: current.name, admin1: current.admin1, country: "Thailand", country_code: "TH", latitude: current.lat, longitude: current.lon }] });
		}
		if (String(url).includes("api.open-meteo")) {
			forecastUrl = new URL(url);
			return Response.json(worldwideForecast("Asia/Bangkok"));
		}
		const prompt = JSON.parse(options.body);
		if (prompt.response_format) {
			assert.match(prompt.messages[0].content, /local or shortened names/);
			return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: current.name, country_code: "TH", admin1: current.admin1 }] }));
		}
		return groq("ฝนอาจตกบริเวณ [LOCATION_1]");
	});
	for (const item of cases) {
		current = item;
		const response = await worker.fetch(ask({ location: "phuket", language: "th", question: item.question }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
		const result = await response.json();
		assert.equal(response.status, 200);
		assert.ok(result.answer.includes(item.thai));
		assert.ok(result.fetched_at);
		assert.equal(Number(forecastUrl.searchParams.get("latitude")), item.lat);
		assert.equal(Number(forecastUrl.searchParams.get("longitude")), item.lon);
	}
});

test("Lang Suan uses its own forecast and localized district name", async (t) => {
	let forecastUrl;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1152432, name: "Lang Suan", admin1: "จังหวัดชุมพร", admin2: "หลังสวน", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1152432, name: "Lang Suan", admin1: "Chumphon", admin2: "Lang Suan", country: "Thailand", country_code: "TH", latitude: 9.94561, longitude: 99.07847 }] });
		if (String(url).includes("api.open-meteo")) {
			forecastUrl = new URL(url);
			return Response.json(worldwideForecast("Asia/Bangkok"));
		}
		const prompt = JSON.parse(options.body);
		if (prompt.response_format) {
			assert.match(prompt.messages[0].content, /Thai words without spaces/);
			return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Lang Suan", country_code: "TH", admin1: "Chumphon" }] }));
		}
		return groq("อากาศที่ [LOCATION_1] ค่อนข้างร้อน");
	});
	const response = await worker.fetch(ask({ location: "phuket", language: "th", question: "หลังสวนร้อนไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	const result = await response.json();
	assert.equal(response.status, 200);
	assert.match(result.answer, /หลังสวน, จังหวัดชุมพร/);
	assert.ok(result.fetched_at);
	assert.equal(forecastUrl.searchParams.get("latitude"), "9.94561");
	assert.equal(forecastUrl.searchParams.get("longitude"), "99.07847");
});

test("landmark lookup resolves translated names using verified geocoder candidates", async (t) => {
	let forecastUrl;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("geocoding-api")) return Response.json({});
		if (String(url).includes("photon.test")) {
			const query = new URL(url);
			assert.equal(query.searchParams.get("q"), "ม่อนแจ่ม");
			return Response.json({ features: [
				{ geometry: { type: "Point", coordinates: [98.794487, 18.9484215] }, properties: { name: "Mon Jam", state: "Chiang Mai Province", country: "Thailand", countrycode: "TH", osm_value: "peak" } },
				{ geometry: { type: "Point", coordinates: [98.8227141, 18.9358482] }, properties: { name: "Mon Cham", state: "Chiang Mai Province", country: "Thailand", countrycode: "TH", osm_value: "viewpoint" } },
				{ geometry: { type: "Point", coordinates: [12, 45] }, properties: { name: "Unrelated", state: "Other", country: "Italy", countrycode: "IT" } },
			] });
		}
		if (String(url).includes("api.open-meteo")) {
			forecastUrl = new URL(url);
			return Response.json(worldwideForecast("Asia/Bangkok"));
		}
		const prompt = JSON.parse(options.body);
		if (!prompt.response_format) return groq("อากาศที่ [LOCATION_1] ค่อนข้างเย็น");
		if (prompt.messages[0].content.startsWith("Choose which supplied")) {
			assert.equal(JSON.parse(prompt.messages[1].content).candidates.length, 2);
			return groq(JSON.stringify({ index: 0 }));
		}
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Mong Jom", original_name: "ม่อนแจ่ม", country_code: "TH", admin1: "Chiang Mai" }] }));
	});
	const response = await worker.fetch(ask({ location: "phuket", language: "th", question: "ม่อนแจ่มอากาศดีไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model", WEATHER_GEOCODER_URL: "https://photon.test/api/" });
	const result = await response.json();
	assert.equal(response.status, 200);
	assert.match(result.answer, /ม่อนแจ่ม/);
	assert.equal(forecastUrl.searchParams.get("latitude"), "18.9484215");
	assert.equal(forecastUrl.searchParams.get("longitude"), "98.794487");
});

test("landmark lookup accepts a city as geographic context without confusing other countries", async (t) => {
	let forecastUrl;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("geocoding-api")) return Response.json({});
		if (String(url).includes("photon.test")) return Response.json({ features: [
			{ geometry: { type: "Point", coordinates: [2.2945006, 48.8582599] }, properties: { name: "Eiffel Tower", city: "Paris", state: "Île-de-France", country: "France", countrycode: "FR" } },
			{ geometry: { type: "Point", coordinates: [-77.445, 37.84] }, properties: { name: "Eiffel Tower", state: "Virginia", country: "United States", countrycode: "US" } },
		] });
		if (String(url).includes("api.open-meteo")) {
			forecastUrl = new URL(url);
			return Response.json(worldwideForecast("Europe/Paris"));
		}
		if (JSON.parse(options.body).response_format) return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Eiffel Tower", original_name: "Eiffel Tower", country_code: "FR", admin1: "Paris" }] }));
		return groq("Rain is possible near the Eiffel Tower in Paris.");
	});
	const response = await worker.fetch(ask({ location: "phuket", language: "en", question: "Rain at the Eiffel Tower?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model", WEATHER_GEOCODER_URL: "https://photon.test/api/" });
	assert.match((await response.json()).answer, /Paris/);
	assert.equal(forecastUrl.searchParams.get("latitude"), "48.8582599");
	assert.equal(forecastUrl.searchParams.get("longitude"), "2.2945006");
});

test("unresolved landmark candidates request clarification without a forecast", async (t) => {
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("geocoding-api")) return Response.json({});
		if (String(url).includes("photon.test")) return Response.json({ features: [
			{ geometry: { type: "Point", coordinates: [98, 18] }, properties: { name: "Hill One", country: "Thailand", countrycode: "TH" } },
			{ geometry: { type: "Point", coordinates: [99, 19] }, properties: { name: "Hill Two", country: "Thailand", countrycode: "TH" } },
		] });
		const prompt = JSON.parse(options.body);
		if (prompt.messages[0].content.startsWith("Choose which supplied")) return groq(JSON.stringify({ index: null }));
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Hill", original_name: "Hill", country_code: "TH", admin1: "" }] }));
	});
	const response = await worker.fetch(ask({ language: "en", question: "Weather at Hill?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model", WEATHER_GEOCODER_URL: "https://photon.test/api/" });
	const result = await response.json();
	assert.equal(result.fetched_at, null);
	assert.match(result.answer, /Hill One.*Hill Two/);
});

test("landmark provider failures are reported rather than using the map selection", async (t) => {
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("geocoding-api")) return Response.json({});
		if (String(url).includes("photon.test")) return new Response(null, { status: 503 });
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Hill", original_name: "Hill", country_code: "TH", admin1: "" }] }));
	});
	for (const url of [undefined, "https://photon.test/api/"]) {
		const response = await worker.fetch(ask({ language: "en", question: "Weather at Hill?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model", WEATHER_GEOCODER_URL: url });
		assert.equal(response.status, 502);
		assert.equal((await response.json()).code, "weather_unavailable");
	}
});

test("location extraction rejects an original name absent from the question", async (t) => {
	t.mock.method(globalThis, "fetch", async () => groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Tokyo", original_name: "Tokyo", country_code: "JP", admin1: "" }] })));
	const response = await worker.fetch(ask({ language: "en", question: "Rain tomorrow?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_ai_unavailable");
});

test("a second model can find a place missed by the first without using the selected location", async (t) => {
	const extractionModels = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1152432, name: "Lang Suan", admin1: "จังหวัดชุมพร", admin2: "หลังสวน", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1152432, name: "Lang Suan", admin1: "Chumphon", admin2: "Lang Suan", country: "Thailand", country_code: "TH", latitude: 9.94561, longitude: 99.07847 }] });
		if (String(url).includes("api.open-meteo")) {
			assert.equal(new URL(url).searchParams.get("latitude"), "9.94561");
			return Response.json(worldwideForecast("Asia/Bangkok"));
		}
		const prompt = JSON.parse(options.body);
		if (!prompt.response_format) return groq("อากาศที่ [LOCATION_1] ค่อนข้างร้อน");
		extractionModels.push(prompt.model);
		return prompt.model === "first" ? groq(JSON.stringify({ kind: "forecast", location_mentioned: false, places: [] })) :
			groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Lang Suan", original_name: "หลังสวน", country_code: "TH", admin1: "Chumphon" }] }));
	});
	const response = await worker.fetch(ask({ location: "phuket", language: "th", question: "หลังสวนร้อนไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second" });
	assert.match((await response.json()).answer, /หลังสวน/);
	assert.deepEqual(extractionModels, ["first", "second", "second"]);
});

test("localized district names do not replace a different city name", async (t) => {
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1, name: "Example City", admin1: "จังหวัดชุมพร", admin2: "หลังสวน", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1, name: "Example City", admin1: "Chumphon", admin2: "Lang Suan", country: "Thailand", country_code: "TH", latitude: 9.9, longitude: 99 }] });
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		if (JSON.parse(options.body).response_format) return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Example City", country_code: "TH", admin1: "Chumphon" }] }));
		return groq("อากาศที่ [LOCATION_1] ค่อนข้างร้อน");
	});
	const response = await worker.fetch(ask({ language: "th", question: "Example City ร้อนไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	const result = await response.json();
	assert.match(result.answer, /Example City, จังหวัดชุมพร/);
	assert.doesNotMatch(result.answer, /หลังสวน/);
});

test("Thai answers retry another model when the response is predominantly Chinese", async (t) => {
	const attempted = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		const prompt = JSON.parse(options.body);
		if (prompt.response_format) return groq(JSON.stringify({ kind: "forecast", location_mentioned: false, places: [] }));
		attempted.push(prompt.model);
		return groq(prompt.model === "first" ? "ขออภัย，目前无法提供天气预报资料。" : "ภูเก็ตมีอากาศร้อน");
	});
	const response = await worker.fetch(ask({ location: "phuket", language: "th", question: "ร้อนไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second" });
	assert.equal((await response.json()).answer, "ภูเก็ตมีอากาศร้อน");
	assert.deepEqual(attempted, ["first", "second"]);
});

test("inconsistent general classification retries location extraction", async (t) => {
	const attempted = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1152432, name: "Lang Suan", admin1: "จังหวัดชุมพร", admin2: "หลังสวน", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1152432, name: "Lang Suan", admin1: "Chumphon", admin2: "Lang Suan", country: "Thailand", country_code: "TH", latitude: 9.94561, longitude: 99.07847 }] });
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		const prompt = JSON.parse(options.body);
		if (!prompt.response_format) return groq("อากาศที่ [LOCATION_1] ค่อนข้างร้อน");
		attempted.push(prompt.model);
		return groq(JSON.stringify(prompt.model === "first" ?
			{ kind: "general", location_mentioned: true, places: [{ name: "Lang Suan", country_code: "TH", admin1: "Chumphon" }] } :
			{ kind: "forecast", location_mentioned: true, places: [{ name: "Lang Suan", country_code: "TH", admin1: "Chumphon" }] }));
	});
	const response = await worker.fetch(ask({ language: "th", question: "หลังสวนร้อนไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second" });
	assert.match((await response.json()).answer, /หลังสวน/);
	assert.deepEqual(attempted, ["first", "second", "second"]);
});

test("Thai answers reject missing place placeholders instead of displaying invented names", async (t) => {
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1611324, name: "จะนะ", admin1: "จังหวัดสงขลา", country: "ไทย" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1611324, name: "Chana", country: "Thailand", country_code: "TH", admin1: "Songkhla", latitude: 6.91542, longitude: 100.74039 }] });
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		if (JSON.parse(options.body).response_format) {
			return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Chana", country_code: "TH", admin1: "Songkhla" }] }));
		}
		return groq("ฝนอาจตกบริเวณชานา");
	});
	const response = await worker.fetch(ask({ language: "th", question: "คืนนี้จะนะ สงขลาฝนจะตกไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_ai_unavailable");
});

test("Thai answers reject a localized name for a different geocoding result", async (t) => {
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("/v1/get")) return Response.json({ id: 1, name: "อื่น" });
		if (String(url).includes("geocoding-api")) return Response.json({ results: [{ id: 1611324, name: "Chana", country: "Thailand", country_code: "TH", admin1: "Songkhla", latitude: 6.91542, longitude: 100.74039 }] });
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Chana", country_code: "TH", admin1: "Songkhla" }] }));
	});
	const response = await worker.fetch(ask({ language: "th", question: "คืนนี้จะนะ สงขลาฝนจะตกไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model" });
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_unavailable");
});

test("unknown districts request clarification rather than using the selected location", async (t) => {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url) => {
		calls.push(String(url));
		if (String(url).includes("geocoding-api")) return Response.json({});
		if (String(url).includes("photon.test")) return Response.json({ features: [] });
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Unknown District", country_code: "TH", admin1: "Songkhla" }] }));
	});
	const result = await (await worker.fetch(ask({ location: "songkhla", language: "th", question: "ฝนตกที่อำเภอไม่รู้จัก สงขลาไหม" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "model", WEATHER_GEOCODER_URL: "https://photon.test/api/" })).json();
	assert.match(result.answer, /ไม่สามารถระบุ/);
	assert.equal(result.fetched_at, null);
	assert.equal(calls.length, 4);
});

test("insufficiently specific and ambiguous locations request clarification", async (t) => {
	let ambiguous = false;
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("geocoding-api")) return Response.json({ results: [
			{ name: "Springfield", country: "United States", country_code: "US", admin1: "Illinois", latitude: 39.8, longitude: -89.6, population: 110000 },
			{ name: "Springfield", country: "United States", country_code: "US", admin1: "Massachusetts", latitude: 42.1, longitude: -72.6, population: 150000 },
		] });
		return groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: ambiguous ? [{ name: "Springfield", country_code: "US", admin1: "" }] : [] }));
	});
	const env = { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first" };
	let result = await (await worker.fetch(ask({ language: "en", question: "Rain in Japan tomorrow?" }), env)).json();
	assert.match(result.answer, /specify the city and country/);
	assert.equal(result.fetched_at, null);
	ambiguous = true;
	result = await (await worker.fetch(ask({ language: "en", question: "Weather in Springfield, US?" }), env)).json();
	assert.match(result.answer, /Illinois.*Massachusetts/);
	assert.equal(result.fetched_at, null);
});

test("questions without a named location use the current map selection", async (t) => {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push({ url: String(url), options });
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		if (JSON.parse(options.body).response_format) return groq(JSON.stringify({ kind: "forecast", location_mentioned: false, places: [] }));
		const supplied = JSON.parse(JSON.parse(options.body).messages[1].content);
		assert.equal(supplied.forecasts[0].location, "Phuket");
		return groq("Rain is possible in Phuket.");
	});
	const result = await (await worker.fetch(ask({ location: "phuket", language: "en", question: "Will it rain tomorrow?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first" })).json();
	assert.match(result.answer, /Phuket/);
	assert.equal(new URL(calls.find((call) => call.url.includes("api.open-meteo")).url).searchParams.get("latitude"), "7.8804");
	assert.equal(calls.some((call) => call.url.includes("geocoding-api")), false);
});

test("general weather questions do not require a place or fabricate a forecast", async (t) => {
	t.mock.method(globalThis, "fetch", async (url, options) => {
		assert.match(String(url), /groq.com/);
		if (JSON.parse(options.body).response_format) return groq(JSON.stringify({ kind: "general", location_mentioned: false, places: [] }));
		assert.deepEqual(JSON.parse(JSON.parse(options.body).messages[1].content).forecasts, []);
		return groq("Rain forms when water droplets grow heavy enough to fall.");
	});
	const result = await (await worker.fetch(ask({ language: "en", question: "Why does rain fall?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first" })).json();
	assert.match(result.answer, /Rain forms/);
	assert.equal(result.fetched_at, null);
});

test("weather questions report provider failures and reject truncated AI responses", async (t) => {
	const mocked = t.mock.method(globalThis, "fetch", async () => groq("Incomplete", "length"));
	const env = { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first" };
	const body = { language: "en", question: "Rain in Tokyo?" };
	let response = await worker.fetch(ask(body), env);
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_ai_unavailable");
	mocked.mock.mockImplementation(async (url) => String(url).includes("geocoding-api") ? new Response(null, { status: 500 }) :
		groq(JSON.stringify({ kind: "forecast", location_mentioned: true, places: [{ name: "Tokyo", country_code: "JP", admin1: "" }] })));
	response = await worker.fetch(ask(body), env);
	assert.equal(response.status, 502);
	assert.equal((await response.json()).code, "weather_unavailable");
});

test("weather questions report Groq rate limits without hiding them", async (t) => {
	let attempts = 0;
	t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429, headers: { "Retry-After": ++attempts === 1 ? "120" : "45" } }));
	const response = await worker.fetch(ask({ language: "en", question: "Rain tomorrow?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second" });
	assert.equal(response.status, 429);
	assert.equal(response.headers.get("Retry-After"), "45");
	const body = await response.json();
	assert.equal(body.code, "weather_groq_rate_limited");
	assert.equal(body.data.retry_after, 45);
});

test("weather questions retry later models for extraction and answers", async (t) => {
	const attempted = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		const request = JSON.parse(options.body);
		const phase = request.response_format ? "extract" : "answer";
		attempted.push(`${phase}:${request.model}`);
		if (request.model !== "third") return new Response(null, { status: request.model === "first" ? 429 : 503 });
		return phase === "extract" ? groq(JSON.stringify({ kind: "forecast", location_mentioned: false, places: [] })) : groq("Rain is possible in Bangkok.");
	});
	const response = await worker.fetch(ask({ language: "en", question: "Rain tomorrow?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", GROQ_LLM_MODEL2: "second", GROQ_LLM_MODEL3: "third" });
	assert.equal(response.status, 200);
	assert.match((await response.json()).answer, /Bangkok/);
	assert.deepEqual(attempted, ["extract:first", "extract:second", "extract:third", "extract:third", "answer:first", "answer:second", "answer:third"]);
});

test("weather question site limits remain distinct from Groq limits", async () => {
	const env = { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first", AI_RATE_LIMIT: "1", KV: { get: async () => "1" } };
	const response = await worker.fetch(ask({ language: "en", question: "Rain tomorrow?" }), env);
	assert.equal(response.status, 429);
	assert.equal((await response.json()).code, "weather_rate_limited");
});

test("weather questions report Groq rate limits while generating the answer", async (t) => {
	let attempts = 0;
	t.mock.method(globalThis, "fetch", async (url) => {
		if (String(url).includes("api.open-meteo")) return Response.json(worldwideForecast("Asia/Bangkok"));
		if (++attempts <= 2) return groq(JSON.stringify({ kind: "forecast", location_mentioned: false, places: [] }));
		return new Response(null, { status: 429 });
	});
	const response = await worker.fetch(ask({ language: "en", question: "Rain tomorrow?" }), { GROQ_API_KEY: "test", GROQ_LLM_MODEL1: "first" });
	const body = await response.json();
	assert.equal(body.code, "weather_groq_rate_limited");
	assert.equal(body.data.retry_after, undefined);
	assert.equal(response.headers.get("Retry-After"), null);
});
