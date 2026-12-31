import { everyone } from '../shared/anilist.ts';
import { readCsv } from '../shared/csv.ts';
import { byHand, id, many, type NewTitle, type Panel, plan, readFacts, readProgress, readScore, readTitle, type Stored, thing, whole, Wrong } from '../shared/edit.ts';
import { SIZES } from '../shared/pictures.ts';
import { backUp, restore } from './backups.ts';
import { readPanel } from './list.ts';

/** Someone changed the same thing in the meantime. */
class Stale extends Error {}
const json = JSON.stringify;
const BASE = `CASE WHEN t.episodes > 0 AND t.seen >= t.episodes THEN 'done' ELSE t.status END`;
/** Moves titles to a new version. One that is no longer the version the panel saw gets NULL, which the table refuses, and that takes the whole batch back. So does one that is gone: `meta` refuses NULL too. */
const bump = (db: D1Database, list: { id: number; version: number }[], now: number) => {
  const seen = json(list.map(({ id, version }) => ({ id, version })));
  return [
    db.prepare(`UPDATE titles SET version = CASE version WHEN x.value->>'version' THEN ?2 END FROM json_each(?1) x WHERE titles.id = x.value->>'id'`).bind(seen, now),
    db.prepare(`INSERT INTO meta (name, value) SELECT 'gone', NULL FROM json_each(?1) x WHERE x.value->>'id' NOT IN (SELECT id FROM titles)`).bind(seen),
  ];
};
async function run(db: D1Database, batch: D1PreparedStatement[]) {
  try { return await db.batch(batch); }
  catch (e) { throw /titles\.version|meta\.value|FOREIGN KEY/.test(String(e)) ? new Stale() : e; }
}
const stored = async (db: D1Database) => {
  const [titles, last] = await db.batch([db.prepare('SELECT id, csv_title, name_jp title, mal, anilist, coalesce(series, id) series, status, csv_score score, seen, episodes, type FROM titles'), db.prepare("SELECT value FROM meta WHERE name = 'last_id'")]) as [D1Result<Stored>, D1Result<{ value: string }>];
  return { titles: titles.results, last: Number(last.results[0]?.value ?? 0) };
};
const COLUMNS: Record<string, string> = {
  id: 'id', csv_title: 'csv_title', mal: 'mal', anilist: 'anilist', name_en: 'en', name_jp: 'title', name_native: 'native', other_names: 'names', type: 'type', aired: 'aired', studio: 'studio', genres: 'genres',
  minutes: 'minutes', everyone: 'everyone', series: 'series', cover: 'cover', color: 'color', status: 'status', csv_score: 'score', seen: 'seen', episodes: 'episodes',
};
const insert = (db: D1Database, list: NewTitle[], now: number) =>
  db.prepare(`INSERT INTO titles (${Object.keys(COLUMNS)}, version) SELECT ${Object.values(COLUMNS).map(k => (k === 'names' || k === 'genres' ? `coalesce(value->'${k}', '[]')` : `value->>'${k}'`))}, ?2 FROM json_each(?1)`).bind(json(list), now);

