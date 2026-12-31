import { type Entry, EVERYTHING, FILTERS, fromAddress, hours, type Lang, nameOf, type Result, show, SORTS, toAddress, type View } from '../shared/list.ts';
import { short, STATUS, type Status, type Tier, tint, type Title, watched } from '../shared/rules.ts';
import { $, $$, against, byTier, count, cover, details, html, type Html, mark, progress, tierHead } from './look.ts';
import { arrive, skyAt, swap, whole } from './motion.ts';

export interface Page { onScroll(): void; search?(q: string): void }

const years = (e: Entry) => { const y = e.parts.flatMap(p => p.year ?? []), [a, b] = [Math.min(...y), Math.max(...y)]; return !y.length ? '' : a === b ? `, ${a}` : `, ${a}–${b}`; };
const status = (t: Title) => (t.status === 'done' ? '' : html`<span class="p">${progress(t.seen, t.episodes)}${watched(t)}</span>`);

const row = (t: Title, lang: Lang, part = false) => html`<a class="row lz${part ? ' part' : ''}" href="/t/${t.id}" data-id="${t.id}" data-glide="t${t.id}">${cover(t, 's')}
  <span class="n"><b>${nameOf(t, lang)}</b><small>${details(t)}</small></span>${status(t)}${against(t)}${mark(t.score)}</a>`;
