import assert from 'node:assert/strict';
import { test } from 'node:test';
import { show, fromAddress } from '../shared/list.ts';
import { draw, episodes, people, underWay } from '../shared/picks.ts';
import type { Character, Title } from '../shared/rules.ts';
import { averages, common, podium, scores, takes, years } from '../shared/stats.ts';

const title = (id: number, x: Partial<Title> = {}): Title => ({
  id, mal: id, en: `Title ${id}`, jp: '', native: null, names: [], type: 'TV', aired: null, year: null, studio: null, genres: [], minutes: 30, everyone: 70, series: id,
  cover: null, color: null, status: 'done', seen: 12, episodes: 12, score: 50, mention: false, place: null, review: null, characters: [], best: [], ...x,
});
const who = (id: number, score: number | null): Character => ({ id, name: `Person ${id}`, image: '', score });

test('a character of several titles appears once, the unscored ones come last', () => {
  const all = [title(1, { score: 60, characters: [who(1, 80), who(2, null)] }), title(2, { score: 90, characters: [who(1, 80), who(3, null)] }), title(3, { characters: [who(4, 95)] })];
  assert.deepEqual(people(all).map(p => [p.id, ...p.titles.map(t => t.id)]), [[4, 3], [1, 2, 1], [3, 2], [2, 1]]);
});
test('several best episodes of one title all count', () => {
  const e = (number: number, score: number | null) => ({ number, name: '', still: null, score });
  assert.deepEqual(episodes([title(1, { best: [e(3, 70), e(9, null)] }), title(2, { best: [e(1, 100)] })]).map(x => [x.title.id, x.number]), [[2, 1], [1, 3], [1, 9]]);
});
test('under way: closest to the end first, without mere tries and unknown lengths', () => {
  const w = (id: number, seen: number, n: number) => title(id, { status: 'watching', seen, episodes: n });
  assert.deepEqual(underWay([w(1, 2, 12), w(2, 11, 12), w(3, 1, 2), w(4, 5, 0), title(5)]).map(t => t.id), [2, 1]);
});
test('the draw repeats nothing until every loved title has come up', () => {
  const all = [title(1, { score: 80 }), title(2, { score: 100 }), title(3, { score: 79 }), title(4, { score: 90 })], seen: number[] = [];
  let drawn: number[] = [];
  for (let i = 0; i < 4; i++) { const d = draw(all, drawn, () => 0.99); drawn = d.drawn; seen.push(d.title!.id); }
  assert.deepEqual(seen.slice(0, 3).sort(), [1, 2, 4]);
  assert.deepEqual(drawn, [seen[3]]);
  assert.deepEqual(draw([title(1)], []), { title: undefined, drawn: [] });
});
test('every bar counts exactly what its link shows', () => {
  const all = [title(1, { year: 2020, genres: ['Action', 'Drama'], studio: 'A & B', score: 90 }), title(2, { year: 2022, genres: ['Action'], score: null, status: 'planned', seen: 0 }), title(3, { year: 2022, genres: ['Drama'], studio: 'A & B', score: 71 })];
  assert.deepEqual(years(all).map(b => [b.name, b.titles, b.mean]), [['2020', 1, 90], ['2021', 0, null], ['2022', 2, 71]]);
  for (const b of [...years(all), ...common(all, 'genre', 9), ...common(all, 'studio', 9)]) assert.equal(show(all, fromAddress(b.to.split('?')[1]!), 'en').titles.length, b.titles, b.name);
  assert.deepEqual(scores(all).filter(b => b.titles).map(b => [b.name, b.to]), [['Adored', '/list#90s'], ['Great', '/list#70s']]);
  assert.deepEqual(podium(all, 'Action').map(t => t.id), [1]);
});
test('hot takes leave out small differences and titles nobody else scored', () => {
  const all = [title(1, { score: 90 }), title(2, { score: 74 }), title(3, { score: 20 }), title(4, { score: 60 }), title(5, { score: 1, everyone: null })], t = takes(all);
  assert.deepEqual([t.above.map(x => x.id), t.below.map(x => x.id)], [[1], [3, 4]]);
  assert.deepEqual(averages(all), { mine: 61, theirs: 70 });
});
