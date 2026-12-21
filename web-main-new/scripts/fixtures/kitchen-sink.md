Intro paragraph with <b>bold</b>, <i>italic</i>, <s>strike</s>, <u>underline</u>, <code>inline code</code>, a [link](https://astro.build), <span color="red">red text</span>, <span color="blue_bg">blue background</span>, inline math $E = mc^2$, and a date <date start="2026-12-21" />. ภาษาไทยก็แสดงได้ด้วย

Hard line break here<br />second line after the break.

<table-of-contents />

# Heading 1

## Heading 2

### Heading 3

#### Heading 4

<h2 color="purple">
Purple heading
</h2>

<p color="yellow_bg">
A paragraph with a yellow background block color.
</p>

<p />

## Lists

- Bullet one
- Bullet two
  - Nested bullet
    - Deeper bullet
- Bullet three

1. First
2. Second
   1. Nested a
   2. Nested b
3. Third

- [ ] Todo not done
- [x] Todo done

## Quotes and callouts

> A simple quote.

<quote color="gray_bg">
A quote with children

- child bullet inside the quote
</quote>

<callout icon="💡" color="gray_bg">
Gray callout with <b>bold</b> text.
</callout>

<callout icon="⚠️" color="yellow_bg">
Yellow warning callout

- with a child list
</callout>

<callout icon="🚨" color="red_bg">
Red callout.
</callout>

## Toggles

<toggle>
Click to open this toggle

Hidden paragraph inside.

- hidden bullet
</toggle>

<toggle heading="h3">
Toggle heading 3

Content under a toggle heading.
</toggle>

---

## Code

```bash
sudo dnf install nodejs
npm create astro@latest
```

```ts
const greet = (name: string): string => `Hello ${name}`;
console.log(greet("qwrts"));
```

## Math

$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$

## Tables

| Name | Lang | Stars |
| --- | --- | --- |
| Astro | TS | 50k |
| Flutter | Dart | 170k |

<table header-row="true">
<tr color="blue_bg">
<td>
<b>Styled</b>
</td>
<td>
table
</td>
</tr>
<tr>
<td>
cell <span color="red">red</span>
</td>
<td>
<code>code</code>
</td>
</tr>
</table>

## Columns

<columns>
<column>
Left column text.
</column>
<column>
Right column text.
</column>
</columns>

## Media

![A laptop on a desk](https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=1200)

<bookmark source="https://docs.astro.build" />

<video source="https://www.youtube.com/watch?v=dQw4w9WgXcQ">
A YouTube video
</video>

<embed source="https://codepen.io/pen/" />

The end.
