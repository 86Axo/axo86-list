/** Scores and statuses: the same rules for the import, the database and the page. */
export const STATUS = { watching: 'Watching', done: 'Finished', paused: 'Paused', dropped: 'Dropped', planned: 'Planned' } as const;
export type Status = keyof typeof STATUS;

export interface Character { id: number; name: string; image: string; score: number | null }
export interface Episode { number: number; name: string; still: string | null; score: number | null }
export interface Title {
  id: number; mal: number | null; en: string; jp: string; native: string | null; names: string[];
  type: string; aired: string | null; year: number | null; studio: string | null; genres: string[]; minutes: number; everyone: number | null;
  series: number; cover: string | null; color: string | null;
  status: Status; seen: number; episodes: number; score: number | null; mention: boolean; place: number | null; review: string | null;
  characters: Character[]; best: Episode[];
}

/** Every episode seen means finished, whatever the list says. */
export const finalStatus = (status: Status, seen: number, episodes: number): Status => (episodes > 0 && seen >= episodes ? 'done' : status);

/** My 1-100 score, or the one from the list times ten. Planned titles and those marked "no score" have none. */
export const finalScore = (status: Status, csv: number | null, mine: number | null, noScore: boolean) =>
  status === 'planned' || noScore ? null : (mine ?? (csv ? csv * 10 : null));

/** I score strictly: 50 is a fair score, so the names turn sour only below it. */
export const TIERS = [
  { from: 100, name: 'Perfect' }, { from: 90, name: 'Adored' }, { from: 80, name: 'Loved' }, { from: 70, name: 'Great' }, { from: 60, name: 'Good' },
  { from: 50, name: 'Fine' }, { from: 40, name: 'Meh' }, { from: 30, name: 'Weak' }, { from: 0, name: 'Not for me' },
] as const;
export type Tier = (typeof TIERS)[number];
export const tierOf = (score: number): Tier => TIERS.find(t => Math.round(score) >= t.from) ?? TIERS[8];
export const range = ({ from }: Tier) => (from === 100 ? '100' : from ? `${from}–${from + 9}` : '1–29');
/** "90s": the name of a tier in the jump bar, in charts and in the address. */
export const short = (tier: Tier | null) => (!tier ? 'No score' : tier.from === 100 ? '100' : tier.from ? `${tier.from}s` : 'Under 30');

// Warm means loved, cool means not. 50 is a fair score here, so the cool end starts below it
const RAMP: [number, number[]][] = [[0, [31, 47, 87]], [35, [44, 74, 134]], [48, [74, 85, 134]], [60, [109, 84, 116]], [72, [138, 75, 87]], [86, [168, 64, 28]], [100, [184, 52, 0]]];
export function colorOf(score: number | null) {
  if (score === null) return '#3f465e';
  const i = Math.max(1, RAMP.findIndex(([s]) => s >= score)), [from, a] = RAMP[i - 1]!, [to, b] = RAMP[i]!, k = (score - from) / (to - from);
  return `#${a.map((v, j) => Math.round(v + (b[j]! - v) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** The colour of a whole tier is that of its middle. */
export const tint = (tier: Tier | null) => colorOf(!tier ? null : tier.from === 100 ? 100 : tier.from ? tier.from + 5 : 20);

/** "Finished, 11 of 11". Watching goes without saying next to a number of episodes. */
export const watched = (t: Title) => `${t.status === 'watching' ? '' : `${STATUS[t.status]}, `}${t.seen} of ${t.episodes || '?'}`;
