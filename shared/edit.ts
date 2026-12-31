/** What the panel sends and gets. The server trusts none of it: everything is read piece by piece, and the first wrong one stops the save. */
import type { Facts } from './anilist.ts';
import { compare, type Row } from './csv.ts';
import { type Character, type Episode, STATUS, type Status, type Title } from './rules.ts';

/** A title with what the panel needs on top: `base` comes from the list, `own` is my progress set over it. */
export interface PanelTitle extends Title {
  version: number; anilist: number | null; listed: string | null; /* its name on OglądajAnime */ csv: number | null; mine: number | null; noScore: boolean;
  base: Progress; own: Progress | null; raw: Status; /* status exactly as on OglądajAnime */ characters: PanelCharacter[];
}
export interface Progress { status: Status; seen: number }
export interface PanelCharacter extends Character { anilist: number | null }
export interface Panel { titles: PanelTitle[]; backups: { at: string; why: string; size: number }[]; refreshed: string | null }

export interface CharacterEdit { id: number | null; anilist: number | null; name: string; image: string; score: number | null; changed: boolean }
export interface TitleEdit {
  id: number; version: number; score: number | null; noScore: boolean; mention: boolean; review: string | null; status: Status; seen: number; episodes: number;
  characters: CharacterEdit[]; best: Episode[];
}
export type ScoreEdit = { score: number | null; was: number | null } & ({ character: number } | { title: number; episode?: number });

/** A mistake the reader of the panel can fix: the message is shown as it is. */
export class Wrong extends Error {}
const no = (what: string): never => { throw new Wrong(what); };
type Some = Record<string, unknown>;
export const thing = (x: unknown): Some => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Some) : no('A part of the change did not arrive'));
export const many = (x: unknown, most: number, what: string): unknown[] => (!Array.isArray(x) ? no(`No ${what} arrived`) : x.length > most ? no(`At most ${most} ${what} fit here`) : x);
export const whole = (x: unknown, from: number, to: number, what: string) => (Number.isInteger(x) && Number(x) >= from && Number(x) <= to ? Number(x) : no(`${what} has to be a whole number from ${from} to ${to}`));
export const id = (x: unknown) => whole(x, 1, 1e9, 'An identifier');
const text = (x: unknown, most: number, what: string) => { const s = typeof x === 'string' ? x.trim() : ''; return s && s.length <= most ? s : no(`${what} has to have from 1 to ${most} characters`); };
const maybe = <T>(x: unknown, read: (x: unknown) => T) => (x === null || x === undefined || x === '' ? null : read(x));
export const points = (x: unknown) => maybe(x, v => whole(v, 1, 100, 'A score'));
const status = (x: unknown) => (typeof x === 'string' && Object.hasOwn(STATUS, x) ? (x as Status) : no('Unknown status'));
const like = (x: unknown, form: RegExp, what: string) => (typeof x === 'string' && form.test(x) ? x : no(what));
const OWN = 'p-[a-z0-9-]{8,40}';
const once = (list: unknown[], what: string) => { if (new Set(list).size !== list.length) no(what); };

