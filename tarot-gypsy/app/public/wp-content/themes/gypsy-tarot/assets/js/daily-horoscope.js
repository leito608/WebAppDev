(function () {
	"use strict";

	const config = window.gypsyHoroConfig || {};
	const main = document.querySelector(".horo-page");
	if (!main) return;

	const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
	if (main.dataset.horoscopeDate === today) return;

	// Hide a stale page even if it was served from a full-page cache.
	const content = main.querySelector(".horo-content");
	const date = main.querySelector(".horo-date");
	if (content) content.hidden = true;
	if (date) date.hidden = true;
	const status = document.createElement("p");
	status.className = "lekded-error";
	status.setAttribute("role", "status");
	status.textContent = "กำลังอัปเดตดวงวันนี้…";
	main.appendChild(status);

	if (main.dataset.horoscopeDate) {
		const url = new URL(window.location.href);
		if (url.searchParams.get("horo_refresh_date") === today) {
			status.textContent = "ดวงวันนี้ยังไม่พร้อมใช้งานในขณะนี้";
			console.error("Daily horoscope: the page remained stale after a cache-bypassing refresh.");
			return;
		}
		url.searchParams.set("horo_refresh_date", today);
		url.searchParams.set("horo_refresh", Date.now());
		window.location.replace(url.toString());
		return;
	}

	if (!config.workerUrl || !config.ajaxUrl) {
		status.textContent = "ดวงวันนี้ยังไม่พร้อมใช้งานในขณะนี้";
		console.error("Daily horoscope: worker or AJAX URL is not configured.");
		return;
	}

	fetch(config.workerUrl, { cache: "no-store" })
		.then(function (response) {
			if (!response.ok) throw new Error("worker " + response.status);
			return response.json();
		})
		.then(function (data) {
			if (data.date !== today) throw new Error("worker returned a different date");
			const body = new URLSearchParams();
			body.set("action", "gypsy_tarot_save_horoscope");
			body.set("payload", JSON.stringify(data));
			return fetch(config.ajaxUrl, { method: "POST", body: body });
		})
		.then(function (response) {
			if (!response.ok) throw new Error("save failed (HTTP " + response.status + ")");
			return response.json();
		})
		.then(function (result) {
			if (!result || !result.success) throw new Error("save failed");
			const url = new URL(window.location.href);
			url.searchParams.set("horo_refresh", Date.now());
			window.location.replace(url.toString());
		})
		.catch(function (error) {
			console.error("Daily horoscope update failed:", error);
			status.textContent = "ดวงวันนี้ยังไม่พร้อมใช้งานในขณะนี้";
			if (content && !main.dataset.horoscopeDate) content.hidden = false;
		});
}());
