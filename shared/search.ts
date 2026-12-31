/** Search that ignores case, accents and punctuation, and forgives typing mistakes only when nothing matches exactly. */
export const flat = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const bare = (s: string) => flat(s).replaceAll(' ', '');

/** Letters added, missing, wrong or swapped between two words. With `open`, `b` may go on after `a` ends. */
export function typos(a: string, b: string, open = false) {
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let n = Math.min(row[j - 1]! + 1, last[j]! + 1, last[j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2]! + 1);
      row.push(n);
    }
    [before, last] = [last, row];
  }
  return open ? Math.min(...last) : last[b.length]!;
}

/** Short words and numbers have to be right: a mistake in "86" is a different title. */
const allowed = (word: string) => (/\d/.test(word) || word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

export function search<T>(query: string, list: T[], text: (x: T) => string): { hits: T[]; close: boolean } {
  const words = flat(query).split(' ').filter(Boolean);
  const exact = list.filter(x => words.every(w => text(x).includes(w)));
  if (exact.length || !words.length) return { hits: exact, close: false };
  const near = (w: string, t: string) => t.includes(w) || (allowed(w) > 0 && t.split(' ').some(v => v[0] === w[0] && typos(w, v, true) <= allowed(w)));
  const hits = list.filter(x => words.every(w => near(w, text(x))));
  return { hits, close: hits.length > 0 };
}
