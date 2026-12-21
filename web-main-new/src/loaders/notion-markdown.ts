// Notion-flavored Markdown (API markdown_version=v2) → Markdown + HTML for Astro's renderMarkdown().
// Format checked against a real response (kitchen-sink test page, 2026-12-21).
import katex from "katex";

/** Bump when the output of convert() changes, so cached posts get re-rendered. */
export const FORMAT_VERSION = 6;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]?.replace(/&amp;/g, "&");
const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/[*_`~]/g, "").trim();
/** Notion color ("red", "blue_bg") → CSS class ("n-red", "n-blue-bg"), styled in global.css. */
const nc = (c?: string) => (c && /^[a-z]+(_bg)?$/.test(c) && c !== "default" ? `n-${c.replace("_bg", "-bg")}` : "");
const classes = (...c: string[]) => (c.filter(Boolean).length ? ` class="${c.filter(Boolean).join(" ")}"` : "");

// Inline markdown for places the markdown parser skips (inside raw HTML blocks).
const inline = (s: string) =>
	s
		.replace(/`([^`]+)`/g, "<code>$1</code>")
		.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
		.replace(/~~(.+?)~~/g, "<del>$1</del>")
		.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
		.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');

const KEEP = new Set("a b i s u em strong del code br span sup sub".split(" "));
const MEDIA = /<(image|video|audio|pdf|file)\b[^>]*?\bsource="([^"]+)"[^>]*?(?:\/>|>([\s\S]*?)<\/\1>)/g;
const MD_IMAGE = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
const YOUTUBE = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/;
const NOTION_PAGE = /^https:\/\/(?:www\.|app\.)?notion\.(?:so|com)\//;

/** Every file URL in the body, so they can be downloaded before convert(). */
export function assetUrls(md: string): { url: string; image: boolean }[] {
	const out = [...md.matchAll(MEDIA)].map((m) => ({ url: m[2].replace(/&amp;/g, "&"), image: m[1] === "image" }));
	return out.concat([...md.matchAll(MD_IMAGE)].map((m) => ({ url: m[2], image: true })));
}

// Shimmer placeholder until the file has loaded (styles: .skeleton in global.css).
const SKELETON = `class="skeleton" onload="this.classList.remove('skeleton')" onerror="this.classList.remove('skeleton')"`;
type Size = { width: number; height: number } | undefined;

function media(kind: string, src: string, caption: string, size?: Size): string[] {
	const cap = caption ? `<figcaption>${inline(caption)}</figcaption>` : "";
	const label = esc(strip(caption) || src);
	const yt = src.match(YOUTUBE);
	let body: string;
	if (kind === "image") body = `<img src="${esc(src)}" alt="${esc(strip(caption))}"${size ? ` width="${size.width}" height="${size.height}"` : ""} loading="lazy" decoding="async" ${SKELETON}>`;
	else if (yt && (kind === "video" || kind === "embed"))
		body = `<iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}" title="${label}" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen ${SKELETON}></iframe>`;
	else if (kind === "video" && /\.(mp4|webm|mov|m4v)$/i.test(src)) body = `<video src="${esc(src)}" controls preload="metadata"></video>`;
	else if (kind === "audio") body = `<audio src="${esc(src)}" controls preload="metadata"></audio>`;
	else if (kind === "embed") body = `<iframe src="${esc(src)}" title="${label}" loading="lazy" ${SKELETON}></iframe>`;
	else if (kind === "bookmark") {
		const u = new URL(src);
		body = `<a href="${esc(src)}"><span>${caption ? inline(caption) : esc(u.hostname + u.pathname.replace(/\/$/, ""))}</span><small><span class="start">${esc(src.slice(0, -16))}</span><span class="end">${esc(src.slice(-16))}</span></small></a>`;
	} else body = `<a class="n-file" href="${esc(src)}">${kind === "pdf" ? "📄" : "📎"} ${label}</a>`; // pdf, file, other video
	return ["", `<figure class="n-${kind}">${body}${kind === "image" ? cap : ""}</figure>`, ""];
}

/**
 * Convert Notion markdown. `local` maps a source URL to its downloaded path.
 * Returns markdown for renderMarkdown(), and `post()` to run on the rendered HTML
 * (fills in math and the table of contents, which the markdown parser must not touch).
 */
