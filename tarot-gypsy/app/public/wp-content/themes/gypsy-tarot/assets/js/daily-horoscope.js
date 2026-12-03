(function () {
	"use strict";

	const config = window.gypsyHoroConfig || {};
	if (!config.workerUrl || !config.ajaxUrl) return;

	fetch(config.workerUrl)
		.then(function (response) {
			if (!response.ok) throw new Error("worker " + response.status);
			return response.text();
		})
		.then(function (text) {
			const body = new URLSearchParams();
			body.set("action", "gypsy_tarot_save_horoscope");
			body.set("payload", text);
			return fetch(config.ajaxUrl, { method: "POST", body: body });
		})
		.then(function (response) { return response.json(); })
		.then(function (result) {
			if (result && result.success) window.location.reload();
		})
		.catch(function () {});
}());
