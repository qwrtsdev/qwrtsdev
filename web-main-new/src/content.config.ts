import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { notionLoader } from "./loaders/notion";

const posts = defineCollection({
	loader: notionLoader(),
	schema: z.object({
		title: z.string(),
		description: z.string(),
		published: z.coerce.date(),
		updated: z.coerce.date(),
		category: z.string(),
		tags: z.array(z.string()),
		lang: z.enum(["th", "en"]),
		featured: z.boolean(),
		cover: z.string().nullable(),
		ogImage: z.string(),
		assets: z.array(z.string()),
		/** Lets /api/rebuild tell which Notion pages are live. */
		notionId: z.string(),
	}),
});

export const collections = { posts };
