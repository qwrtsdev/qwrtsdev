# qwrts.dev

Personal site: Astro (static) and Tailwind CSS v4, hosted on Vercel.

- **Blog** (`/blogs`): a Notion database, read at build time by `src/loaders/notion.ts`.
- **Music** (`/music`): a public Spotify playlist, read at build time by `src/loaders/spotify.ts`.
- **Gallery** (`/gallery`): every image in `assets/gallery/`.
- **Rebuilds**: `src/pages/api/rebuild.ts` starts a deploy when a post changes in Notion (webhook) and once a day (`vercel.json`).

## Commands

| Command | Action |
| :-- | :-- |
| `npm run dev` | Dev server at `localhost:4321` (`-- --host` for other devices). Type `s` + Enter to fetch Notion and Spotify again. |
| `npm run build` | Production build |
| `npm test` | Checks the Notion converter against a saved response |

`dev` and `build` first strip metadata from new gallery photos. Run `node scripts/strip-gallery-metadata.mjs` before committing photos added while the dev server was running.

## Environment variables

| Name | Where | |
| :-- | :-- | :-- |
| `NOTION_TOKEN`, `NOTION_DATA_SOURCE_ID` | `.env`, Vercel | Required |
| `SPOTIFY_PLAYLIST_ID` | `.env`, Vercel | Optional, another playlist |
| `NOTION_INCLUDE_DRAFTS=true` | `.env` | Shows drafts in dev |
| `VERCEL_DEPLOY_HOOK`, `NOTION_WEBHOOK_SECRET`, `CRON_SECRET` | Vercel | For `/api/rebuild` |
