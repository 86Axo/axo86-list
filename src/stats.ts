import { gap, hours, type Lang, mean, nameOf } from '../shared/list.ts';
import { colorOf, short, tint, type Title } from '../shared/rules.ts';
import { averages, type Bar, common, podium, scores, takes, years } from '../shared/stats.ts';
import type { Page } from './list.ts';
import { against, count, cover, html, mark, tip } from './look.ts';
import { arrive, sky } from './motion.ts';

const about = (b: Bar) => [count(b.titles, 'title'), b.mean !== null && `mean ${Math.round(b.mean)}`, `${Math.round(b.hours).toLocaleString('en')} h`].filter(Boolean).join(', ');
/** Columns stand on one line. The number is written only where `label` says so, the rest is under the pointer. */
const columns = (bars: (Bar & { under: string; color?: string })[], label: (b: Bar) => boolean) => {
  const top = Math.max(...bars.map(b => b.titles));
  return html`<div class="cols lz">${bars.map((b, i) => html`<a href="${b.to}" data-tip="${tip(b.name, null, about(b))}" aria-label="${b.name}: ${about(b)}" style="--h:${b.titles / top};--k:${i};${b.color && `--c:${b.color}`}"><span>${label(b) && b.titles}</span><i></i><small>${b.under}</small></a>`)}</div>`;
};
const rows = (bars: Bar[]) => {
  const top = Math.max(...bars.map(b => b.titles));
  return html`<div class="bars">${bars.map(b => html`<a class="lz" href="${b.to}" data-tip="${tip(b.name, null, about(b))}" aria-label="${b.name}: ${about(b)}"><span>${b.name}</span><i style="--w:${(b.titles / top) * 100}%"></i><small>${b.titles}</small></a>`)}</div>`;
};

export function statsPage(main: HTMLElement, all: Title[], lang: Lang): Page {
  const { mine, theirs } = averages(all), hot = takes(all), byYear = years(all), most = Math.max(...byYear.map(b => b.titles)), round = (n: number | null) => Math.round(n ?? 0);
  const take = (t: Title) => html`<a class="w lz" href="/t/${t.id}" data-id="${t.id}">${cover(t, 's')}<span><b>${nameOf(t, lang)}</b>${against(t)}<small>Me ${t.score}, everyone else ${t.everyone}</small></span><strong style="--c:${colorOf(gap(t)! > 0 ? 100 : 20)}">${gap(t)! > 0 ? '+' : '−'}${Math.abs(gap(t)!)}</strong></a>`;

  main.innerHTML = html`<div class="top"><h1>Stats</h1><p>${count(all.length, 'title')}, mean ${round(mean(all.map(t => t.score)))}, ${Math.round(hours(all)).toLocaleString('en')} h. Every bar opens its titles on the list.</p></div>
    <section class="pair">
      <div><h2>My scores</h2><p class="dim">I give ${round(mine)} on average. Everyone else gives the same titles ${round(theirs)}.</p>${columns(scores(all).map(b => ({ ...b, under: b.tier.from ? short(b.tier) : '<30', color: tint(b.tier) })).reverse(), () => true)}</div>
      <div><h2>Release years</h2>${byYear.length > 0 && html`<p class="dim">${byYear.filter(b => b.titles === most).map(b => b.name).join(' and ')} ${byYear.filter(b => b.titles === most).length > 1 ? 'lead' : 'leads'} with ${most} titles.</p>`}${columns(byYear.map(b => ({ ...b, under: Number(b.name) % 5 ? '' : b.name })), b => b.titles === most)}</div>
    </section>
    <section class="pair"><div><h2>Genres</h2>${rows(common(all, 'genre', 12))}</div><div><h2>Studios</h2>${rows(common(all, 'studio', 12))}</div></section>
    <section><div class="hd"><h2>Hot takes</h2><span class="dim">where everyone else disagrees with me the most</span></div><div class="pair">
      <div><div class="hd"><h3>I score it higher</h3><a href="/list?sort=gap">All</a></div>${hot.above.map(take)}</div>
      <div><div class="hd"><h3>I score it lower</h3><a href="/list?sort=gap&reverse=1">All</a></div>${hot.below.map(take)}</div>
    </div></section>
    <section><h2>Best of each genre</h2><div class="podiums">${common(all, 'genre', 8).map(b => html`<div><h3><a href="${b.to}">${b.name}</a> <small>mean ${round(b.mean)}</small></h3><div>${podium(all, b.name).map(t => html`<a class="lz tilt" href="/t/${t.id}" data-id="${t.id}" title="${nameOf(t, lang)}">${cover(t, 'm')}${mark(t.score)}<b>${nameOf(t, lang)}</b></a>`)}</div></div>`)}</div></section>`.text;
  arrive();
  return { onScroll: () => sky(95) };
}
