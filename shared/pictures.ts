/** Sizes, addresses and the main colour of covers, portraits and stills. */
export const SIZES = { s: [120, 170], m: [300, 425], l: [600, 850], c: [230, 325], e: [640, 360] } as const;
export type Size = keyof typeof SIZES;

/** Pictures added in the panel live in the database, the rest are files. */
export const file = (size: Size, name: string) => `/${name.startsWith('p-') ? 'pic' : 'img'}/${size}/${name}.webp`;

/** The most common colour of a small copy, with vivid ones counting for more: the cover's shadow takes it. */
export function mainColor(px: ArrayLike<number>, step: 3 | 4) {
  const bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < px.length; i += step) {
    const [r, g, b] = [px[i]!, px[i + 1]!, px[i + 2]!], k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5), w = 18 + Math.max(r, g, b) - Math.min(r, g, b), t = bins.get(k) ?? [0, 0, 0, 0];
    bins.set(k, [t[0] + w, t[1] + r * w, t[2] + g * w, t[3] + b * w]);
  }
  const [w, ...rgb] = [...bins.values()].sort((a, b) => b[0] - a[0])[0]!;
  return `#${rgb.map(n => Math.round(n / w).toString(16).padStart(2, '0')).join('')}`;
}
