// Loader for /music: tracks from the public Spotify embed of the playlist (no API key, no Premium).
// Runs once per build, and once when `astro dev` starts (type `s` + Enter to fetch again), not on every page load.
// ponytail: the embed's __NEXT_DATA__ is not a public API; if Spotify changes it, the page falls back to the
// empty state with a warning. Swap to the Web API (client credentials) if that happens often.
import type { Loader } from "astro/loaders";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { download } from "./download";

const playlistId = import.meta.env.SPOTIFY_PLAYLIST_ID || "5Ruk4LEhjCofK2TQGEe5KP";
export const playlistUrl = `https://open.spotify.com/playlist/${playlistId}`;

// Covers are downloaded here once and saved as small WebP copies (public/music/, git-ignored), so neither the
// dev server nor the image pipeline fetches i.scdn.co per size: that CDN drops requests now and then.
const COVER_WIDTHS = [240, 360, 480];
export const coverSrcset = (cover: string) => COVER_WIDTHS.map((w) => `${cover}-${w}.webp ${w}w`).join(", ");

export function spotifyLoader(): Loader {
	return {
		name: "spotify",
		async load({ store, logger, parseData, config }) {
			const pathOf = (rel: string) => fileURLToPath(new URL(`.${rel}`, config.publicDir));
			// Returns the cover's base path (add -240.webp etc.), or undefined if it can't be fetched: the card then shows the title.
			async function saveCover(hash: string): Promise<string | undefined> {
				const base = `/music/${hash}`;
				if (COVER_WIDTHS.every((w) => existsSync(pathOf(`${base}-${w}.webp`)))) return base;
				try {
					const { bytes } = await download(`https://i.scdn.co/image/ab67616d0000b273${hash}`);
					await mkdir(pathOf("/music/"), { recursive: true });
					for (const w of COVER_WIDTHS)
						await sharp(bytes).resize({ width: w, withoutEnlargement: true }).webp({ quality: 78 }).toFile(pathOf(`${base}-${w}.webp`));
					return base;
				} catch (e) {
					logger.warn(`cover ${hash}: ${e}`);
				}
			}

			let list: { uri: string; title: string; subtitle: string }[];
			try {
				const html = (await download(`https://open.spotify.com/embed/playlist/${playlistId}`)).bytes.toString();
				const data = JSON.parse(html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1] ?? "null");
				list = (data?.props?.pageProps?.state?.data?.entity?.trackList ?? []).filter((t: any) => t.uri?.startsWith("spotify:track:"));
				if (!list.length) throw new Error("no tracks found");
			} catch (e) {
				logger.warn(`could not read the Spotify embed, keeping the last good list: ${e}`);
				return;
			}
			const tracks = await Promise.all(
				list.map(async (t, order) => {
					const url = `https://open.spotify.com/track/${t.uri.split(":")[2]}`;
					// Cover via oEmbed (public). Its 300px thumbnail id also serves the 640px original on i.scdn.co.
					const thumb: string | undefined = await fetch(`https://open.spotify.com/oembed?url=${url}`)
						.then((r) => r.json())
						.then((o) => o.thumbnail_url)
						.catch(() => undefined);
					const hash = thumb?.match(/ab67616d0000\w{4}(\w+)$/)?.[1];
					const data = { order, name: t.title, artists: t.subtitle, url, cover: hash && (await saveCover(hash)) };
					return { id: t.uri, data: await parseData({ id: t.uri, data }) };
				}),
			);
			store.clear();
			for (const t of tracks) store.set(t);
			logger.info(`${tracks.length} track(s) from the Spotify embed`);

			// Delete covers of songs no longer in the playlist.
			const keep = new Set(tracks.flatMap((t) => (t.data.cover ? COVER_WIDTHS.map((w) => `${t.data.cover}-${w}.webp`) : [])));
			const old = existsSync(pathOf("/music/")) ? readdirSync(pathOf("/music/")).filter((f) => !keep.has(`/music/${f}`)) : [];
			for (const f of old) rmSync(pathOf(`/music/${f}`));
			if (old.length) logger.info(`removed ${old.length} unused cover file(s) from public/music/`);
		},
	};
}