/** Every change the panel can ask for. Each answers with the titles it touched, or with nothing when all of them may have changed. */
const ACTIONS: Record<string, (env: Env, sent: unknown, now: number) => Promise<unknown>> = {
  async title({ DB: db }, sent, now) {
    const e = readTitle(sent), people = json(e.characters);
    await run(db, [
      ...bump(db, [e], now),
      db.prepare('UPDATE titles SET episodes = ? WHERE id = ? AND csv_title IS NULL').bind(e.episodes, e.id),
      // My progress is kept only where it differs from the list. A place among equal scores means nothing once the score changes
      db.prepare(`INSERT INTO notes (title, score, no_score, mention, review, status, seen) SELECT t.id, ?2, ?3, ?4, ?5, CASE WHEN ${BASE} = ?6 AND t.seen = ?7 THEN NULL ELSE ?6 END, CASE WHEN ${BASE} = ?6 AND t.seen = ?7 THEN NULL ELSE ?7 END FROM titles t WHERE t.id = ?1
        ON CONFLICT (title) DO UPDATE SET place = CASE WHEN score IS excluded.score AND no_score = excluded.no_score THEN place END, score = excluded.score, no_score = excluded.no_score, mention = excluded.mention, review = excluded.review, status = excluded.status, seen = excluded.seen`)
        .bind(e.id, e.score, Number(e.noScore), Number(e.mention), e.review, e.status, e.seen),
      db.prepare(`INSERT INTO characters (name, image, anilist, score) SELECT value->>'name', value->>'image', value->>'anilist', value->>'score' FROM json_each(?1) WHERE value->>'id' IS NULL
        ON CONFLICT (anilist) DO UPDATE SET score = coalesce(excluded.score, score)`).bind(people),
      db.prepare(`UPDATE characters SET name = x.value->>'name', image = x.value->>'image', score = x.value->>'score' FROM json_each(?1) x WHERE characters.id = x.value->>'id' AND x.value->>'changed'`).bind(people),
      // An editor open on another title with this character must not bring the old score back
      db.prepare(`UPDATE titles SET version = ?2 WHERE id IN (SELECT f.title FROM json_each(?1) x JOIN characters c ON c.id = x.value->>'id' AND x.value->>'changed' OR x.value->>'id' IS NULL AND x.value->>'score' IS NOT NULL AND c.anilist = x.value->>'anilist' JOIN favorite_characters f ON f.character = c.id)`).bind(people, now),
      db.prepare('DELETE FROM favorite_characters WHERE title = ?').bind(e.id),
      db.prepare(`INSERT INTO favorite_characters (title, character, place) SELECT ?1, coalesce(value->>'id', (SELECT id FROM characters WHERE anilist = value->>'anilist'), (SELECT id FROM characters WHERE image = value->>'image')), key + 1 FROM json_each(?2)`).bind(e.id, people),
      db.prepare('DELETE FROM favorite_episodes WHERE title = ?').bind(e.id),
      db.prepare(`INSERT INTO favorite_episodes (title, number, name, still, score, place) SELECT ?1, value->>'number', value->>'name', value->>'still', value->>'score', key + 1 FROM json_each(?2)`).bind(e.id, json(e.best)),
    ]);
    // A changed character shows in every title it is a favorite in
    const { results } = await db.prepare('SELECT DISTINCT title FROM favorite_characters WHERE character IN (SELECT character FROM favorite_characters WHERE title = ?)').bind(e.id).all<{ title: number }>();
    return readPanel(db, [e.id, ...results.map(r => r.title)]);
  },

  async progress({ DB: db }, sent, now) {
    const list = many(sent, 2000, 'titles').map(readProgress);
    await run(db, [...bump(db, list, now), db.prepare(`INSERT INTO notes (title, status, seen)
      SELECT t.id, CASE WHEN ${BASE} = x.value->>'$.own.status' AND t.seen = x.value->>'$.own.seen' THEN NULL ELSE x.value->>'$.own.status' END, CASE WHEN ${BASE} = x.value->>'$.own.status' AND t.seen = x.value->>'$.own.seen' THEN NULL ELSE x.value->>'$.own.seen' END
      FROM json_each(?1) x JOIN titles t ON t.id = x.value->>'id' WHERE true ON CONFLICT (title) DO UPDATE SET status = excluded.status, seen = excluded.seen`).bind(json(list))]);
    return readPanel(db, list.map(e => e.id));
  },

  async score({ DB: db }, sent, now) {
    const e = readScore(sent);
    if ('character' in e) {
      if (!(await db.prepare('UPDATE characters SET score = ? WHERE id = ? AND score IS ?').bind(e.score, e.character, e.was).run()).meta.changes) throw new Stale();
      const { results } = await db.prepare('UPDATE titles SET version = ? WHERE id IN (SELECT title FROM favorite_characters WHERE character = ?) RETURNING id title').bind(now, e.character).all<{ title: number }>();
      return readPanel(db, results.map(r => r.title));
    }
    const { meta } = e.episode
      ? await db.prepare('UPDATE favorite_episodes SET score = ? WHERE title = ? AND number = ? AND score IS ?').bind(e.score, e.title, e.episode, e.was).run()
      : await db.prepare('INSERT INTO notes (title, score) SELECT id, ?2 FROM titles WHERE id = ?1 ON CONFLICT (title) DO UPDATE SET score = excluded.score, place = NULL WHERE score IS ?3').bind(e.title, e.score, e.was).run();
    if (!meta.changes) throw new Stale();
    await db.prepare('UPDATE titles SET version = ? WHERE id = ?').bind(now, e.title).run();
    return readPanel(db, [e.title]);
  },

  async order({ DB: db }, sent) {
    const ids = many(sent, 2000, 'titles').map(id);
    await db.prepare('INSERT INTO notes (title, place) SELECT t.id, x.key + 1 FROM json_each(?1) x JOIN titles t ON t.id = x.value WHERE true ON CONFLICT (title) DO UPDATE SET place = excluded.place').bind(json(ids)).run();
    return readPanel(db, ids);
  },

  async add({ DB: db }, sent, now) {
    const { titles, last } = await stored(db), t = byHand(titles, readFacts(sent), last);
    await insert(db, [t], now).run();
    return readPanel(db, [t.id]);
  },

  /** Only titles that are not on OglądajAnime: the others would come back with the next import. */
  async remove({ DB: db }, sent) {
    const e = thing(sent), n = id(e.id), [, , , gone] = await db.batch([
      ...backUp(db, 'Before removing a title'),
      db.prepare("INSERT INTO meta (name, value) VALUES ('last_id', ?) ON CONFLICT (name) DO UPDATE SET value = max(CAST(value AS INTEGER), CAST(excluded.value AS INTEGER))").bind(n),
      db.prepare('DELETE FROM titles WHERE id = ? AND version = ? AND csv_title IS NULL').bind(n, whole(e.version, 0, 1e15, 'A version')),
    ]);
    if (!gone!.meta.changes) throw new Stale();
  },

  async import({ DB: db }, sent, now) {
    const { csv, facts, sure } = thing(sent), found = Object.fromEntries(Object.entries(thing(facts)).map(([t, f]) => [t, f === null ? null : readFacts(f)]));
    let rows;
    try { rows = readCsv(String(csv)); } catch (e) { throw new Wrong((e as Error).message); }
    const { titles, last } = await stored(db), p = plan(titles, rows, found, last);
    if (p.big && sure !== true) throw new Wrong('This changes more than a fifth of the list. Check it and confirm');
    await db.batch([
      ...backUp(db, 'Before an import'),
      db.prepare('UPDATE titles SET csv_title = NULL, version = ?2 WHERE id IN (SELECT value FROM json_each(?1))').bind(json(p.gone), now),
      db.prepare(`UPDATE titles SET csv_title = x.value->>'title', status = x.value->>'status', csv_score = x.value->>'score', seen = x.value->>'seen', episodes = x.value->>'episodes', type = coalesce(nullif(x.value->>'type', ''), titles.type), version = ?2 FROM json_each(?1) x WHERE titles.id = x.value->>'id'`).bind(json(p.changed), now),
      // Where the list says something new, progress set in the panel gives way, and so does the place among equal scores
      db.prepare(`UPDATE notes SET status = NULL, seen = NULL WHERE title IN (SELECT value->>'id' FROM json_each(?1) WHERE value->>'went')`).bind(json(p.changed)),
      db.prepare(`UPDATE notes SET place = NULL WHERE score IS NULL AND title IN (SELECT value->>'id' FROM json_each(?1) WHERE value->>'rated')`).bind(json(p.changed)),
      insert(db, p.added, now),
    ]);
  },

  async backup({ DB: db }) { await db.batch(backUp(db, 'Made by hand')); },
  async restore({ DB: db }, sent, now) {
    const at = String(thing(sent).at);
    if (!await db.prepare('SELECT 1 FROM backups WHERE at = ?').bind(at).first()) throw new Wrong('There is no such copy any more');
    await db.batch(restore(db, at, now));
  },
  async refresh({ DB: db }) { return { changed: await refresh(db) }; },
};

