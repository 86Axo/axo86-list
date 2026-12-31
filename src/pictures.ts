/** Cutting pictures to size in the browser, so the server only stores them. */
import { mainColor, type Size, SIZES } from '../shared/pictures.ts';
import { call } from './server.ts';

/** From AniList and other known services, through the server: a page may not read their pictures itself. */
export async function borrow(url: string) {
  const r = await fetch(`/api/admin/picture?from=${encodeURIComponent(url)}`);
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The picture could not be fetched');
  return r.blob();
}
async function paint(from: Blob, width: number, height: number) {
  const image = await createImageBitmap(from).catch(() => { throw new Error('This file is not a picture the browser can open'); });
  const k = Math.max(width / image.width, height / image.height), w = width / k, h = height / k, c = Object.assign(document.createElement('canvas'), { width, height }), g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  // Too tall pictures lose more at the bottom: faces are near the top
  g.drawImage(image, (image.width - w) / 2, (image.height - h) * 0.25, w, h, 0, 0, width, height);
  image.close();
  return { c, g };
}
export async function cut(from: Blob, size: Size) {
  const { c } = await paint(from, SIZES[size][0], SIZES[size][1]), save = (type: string) => new Promise<Blob | null>(done => c.toBlob(done, type, 0.84)), webp = await save('image/webp');
  const b = webp?.type === 'image/webp' ? webp : await save('image/jpeg'); // Safari cannot write WebP
  if (!b) throw new Error('The browser could not save this picture');
  return b;
}
export async function upload(pictures: Partial<Record<Size, Blob>>) {
  const body = new FormData();
  for (const [size, b] of Object.entries(pictures)) body.append(size, b);
  return (await call<{ name: string }>('picture', { method: 'POST', body })).name;
}
/** A cover in its three sizes, and the colour of its shadow. */
export async function addCover(url: string) {
  const from = await borrow(url), [s, m, l] = await Promise.all([cut(from, 's'), cut(from, 'm'), cut(from, 'l')]), { g } = await paint(from, 48, 68);
  return { cover: await upload({ s, m, l }), color: mainColor(g.getImageData(0, 0, 48, 68).data, 4) };
}
