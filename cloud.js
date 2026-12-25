/* Online storage for the web copy: sign-in, and one record per bar, stock line, off-cut and so on.
   It offers the small part of the claude.ai store that app.js uses: doc().set, doc().delete and collection().onSnapshot. */
var LfosCloud = (function () {
'use strict';
const KEY = 'lfos_session_v1', TABLE = '/rest/v1/lfos_records', EVERY = 20000;
const rd = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
let mem = null; const wr = v => { mem = v; try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (e) {} };
const session = () => rd() || mem, fail = (code, message, status) => Object.assign(new Error(message), {code, status});

async function call(path, o) {
  const c = LFOS_CLOUD, ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000); let r, b;
  try { r = await fetch(c.url.replace(/\/+$/, '') + path, {method: o.method || 'POST', cache: 'no-store', signal: ctl.signal, headers: Object.assign({apikey: c.key, 'content-type': 'application/json'}, o.token ? {authorization: 'Bearer ' + o.token} : {}, o.head), body: o.body ? JSON.stringify(o.body) : undefined}); b = await r.text(); }
  catch (e) { throw fail('unavailable', 'No internet connection, or the service is not answering.'); } finally { clearTimeout(t); }
  let j = null; try { j = b ? JSON.parse(b) : null; } catch (e) {}
  if (r.ok) return j;
  if (r.status === 429 || r.status >= 500) throw fail('unavailable', 'The service is busy or paused. Try again in a few minutes.', r.status);
  if (r.status === 404) throw fail('no_table', 'The L-FOS table is missing. Run setup/lfos_database.sql in Supabase.', 404);
  throw fail((j && (j.error_code || j.code)) || 'refused', (j && (j.msg || j.message)) || 'The service refused that (' + r.status + ').', r.status);
}
function keep(s) { const v = {access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), id: s.user && s.user.id || (session() || {}).id, email: s.user && s.user.email || (session() || {}).email}; wr(v); return v; }
async function token(force) {
  const old = session(); if (!old) throw fail('signed_out', 'Please sign in again.');
  if (!force && old.expires_at - 60 > Date.now() / 1000) return old.access_token;
  const renew = async () => {
    const n = session(); if (!n) throw fail('signed_out', 'Please sign in again.'); if (n.access_token !== old.access_token && n.expires_at - 60 > Date.now() / 1000) return n.access_token;
    try { return keep(await call('/auth/v1/token?grant_type=refresh_token', {body: {refresh_token: n.refresh_token}})).access_token; }
    catch (e) { if (e.code === 'unavailable') throw e; wr(null); throw fail('signed_out', 'Please sign in again.'); }
  };
  return navigator.locks ? navigator.locks.request('lfos-refresh', renew) : renew();
}
async function rest(path, o) {
  try { return await call(path, Object.assign({}, o, {token: await token()})); }
  catch (e) { if (e.status !== 401) throw e; return call(path, Object.assign({}, o, {token: await token(true)})); }
}

async function signIn(email, password) {
  try { return keep(await call('/auth/v1/token?grant_type=password', {body: {email: email.trim().toLowerCase(), password}})); }
  catch (e) { if (e.code === 'invalid_credentials' || e.code === 'invalid_grant') throw fail('wrong', 'That email and password do not match.'); throw e; }
}
function signOut() { const s = session(); wr(null); if (s) call('/auth/v1/logout?scope=local', {token: s.access_token}).catch(() => {}); }

/* The store. onLost(error) is told when the sign-in has ended. */
function store(onLost) {
  const docs = new Map(), subs = [], wrote = new Map(), dirty = new Set(); let seen = '', loaded = false, going = null, timer = 0;
  const snap = c => ({metadata: {fromCache: false}, docs: [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({id: k.slice(c.length + 1), data: () => v}))});
  const tell = () => { subs.forEach(s => { if (!s.told || dirty.has(s.c)) { s.told = true; s.next(snap(s.c)); } }); dirty.clear(); };
  async function read() {
    const began = Date.now(), from = seen ? '&updated_at=gte.' + encodeURIComponent(new Date(Date.parse(seen) - 15000).toISOString()) : '', rows = [];
    for (let at = '';;) { /* pages follow the record name, so records saved meanwhile cannot shift them */
      const p = await rest(TABLE + '?select=path,data,updated_at&order=path.asc&limit=1000' + from + (at ? '&path=gt.' + encodeURIComponent(at) : ''), {method: 'GET'});
      if (!p.length) break; rows.push(...p); at = p[p.length - 1].path;
    }
    rows.forEach(r => {
      if (!seen || Date.parse(r.updated_at) > Date.parse(seen)) seen = r.updated_at;
      if (wrote.get(r.path) >= began) return; /* our own later save wins over this older answer */
      const a = docs.get(r.path), c = r.path.split('/')[0]; if (r.data === null ? a === undefined : JSON.stringify(a) === JSON.stringify(r.data)) return;
      r.data === null ? docs.delete(r.path) : docs.set(r.path, r.data); dirty.add(c);
    });
    loaded = true; tell();
  }
  const sync = () => going || (going = read().catch(e => { if (e.code === 'signed_out') onLost(e); else if (!loaded && e.code !== 'unavailable') subs.splice(0).forEach(s => s.error && s.error(e)); }).finally(() => { going = null; clearTimeout(timer); timer = setTimeout(tick, loaded ? EVERY : 5000); }));
  const tick = () => { if (document.visibilityState === 'visible') sync(); else timer = setTimeout(tick, EVERY); };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync()); addEventListener('online', sync);
  async function write(path, data) {
    wrote.set(path, Infinity);
    try { await rest(TABLE + '?on_conflict=user_id,path', {head: {Prefer: 'resolution=merge-duplicates,return=minimal'}, body: {path, data}}); data === null ? docs.delete(path) : docs.set(path, data); }
    catch (e) { if (e.code === 'signed_out') onLost(e); throw e; } finally { wrote.set(path, Date.now()); }
  }
  return {sync, doc: k => ({set: v => write(k, v), delete: () => write(k, null)}), collection: c => ({onSnapshot: (next, error) => { subs.push({c, next, error}); loaded ? tell() : sync(); }})};
}
return {on: () => typeof LFOS_CLOUD === 'object' && /^https?:\/\//.test(LFOS_CLOUD.url || '') && !!LFOS_CLOUD.key, session, signIn, signOut, store};
})();
