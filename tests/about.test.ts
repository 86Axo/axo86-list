import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preview, spread, standing } from '../shared/about.ts';
import type { Title } from '../shared/rules.ts';

const title = (id: number, x: Partial<Title> = {}): Title => ({
  id, mal: id, en: `Title ${id}`, jp: '', native: null, names: [], type: 'TV', aired: null, year: null, studio: null, genres: [], minutes: 24, everyone: 70, series: id,
  cover: null, color: null, status: 'done', seen: 12, episodes: 12, score: 50, mention: false, place: null, review: null, characters: [], best: [], ...x,
});

test('a score is set against my others and against everyone', () => {
  const all = [title(1, { score: 100 }), title(2, { score: 70 }), title(3, { score: 20, everyone: null }), title(4, { score: null, status: 'planned' }), title(5, { score: 60 })], say = (i: number) => standing(all[i]!, all).join(' ');
  assert.equal(say(0), 'Perfect. Higher than 100% of what I have scored, and 30 above the 70 everyone else gives it.');
  assert.equal(say(1), 'Great. Higher than 66% of what I have scored, and exactly what everyone else gives it.');
  assert.equal(say(2), 'Not for me. Lower than 100% of what I have scored.');
  assert.equal(say(3), 'Not started yet. Everyone else gives it 70.');
  assert.deepEqual([spread(all).at(-1), spread(all)[3], spread(all).reduce((a, b) => a + b)], [1, 1, 4]);
  assert.equal(spread([title(1, { score: 1 })])[0], 1);
});
test('a link preview names every favorite', () => {
  const p = preview(title(1, { score: 98, characters: [{ id: 1, name: 'Shin', image: '', score: null }, { id: 2, name: 'Lena', image: '', score: null }], best: [{ number: 9, name: 'Goodbye', still: null, score: 95 }] }));
  assert.deepEqual([p.name, p.text], ['Title 1: 98/100', 'Adored. Finished, 12 of 12. Favorite characters: Shin and Lena. Best episode: 9, Goodbye.']);
  assert.equal(preview(title(1, { score: null, status: 'watching', seen: 3 })).text, 'Watching, 3 of 12.');
});
