/** The editor of one title: a sheet over whatever page it was opened from. */
import { anilist, get } from '../shared/anilist.ts';
import type { PanelTitle, TitleEdit } from '../shared/edit.ts';
import { type Lang, nameOf } from '../shared/list.ts';
import { file } from '../shared/pictures.ts';
import { colorOf, STATUS, type Status, tierOf } from '../shared/rules.ts';
import { flat } from '../shared/search.ts';
import { ask, dialog, grip, sortable, toast } from './ask.ts';
import { $, $$, cover, details, html } from './look.ts';
import { borrow, cut, upload } from './pictures.ts';
import { known, send, SignedOut, Stale } from './server.ts';

/** A picture waits in the browser until the title is saved. */
interface Fresh { blob: Blob; url: string }
interface Person { id: number | null; anilist: number | null; name: string; image: string | null; score: number | null; fresh?: Fresh }
interface Moment { number: number; name: string; still: string | null; score: number | null; fresh?: Fresh }
interface Cast { id: number; name: { full: string }; image: { large: string } }
interface Shown { number: number; name: string; image: string | undefined }

const fresh = async (from: Blob, size: 'c' | 'e'): Promise<Fresh> => { const blob = await cut(from, size); return { blob, url: URL.createObjectURL(blob) }; };
const wrong = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The cast comes page by page, the main characters first. */
async function* cast(id: number) {
  for (let page = 1; page <= 6; page++) {
    const { Media: { characters: c } } = await anilist<{ Media: { characters: { pageInfo: { hasNextPage: boolean }; nodes: Cast[] } } }>('query($i:Int,$p:Int){Media(id:$i){characters(sort:[ROLE,RELEVANCE,ID],perPage:25,page:$p){pageInfo{hasNextPage}nodes{id name{full}image{large}}}}}', { i: id, p: page });
    yield c.nodes;
    if (!c.pageInfo.hasNextPage) return;
  }
}
async function episodesOf(mal: number): Promise<Shown[]> {
  const { episodes = {} } = await (await get(`https://api.ani.zip/mappings?mal_id=${mal}`)).json() as { episodes?: Record<string, { title?: Record<string, string>; image?: string }> };
  return Object.entries(episodes).filter(([n]) => /^\d+$/.test(n)).map(([n, e]) => ({ number: Number(n), name: (e.title?.en ?? e.title?.['x-jat'] ?? `Episode ${n}`).replaceAll('`', '’'), image: e.image })).sort((a, b) => a.number - b.number);
}

/** A sheet with things to pick from. It resolves with what `pick` returns, or with nothing when closed. */
function choose<T>(title: string, body: ReturnType<typeof html>, pick: (from: HTMLElement, d: HTMLDialogElement) => Promise<T | undefined>, ready?: (d: HTMLDialogElement) => void) {
  return new Promise<T | undefined>(done => {
    const d = dialog('sheet pick', html`<div class="head"><h2>${title}</h2><button class="x" aria-label="Close">×</button></div><div class="in">${body}<p class="bad" role="alert"></p></div>`);
    let result: T | undefined;
    const run = async (from: HTMLElement) => {
      d.classList.add('busy');
      try { result = await pick(from, d); if (result !== undefined) d.close(); } catch (e) { $('.bad', d)!.textContent = wrong(e); }
      d.classList.remove('busy');
    };
    d.onclick = e => { const b = (e.target as Element).closest('button'); if (b?.className === 'x') d.close(); else if (b && !d.classList.contains('busy')) run(b); };
    d.onchange = e => { const f = e.target as HTMLInputElement; if (f.type === 'file' && f.files?.length && !f.dataset.waits) run(f); };
    d.addEventListener('close', () => done(result));
    ready?.(d);
  });
}
const own = (waits = false) => html`<label class="own"><span>${waits ? 'Their picture' : 'Your own picture'}</span><input type="file" accept="image/*"${waits && html` data-waits="1"`}></label>`;
const picked = (d: HTMLElement) => $<HTMLInputElement>('[type=file]', d)!.files?.[0];

