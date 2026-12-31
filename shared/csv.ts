/** The OglądajAnime export: reading it and finding what changed since the last one. */
import type { Status } from './rules.ts';

export interface Row { title: string; status: Status; score: number | null; seen: number; episodes: number; type: string }

const COLUMNS = ['Tytuł', 'Status', 'Ocena', 'Postęp', 'Typ'] as const;
const WORDS: Record<string, Status> = { Oglądam: 'watching', Obejrzane: 'done', Wstrzymane: 'paused', Porzucone: 'dropped', Planuje: 'planned' };

function cells(text: string) {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  const end = () => { rows.at(-1)!.push(cell); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') end();
    else if (c === '\n') { end(); rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  end();
  return rows.filter(r => r.length > 1 || r[0]);
}

/** Throws with the line number when anything looks wrong, so a broken file never gets half imported. */
export function readCsv(text: string): Row[] {
  const [head = [], ...rows] = cells(text.replace(/^\uFEFF/, ''));
  const at = COLUMNS.map(c => head.indexOf(c));
  if (at.includes(-1)) throw new Error(`This is not an OglądajAnime export: no "${COLUMNS[at.indexOf(-1)]}" column`);
  const known = new Set<string>();
  return rows.map((r, i) => {
    const [title = '', word = '', mark = '', progress = '', type = ''] = at.map(c => r[c]?.trim());
    const fail = (what: string): never => { throw new Error(`Row ${i + 1}${title ? ` (${title})` : ''}: ${what}`); };
    const [, seen, episodes] = /^(\d+)\/(\d+)$/.exec(progress)?.map(Number) ?? fail(`progress "${progress}" is not like 3/12`);
    // "Nie oglądam" covers both titles never started and those given up
    const status = word === 'Nie oglądam' ? (seen ? 'dropped' : 'planned') : (WORDS[word] ?? fail(`unknown status "${word}"`));
    const score = mark === '-' || mark === '' ? null : Number(mark);
    if (r.length !== head.length) fail(`${r.length} columns instead of ${head.length}`);
    if (!title) fail('no title');
    if (known.has(title)) fail('the title is on the list twice');
    if (score !== null && !(Number.isInteger(score) && score >= 1 && score <= 10)) fail(`score "${mark}" is not from 1 to 10`);
    known.add(title);
    return { title, status, score, seen: seen!, episodes: episodes!, type };
  });
}

export interface Known extends Row { id: number }
export interface Changes { added: Row[]; changed: { id: number; before: Row; after: Row }[]; missing: Known[]; big: boolean }

/** `big` asks for a second look: more than a fifth of the list would change, or the list would more than double. */
export function compare(known: Known[], rows: Row[]): Changes {
  const old = new Map(known.map(k => [k.title, k])), now = new Set(rows.map(r => r.title));
  const added = rows.filter(r => !old.has(r.title)), missing = known.filter(k => !now.has(k.title));
  const changed = rows.flatMap(after => {
    const before = old.get(after.title);
    return before && (['status', 'score', 'seen', 'episodes', 'type'] as const).some(k => before[k] !== after[k]) ? [{ id: before.id, before, after }] : [];
  });
  const worse = missing.length + changed.filter(c => c.before.status !== c.after.status || (c.before.score && !c.after.score)).length;
  return { added, changed, missing, big: known.length > 0 && (worse > known.length / 5 || rows.length > known.length * 2) };
}
