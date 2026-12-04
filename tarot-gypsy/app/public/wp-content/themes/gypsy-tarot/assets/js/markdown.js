(function () {
	"use strict";

	function appendInline(parent, text) {
		text.split(/(\*\*[^*]+\*\*)/u).forEach((part) => {
			if (/^\*\*[^*]+\*\*$/u.test(part)) {
				const strong = document.createElement("strong");
				strong.textContent = part.slice(2, -2);
				parent.appendChild(strong);
			} else if (part) {
				parent.appendChild(document.createTextNode(part.replace(/\*([^*]+)\*/gu, "$1")));
			}
		});
	}

	function tableCells(line) {
		return line.trim().replace(/^\||\|$/gu, "").split("|").map((cell) => cell.trim());
	}

	window.gypsyTarotRenderMarkdown = function (container, source) {
		const lines = source
			.replace(/\r\n?/gu, "\n")
			.split("\n")
			.flatMap((line) => line.trimStart().startsWith("|") ? [line] : line
				.replace(/[ \t]+(-{3,})[ \t]+/gu, "\n$1\n")
				.replace(/[ \t]+(#{1,4}[ \t])/gu, "\n$1")
				.replace(/\|[ \t]+\|(?=[ \t]*[:\-*A-Za-z\u0E00-\u0E7F])/gu, "|\n|")
				.split("\n"));
		container.textContent = "";
		let paragraph = null;
		let list = null;
		let table = null;
		const reset = () => { paragraph = null; list = null; table = null; };

		lines.forEach((raw) => {
			const line = raw.trim();
			if (!line) { reset(); return; }
			if (/^-{3,}$/u.test(line)) { reset(); container.appendChild(document.createElement("hr")); return; }
			const heading = line.match(/^(#{1,4})\s+(.*)$/u);
			if (heading) {
				reset();
				const h = document.createElement("h4");
				appendInline(h, heading[2]);
				container.appendChild(h);
				return;
			}
			if (line.startsWith("|")) {
				if (/^\|[\s:|-]+\|?$/u.test(line)) { return; }
				if (!table) {
					paragraph = null; list = null;
					table = document.createElement("table");
					container.appendChild(table);
				}
				const row = document.createElement("tr");
				const isHead = !table.rows.length;
				tableCells(line).forEach((cell) => {
					const td = document.createElement(isHead ? "th" : "td");
					appendInline(td, cell);
					row.appendChild(td);
				});
				table.appendChild(row);
				return;
			}
			const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/u);
			if (item) {
				paragraph = null; table = null;
				if (!list) {
					list = document.createElement("ul");
					container.appendChild(list);
				}
				const li = document.createElement("li");
				appendInline(li, item[1]);
				list.appendChild(li);
				return;
			}
			list = null; table = null;
			if (!paragraph) {
				paragraph = document.createElement("p");
				container.appendChild(paragraph);
			} else {
				paragraph.appendChild(document.createTextNode(" "));
			}
			appendInline(paragraph, line);
		});
	};
}());
