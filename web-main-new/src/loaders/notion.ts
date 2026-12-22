// Build-time loader for the Notion "Blog" database.
// Read-only: only GET page markdown and POST data source query (a read).
import type { Loader } from "astro/loaders";
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { assetUrls, convert, FORMAT_VERSION } from "./notion-markdown";

const API = "https://api.notion.com/v1";
const NOTION_VERSION = "2026-03-11";
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Slugs that would collide with routes under /blogs/.
const RESERVED = new Set(["tags", "rss"]);
// Never list "Notes" here: it is private.
const PROPS = ["Title", "Status", "Published", "Slug", "Description", "Category", "Tags", "Lang", "Featured", "Updated", "OG Image"];
export const NOTION_HOSTED = /amazonaws\.com|X-Amz|notion-static\.com|notionusercontent\.com|file\.notion\.so/i;
export const DEFAULT_OG = "/og-default.png";

/** Covers are also saved as small WebP copies, so cards and the hero load only the size they need. */
const COVER_WIDTHS = [640, 1200];
const coverAt = (cover: string, w: number) => cover.replace(/(\.\w+)?$/, `-${w}.webp`);
export const coverSrcset = (cover: string) => COVER_WIDTHS.map((w) => `${coverAt(cover, w)} ${w}w`).join(", ");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = (p: any): string => (p?.title ?? p?.rich_text ?? []).map((t: any) => t.plain_text).join("").trim();
export const bangkokToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());

async function notion(token: string, path: string, init: RequestInit = {}): Promise<any> {
	for (let attempt = 1; ; attempt++) {
		let res: Response;
		try {
			res = await fetch(API + path, {
				...init,
				headers: { Authorization: `Bearer ${token}`, "Notion-Version": NOTION_VERSION, "Content-Type": "application/json" },
			});
		} catch (e) {
			if (attempt >= 4) throw new Error(`Notion: network error on ${path.split("?")[0]}: ${e}`);
			await sleep(1000 * attempt);
			continue;
		}
		if (res.ok) return res.json();
		if ((res.status === 429 || res.status >= 500) && attempt < 4) {
			await sleep((Number(res.headers.get("retry-after")) || attempt) * 1000);
			continue;
		}
		const hint =
			res.status === 401 ? " NOTION_TOKEN is wrong or revoked." :
			res.status === 404 ? " Is Blog shared with the integration? In Notion: Blog → ••• → Add connections → Blogs." : "";
		throw new Error(`Notion ${res.status} on ${path.split("?")[0]}.${hint} ${(await res.text()).slice(0, 300)}`);
	}
}

// ---------- loader ----------

