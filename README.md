# Axo86's anime list

My anime list as a website: <https://axo86-list.pages.dev>. A searchable list with filters, a page for every title, favorite characters and episodes, statistics, and a panel where only I can change things.

Built with plain TypeScript and CSS, without a framework. It runs on Cloudflare: a Pages project gives it the address, a Worker does all the work, and the data lives in a D1 database. All three are named `axo86-list`.

## Running it

You need Node.js 22.19 or newer.

```
npm install
npm run db
npm start
```

The site opens at <http://localhost:8787>, with an empty list. To get into the panel at `/admin` on your own computer without GitHub, create a file named `.dev.vars` with the line `LOCAL_ADMIN=1`.

- `npm test` checks the import, scores, filters, search, signing in and every change the panel can make. `npm run check` checks the types.
- `npm run import -- list.csv` fills an empty list from an OglądajAnime export. Without `--save` it only looks the titles up. With it, it saves them and downloads the covers from AniList. Later exports go in through the panel, under "Add and import".
- A title the import does not recognise goes into `tools/known.json` with its MyAnimeList number.
- `npm run db` also adds new tables after a change in `migrations/`.

## Publishing

- `npm run deploy` sends the files to Pages first, then the Worker that links to them. If there is a new migration, run `npx wrangler d1 migrations apply axo86-list --remote` before it.
- The database on the computer and the one online are separate. A change in one does not show up in the other.
- Signing in online uses a GitHub OAuth app with the callback `<site address>/api/callback`. Its client ID and the number of the one GitHub account that may enter are in `wrangler.jsonc`. The secret is set with `npx wrangler secret put GITHUB_CLIENT_SECRET`.
- To run your own copy, put your own names, database ID, client ID and account number in `wrangler.jsonc` and `pages/wrangler.jsonc`.

## Where things are

- `shared/`: rules for scores, CSV, filters, search, the random draw and statistics
- `src/`: the site and the panel
- `worker/`: the server
- `pages/`: passes everything that is not a file from Pages to the Worker
- `migrations/`: the database
- `tools/`: the first import

The painting at the sides is in `public/media/` as a `.webp` picture and an `.mp4` film with the same name: `-s` for phones, no ending for ordinary screens, `-l` for large and dense ones.

A new folder in `public/` has to be added to `run_worker_first` in `wrangler.jsonc` and to `public/_routes.json`. A test watches over this.

## Pictures and rights

Anime covers, character portraits and episode stills belong to their owners, so they are not in this repository. They are kept only on my computer, in `public/img/` and `tools/covers/`, and publishing from a fresh copy would put the site online without them.

The font is LINE Seed JP, under the SIL Open Font License (`public/fonts/OFL.txt`). Data about titles comes from AniList. This is a personal fan project, not connected with any studio, publisher or service mentioned here.
