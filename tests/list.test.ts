import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facts, type Media } from '../shared/anilist.ts';
import { compare, readCsv } from '../shared/csv.ts';
import { EVERYTHING, fromAddress, seasons, show, toAddress } from '../shared/list.ts';
import { finalScore, finalStatus, range, TIERS, tierOf, type Title } from '../shared/rules.ts';
import { flat, typos } from '../shared/search.ts';

const HEAD = '"#","Okładka","Tytuł","Status","Ocena","Postęp","Typ"\n';
const title = (id: number, x: Partial<Title> = {}): Title => ({
  id, mal: id, en: `Title ${id}`, jp: `Namae ${id}`, native: null, names: [], type: 'TV', aired: '2020', year: 2020, studio: null, genres: [], minutes: 24, everyone: 70, series: id,
  cover: null, color: null, status: 'done', seen: 12, episodes: 12, score: 50, mention: false, place: null, review: null, characters: [], best: [], ...x,
});
const ids = (list: Title[], v = {}) => show(list, { ...EVERYTHING, ...v }, 'en').entries.map(e => e.title.id);

test('CSV: quotes, commas and Polish words', () => {
  assert.deepEqual(readCsv(`\uFEFF${HEAD}"1","","He said ""hi"", twice","Oglądam","9","3/12","TV"\r\n"2","","B","Nie oglądam","-","0/0","ONA"\n"3","","C","Nie oglądam","4","2/12","TV"\n`), [
    { title: 'He said "hi", twice', status: 'watching', score: 9, seen: 3, episodes: 12, type: 'TV' },
    { title: 'B', status: 'planned', score: null, seen: 0, episodes: 0, type: 'ONA' },
    { title: 'C', status: 'dropped', score: 4, seen: 2, episodes: 12, type: 'TV' },
  ]);
});
test('CSV: a broken file is refused with the place', () => {
  assert.throws(() => readCsv('a,b\n1,2'), /Tytuł/);
  assert.throws(() => readCsv(`${HEAD}"1","","A","Oglądam","11","3/12","TV"`), /Row 1 \(A\).*1 to 10/);
  assert.throws(() => readCsv(`${HEAD}"1","","A","Coś","1","3/12","TV"`), /unknown status/);
  assert.throws(() => readCsv(`${HEAD}"1","","A","Oglądam","1","x","TV"`), /progress/);
  assert.throws(() => readCsv(`${HEAD}"1","","A","Oglądam","1","1/2","TV"\n"2","","A","Oglądam","1","1/2","TV"`), /twice/);
  assert.throws(() => readCsv(`${HEAD}"1","","A","Oglądam","1","1/2","TV""2","","B","Oglądam","1","1/2","TV"`), /13 columns instead of 7/);
});
test('CSV: only real changes count, a big one asks first', () => {
  const row = (t: string, x = {}) => ({ title: t, status: 'watching' as const, score: 8, seen: 3, episodes: 12, type: 'TV', ...x });
  const known = [...'ABCDEFGHIJ'].map((t, i) => ({ ...row(t), id: i + 1 }));
  const same = compare(known, known.map(({ id: _, ...r }) => r));
  assert.deepEqual([same.added, same.changed, same.missing, same.big], [[], [], [], false]);
  const next = compare(known, [...known.slice(1).map((k, i) => (i ? k : { ...k, seen: 4 })), row('New')]);
  assert.deepEqual([next.added.map(r => r.title), next.changed.map(c => c.id), next.missing.map(m => m.id), next.big], [['New'], [2], [1], false]);
  assert.equal(compare(known, known.slice(3)).big, true);
  assert.equal(compare([], known).big, false);
});
test('scores and statuses', () => {
  assert.equal(finalStatus('watching', 12, 12), 'done');
  assert.equal(finalStatus('watching', 0, 0), 'watching');
  assert.equal(finalScore('done', 7, null, false), 70);
  assert.equal(finalScore('done', 7, 64, false), 64);
  assert.equal(finalScore('planned', 10, 90, false), null);
  assert.equal(finalScore('done', 7, 64, true), null);
  assert.deepEqual([100, 99.6, 99.4, 90, 50, 29, 1].map(s => tierOf(s).name), ['Perfect', 'Perfect', 'Adored', 'Adored', 'Fine', 'Not for me', 'Not for me']);
  assert.deepEqual(TIERS.map(range).slice(0, 2), ['100', '90–99']);
});
test('search forgives typing mistakes only when nothing matches', () => {
  assert.equal(flat('86: Eighty-Six ★ Pokémon'), '86 eighty six pokemon');
  assert.deepEqual([typos('frerien', 'frieren'), typos('abc', 'abcdef'), typos('abc', 'abcdef', true)], [2, 3, 0]);
  const list = [title(1, { en: '86 EIGHTY-SIX', studio: 'A-1 Pictures' }), title(2, { en: 'Sword Art Online', characters: [{ id: 1, name: 'Asuna Yuuki', image: '', score: 90 }] }), title(3, { en: 'Tokyo Ghoul' })];
  const find = (q: string) => { const r = show(list, { ...EVERYTHING, q }, 'en'); return [r.titles.map(t => t.id), r.close]; };
  assert.deepEqual(find('eighty six'), [[1], false]);
  assert.deepEqual(find('a-1 pictures'), [[1], false]);
  assert.deepEqual(find('asuna'), [[2], false]);
  assert.deepEqual(find('swordart'), [[2], false]);
  assert.deepEqual(find('tokio goul'), [[3], true]);
  assert.deepEqual(find('87'), [[], false]);
});
test('other names are kept only when the search can use them', () => {
  const media = { title: { romaji: 'Shingeki no Kyojin', english: 'Attack on Titan', native: '進撃の巨人' }, synonyms: ['AoT', '進撃の巨人', 'Атака титанов', 'ATTACK ON TITAN!', 'aot'], startDate: {}, studios: { nodes: [] }, relations: { edges: [] } } as unknown as Media;
  assert.deepEqual(facts(media).names, ['Shingeki no Kyojin', 'AoT']);
  assert.deepEqual(facts({ ...media, title: { ...media.title, english: null } }).names, ['Shingeki no Kyojin', 'AoT', 'ATTACK ON TITAN!']);
});
test('filters combine and tabs count what the other filters leave', () => {
  const list = [title(1, { genres: ['Drama'], year: 2021 }), title(2, { genres: ['Drama'], status: 'watching' }), title(3, { score: 95, mention: true })];
  const r = show(list, { ...EVERYTHING, genre: 'Drama', status: 'watching' }, 'en');
  assert.deepEqual([r.titles.map(t => t.id), r.counts[''], r.counts.done, r.counts.watching], [[2], 2, 1, 1]);
  assert.deepEqual([ids(list, { year: '2021' }), ids(list, { mention: true })], [[1], [3]]);
  assert.equal(show(list, { ...EVERYTHING, q: 'title', year: '2021' }, 'en').hidden, 2);
});
test('order: my own order settles ties, no score stays last both ways', () => {
  const list = [title(1, { score: 100, place: 2 }), title(2, { score: 100, place: 1 }), title(3, { score: null }), title(4, { score: 20 }), title(5, { score: 100 })];
  assert.deepEqual(ids(list), [2, 1, 5, 4, 3]);
  assert.deepEqual(ids(list, { reverse: true }), [4, 2, 1, 5, 3]);
  assert.deepEqual(ids([title(1, { score: 60, everyone: 80 }), title(2, { score: 90, everyone: 80 })], { sort: 'gap', reverse: true }), [1, 2]);
});
test('seasons fold into one line with the mean score', () => {
  const list = [title(1, { series: 9, aired: '2021-04', score: 80 }), title(2, { series: 9, aired: '2019-01', type: 'OVA', score: null }), title(3, { series: 9, aired: '2023', score: 61, place: 3 }), title(4)];
  const [s, alone] = seasons(list);
  assert.deepEqual([s!.title.id, s!.parts.map(p => p.id), s!.score, s!.place, alone!.parts.length], [1, [2, 1, 3], 70.5, 3, 1]);
});
test('a series without a date for its last part goes by the latest year it knows', () => {
  const list = [title(1, { year: 2014, aired: '2014', series: 1 }), title(2, { year: null, aired: null, series: 1 }), title(3, { year: 2010, aired: '2010' }), title(4, { year: null, aired: null })];
  assert.deepEqual(ids(list, { group: true, sort: 'year' }), [1, 3, 4]);
});
test('the address remembers the view and survives nonsense', () => {
  const v = { ...EVERYTHING, q: 'a & b', genre: 'Sci-Fi', group: true, sort: 'gap' as const, reverse: true };
  assert.deepEqual(fromAddress(toAddress(v).split('?')[1]!), v);
  assert.equal(toAddress(EVERYTHING), '/list');
  assert.deepEqual(fromAddress('sort=constructor&status=toString&group=2'), EVERYTHING);
});