export function notionLoader(): Loader {
	return {
		name: "notion",
		async load({ store, logger, renderMarkdown, parseData, config }) {
			const env = { ...process.env, ...import.meta.env };
			const token = env.NOTION_TOKEN;
			const ds = env.NOTION_DATA_SOURCE_ID;
			if (!token || !ds) throw new Error("NOTION_TOKEN or NOTION_DATA_SOURCE_ID is missing. Set both in .env (local) or in the host's environment variables.");
			// Draft preview only in `astro dev`; production builds ignore the flag.
			const drafts = import.meta.env.DEV && env.NOTION_INCLUDE_DRAFTS === "true";
			const today = bangkokToday();

			const pathOf = (rel: string) => new URL(`.${rel}`, config.publicDir);
			async function download(url: string, pageId: string): Promise<string> {
				const clean = new URL(url, "https://www.notion.so");
				const key = clean.origin + clean.pathname; // query string changes per request
				const dir = `/notion/${pageId}/`;
				const name = createHash("sha1").update(key).digest("hex").slice(0, 16);
				const have = existsSync(pathOf(dir)) && readdirSync(pathOf(dir)).find((f) => f.split(".")[0] === name);
				if (have) return dir + have;
				for (let attempt = 1; ; attempt++) {
					try {
						const res = await fetch(clean);
						if (!res.ok) throw new Error(`HTTP ${res.status}`);
						// Extension from the URL, else from Content-Type, so the host serves the right MIME type.
						const type = res.headers.get("content-type")?.match(/^\w+\/([\w.+-]+)/)?.[1];
						const ext = extname(clean.pathname).toLowerCase() || (type ? `.${type.replace("jpeg", "jpg").replace("svg+xml", "svg")}` : "");
						await mkdir(pathOf(dir), { recursive: true });
						await writeFile(pathOf(dir + name + ext), Buffer.from(await res.arrayBuffer()));
						return dir + name + ext;
					} catch (e) {
						if (attempt >= 3) throw new Error(`Could not download a file of page ${pageId} (${key}): ${e}`);
						await sleep(1000 * attempt);
					}
				}
			}

			// 1. Query
			const qs = PROPS.map((p) => `filter_properties=${encodeURIComponent(p)}`).join("&");
			const body: Record<string, unknown> = { sorts: [{ property: "Published", direction: "descending" }], page_size: 100 };
			if (!drafts) body.filter = { and: [
				{ property: "Status", status: { equals: "Published" } },
				{ property: "Published", date: { on_or_before: today } },
			] };
			const pages: any[] = [];
			let cursor: string | undefined;
			do {
				const r = await notion(token, `/data_sources/${ds}/query?${qs}`, { method: "POST", body: JSON.stringify({ ...body, start_cursor: cursor }) });
				pages.push(...r.results);
				cursor = r.has_more ? r.next_cursor : undefined;
			} while (cursor);

			// 2. Validate
			const bySlug = new Map<string, string>();
			const posts: { page: any; slug: string; title: string; raw: Record<string, any> }[] = [];
			for (const page of pages) {
				const p = page.properties;
				const raw = {
					title: text(p.Title),
					slug: text(p.Slug),
					description: text(p.Description),
					category: p.Category?.select?.name,
					lang: p.Lang?.select?.name,
					published: p.Published?.date?.start,
				};
				const name = raw.title || page.id;
				if (!drafts) {
					if (p.Status?.status?.name !== "Published" || !raw.published || raw.published.slice(0, 10) > today) continue;
					const missing = Object.entries(raw).filter(([, v]) => !v).map(([k]) => k);
					if (missing.length) { logger.warn(`Skipped "${name}": empty ${missing.join(", ")}`); continue; }
					if (!SLUG_RE.test(raw.slug)) { logger.warn(`Skipped "${name}": invalid Slug "${raw.slug}"`); continue; }
					if (raw.lang !== "th" && raw.lang !== "en") { logger.warn(`Skipped "${name}": Lang must be th or en`); continue; }
				}
				const slug = SLUG_RE.test(raw.slug) ? raw.slug : page.id;
				if (RESERVED.has(slug)) throw new Error(`Post "${name}" uses slug "${slug}", which is a site route. Change its Slug.`);
				if (bySlug.has(slug)) throw new Error(`Posts "${bySlug.get(slug)}" and "${name}" share the slug "${slug}". Slugs must be unique.`);
				bySlug.set(slug, name);
				posts.push({ page, slug, title: name, raw });
			}

			// 3-5. Bodies, files, render. ponytail: one post at a time, stays under Notion's 3 req/s; parallelize if builds get slow.
			const entries = [];
			for (const { page, slug, title, raw } of posts) {
				const updated: string = page.last_edited_time;
				const digest = `${updated}:${FORMAT_VERSION}:${page.id}`;
				const prev = store.get(slug);
				if (prev?.digest === digest && (prev.data.assets as string[]).every((a) => existsSync(pathOf(a)))) {
					entries.push(prev);
					continue;
				}
				const res = await notion(token, `/pages/${page.id}/markdown?markdown_version=v2`);
				if (res.truncated) logger.warn(`"${title}": body truncated by Notion`);
				if (res.unknown_block_ids?.length) logger.warn(`"${title}": ${res.unknown_block_ids.length} unsupported block(s) left out`);

				const files = new Map<string, string>();
				let firstImage: string | undefined;
				for (const { url, image } of assetUrls(res.markdown)) {
					if (files.has(url)) continue;
					// Images are always copied; other media only when Notion hosts them (signed URLs expire in 1 h).
					files.set(url, image || NOTION_HOSTED.test(url) ? await download(url, page.id) : url);
					if (image) firstImage ??= files.get(url);
				}
				const sizes = new Map<string, { width: number; height: number }>();
				for (const { url, image } of assetUrls(res.markdown)) {
					const local = files.get(url);
					if (!image || !local?.startsWith("/notion/") || sizes.has(local)) continue;
					const { width, height } = await sharp(fileURLToPath(pathOf(local))).metadata().catch(() => ({ width: 0, height: 0 }));
					if (width && height) sizes.set(local, { width, height });
				}
				const { markdown, post } = convert(res.markdown, (u) => files.get(u) ?? u, (m) => logger.warn(`"${title}": ${m}`), (l) => sizes.get(l));
				const cover = page.cover ? await download(page.cover[page.cover.type].url, page.id) : null;
				const coverSizes = cover ? COVER_WIDTHS.map((w) => coverAt(cover, w)) : [];
				for (const [i, out] of coverSizes.entries())
					if (!existsSync(pathOf(out)))
						await sharp(fileURLToPath(pathOf(cover!)))
							.resize({ width: COVER_WIDTHS[i], withoutEnlargement: true })
							.webp({ quality: 78 })
							.toFile(fileURLToPath(pathOf(out)));
				const ogProp = page.properties["OG Image"]?.url;
				const ogImage = (ogProp && (await download(ogProp, page.id))) || cover || firstImage || DEFAULT_OG;
				const assets = [...files.values(), cover, ...coverSizes, ogImage].filter((a): a is string => !!a && a.startsWith("/notion/"));

				const data = await parseData({
					id: slug,
					data: {
						title: raw.title || "Untitled",
						description: raw.description || "",
						published: raw.published || page.created_time,
						updated,
						category: raw.category || "Uncategorized",
						tags: (page.properties.Tags?.multi_select ?? []).map((t: any) => t.name),
						lang: raw.lang === "th" ? "th" : "en",
						featured: !!page.properties.Featured?.checkbox,
						cover,
						ogImage,
						assets,
						notionId: page.id,
					},
				});
				const rendered = await renderMarkdown(markdown);
				rendered.html = post(rendered.html, rendered.metadata?.headings ?? []);
				entries.push({ id: slug, data, digest, rendered });
			}

			// 6. Swap the store only after everything succeeded.
			store.clear();
			for (const e of entries) store.set(e);
			logger.info(`${entries.length} ${drafts ? "post(s) incl. drafts" : "live post(s)"} from Notion`);
		},
	};
}
