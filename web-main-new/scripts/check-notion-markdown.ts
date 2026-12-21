// Self-check for the Notion markdown converter. Run: node scripts/check-notion-markdown.ts
// fixtures/kitchen-sink.md is a real API response (GET /pages/{id}/markdown?markdown_version=v2).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assetUrls, convert } from "../src/loaders/notion-markdown.ts";

const warnings: string[] = [];
const warn = (m: string) => warnings.push(m);

// 1. Real page
const real = readFileSync(new URL("./fixtures/kitchen-sink.md", import.meta.url), "utf8");
const { markdown: md, post } = convert(real, (u) => u, warn);
assert.match(md, /<span class="n-red">red text<\/span>/);
assert.match(md, /^## <span class="n-purple">Purple heading<\/span>$/m);
assert.match(md, /^<p class="n-yellow-bg">A paragraph with a yellow background block color\.<\/p>$/m);
assert.match(md, /<aside class="callout n-yellow-bg"><span class="callout-icon" aria-hidden="true">⚠️<\/span><div>\n\nYellow warning callout\n\n- with a child list\n\n<\/div><\/aside>/);
assert.match(md, /<details class="toggle">\n<summary>Click to open this toggle<\/summary>\n\nHidden paragraph inside\./);
assert.match(md, /<summary class="toggle-h3">Toggle heading 3<\/summary>/);
assert.match(md, /<blockquote class="n-gray-bg">\n\nA quote with children/);
assert.match(md, /<tr class="n-blue-bg">\n<th><b>Styled<\/b><\/th>/);
assert.match(md, /<td>cell <span class="n-red">red<\/span><\/td>/);
assert.match(md, /<div class="columns">\n\n<div class="column">\n\nLeft column text\./);
assert.match(md, /<iframe src="https:\/\/www.youtube-nocookie.com\/embed\/dQw4w9WgXcQ"/);
assert.match(md, /<figure class="n-bookmark"><a href="https:\/\/docs.astro.build">/);
assert.match(md, /^%%TOC%%$/m);
assert.match(md, /The end\.\n?$/);
const html = post(`<p>%%TOC%%</p><p>a %%MATH0%% b</p><p>%%MATH1%%</p><td>50k</td><td>Astro</td>`, [{ depth: 2, slug: "lists", text: "Lists" }]);
assert.match(html, /<nav class="toc"[^>]*><ul><li class="toc-2"><a href="#lists">Lists<\/a><\/li><\/ul><\/nav>/);
assert.match(html, /<p>a <span class="katex">/);
assert.match(html, /<td class="num">50k<\/td><td>Astro<\/td>/);
assert.match(html, /^<nav[\s\S]*<\/p><span class="katex-display">/);
assert.deepEqual(warnings, []);

// 2. Signed Notion file URLs get replaced, unknown tags are removed with a warning
const signed = "https://prod-files-secure.s3.us-west-2.amazonaws.com/a/pic.png?X-Amz-Signature=1";
const body = `<image source="${signed}">\nA <i>cat</i>\n</image>\n\n<unknown url="https://notion.so/1" alt="x" />\n\n<foo>kept text</foo>\n\n\`\`\`bash\necho <toggle>\n\`\`\``;
assert.deepEqual(assetUrls(body).map((a) => a.url), [signed]);
const out = convert(body, (u) => (u === signed ? "/notion/p/pic.png" : u), warn).markdown;
assert.match(out, /<img src="\/notion\/p\/pic.png" alt="A cat"[^>]*><figcaption>A <i>cat<\/i><\/figcaption>/);
assert.match(out, /^kept text$/m);
assert.match(out, /```bash\necho <toggle>\n```/);
assert.ok(!/amazonaws|X-Amz/.test(out));
assert.equal(warnings.length, 2, warnings.join("; "));
console.log("notion markdown: ok");
