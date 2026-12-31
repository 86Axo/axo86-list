/** The panel: everything only I can change. Loaded only when someone opens it. */
import { facts, type Facts, likeness, type Media, SURE, titles as find, wait } from '../shared/anilist.ts';
import { type Changes, compare, readCsv, type Row } from '../shared/csv.ts';
import type { PanelTitle, Progress } from '../shared/edit.ts';
import { EVERYTHING, type Lang, nameOf, show } from '../shared/list.ts';
import { episodes, people } from '../shared/picks.ts';
import { colorOf, STATUS, type Status, type Title, watched } from '../shared/rules.ts';
import { ask, grip, sortable, toast } from './ask.ts';
import { edit } from './editor.ts';
import type { Page } from './list.ts';
import { $, $$, count, cover, details, html, type Html, mark, portrait, progress, still } from './look.ts';
import { sky } from './motion.ts';
import './panel.css';
import { addCover } from './pictures.ts';
import { inside, known, leave, listen, load, send, settled, SignedOut, Stale } from './server.ts';

const TABS = { '': 'Titles', fill: 'To fill in', order: 'Order', add: 'Add and import', backups: 'Backups' } as const;
type Tab = keyof typeof TABS;
const ERRORS: Record<string, string> = { setup: 'Signing in with GitHub is not set up on this site yet.', github: 'GitHub did not confirm who you are. Try again.', account: 'This GitHub account cannot open the panel.' };
const wrong = (e: unknown) => (e instanceof Error ? e.message : String(e));
const byId = (id: number) => known.titles.find(t => t.id === id)!;
const when = (at: string) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Opens one title over the page the reader is on. */
export async function editHere(id: number, lang: Lang, renew: (titles: Title[]) => void) {
  listen(renew);
  try { await load(); } catch (e) { return toast(e instanceof SignedOut ? 'You are signed out. Open /admin to sign in.' : wrong(e)); }
  const t = known.titles.find(x => x.id === id);
  if (t) await edit(t, lang); else toast('This title is no longer on the list');
}

