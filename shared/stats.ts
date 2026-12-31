/** The numbers behind the Stats page. Every bar leads to the list with exactly the titles it counts. */
import { EVERYTHING, gap, hours, mean, show, toAddress } from './list.ts';
import { short, TIERS, tierOf, type Title } from './rules.ts';

export interface Bar { name: string; titles: number; mean: number | null; hours: number; to: string }
const bar = (name: string, list: Title[], to: string): Bar => ({ name, titles: list.length, mean: mean(list.map(t => t.score)), hours: hours(list), to });

/** Genres or studios, the most common first. */
export function common(all: Title[], key: 'genre' | 'studio', most: number): Bar[] {
  const names = new Set(all.flatMap(t => (key === 'genre' ? t.genres : t.studio ?? [])));
  return [...names].map(name => bar(name, all.filter(t => (key === 'genre' ? t.genres.includes(name) : t.studio === name)), toAddress({ ...EVERYTHING, [key]: name })))
    .sort((a, b) => b.titles - a.titles || (b.mean ?? 0) - (a.mean ?? 0)).slice(0, most);
}
/** Every year from the oldest title to the newest one, the empty ones too. */
export function years(all: Title[]): Bar[] {
  const known = all.flatMap(t => t.year ?? []), first = Math.min(...known);
  return known.length ? Array.from({ length: Math.max(...known) - first + 1 }, (_, i) => bar(String(first + i), all.filter(t => t.year === first + i), toAddress({ ...EVERYTHING, year: String(first + i) }))) : [];
}
export const scores = (all: Title[]) => TIERS.map(tier => ({ tier, ...bar(tier.name, all.filter(t => t.score !== null && tierOf(t.score) === tier), `/list#${short(tier)}`) }));

/** Where I and everyone else disagree the most. Less than 5 points is no disagreement. */
export function takes(all: Title[], most = 5) {
  const far = all.filter(t => Math.abs(gap(t) ?? 0) >= 5).sort((a, b) => gap(b)! - gap(a)!);
  return { above: far.filter(t => gap(t)! > 0).slice(0, most), below: far.filter(t => gap(t)! < 0).reverse().slice(0, most) };
}
/** What I give on average, and what everyone else gives the same titles. */
export function averages(all: Title[]) {
  const both = all.filter(t => gap(t) !== null);
  return { mine: mean(both.map(t => t.score)), theirs: mean(both.map(t => t.everyone)) };
}
/** The best three of a genre, in the order of the list. */
export const podium = (all: Title[], genre: string) => show(all, { ...EVERYTHING, genre }, 'en').entries.filter(e => e.score !== null).slice(0, 3).map(e => e.title);
