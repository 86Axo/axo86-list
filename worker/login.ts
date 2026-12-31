/** One person may enter: the GitHub account whose number is in ADMIN_GITHUB_ID. */
const DAY = 86_400_000, WEEK = 7 * DAY, LONGEST = 90 * DAY;
const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hash = async (s: string) => [...await digest(s)].map(b => b.toString(16).padStart(2, '0')).join('');
const secret = () => crypto.randomUUID() + crypto.randomUUID();
const cookie = (request: Request, name: string) => new RegExp(`(?:^|; )${name}=([^;]+)`).exec(request.headers.get('cookie') ?? '')?.[1];
const bake = (url: URL, name: string, value: string, seconds: number) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
const send = (to: string, ...cookies: string[]) => { const headers = new Headers({ location: to, 'cache-control': 'no-store' }); for (const c of cookies) headers.append('set-cookie', c); return new Response(null, { status: 302, headers }); };

/** On my own computer there is no GitHub to ask. The setting lives in .dev.vars, which never goes online. */
export const atHome = (url: URL, env: Env) => env.LOCAL_ADMIN === '1' && ['localhost', '127.0.0.1'].includes(url.hostname);

/** A session lasts a week from the last visit, and 90 days at most. */
export async function signedIn(request: Request, env: Env, now = Date.now()) {
  const token = cookie(request, 'admin');
  if (!token) return false;
  const id = await hash(token), s = await env.DB.prepare('SELECT started, until FROM sessions WHERE id = ? AND until > ?').bind(id, now).first<{ started: number; until: number }>();
  if (!s) return false;
  const until = Math.min(now + WEEK, s.started + LONGEST);
  if (until - s.until > DAY) await env.DB.prepare('UPDATE sessions SET until = ? WHERE id = ?').bind(until, id).run();
  return true;
}
async function enter(url: URL, env: Env, now = Date.now()) {
  const token = secret();
  await env.DB.prepare('INSERT INTO sessions (id, started, until) VALUES (?, ?, ?)').bind(await hash(token), now, now + WEEK).run();
  return send('/admin', bake(url, 'admin', token, LONGEST / 1000), bake(url, 'login', '', 0));
}

export async function login(url: URL, env: Env) {
  if (atHome(url, env)) return enter(url, env);
  if (!env.GITHUB_CLIENT_ID || !env.ADMIN_GITHUB_ID) return send('/admin?error=setup');
  const state = secret(), verifier = secret(), challenge = btoa(String.fromCharCode(...await digest(verifier))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const ask = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${url.origin}/api/callback`, state, code_challenge: challenge, code_challenge_method: 'S256', allow_signup: 'false' });
  return send(`https://github.com/login/oauth/authorize?${ask}`, bake(url, 'login', `${state}.${verifier}`, 600));
}
/** GitHub sends the visitor back here with a code. Only the number of the account is read, and the key to it is thrown away. */
export async function callback(request: Request, url: URL, env: Env) {
  const [state, verifier] = cookie(request, 'login')?.split('.') ?? [], code = url.searchParams.get('code'), clear = bake(url, 'login', '', 0);
  if (!state || !code || url.searchParams.get('state') !== state) return send('/admin?error=github', clear);
  const json = { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'anime-list' };
  const key = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: json, body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, code_verifier: verifier, redirect_uri: `${url.origin}/api/callback` }) }).then(r => r.json<{ access_token?: string; error?: string }>());
  if (!key.access_token) {
    console.error(JSON.stringify({ message: 'GitHub did not accept the sign-in', error: key.error }));
    return send('/admin?error=github', clear);
  }
  const user = await fetch('https://api.github.com/user', { headers: { ...json, authorization: `Bearer ${key.access_token}` } }).then(r => r.json<{ id?: number }>());
  return env.ADMIN_GITHUB_ID && String(user.id) === env.ADMIN_GITHUB_ID ? enter(url, env) : send('/admin?error=account', clear);
}
export async function logout(request: Request, url: URL, env: Env) {
  const token = cookie(request, 'admin');
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await hash(token)).run();
  return new Response(null, { status: 204, headers: { 'set-cookie': bake(url, 'admin', '', 0) } });
}
