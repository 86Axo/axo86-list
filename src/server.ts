/** What the panel knows, and the only way it talks to the server. */
import type { Panel, PanelTitle } from '../shared/edit.ts';
import type { Title } from '../shared/rules.ts';

export let known: Panel = { titles: [], backups: [], refreshed: null };
/** False until the server has let me in, and again once I am signed out: then nothing of `known` is shown. */
export let inside = false;
export function leave() { inside = false; delete localStorage.admin; }
let tell: (titles: Title[]) => void = () => {};
/** The rest of the site shows every change at once. */
export const listen = (f: typeof tell) => { tell = f; };

export class Stale extends Error {}
/** `home` is my own computer, where no GitHub is needed. */
export class SignedOut extends Error { readonly home: boolean; constructor(home: boolean) { super('You are signed out. Sign in again in a new tab, then come back here and repeat this.'); this.home = home; } }

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api/admin/${path}`, init).catch(() => { throw new Error('There is no connection to the server. Nothing was saved'); });
  const body = await r.json().catch(() => null) as { error?: string; home?: boolean } | null;
  if (r.status === 401) { leave(); throw new SignedOut(!!body?.home); }
  if (!r.ok) throw r.status === 409 ? new Stale(body?.error) : new Error(body?.error ?? 'The server failed. Nothing was saved');
  return body as T;
}
export async function load() {
  known = await call<Panel>('');
  inside = true;
  localStorage.admin = '1';
  tell(known.titles);
}
let line: Promise<unknown> = Promise.resolve();
/** When everything sent so far has its answer. */
export const settled = () => line;
/** Changes go one after another, and each is made up when its turn comes, so that it carries the newest versions. After a conflict the newest state is loaded, so the next try can succeed. */
export function send<T = PanelTitle[]>(what: string, body: () => unknown, last = false): Promise<T> {
  const turn = line.then(async () => {
    const answer = await call<T>(what, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()), keepalive: last }).catch(async e => { if (e instanceof Stale) await load().catch(() => {}); throw e; });
    if (!Array.isArray(answer)) await load();
    else {
      const now = new Map((answer as PanelTitle[]).map(t => [t.id, t]));
      known.titles = [...known.titles.map(t => { const n = now.get(t.id); now.delete(t.id); return n ?? t; }), ...now.values()];
      tell(known.titles);
    }
    return answer;
  });
  line = turn.catch(() => {});
  return turn;
}
