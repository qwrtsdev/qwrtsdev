import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { getCollection } from "astro:content";

export async function GET(context: APIContext) {
	const posts = (await getCollection("posts")).sort((a, b) => b.data.published.valueOf() - a.data.published.valueOf());
	return rss({
		title: "qwrtsdev blog",
		description: "Dev notes, tutorials, project logs and journal.",
		site: new URL("/blogs/", context.site),
		items: posts.map((p) => ({
			title: p.data.title,
			description: p.data.description,
			pubDate: p.data.published,
			link: `/blogs/${p.id}/`,
			categories: [p.data.category, ...p.data.tags],
		})),
	});
}
