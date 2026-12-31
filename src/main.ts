import { heading, PAGES } from '../shared/about.ts';
import type { Lang } from '../shared/list.ts';
import type { Title } from '../shared/rules.ts';
import { homePage } from './home.ts';
import { listPage, type Page } from './list.ts';
import { $, $$, html, tips } from './look.ts';
import { embers, films, settle, sky, swap, tilt } from './motion.ts';
import { charactersPage, episodesPage } from './picks.ts';
import { statsPage } from './stats.ts';
import './style.css';
import { titlePage } from './title.ts';

const main = $('main')!, box = $<HTMLInputElement>('#q')!;
let all: Title[] = [], page: Page | undefined;
let lang: Lang = localStorage.lang === 'jp' ? 'jp' : 'en';

/* Every step in the history has a key, and the page remembers where the reader was at each */
history.scrollRestoration = 'manual';
/** Heights above the reader can differ the next time, so a place is also the line they were looking at. */
interface Place { y: number; line?: string; top?: number }
const places: Record<string, Place> = JSON.parse(sessionStorage.spots ?? '{}');
function here(): Place {
  const line = $$('main [data-glide]').find(e => e.getBoundingClientRect().bottom > innerHeight * 0.3);
  return { y: scrollY, ...(scrollY && line && { line: line.dataset.glide, top: line.getBoundingClientRect().top }) };
}
function returnTo({ y, line, top }: Place) {
  scrollTo(0, y);
  const e = line && $(`[data-glide="${line}"]`, main);
  if (e) scrollBy(0, e.getBoundingClientRect().top - top!);
}
/** On titles: the page they were opened from and how many steps ago, so that "Back to…" returns to the very same place on it. */
interface Step { key: string; base?: string; deep?: number }
let step: Step = history.state?.key ? history.state : { key: crypto.randomUUID() };
history.replaceState(step, '');
addEventListener('pagehide', () => { places[step.key] = here(); sessionStorage.spots = JSON.stringify(places); });
const keep = (address: string) => history.replaceState(step, '', address);

