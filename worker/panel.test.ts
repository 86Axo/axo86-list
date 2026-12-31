import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';
import type { Panel, PanelTitle } from '../shared/edit.ts';
import site from './index.ts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url).href), dir = mkdtempSync(join(tmpdir(), 'panel-'));
const { env, dispose } = await getPlatformProxy<Env>({ configPath: here('../wrangler.jsonc'), persist: { path: dir } }), db = env.DB;
const MIGRATIONS = here('../migrations/');
for (const f of readdirSync(MIGRATIONS).sort()) await db.batch(readFileSync(MIGRATIONS + f, 'utf8').replace(/--.*/g, '').split(';').filter(s => s.trim()).map(s => db.prepare(s)));
after(async () => { await dispose(); rmSync(dir, { recursive: true, force: true }); });

const HOME = 'http://localhost:8787', LIVE = 'https://list.example';
let key = '';
const ask = (path: string, init: RequestInit = {}, from = HOME, e: Env = env) => site.fetch(new Request(from + path, init) as never, e) as unknown as Promise<Response>;
const get = async <T = Panel>(path = '') => (await ask(`/api/admin/${path}`, { headers: { cookie: key } })).json() as Promise<T>;
const post = async <T = PanelTitle[] & { error?: string; stale?: boolean }>(what: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await ask(`/api/admin/${what}`, { method: 'POST', headers: { cookie: key, origin: HOME, ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() as T };
};
const cookieOf = (r: Response, name = 'admin') => r.headers.getSetCookie().find(c => c.startsWith(`${name}=`) && !c.includes('Max-Age=0'))?.split(';')[0] ?? '';
const one = async (id: number) => (await get()).titles.find(t => t.id === id)!;
/** The title as the editor would send it back. */
const form = (t: PanelTitle, change: object = {}) => ({ id: t.id, version: t.version, score: t.mine, noScore: t.noScore, mention: t.mention, review: t.review, status: t.status, seen: t.seen, episodes: t.episodes, characters: t.characters.map(c => ({ ...c, changed: false })), best: t.best, ...change });
const csv = (...rows: string[]) => ['"#","Okładka","Tytuł","Status","Ocena","Postęp","Typ"', ...rows.map((r, i) => `"${i + 1}","",${r}`)].join('\n');
const facts = (mal: number, more: object = {}) => ({ mal, anilist: mal + 1000, en: null, jp: `Romaji ${mal}`, native: null, names: ['Other'], type: 'TV', aired: '2024-01-05', studio: 'Studio', genres: ['Drama'], minutes: 24, everyone: 70, episodes: 12, related: [], cover: null, color: null, ...more });

const enter = async () => { key = cookieOf(await ask('/api/login', {}, HOME, { ...env, LOCAL_ADMIN: '1' })); };
beforeEach(async () => {
  await db.batch(['titles', 'characters', 'backups', 'meta', 'sessions', 'pictures'].map(t => db.prepare(`DELETE FROM ${t}`)));
  await db.batch([
    db.prepare(`INSERT INTO titles (id, csv_title, mal, anilist, name_jp, type, series, status, csv_score, seen, episodes) VALUES (1,'One',11,1011,'One','TV',1,'watching',8,3,12), (2,'Two',12,1012,'Two','TV',2,'done',NULL,12,12), (3,NULL,13,1013,'Three','Movie',3,'planned',NULL,0,1), (4,'Four',14,1014,'Four','TV',4,'watching',8,1,24)`),
    db.prepare(`INSERT INTO characters (id, name, image, anilist, score) VALUES (1,'Lena','501',501,100)`),
    db.prepare(`INSERT INTO favorite_characters (title, character) VALUES (1,1),(2,1)`),
  ]);
  await enter();
});

test('without signing in there is no panel, and the shortcut for my computer does not work online', async () => {
  assert.equal((await ask('/api/admin/')).status, 401);
  assert.equal((await ask('/api/admin/title', { method: 'POST', body: '{}', headers: { origin: HOME, cookie: 'admin=guess' } })).status, 401);
  const online = await ask('/api/login', {}, LIVE, { ...env, GITHUB_CLIENT_ID: '', LOCAL_ADMIN: '1' });
  assert.equal(online.headers.get('location'), '/admin?error=setup');
  assert.equal(cookieOf(online), '');
  assert.equal((await get()).titles.length, 4);
});
test('a change sent from another site is refused', async () => {
  assert.equal((await post('title', form(await one(1), { score: 90 }), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await one(1)).score, 80);
});
test('GitHub lets in one account only, and only with its own answer', async t => {
  const live: Env = { ...env, GITHUB_CLIENT_ID: 'app', GITHUB_CLIENT_SECRET: 'hush', ADMIN_GITHUB_ID: '42', LOCAL_ADMIN: '' };
  let who = 42;
  const calls = t.mock.method(globalThis, 'fetch', async (url: string) => Response.json(String(url).includes('access_token') ? { access_token: 'k' } : { id: who }));
  const start = async () => { const r = await ask('/api/login', {}, LIVE, live), to = new URL(r.headers.get('location')!); return { state: to.searchParams.get('state')!, to, cookie: cookieOf(r, 'login') }; };
  const back = (state: string, cookie: string) => ask(`/api/callback?code=c&state=${state}`, { headers: { cookie } }, LIVE, live);
  const a = await start();
  assert.equal(a.to.origin + a.to.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(a.to.searchParams.get('scope'), null);
  assert.equal((await back('forged', a.cookie)).headers.get('location'), '/admin?error=github');
  assert.equal(calls.mock.callCount(), 0);
  const r = await back(a.state, a.cookie);
  assert.equal(r.headers.get('location'), '/admin');
  assert.match(r.headers.getSetCookie()[0]!, /^admin=[\w-]{72}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
  who = 43;
  const b = await start(), other = await back(b.state, b.cookie);
  assert.equal(other.headers.get('location'), '/admin?error=account');
  assert.equal(cookieOf(other), '');
});
test('a session ends after a week without a visit, after 90 days at most, and after signing out', async () => {
  const DAY = 86_400_000, set = (started: number, until: number) => db.prepare('UPDATE sessions SET started = ?, until = ?').bind(started, until).run(), until = () => db.prepare('SELECT until FROM sessions').first<number>('until');
  const now = Date.now(), status = async () => (await ask('/api/admin/', { headers: { cookie: key } })).status;
  await set(now - 3 * DAY, now + 4 * DAY);
  assert.equal(await status(), 200);
  assert.ok((await until())! > now + 6.9 * DAY);
  await set(now - 88 * DAY, now + 0.5 * DAY);
  await status();
  assert.ok((await until())! <= now + 2 * DAY);
  await set(now - 8 * DAY, now - DAY);
  assert.equal(await status(), 401);
  await set(now, now + DAY);
  await ask('/api/logout', { method: 'POST', headers: { cookie: key } });
  assert.equal(await status(), 401);
});
test('saving a title keeps everything the editor sent, in the order it was sent', async () => {
  const t = await one(1), best = [{ number: 9, name: 'Goodbye', still: 'p-12345678', score: 95 }, { number: 2, name: 'Spearhead', still: null, score: null }];
  const { status, body } = await post('title', form(t, { score: 91, mention: true, review: ' Great. ', best, characters: [{ id: null, anilist: 777, name: 'Shin', image: 'p-abcdefgh', score: 88, changed: true }, { ...t.characters[0], changed: false }] }));
  assert.equal(status, 200);
  const now = body.find(x => x.id === 1)!;
  assert.deepEqual([now.score, now.mention, now.review, now.own, now.best, now.characters.map(c => [c.name, c.score])], [91, true, 'Great.', null, best, [['Shin', 88], ['Lena', 100]]]);
  assert.ok(body.some(x => x.id === 2), 'the other title with the same character comes back too');
  const again = await post('title', form(now, { characters: [] }));
  assert.deepEqual(again.body[0]!.characters, []);
  const two = (await post('title', form(await one(2), { characters: [{ id: null, anilist: 777, name: 'Shin', image: 'p-other-one', score: null, changed: true }] }))).body[0]!;
  assert.deepEqual([two.characters[0]!.score, two.characters[0]!.image], [88, 'p-abcdefgh'], 'a known character keeps the score');
});
test('an old tab cannot overwrite a newer change, and nothing of its save stays', async () => {
  const old = await one(1);
  await new Promise(r => setTimeout(r, 2));
  assert.equal((await post('title', form(old, { score: 90 }))).status, 200);
  const late = await post('title', form(old, { score: 10, characters: [] }));
  assert.deepEqual([late.status, late.body.stale], [409, true]);
  const now = await one(1);
  assert.deepEqual([now.score, now.characters.length], [90, 1]);
  assert.equal((await post('title', form({ ...old, id: 99 }))).status, 409);
  const fresh = await one(4);
  assert.equal((await post('progress', [{ id: 4, version: fresh.version, own: { status: 'watching', seen: 2 } }, { id: 1, version: old.version, own: { status: 'dropped', seen: 3 } }])).status, 409);
  assert.equal((await one(4)).seen, 1, 'one stale title stops the whole change');
});
test('wrong values are refused with a reason', async () => {
  const t = await one(1);
  for (const [change, reason] of [[{ score: 101 }, /1 to 100/], [{ score: 7.5 }, /whole/], [{ seen: 13 }, /only 12/], [{ status: 'eaten' }, /status/], [{ review: 'x'.repeat(2001) }, /2000/], [{ characters: [{ id: null, anilist: null, name: 'Nobody', image: '../x', score: null }] }, /needs a picture/],
    [{ best: [{ number: 1, name: 'A', still: null, score: null }, { number: 1, name: 'B', still: null, score: null }] }, /twice/]] as const) {
    const { status, body } = await post('title', form(t, change));
    assert.equal(status, 400);
    assert.match(body.error!, reason);
  }
  assert.equal((await one(1)).version, t.version);
});
test('progress over the list, the way back, and finishing', async () => {
  const t = await one(1), more = (await post('progress', [{ id: 1, version: t.version, own: { status: 'watching', seen: 5 } }])).body[0]!;
  assert.deepEqual([more.seen, more.own, more.base], [5, { status: 'watching', seen: 5 }, { status: 'watching', seen: 3 }]);
  const undone = (await post('progress', [{ id: 1, version: more.version, own: null }])).body[0]!;
  assert.deepEqual([undone.seen, undone.own], [3, null]);
  const same = (await post('progress', [{ id: 1, version: undone.version, own: { status: 'watching', seen: 3 } }])).body[0]!;
  assert.equal(same.own, null);
  assert.equal((await post('progress', [{ id: 1, version: same.version, own: { status: 'watching', seen: 12 } }])).body[0]!.status, 'done');
});
test('quick scores notice that the score has changed meanwhile', async () => {
  assert.equal((await post('score', { character: 1, score: 95, was: 100 })).body.length, 2);
  assert.equal((await post('score', { character: 1, score: 90, was: 100 })).status, 409);
  assert.equal((await post('score', { title: 1, score: 83, was: null })).body[0]!.score, 83);
  assert.equal((await post('score', { title: 1, score: 84, was: null })).status, 409);
});
test('order among equal scores lasts until the score changes', async () => {
  assert.deepEqual((await post('order', [4, 1])).body.map(t => [t.id, t.place]).sort(), [[1, 2], [4, 1]]);
  assert.equal((await post('title', form(await one(1), { review: 'Same score' }))).body[0]!.place, 2);
  assert.equal((await post('title', form(await one(1), { score: 85 }))).body[0]!.place, null);
});
test('titles added by hand: no doubles, a place in their series, and a number that is never used again', async () => {
  assert.match((await post('add', facts(11))).body.error!, /already on the list/);
  const t = (await post('add', facts(50, { related: [1011] }))).body[0]!;
  assert.deepEqual([t.id, t.series, t.listed, t.status, t.jp, t.names, t.genres], [5, 1, null, 'planned', 'Romaji 50', ['Other'], ['Drama']]);
  assert.equal((await post('remove', { id: 1, version: 0 })).status, 409, 'titles from the list stay');
  assert.equal((await post('remove', { id: 5, version: t.version })).status, 200);
  assert.equal((await post('add', facts(51))).body[0]!.id, 6);
});
test('an import changes what the list changed and keeps the notes', async () => {
  await post('title', form(await one(1), { score: 91, seen: 6 }));
  await post('title', form(await one(4), { score: 77, seen: 9 }));
  await post('title', form(await one(3), { review: 'By hand' }));
  // Two is renamed on the list, Three (added by hand) appears there, Four stays the same, Five is new and joins the series of One
  const file = csv('"One","Oglądam","9","7/12","TV"', '"Two!","Obejrzane","-","12/12","TV"', '"Three on the list","Obejrzane","7","1/1","Movie"', '"Four","Oglądam","8","1/24","TV"', '"Five","Planuje","-","0/0","TV"');
  assert.match((await post('import', { csv: file, facts: { 'Two!': facts(12), 'Three on the list': facts(12) } })).body.error!, /matched with the same anime/);
  const sent = { csv: file, facts: { 'Two!': facts(12), 'Three on the list': facts(13), Five: facts(60, { related: [1011] }) } }, first = await post('import', sent);
  assert.match(first.body.error ?? '', /more than a fifth/);
  assert.equal((await post('import', { ...sent, sure: true })).status, 200);
  const { titles, backups } = await get(), by = new Map(titles.map(t => [t.id, t]));
  assert.equal(titles.length, 5);
  assert.deepEqual([by.get(1)!.seen, by.get(1)!.own, by.get(1)!.score], [7, null, 91]);
  assert.deepEqual([by.get(4)!.seen, by.get(4)!.own?.seen], [9, 9], 'progress of an unchanged title stays');
  assert.deepEqual([by.get(3)!.listed, by.get(3)!.status, by.get(3)!.review, by.get(3)!.score], ['Three on the list', 'done', 'By hand', 70]);
  assert.deepEqual([by.get(5)!.series, by.get(5)!.everyone, by.get(5)!.episodes], [1, 70, 0]);
  assert.equal(backups[0]!.why, 'Before an import');
  // Gone from the list: it stays here as a title added by hand
  assert.equal((await post('import', { csv: csv('"One","Oglądam","9","7/12","TV"', '"Two!","Obejrzane","-","12/12","TV"', '"Three on the list","Obejrzane","7","1/1","Movie"', '"Five","Planuje","-","0/0","TV"'), facts: {}, sure: true })).status, 200);
  assert.deepEqual([(await one(4)).listed, (await one(4)).score], [null, 77]);
  assert.match((await post('import', { csv: 'nonsense', facts: {} })).body.error!, /not an OglądajAnime export/);
});
test('a save for a title that is gone says so, even without favorites', async () => {
  const gone = form(await one(4), { review: 'Long and lost' }), own = { status: 'watching', seen: 2 };
  await db.prepare('DELETE FROM titles WHERE id = 4').run();
  assert.equal((await post('title', gone)).status, 409);
  assert.equal((await post('progress', [{ id: 1, version: (await one(1)).version, own }, { id: 4, version: gone.version, own }])).status, 409);
  assert.equal((await one(1)).own, null);
});
test('a character scored elsewhere is not overwritten by an editor opened before', async () => {
  const old = form(await one(1), {});
  assert.equal((await post('score', { character: 1, was: 100, score: 95 })).status, 200);
  assert.equal((await post('title', old)).status, 409);
  const two = await one(2), changed = form(await one(1)); changed.characters[0] = { ...changed.characters[0]!, score: 90, changed: true };
  assert.equal((await post('title', changed)).status, 200);
  assert.equal((await post('title', form(two))).status, 409);
  assert.equal((await one(2)).characters[0]!.score, 90);
});
test('an import keeps my progress when only the score changed, and then drops the place among equal scores', async () => {
  const t = await one(1);
  await post('progress', [{ id: 1, version: t.version, own: { status: 'watching', seen: 9 } }]);
  await post('order', [1]);
  const { titles } = await get(), rows = titles.filter(x => x.listed).map(x => `"${x.listed}","${{ watching: 'Oglądam', done: 'Obejrzane', planned: 'Nie oglądam', paused: 'Wstrzymane', dropped: 'Porzucone' }[x.base.status]}","${x.id === 1 ? 9 : x.csv ?? '-'}","${x.base.seen}/${x.episodes}","${x.type}"`);
  assert.equal((await post('import', { csv: csv(...rows), facts: {} })).status, 200);
  const now = await one(1);
  assert.deepEqual([now.score, now.seen, now.place], [90, 9, null]);
});
test('a copy brings everything back, and a missing one breaks nothing', async () => {
  await post('title', form(await one(1), { score: 91, review: 'It’s "quoted"\nand long', best: [{ number: 9, name: 'Goodbye', still: null, score: 95 }] }));
  await post('backup', {});
  await post('backup', {});
  const before = await get();
  assert.equal(before.backups.length, 1, 'no second copy without a change');
  await post('title', form(await one(1), { score: 10, characters: [], best: [] }));
  await post('add', facts(50));
  assert.equal((await post('restore', { at: 'never' })).status, 400);
  assert.equal((await post('restore', { at: before.backups[0]!.at })).status, 200);
  const now = await get(), plain = (p: Panel) => p.titles.map(({ version, ...t }) => t);
  assert.deepEqual(plain(now), plain(before));
  assert.deepEqual(now.backups.map(b => b.why), ['Before restoring', 'Made by hand']);
  assert.equal((await post('title', form(before.titles[0]!))).status, 409, 'tabs from before are stale');
  assert.equal((await get<{ titles: unknown[] }>(`backup?at=${encodeURIComponent(before.backups[0]!.at)}`)).titles.length, 4);
});
test('visitors get the list from memory for a minute, and I always get the newest one', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 120_000 }); // whatever the other tests left there is over
  const read = async (headers = {}) => { const r = await ask('/api/list', { headers }); return { status: r.status, etag: r.headers.get('etag')!, score: r.status === 200 && (await r.json() as { id: number; score: number }[]).find(x => x.id === 1)!.score }; };
  const first = await read();
  assert.equal(first.score, 80);
  await db.prepare('INSERT INTO notes (title, score) VALUES (1, 91)').run();
  assert.equal((await read()).score, 80);
  t.mock.timers.tick(61_000);
  assert.equal((await read({ 'if-none-match': first.etag })).score, 91);
  await db.prepare('UPDATE notes SET score = 92').run();
  assert.equal((await read({ cookie: 'admin=guess' })).score, 91);
  assert.equal((await read({ cookie: key })).score, 92);
  assert.equal((await read({ 'if-none-match': (await read()).etag })).status, 304);
});
test('pictures: only real ones get in, and only known services are fetched from', async () => {
  const send = (bytes: number[], size = 'c') => { const f = new FormData(); f.append(size, new Blob([new Uint8Array(bytes)])); return ask('/api/admin/picture', { method: 'POST', headers: { cookie: key, origin: HOME }, body: f }); };
  assert.equal((await send([60, 115, 118, 103])).status, 400);
  assert.equal((await send([0xff, 0xd8, 1], 'x')).status, 400);
  const { name } = await (await send([0xff, 0xd8, 1, 2])).json() as { name: string }, r = await ask(`/pic/c/${name}.webp`);
  assert.deepEqual([r.status, r.headers.get('content-type'), [...new Uint8Array(await r.arrayBuffer())]], [200, 'image/jpeg', [0xff, 0xd8, 1, 2]]);
  assert.equal((await ask(`/pic/l/${name}.webp`)).status, 404);
  for (const from of ['http://s4.anilist.co/a.jpg', 'https://169.254.169.254/', 'https://s4.anilist.co.evil.example/a.jpg', 'x']) assert.equal((await ask(`/api/admin/picture?from=${encodeURIComponent(from)}`, { headers: { cookie: key } })).status, 400);
});
test('the night job copies the notes and, on Mondays, refreshes the scores of everyone else', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { Page: { media: [{ id: 1011, averageScore: 85 }, { id: 1012, averageScore: 900 }, { id: 1014, averageScore: null }] } } }));
  await db.prepare('UPDATE titles SET everyone = 60').run();
  await site.scheduled({ scheduledTime: Date.UTC(2027, 0, 5, 4, 17) } as never, env);
  assert.equal((await one(1)).everyone, 60);
  await site.scheduled({ scheduledTime: Date.UTC(2027, 0, 11, 4, 17) } as never, env);
  await enter(); // the job has cleared the session, which is over by then
  const { titles, backups, refreshed } = await get();
  assert.deepEqual(titles.map(x => x.everyone), [85, 60, 60, 60], 'senseless and missing values change nothing');
  assert.equal(backups.length, 1);
  assert.ok(refreshed);
});