/** `size` gives an image's pixel size when known, so the page reserves its space. */
export function convert(md: string, local: (url: string) => string, warn: (m: string) => void, size: (src: string) => Size = () => undefined) {
	const math: string[] = [];
	const tex = (src: string, display: boolean) => {
		math.push(katex.renderToString(src.trim(), { displayMode: display, throwOnError: false }));
		return `%%MATH${math.length - 1}%%`;
	};

	// Inline tags in a piece of text. Code spans are left alone.
	const seg = (line: string) =>
		line
			.split(/(<code>[\s\S]*?<\/code>|`+[^`]*`+)/)
			.map((s, i) =>
				i % 2
					? s
					: s
							.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (_, pre, t) => pre + tex(t, false))
							.replace(/<span\b([^>]*)>/g, (_, a) => `<span${classes(nc(attr(a, "color")))}>`)
							.replace(/<mention\b[^>]*?url="([^"]*)"[^>]*?(?:\/>|>(.*?)<\/mention>)/g, (_, u, label = "") =>
								u.startsWith("https://") && !NOTION_PAGE.test(u) ? `[${label || u}](${u})` : label)
							.replace(/<date\b[^>]*\/>/g, (t) => [attr(t, "start"), attr(t, "end")].filter(Boolean).join(" → "))
							.replace(/<page\b[^>]*>(.*?)<\/page>/g, "$1")
							.replace(/<(?:link-preview|bookmark|embed)\b[^>]*?(?:url|source)="([^"]*)"[^>]*?\/?>(?:<\/(?:bookmark|embed)>)?/g, (_, u) => `[${u}](${u})`)
							.replace(MEDIA, (_, kind, u, cap = "") => `[${strip(cap) || kind}](${local(u.replace(/&amp;/g, "&"))})`)
							.replace(/<unknown\b[^>]*\/?>/g, (t) => (warn(`unsupported block left out: ${t}`), ""))
							.replace(/<\/?([a-z][\w-]*)\b[^>]*>/g, (t, name) => (KEEP.has(name) ? t : (t[1] !== "/" && warn(`unknown tag <${name}> removed`), ""))),
			)
			.join("");

	// Notion puts the text of some tags on their own lines: <h2 color="x">\nText\n</h2>. Join them.
	md = md.replace(/^<(p|h[1-4]|li|td|th|quote|image|video|audio|pdf|file|bookmark|embed|equation)\b([^>\n]*)>\n((?:[^\n]+\n)*?[^\n]+)\n<\/\1>$/gm, (_, tag, a, body) =>
		`<${tag}${a}>${body.replace(/\n/g, tag === "equation" ? " " : "<br />")}</${tag}>`);

	const out: string[] = [];
	let fence = "";
	let summary = "";
	let display: string[] | null = null;
	let table: { header: boolean; headerCol: boolean; row: number } | null = null;
	for (const line of md.split("\n")) {
		const t = line.trim();
		if (fence) {
			out.push(line);
			if (t.startsWith(fence) && t.replace(/[`~]/g, "") === "") fence = "";
			continue;
		}
		const f = t.match(/^(`{3,}|~{3,})/);
		if (f) { fence = f[1]; out.push(line); continue; }
		if (display) {
			if (t === "$$") { out.push("", tex(display.join("\n"), true), ""); display = null; } else display.push(line);
			continue;
		}
		if (t === "$$") { display = []; continue; }
		if (summary && t) { out.push(`<summary${classes(summary === "p" ? "" : `toggle-${summary}`)}>${inline(seg(t))}</summary>`, ""); summary = ""; continue; }
		if (table) {
			if (t === "</table>") { table = null; out.push("</table>", ""); continue; }
			if (/^<\/?colgroup|^<col\b/.test(t)) continue;
			let cell = 0;
			const tb = table;
			out.push(
				t
					.replace(/<tr\b([^>]*)>/g, (_, a) => (tb.row++, cell = 0, `<tr${classes(nc(attr(a, "color")))}>`))
					.replace(/<(td|th)\b([^>]*)>(.*?)<\/\1>/g, (_, tag, a, body) => {
						const th = tag === "th" || (tb.header && tb.row === 1) || (tb.headerCol && cell === 0) ? "th" : "td";
						cell++;
						return `<${th}${classes(nc(attr(a, "color")))}>${inline(seg(body))}</${th}>`;
					}),
			);
			continue;
		}
		let m: RegExpMatchArray | null;
		if (t === "<p />" || t === "<p/>" || t === "<empty-block/>") { out.push(""); continue; }
		if (/^<table-of-contents\b[^>]*\/>$/.test(t)) { out.push("", "%%TOC%%", ""); continue; }
		if ((m = t.match(/^<table\b([^>]*)>$/))) {
			table = { header: attr(m[1], "header-row") === "true", headerCol: attr(m[1], "header-column") === "true", row: 0 };
			out.push("", "<table>");
			continue;
		}
		if ((m = t.match(/^<h([1-4])\b([^>]*)>(.*)<\/h\1>$/))) {
			const c = nc(attr(m[2], "color"));
			out.push("", `${"#".repeat(+m[1])} ${c ? `<span class="${c}">${seg(m[3])}</span>` : seg(m[3])}`, "");
			continue;
		}
		if ((m = t.match(/^<p\b([^>]*)>(.*)<\/p>$/))) {
			const c = nc(attr(m[1], "color"));
			out.push(...(c ? ["", `<p class="${c}">${inline(seg(m[2]))}</p>`, ""] : [seg(m[2])]));
			continue;
		}
		if ((m = t.match(/^<li\b([^>]*)>(.*)<\/li>$/))) {
			const c = nc(attr(m[1], "color"));
			out.push(`- ${c ? `<span class="${c}">${seg(m[2])}</span>` : seg(m[2])}`);
			continue;
		}
		if (/^<\/?(?:ul|ol)\b[^>]*>$/.test(t)) { out.push(""); continue; }
		if ((m = t.match(/^<equation\b[^>]*>(.*)<\/equation>$/))) { out.push("", tex(m[1], true), ""); continue; }
		if ((m = t.match(/^<callout\b([^>]*)>(.*)$/))) {
			const icon = attr(m[1], "icon");
			out.push("", `<aside${classes("callout", nc(attr(m[1], "color") ?? "gray_bg"))}>${icon ? `<span class="callout-icon" aria-hidden="true">${esc(icon)}</span>` : ""}<div>`, "");
			if (m[2]) out.push(seg(m[2]));
			continue;
		}
		if (t === "</callout>") { out.push("", "</div></aside>", ""); continue; }
		if ((m = t.match(/^<toggle\b([^>]*)>(.*)$/))) {
			const level = attr(m[1], "heading") ?? "p";
			out.push("", `<details${classes("toggle", nc(attr(m[1], "color")))}>`);
			if (m[2]) out.push(`<summary${classes(level === "p" ? "" : `toggle-${level}`)}>${inline(seg(m[2]))}</summary>`, "");
			else summary = level;
			continue;
		}
		if (t === "</toggle>") { out.push("", "</details>", ""); continue; }
		if ((m = t.match(/^<quote\b([^>]*)>(.*)<\/quote>$/))) {
			const c = nc(attr(m[1], "color"));
			out.push(...(c ? ["", `<blockquote class="${c}"><p>${inline(seg(m[2]))}</p></blockquote>`, ""] : [`> ${seg(m[2])}`]));
			continue;
		}
		if ((m = t.match(/^<quote\b([^>]*)>$/))) { out.push("", `<blockquote${classes(nc(attr(m[1], "color")))}>`, ""); continue; }
		if (t === "</quote>") { out.push("", "</blockquote>", ""); continue; }
		if (/^<p\b[^>]*>$/.test(t)) { out.push("", `<div${classes(nc(attr(t, "color")))}>`, ""); continue; } // paragraph with children
		if (t === "</p>") { out.push("", "</div>", ""); continue; }
		if (/^<columns\b[^>]*>$/.test(t)) { out.push("", '<div class="columns">', ""); continue; }
		if (/^<column\b[^>]*>$/.test(t)) { out.push("", '<div class="column">', ""); continue; }
		if (/^<\/columns?>$/.test(t)) { out.push("", "</div>", ""); continue; }
		if ((m = t.match(/^<todo\b([^>]*)>(.*)<\/todo>$/))) { out.push(`- [${attr(m[1], "checked") === "true" ? "x" : " "}] ${seg(m[2])}`); continue; }
		if ((m = t.match(/^<(image|video|audio|pdf|file|bookmark|embed)\b([^>]*?)(?:\/>|>(.*)<\/\1>)$/))) {
			const src = attr(m[2], "source");
			if (src) { const l = local(src); out.push(...media(m[1], l, m[3] ?? "", size(l))); continue; }
		}
		if ((m = t.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) { const l = local(m[2]); out.push(...media("image", l, m[1], size(l))); continue; }
		out.push(seg(line));
	}

	return {
		markdown: out.join("\n").replace(/\n{3,}/g, "\n\n"),
		/** Run on the rendered HTML: puts math and the table of contents in. */
		post(html: string, headings: { depth: number; slug: string; text: string }[]) {
			const toc = `<nav class="toc" aria-label="Contents"><ul>${headings
				.map((h) => `<li class="toc-${h.depth}"><a href="#${h.slug}">${esc(h.text)}</a></li>`)
				.join("")}</ul></nav>`;
			return html
				// Numbers right-aligned in tables.
				.replace(/<td>([-+]?[$€£฿]?\d[\d,.]*\s?(?:%|[kKMB])?)<\/td>/g, '<td class="num">$1</td>')
				.replace(/<p>%%TOC%%<\/p>/g, toc)
				.replace(/<p>%%MATH(\d+)%%<\/p>/g, (_, i) => math[+i])
				.replace(/%%MATH(\d+)%%/g, (_, i) => math[+i]);
		},
	};
}