function pickPerson(t: PanelTitle, here: Person[]) {
  const have = new Set(here.map(p => p.anilist)), all: Cast[] = [];
  return choose<Person>('Add a character', html`<input type="search" placeholder="Filter the cast" aria-label="Filter the cast"><p class="dim" role="status">${t.anilist ? 'Asking AniList for the cast…' : 'AniList does not know this title, so write the character below.'}</p><div class="grid cast"></div>
    <details${!t.anilist && html` open`}><summary>Someone else</summary><div class="hand"><label><span>Name</span><input name="name" maxlength="100"></label>${own(true)}<button name="hand" class="quiet">Add this character</button></div></details>`, async (b, d) => {
    if (b.dataset.id) {
      const c = all.find(x => x.id === Number(b.dataset.id))!, old = known.titles.flatMap(x => x.characters).find(x => x.anilist === c.id);
      return old ? { ...old } : { id: null, anilist: c.id, name: c.name.full, image: null, score: null, fresh: await fresh(await borrow(c.image.large), 'c') };
    }
    const name = $<HTMLInputElement>('[name=name]', d)!.value.trim(), f = picked(d);
    if (!name || !f) throw new Error('A character needs a name and a picture.');
    return { id: null, anilist: null, name, image: null, score: null, fresh: await fresh(f, 'c') };
  }, async d => {
    const box = $<HTMLInputElement>('[type=search]', d)!, note = $('[role=status]', d)!;
    const draw = () => {
      const q = flat(box.value), list = all.filter(c => flat(c.name.full).includes(q));
      $('.cast', d)!.innerHTML = html`${list.map(c => html`<button data-id="${c.id}"${have.has(c.id) && html` disabled`}><span class="cv face"><img src="${c.image.large}" alt="" loading="lazy"></span><b>${c.name.full}</b></button>`)}`.text;
    };
    box.oninput = draw;
    if (!t.anilist) return;
    try {
      for await (const some of cast(t.anilist)) { if (!d.open) return; all.push(...some.filter(c => !all.some(x => x.id === c.id))); note.hidden = all.length > 0; draw(); }
      if (!all.length) note.textContent = 'AniList has no cast for this title.';
    } catch (e) { note.textContent = `The cast did not load (${wrong(e)}). You can write the character below.`; note.hidden = false; }
  });
}
function pickMoment(t: PanelTitle, here: Moment[]) {
  const have = new Set(here.map(e => e.number));
  let all: Shown[] = [];
  return choose<Moment>('Add an episode', html`<p class="dim" role="status">${t.mal ? 'Asking for the episodes…' : 'Nobody lists the episodes of this title, so write it below.'}</p><div class="shown"></div>
    <details${!t.mal && html` open`}><summary>Write it by hand</summary><div class="hand"><label><span>Number</span><input type="number" name="number" min="1" max="${t.episodes || 9999}"></label><label><span>Name</span><input name="name" maxlength="200"></label><button name="hand" class="quiet">Add this episode</button></div></details>`, async (b, d) => {
    if (b.dataset.n) {
      const e = all.find(x => x.number === Number(b.dataset.n))!;
      return { number: e.number, name: e.name, still: null, score: null, ...(e.image && { fresh: await fresh(await borrow(e.image), 'e') }) };
    }
    const number = Number($<HTMLInputElement>('[name=number]', d)!.value), name = $<HTMLInputElement>('[name=name]', d)!.value.trim();
    if (!number || have.has(number)) throw new Error(number ? 'This episode is already here.' : 'An episode needs a number.');
    return { number, name: name || `Episode ${number}`, still: null, score: null };
  }, async d => {
    if (!t.mal) return;
    const note = $('[role=status]', d)!;
    try {
      all = await episodesOf(t.mal);
      note.textContent = all.length ? '' : 'Nobody lists the episodes of this title yet. You can write it below.';
      $('.shown', d)!.innerHTML = html`${all.map(e => html`<button data-n="${e.number}"${have.has(e.number) && html` disabled`}><span class="cv wide">${e.image && html`<img src="${e.image}" alt="" loading="lazy">`}</span><span><b>${e.name}</b><small>Episode ${e.number}</small></span></button>`)}`.text;
    } catch (e) { note.textContent = `The episodes did not load (${wrong(e)}). You can write one below.`; }
  });
}
/** Another picture for someone, or another still. Resolves with null when the cover should stand in for a still. */
async function pickPicture(t: PanelTitle, what: Person | Moment): Promise<Fresh | null | undefined> {
  const still = 'number' in what, size = still ? 'e' : 'c';
  const find = async (): Promise<string[]> => {
    if (!still) return what.anilist ? [(await anilist<{ Character: Cast }>('query($i:Int){Character(id:$i){image{large}}}', { i: what.anilist })).Character.image.large] : [];
    const [a, b] = await Promise.allSettled([t.mal ? episodesOf(t.mal) : [], t.anilist ? anilist<{ Media: { streamingEpisodes: { title: string; thumbnail: string }[] } }>('query($i:Int){Media(id:$i){streamingEpisodes{title thumbnail}}}', { i: t.anilist }) : null]);
    return [a.status === 'fulfilled' ? a.value.find(e => e.number === what.number)?.image : null, b.status === 'fulfilled' ? b.value?.Media.streamingEpisodes.find(e => Number(/^Episode (\d+)/.exec(e.title)?.[1]) === what.number)?.thumbnail : null].filter(u => !!u) as string[];
  };
  return choose<Fresh | null>(still ? `Picture of episode ${what.number}` : `Picture of ${what.name}`, html`<div class="shots${still ? ' wide-shots' : ''}"><p class="dim" role="status">Looking for pictures…</p></div>${own()}`, async b =>
    b instanceof HTMLInputElement ? fresh(b.files![0]!, size) : b.dataset.url ? fresh(await borrow(b.dataset.url), size) : null, async d => {
    const list = await find().catch(() => []);
    $('.shots', d)!.innerHTML = html`${list.map(u => html`<button data-url="${u}" aria-label="Use this picture"><span class="cv ${still ? 'wide' : 'face'}"><img src="${u}" alt=""></span></button>`)}${still ? t.cover && html`<button aria-label="Use the cover"><span class="cv wide"><img src="${file('l', t.cover)}" alt=""></span><small>From the cover</small></button>` : !list.length && html`<p class="dim">Nobody else has a picture. Add your own.</p>`}`.text;
  });
}

