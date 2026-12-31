import type { Lang } from '../shared/list.ts';
import { nameOf } from '../shared/list.ts';
import { episodes, people, type Person, type Shown } from '../shared/picks.ts';
import type { Title } from '../shared/rules.ts';
import type { Page } from './list.ts';
import { byTier, count, html, type Html, mark, portrait, progress, still, tierHead } from './look.ts';
import { arrive, skyAt } from './motion.ts';

const where = (e: Shown) => `pisode ${e.number}${e.title.episodes ? ` of ${e.title.episodes}` : ''}`;

export const personCard = (p: Person, lang: Lang) => {
  const [first, ...rest] = p.titles;
  return html`<div class="card tilt lz"><a href="/t/${first!.id}">${portrait(p)}${p.score !== null && mark(p.score)}<b>${p.name}</b><small>${nameOf(first!, lang)}</small></a>
    ${rest.length > 0 && html`<details><summary>and ${rest.length} more</summary>${rest.map(t => html`<a href="/t/${t.id}">${nameOf(t, lang)}</a>`)}</details>`}</div>`;
};
export const episodeCard = (e: Shown, lang: Lang) =>
  html`<a class="ep tilt lz" href="/t/${e.title.id}">${still(e, e.title)}${e.score !== null && mark(e.score)}<b>${e.name}</b><small>${nameOf(e.title, lang)}, e${where(e)}</small></a>`;
const episodeRow = (e: Shown, lang: Lang) =>
  html`<a class="er lz" href="/t/${e.title.id}">${still(e, e.title)}<span><b>${e.name}</b><small>${nameOf(e.title, lang)}</small></span><span class="where">${progress(0, e.title.episodes, [e.number])}E${where(e)}</span>${mark(e.score)}</a>`;

function picks(main: HTMLElement, title: string, word: string, all: { score: number | null }[], body: Html[]): Page {
  main.innerHTML = html`<div class="top"><h1>${title}</h1><p>${count(all.length, word)}, ${all.filter(x => x.score !== null).length} scored</p></div><div class="body">${body}</div>`.text;
  arrive();
  return { onScroll: () => skyAt() };
}
export function charactersPage(main: HTMLElement, all: Title[], lang: Lang) {
  const list = people(all), size = (from?: number) => (from === 100 ? 190 : from === 90 ? 130 : from === undefined ? 96 : 112);
  return picks(main, 'Favorite characters', 'character', list, byTier(list, p => p.score).map(([tier, some]) =>
    html`${tierHead(tier, count(some.length, 'character'))}<div class="grid" style="--s:${size(tier?.from)}px">${some.map(p => personCard(p, lang))}</div>`));
}
export function episodesPage(main: HTMLElement, all: Title[], lang: Lang) {
  const list = episodes(all);
  return picks(main, 'Best episodes', 'episode', list, byTier(list, e => e.score).map(([tier, some]) =>
    html`${tierHead(tier, count(some.length, 'episode'))}${tier?.from === 100 ? html`<div class="eps">${some.map(e => episodeCard(e, lang))}</div>` : some.map(e => episodeRow(e, lang))}`));
}
