import { PAGES, spread, standing } from '../shared/about.ts';
import { type Entry, EVERYTHING, fromAddress, hours, type Lang, nameOf, show, toAddress, type View } from '../shared/list.ts';
import { colorOf, STATUS, type Title } from '../shared/rules.ts';
import { bare } from '../shared/search.ts';
import type { Page } from './list.ts';
import { $$, cover, html, mark, portrait, progress, still } from './look.ts';
import { arrive, countUp, sky } from './motion.ts';

/** The titles in the order of the list the reader came from, or of the whole list when this one is not on it. */
function order(all: Title[], t: Title, list: string, lang: Lang) {
  const flat = (v: View) => show(all, v, lang).entries.flatMap((e: Entry) => e.parts), here = flat(fromAddress(list.split('?')[1] ?? ''));
  return here.includes(t) ? here : flat(EVERYTHING);
}
const only = (v: Partial<View>) => toAddress({ ...EVERYTHING, ...v });

export function titlePage(main: HTMLElement, all: Title[], t: Title, lang: Lang, base: string, edit: () => void): Page {
  const list = base.startsWith('/list') ? base : '/list', line = order(all, t, list, lang), at = line.indexOf(t), from = Math.max(0, Math.min(at - 4, line.length - 9)), near = line.slice(from, from + 9).filter(x => x !== t).slice(0, 8);
  const [lead, rest] = standing(t, all), bins = spread(all), top = Math.max(...bins), mine = t.score === null ? -1 : Math.max(0, Math.ceil(t.score / 5) - 1);
  const names = [t.en, t.jp, t.native].filter((n, i, a): n is string => !!n && bare(n) !== bare(nameOf(t, lang)) && a.findIndex(m => m && bare(m) === bare(n)) === i);
  const step = (x: Title | undefined, word: string) => x && html`<a href="/t/${x.id}" data-step title="${nameOf(x, lang)}">${word}</a>`;
  const fact = (name: string, value: unknown) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`;
  const time = hours([t]);

  main.innerHTML = html`<div class="crumb"><a href="${base}" data-back>Back to ${PAGES[base.split('?')[0]!]?.back ?? 'the list'}</a><span>${step(line[at - 1], 'Previous')}${step(line[at + 1], 'Next')}</span></div>
    <article>
      <div class="t">
        <div class="big" data-id="${t.id}">${cover(t, 'l')}</div>
        <div class="names"><h1${nameOf(t, lang).length > 60 && html` class="long"`}>${nameOf(t, lang)}</h1>${names.map(n => html`<p class="dim">${n}</p>`)}</div>
        <div class="info">
          <div class="mine" style="--c:${colorOf(t.score)}">${t.score === null ? '' : html`<span class="sc" data-count="${t.score}">${t.score}</span>
            <div><div class="hist" role="img" aria-label="How my scores are spread">${bins.map((n, i) => html`<i class="${i === mine ? 'at' : ''}" style="height:${(n / top) * 100}%;--k:${i};--c:${colorOf(i * 5 + 3)}"></i>`)}</div><div class="axis"><span>0</span><span>All my scores</span><span>100</span></div></div>`}
            <p><b>${lead}</b> ${rest}${t.mention ? ' It is one of my honorable mentions.' : ''}</p></div>
          <dl class="facts">
            ${fact('Status', html`${STATUS[t.status]}, ${t.seen} of ${t.episodes || '?'}${t.status === 'done' ? '' : progress(t.seen, t.episodes)}`)}
            ${fact('Released', html`${t.year ? html`<a href="${only({ year: String(t.year) })}">${t.year}</a>` : 'Unknown'}, <a href="${only({ type: t.type })}">${t.type}</a>`)}
            ${fact('Time watched', time ? `${Math.round(time * 10) / 10} h` : 'None yet')}
            ${fact('Studio', t.studio ? html`<a href="${only({ studio: t.studio })}">${t.studio}</a>` : 'Unknown')}
            ${fact('Genres', t.genres.length ? t.genres.map((g, i) => html`${i ? ', ' : ''}<a href="${only({ genre: g })}">${g}</a>`) : 'Unknown')}
          </dl>
          <p class="links"><button name="copy">Copy link</button>${t.mal && html`<a href="https://myanimelist.net/anime/${t.mal}">MyAnimeList</a>`}${localStorage.admin && html`<button name="edit">Edit</button>`}</p>
        </div>
      </div>
      ${t.review && html`<section><h2>Review</h2><p class="review">${t.review}</p></section>`}
      ${(t.characters.length > 0 || t.best.length > 0) && html`<section class="fav">
        ${t.characters.length > 0 && html`<div class="people"><h2>Favorite ${t.characters.length > 1 ? 'characters' : 'character'}</h2><div>${t.characters.map(c => html`<div class="lz tilt">${portrait(c)}${c.score !== null && mark(c.score)}<h3>${c.name}</h3></div>`)}</div></div>`}
        ${t.best.length > 0 && html`<div class="best"><h2>Best ${t.best.length > 1 ? 'episodes' : 'episode'}</h2><div>${t.best.map(e => html`<div class="lz tilt">${still(e, t)}${e.score !== null && mark(e.score)}<h3>${e.name ?? `Episode ${e.number}`}</h3><small>Episode ${e.number}${t.episodes ? ` of ${t.episodes}` : ''}</small></div>`)}</div>${progress(t.seen, t.episodes, t.best.map(e => e.number))}</div>`}
      </section>`}
      ${near.length > 0 && html`<section><h2>Next to it on the list</h2><div class="near">${near.map(x => html`<a class="lz tilt" href="/t/${x.id}">${cover(x, 'm')}${mark(x.score)}<b>${nameOf(x, lang)}</b></a>`)}</div></section>`}
    </article>`.text;

  main.onchange = null;
  main.onclick = async e => {
    const b = (e.target as Element).closest('button');
    if (b?.name === 'edit') edit();
    if (b?.name !== 'copy') return;
    await navigator.clipboard.writeText(`${location.origin}/t/${t.id}`).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy it from the address bar'; });
    setTimeout(() => { b.textContent = 'Copy link'; }, 2000);
  };
  $$('[data-count]', main).forEach(countUp);
  arrive();
  return { onScroll: () => sky(t.score) };
}
