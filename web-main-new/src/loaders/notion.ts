// Build-time loader for the Notion "Blog" database.
// Read-only: only GET page markdown and POST data source query (a read).
import type { Loader } from "astro/loaders";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { assetUrls, convert, FORMAT_VERSION } from "./notion-markdown";

const API = "https://api.notion.com/v1";
const NOTION_VERSION = "2026-03-11";
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Slugs that would collide with routes under /blogs/.
const RESERVED = new Set(["tags", "category", "rss"]);
// Never list "Notes" here: it is private.
const PROPS = ["Title", "Status", "Published", "Slug", "Description", "Category", "Tags", "Lang", "Featured", "Updated", "OG Image"];
export const NOTION_HOSTED = /amazonaws\.com|X-Amz|notion-static\.com|notionusercontent\.com|file\.notion\.so/i;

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

// Link previews: the post's image cropped to 1200x630, with the site logo in the top-right corner.
// Only the shared preview carries the logo; the image on the page is untouched.
const OG = { width: 1200, height: 630, logoWidth: 140, margin: 40, shadow: 24 };

/** The site logo (the PNG inside public/favicon.ico), trimmed to the mark itself so the margins are real, with no
 *  background, only a soft shadow so the white logo still reads on light images. The shadow overhangs the logo by OG.shadow. */
async function ogBadge(publicDir: URL): Promise<Buffer> {
	const ico = await readFile(new URL("./favicon.ico", publicDir));
	// ICO header (6 bytes), then the first image entry: its byte size at 14, its offset at 18.
	const png = ico.subarray(ico.readUInt32LE(18), ico.readUInt32LE(18) + ico.readUInt32LE(14));
	const trimmed = await sharp(png).trim().toBuffer();
	const logo = await sharp(trimmed).resize({ width: OG.logoWidth }).png().toBuffer();
	const pad = { top: OG.shadow, bottom: OG.shadow, left: OG.shadow, right: OG.shadow, background: { r: 0, g: 0, b: 0, alpha: 0 } };
	// Shadow: the logo turned black at 45% opacity, blurred with room to fade out, nudged down a little.
	const shadow = await sharp(logo).extend(pad).negate({ alpha: false }).ensureAlpha().linear([1, 1, 1, 0.45], [0, 0, 0, 0]).blur(10).png().toBuffer();
	return sharp(shadow).composite([{ input: logo, top: OG.shadow - 4, left: OG.shadow }]).png().toBuffer();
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
			const badge = await ogBadge(config.publicDir);
			// In file names and the cache key: a new favicon makes new preview images (old ones are cleaned up below).
			const badgeId = createHash("sha1").update(badge).digest("hex").slice(0, 8);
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
				const digest = `${updated}:${FORMAT_VERSION}:${page.id}:${badgeId}`;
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
				// Link-preview image: OG Image property, else the cover, else the first image; none = no og:image.
				const ogSource = (ogProp && (await download(ogProp, page.id))) || cover || firstImage || null;
				let ogImage = ogSource;
				if (ogSource?.startsWith("/notion/")) {
					const out = `${ogSource.replace(/\.\w+$/, "")}-og-${badgeId}.jpg`;
					try {
						if (!existsSync(pathOf(out)))
							await sharp(fileURLToPath(pathOf(ogSource)))
								.resize(OG.width, OG.height, { fit: "cover" })
								// Logo's own top-right corner sits OG.margin from the image's; its shadow overhangs by OG.shadow.
								.composite([{ input: badge, top: OG.margin - OG.shadow + 4, left: OG.width - OG.margin - OG.logoWidth - OG.shadow }])
								.jpeg({ quality: 82 })
								.toFile(fileURLToPath(pathOf(out)));
						ogImage = out;
					} catch (e) {
						logger.warn(`"${title}": link-preview image without logo (${e})`);
					}
				}
				const assets = [...files.values(), cover, ...coverSizes, ogSource, ogImage].filter((a): a is string => !!a && a.startsWith("/notion/"));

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

			// 7. Delete downloaded files no post uses any more: removed or unpublished posts, replaced images.
			const keep = new Set(entries.flatMap((e) => e.data.assets as string[]));
			let removed = 0;
			for (const dir of existsSync(pathOf("/notion/")) ? readdirSync(pathOf("/notion/")) : []) {
				for (const file of readdirSync(pathOf(`/notion/${dir}/`)))
					if (!keep.has(`/notion/${dir}/${file}`)) (rmSync(pathOf(`/notion/${dir}/${file}`)), removed++);
				if (!readdirSync(pathOf(`/notion/${dir}/`)).length) rmSync(pathOf(`/notion/${dir}/`), { recursive: true });
			}
			if (removed) logger.info(`removed ${removed} unused file(s) from public/notion/`);
		},
	};
}
