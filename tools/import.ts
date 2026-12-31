/**
 * Loads the OglądajAnime export into the local database:
 *   npm run import -- list.csv                 shows what would change
 *   npm run import -- list.csv --save          saves it
 *   npm run import -- list.csv --notes x.json --entries y.json
 *                                              also fills notes that are still empty and adds titles that were added by hand
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { getPlatformProxy } from 'wrangler';
import { facts as from, type Facts, get, JOIN, likeness, type Media, SURE, titles as titlesOn, wait } from '../shared/anilist.ts';
import { compare, type Known, readCsv, type Row } from '../shared/csv.ts';
import { mainColor } from '../shared/pictures.ts';
import type { Status } from '../shared/rules.ts';

const { values: flag, positionals: [file] } = parseArgs({ allowPositionals: true, options: { save: { type: 'boolean' }, big: { type: 'boolean' }, notes: { type: 'string' }, entries: { type: 'string' } } });
if (!file) throw new Error('Give the CSV file: npm run import -- list.csv');
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url).href), IMG = '../public/img/';
const json = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8'));

/** Checked by hand: MAL number for a CSV title, or facts for titles MAL does not list. `like` borrows studio, genres and series from another title. */
interface Special { mal?: number; en?: string; cover?: string; aired?: string; like?: number; minutes?: number }
interface Note {
  refinedScore: number | null; noScore: boolean; highlight: boolean; topOrder: number | null; review: string | null;
  progress: { baseStatus: string; baseWatched: number; status: string; watched: number } | null;
  favoriteCharacter: string | null; favoriteCharacterImage: string | null; favoriteCharacterScore: number | null;
  bestEpisode: number | null; bestEpisodeTitle: string | null; bestEpisodeScore: number | null;
}

/** A title added by hand, from an earlier version of the list. */
interface Manual { title: string; malId: number; status: string; watched: number; total: number; type: string }
const OLD: Record<string, Status> = { Watching: 'watching', Completed: 'done', 'On hold': 'paused', Dropped: 'dropped', 'Plan to Watch': 'planned' };

const rows = readCsv(readFileSync(file, 'utf8')), special = json<Record<string, number | Special>>(here('known.json'));
const { env, dispose } = await getPlatformProxy<Env>({ configPath: here('../wrangler.jsonc') });
const db = env.DB;
const known = (await db.prepare('SELECT id, csv_title title, status, csv_score score, seen, episodes, type, mal, color FROM titles WHERE csv_title IS NOT NULL').all<Known & { mal: number | null; color: string | null }>()).results;
const manual = (await db.prepare('SELECT id, name_jp title, status, csv_score score, seen, episodes, type, mal, color FROM titles WHERE csv_title IS NULL').all<Known & { mal: number | null; color: string | null }>()).results;
const diff = compare(known, rows);
console.log(`${rows.length} titles in the file: ${diff.added.length} new, ${diff.changed.length} changed, ${diff.missing.length} no longer on the list (they stay here)`);
for (const c of diff.changed) console.log(`  ${c.before.title}: ${c.before.status} ${c.before.seen}/${c.before.episodes} → ${c.after.status} ${c.after.seen}/${c.after.episodes}, score ${c.before.score ?? '-'} → ${c.after.score ?? '-'}`);
for (const m of diff.missing) console.log(`  gone: ${m.title}`);

// Find new titles on AniList. A weak match is reported, not guessed
const facts = (title: string): Special => { const s = special[title]; return typeof s === 'number' ? { mal: s } : (s ?? {}); };
const mal = new Map<string, number>(known.flatMap(k => (k.mal ? [[k.title, k.mal] as const] : [])));
for (const { title, episodes } of diff.added) {
  let id = facts(title).mal;
  if (!id && !special[title]) {
    const found = (await titlesOn('search', 'String', title)).filter(m => m.idMal).map(m => ({ m, sure: likeness(title, episodes, m) })).sort((a, b) => b.sure - a.sure)[0];
    if (found && found.sure >= SURE) id = found.m.idMal!;
    else console.log(`  not sure: ${title}${found ? ` could be ${found.m.title.romaji} (MAL ${found.m.idMal})` : ''}. Add its number to tools/known.json`);
    await wait(700);
  }
  if (id) mal.set(title, id);
}
// Titles added by hand stay, until the list itself brings the same one: then it takes over the entry with all its notes
const ids = new Map(known.map(k => [k.title, k.id])), byHand: Row[] = [], listed = new Map([...mal].map(([title, n]) => [n, title]));
for (const { id, mal: n, ...m } of manual) {
  const now = listed.get(n ?? 0);
  if (now && n) { ids.set(now, id); console.log(`  now on the list: ${m.title}`); } else { ids.set(m.title, id); if (n) mal.set(m.title, n); byHand.push(m); }
}
for (const e of flag.entries ? json<Manual[]>(flag.entries) : []) {
  if ([...mal.values()].includes(e.malId)) continue;
  if (!OLD[e.status]) throw new Error(`${e.title}: unknown status "${e.status}"`);
  mal.set(e.title, e.malId);
  byHand.push({ title: e.title, status: OLD[e.status]!, score: null, seen: e.watched, episodes: e.total, type: e.type });
  console.log(`  added by hand: ${e.title}`);
}
const titles = [...rows, ...byHand];
if (!flag.save) { console.log('Nothing saved. Add --save to write it.'); await dispose(); process.exit(); }
if (diff.big && !flag.big) { console.log('That is a big change. Check it above and add --big if it is right.'); await dispose(); process.exit(1); }

