/** Building blocks shared by all pages: safe HTML, score colours, covers. */
import { gap, type Lang, nameOf } from '../shared/list.ts';
import { file, SIZES } from '../shared/pictures.ts';
import { type Character, colorOf, type Episode, range, short, type Tier, tierOf, tint, type Title } from '../shared/rules.ts';

/** Everything put into html`…` is escaped, unless it is html`…` itself. */
export class Html { readonly text: string; constructor(text: string) { this.text = text; } }
const put = (v: unknown): string =>
  v === null || v === undefined || v === false ? '' : v instanceof Html ? v.text : Array.isArray(v) ? v.map(put).join('') : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const html = (parts: TemplateStringsArray, ...values: unknown[]) => new Html(parts.reduce((s, p, i) => s + put(values[i - 1]) + p));

export const $ = <T extends HTMLElement>(q: string, from: ParentNode = document) => from.querySelector<T>(q);
export const $$ = <T extends HTMLElement>(q: string, from: ParentNode = document) => [...from.querySelectorAll<T>(q)];

export const cover = (t: Title, size: 's' | 'm' | 'l') => {
  const [w, h] = SIZES[size];
  const less = size === 'l' ? 'm' : 's', set = size !== 's' && t.cover && html` srcset="${file(less, t.cover)} ${SIZES[less][0]}w, ${file(size, t.cover)} ${w}w" sizes="${size === 'l' ? '(max-width:700px) 118px, 290px' : 'auto, 126px'}"`;
  // The small picture is already here from the list, so the big one has something to grow from
  const under = size === 'l' && t.cover ? `;background-image:url(${file('s', t.cover)})` : '';
  return html`<span class="cv" style="--q:${t.color ?? '#5a3550'}${under}">${t.cover ? html`<img src="${file(size, t.cover)}"${set} width="${w}" height="${h}" alt="" loading="${under ? 'eager' : 'lazy'}" decoding="async">` : ''}</span>`;
};
export const portrait = (c: Character) => html`<span class="cv face"><img src="${file('c', c.image)}" width="230" height="325" alt="" loading="lazy" decoding="async"></span>`;
/** An episode without a still borrows a strip of the cover. */
export const still = (e: Episode, t: Title) => html`<span class="cv wide" style="--q:${t.color ?? '#5a3550'}">${e.still ? html`<img src="${file('e', e.still)}" width="640" height="360" alt="" loading="lazy" decoding="async">` : t.cover && html`<img src="${file('l', t.cover)}" width="600" height="850" alt="" loading="lazy" decoding="async">`}</span>`;
export const mark = (score: number | null) => (score === null ? html`<span class="no-sc">No score</span>` : html`<span class="sc" style="--c:${colorOf(score)}">${Math.round(score)}</span>`);

/** One dash per episode: seen ones filled, the best ones in fire. Long shows get a plain bar with the best ones marked on it. */
export const progress = (seen: number, episodes: number, best: number[] = []) =>
  episodes < 2 ? '' : html`<span class="seg">${episodes > 60 ? html`<i class="on" style="flex:${seen}"></i><i style="flex:${episodes - seen}"></i>${best.map(n => html`<u style="left:${((n - 0.5) / episodes) * 100}%"></u>`)}` : Array.from({ length: episodes }, (_, i) => html`<i class="${best.includes(i + 1) ? 'best' : i < seen ? 'on' : ''}"></i>`)}</span>`;
export const details = (t: Title) => [t.year, t.type, t.studio].filter(Boolean).join(', ');
/** Where I stand against everyone else: a line from their score to mine. */
export const against = (e: { score: number | null; everyone: number | null }) =>
  gap(e) === null ? html`<span class="cmp none"></span>` : html`<span class="cmp" style="--c:${colorOf(e.score)};--me:${Math.round(e.score!)}%;--all:${Math.round(e.everyone!)}%" title="Me ${Math.round(e.score!)}, everyone else ${Math.round(e.everyone!)}"><i></i><u></u><s></s></span>`;

/** Things that come sorted, split by the tier of their scores. */
export const byTier = <T>(list: T[], score: (x: T) => number | null) => [...Map.groupBy(list, x => { const s = score(x); return s === null ? null : tierOf(s); })];
export const tierHead = (tier: Tier | null, note: string, more?: Html | '') =>
  html`<div class="g" id="${short(tier)}" data-from="${tier?.from ?? ''}" style="--c:${tint(tier)}"><h2>${tier ? range(tier) : 'No score'}</h2><span>${note}</span>${more}</div>`;

/** What the label under the pointer says: a name, a score and a line of details. */
export const tip = (name: string, score: number | null, note: string) => [name, score === null ? '' : Math.round(score), note].join('\n');
export const tipOf = (t: Title, lang: Lang) => tip(nameOf(t, lang), t.score, details(t));
/** One label serves the whole site. It follows the mouse, and stands by whatever the keyboard reaches. */
export function tips() {
  const label = document.body.appendChild(document.createElement('div'));
  label.id = 'tip';
  label.ariaHidden = 'true';
  let on: Element | null = null;
  const place = (at: Element | null, x: number, y: number) => {
    if (at !== on) {
      on = at;
      const [name, score, note] = (at as HTMLElement | null)?.dataset.tip?.split('\n') ?? [];
      if (at) label.innerHTML = html`${name} ${score && html`<b>${score}</b>`}${note && html`<small>${note}</small>`}`.text;
      label.classList.toggle('on', !!at);
    }
    if (at) label.style.translate = `${Math.max(8, Math.min(x, innerWidth - label.offsetWidth - 10))}px ${y + label.offsetHeight + 24 > innerHeight ? y - label.offsetHeight - 14 : y + 22}px`;
  };
  addEventListener('pointermove', e => place(e.pointerType === 'mouse' && e.target instanceof Element ? e.target.closest('[data-tip]') : null, e.clientX + 14, e.clientY), { passive: true });
  addEventListener('focusin', e => { const at = e.target instanceof Element && e.target.matches('[data-tip]:focus-visible') ? e.target : null, r = at?.getBoundingClientRect(); place(at, r?.left ?? 0, r ? r.bottom - 12 : 0); });
  for (const gone of ['scroll', 'click', 'focusout']) addEventListener(gone, () => place(null, 0, 0), { passive: true });
}
export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
