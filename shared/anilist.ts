/** AniList: facts about titles and what everyone else gives them. The import, the server and the panel all ask it the same way. */
import { flat, typos } from './search.ts';

export interface Media {
  id: number; idMal: number | null; synonyms: string[]; title: { romaji: string; english: string | null; native: string | null };
  coverImage: { extraLarge: string }; startDate: { year: number | null; month: number | null; day: number | null }; duration: number | null; format: string | null; episodes: number | null;
  genres: string[]; averageScore: number | null; studios: { nodes: { name: string }[] }; relations: { edges: { relationType: string; node: { id: number; type: string } }[] };
}
export const FIELDS = 'id idMal synonyms title{romaji english native}coverImage{extraLarge}startDate{year month day}duration format episodes genres averageScore studios(isMain:true){nodes{name}}relations{edges{relationType node{id type}}}';

export const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Asks again when the service is busy or the connection drops. */
export async function get(url: string, init?: RequestInit) {
  for (let go = 1; ; go++) {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }).catch((e: Error) => e);
    if (!(r instanceof Error) && r.ok) return r;
    if (go === 4 || (!(r instanceof Error) && r.status === 404)) throw new Error(`${new URL(url).host}: ${r instanceof Error ? r.message : r.status}`);
    await wait(r instanceof Error ? 2000 * go : 1000 * Number(r.headers.get('retry-after') ?? 3 * go));
  }
}
export async function anilist<T>(query: string, variables: object): Promise<T> {
  const r = await get('https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return ((await r.json()) as { data: T }).data;
}
export const titles = async (filter: string, type: string, value: unknown) =>
  (await anilist<{ Page: { media: Media[] } }>(`query($v:${type}){Page(perPage:50){media(${filter}:$v,type:ANIME){${FIELDS}}}}`, { v: value })).Page.media;

/** How close the names are, from 0 to 1. A different number of episodes takes some certainty away. */
export const likeness = (title: string, episodes: number, m: Media) =>
  Math.max(...[m.title.romaji, m.title.english, ...m.synonyms].filter(n => n !== null).map(n => 1 - typos(flat(title), flat(n)) / Math.max(title.length, n.length))) - (episodes && m.episodes && episodes !== m.episodes ? 0.1 : 0);
/** Below this a match is shown to me, not trusted. */
export const SURE = 0.85;

/** Titles joined into one series. */
export const JOIN = new Set(['SEQUEL', 'PREQUEL', 'PARENT', 'SIDE_STORY', 'SPIN_OFF', 'SUMMARY', 'ALTERNATIVE']);
const FORMAT: Record<string, string> = { MOVIE: 'Movie', SPECIAL: 'Special', MUSIC: 'Music', TV_SHORT: 'TV' };

export interface Facts {
  mal: number | null; anilist: number | null; en: string | null; jp: string; native: string | null; names: string[]; type: string; aired: string | null; studio: string | null;
  genres: string[]; minutes: number | null; everyone: number | null; episodes: number; related: number[]; cover: string | null; color: string | null;
}
/** Other names serve only the search. Those in scripts nobody types here, and doubles, made up almost a third of the list's weight. */
const useful = (names: string[], known: string | null) => {
  const seen = new Set([flat(known ?? '')]);
  return names.filter(n => /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]+$/u.test(n) && !seen.has(flat(n)) && seen.add(flat(n)));
};
export const facts = (m: Media): Facts => ({
  mal: m.idMal, anilist: m.id, en: m.title.english?.normalize('NFKC') ?? null, jp: m.title.romaji, native: m.title.native, names: useful([m.title.romaji, ...m.synonyms], m.title.english), type: FORMAT[m.format ?? ''] ?? m.format ?? 'TV',
  aired: m.startDate.year ? [m.startDate.year, m.startDate.month, m.startDate.day].filter(Boolean).map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-') : null,
  studio: m.studios.nodes[0]?.name ?? null, genres: m.genres, minutes: m.duration, everyone: m.averageScore, episodes: m.episodes ?? 0,
  related: m.relations.edges.filter(e => e.node.type === 'ANIME' && JOIN.has(e.relationType)).map(e => e.node.id), cover: null, color: null,
});

/** What everyone else gives these titles now. A senseless value is left out, so the old one stays. */
export async function everyone(ids: number[]) {
  const all: { id: number; score: number }[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { Page } = await anilist<{ Page: { media: { id: number; averageScore: unknown }[] } }>('query($v:[Int]){Page(perPage:50){media(id_in:$v,type:ANIME){id averageScore}}}', { v: ids.slice(i, i + 50) });
    for (const { id, averageScore: score } of Page.media) if (Number.isInteger(score) && Number(score) >= 1 && Number(score) <= 100) all.push({ id, score: Number(score) });
  }
  return all;
}