const NUMBER = (name: string, value: number | null, label: string, more = html``) => html`<input type="number" name="${name}" min="1" max="100" step="1" inputmode="numeric" value="${value}" aria-label="${label}"${more}>`;

/** Resolves when the sheet closes. */
export function edit(t: PanelTitle, lang: Lang): Promise<void> {
  let people: Person[] = t.characters.map(c => ({ ...c })), best: Moment[] = t.best.map(e => ({ ...e })), version = t.version, busy = false;
  const first = new Map(t.characters.map(c => [c.id, JSON.stringify([c.name, c.image, c.score])])), name = nameOf(t, lang);
  const d = dialog('sheet', html`<div class="head">${cover(t, 's')}<div><h2>${name}</h2><small class="dim">${details(t)}</small></div><button class="x" aria-label="Close">×</button></div>
    <form class="in" novalidate>
      <div class="marks"><label class="mine-in"><span>My score</span>${NUMBER('score', t.mine, 'My score', html` placeholder="${t.csv ? t.csv * 10 : ''}"`)}</label>
        <p><output name="tier"></output><small class="dim"></small></p>
        <label class="tick"><input type="checkbox" name="noScore"${t.noScore && html` checked`}>Show it without a score</label><label class="tick"><input type="checkbox" name="mention"${t.mention && html` checked`}>Honorable mention</label></div>
      <div class="how"><label><span>Status</span><select name="status">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}"${k === t.status && html` selected`}>${v}</option>`)}</select></label>
        <div><span>Episodes seen</span><div class="steps"><button type="button" name="less" aria-label="One less">−</button><input type="number" name="seen" min="0" max="9999" inputmode="numeric" value="${t.seen}" aria-label="Episodes seen"><button type="button" name="more" aria-label="One more">+</button>
          <span>of</span>${t.listed ? html`<b>${t.episodes || '?'}</b>` : html`<input type="number" name="episodes" min="0" max="9999" inputmode="numeric" value="${t.episodes || ''}" placeholder="?" aria-label="All episodes">`}</div></div>
        <p class="dim base">${t.listed ? html`OglądajAnime says: ${STATUS[t.base.status]}, ${t.base.seen} of ${t.episodes || '?'}. <button type="button" name="base">Use that</button>` : 'Added by hand, so OglądajAnime will not change it.'}</p></div>
      <h3>Favorite characters</h3><ul class="rows" data-rows="people"></ul><button type="button" class="quiet" name="person">Add a character</button>
      <h3>Best episodes</h3><ul class="rows" data-rows="best"></ul><button type="button" class="quiet" name="moment">Add an episode</button>
      <label class="rev"><h3>Review</h3><textarea name="review" maxlength="2000" rows="6">${t.review}</textarea><small class="dim"></small></label>
      ${!t.listed && html`<button type="button" class="danger" name="remove">Remove this title from the list</button>`}
    </form>
    <div class="foot"><p class="bad" role="alert"></p><button class="quiet" name="close">Close</button><button class="go" name="save">Save</button></div>`);
  const form = $<HTMLFormElement>('form', d)!, field = (n: string) => form.elements.namedItem(n) as HTMLInputElement, bad = $('.foot .bad', d)!;
  const number = (n: string) => (field(n).value === '' ? null : Number(field(n).value)), all = () => (t.listed ? t.episodes : number('episodes') ?? 0);

  function rows() {
    const line = (x: Person | Moment, i: number) => {
      const still = 'number' in x, url = x.fresh?.url ?? (still ? (x.still ? file('e', x.still) : t.cover && file('l', t.cover)) : x.image && file('c', x.image));
      return html`<li data-i="${i}">${grip(x.name)}<button type="button" name="picture" aria-label="Change the picture of ${x.name}"><span class="cv ${still ? 'wide' : 'face'}">${url && html`<img src="${url}" alt="">`}</span></button>
        <span class="who"><input name="name" maxlength="${still ? 200 : 100}" value="${x.name}" aria-label="Name">${still && html`<small class="dim">Episode ${x.number}</small>`}</span>${NUMBER('points', x.score, `Score of ${x.name}`, html` placeholder="–"`)}<button type="button" class="x" name="drop" aria-label="Remove ${x.name}">×</button></li>`;
    };
    $('[data-rows=people]', d)!.innerHTML = html`${people.map(line)}`.text;
    $('[data-rows=best]', d)!.innerHTML = html`${best.map(line)}`.text;
  }
  function marks() {
    const score = number('score') ?? (t.csv ? t.csv * 10 : null), hidden = field('noScore').checked || field('status').value === 'planned', tier = $('[name=tier]', d)!;
    tier.textContent = score === null || hidden || score < 1 || score > 100 ? 'No score' : tierOf(score).name;
    tier.style.color = field('score').style.color = colorOf(hidden ? null : score);
    $('.marks p small', d)!.textContent = hidden && field('status').value === 'planned' ? 'Planned titles have no score.' : number('score') === null && t.csv ? `Taken from ${t.csv}/10 on OglądajAnime. Write your own to be exact.` : '';
    $('.base', d)!.hidden = !!t.listed && field('status').value === t.base.status && number('seen') === t.base.seen;
    $('.rev small', d)!.textContent = `${field('review').value.length} of 2000`;
  }
  /** What will be saved, except for the pictures that still wait here. */
  const draft = (): TitleEdit => ({
    id: t.id, version, score: number('score'), noScore: field('noScore').checked, mention: field('mention').checked, review: field('review').value.trim() || null, status: field('status').value as Status, seen: number('seen') ?? 0, episodes: all(),
    characters: people.map(({ fresh: f, ...p }) => ({ id: p.id, anilist: p.anilist, name: p.name, image: f ? f.url : p.image!, score: p.score, changed: !!f || first.get(p.id ?? 0) !== JSON.stringify([p.name, p.image, p.score]) })),
    best: best.map(({ fresh: f, ...e }) => ({ ...e, still: f ? f.url : e.still })),
  });
  rows();
  marks();
  const before = JSON.stringify(draft()), dirty = () => JSON.stringify({ ...draft(), version: t.version }) !== before;

  // Every episode seen means finished, so these two always agree
  const seenChanged = () => { const n = number('seen') ?? 0, s = field('status'); if (all() && n >= all()) { field('seen').value = String(all()); s.value = 'done'; } else if (s.value === 'done' || (s.value === 'planned' && n)) s.value = 'watching'; };
  const statusChanged = () => { const s = field('status').value; if (s === 'done') { if (all()) field('seen').value = String(all()); } else if (all() && number('seen')! >= all()) { field('status').value = 'done'; bad.textContent = 'Every episode is seen, so it stays finished. Lower the number of episodes first.'; } };

  async function save() {
    if (busy) return;
    const invalid = $$<HTMLInputElement>('input', form).find(i => !i.checkValidity());
    if (invalid) { bad.textContent = invalid.name === 'seen' || invalid.name === 'episodes' ? 'Episodes have to be whole numbers.' : 'Scores have to be whole numbers from 1 to 100.'; return invalid.focus(); }
    busy = true;
    d.classList.add('busy');
    bad.textContent = '';
    try {
      for (const p of people) if (p.fresh) { p.image = await upload({ c: p.fresh.blob }); delete p.fresh; first.delete(p.id ?? 0); }
      for (const e of best) if (e.fresh) { e.still = await upload({ e: e.fresh.blob }); delete e.fresh; }
      const now = draft();
      await send('title', () => now);
      d.close();
      toast(`${name} is saved`);
    } catch (e) {
      bad.innerHTML = html`${wrong(e)}${e instanceof SignedOut && html` <a href="/api/login" target="_blank">Sign in</a>`}`.text;
      if (e instanceof Stale) await clash();
    } finally {
      busy = false;
      d.classList.remove('busy');
    }
  }
  async function clash() {
    const newer = known.titles.find(x => x.id === t.id); // `send` has just loaded it
    if (!newer) { bad.textContent = 'This title was removed in another tab or on another device.'; return; }
    if (newer.version === version) { bad.textContent = 'This was changed elsewhere, but the newer version did not load. Try again.'; return; }
    const n = await ask('This title was changed in another tab or on another device after you opened it here.', 'Save my version', 'Take the newer one', 'Back to editing');
    version = newer.version;
    if (n === 0) { busy = false; await save(); }
    else if (n === 1) { d.close(); await edit(newer, lang); }
    else version = t.version;
  }
  const leave = async () => {
    const n = dirty() ? await ask(`${name} has changes that are not saved.`, 'Save them', 'Throw them away', 'Back to editing') : 1;
    if (n === 0) await save(); else if (n === 1) d.close();
  };

  d.oncancel = e => { if (e.target === d) { e.preventDefault(); leave(); } };
  form.onsubmit = e => { e.preventDefault(); save(); };
  form.oninput = e => {
    const i = e.target as HTMLInputElement, li = i.closest('li');
    bad.textContent = '';
    if (li) {
      const x = (li.parentElement!.dataset.rows === 'people' ? people : best)[Number(li.dataset.i)]!;
      if (i.name === 'name') x.name = i.value.trim(); else x.score = i.value === '' ? null : Number(i.value);
    } else if (i.name === 'seen') { if (i.value !== '') seenChanged(); } else if (i.name === 'status') statusChanged();
    marks();
  };
  // Only once the whole number is there: the 1 of 12 would cut down the episodes seen
  form.onchange = e => { const i = e.target as HTMLInputElement; if (i.name === 'episodes' && i.value !== '') { seenChanged(); marks(); } };
  d.onclick = async e => {
    const b = (e.target as Element).closest('button'), li = b?.closest('li');
    if (!b || busy) return;
    if (b.className === 'x' && !li || b.name === 'close') return leave();
    if (b.name === 'save') return save();
    const seen = field('seen');
    if (b.name === 'less' || b.name === 'more') { seen.value = String(Math.max(0, (number('seen') ?? 0) + (b.name === 'more' ? 1 : -1))); seenChanged(); marks(); }
    else if (b.name === 'base') { seen.value = String(t.base.seen); field('status').value = t.base.status; marks(); }
    else if (b.name === 'person') { const p = await pickPerson(t, people); if (p) { people.push(p); rows(); $<HTMLInputElement>('[data-rows=people] li:last-child [name=points]', d)!.focus(); } }
    else if (b.name === 'moment') { const m = await pickMoment(t, best); if (m) { best.push(m); rows(); $<HTMLInputElement>('[data-rows=best] li:last-child [name=points]', d)!.focus(); } }
    else if (b.name === 'remove') {
      if (await ask(`Remove ${name} from the list? Its score, review and favorites go with it.`, 'Remove it', 'Keep it')) return;
      try { await send('remove', () => ({ id: t.id, version: known.titles.find(x => x.id === t.id)?.version })); d.close(); toast(`${name} is removed. The latest copy in Backups still has it if you change your mind.`); } catch (x) { bad.textContent = wrong(x); }
    } else if (li) {
      const list: (Person | Moment)[] = li.parentElement!.dataset.rows === 'people' ? people : best, x = list[Number(li.dataset.i)]!;
      if (b.name === 'drop') { list.splice(Number(li.dataset.i), 1); rows(); }
      else if (b.name === 'picture') { const f = await pickPicture(t, x); if (f) x.fresh = f; else if (f === null) { delete x.fresh; (x as Moment).still = null; } if (f !== undefined) rows(); }
    }
  };
  for (const ul of $$('[data-rows]', d)) sortable(ul, (from, to) => { const list: (Person | Moment)[] = ul.dataset.rows === 'people' ? people : best; list.splice(to, 0, ...list.splice(from, 1)); for (const [i, li] of [...ul.children].entries()) (li as HTMLElement).dataset.i = String(i); });
  const warn = (e: BeforeUnloadEvent) => { if (dirty()) e.preventDefault(); };
  addEventListener('beforeunload', warn);
  return new Promise(done => d.addEventListener('close', () => { removeEventListener('beforeunload', warn); done(); }));
}
