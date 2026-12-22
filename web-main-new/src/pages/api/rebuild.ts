// Starts a site rebuild (Vercel Deploy Hook) when a post changes in Notion, and once a day.
// The only on-demand route: every page stays static.
// Env (Vercel only): VERCEL_DEPLOY_HOOK, NOTION_WEBHOOK_SECRET, CRON_SECRET, plus NOTION_TOKEN and NOTION_DATA_SOURCE_ID.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { createHmac, timingSafeEqual } from "node:crypto";
import { bangkokToday, NOTION_VERSION } from "../../consts";

export const prerender = false;

const env = process.env;
const bare = (id = "") => id.replaceAll("-", "");
const skip = (why: string) => new Response(`skipped: ${why}`);
const denied = () => new Response(null, { status: 401 });
// Constant-time, so a secret can't be guessed from response times.
const same = (a: string, b: string) => {
	const x = Buffer.from(a), y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
};

// Vercel drops older builds from the same hook, so a burst of edits ends in one build.
async function rebuild() {
	const r = await fetch(env.VERCEL_DEPLOY_HOOK!, { method: "POST" });
	return new Response(r.ok ? "rebuilding" : "deploy hook failed", { status: r.ok ? 202 : 502 });
}

// Vercel Cron (vercel.json), daily: posts dated today go live with no edit to trigger them.
export const GET: APIRoute = ({ request }) =>
	env.CRON_SECRET && same(request.headers.get("authorization") ?? "", `Bearer ${env.CRON_SECRET}`) ? rebuild() : denied();

// Notion webhook (integration settings → Webhooks).
export const POST: APIRoute = async ({ request }) => {
	const raw = await request.text();
	let event: any;
	try { event = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }

	// One-time handshake: copy this token from the Vercel logs into Notion's "Verify" box, then save it as
	// NOTION_WEBHOOK_SECRET. Closed once that is set, so nobody else can plant a token in the logs.
	const secret = env.NOTION_WEBHOOK_SECRET;
	if (event?.verification_token && !secret) {
		console.log(`Notion verification_token: ${event.verification_token}`);
		return skip("handshake");
	}

	const want = `sha256=${createHmac("sha256", secret ?? "").update(raw).digest("hex")}`;
	if (!secret || !same(request.headers.get("x-notion-signature") ?? "", want)) return denied();
	if (event.entity?.type !== "page") return skip("not a page");

	// Live now: any change counts (edit, unpublish, delete).
	const pageId = bare(event.entity.id);
	if ((await getCollection("posts")).some((p) => bare(p.data.notionId) === pageId)) return rebuild();

	// Not live: rebuild only if it should be. Drafts and future posts never trigger a build.
	// Only these two properties are read: "Notes" stays private.
	const qs = ["Status", "Published"].map((p) => `filter_properties=${encodeURIComponent(p)}`).join("&");
	const res = await fetch(`https://api.notion.com/v1/pages/${event.entity.id}?${qs}`, {
		headers: { Authorization: `Bearer ${env.NOTION_TOKEN}`, "Notion-Version": NOTION_VERSION },
	});
	if (!res.ok) return skip(`notion ${res.status}`);
	const page = await res.json();
	const due =
		bare(page.parent?.data_source_id) === bare(env.NOTION_DATA_SOURCE_ID) &&
		!page.in_trash &&
		page.properties?.Status?.status?.name === "Published" &&
		(page.properties?.Published?.date?.start ?? "9").slice(0, 10) <= bangkokToday();
	return due ? rebuild() : skip("not a live post");
};
