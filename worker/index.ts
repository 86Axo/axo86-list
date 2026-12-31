import { heading, PAGES, preview, SITE } from '../shared/about.ts';
import { file } from '../shared/pictures.ts';
import { backUp } from './backups.ts';
import { readList } from './list.ts';
import { atHome, callback, login, logout, signedIn } from './login.ts';
import { panel, refresh } from './panel.ts';

const failed = (what: string, e: unknown) => console.error(JSON.stringify({ message: what, error: e instanceof Error ? e.message : String(e) }));

/** Every address gets the same page, with a head that Discord and others can turn into a preview. */
async function page(url: URL, env: Env) {
  const page = await env.ASSETS.fetch(new URL('/', url)), id = /^\/t\/(\d{1,9})$/.exec(url.pathname)?.[1], known = PAGES[url.pathname];
  let head = known && { title: heading(known.name), name: heading(known.name), text: known.text, color: '#fbe8d6', image: '/media/share.jpg', wide: true };
  if (id) try {
    const [title] = await readList(env.DB, [Number(id)]);
    if (title) head = { title: heading(title.en), ...preview(title), image: title.cover ? file('l', title.cover) : '/media/share.jpg', wide: false };
  } catch (e) {
    failed('reading a title for its preview failed', e);
    return page; // the page itself will tell the visitor
  }
  if (!head) return new Response(page.body, { status: 404, headers: page.headers });
  const { title, name, text, color, image, wide } = head, tags = { 'og:type': 'website', 'og:site_name': SITE, 'og:title': name, 'og:description': text, 'og:url': url.origin + url.pathname, 'og:image': url.origin + image };
  return new HTMLRewriter()
    .on('title', { element: e => { e.setInnerContent(title); } })
    .on('meta[name=description]', { element: e => { e.setAttribute('content', text); } })
    .on('meta[name=theme-color]', { element: e => { e.setAttribute('content', color); } })
    .on('head', { element: e => {
      for (const [k, v] of Object.entries(tags)) e.append(`<meta property="${k}" content="${v.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}">`, { html: true });
      if (url.pathname === '/admin') e.append('<meta name="robots" content="noindex">', { html: true });
      if (wide) e.append('<meta name="twitter:card" content="summary_large_image">', { html: true });
    } })
    .transform(page);
}

/** The list as visitors get it, kept for a minute: reading it takes 1600 rows of the 5 million the free database gives a day. I get a fresh one each time. */
let ready: { body: string; etag: string; until: number } | undefined;
async function list(request: Request, env: Env) {
  if (await signedIn(request, env) || !ready || ready.until < Date.now()) {
    const body = JSON.stringify(await readList(env.DB)), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, '0')).join('');
    ready = { body, etag: `W/"${hash}"`, until: Date.now() + 60_000 };
  }
  // A returning visitor gets the list again only when it has changed
  const { body, etag } = ready, headers = { 'cache-control': 'no-cache', 'content-type': 'application/json', etag };
  return request.headers.get('if-none-match') === etag ? new Response(null, { status: 304, headers }) : new Response(body, { headers });
}

/** A picture added in the panel. Its name never points to anything else, so it can be kept forever. */
async function picture(path: string, env: Env) {
  const [, size, name] = /^\/pic\/([a-z])\/(p-[a-z0-9-]+)\.webp$/.exec(path) ?? [];
  const p = name && await env.DB.prepare('SELECT type, body FROM pictures WHERE name = ? AND size = ?').bind(name, size).first<{ type: string; body: number[] }>();
  return p ? new Response(new Uint8Array(p.body), { headers: { 'content-type': p.type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } }) : new Response('Not found', { status: 404 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), { pathname } = url;
    try {
      if (pathname.startsWith('/pic/')) return await picture(pathname, env);
      if (!pathname.startsWith('/api/')) return await page(url, env);
      if (pathname === '/api/login') return await login(url, env);
      if (pathname === '/api/callback') return await callback(request, url, env);
      if (pathname === '/api/logout' && request.method === 'POST') return await logout(request, url, env);
      if (pathname.startsWith('/api/admin/')) return await signedIn(request, env) ? await panel(request, url, env) : Response.json({ error: 'You are signed out', home: atHome(url, env) }, { status: 401, headers: { 'cache-control': 'no-store' } });
      if (pathname !== '/api/list') return Response.json({ error: 'Not found' }, { status: 404 });
      if (request.method !== 'GET') return Response.json({ error: 'Read only' }, { status: 405, headers: { allow: 'GET' } });
      return await list(request, env);
    } catch (e) {
      failed(`${request.method} ${pathname} failed`, e);
      return Response.json({ error: 'The list is not available right now' }, { status: 503 });
    }
  },
  /** Every night a copy of the notes, and once a week the scores of everyone else. */
  async scheduled({ scheduledTime }, env) {
    await env.DB.batch([...backUp(env.DB, 'Every night', new Date(scheduledTime).toISOString()), env.DB.prepare('DELETE FROM sessions WHERE until < ?').bind(scheduledTime)]);
    if (new Date(scheduledTime).getUTCDay() === 1) await refresh(env.DB);
  },
} satisfies ExportedHandler<Env>;
