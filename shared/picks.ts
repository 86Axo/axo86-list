/** What the other pages are made of: favorite characters, best episodes, titles close to the end, and the draw. */
import type { Character, Episode, Title } from './rules.ts';

const best = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);

/** Everyone I picked, once each, with all their titles. Those without a score follow the scored ones, by their best title. */
export interface Person extends Character { titles: Title[] }
export function people(all: Title[]): Person[] {
  const found = new Map<number, Person>();
  for (const t of all) for (const c of t.characters) {
    const p = found.get(c.id);
    if (p) p.titles.push(t); else found.set(c.id, { ...c, titles: [t] });
  }
  for (const p of found.values()) p.titles.sort((a, b) => best(a.score, b.score));
  return [...found.values()].sort((a, b) => best(a.score, b.score) || best(a.titles[0]!.score, b.titles[0]!.score));
}

export interface Shown extends Episode { title: Title }
export const episodes = (all: Title[]): Shown[] => all.flatMap(title => title.best.map(e => ({ ...e, title }))).sort((a, b) => best(a.score, b.score) || best(a.title.score, b.title.score));

/** Titles under way, closest to the end first. One episode is only a try. */
export const underWay = (all: Title[]) => all.filter(t => t.status === 'watching' && t.seen > 1 && t.episodes > t.seen).sort((a, b) => (a.episodes - a.seen) - (b.episodes - b.seen) || best(a.score, b.score));

/** One of the titles I love. None comes up twice until all of them have. */
export function draw(all: Title[], drawn: number[], random = Math.random) {
  const loved = all.filter(t => t.score !== null && t.score >= 80), fresh = loved.filter(t => !drawn.includes(t.id)), from = fresh.length ? fresh : loved, title = from[Math.floor(random() * from.length)];
  return { title, drawn: title ? [...(fresh.length ? drawn : []), title.id] : [] };
}
