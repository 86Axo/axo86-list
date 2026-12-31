/** Everything that moves. All of it stays still when the visitor asks the system for less motion. */
import { $, $$ } from './look.ts';

export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
/** Set once this device turns out too slow for the films and the embers. */
let tired = sessionStorage.tired === '1';

// WebKit (Safari) is the one engine without this property. After a view transition it crashed every time the list was opened again (27.2, December 2026), so there pages change at once
const fragile = !CSS.supports('overflow-clip-margin', '24px');

/* The sun sets as the scores drop: paper, sky and the deep end of the page, and how dark it is */
const SKY: Record<string, [string, string, string, number]> = {
  90: ['#fbe8d6', '#f9d0a8', '#f5b684', 0], 80: ['#f9dfca', '#f6c49e', '#f0aa80', 0.1], 70: ['#f7d6c2', '#f1b79b', '#e8a088', 0.25], 60: ['#f3cfc1', '#eab2a4', '#dfa19b', 0.4],
  50: ['#edcbc5', '#dfb0b0', '#cfa0b0', 0.6], 40: ['#e4c9cd', '#cdb0c0', '#b8a2c2', 0.8], 0: ['#d9cbdc', '#bdb2d2', '#a5a6d0', 0.95], none: ['#cfd0e8', '#b3b8dc', '#9ca6d3', 1],
};
let dusk = 0, hour = '';
export function sky(score: number | null) {
  const now = score === null ? 'none' : score >= 90 ? '90' : score < 40 ? '0' : String(Math.floor(score / 10) * 10);
  if (now === hour) return;
  hour = now;
  const [paper, mid, deep, dark] = SKY[now]!;
  dusk = dark;
  for (const [name, color] of [['--paper', paper], ['--sky', mid], ['--deep', deep]] as const) document.documentElement.style.setProperty(name, color);
}

/** The scores under the reader's eyes set the sky. Returns their heading. */
export function skyAt(line = innerHeight * 0.45) {
  const at = $$('main [data-from]').filter((g, i) => !i || g.getBoundingClientRect().top <= line).at(-1);
  sky(!at ? 95 : at.dataset.from ? Number(at.dataset.from) : null);
  return at;
}

/* Items wait as silhouettes until they scroll into view, then the light sweeps over them from the left */
const light = new IntersectionObserver(all => {
  const seen = all.filter(e => e.isIntersecting), left = Math.min(...seen.map(e => e.boundingClientRect.left)), top = Math.min(...seen.map(e => e.boundingClientRect.top));
  for (const { target, boundingClientRect: r } of seen) {
    light.unobserve(target);
    (target as HTMLElement).style.setProperty('--d', `${Math.min(900, Math.round((r.left - left) * 0.55 + (r.top - top) * 0.7))}ms`);
    const img = target.matches('.wall a') && target.querySelector('img'), show = () => requestAnimationFrame(() => target.classList.remove('wait'));
    if (!img || img.complete) show();
    // A bare cover comes in once its picture is here, not as an empty box
    else img.onload = img.onerror = () => { (target as HTMLElement).style.setProperty('--d', '0s'); show(); };
  }
});
export function arrive() {
  light.disconnect();
  if (!calm) for (const e of $$('.lz')) { e.classList.add('wait'); light.observe(e); }
}

/** Lays out the whole list. Lines out of sight have only guessed heights, too rough to scroll to an exact place. */
export const whole = () => $('.body')?.classList.add('whole');

/** Coming back to a page: everything already stands where the reader left it. */
export function settle() {
  whole();
  light.disconnect();
  for (const e of $$('.wait')) e.classList.remove('wait');
  for (const e of $$('[data-count]')) { e.textContent = Number(e.dataset.count).toLocaleString('en'); delete e.dataset.count; }
}

/** Changes the page inside a view transition. With `rows`, the visible lines glide to their new places. */
export function swap(change: () => void, rows = false) {
  if (calm || fragile || !document.startViewTransition) return change();
  const name = () => {
    if (!rows) return;
    const seen = $$('main [data-glide]').filter(r => { const b = r.getBoundingClientRect(); return b.bottom > 110 && b.top < innerHeight - 60; });
    for (const r of seen.slice(0, 14)) r.style.viewTransitionName = r.dataset.glide!;
  };
  name();
  const t = document.startViewTransition(() => { change(); name(); });
  t.ready.catch(() => {}); // a newer change took over
  t.finished.finally(() => { for (const e of $$('main [style*="view-transition-name"]')) e.style.viewTransitionName = ''; });
}

/** A number runs up to its value. */
export function countUp(e: HTMLElement) {
  if (calm) return;
  const to = Number(e.dataset.count), start = performance.now();
  e.style.cssText = `display:inline-block;text-align:right;min-width:${e.getBoundingClientRect().width}px`; // the line must not wrap anew as the number grows
  const tick = (now: number) => {
    if (!e.dataset.count) return;
    const k = Math.min(1, Math.max(0, (now - start) / 900));
    e.textContent = Math.round(to * (1 - (1 - k) ** 4)).toLocaleString('en');
    if (k < 1 && e.isConnected) requestAnimationFrame(tick);
  };
  tick(start);
}

