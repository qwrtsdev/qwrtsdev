import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { notionLoader } from "./loaders/notion";
import { spotifyLoader } from "./loaders/spotify";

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
		ogImage: z.string().nullable(),
		assets: z.array(z.string()),
		/** Lets /api/rebuild tell which Notion pages are live. */
		notionId: z.string(),
	}),
});

// /music: the Spotify playlist, fetched once per build (see loaders/spotify.ts).
const tracks = defineCollection({
	loader: spotifyLoader(),
	schema: z.object({
		/** Position in the playlist: the collection itself doesn't keep order. */
		order: z.number(),
		name: z.string(),
		artists: z.string(),
		url: z.string(),
		cover: z.string().optional(),
	}),
});

export const collections = { posts, tracks };