/** Scores of everyone else, once a week or on request. */
export async function refresh(db: D1Database) {
  const { results } = await db.prepare('SELECT anilist FROM titles WHERE anilist IS NOT NULL').all<{ anilist: number }>();
  const [changed] = await db.batch([
    db.prepare(`UPDATE titles SET everyone = x.value->>'score' FROM json_each(?1) x WHERE titles.anilist = x.value->>'id' AND everyone IS NOT x.value->>'score'`).bind(json(await everyone(results.map(r => r.anilist)))),
    db.prepare("INSERT INTO meta (name, value) VALUES ('refreshed', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").bind(new Date().toISOString()),
  ]);
  return changed!.meta.changes;
}

async function overview(db: D1Database): Promise<Panel> {
  const [titles, [backups, refreshed]] = await Promise.all([readPanel(db), db.batch([db.prepare('SELECT at, why, length(body) size FROM backups ORDER BY at DESC'), db.prepare("SELECT value FROM meta WHERE name = 'refreshed'")]) as Promise<[D1Result<Panel['backups'][number]>, D1Result<{ value: string }>]>]);
  return { titles, backups: backups.results, refreshed: refreshed.results[0]?.value ?? null };
}

const MOST = 600_000, SOURCES = new Set(['s4.anilist.co', 'artworks.thetvdb.com', 'img1.ak.crunchyroll.com']);
const kind = (b: Uint8Array) => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : String.fromCharCode(...b.slice(0, 4), ...b.slice(8, 12)) === 'RIFFWEBP' ? 'image/webp' : null);
/** Takes one picture in all its sizes, already cut to them by the panel. */
async function savePicture(request: Request, db: D1Database) {
  const name = `p-${crypto.randomUUID()}`, save: D1PreparedStatement[] = [];
  for (const [size, f] of await request.formData()) {
    if (!Object.hasOwn(SIZES, size) || typeof f === 'string' || f.size > MOST) throw new Wrong('This picture is too big');
    const body = await f.arrayBuffer(), type = kind(new Uint8Array(body));
    if (!type) throw new Wrong('This file is not a picture');
    save.push(db.prepare('INSERT INTO pictures (name, size, type, body) VALUES (?, ?, ?, ?)').bind(name, size, type, body));
  }
  if (!save.length) throw new Wrong('No picture arrived');
  await db.batch(save);
  return { name };
}
/** Not every service lets a page read its pictures, so the server fetches them. Only from the three it knows. */
async function borrow(from: string | null) {
  const url = URL.canParse(from ?? '') ? new URL(from!) : null;
  if (url?.protocol !== 'https:' || !SOURCES.has(url.hostname)) throw new Wrong('Pictures from there are not allowed');
  const r = await fetch(url, { redirect: 'manual' }), type = r.headers.get('content-type') ?? '';
  if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) throw new Wrong('The picture could not be fetched');
  return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