const shown = () => Number(/^\/t\/(\d+)$/.exec(location.pathname)?.[1] ?? 0);
const pages: Record<string, () => Page> = {
  '/': () => homePage(main, all, lang), '/list': () => listPage(main, all, lang, keep), '/characters': () => charactersPage(main, all, lang),
  '/episodes': () => episodesPage(main, all, lang), '/stats': () => statsPage(main, all, lang),
};
function draw(place?: Place) {
  const id = shown(), t = id ? all.find(x => x.id === id) : undefined, path = location.pathname, base = step.base ?? '/list';
  for (const a of $$<HTMLAnchorElement>('nav a')) a.ariaCurrent = a.pathname === (t ? base.split('?')[0] : path) ? 'page' : null;
  document.title = heading(t ? (lang === 'jp' ? t.jp : t.en) : PAGES[path]?.name ?? '');
  document.body.classList.toggle('home', path === '/');
  box.value = path === '/list' ? new URLSearchParams(location.search).get('q') ?? '' : '';
  main.onclick = main.onchange = main.onkeydown = null;
  if (t) page = titlePage(main, all, t, lang, base, () => editHere(t.id));
  else if (pages[path]) page = pages[path]();
  else {
    main.innerHTML = html`<div class="sorry"><h1>There is no such page</h1><p><a href="/list">See the list</a></p></div>`.text;
    page = { onScroll: () => sky(null) };
  }
  if (place) { settle(); returnTo(place); } else scrollTo(0, 0);
  if (!place && location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  page.onScroll();
}

/** What the panel saved shows everywhere at once. */
const renew = (titles: Title[]) => { all = titles; };
const loadPanel = () => import('./panel.ts');
let panel: Awaited<ReturnType<typeof loadPanel>> | undefined;
pages['/admin'] = () => {
  if (panel) return panel.panelPage(main, lang, renew);
  main.innerHTML = html`<p class="loading">Opening the panel…</p>`.text;
  loadPanel().then(p => { panel = p; if (location.pathname === '/admin') draw(); }, () => {
    if (location.pathname !== '/admin') return;
    main.innerHTML = html`<div class="sorry"><h1>The panel did not load</h1><p>The connection failed, or the site has just been updated. <button class="go">Load the page again</button></p></div>`.text;
    $('.go', main)!.onclick = () => location.reload();
  });
  return { onScroll: () => sky(95) };
};
async function editHere(id: number) {
  const p = await loadPanel().catch(() => alert('The editor did not load. Load the page again and try once more.'));
  if (!p) return;
  await p.editHere(id, lang, renew);
  if (shown() === id) draw(here());
}

/** Moves to the address the history already shows. The cover that was clicked flies to its new place. */
function go(place?: Place, from?: Element) {
  const before = from?.querySelector<HTMLElement>('.cv:not(.face, .wide)') ?? $('.big .cv'), left = Number($('.big')?.dataset.id ?? 0);
  if (before) before.style.viewTransitionName = 'cover';
  swap(() => {
    draw(place);
    const after = $('.big .cv') ?? $$(`[data-id="${left}"] .cv`, main).find(c => { const r = c.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    if (before && after) { after.style.viewTransitionName = 'cover'; after.closest('.lz')?.classList.remove('wait'); }
  });
}
function visit(address: string, from?: HTMLElement) {
  if (from?.dataset.step !== undefined) history.replaceState(step, '', address); // leafing through titles is one step
  else {
    places[step.key] = here();
    step = { key: crypto.randomUUID(), ...(shown() ? { base: step.base, deep: step.deep && step.deep + 1 } : { base: location.pathname + location.search, deep: 1 }) };
    history.pushState(step, '', address);
  }
  go(undefined, from);
  if (document.activeElement !== box) main.focus({ preventScroll: true });
}
addEventListener('popstate', e => {
  places[step.key] = here();
  step = e.state?.key ? e.state : { key: crypto.randomUUID() };
  go(places[step.key]);
});
addEventListener('click', e => {
  const a = e.target instanceof Element && e.target.closest('a');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.origin !== location.origin || a.target || a.pathname.startsWith('/api/')) return;
  e.preventDefault();
  if (a.dataset.back !== undefined && step.deep) history.go(-step.deep);
  else visit(a.pathname + a.search + a.hash, a);
});

let tick = 0;
addEventListener('scroll', () => { tick ||= requestAnimationFrame(() => { tick = 0; page?.onScroll(); }); }, { passive: true });
addEventListener('resize', () => page?.onScroll());

box.addEventListener('input', () => { if (page?.search) page.search(box.value); else visit(`/list?q=${encodeURIComponent(box.value)}`); });
addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || (e.target instanceof Element && e.target.matches('input,select,textarea'))) return;
  e.preventDefault();
  box.focus();
});
function speak() { for (const b of $$('.lang button')) b.ariaPressed = String(b.dataset.lang === lang); }
$('.lang')!.addEventListener('click', e => {
  const to = (e.target as HTMLElement).dataset.lang as Lang | undefined;
  if (!to || to === lang) return;
  localStorage.lang = lang = to;
  speak();
  const place = here();
  swap(() => draw(place));
});

speak();
embers();
tilt();
tips();

async function start() {
  main.innerHTML = html`<p class="loading">Loading the list…</p>`.text;
  try {
    const r = await fetch('/api/list');
    if (!r.ok) throw new Error(String(r.status));
    all = await r.json();
    draw(places[step.key]);
    setTimeout(films, 1200); // after the covers in view
  } catch (e) {
    console.error(e);
    main.innerHTML = html`<div class="sorry"><h1>The list did not load</h1><p>The connection or the server failed. <button class="go">Try again</button></p></div>`.text;
    $('.go')!.onclick = start;
  }
}
start();