// Fresh facts for every title: scores of others and links between seasons change over time
const media = new Map<number, Media>(), all = [...new Set([...mal.values(), ...Object.values(special).flatMap(s => (typeof s === 'object' && s.like ? [s.like] : []))])];
for (let i = 0; i < all.length; i += 50) for (const m of await titlesOn('idMal_in', '[Int]', all.slice(i, i + 50))) media.set(m.idMal!, m);

let next = Math.max(0, ...known.map(k => k.id), ...manual.map(m => m.id));
for (const r of titles) if (!ids.has(r.title)) ids.set(r.title, ++next);

// One series: titles joined by sequels, side stories and spin-offs, also through a part that is not on the list
const root = new Map<number, number>(), top = (x: number): number => { const p = root.get(x) ?? x; return p === x ? x : top(p); };
for (const m of media.values()) for (const { relationType, node } of m.relations.edges) if (node.type === 'ANIME' && JOIN.has(relationType)) root.set(top(node.id), top(m.id));
const source = (title: string) => media.get(mal.get(title) ?? facts(title).like ?? 0);
const series = new Map<number, number>();
for (const [title, id] of ids) { const m = source(title); if (m) series.set(top(m.id), Math.min(id, series.get(top(m.id)) ?? id)); }

// Pictures: three sizes of each cover, one of each portrait and still. Files already there are kept
for (const d of ['s', 'm', 'l', 'c', 'e']) mkdirSync(here(IMG + d), { recursive: true });
const failed: string[] = [];
const load = async (from: string) => (/^https:/.test(from) ? Buffer.from(await (await get(from)).arrayBuffer()) : readFileSync(here(`covers/${from}`)));
const picture = (from: Buffer, to: string, width: number, height: number, quality = 80) => sharp(from).resize(width, height, { fit: 'cover' }).webp({ quality }).toFile(here(IMG + to));
const color = async (from: Buffer) => mainColor(await sharp(from).resize(48, 68, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer(), 3);
async function pool<T>(items: T[], work: (x: T) => Promise<void>) { const left = [...items]; await Promise.all(Array.from({ length: 8 }, async () => { for (let x; (x = left.shift()) !== undefined; ) await work(x); })); }
const covers = new Map<string, string>(), colored = new Set([...known, ...manual].flatMap(k => (k.color ? [k.title] : [])));
await pool(titles, async ({ title }) => {
  const id = ids.get(title)!, from = facts(title).cover ?? media.get(mal.get(title) ?? 0)?.coverImage.extraLarge;
  const done = here(`${IMG}l/${id}.webp`), drawn = existsSync(done);
  if (!from || (drawn && colored.has(title))) return;
  try {
    const b = drawn ? readFileSync(done) : await load(from);
    if (!drawn) await Promise.all([picture(b, `s/${id}.webp`, 120, 170), picture(b, `m/${id}.webp`, 300, 425), picture(b, `l/${id}.webp`, 600, 850, 82)]);
    covers.set(title, await color(b));
  } catch (e) { failed.push(`cover of ${title}: ${(e as Error).message}`); }
});

const save: D1PreparedStatement[] = titles.map(r => {
  const id = ids.get(r.title)!, own = facts(r.title), m = media.get(mal.get(r.title) ?? 0), like = source(r.title), f: Partial<Facts> = m ? from(m) : {}, l: Partial<Facts> = like ? from(like) : {};
  return db.prepare(`INSERT INTO titles (id, csv_title, mal, anilist, name_en, name_jp, name_native, other_names, type, aired, studio, genres, minutes, everyone, series, cover, color, status, csv_score, seen, episodes)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21) ON CONFLICT (id) DO UPDATE SET csv_title=?2, name_jp=?6, mal=?3, anilist=?4, name_en=?5, name_native=?7, other_names=?8, type=?9, aired=?10, studio=?11, genres=?12,
    minutes=?13, everyone=?14, series=?15, cover=coalesce(?16, cover), color=coalesce(?17, color), status=?18, csv_score=?19, seen=?20, episodes=?21`).bind(
    id, byHand.includes(r) ? null : r.title, f.mal ?? null, f.anilist ?? null, own.en ?? f.en ?? null, r.title, f.native ?? null, JSON.stringify(f.names ?? []),
    r.type || f.type || 'TV', own.aired ?? f.aired ?? null, l.studio ?? null, JSON.stringify(l.genres ?? []), own.minutes ?? l.minutes ?? null, f.everyone ?? null,
    like ? series.get(top(like.id))! : id, existsSync(here(`${IMG}l/${id}.webp`)) ? String(id) : null, covers.get(r.title) ?? null, r.status, r.score, r.seen, r.episodes);
});
// Progress set by hand in the notes gives way once the list itself says something new
for (const c of diff.changed) save.push(db.prepare('UPDATE notes SET status = NULL, seen = NULL WHERE title = ?').bind(c.id));

if (flag.notes) {
  const notes = json<Record<string, Note>>(flag.notes), byMal = new Map([...mal].map(([title, id]) => [id, ids.get(title)!])), title = new Map([...ids].map(([t, id]) => [id, t]));
  const had = new Map((await db.prepare('SELECT id, coalesce(anilist, image) image FROM characters').all<{ id: number; image: string }>()).results.map(c => [String(c.image), c.id]));
  let person = Math.max(0, ...had.values());
  const people = new Map<string, { id: number; image: string; name: string; from: string; score: number | null; in: number[] }>(), stills: { id: number; mal: number; n: number }[] = [];
  for (const [key, n] of Object.entries(notes)) {
    const m = Number(key.slice(4)), id = byMal.get(m);
    if (!id) { console.log(`  note without a title on the list: ${key}`); continue; }
    // My own progress counts only while the list still says what it said when I set it
    const row = titles.find(r => ids.get(r.title) === id), p = n.progress, holds = p && row && OLD[p.baseStatus] === row.status && p.baseWatched === row.seen;
    if (p && !OLD[p.status]) throw new Error(`${key}: unknown status "${p.status}"`);
    save.push(db.prepare('INSERT OR IGNORE INTO notes (title, score, no_score, mention, place, review, status, seen) VALUES (?,?,?,?,?,?,?,?)').bind(
      id, n.refinedScore, Number(n.noScore), Number(n.highlight), n.topOrder, n.review, holds ? OLD[p.status]! : null, holds ? p.watched : null));
    if (n.favoriteCharacter && n.favoriteCharacterImage) {
      // The number in the picture's address is the character's own on AniList
      const from = n.favoriteCharacterImage.replace('/medium/', '/large/'), image = /\/[a-z]?(\d+)[^/]*$/.exec(from)![1]!, p = people.get(image) ?? { id: had.get(image) ?? ++person, image, name: n.favoriteCharacter, from, score: null, in: [] };
      p.score ??= n.favoriteCharacterScore; p.in.push(id); people.set(image, p);
    } else if (n.favoriteCharacter) console.log(`  character without a picture skipped: "${n.favoriteCharacter}" in ${title.get(id)}`);
    if (n.bestEpisode) {
      stills.push({ id, mal: m, n: n.bestEpisode });
      save.push(db.prepare('INSERT OR IGNORE INTO favorite_episodes (title, number, name, still, score) VALUES (?,?,?,?,?)').bind(id, n.bestEpisode, n.bestEpisodeTitle, `${id}-${n.bestEpisode}`, n.bestEpisodeScore));
    }
  }
  await pool([...people.values()], async p => { if (!existsSync(here(`${IMG}c/${p.image}.webp`))) await load(p.from).then(b => picture(b, `c/${p.image}.webp`, 230, 325)).catch(e => failed.push(`portrait of ${p.name}: ${e.message}`)); });
  for (const p of people.values()) {
    save.push(db.prepare('INSERT OR IGNORE INTO characters (id, name, image, anilist, score) VALUES (?1,?2,?3,CAST(?3 AS INTEGER),?4)').bind(p.id, p.name, p.image, p.score));
    for (const id of p.in) save.push(db.prepare('INSERT OR IGNORE INTO favorite_characters (title, character) VALUES (?,?)').bind(id, p.id));
  }
  await pool(stills, async s => {
    const to = `e/${s.id}-${s.n}.webp`, own = `still-${s.mal}.webp`;
    if (existsSync(here(IMG + to))) return;
    try {
      const map = existsSync(here(`covers/${own}`)) ? null : ((await (await get(`https://api.ani.zip/mappings?mal_id=${s.mal}`)).json()) as { episodes?: Record<string, { image?: string }> });
      const from = map ? map.episodes?.[s.n]?.image : own;
      if (from) await picture(await load(from), to, 640, 360);
      else { failed.push(`still of ${title.get(s.id)} ${s.n}: nobody has one, the cover is used`); await picture(readFileSync(here(`${IMG}l/${s.id}.webp`)), to, 640, 360); }
    } catch (e) { failed.push(`still of ${title.get(s.id)} ${s.n}: ${(e as Error).message}`); }
  });
}
await db.batch(save);
writeFileSync(here('../.wrangler/last-import.txt'), `${new Date().toISOString()}\n${failed.join('\n')}\n`);
for (const f of failed) console.log(`  ${f}`);
console.log(`Saved. ${series.size} series, ${covers.size} covers prepared.`);
await dispose();