export function readProgress(x: unknown) {
  const e = thing(x), own = e.own === null ? null : thing(e.own);
  return { id: id(e.id), version: whole(e.version, 0, 1e15, 'A version'), own: own && { status: status(own.status), seen: whole(own.seen, 0, 9999, 'Episodes seen') } };
}
export function readTitle(x: unknown): TitleEdit {
  const e = thing(x);
  const characters = many(e.characters, 30, 'characters').map(thing).map(c => ({
    id: maybe(c.id, id), anilist: maybe(c.anilist, id), name: text(c.name, 100, 'The name of a character'), image: like(c.image, new RegExp(`^(\\d{1,9}|${OWN})$`), `${c.name || 'A character'} needs a picture`), score: points(c.score), changed: c.changed === true,
  }));
  const best = many(e.best, 30, 'episodes').map(thing).map(b => ({
    number: whole(b.number, 1, 9999, 'The number of an episode'), name: text(b.name, 200, 'The name of an episode'), still: maybe(b.still, s => like(s, new RegExp(`^(\\d+-\\d+|${OWN})$`), 'Unknown picture of an episode')), score: points(b.score),
  }));
  once(characters.flatMap(c => c.id ?? []), 'The same character is here twice');
  once(characters.flatMap(c => c.anilist ?? []), 'The same character is here twice');
  once(best.map(b => b.number), 'The same episode is here twice');
  const episodes = whole(e.episodes, 0, 9999, 'The number of episodes'), seen = whole(e.seen, 0, 9999, 'Episodes seen');
  if (episodes && seen > episodes) no(`There are only ${episodes} episodes`);
  return { id: id(e.id), version: whole(e.version, 0, 1e15, 'A version'), score: points(e.score), noScore: e.noScore === true, mention: e.mention === true, review: maybe(e.review, r => text(r, 2000, 'A review')), status: status(e.status), seen, episodes, characters, best };
}
export function readScore(x: unknown): ScoreEdit {
  const e = thing(x), s = { score: points(e.score), was: points(e.was) };
  return e.character !== undefined ? { ...s, character: id(e.character) } : { ...s, title: id(e.title), ...(e.episode !== undefined && { episode: whole(e.episode, 1, 9999, 'The number of an episode') }) };
}
export function readFacts(x: unknown): Facts {
  const f = thing(x), words = (v: unknown, most: number, long: number, what: string) => many(v, most, what).map(w => text(w, long, `One of the ${what}`));
  return {
    mal: maybe(f.mal, id), anilist: maybe(f.anilist, id), en: maybe(f.en, v => text(v, 300, 'A title')), jp: text(f.jp, 300, 'A title'), native: maybe(f.native, v => text(v, 300, 'A title')), names: words(f.names, 100, 300, 'names'),
    type: text(f.type, 20, 'A type'), aired: maybe(f.aired, v => like(v, /^\d{4}(-\d\d){0,2}$/, 'Unknown date')), studio: maybe(f.studio, v => text(v, 100, 'A studio')), genres: words(f.genres, 40, 40, 'genres'),
    minutes: maybe(f.minutes, v => whole(v, 1, 999, 'The length of an episode')), everyone: points(f.everyone), episodes: whole(f.episodes, 0, 9999, 'The number of episodes'), related: many(f.related, 300, 'related titles').map(id),
    cover: maybe(f.cover, v => like(v, new RegExp(`^${OWN}$`), 'Unknown cover')), color: maybe(f.color, v => like(v, /^#[0-9a-f]{6}$/, 'Unknown colour')),
  };
}

/** What the server knows about a title before an import. */
export interface Stored extends Row { id: number; csv_title: string | null; mal: number | null; anilist: number | null; series: number }

/** Numbers for new titles. A new season joins the series of the titles AniList links it to. */
function newcomers(stored: Stored[], last: number) {
  let next = Math.max(last, ...stored.map(s => s.id));
  const series = new Map(stored.flatMap(s => (s.anilist ? [[s.anilist, s.series] as const] : [])));
  return (f: Facts | null) => {
    const id = ++next, own = f?.related.map(n => series.get(n)).find(s => s !== undefined) ?? id;
    if (f?.anilist) series.set(f.anilist, own);
    return { id, series: own };
  };
}
export type NewTitle = Partial<Facts> & Row & { id: number; series: number; csv_title: string | null };

/** A title that is not on OglądajAnime. */
export function byHand(stored: Stored[], f: Facts, last: number): NewTitle {
  const same = stored.find(s => (f.mal && s.mal === f.mal) || (f.anilist && s.anilist === f.anilist));
  if (same) no(`“${same.title}” is already on the list`);
  return { ...f, ...newcomers(stored, last)(f), csv_title: null, title: f.jp, status: 'planned', score: null, seen: 0 };
}

/** What a new export changes. A title known under another name, or added by hand before, is the same title with all its notes. */
export function plan(stored: Stored[], rows: Row[], facts: Record<string, Facts | null>, last: number) {
  const { added, changed, missing, big } = compare(stored.flatMap(s => (s.csv_title ? [{ ...s, title: s.csv_title }] : [])), rows);
  const number = newcomers(stored, last), here = new Set(rows.map(r => r.title)), taken = new Map<number, string>();
  // `went`: the list says something new about my progress. `rated`: about the score
  const news = (before: Row, after: Row, id: number) => ({ ...after, id, went: before.status !== after.status || before.seen !== after.seen, rated: before.score !== after.score });
  const moved: ReturnType<typeof news>[] = [], fresh: NewTitle[] = [];
  for (const r of added) {
    const f = facts[r.title] ?? null, same = stored.find(s => f?.mal && s.mal === f.mal) ?? stored.find(s => !s.csv_title && s.title === r.title);
    const rival = (same?.csv_title && here.has(same.csv_title) ? same.csv_title : undefined) ?? taken.get(f?.mal ?? 0);
    if (rival) no(`“${r.title}” and “${rival}” are matched with the same anime. Pick another match for the new one`);
    if (f?.mal) taken.set(f.mal, r.title);
    if (same) moved.push(news(same, r, same.id));
    else fresh.push({ ...f, ...r, type: r.type || f?.type || 'TV', ...number(f), csv_title: r.title });
  }
  const back = new Set(moved.map(m => m.id));
  return { changed: [...changed.map(c => news(c.before, c.after, c.id)), ...moved], added: fresh, gone: missing.filter(m => !back.has(m.id)).map(m => m.id), big };
}
