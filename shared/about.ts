/** What pages say about themselves in the tab and in link previews, and where one title stands among my scores. */
import { colorOf, tierOf, type Title, watched } from './rules.ts';

export const SITE = 'Axo86’s anime list';
/** Every page except those of single titles. */
export const PAGES: Record<string, { name: string; back: string; text: string }> = {
  '/': { name: '', back: 'home', text: 'Everything Axo86 has watched, scored from 1 to 100.' },
  '/list': { name: 'List', back: 'the list', text: 'Everything Axo86 has watched, scored from 1 to 100.' },
  '/characters': { name: 'Favorite characters', back: 'characters', text: 'The characters Axo86 likes the most, best first.' },
  '/episodes': { name: 'Best episodes', back: 'episodes', text: 'The episodes Axo86 likes the most, best first.' },
  '/stats': { name: 'Stats', back: 'stats', text: 'How Axo86 scores anime, and where everyone else disagrees.' },
  '/admin': { name: 'Panel', back: 'the panel', text: 'Only Axo86 can come in here.' },
};
export const heading = (name: string) => (name ? `${name}, ${SITE}` : SITE);

const share = (part: number, all: number) => Math.floor((part / all) * 100);

/** "Adored. Higher than 98% of what I have scored, and 13 above the 85 everyone else gives it." In two pieces, the first one goes bold. */
export function standing(t: Title, all: Title[]): [string, string] {
  const { score, everyone } = t;
  if (score === null) return [t.status === 'planned' ? 'Not started yet.' : 'No score yet.', everyone ? `Everyone else gives it ${everyone}.` : ''];
  const others = all.filter(x => x.score !== null && x !== t).map(x => x.score!), under = share(others.filter(s => s < score).length, others.length), over = share(others.filter(s => s > score).length, others.length);
  const place = under >= over ? `Higher than ${under}%` : `Lower than ${over}%`, gap = score - (everyone ?? 0);
  return [`${tierOf(score).name}.`, `${place} of what I have scored${!everyone ? '' : !gap ? ', and exactly what everyone else gives it' : `, and ${Math.abs(gap)} ${gap > 0 ? 'above' : 'below'} the ${everyone} everyone else gives it`}.`];
}

/** How many of my scores fall into each five points. */
export const spread = (all: Title[]) => all.reduce((bins, { score }) => { if (score !== null) bins[Math.max(0, Math.ceil(score / 5) - 1)]!++; return bins; }, Array<number>(20).fill(0));

const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join());
export function preview(t: Title) {
  const people = t.characters.map(c => c.name), best = t.best.map(e => `${e.number}, ${e.name}`);
  return {
    name: t.score === null ? t.en : `${t.en}: ${t.score}/100`,
    text: [t.score !== null && tierOf(t.score).name, t.status === 'watching' ? `Watching, ${watched(t)}` : watched(t),
      people.length && `Favorite ${people.length > 1 ? 'characters' : 'character'}: ${list(people)}`, best.length && `Best ${best.length > 1 ? 'episodes' : 'episode'}: ${best.join('; ')}`].filter(Boolean).map(s => `${s}.`).join(' '),
    color: colorOf(t.score),
  };
}
