import { type Lang, hours, nameOf } from '../shared/list.ts';
import { draw, episodes, people, underWay } from '../shared/picks.ts';
import { range, tierOf, TIERS, tint, type Title } from '../shared/rules.ts';
import type { Page } from './list.ts';
import { $, $$, count, cover, html, mark, progress, tipOf } from './look.ts';
import { arrive, calm, countUp, skyAt, swap } from './motion.ts';
import { episodeCard, personCard } from './picks.ts';

export function homePage(main: HTMLElement, all: Title[], lang: Lang): Page {
  const number = (n: number) => html`<b data-count="${n}">${n.toLocaleString('en')}</b>`, cast = people(all), shows = episodes(all);
  const best = all.filter(t => t.score !== null).sort((a, b) => b.score! - a.score! || (a.place ?? Infinity) - (b.place ?? Infinity)), none = all.filter(t => t.score === null);
  const wall = (list: Title[], from: number | '', color: string, name: string, note: string) => list.length > 0 && html`<div class="tier" data-from="${from}" style="--c:${color}"><div><h2>${name}</h2><small>${note}</small></div>
    <div class="wall${from === 90 ? ' large' : ''}">${list.map(t => html`<a class="lz tilt" href="/t/${t.id}" data-id="${t.id}" data-tip="${tipOf(t, lang)}" aria-label="${nameOf(t, lang)}${t.score === null ? '' : `, ${t.score}`}">${cover(t, from === 90 ? 'm' : 's')}</a>`)}</div></div>`;
  const head = (name: string, to: string, link: string, note?: string) => html`<div class="hd"><h2>${name}</h2>${note && html`<span class="dim">${note}</span>`}<a href="${to}">${link}</a></div>`;

  main.innerHTML = html`<div class="intro"><div><h1>Axo86’s anime list</h1><p>${number(all.length)} titles, ${number(all.filter(t => t.status === 'done').length)} finished, ${number(Math.round(hours(all)))} hours watched</p></div>
      <button class="go" name="draw"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6.500 9 4l5 11-6 2.500zM11 3.500h5.500V13"/></svg>Draw an anime</button></div>
    <div class="four" data-from="100">${best.filter(t => tierOf(t.score!).from === 100).map(t => html`<a class="lz tilt" href="/t/${t.id}" data-id="${t.id}">${cover(t, 'm')}${mark(t.score)}<b>${nameOf(t, lang)}</b><small>${t.characters.map(c => c.name).join(', ')}</small></a>`)}</div>
    ${TIERS.slice(1).map(tier => { const list = best.filter(t => tierOf(t.score!) === tier); return wall(list, tier.from, tint(tier), range(tier), `${tier.name}, ${list.length}`); })}
    ${wall(none, '', 'var(--ink)', 'No score', count(none.length, 'title'))}
    <section>${head('Watching now', '/list?status=watching', `All ${all.filter(t => t.status === 'watching').length}`, 'closest to the end first')}
      <div class="two">${underWay(all).slice(0, 8).map(t => html`<a class="w lz" href="/t/${t.id}" data-id="${t.id}">${cover(t, 's')}<span><b>${nameOf(t, lang)}</b>${progress(t.seen, t.episodes)}<small>Episode ${t.seen + 1} is next, ${t.episodes - t.seen} to go</small></span></a>`)}</div></section>
    <section>${head('Favorite characters', '/characters', `All ${cast.length}`)}<div class="strip">${cast.slice(0, 8).map(p => personCard(p, lang))}</div></section>
    <section>${head('Best episodes', '/episodes', `All ${shows.length}`)}<div class="eps">${shows.slice(0, 5).map(e => episodeCard(e, lang))}</div></section>
    <div class="end"><button class="go" name="top">Back to the top</button></div>`.text;

  /** The light hops over the covers in view, then settles on the drawn title and opens it. */
  async function drawOne() {
    const { title, drawn } = draw(all, JSON.parse(localStorage.drawn ?? '[]')), end = title && $(`:is(.four, .wall) [data-id="${title.id}"]`, main);
    if (!end) return;
    localStorage.drawn = JSON.stringify(drawn);
    if (calm) return end.click();
    const wait = (ms: number) => new Promise(done => setTimeout(done, ms)), seen = (a: Element) => { const r = a.getBoundingClientRect(); return r.top > 64 && r.bottom < innerHeight; };
    const near = $$('.four a, .wall a', main).filter(seen);
    let lit: HTMLElement | undefined;
    const light = (a?: HTMLElement) => { lit?.classList.remove('hit'); lit = a; a?.classList.add('hit'); };
    for (const a of [...near, end]) { a.classList.remove('wait'); a.style.setProperty('--d', '0s'); }
    document.body.classList.add('draw');
    for (let i = 0; i < 15 && end.isConnected && near.length > 1; i++) {
      light(near.filter(a => a !== lit)[Math.floor(Math.random() * (near.length - 1))]);
      await wait(60 + i * i * 1.3);
    }
    if (end.isConnected && !seen(end)) {
      light();
      end.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await Promise.race([new Promise(done => addEventListener('scrollend', done, { once: true })), wait(1500)]);
    }
    light(end);
    if (end.isConnected) await wait(900);
    light();
    document.body.classList.remove('draw');
    if (end.isConnected) end.click();
  }
  main.onclick = e => {
    const name = (e.target as Element).closest('button')?.name;
    if (name === 'draw') drawOne();
    else if (name === 'top') swap(() => scrollTo(0, 0));
  };
  $$('[data-count]', main).forEach(countUp);
  arrive();
  return { onScroll: () => skyAt() };
}
