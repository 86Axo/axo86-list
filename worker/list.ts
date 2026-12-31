import type { PanelTitle } from '../shared/edit.ts';
import { type Character, type Episode, finalScore, finalStatus, type Status, type Title } from '../shared/rules.ts';

type Raw = Omit<Title, 'names' | 'genres' | 'characters' | 'best' | 'mention' | 'year' | 'score'> & {
  names: string; genres: string; mention: number; csv_score: number | null; mine: number | null; no_score: number;
};
type More = { version: number; anilist: number | null; listed: string | null; base_status: Status; base_seen: number; own_status: Status | null; own_seen: number | null };
const COLUMNS = `t.id, t.mal, coalesce(t.name_en, t.name_jp) en, t.name_jp jp, t.name_native native, t.other_names names, t.type, t.aired, t.studio, t.genres, coalesce(t.minutes, 24) minutes,
  t.everyone, coalesce(t.series, t.id) series, t.cover, t.color, coalesce(n.status, t.status) status, coalesce(n.seen, t.seen) seen, t.episodes, t.csv_score,
  n.score mine, coalesce(n.no_score, 0) no_score, coalesce(n.mention, 0) mention, n.place, n.review`;
const MORE = 't.version, t.anilist, t.csv_title listed, t.status base_status, t.seen base_seen, n.status own_status, n.seen own_seen';

async function read(db: D1Database, ids: number[] | undefined, more: boolean) {
  const part = (sql: string, key: string, order = '') => (ids ? db.prepare(`${sql} WHERE ${key} IN (SELECT value FROM json_each(?)) ${order}`).bind(JSON.stringify(ids)) : db.prepare(`${sql} ${order}`));
  const [titles, characters, episodes] = await db.batch([
    part(`SELECT ${COLUMNS}${more ? `, ${MORE}` : ''} FROM titles t LEFT JOIN notes n ON n.title = t.id`, 't.id'),
    part(`SELECT f.title, c.id, c.name, c.image, c.score${more ? ', c.anilist' : ''} FROM favorite_characters f JOIN characters c ON c.id = f.character`, 'f.title', 'ORDER BY f.title, f.place'),
    part('SELECT title, number, name, still, score FROM favorite_episodes', 'title', 'ORDER BY title, place, number'),
  ]) as [D1Result<Raw & More>, D1Result<Character & { title: number }>, D1Result<Episode & { title: number }>];
  const people = Map.groupBy(characters.results, c => c.title), best = Map.groupBy(episodes.results, e => e.title);
  return titles.results.map(({ csv_score, mine, no_score, version, anilist, listed, base_status, base_seen, own_status, own_seen, ...t }) => {
    const status = finalStatus(t.status, t.seen, t.episodes);
    const title: Title = {
      ...t, status, names: JSON.parse(t.names), genres: JSON.parse(t.genres), mention: !!t.mention, year: t.aired ? Number(t.aired.slice(0, 4)) : null,
      score: finalScore(status, csv_score, mine, !!no_score),
      characters: (people.get(t.id) ?? []).map(({ title: _, ...c }) => c), best: (best.get(t.id) ?? []).map(({ title: _, ...e }) => e),
    };
    return more ? { ...title, version, anilist, listed, csv: csv_score, mine, noScore: !!no_score, base: { status: finalStatus(base_status, base_seen, t.episodes), seen: base_seen }, raw: base_status, own: own_status ? { status: own_status, seen: own_seen ?? 0 } : null } : title;
  });
}
/** The whole list, or some of its titles. */
export const readList = (db: D1Database, ids?: number[]): Promise<Title[]> => read(db, ids, false);
export const readPanel = (db: D1Database, ids?: number[]) => read(db, ids, true) as Promise<PanelTitle[]>;
