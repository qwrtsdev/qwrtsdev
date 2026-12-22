// Removes all metadata (EXIF: camera, date and time, location; XMP; IPTC; ICC) from the photos in assets/gallery/,
// in place. Runs before `npm run dev` and `npm run build`; run it by hand before committing new photos:
//   node scripts/strip-gallery-metadata.mjs
// The site itself never serves metadata (its WebP copies have none); this keeps it out of git too.
// Photos are turned upright first, since the rotation lives in the metadata being removed.
// Each file is re-encoded once (JPEG quality 92); files without metadata are skipped, so reruns change nothing.
import { readdir, rename } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const dir = fileURLToPath(new URL("../assets/gallery/", import.meta.url));
const files = (await readdir(dir)).filter((f) => /\.(jpe?g|png|webp|avif)$/i.test(f));
const options = { jpeg: { quality: 92, mozjpeg: true }, png: {}, webp: { quality: 92 }, heif: { compression: "av1", quality: 70 } }; // sharp reports AVIF as "heif"

let cleaned = 0;
for (const name of files) {
	const file = dir + name;
	const meta = await sharp(file).metadata();
	if (!(meta.exif || meta.xmp || meta.iptc || meta.icc || (meta.orientation ?? 1) > 1)) continue;
	const tmp = `${dir}.${name}.tmp`;
	await sharp(file).rotate().toFormat(meta.format, options[meta.format]).toFile(tmp);
	await rename(tmp, file);
	cleaned++;
}
if (cleaned) console.log(`[gallery] removed metadata from ${cleaned} photo(s)`);
