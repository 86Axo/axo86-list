/** Dialogs, short messages and rows that change places. Only the panel uses them. */
import { html, type Html } from './look.ts';

export function dialog(kind: string, content: Html) {
  const d = document.createElement('dialog');
  d.className = kind;
  d.innerHTML = content.text;
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
/** The number of the chosen answer, or -1 when the question was closed. */
export const ask = (question: string, ...answers: string[]) => new Promise<number>(done => {
  const d = dialog('ask', html`<p>${question}</p><div>${answers.map((a, i) => html`<button class="${i ? 'quiet' : 'go'}" value="${i}">${a}</button>`)}</div>`);
  let chosen = -1;
  d.onclick = e => { const b = (e.target as Element).closest('button'); if (b) { chosen = Number(b.value); d.close(); } };
  d.addEventListener('close', () => done(chosen));
});

let bar: HTMLElement | undefined, timer = 0;
export function toast(text: string, undo?: () => void) {
  bar ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast', role: 'status' }));
  const b = bar;
  b.innerHTML = html`<span>${text}</span>${undo && html`<button>Undo</button>`}`.text;
  b.onclick = e => { if (e.target instanceof HTMLButtonElement) { b.classList.remove('on'); undo?.(); } };
  b.classList.add('on');
  clearTimeout(timer);
  timer = window.setTimeout(() => b.classList.remove('on'), undo ? 10_000 : 5000);
}

export const grip = (name: string) => html`<button type="button" class="grip" aria-label="Move ${name}. Use the up and down arrows"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5h.01M13 5h.01M7 10h.01M13 10h.01M7 15h.01M13 15h.01"/></svg></button>`;
/** Rows of a list change places by their grip: dragged, or with the arrow keys. */
export function sortable(list: HTMLElement, moved: (from: number, to: number) => void) {
  const at = (row: Element) => [...list.children].indexOf(row), rowOf = (e: Event) => (e.target as Element).closest('.grip')?.closest('li');
  list.addEventListener('pointerdown', e => {
    const row = rowOf(e);
    if (!row || e.button) return;
    e.preventDefault();
    const from = at(row), box = row.closest('dialog .in') ?? document.scrollingElement!;
    row.classList.add('held');
    const move = ({ clientY: y }: PointerEvent) => {
      // A row gives way once the pointer is past its middle, so rows of different heights do not jump back and forth
      const { previousElementSibling: up, nextElementSibling: down } = row, middle = (r: Element) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; };
      if (up && y < middle(up)) up.before(row);
      else if (down && y > middle(down)) down.after(row);
      if (y > innerHeight - 80) box.scrollBy(0, 12);
      else if (y < 120) box.scrollBy(0, -12);
    };
    const stop = () => {
      removeEventListener('pointermove', move);
      for (const end of ['pointerup', 'pointercancel']) removeEventListener(end, stop);
      row.classList.remove('held');
      if (at(row) !== from) moved(from, at(row));
    };
    addEventListener('pointermove', move);
    for (const end of ['pointerup', 'pointercancel']) addEventListener(end, stop);
  });
  list.addEventListener('keydown', e => {
    const row = rowOf(e), by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!row || !by) return;
    e.preventDefault();
    const from = at(row), to = from + by;
    if (to < 0 || to >= list.children.length) return;
    if (by < 0) list.children[to]!.before(row); else list.children[to]!.after(row);
    row.querySelector<HTMLElement>('.grip')!.focus();
    moved(from, to);
  });
}
