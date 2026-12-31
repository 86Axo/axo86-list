/** What the list shows: filters, order, seasons folded together, and the address that remembers all of it. */
import { type Status, STATUS, type Title } from './rules.ts';
import { bare, flat, search } from './search.ts';

export const SORTS = { score: 'My score', everyone: 'Everyone’s score', gap: 'Me against everyone', title: 'Title', year: 'Year' } as const;
export type Sort = keyof typeof SORTS;
export type Lang = 'en' | 'jp';

export interface View {
  q: string; status: Status | ''; genre: string; type: string; year: string; studio: string;
  mention: boolean; group: boolean; sort: Sort; reverse: boolean; covers: boolean;
}
export const EVERYTHING: View = { q: '', status: '', genre: '', type: '', year: '', studio: '', mention: false, group: false, sort: 'score', reverse: false, covers: false };
export const FILTERS = ['status', 'genre', 'type', 'year', 'studio', 'mention'] as const;

export function toAddress(v: View) {
  const p = new URLSearchParams();
  for (const k of Object.keys(EVERYTHING) as (keyof View)[]) if (v[k] !== EVERYTHING[k]) p.set(k, v[k] === true ? '1' : String(v[k]));
  return p.size ? `/list?${p}` : '/list';
}
export function fromAddress(query: string): View {
  const p = new URLSearchParams(query), v = { ...EVERYTHING }, t = (k: string) => p.get(k) ?? '';
  for (const k of ['q', 'genre', 'type', 'year', 'studio'] as const) v[k] = t(k);
  for (const k of ['mention', 'group', 'reverse', 'covers'] as const) v[k] = t(k) === '1';
  if (Object.hasOwn(STATUS, t('status'))) v.status = t('status') as Status;
  if (Object.hasOwn(SORTS, t('sort'))) v.sort = t('sort') as Sort;
  return v;
}

/** One line of the list: a title, or a whole series when seasons are grouped. */
export interface Entry { title: Title; parts: Title[]; score: number | null; everyone: number | null; place: number }

export const mean = (a: (number | null)[]) => { const n = a.filter(x => x !== null); return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null; };
const one = (title: Title): Entry => ({ title, parts: [title], score: title.score, everyone: title.everyone, place: title.place ?? Infinity });
export function seasons(list: Title[]): Entry[] {
  return [...Map.groupBy(list, x => x.series).values()].map(parts => {
    if (parts.length === 1) return one(parts[0]!);
    parts.sort((a, b) => (a.aired ?? '9').localeCompare(b.aired ?? '9') || a.id - b.id);
    // The series goes by its first proper season, not by a short that aired before it
    return { title: parts.find(p => p.type === 'TV') ?? parts[0]!, parts, score: mean(parts.map(p => p.score)), everyone: mean(parts.map(p => p.everyone)), place: Math.min(...parts.map(p => p.place ?? Infinity)) };
  });
}

const latest = (parts: Title[]) => parts.reduce<number | null>((y, p) => (p.year === null ? y : Math.max(y ?? 0, p.year)), null);
export const gap = (e: { score: number | null; everyone: number | null }) => (e.score === null || e.everyone === null ? null : e.score - e.everyone);
export const nameOf = (t: Title, lang: Lang) => (lang === 'jp' ? t.jp : t.en);
export const hours = (list: Title[]) => list.reduce((n, t) => n + t.seen * t.minutes, 0) / 60;

const texts = new WeakMap<Title, string>();
const textOf = (t: Title) => {
  let s = texts.get(t);
  if (!s) texts.set(t, (s = `${flat([t.en, t.jp, t.native, ...t.names, t.studio, t.year, ...t.characters.map(c => c.name)].join(' '))} ${bare(t.en)} ${bare(t.jp)}`));
  return s;
};

export interface Result { titles: Title[]; entries: Entry[]; counts: Record<Status | '', number>; hidden: number; close: boolean }
export function show(all: Title[], v: View, lang: Lang): Result {
  const { hits, close } = search(v.q, all, textOf);
  const others = hits.filter(t => (!v.genre || t.genres.includes(v.genre)) && (!v.type || t.type === v.type) && (!v.year || String(t.year) === v.year)
    && (!v.studio || t.studio === v.studio) && (!v.mention || t.mention));
  const titles = v.status ? others.filter(t => t.status === v.status) : others;
  const counts = { '': others.length, watching: 0, done: 0, paused: 0, dropped: 0, planned: 0 };
  for (const t of others) counts[t.status]++;

  const key: Record<Sort, (e: Entry) => number | string | null> = {
    score: e => e.score, everyone: e => e.everyone, gap, title: e => nameOf(e.title, lang), year: e => latest(e.parts),
  };
  const value = key[v.sort], way = (v.sort === 'title' ? 1 : -1) * (v.reverse ? -1 : 1);
  const entries = (v.group ? seasons(titles) : titles.map(one)).sort((a, b) => {
    const x = value(a), y = value(b);
    // Titles without a value stay at the end in both directions
    if (x === null || y === null) return Number(x === null) - Number(y === null) || byName(a, b);
    return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * way || (a.place === b.place ? 0 : a.place - b.place) || byName(a, b);
  });
  function byName(a: Entry, b: Entry) { return nameOf(a.title, lang).localeCompare(nameOf(b.title, lang)); }
  return { titles, entries, counts, hidden: hits.length - titles.length, close };
}
