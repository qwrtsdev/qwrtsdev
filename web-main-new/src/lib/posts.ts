import { getCollection, type CollectionEntry } from "astro:content";

type Post = CollectionEntry<"posts">;

export const newestPosts = async () =>
	(await getCollection("posts")).sort((a, b) => b.data.published.valueOf() - a.data.published.valueOf());

export const categoriesOf = (posts: Post[]) => [...new Set(posts.map((p) => p.data.category))].sort();

/** URL part for a tag or category: "Project Log" -> "project-log". Drops characters that would break the path. */
const slug = (name: string) => name.trim().toLowerCase().replace(/[\s/?#%]+/g, "-");
export const categoryHref = (category: string) => `/blogs/category/${slug(category)}/`;
export const tagHref = (tag: string) => `/blogs/tags/${slug(tag)}/`;