/** Everything below /api/admin. The caller has already checked who is asking. */
export async function panel(request: Request, url: URL, env: Env): Promise<Response> {
  const what = url.pathname.slice('/api/admin/'.length), headers = { 'cache-control': 'no-store' };
  try {
    if (request.method === 'GET') {
      if (what === '') return Response.json(await overview(env.DB), { headers });
      if (what === 'picture') return await borrow(url.searchParams.get('from'));
      if (what === 'backup') {
        const b = await env.DB.prepare('SELECT at, body FROM backups WHERE at = ?').bind(url.searchParams.get('at')).first<{ at: string; body: string }>();
        if (b) return new Response(b.body, { headers: { ...headers, 'content-type': 'application/json', 'content-disposition': `attachment; filename="anime-list-${b.at.slice(0, 16).replace(':', '-')}.json"` } });
      }
    } else if (request.method === 'POST') {
      // A page on another site can make a browser send a request, but not one that says it comes from here
      if (request.headers.get('origin') !== url.origin) return Response.json({ error: 'This change did not come from the panel' }, { status: 403, headers });
      if (what === 'picture') return Response.json(await savePicture(request, env.DB), { headers });
      const act = Object.hasOwn(ACTIONS, what) && ACTIONS[what];
      if (act) return Response.json(await act(env, await request.json(), Date.now()) ?? null, { headers });
    }
    return Response.json({ error: 'Not found' }, { status: 404, headers });
  } catch (e) {
    if (e instanceof Stale) return Response.json({ error: 'This was changed in another tab or on another device', stale: true }, { status: 409, headers });
    if (e instanceof Wrong || e instanceof SyntaxError) return Response.json({ error: e instanceof Wrong ? e.message : 'The change arrived damaged' }, { status: 400, headers });
    console.error(JSON.stringify({ message: `panel: ${what} failed`, error: e instanceof Error ? e.message : String(e) }));
    return Response.json({ error: 'The server could not save this. Nothing was changed' }, { status: 500, headers });
  }
}
