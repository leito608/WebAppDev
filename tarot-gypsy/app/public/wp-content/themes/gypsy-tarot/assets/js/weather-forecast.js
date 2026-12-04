(function () {
	"use strict";

	const names = {
		bangkok: ["กรุงเทพฯ", "Bangkok"],
		central: ["ภาคกลาง · นครสวรรค์", "Central · Nakhon Sawan"],
		northern: ["ภาคเหนือ · เชียงใหม่", "Northern · Chiang Mai"],
		northeastern: ["ภาคตะวันออกเฉียงเหนือ · ขอนแก่น", "Northeastern · Khon Kaen"],
		eastern: ["ภาคตะวันออก · จันทบุรี", "Eastern · Chanthaburi"],
		southern: ["ภาคใต้ · สุราษฎร์ธานี", "Southern · Surat Thani"],
		songkhla: ["ภาคใต้ · สงขลา", "Southern · Songkhla"],
		ubon: ["ภาคตะวันออกเฉียงเหนือ · อุบลราชธานี", "Northeastern · Ubon Ratchathani"],
		nakhonphanom: ["ภาคตะวันออกเฉียงเหนือ · นครพนม", "Northeastern · Nakhon Phanom"],
		chumphon: ["ภาคใต้ · ชุมพร", "Southern · Chumphon"],
		tak: ["ภาคเหนือ · ตาก", "Northern · Tak"],
		phitsanulok: ["ภาคเหนือ · พิษณุโลก", "Northern · Phitsanulok"],
		phuket: ["ภาคใต้ · ภูเก็ต", "Southern · Phuket"],
		chonburi: ["ภาคตะวันออก · ชลบุรี", "Eastern · Chonburi"]
	};
	const copy = {
		th: { loading: "กำลังโหลดพยากรณ์อากาศ...", error: "ไม่สามารถโหลดพยากรณ์อากาศได้ โปรดลองอีกครั้ง", config: "ยังไม่ได้ตั้งค่าบริการพยากรณ์อากาศ", summaryError: "สรุปจาก AI ไม่พร้อมใช้งานในขณะนี้", askLoading: "กำลังส่งคำถามไปยัง Groq...", askError: "ไม่สามารถตอบคำถามได้ โปรดลองอีกครั้ง", askLimited: "ส่งคำถามบ่อยเกินไป โปรดรอสักครู่", askProviderLimited: "Groq กำลังจำกัดการใช้งานชั่วคราว โปรดลองอีกครั้งภายหลัง", askRetryMinutes: (minutes) => `Groq กำลังจำกัดการใช้งานชั่วคราว โปรดลองอีกครั้งในประมาณ ${minutes} นาที`, askEmpty: "กรุณาระบุคำถาม", updated: "ข้อมูล ณ", rain: "โอกาสฝน", amount: "ปริมาณฝน", today: "วันนี้", conditions: ["ท้องฟ้าแจ่มใส", "เมฆบางส่วน", "มีเมฆมาก", "หมอก", "ฝนปรอย", "ฝน", "หิมะ", "ฝนซู่", "หิมะตกเป็นช่วง", "พายุฝนฟ้าคะนอง", "สภาพอากาศไม่ระบุ"] },
		en: { loading: "Loading forecast...", error: "Unable to load the forecast. Please try again.", config: "The weather service is not configured.", summaryError: "The AI summary is currently unavailable.", askLoading: "Sending your question to Groq...", askError: "Unable to answer your question. Please try again.", askLimited: "Too many requests. Please wait and try again.", askProviderLimited: "Groq is temporarily rate-limited. Please try again later.", askRetryMinutes: (minutes) => `Groq is temporarily rate-limited. Please try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`, askEmpty: "Please enter a question.", updated: "Fetched", rain: "Rain chance", amount: "Rainfall", today: "Today", conditions: ["Clear", "Partly cloudy", "Cloudy", "Fog", "Drizzle", "Rain", "Snow", "Rain showers", "Snow showers", "Thunderstorms", "Conditions unavailable"] }
	};
	const icons = ["clear", "partly-cloudy", "cloudy", "fog", "drizzle", "rain", "snow", "showers", "snow-showers", "storm", "unknown"];
	const buttons = document.querySelectorAll("[data-location]");
	const status = document.getElementById("weather-status");
	const forecast = document.getElementById("weather-forecast");
	const results = document.querySelector(".weather-results");
	const days = document.getElementById("weather-days");
	const questionForm = document.getElementById("weather-question-form");
	const questionInput = document.getElementById("weather-question");
	const questionSubmit = document.getElementById("weather-question-submit");
	const answer = document.getElementById("weather-answer");
	let selected = "bangkok";
	let controller;
	let questionController;

	function language() {
		return document.documentElement.lang === "en" ? "en" : "th";
	}
	function conditionIndex(code) {
		return code === 0 ? 0 : code === 1 || code === 2 ? 1 : code === 3 ? 2 : code === 45 || code === 48 ? 3 :
			code >= 51 && code <= 57 ? 4 : code >= 61 && code <= 67 ? 5 : code >= 71 && code <= 77 ? 6 :
			code >= 80 && code <= 82 ? 7 : code >= 85 && code <= 86 ? 8 : code >= 95 && code <= 99 ? 9 : 10;
	}
	function updateButtons() {
		const lang = language();
		buttons.forEach(function (button) {
			const name = names[button.dataset.location][lang === "th" ? 0 : 1];
			button.setAttribute("aria-label", name);
			button.setAttribute("aria-pressed", String(button.dataset.location === selected));
			if (!button.classList.contains("weather-marker")) {
				button.textContent = button.textContent.split(" · ")[0] + " · " + name;
			}
		});
	}
	async function load() {
		if (controller) controller.abort();
		controller = new AbortController();
		const current = controller;
		const lang = language();
		const text = copy[lang];
		updateButtons();
		forecast.hidden = true;
		status.textContent = text.loading;
		results.setAttribute("aria-busy", "true");
		if (!window.gypsyWeatherConfig.workerUrl) {
			status.textContent = text.config;
			results.setAttribute("aria-busy", "false");
			return;
		}
		try {
			const url = new URL(window.gypsyWeatherConfig.workerUrl, window.location.href);
			url.searchParams.set("location", selected);
			url.searchParams.set("language", lang);
			const response = await fetch(url, { signal: current.signal });
			if (!response.ok) throw new Error("Weather request failed: " + response.status);
			const data = await response.json();
			if (current.signal.aborted) return;
			if (!data.daily || !Array.isArray(data.daily.time) || data.daily.time.length !== 8) throw new Error("Invalid weather response");
			document.getElementById("weather-location").textContent = names[selected][lang === "th" ? 0 : 1];
			document.getElementById("weather-updated").textContent = text.updated + ": " + new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(data.fetched_at));
			document.getElementById("weather-summary").textContent = data.summary || text.summaryError;
			days.replaceChildren();
			data.daily.time.forEach(function (date, index) {
				const card = document.createElement("article");
				card.className = "weather-day";
				const heading = document.createElement("h3");
				heading.textContent = (index === 0 ? text.today + " · " : "") + new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
				const condition = conditionIndex(data.daily.weather_code[index]);
				const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
				icon.setAttribute("class", "weather-condition-icon");
				icon.setAttribute("viewBox", "0 0 48 48");
				icon.setAttribute("aria-hidden", "true");
				icon.setAttribute("focusable", "false");
				const iconShape = document.createElementNS("http://www.w3.org/2000/svg", "use");
				iconShape.setAttribute("href", "#weather-icon-" + icons[condition]);
				icon.appendChild(iconShape);
				const description = document.createElement("p");
				description.textContent = text.conditions[condition];
				const temperature = document.createElement("p");
				temperature.textContent = Math.round(data.daily.temperature_2m_max[index]) + "° / " + Math.round(data.daily.temperature_2m_min[index]) + "°C";
				const rain = document.createElement("p");
				rain.textContent = text.rain + ": " + data.daily.precipitation_probability_max[index] + "% · " + text.amount + ": " + data.daily.precipitation_sum[index] + " mm";
				card.append(heading, icon, description, temperature, rain);
				days.appendChild(card);
			});
			status.textContent = "";
			forecast.hidden = false;
		} catch (error) {
			if (current.signal.aborted) return;
			console.error("Weather forecast error:", error);
			status.textContent = text.error;
		} finally {
			if (!current.signal.aborted) results.setAttribute("aria-busy", "false");
		}
	}
	questionForm.addEventListener("submit", async function (event) {
		event.preventDefault();
		const lang = language();
		const text = copy[lang];
		const question = questionInput.value.trim();
		if (!question) {
			answer.textContent = text.askEmpty;
			return;
		}
		if (!window.gypsyWeatherConfig.workerUrl) {
			answer.textContent = text.config;
			return;
		}
		if (questionController) questionController.abort();
		questionController = new AbortController();
		const current = questionController;
		answer.textContent = text.askLoading;
		answer.setAttribute("aria-busy", "true");
		questionSubmit.disabled = true;
		try {
			const url = new URL(window.gypsyWeatherConfig.workerUrl, window.location.href);
			url.pathname = url.pathname.replace(/\/+$/, "") + "/ask";
			url.search = "";
			const response = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ location: selected, language: lang, question }),
				signal: current.signal
			});
			if (current.signal.aborted) return;
			if (response.status === 429) {
				answer.textContent = text.askLimited;
				try {
					const error = await response.json();
					if (current.signal.aborted) return;
					if (error.code === "weather_groq_rate_limited") {
						const retryAfter = error.data?.retry_after;
						answer.textContent = Number.isSafeInteger(retryAfter) && retryAfter > 0 ?
							text.askRetryMinutes(Math.ceil(retryAfter / 60)) : text.askProviderLimited;
					}
				} catch (error) {
					console.warn("Could not read weather rate-limit details:", error);
				}
				return;
			}
			if (!response.ok) throw new Error("Weather question failed: " + response.status);
			const data = await response.json();
			if (current.signal.aborted) return;
			if (typeof data.answer !== "string" || !data.answer.trim() ||
				(data.fetched_at != null && isNaN(Date.parse(data.fetched_at)))) throw new Error("Invalid weather answer");
			window.gypsyTarotRenderMarkdown(answer, data.answer);
			if (data.fetched_at) {
				const date = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(data.fetched_at));
				const updated = document.createElement("p");
				updated.className = "weather-answer-updated";
				updated.textContent = text.updated + ": " + date;
				answer.appendChild(updated);
			}
		} catch (error) {
			if (current.signal.aborted) return;
			console.error("Weather question error:", error);
			answer.textContent = text.askError;
		} finally {
			if (!current.signal.aborted) {
				questionSubmit.disabled = false;
				answer.setAttribute("aria-busy", "false");
			}
		}
	});
	buttons.forEach(function (button) {
		button.addEventListener("click", function () {
			selected = button.dataset.location;
			load();
		});
	});
	document.getElementById("language-toggle").addEventListener("click", function () {
		if (questionController) questionController.abort();
		questionSubmit.disabled = false;
		answer.textContent = "";
		answer.setAttribute("aria-busy", "false");
		load();
	});
	load();
}());