/** A cover leans towards the pointer and catches the sun. */
export function tilt() {
  if (calm) return;
  addEventListener('pointermove', e => {
    const c = e.pointerType === 'mouse' && e.target instanceof Element && e.target.closest('.tilt')?.querySelector<HTMLElement>('.cv');
    if (!c) return;
    const r = c.parentElement!.getBoundingClientRect(), at = (v: number) => Math.min(1, Math.max(0, v)), x = at((e.clientX - r.left) / c.offsetWidth), y = at((e.clientY - r.top) / c.offsetHeight);
    for (const [k, v] of [['--ry', `${(x - 0.5) * 22}deg`], ['--rx', `${(0.5 - y) * 18}deg`], ['--gx', `${x * 100}%`], ['--gy', `${y * 100}%`]] as const) c.style.setProperty(k, v);
  }, { passive: true });
}

/** The painting starts to move once the page is ready. It stays still on slow or metered connections, and where less motion is asked for. */
export function films() {
  const net = (navigator as { connection?: { saveData: boolean; effectiveType: string } }).connection;
  if (calm || tired || net?.saveData || /[23]g/.test(net?.effectiveType ?? '')) return;
  const art = $('.art')!, pictures = $$<HTMLImageElement>('img', art);
  let seen = false;
  const film = (img: HTMLImageElement) => {
    const box = img.closest('div')!, src = img.currentSrc.replace('webp', 'mp4');
    let v = $<HTMLVideoElement>('video', box);
    if (!seen || tired) return v?.pause();
    if (v?.src !== src) {
      v?.remove();
      box.append(v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, src }));
    }
    v.play().catch(e => { if (e.name === 'NotAllowedError') v.remove(); }); // a phone saving its battery
  };
  for (const img of pictures) img.addEventListener('load', () => film(img)); // a window of another shape takes another file
  // On phones the painting scrolls away with the page
  new IntersectionObserver(all => { seen = all.at(-1)!.isIntersecting; pictures.forEach(film); }).observe(art);
}

/** Embers from the golden dress by day, stars once the sun is down. */
export function embers() {
  const canvas = $<HTMLCanvasElement>('#embers'), g = canvas?.getContext('2d');
  if (calm || tired || !canvas || !g) return;
  const all = Array.from({ length: innerWidth > 1099 ? 46 : 16 }, () => ({ x: Math.random(), y: Math.random(), size: 0.4 + Math.random() * 0.9, phase: Math.random() * 6.3 }));
  let w = 0, h = 0, dark = 0, last = 0, drawn = 0, slow = 0;
  const fit = () => {
    const r = Math.min(devicePixelRatio, 1.25);
    [w, h] = [innerWidth, innerHeight];
    canvas.width = w * r; canvas.height = h * r;
    g.setTransform(r, 0, 0, r, 0, 0);
  };
  const dot = (x: number, y: number, r: number, alpha: number) => { g.globalAlpha = alpha; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const draw = (t: number) => {
    const gap = t - last, k = Math.min(6, (t - drawn) / 16.7);
    last = t;
    // Two seconds of frames that come too late, not counting the start: the films and the embers have to go
    if (t > 4000 && gap < 500) slow = Math.max(0, slow + (gap > 45 ? 1 : -1));
    if (slow > 40) {
      sessionStorage.tired = '1';
      tired = true;
      g.clearRect(0, 0, w, h);
      for (const v of $$('.art video')) v.remove();
      return;
    }
    requestAnimationFrame(draw);
    if (t - drawn < 30) return; // thirty times a second is enough for embers
    drawn = t;
    dark += (dusk - dark) * 0.02 * k;
    const day = 1 - dark;
    g.clearRect(0, 0, w, h);
    g.fillStyle = `rgb(${[255 - 15 * dark, 112 + 130 * dark, 40 + 215 * dark].map(Math.round)})`;
    for (const o of all) {
      o.x += (0.00022 * day + 0.00001) * o.size * k;
      o.y -= (0.00042 * day + 0.000008) * o.size * k;
      if (o.y < -0.03) { o.y = 1.03; o.x = Math.random() * 1.1 - 0.15; }
      if (o.x > 1.03) o.x = -0.03;
      const glow = 0.5 + 0.5 * Math.sin(t * 0.0011 * o.size + o.phase), x = (o.x + Math.sin(t * 0.0004 + o.phase) * 0.012 * day) * w, y = o.y * h, r = (1.1 + glow * 0.9) * o.size * (1 + 0.25 * day);
      dot(x, y, r * 2.7, (0.25 + 0.6 * glow) * 0.12);
      dot(x, y, r, 0.3 + 0.6 * glow);
    }
  };
  addEventListener('resize', fit);
  fit();
  requestAnimationFrame(draw);
}