/* Quick changes of progress */
/** Sets progress of several titles at once and offers the way back. */
async function setProgress(ids: number[], next: (t: PanelTitle) => Progress | null, say: () => string) {
  const before = new Map<number, Progress | null>();
  const go = (to: typeof next, last = false) => send('progress', () => ids.map(byId).filter(t => t).map(t => ({ id: t.id, version: t.version, own: to(t) })), last);
  await go(t => { before.set(t.id, t.own); return next(t); }, document.visibilityState === 'hidden');
  toast(say(), () => { go(t => before.get(t.id) ?? null).then(() => { toast('Undone'); refresh(); }, e => toast(wrong(e))); });
}
/** Several quick clicks on +1 are one change. Clicks count until the server has them: `sent` of the `n` are on their way. */
const clicks = new Map<number, { n: number; sent: number; timer: number }>();
async function flush(id: number, lang: Lang) {
  const c = clicks.get(id), n = c ? c.n - c.sent : 0;
  if (!c || !n) return;
  clearTimeout(c.timer);
  c.sent += n;
  const say = () => { const t = byId(id); return `${nameOf(t, lang)}: ${t.seen} of ${t.episodes || '?'}${t.episodes && t.seen >= t.episodes ? ', finished' : ''}`; };
  try { await setProgress([id], t => ({ status: t.status === 'done' ? 'done' : 'watching', seen: Math.min(t.seen + n, t.episodes || Infinity) }), say); }
  catch (e) { toast(wrong(e)); }
  c.n -= n;
  c.sent -= n;
  if (!c.n) clicks.delete(id);
  refresh();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') for (const id of [...clicks.keys()]) flush(id, 'en'); });

/** Draws the open tab again, wherever the reader is by now. */
let refresh = () => {};

export function panelPage(main: HTMLElement, lang: Lang, renew: (titles: Title[]) => void): Page {
  const query = new URLSearchParams(location.search), tab = (Object.hasOwn(TABS, query.get('tab') ?? '') ? query.get('tab') ?? '' : '') as Tab;
  listen(renew);
  let q = '', body = main;
  const gaps = () => {
    const scored = known.titles.filter(t => t.status !== 'planned' && !t.noScore), name = (t: Title) => nameOf(t, lang);
    return {
      odd: known.titles.flatMap((t): (readonly [PanelTitle, string])[] => (t.status === 'done' && t.episodes > t.seen ? [[t, `Finished, but only ${t.seen} of ${t.episodes} seen`]] : t.status === 'planned' && (t.mine || t.review) ? [[t, 'Planned, but it already has a score or a review']] : t.episodes && t.seen > t.episodes ? [[t, `${t.seen} seen, but it has only ${t.episodes}`]] : [])),
      none: scored.filter(t => t.score === null && t.status === 'done').sort((a, b) => name(a).localeCompare(name(b))),
      people: people(known.titles).filter(p => p.score === null), episodes: episodes(known.titles).filter(e => e.score === null),
      rounded: scored.filter(t => t.mine === null && t.csv).sort((a, b) => b.csv! - a.csv! || name(a).localeCompare(name(b))),
    };
  };
  const missing = () => { const g = gaps(); return g.odd.length + g.none.length + g.people.length + g.episodes.length + g.rounded.length; };

  /** An answer can come after the reader has gone to another page, which must not be drawn over. */
  const address = location.href, gone = () => location.href !== address;
  function frame() {
    if (gone()) return;
    main.innerHTML = html`<div class="top panel"><h1>Panel</h1><button name="out" class="link">Sign out</button></div>
      <div class="sub" role="group" aria-label="Parts of the panel">${Object.entries(TABS).map(([k, name]) => html`<a href="/admin${k && `?tab=${k}`}"${k === tab && html` aria-current="page"`}>${name}${k === 'fill' && html` <span>${missing()}</span>`}</a>`)}</div><div class="body"></div>`.text;
    body = $('.body', main)!;
    const sub = $('.sub', main)!;
    sub.scrollLeft = $('[aria-current]', sub)!.offsetLeft - sub.offsetLeft - 60;
    ({ '': titlesTab, fill: fillTab, order: orderTab, add: addTab, backups: backupsTab })[tab]();
  }
  const signIn = (home: boolean, note?: string) => {
    if (gone()) return;
    main.innerHTML = html`<div class="sorry"><h1>Panel</h1><p>Only Axo86 can come in here.${home && ' This is your own computer, so GitHub is not needed.'}</p>${note && html`<p class="bad" role="alert">${note}</p>`}<p><a class="go" href="/api/login">${home ? 'Come in' : 'Sign in with GitHub'}</a></p></div>`.text;
  };

  /* Titles: progress, several at once, and the editor */
  function titlesTab() {
    let status: Status | '' = 'watching', several = false;
    const chosen = new Set<number>();
    body.innerHTML = html`<div class="tabs" role="group" aria-label="Status">${[['watching', STATUS.watching], ['', 'All'], ...Object.entries(STATUS).slice(1)].map(([k, v]) => html`<button data-status="${k}">${v} <span></span></button>`)}</div>
      <div class="opts"><p role="status"></p><button name="several" class="link"></button></div><ul class="lines"></ul>
      <div class="bulk" hidden><b></b><label><span class="sr">New status</span><select name="to">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></label><button class="go" name="apply">Change status</button></div>`.text;
    const line = (t: PanelTitle) => html`<li data-id="${t.id}">${several && html`<input type="checkbox" name="pick"${chosen.has(t.id) && html` checked`} aria-label="Select ${nameOf(t, lang)}">`}<button name="edit" class="open">${cover(t, 's')}<span class="n"><b>${nameOf(t, lang)}</b><small>${details(t)}</small></span></button>
      ${moving(t)}${mark(t.score)}</li>`;
    const moving = (t: PanelTitle, extra = 0) => { const n = t.seen + extra; return html`<span class="p">${progress(n, t.episodes)}${watched({ ...t, seen: n, status: t.status === 'done' ? 'done' : t.episodes && n >= t.episodes ? 'done' : extra ? 'watching' : t.status })}${t.own && html`<small title="Set in the panel. It lasts until OglądajAnime says something new"> set here</small>`}</span><button name="plus" class="quiet" aria-label="One more episode of ${nameOf(t, lang)}"${!!t.episodes && n >= t.episodes && html` disabled`}>+1</button>`; };
    const list = () => {
      const r = show(known.titles, { ...EVERYTHING, q, status }, lang);
      return { ...r, titles: (r.titles as PanelTitle[]).sort((a, b) => b.version - a.version || nameOf(a, lang).localeCompare(nameOf(b, lang))) };
    };
    const count_ = () => { const b = $('.bulk', body)!; b.hidden = !several || !chosen.size; $('b', b)!.textContent = `${chosen.size} selected`; };
    function draw() {
      const r = list();
      for (const b of $$('.tabs button', body)) { b.ariaPressed = String(b.dataset.status === status); $('span', b)!.textContent = String(r.counts[b.dataset.status as Status | '']); }
      $('.opts p', body)!.textContent = r.titles.length ? 'The last changed come first. Click a title to edit it.' : q ? `Nothing here matches “${q}”.${r.hidden ? ' There is something under All.' : ''}` : 'Nothing here.';
      $('[name=several]', body)!.textContent = several ? 'Stop selecting' : 'Select several';
      $('.lines', body)!.innerHTML = html`${r.titles.map(line)}`.text;
      count_();
    }
    /** After a change the rows keep their places: a list that jumps under the finger is hard to use. */
    refresh = () => {
      if (!body.isConnected) return;
      const on = document.activeElement as HTMLButtonElement | null, at = on?.closest<HTMLElement>('.lines li')?.dataset.id;
      for (const li of $$('.lines li', body)) { const t = known.titles.find(x => x.id === Number(li.dataset.id)); if (t && !clicks.has(t.id)) li.outerHTML = line(t).text; else if (!t) li.remove(); }
      if (at && !on!.isConnected) $(`[data-id="${at}"] [name=${on!.name}]`, body)?.focus();
      const r = list();
      for (const b of $$('.tabs button', body)) $('span', b)!.textContent = String(r.counts[b.dataset.status as Status | '']);
    };
    main.onclick = async e => {
      const b = (e.target as Element).closest('button'), li = b?.closest('li'), id = Number(li?.dataset.id);
      if (!b || common(b)) return;
      if (b.dataset.status !== undefined) { status = b.dataset.status as Status | ''; draw(); }
      else if (b.name === 'several') { several = !several; chosen.clear(); draw(); }
      else if (b.name === 'edit') {
        if (several) return $('[name=pick]', li!)!.click();
        flush(id, lang);
        await settled();
        if (byId(id)) await edit(byId(id), lang);
        refresh();
      } else if (b.name === 'plus') {
        const c = clicks.get(id) ?? { n: 0, sent: 0, timer: 0 }, t = byId(id);
        c.n++;
        clearTimeout(c.timer);
        c.timer = window.setTimeout(() => flush(id, lang), 900);
        clicks.set(id, c);
        $('.p', li!)!.remove();
        b.outerHTML = moving(t, c.n).text;
        $('[name=plus]', li!)!.focus();
      } else if (b.name === 'apply') {
        const to = $<HTMLSelectElement>('[name=to]', body)!.value as Status, all = [...chosen].map(byId).filter(t => t);
        // Every episode seen means finished, whatever the status says
        const fit = all.filter(t => t.status !== to && (to === 'done' || !t.episodes || t.seen < t.episodes)), stay = all.filter(t => t.status !== to).length - fit.length;
        if (!fit.length) return toast(stay ? 'These are finished: every episode is seen.' : `These are already ${STATUS[to].toLowerCase()}.`);
        try {
          await setProgress(fit.map(t => t.id), t => ({ status: to, seen: to === 'done' && t.episodes ? t.episodes : t.seen }), () => `${count(fit.length, 'title')} changed to ${STATUS[to]}${stay ? `. ${stay} stay finished: every episode is seen` : ''}`);
          chosen.clear(); several = false; draw();
        } catch (x) { toast(wrong(x)); refresh(); }
      }
    };
    main.onchange = e => { const i = e.target as HTMLInputElement; if (i.name === 'pick') { const id = Number(i.closest('li')!.dataset.id); if (i.checked) chosen.add(id); else chosen.delete(id); count_(); } };
    search = draw;
    draw();
  }

  /* To fill in: scores that are missing or rounded, and things that do not add up */
  function fillTab() {
    const g = gaps(), box = (key: string, was: number | null, label: string, hint = '–') => html`<input type="number" name="quick" min="1" max="100" inputmode="numeric" data-key="${key}" value="${was}" placeholder="${hint}" aria-label="Score of ${label}">`;
    const part = (name: string, note: string, list: unknown[], rows: Html) => list.length > 0 && html`<h2>${name} <span>${list.length}</span></h2><p class="dim">${note}</p>${rows}`;
    const title = (t: Title, note: string, key?: string, hint?: string) => html`<li data-id="${t.id}"><button name="edit" class="open">${cover(t, 's')}<span class="n"><b>${nameOf(t, lang)}</b><small>${note}</small></span></button>${key && box(key, null, nameOf(t, lang), hint)}</li>`;
    body.innerHTML = html`${!missing() && html`<p class="note">Everything has its score. Nothing to fill in.</p>`}
      ${part('Does not add up', 'Open a title to correct it.', g.odd, html`<ul class="lines cols2">${g.odd.map(([t, note]) => title(t, note))}</ul>`)}
      ${part('Finished without a score', 'Write a score from 1 to 100. It is saved when you leave the box, and Enter goes to the next one.', g.none, html`<ul class="lines cols2">${g.none.map(t => title(t, details(t), `t${t.id}`))}</ul>`)}
      ${part('Episodes without a score', 'Scores are saved when you leave the box. Enter goes to the next one.', g.episodes, html`<ul class="lines cols2 moments">${g.episodes.map(e => html`<li data-id="${e.title.id}"><button name="edit" class="open">${still(e, e.title)}<span class="n"><b>${e.name}</b><small>${nameOf(e.title, lang)}, episode ${e.number}</small></span></button>${box(`e${e.title.id}-${e.number}`, null, e.name)}</li>`)}</ul>`)}
      ${part('Characters without a score', 'Scores are saved when you leave the box. Enter goes to the next one.', g.people, html`<ul class="faces">${g.people.map(p => html`<li data-id="${p.titles[0]!.id}">${portrait(p)}<b>${p.name}</b><small>${nameOf(p.titles[0]!, lang)}</small>${box(`c${p.id}`, null, p.name)}</li>`)}</ul>`)}
      ${part('Only a rounded score', 'These use the 1 to 10 score from OglądajAnime. Write your own to be exact.', g.rounded, html`<ul class="lines cols2">${g.rounded.map(t => title(t, details(t), `t${t.id}`, String(t.csv! * 10)))}</ul>`)}`.text;
    const was = new Map<string, number | null>();
    main.onchange = async e => {
      const i = e.target as HTMLInputElement, key = i.dataset.key;
      if (!key) return;
      if (!i.checkValidity()) return toast('A score has to be a whole number from 1 to 100');
      const score = i.value === '' ? null : Number(i.value), old = was.get(key) ?? null, [n, episode] = key.slice(1).split('-').map(Number);
      if (score === old) return;
      try {
        await send('score', () => ({ score, was: old, ...(key[0] === 'c' ? { character: n } : { title: n, ...(episode && { episode }) }) }));
        was.set(key, score);
        i.style.color = colorOf(score);
        i.classList.toggle('kept', score !== null);
        $('.sub span', main)!.textContent = String(missing());
      } catch (x) {
        i.value = String(old ?? '');
        toast(wrong(x));
        if (x instanceof Stale) { const y = scrollY; frame(); scrollTo(0, y); }
      }
    };
    main.onkeydown = e => {
      const i = e.target as HTMLElement;
      if (e.key !== 'Enter' || !i.dataset.key) return;
      const all = $$<HTMLInputElement>('[data-key]', body);
      all[all.indexOf(i as HTMLInputElement) + 1]?.focus();
    };
    main.onclick = async e => { const b = (e.target as Element).closest('button'); if (b && !common(b) && b.name === 'edit') { const id = Number(b.closest('li')!.dataset.id); await edit(byId(id), lang); const y = scrollY; frame(); scrollTo(0, y); } };
  }

  /* Order of titles with the same score */
  function orderTab() {
    const groups = [...Map.groupBy(known.titles.filter(t => t.score !== null), t => t.score!)].filter(([, l]) => l.length > 1).sort(([a], [b]) => b - a);
    let at = groups[0]?.[0];
    const draw = () => {
      const list = (groups.find(([s]) => s === at)?.[1] ?? []).map(t => byId(t.id)).sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || nameOf(a, lang).localeCompare(nameOf(b, lang)));
      body.innerHTML = html`<p class="note">Titles with the same score stand on the list in this order. Drag them by the dots, or use the arrow keys. Each move is saved at once.</p>
        <div class="picks" role="group" aria-label="Score">${groups.map(([s, l]) => html`<button data-score="${s}" aria-pressed="${s === at}" style="--c:${colorOf(s)}">${s} <span>${l.length}</span></button>`)}</div>
        <ol class="lines order">${list.map(t => html`<li data-id="${t.id}">${grip(nameOf(t, lang))}${cover(t, 's')}<span class="n"><b>${nameOf(t, lang)}</b><small>${details(t)}</small></span></li>`)}</ol>`.text;
      const ol = $('ol', body)!;
      sortable(ol, () => { send('order', () => $$('li', ol).map(li => Number(li.dataset.id))).catch(e => { toast(wrong(e)); draw(); }); });
    };
    main.onclick = e => { const b = (e.target as Element).closest('button'); if (b && !common(b) && b.dataset.score) { at = Number(b.dataset.score); draw(); $('.picks [aria-pressed=true]', body)!.focus(); } };
    draw();
  }

  /* A new title from AniList, or a whole export */
  function addTab() {
    body.innerHTML = html`<div class="duo"><div><h2>Add a title</h2><p class="dim">For anime that is not on OglądajAnime. If it shows up there later, the list takes it over and your notes stay.</p>
        <form class="ask-for"><input type="search" name="what" placeholder="Name of the anime" aria-label="Name of the anime"><button class="go">Find</button></form><p class="bad" role="status"></p><ul class="lines found"></ul></div>
      <div><h2>Import from OglądajAnime</h2><p class="dim">Pick the exported CSV file. You will see every change before anything is saved.</p><label class="own"><span>CSV file</span><input type="file" name="csv" accept=".csv,text/csv"></label><p class="bad" role="status"></p></div></div><div class="diff"></div>`.text;
    const notes = $$('.bad', body), found = $('.found', body)!;
    let some: Media[] = [];
    $('form', body)!.onsubmit = async e => {
      e.preventDefault();
      const what = $<HTMLInputElement>('[name=what]', body)!.value.trim();
      if (!what) return;
      notes[0]!.textContent = 'Asking AniList…';
      try {
        some = await find('search', 'String', what);
        notes[0]!.textContent = some.length ? '' : 'AniList knows nothing with this name.';
        found.innerHTML = html`${some.slice(0, 12).map(m => { const have = known.titles.find(t => t.anilist === m.id || (m.idMal && t.mal === m.idMal)), f = facts(m); return html`<li><span class="cv"><img src="${m.coverImage.extraLarge}" alt="" loading="lazy"></span><span class="n"><b>${(lang === 'jp' ? null : f.en) ?? f.jp}</b><small>${[f.aired?.slice(0, 4), f.type, f.studio].filter(Boolean).join(', ')}</small></span>${have ? html`<button class="quiet" name="edit" data-id="${have.id}">On the list</button>` : html`<button class="quiet" name="add" data-id="${m.id}">Add</button>`}</li>`; })}`.text;
      } catch (x) { notes[0]!.textContent = wrong(x); }
    };
    let csv = '', found_: Record<string, { options: Media[]; at: number }> = {}, diff: Changes | undefined;
    const preview = () => {
      if (!diff) return;
      const { added, changed, missing: gone, big } = diff, say = (r: Row) => `${STATUS[r.status]}, ${r.seen} of ${r.episodes || '?'}${r.score ? `, ${r.score}/10` : ''}`;
      $('.diff', body)!.innerHTML = html`<h2>What will change</h2><p>${count(added.length, 'new title')}, ${changed.length} changed, ${gone.length} no longer on OglądajAnime.</p>
        ${added.length > 0 && html`<h3>New</h3><ul class="lines">${added.map(r => { const o = found_[r.title]!, m = o.options[o.at]; return html`<li>${m ? html`<span class="cv"><img src="${m.coverImage.extraLarge}" alt=""></span>` : html`<span class="cv"></span>`}<span class="n"><b>${r.title}</b><small>${say(r)}</small></span><label class="match"><span class="sr">Matched with</span><select data-title="${r.title}"${o.at < 0 && html` class="unsure"`}>${o.options.map((x, i) => html`<option value="${i}"${i === o.at && html` selected`}>${x.title.romaji}${x.startDate.year ? `, ${x.startDate.year}` : ''}</option>`)}<option value="-1"${o.at < 0 && html` selected`}>None of these</option></select></label></li>`; })}</ul>`}
        ${changed.length > 0 && html`<h3>Changed</h3><ul class="plain-list">${changed.map(c => html`<li><b>${c.before.title}</b><small>${say(c.before)} → ${say(c.after)}</small></li>`)}</ul>`}
        ${gone.length > 0 && html`<h3>No longer on OglądajAnime</h3><p class="dim">They stay here with your notes. You can remove them in their editor.</p><ul class="plain-list">${gone.map(g => html`<li><b>${g.title}</b></li>`)}</ul>`}
        ${big && html`<label class="tick warn"><input type="checkbox" name="sure">This changes more than a fifth of the list. I checked it and it is right.</label>`}
        ${added.length + changed.length + gone.length ? html`<p class="act"><button class="go" name="import">Save these changes</button><span class="bad" role="alert"></span></p>` : html`<p>The list already says exactly this.</p>`}`.text;
    };
    main.onchange = async e => {
      const i = e.target as HTMLInputElement;
      if (i.dataset.title) { found_[i.dataset.title]!.at = Number(i.value); return preview(); }
      if (i.name !== 'csv' || !i.files?.[0]) return;
      const note = notes[1]!;
      $('.diff', body)!.innerHTML = '';
      try {
        csv = await i.files[0].text();
        const rows = readCsv(csv), now = known.titles.filter(t => t.listed);
        diff = compare(now.map(t => ({ id: t.id, title: t.listed!, status: t.raw, score: t.csv, seen: t.base.seen, episodes: t.episodes, type: t.type })), rows);
        found_ = {};
        for (const [n, r] of diff.added.entries()) {
          note.textContent = `Looking up new titles on AniList: ${n + 1} of ${diff.added.length}`;
          const options = (await find('search', 'String', r.title)).map(m => ({ m, sure: likeness(r.title, r.episodes, m) })).sort((a, b) => b.sure - a.sure).slice(0, 8);
          found_[r.title] = { options: options.map(o => o.m), at: (options[0]?.sure ?? 0) >= SURE ? 0 : -1 };
          if (n + 1 < diff.added.length) await wait(1500);
        }
        note.textContent = '';
        preview();
      } catch (x) { note.textContent = wrong(x); }
      i.value = '';
    };
    const withCover = async (m: Media): Promise<Facts> => ({ ...facts(m), ...await addCover(m.coverImage.extraLarge) });
    main.onclick = async e => {
      const b = (e.target as Element).closest('button'), id = Number(b?.dataset.id);
      if (!b || common(b)) return;
      if (b.name === 'edit') await edit(byId(id), lang);
      else if (b.name === 'add') {
        b.disabled = true;
        b.textContent = 'Adding…';
        try {
          const f = await withCover(some.find(m => m.id === id)!), [t] = await send('add', () => f);
          b.outerHTML = html`<button class="quiet" name="edit" data-id="${t!.id}">On the list</button>`.text;
          toast(`${nameOf(t!, lang)} is on the list as planned`);
          await edit(t!, lang);
        } catch (x) { notes[0]!.textContent = wrong(x); b.disabled = false; b.textContent = 'Add'; }
      } else if (b.name === 'import' && diff) {
        const bad = $('.act .bad', body)!, sure = $<HTMLInputElement>('[name=sure]', body)?.checked;
        if (diff.big && !sure) { bad.textContent = 'Tick the box above first.'; return; }
        b.disabled = true;
        try {
          const ready: Record<string, Facts | null> = {};
          for (const [n, r] of diff.added.entries()) {
            const o = found_[r.title]!, m = o.options[o.at];
            bad.textContent = `Preparing covers: ${n + 1} of ${diff.added.length}`;
            // A title added by hand before already has its cover
            ready[r.title] = !m ? null : known.titles.some(t => m.idMal && t.mal === m.idMal) ? facts(m) : await withCover(m);
          }
          await send('import', () => ({ csv, facts: ready, sure }));
          frame();
          toast('The new list is saved');
        } catch (x) { bad.textContent = wrong(x); b.disabled = false; }
      }
    };
  }

  function backupsTab() {
    body.innerHTML = html`<h2>Copies</h2><p class="dim">The site makes one every night if something changed, and before every import, removal or restoring. The last 40 are kept. A downloaded copy keeps your scores, reviews and favorites even if the whole site is lost, but not the pictures you added here.</p>
      <p class="act"><button class="go" name="copy">Make a copy now</button></p><ul class="plain-list copies">${known.backups.map(b => html`<li data-at="${b.at}"><span><b>${when(b.at)}</b><small>${b.why}, ${Math.round(b.size / 1024)} KB</small></span><a class="link" href="/api/admin/backup?at=${encodeURIComponent(b.at)}">Download</a><button class="link" name="restore">Restore</button></li>`)}</ul>${!known.backups.length && html`<p class="dim">There are no copies yet.</p>`}
      <h2>Scores of everyone else</h2><p class="dim">They come from AniList and refresh every Monday. ${known.refreshed ? `Last time: ${when(known.refreshed)}.` : 'They have not been refreshed yet since the first import.'}</p><p class="act"><button class="quiet" name="refresh">Refresh now</button></p>`.text;
    main.onclick = async e => {
      const b = (e.target as Element).closest('button');
      if (!b || common(b) || b.disabled) return;
      const at = b.closest('li')?.dataset.at;
      if (b.name === 'restore' && await ask(`Bring everything back to ${when(at!)}? What you have now is copied first, so you can return to it.`, 'Bring it back', 'Leave it as it is')) return;
      b.disabled = true;
      try {
        if (b.name === 'copy') { const n = known.backups.length, top = known.backups[0]?.at; await send('backup', () => ({})); toast(known.backups.length > n || known.backups[0]?.at !== top ? 'The copy is made' : 'Nothing changed since the last copy, so there is no need for another'); }
        else if (b.name === 'restore') { await send('restore', () => ({ at })); toast(`Everything is as it was on ${when(at!)}`); }
        else { const { changed } = await send<{ changed: number }>('refresh', () => ({})); toast(changed ? `${count(changed, 'score')} changed` : 'All scores are up to date'); }
        frame();
      } catch (x) { toast(wrong(x)); b.disabled = false; }
    };
  }

  /** Buttons that are on every tab. */
  const common = (b: HTMLButtonElement) => {
    if (b.name !== 'out') return false;
    fetch('/api/logout', { method: 'POST' }).then(r => { if (!r.ok) return toast('Signing out did not work. Try again.'); leave(); signIn(['localhost', '127.0.0.1'].includes(location.hostname)); }, () => toast('There is no connection to the server'));
    return true;
  };
  let search = () => {};
  const start = async () => {
    const first = !inside;
    if (first) main.innerHTML = html`<p class="loading">Opening the panel…</p>`.text; else frame();
    try {
      if (first || query.has('error')) await load();
      if (first) frame();
    } catch (e) { signIn(e instanceof SignedOut && e.home, e instanceof SignedOut ? ERRORS[query.get('error') ?? ''] : wrong(e)); }
  };
  main.onkeydown = null;
  start();
  return { onScroll: () => sky(95), ...(tab === '' && { search(text: string) { q = text; search(); } }) };
}
