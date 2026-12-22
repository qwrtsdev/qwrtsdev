export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with up to 3 tries. */
export async function download(url: string | URL): Promise<{ type: string; bytes: Buffer }> {
	for (let attempt = 1; ; attempt++) {
		try {
			const res = await fetch(url);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return { type: res.headers.get("content-type") ?? "", bytes: Buffer.from(await res.arrayBuffer()) };
		} catch (e) {
			if (attempt >= 3) throw e;
			await sleep(1000 * attempt);
		}
	}
}
