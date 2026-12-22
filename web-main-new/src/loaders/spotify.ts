// Loader for /music: tracks from the public Spotify embed of the playlist (no API key, no Premium).
// Runs once per build, and once when `astro dev` starts (type `s` + Enter to fetch again), not on every page load.
// ponytail: the embed's __NEXT_DATA__ is not a public API; if Spotify changes it, the page falls back to the
// empty state with a warning. Swap to the Web API (client credentials) if that happens often.
import type { Loader } from "astro/loaders";

const playlistId = import.meta.env.SPOTIFY_PLAYLIST_ID || "5Ruk4LEhjCofK2TQGEe5KP";
export const playlistUrl = `https://open.spotify.com/playlist/${playlistId}`;

export function spotifyLoader(): Loader {
	return {
		name: "spotify",
		async load({ store, logger, parseData }) {
			let list: { uri: string; title: string; subtitle: string }[] = [];
			try {
				const html = await (await fetch(`https://open.spotify.com/embed/playlist/${playlistId}`)).text();
				const data = JSON.parse(html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1] ?? "null");
				list = (data?.props?.pageProps?.state?.data?.entity?.trackList ?? []).filter((t: any) => t.uri?.startsWith("spotify:track:"));
			} catch (e) {
				// Keep the last good list rather than wiping it.
				logger.warn(`could not read the Spotify embed: ${e}`);
				return;
			}
			const tracks = await Promise.all(
				list.map(async (t, order) => {
					const url = `https://open.spotify.com/track/${t.uri.split(":")[2]}`;
					// Cover via oEmbed (public). Its 300px thumbnail id also serves the 640px size on i.scdn.co.
					const thumb: string | undefined = await fetch(`https://open.spotify.com/oembed?url=${url}`)
						.then((r) => r.json())
						.then((o) => o.thumbnail_url)
						.catch(() => undefined);
					const hash = thumb?.match(/ab67616d0000\w{4}(\w+)$/)?.[1];
					const data = { order, name: t.title, artists: t.subtitle, url, cover: hash ? `https://i.scdn.co/image/ab67616d0000b273${hash}` : undefined };
					return { id: t.uri, data: await parseData({ id: t.uri, data }) };
				}),
			);
			store.clear();
			for (const t of tracks) store.set(t);
			logger.info(`${tracks.length} track(s) from the Spotify embed`);
			if (!tracks.length) logger.warn("no tracks: /music shows the empty state.");
		},
	};
}
