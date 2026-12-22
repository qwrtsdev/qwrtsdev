import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { newestPosts } from "../../lib/posts";

export async function GET(context: APIContext) {
	return rss({
		title: "qwrtsdev blog",
		description: "Dev notes, tutorials, project logs and journal.",
		site: new URL("/blogs/", context.site),
		items: (await newestPosts()).map((p) => ({
			title: p.data.title,
			description: p.data.description,
			pubDate: p.data.published,
			link: `/blogs/${p.id}/`,
			categories: [p.data.category, ...p.data.tags],
		})),
	});
}