const card = (t: Title, lang: Lang, part = false) => html`<a class="card tilt lz${part ? ' part' : ''}" href="/t/${t.id}" data-id="${t.id}" data-glide="t${t.id}">${cover(t, 'm')}${mark(t.score)}<b>${nameOf(t, lang)}</b></a>`;
/** A folded series: a button that opens its parts right below. */
const folded = (e: Entry, lang: Lang, covers: boolean, open: boolean) => html`<button class="${covers ? 'card tilt' : 'row'} series lz" aria-expanded="${open}" data-series="${e.title.series}" data-glide="s${e.title.series}">
  ${cover(e.title, covers ? 'm' : 's')}${covers ? html`${mark(e.score)}<b>${nameOf(e.title, lang)}</b><small>${e.parts.length} parts</small>`
    : html`<span class="n"><b>${nameOf(e.title, lang)}</b><small>${e.parts.length} parts${years(e)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.500 4.500 3.500 3.500 3.500-3.500"/></svg></small></span>${against(e)}${mark(e.score)}`}</button>`;

export function listPage(main: HTMLElement, all: Title[], lang: Lang, keep: (address: string) => void): Page {
  let view = fromAddress(location.search);
  if (!location.search && localStorage.group === '1') view.group = true;
  const open = new Set<number>();

  const values = (of: (t: Title) => string | number | null | string[]) => [...new Set(all.flatMap(t => of(t) ?? []).map(String))].sort((a, b) => a.localeCompare(b));
  const pick = (name: keyof View, label: string, options: [string, string][]) => html`<select name="${name}" aria-label="${label}">${options.map(([v, t]) => html`<option value="${v}">${t}</option>`)}</select>`;
  const any = (label: string, list: string[]): [string, string][] => [['', label], ...list.map(v => [v, v] as [string, string])];
  const icon = (path: string) => html`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${path}"/></svg>`;

  main.innerHTML = html`<h1 class="sr">Anime list</h1>
    <div class="tools">
      <div class="tabs" role="group" aria-label="Status">${[['', 'All'], ...Object.entries(STATUS)].map(([k, t]) => html`<button data-status="${k}">${t} <span></span></button>`)}</div>
      <div class="sel">
        <span class="sort">${pick('sort', 'Sort by', Object.entries(SORTS))}<button name="reverse" aria-label="Reverse the order">${icon('M6 3v14m0 0-3-3m3 3 3-3M14 17V3m0 0-3 3m3-3 3 3')}</button></span>
        ${pick('genre', 'Genre', any('Any genre', values(t => t.genres)))}${pick('type', 'Type', any('Any type', values(t => t.type)))}${pick('year', 'Year', any('Any year', values(t => t.year).reverse()))}${pick('studio', 'Studio', any('Any studio', values(t => t.studio)))}
      </div>
      <div class="opts"><p role="status"></p><button name="clear">Clear</button>
        <label><input type="checkbox" name="group">Group seasons</label><label><input type="checkbox" name="mention">Honorable mentions</label>
        <div class="view" role="group" aria-label="View"><button data-covers="" aria-label="Rows">${icon('M3 5h14M3 10h14M3 15h14')}</button><button data-covers="1" aria-label="Covers">${icon('M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z')}</button></div>
      </div>
    </div>
    <div class="jump" role="group" aria-label="Jump to scores"></div><div class="body"></div>`.text;
  const body = $('.body', main)!, jump = $('.jump', main)!;

  let tiers: [Tier | null, Entry[]][] = [];

  function results({ entries, titles, hidden, close }: Result): Html {
    const note = close ? html`<p class="note">Nothing matches “${view.q}” exactly. These are close.</p>`
      : view.q && hidden ? html`<p class="note">${count(hidden, titles.length ? 'more title' : 'title')} on the whole list ${hidden === 1 ? 'matches' : 'match'} “${view.q}”. <button name="wider">Show all</button></p>` : '';
    if (!titles.length) return html`${note || html`<p class="note">${view.q ? `Nothing on the list matches “${view.q}”.` : 'No titles fit these filters.'}</p>`}`;
    const line = (e: Entry) => {
      const one = view.covers ? card : row;
      if (e.parts.length === 1) return one(e.title, lang);
      const on = open.has(e.title.series);
      return html`${folded(e, lang, view.covers, on)}${on ? e.parts.map(p => one(p, lang, true)) : ''}`;
    };
    const lines = (list: Entry[]) => (view.covers ? html`<div class="grid">${list.map(line)}</div>` : html`${list.map(line)}`);
    const key = view.covers ? '' : html`<span class="key"><i></i>everyone else<i class="me"></i>me</span>`;
    if (view.sort !== 'score') return html`${note}<div class="g plain">${key}</div>${lines(entries)}`;
    tiers = byTier(entries, e => e.score);
    return html`${note}${tiers.map(([tier, list], i) => html`${tierHead(tier, `${tier ? `${tier.name}, ` : ''}${count(list.reduce((n, e) => n + e.parts.length, 0), 'title')}`, i ? '' : key)}${lines(list)}`)}`;
  }

  function update() {
    const r = show(all, view, lang), scored = r.titles.filter(t => t.score !== null), mean = scored.reduce((n, t) => n + t.score!, 0) / scored.length;
    for (const b of $$<HTMLButtonElement>('.tabs button', main)) { const k = b.dataset.status as Status | ''; b.ariaPressed = String(view.status === k); $('span', b)!.textContent = String(r.counts[k]); }
    const tabs = $('.tabs', main)!, now = $('[aria-pressed=true]', tabs)!;
    if (now.offsetLeft + now.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = now.offsetLeft - 60;
    for (const s of $$<HTMLSelectElement>('.sel select', main)) { s.value = String(view[s.name as keyof View]); s.classList.toggle('on', s.name !== 'sort' && s.value !== ''); }
    for (const c of $$<HTMLInputElement>('.opts input', main)) c.checked = view[c.name as 'group' | 'mention'];
    for (const b of $$('.view button', main)) b.ariaPressed = String(view.covers === !!b.dataset.covers);
    $('[name=reverse]', main)!.ariaPressed = String(view.reverse);
    $('.opts p', main)!.textContent = [count(r.titles.length, 'title'), scored.length && `mean ${Math.round(mean)}`, `${Math.round(hours(r.titles)).toLocaleString('en')} h`].filter(Boolean).join(', ');
    $('[name=clear]', main)!.hidden = !view.q && FILTERS.every(k => view[k] === EVERYTHING[k]);
    tiers = [];
    body.classList.remove('whole');
    body.innerHTML = results(r).text;
    jump.hidden = tiers.length < 2;
    jump.innerHTML = html`<i></i>${tiers.map(([tier]) => html`<button data-to="${short(tier)}" style="--c:${tint(tier)}">${short(tier)}</button>`)}<button class="up">Filters</button>`.text;
    onScroll();
  }
  function change(patch: Partial<View>, glide = true) {
    view = { ...view, ...patch };
    if ('group' in patch) localStorage.group = view.group ? '1' : '';
    keep(toAddress(view));
    if (glide) swap(update, true); else update();
  }
  const clear = () => Object.fromEntries(FILTERS.map(k => [k, EVERYTHING[k]])) as Partial<View>;

  /** The scores under the reader's eyes set the sky and the mark in the jump bar. */
  function onScroll() {
    const line = jump.hidden ? innerHeight * 0.45 : jump.offsetHeight + jump.getBoundingClientRect().top + 46;
    const at = skyAt(line)?.id;
    jump.classList.toggle('stuck', scrollY > 160);
    let here: HTMLElement | undefined;
    for (const b of $$('button[data-to]', jump)) { const on = b.dataset.to === at; b.classList.toggle('at', on); if (on) here = b; }
    if (!here) return;
    const i = $('i', jump)!;
    i.style.cssText = `width:${here.offsetWidth - 22}px;transform:translateX(${here.offsetLeft + 11}px);background:${here.style.getPropertyValue('--c')}`;
    if (jump.scrollWidth > jump.clientWidth) jump.scrollTo({ left: here.offsetLeft - 120, behavior: 'smooth' });
  }

  main.onclick = e => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    if (b.dataset.status !== undefined) change({ status: b.dataset.status as Status | '' });
    else if (b.dataset.covers !== undefined) change({ covers: !!b.dataset.covers });
    else if (b.name === 'reverse') change({ reverse: !view.reverse });
    else if (b.name === 'clear') { change({ ...clear(), q: '' }); $<HTMLInputElement>('#q')!.value = ''; }
    else if (b.name === 'wider') change(clear());
    else if (b.className === 'up') swap(() => scrollTo(0, 0));
    else if (b.dataset.to !== undefined) swap(() => { whole(); document.getElementById(b.dataset.to!)!.scrollIntoView(); });
    else if (b.dataset.series) {
      const id = Number(b.dataset.series);
      if (!open.delete(id)) open.add(id);
      swap(() => { update(); $(`[data-series="${id}"]`, body)?.focus({ preventScroll: true }); }, true);
    }
  };
  main.onchange = e => {
    const c = e.target as HTMLSelectElement | HTMLInputElement;
    change({ [c.name]: c instanceof HTMLInputElement ? c.checked : c.value });
  };
  update();
  arrive();
  return { onScroll, search(q) { change({ q }, false); scrollTo(0, 0); } };
}
