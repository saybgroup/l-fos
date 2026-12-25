/* L-FOS screens and storage. The calculations are in engine.js. */
{
const L = LFOS, $ = (q, e) => (e || document).querySelector(q), $$ = (q, e) => [...(e || document).querySelectorAll(q)], main = $('#main'), dlg = $('#dlg');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = (n, d) => (+n || 0).toLocaleString('en-GB', {maximumFractionDigits: d || 0, minimumFractionDigits: d || 0});
const t3 = k => num(k / 1000, 3) + ' t', kgs = k => Math.abs(k) >= 1000 ? t3(k) : num(k, 1) + ' kg', pct = x => num(x * 100, 1) + '%', m1 = mm => num(mm / 1000, 1) + ' m';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const when = t => new Date(t).toLocaleString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'});

/* ---------- stored records ---------- */
const COLS = ['bars', 'forms', 'services', 'stock', 'offcuts', 'runs', 'revs', 'snaps', 'config'];
const BASE = {id: 'main', name: 'New project', sys: 'UK', std: '2020', round: 25, keep: 500, kerf: 0, orderLen: 12000, tol: 2, clear: 25, type: 'T', order: L.ORDER, members: [], shapes: {}};
const S = {}; COLS.forEach(c => S[c] = []);
let signOutNow = null, db = null, cloud = false, mode = 'wait', ver = 0, undoing = [], busy = 0, failed = '';
const cfg = () => Object.assign({}, BASE, S.config[0] || {});
const pending = new Map(), working = new Set();
function saveState() {
  const n = pending.size + working.size;
  $('#save').textContent = mode === 'wait' ? 'Opening…' : failed ? failed : n ? 'Saving ' + n + '…' : mode === 'db' ? 'All changes saved' : 'Saved in this browser only';
  $('#undo').disabled = !undoing.length;
}
/* Every change goes through here: ops = [[collection, id, record or null]]. */
function commit(ops, how) {
  const back = [];
  ops.forEach(([c, id, rec]) => {
    const i = S[c].findIndex(x => x.id === id), old = i < 0 ? null : S[c][i];
    if (JSON.stringify(old) === JSON.stringify(rec)) return;
    back.push([c, id, old]); if (rec) { rec = JSON.parse(JSON.stringify(rec)); i < 0 ? S[c].push(rec) : S[c][i] = rec; } else if (i >= 0) S[c].splice(i, 1);
    pending.set(c + '/' + id, rec);
  });
  if (!back.length) return;
  if (how !== 'undo') { undoing.push(back.reverse()); if (undoing.length > 40) undoing.shift(); }
  ver++; push(); render();
}
const put = (c, r) => [c, r.id, r], setCfg = o => commit([put('config', Object.assign({}, S.config[0] || BASE, o))]);
function push() {
  if (mode === 'local') { try { localStorage.setItem('lfos', JSON.stringify(S)); failed = ''; } catch (e) { failed = 'Not saved: browser storage is full or off'; } pending.clear(); return saveState(); }
  if (mode !== 'db') return saveState();
  for (const [k, v] of pending) {
    if (busy >= 4) break; if (working.has(k)) continue;
    pending.delete(k); working.add(k); busy++;
    const done = () => { busy--; working.delete(k); };
    const go = n => (v ? db.doc(k).set(v) : db.doc(k).delete()).then(() => { failed = ''; done(); push(); }, e => {
      if (n < 6 && ['resource_exhausted', 'unavailable'].includes(e && e.code)) return setTimeout(() => go(n + 1), 600 * 2 ** n * (1 + Math.random()));
      done();
      if (e && ['resource_exhausted', 'unavailable', 'signed_out'].includes(e.code)) { /* keep the change and try again */
        if (!pending.has(k)) pending.set(k, v); failed = e.code === 'signed_out' ? 'Not saved: signed out' : 'Not saved yet: no connection'; saveState(); if (e.code !== 'signed_out') setTimeout(push, 15000); return;
      }
      failed = e && e.code === 'invalid_argument' ? 'Not saved: view only' : 'Not saved: ' + ((e && e.message) || 'storage unavailable'); toast('A change could not be saved. Keep this page open, and take a backup from Setup.'); saveState();
    });
    go(0);
  }
  saveState();
}
async function open() {
  const a = window.claude && claude.use ? await claude.use('db').catch(() => null) : null;
  if (!a && !(window.claude && claude.use) && LfosCloud.on()) return openCloud();
  if (!a) { try { const o = JSON.parse(localStorage.getItem('lfos') || '{}'); COLS.forEach(c => S[c] = o[c] || []); } catch (e) {} mode = 'local'; ver++; saveState(); return start(); }
  attach(a);
}
function attach(a) {
  db = a; const seen = new Set();
  const begin = () => { if (mode === 'wait') { mode = 'db'; ver++; saveState(); start(); } };
  const slow = setTimeout(() => { main.innerHTML = '<p class="empty">Your project is taking longer than usual to load. Check your connection; it will open by itself.</p>'; }, 10000);
  COLS.forEach(c => db.collection(c).onSnapshot(q => {
    const now = new Map(q.docs.map(d => [d.id, d.data()])), held = k => pending.has(k) || working.has(k); let ch = false;
    S[c] = S[c].filter(r => { if (now.has(r.id) || held(c + '/' + r.id)) return true; ch = true; return false; });
    now.forEach((r, id) => { if (held(c + '/' + id)) return; const i = S[c].findIndex(x => x.id === id), v = Object.assign({}, r, {id}); if (i < 0) { S[c].push(v); ch = true; } else if (JSON.stringify(S[c][i]) !== JSON.stringify(v)) { S[c][i] = v; ch = true; } });
    if (!q.metadata.fromCache) seen.add(c);
    if (mode === 'wait') { if (seen.size === COLS.length) { clearTimeout(slow); begin(); } } else if (ch) { ver++; if (!main.contains(document.activeElement) || !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) render(); }
  }, e => { clearTimeout(slow); failed = 'Storage stopped: ' + (e.code || ''); saveState(); if (mode === 'wait') main.innerHTML = `<p class="empty">Your project could not be opened just now. ${cloud ? esc(e.message) : 'Reload the page to try again. Nothing has been lost.'}</p>`; }));
}
/* The web copy: sign in, then use the online store. */
function openCloud() {
  cloud = true; const go = () => { main.innerHTML = '<p class="empty">Opening your project…</p>'; attach(LfosCloud.store(() => signInBox(() => { failed = ''; push(); db.sync(); }))); };
  LfosCloud.session() ? go() : signInBox(go);
}
function signInBox(done) {
  if ($('#signin')) return; const was = (LfosCloud.session() || signInBox.last || {}), first = mode === 'wait', d = document.createElement(first ? 'section' : 'dialog'); d.id = 'signin';
  d.innerHTML = `<h2>${first ? 'Sign in to L-FOS' : 'Sign in again to keep saving'}</h2><p>Use your BuildTrace email and password.</p><form><label>Email<input id="si-email" type="email" autocomplete="username" required></label><label style="margin-top:12px">Password<input id="si-password" type="password" autocomplete="current-password" required></label><p class="red small" role="alert" id="si-msg" style="margin:10px 0 0"></p><div class="acts"><button>Sign in</button></div></form>`;
  if (first) { main.innerHTML = ''; main.append(d); $('#save').textContent = 'Not signed in'; } else { document.body.append(d); d.addEventListener('cancel', e => e.preventDefault()); d.showModal(); }
  $('#si-email').value = was.email || '';
  d.querySelector('form').onsubmit = async e => { e.preventDefault(); const b = d.querySelector('button'); b.disabled = true; $('#si-msg').textContent = ''; try { const s = await LfosCloud.signIn($('#si-email').value, $('#si-password').value); if (signInBox.last && signInBox.last.id !== s.id && !first) return location.reload(); signInBox.last = s; d.remove(); done(); } catch (x) { $('#si-msg').textContent = x.message; b.disabled = false; } };
}
if (LfosCloud.on()) signInBox.last = LfosCloud.session();
addEventListener('beforeunload', e => { if (cloud && pending.size + working.size) e.preventDefault(); });
signOutNow = () => { if (pending.size + working.size) return toast('Some changes are still being saved. Wait a moment, then sign out.'); LfosCloud.signOut(); location.reload(); };
$('#undo').onclick = () => { const u = undoing.pop(); if (u) { commit(u, 'undo'); toast('Last change undone'); } saveState(); };
let tt; const toast = s => { const e = $('#toast'); e.textContent = s; e.style.display = 'block'; clearTimeout(tt); tt = setTimeout(() => e.style.display = 'none', 4500); };

/* ---------- worked-out results, kept until something changes ---------- */
const memo = {}, once = (k, f) => memo[k] && memo[k].v === ver ? memo[k].x : (memo[k] = {v: ver, x: f()}).x;
const freeOff = () => S.offcuts.filter(o => o.qty > 0);
const util = () => once('util', () => L.utilisation(S.bars, S.stock, freeOff(), cfg()));
const clash = () => once('clash', () => L.clashes(S.bars, S.services, cfg()));
const plan = () => once('plan', () => L.planAll(S.bars, freeOff(), S.stock, cfg()));
const lastRev = () => S.revs.slice().sort((a, b) => b.at - a.at)[0];
const snapOf = id => { const p = S.snaps.filter(s => s.rev === id).sort((a, b) => a.i - b.i).map(s => s.json).join(''); try { return JSON.parse(p); } catch (e) { return null; } };
const live = () => ({bars: S.bars, forms: S.forms, services: S.services});
const changes = () => once('chg', () => { const r = lastRev(), s = r && snapOf(r.id); return s ? L.compare(s, live(), cfg()) : null; });
const cover = () => once('cover', () => L.coverCheck(S.bars, S.forms, cfg()));
const stale = () => once('stale', () => L.staleCuts(S.bars, cfg()));
const wasted = () => S.runs.reduce((a, r) => { r.sizes.forEach(z => { const k = L.kg(z.dia, 1); a.used += z.used * k; a.scrap += z.scrap * k; a.kept += z.kept * k; a.cut += z.cut * k; a.off += z.fromOff * k; }); return a; }, {used: 0, scrap: 0, kept: 0, cut: 0, off: 0});

/* ---------- shape sketches ---------- */
const DEMO = {'00': {A: 300}, '01': {A: 300}, '11': {A: 260, B: 110}, '12': {A: 260, B: 110}, '13': {A: 220, B: 90, C: 220}, '21': {A: 100, B: 280, C: 100}, '23': {A: 80, B: 280, C: 80}, '26': {A: 130, B: 100, C: 150, D: 55}, '14': {A: 200, B: 90, C: 200}, '15': {A: 150, B: 80, C: 180}, '22': {A: 110, B: 240, C: 80, D: 120}, '24': {A: 130, B: 150, C: 70, D: 60}, '25': {A: 100, B: 100, C: 70, D: 70, E: 160}, '27': {A: 160, B: 130, C: 60, D: 90}, '28': {A: 160, B: 130, C: 50, D: 80},
  '29': {A: 220, B: 130, C: 130, D: 100}, '31': {A: 110, B: 90, C: 260, D: 110}, '32': {A: 90, B: 80, C: 240, D: 80}, '33': {A: 260, B: 90, C: 130}, '34': {A: 80, B: 130, C: 110, D: 80, E: 60}, '35': {A: 80, B: 110, C: 110, D: 70, E: 50}, '36': {A: 130, B: 170, C: 100, D: 130, E: 70}, '44': {A: 80, B: 100, C: 160, D: 80, E: 80}, '47': {A: 160, B: 170, C: 60},
  '56': {A: 220, B: 110, C: 142, D: 135, E: 60}, '63': {A: 120, B: 160, C: 60}, '64': {A: 230, B: 90, C: 270, D: 130, E: 130, F: 60}, '41': {A: 90, B: 100, C: 240, D: 70, E: 80}, '46': {A: 80, B: 100, C: 130, D: 60, E: 80}, '51': {A: 200, B: 110}, '75': {A: 140}};
/* Example dimensions for the other systems' sketches. */
const DEMO_ZA = {32: {A: 260}, 33: {A: 260}, 34: {A: 260}, 35: {A: 260}, 37: {A: 110, B: 260}, 38: DEMO[21], 39: DEMO[13], 41: DEMO[26], 42: {A: 80, B: 130, C: 130, D: 80}, 43: DEMO[46], 45: DEMO[27], 48: DEMO[24], 49: {A: 100, B: 100, C: 160, D: 70, E: 70}, 51: {A: 110, B: 260}, 52: DEMO[31], 53: DEMO[44], 54: DEMO[23], 55: DEMO[41], 60: {A: 130, B: 170}, 62: DEMO[15], 72: {A: 150, B: 170}, 73: {A: 130, B: 140, E: 200}, 74: {A: 120, B: 170}, 75: DEMO[64], 85: DEMO[22]};
const DEMO_US = {101: {B: 280}, 102: {B: 280}, 108: {B: 280}, 124: {B: 280}, 215: {B: 280}, 305: {B: 280}, 309: {B: 280}, 312: {B: 280}, 317: {B: 280}, 105: {B: 90, C: 100, D: 200, H: 70}, 106: {B: 90, C: 100, D: 200, H: 70}, 127: {B: 90, C: 100, D: 200, H: 70}, 128: {B: 90, C: 100, D: 200, H: 70}, 131: {B: 120, C: 90, D: 150, H: 65}, 112: {B: 120, C: 160, D: 110, H: 80}, 116: {B: 120, C: 160, D: 110, H: 80}, 114: {B: 60, C: 80, D: 160, E: 80, F: 60, H: 65}, 117: {B: 110, C: 260, D: 110}, 118: {B: 260, C: 80}, 120: {B: 80, C: 260, D: 80}, 119: {B: 90, C: 160, D: 90, H: 60}, 129: {B: 90, C: 160, D: 90, H: 60}, 121: {B: 120, C: 240, D: 110, H: 100}, 130: {B: 110, C: 240, H: 100}, 134: {B: 90, C: 120, D: 130, E: 70, F: 120, H: 45}, 135: {B: 120, C: 130, D: 70, E: 120, H: 45}, 136: {B: 60, C: 130, D: 140, E: 70, F: 130}, 137: {B: 90, C: 110, D: 140, E: 80, F: 90}, 213: {B: 180, C: 110, D: 220, H: 100}, 307: {B: 120, C: 190, D: 122, E: 160, H: 120}, 311: {B: 90, C: 80, D: 70, E: 130, F: 135, H: 65}};
const demo = (sys, code) => Object.assign(sys === 'US' ? {B: 120, C: +code > 200 ? 160 : 90, D: 120, E: 90, F: 90, H: 70} : {A: 180, B: 90, C: 160, D: 60, E: 90, F: 70}, sys === 'US' && +code > 300 && !DEMO_US[code] ? {B: 170, C: 120, D: 170, E: 120} : {}, (sys === 'US' ? DEMO_US : sys === 'ZA' ? DEMO_ZA : DEMO)[code]);
const sysName = b => L.SYSTEMS[L.sysOf(b)].short, mixed = () => new Set(S.bars.map(L.sysOf)).size > 1;
const codeOf = b => b.shape + (mixed() ? ' (' + sysName(b) + ')' : '');
function lines(b, w, h) {
  const code = L.pad(b.shape), d = Object.assign(demo(L.sysOf(b), code), {shape: code, sys: b.sys, dia: 0}), o = L.outline(d, cfg()); if (!o) return null;
  const xs = o.pts.map(p => p[0]), ys = o.pts.map(p => -p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), W = Math.max(...xs) - x0 || 1, H = Math.max(...ys) - y0, pd = h > 80 ? 30 : 15, big = h > 80, k = Math.min((w - 2 * pd) / W, (h - 2 * pd) / (H || 1), 1.6), ox = (w - W * k) / 2, oy = (h - H * k) / 2, T = (x, y) => [ox + (x - x0) * k, oy + (-y - y0) * k], seen = {};
  return {pts: o.pts.map(p => T(p[0], p[1])), labels: o.labels.filter(l => !seen[l.k] && (seen[l.k] = 1)).map(l => { const p = T(l.x, l.y), up = Math.abs(Math.sin(l.a)) > 0.8, o = big ? 14 : 8; return {k: l.k, up, x: p[0] + (up ? (p[0] < w / 2 ? -o : o) : 0), y: p[1] + (up ? 0 : H < 1 || p[1] < h / 2 ? -o : o)}; })};
}
function sketch(b, big) {
  const w = big ? 420 : 92, h = big ? 170 : 46, o = lines(b, w, h); if (!o) return '<span class="small dim">' + (L.shapeOf(L.pad(b.shape), cfg(), b.sys) ? 'No sketch for ' + esc(b.shape) : 'Unknown code') + '</span>';
  return `<svg class="${big ? 'big' : 'sk'}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Shape ${esc(b.shape)}"><path d="M${o.pts.map(p => p.map(x => x.toFixed(1)).join(' ')).join('L')}"/>${o.labels.map(l => `<text x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}" ${big && l.up ? `style="text-anchor:${l.x < w / 2 ? 'end' : 'start'}"` : ''}>${l.k}${big && +b[l.k] ? ' ' + num(b[l.k]) : ''}</text>`).join('')}</svg>`;
}
const size = b => esc(L.US_SIZES.includes(+b.dia) ? L.sizeName(b.dia) : (b.type || '') + b.dia);
const sizes = () => [...L.SIZES, ...(cfg().sys === 'US' || ['bars', 'stock', 'offcuts'].some(c => S[c].some(x => L.US_SIZES.includes(+x.dia))) ? L.US_SIZES : [])];
const codesOf = sys => [...new Set([...Object.keys(L.SYSTEMS[sys].shapes), ...Object.keys(cfg().shapes).filter(k => sys === 'UK' ? !/^(ZA|US):/.test(k) : k.startsWith(sys + ':')).map(k => k.replace(/^(ZA|US):/, ''))])].sort((a, b) => (b === 'Straight') - (a === 'Straight') || a.localeCompare(b));

/* ---------- navigation ---------- */
const TABS = [['overview', 'Overview'], ['bbs', 'Schedule (BBS)'], ['drawing', 'From drawing'], ['cutting', 'Cutting plan'], ['stock', 'Stock and off-cuts'], ['clashes', 'Clashes'], ['revisions', 'Revisions'], ['setup', 'Setup']];
const tab = () => { const h = location.hash.slice(1); return TABS.some(t => t[0] === h) ? h : 'overview'; };
let ready = false; const VIEW = {}, ACT = {};
function start() { ready = true; render(); if (draft) { const d = draft; draft = null; if (d.sp && SPEC[d.sp]) edit(d.sp, d.id, d.v); } }
function render() {
  const t = tab(), g = cfg(); $('#nav').innerHTML = TABS.map(([k, n]) => `<a href="#${k}" ${k === t ? 'aria-current="page"' : ''}>${n}</a>`).join('');
  $('#proj').textContent = S.config[0] ? g.name : 'Lean Fabrication Optimization System'; saveState(); if (!ready) return;
  if (t !== 'drawing' || !main.querySelector('.pdf')) { main.innerHTML = ''; const box = document.createElement('div'); main.append(box); VIEW[t](box, g); } else VIEW.drawing.refresh();
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); const a = $('#nav [aria-current]'); if (a) a.scrollIntoView({block: 'nearest', inline: 'center'}); });
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || !ready) return; const f = ACT[b.dataset.act]; if (f) { e.preventDefault(); f(b.dataset, b); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('tr[data-act]')) e.target.click(); });
$('#proj').onclick = () => ready && ask('Project name', cfg().name, v => setCfg({name: v}));

/* ---------- dialogs ---------- */
let draft = null, openForm = null;
function show(html, wire) { openForm = null; dlg.innerHTML = html; if (wire) wire(dlg); if (!dlg.open) dlg.showModal(); }
ACT.close = () => dlg.close();
dlg.addEventListener('close', () => { openForm = null; dlg.innerHTML = ''; });
function ask(q, v, f, area) { show(`<form><h2>${esc(q)}</h2>${area ? '<textarea name="v" aria-label="Text"></textarea>' : '<input name="v" aria-label="Text" required>'}<div class="acts"><button>Save</button><button type="button" class="ghost" data-act="close">Cancel</button></div></form>`, d => { d.querySelector('[name=v]').value = v || ''; d.querySelector('form').onsubmit = e => { e.preventDefault(); const x = d.querySelector('[name=v]').value.trim(); dlg.close(); f(x); }; }); }
function sure(q, yes, f) { show(`<h2>${esc(q)}</h2><div class="acts"><button id="yes">${esc(yes)}</button><button class="ghost" data-act="close">Cancel</button></div>`, d => $('#yes', d).onclick = () => { dlg.close(); f(); }); }

const AXES = ['+X', '-X', '+Y', '-Y', '+Z', '-Z'];
const SPEC = {
  bars: {name: 'bar mark', f: () => [['member', 'Member', 'text', 1], ['mark', 'Bar mark', 'text', 1], ['layer', 'Layer', cfg().order], ['type', 'Type', 'text'], ['dia', 'Bar size', sizes], ['members', 'No. of members', 'int', 1], ['each', 'No. in each', 'int', 1], ['sys', 'Shape code system', () => Object.keys(L.SYSTEMS)], ['shape', 'Shape code', v => codesOf(L.sysOf(v))], ...L.DIMS.map(k => [k, k + ' (mm)', 'num']), ['manual', 'Typed cutting length', 'num']],
    more: ['Position in the building, for clash checks', [['placed', 'This bar has a position', 'check'], ['x', 'Start X (mm)', 'num'], ['y', 'Start Y (mm)', 'num'], ['z', 'Start Z (mm)', 'num'], ['dir', 'Main leg runs', AXES], ['leg', 'Bent legs point', AXES], ['run', 'Bars spread along', AXES], ['sp', 'Spacing (mm)', 'num']]],
    blank: () => { const s = S.bars[S.bars.length - 1] || {}; return {member: s.member || '', layer: 'B1', type: cfg().type, dia: cfg().sys === 'US' ? 12.7 : 12, members: 1, each: 1, sys: cfg().sys, shape: L.SYSTEMS[cfg().sys].straight, dir: '+X', leg: '+Z', run: '+Y', sp: 200}; }},
  forms: {name: 'concrete form', f: () => [['name', 'Member name', 'text', 1], ['L', 'Length X (mm)', 'num', 1], ['W', 'Width Y (mm)', 'num', 1], ['H', 'Height Z (mm)', 'num', 1], ['cover', 'Cover (mm)', 'num'], ['x', 'Corner X', 'num'], ['y', 'Corner Y', 'num'], ['z', 'Corner Z', 'num']], blank: () => ({cover: 25, x: 0, y: 0, z: 0})},
  services: {name: 'pipe or sleeve', f: () => [['name', 'Name', 'text', 1], ['kind', 'Kind', ['Pipe', 'Sleeve', 'Duct', 'Conduit']], ['od', 'Outside diameter', 'num', 1], ['x1', 'Start X', 'num'], ['y1', 'Start Y', 'num'], ['z1', 'Start Z', 'num'], ['x2', 'End X', 'num'], ['y2', 'End Y', 'num'], ['z2', 'End Z', 'num']], blank: () => ({kind: 'Sleeve', od: 110})},
  stock: {name: 'stock bars', f: () => [['dia', 'Bar size', sizes], ['len', 'Bar length (mm)', 'num', 1], ['qty', 'Number of bars', 'int', 1], ['note', 'Location or batch', 'text']], blank: () => ({dia: 12, len: cfg().orderLen})},
  offcuts: {name: 'off-cut', f: () => [['tag', 'Tag', 'text', 1], ['dia', 'Bar size', sizes], ['len', 'Length (mm)', 'num', 1], ['qty', 'Number', 'int', 1], ['from', 'Where it came from', 'text']], blank: () => ({tag: nextTag(0), dia: 12, qty: 1, at: Date.now()})}
};
const nextTag = n => 'OC-' + String(1 + n + S.offcuts.reduce((m, o) => Math.max(m, +(String(o.tag).match(/^OC-(\d+)$/) || [])[1] || 0), 0)).padStart(3, '0');
const optName = (k, o) => k === 'sys' ? L.SYSTEMS[o].name : /dia$/.test(k) ? L.sizeName(o) : o;
function field([k, n, t, need], v, all) {
  if (typeof t === 'function') t = t(all); const id = 'f-' + k, val = v == null ? '' : v;
  if (t === 'check') return `<label class="check wide"><input type="checkbox" id="${id}" name="${k}" ${val ? 'checked' : ''}>${n}</label>`;
  if (Array.isArray(t)) return `<label data-k="${k}">${n}<select id="${id}" name="${k}">${[...new Set([...t.map(String), ...(val !== '' ? [String(val)] : [])])].map(o => `<option value="${esc(o)}" ${o === String(val) ? 'selected' : ''}>${esc(optName(k, o))}</option>`).join('')}</select></label>`;
  return `<label data-k="${k}">${n}<input id="${id}" name="${k}" ${t === 'text' ? '' : `type="number" step="${t === 'int' ? 1 : 'any'}" ${t === 'int' ? 'min="0"' : ''} inputmode="decimal"`} ${need ? 'required' : ''} value="${esc(val)}" ${k === 'member' ? 'list="mems"' : ''}></label>`;
}
function readForm(f) { const o = {}; $$('input,select', f).forEach(i => { if (!i.name) return; o[i.name] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? (i.value === '' ? '' : +i.value) : i.value.trim(); }); if (o.dia) o.dia = +o.dia; if (o.ddia) o.ddia = +o.ddia; if (o.sys === 'UK') delete o.sys; Object.keys(o).forEach(k => { if (o[k] === '') delete o[k]; }); return o; }
function edit(sp, id, preset) {
  const s = SPEC[sp], old = id && S[sp].find(x => x.id === id), v = Object.assign({}, old || s.blank(), preset);
  show(`<form><h2>${old ? 'Edit' : 'Add'} ${s.name}</h2>${sp === 'bars' ? '<div id="pic"></div><p id="calc" class="small"></p><datalist id="mems">' + mems().map(m => `<option value="${esc(m)}">`).join('') + '</datalist>' : ''}<div class="grid">${s.f().map(f => field(f, f[0] === 'sys' ? L.sysOf(v) : v[f[0]], v)).join('')}</div>${s.more ? `<details ${v.placed ? 'open' : ''}><summary>${s.more[0]}</summary><div class="grid">${s.more[1].map(f => field(f, v[f[0]])).join('')}</div><p class="small dim">Start is the centre of the bar where its main leg begins.</p></details>` : ''}
  <div class="acts"><button>Save</button><button type="button" class="ghost" data-act="close">Cancel</button>${old ? '<button type="button" class="link red r" id="del">Delete</button>' : ''}</div></form>`, d => {
    const f = d.querySelector('form'); openForm = {sp, id: id || null};
    const live = () => {
      if (sp !== 'bars') return; const b = readForm(f), sh = L.shapeOf(L.pad(b.shape), cfg(), b.sys), c = L.cutLength(b, cfg());
      $('#pic', d).innerHTML = sketch(b, 1); $$('label[data-k]', f).forEach(l => { if (L.DIMS.includes(l.dataset.k)) l.hidden = !sh || !sh.use.includes(l.dataset.k); });
      $('#calc', d).innerHTML = c.err ? `<span class="red">${esc(c.err)}</span>` : `Cutting length <b>${num(c.len)} mm</b>${c.by ? ' (typed)' : ` from ${esc(sh.f)} = ${num(c.raw, 1)}`}. Total ${num(L.total(b))} bars, ${kgs(L.kg(b.dia, L.total(b) * c.len))}.` + (c.note ? `<br><b>Not confirmed.</b> ${esc(c.note)}` : '') + (L.limits(b, cfg()).length ? `<br><span class="red">Check the bend: ${esc(L.limits(b, cfg()).join('; '))} (mm).</span>` : '');
    };
    if (sp === 'bars') f.elements.sys.onchange = e => { /* the same number is another shape in another system, so start again from a straight bar */
      const y = e.target.value, sel = f.elements.shape, dia = f.elements.dia; sel.innerHTML = codesOf(y).map(c => `<option>${esc(c)}</option>`).join(''); sel.value = L.SYSTEMS[y].straight;
      if (y === 'US' && ![...dia.options].some(o => +o.value === 12.7)) L.US_SIZES.forEach(z => dia.add(new Option(L.sizeName(z), z))); live();
    };
    f.oninput = live; live();
    f.onsubmit = e => {
      e.preventDefault(); const n = readForm(f), keep = {}; if (old) ['id', 'cut', 'cutLen', 'cutDia', 'src', 'at', 'fileLen'].forEach(k => { if (old[k] !== undefined) keep[k] = old[k]; });
      if (sp === 'bars') { const sh = L.shapeOf(L.pad(n.shape), cfg(), n.sys); L.DIMS.forEach(k => { if (sh && !sh.use.includes(k)) delete n[k]; }); if (S.bars.some(x => x.id !== id && x.member === n.member && x.mark === n.mark)) return toast('Mark ' + n.mark + ' is already used in ' + n.member + '. Give this one another mark.'); }
      if (!old && s.blank().at) keep.at = Date.now(); dlg.close(); commit([put(sp, Object.assign({id: old ? old.id : uid()}, n, keep))]);
    };
    if (old) $('#del', d).onclick = () => { dlg.close(); commit([[sp, id, null]]); toast('Deleted. Undo brings it back.'); };
  });
}
ACT.edit = d => edit(d.sp, d.id); ACT.add = d => edit(d.sp);
const mems = () => [...new Set([...cfg().members, ...S.bars.map(b => b.member), ...S.forms.map(f => f.name)])].filter(Boolean);
const has = () => COLS.slice(0, 5).some(c => S[c].length);

/* ---------- overview ---------- */
function hello(box) {
  box.innerHTML = `<div class="hero"><h1>Start with a schedule, a drawing or the stockyard</h1><p>L-FOS works out cutting lengths from the shape code, cuts from off-cuts before new bars, and warns you when a revision or a pipe gets in the way.</p>
  <svg viewBox="0 0 900 190" role="img" aria-label="A 12 metre bar cut into three pieces and a kept off-cut"><g fill="var(--ink)"><rect x="0" y="70" width="330" height="26"/><rect x="336" y="70" width="248" height="26"/><rect x="590" y="70" width="170" height="26"/></g><rect x="766" y="70" width="134" height="26" fill="var(--yel)" stroke="var(--ink)"/><g stroke="var(--panel)" stroke-width="2">${[...Array(48)].map((_, i) => `<path d="M${6 + i * 16} 70l7 26"/>`).join('')}</g><g fill="none" stroke="var(--ink)" stroke-width="1.5"><path d="M0 40H900M0 32v16M900 32v16"/></g><g fill="var(--ink)" font-family="Barlow,sans-serif" font-weight="600" font-size="19"><text x="450" y="28" text-anchor="middle">12,000 mm bar</text><text x="165" y="124" text-anchor="middle">4,400</text><text x="460" y="124" text-anchor="middle">3,300</text><text x="675" y="124" text-anchor="middle">2,275</text><text x="833" y="124" text-anchor="middle">1,775 kept</text></g></svg>
  <div class="acts"><button data-act="import">Import a BBS from Excel</button><a class="btn ghost" href="#drawing">Read a PDF drawing</a><button class="ghost" data-act="add" data-sp="bars">Type the first bar</button><button class="ghost" data-act="example">Open an example project</button></div></div>`;
}
VIEW.overview = box => {
  if (!has() && !S.runs.length) return hello(box);
  const q = L.quantities(S.bars, cfg()), kgT = q.reduce((a, x) => a + x.kg, 0), kgL = q.reduce((a, x) => a + x.leftKg, 0), u = util(), nk = u.reduce((a, x) => a + x.needKg, 0), hk = u.reduce((a, x) => a + x.haveKg, 0), w = wasted(), c = clash(), todo = [];
  const hard = c.list.filter(x => x.hard), near = c.list.filter(x => !x.hard), bad = S.bars.filter(b => !L.cutLength(b, cfg()).len), chg = changes(), chk = S.bars.filter(b => b.check).length;
  const add = (n, t, h) => n && todo.push(`<li><span>${t}</span><span class="nw"><b>${num(n)}</b>&emsp;<a href="#${h}">Open</a></span></li>`);
  add(hard.filter(x => !x.svc).length, 'Bar-to-bar clashes', 'clashes'); add(hard.filter(x => x.svc).length, 'Marks that hit a pipe or sleeve', 'clashes'); add(near.length, 'Marks too close to a pipe or sleeve', 'clashes'); add(cover().length, 'Marks outside their form or short of cover', 'clashes');
  add(bad.length, 'Marks with no cutting length yet', 'bbs'); add(S.bars.filter(b => L.limits(b, cfg()).length).length, 'Marks with a leg too short or too long to bend', 'bbs'); add(S.bars.filter(b => L.cutLength(b, cfg()).note).length, 'Marks whose length formula is not confirmed', 'bbs'); add(chk, 'Marks from a drawing still to be checked', 'bbs'); add(stale().length, 'Marks already cut that have since changed', 'revisions'); add(chg && chg.review.length, 'Forms changed while their bars did not', 'revisions'); add(u.filter(x => x.short).length, 'Bar sizes short in the stockyard', 'stock');
  box.innerHTML = `<div class="head"><h1>Overview</h1>${chg ? `<span class="dim">${chg.bars.length + chg.forms.length + chg.services.length} changes since ${esc(lastRev().label)}</span>` : ''}</div>
  <div class="figs"><div><b>${t3(kgT)}</b><small>scheduled, ${num(S.bars.reduce((a, b) => a + L.total(b), 0))} bars</small></div><div><b>${t3(kgL)}</b><small>still to cut</small></div><div><b>${nk ? num(hk / nk, 2) : '–'}</b><small>stock ÷ demand</small></div><div><b>${w.used ? pct(w.scrap / w.used) : '–'}</b><small>${w.used ? 'wastage so far, ' + kgs(w.scrap) : 'wastage, no cutting recorded yet'}</small></div></div>
  <div class="two"><section><h2>Quantities and stock by bar size</h2><div class="scroll"><table><thead><tr><th>Size</th><th class="n">Bars</th><th class="n">Length</th><th class="n">Weight</th><th class="n">To cut</th><th class="n">In stock</th><th class="n">Stock ÷ demand</th></tr></thead><tbody>${[...new Set([...q.map(x => x.dia), ...u.map(x => x.dia)])].sort((a, b) => a - b).map(d => { const x = q.find(z => z.dia === d) || {n: 0, mm: 0, kg: 0}, y = u.find(z => z.dia === d) || {needKg: 0, haveKg: 0, ratio: null}; return `<tr><td><b>${L.sizeName(d)}</b></td><td class="n">${num(x.n)}</td><td class="n">${m1(x.mm)}</td><td class="n">${kgs(x.kg)}</td><td class="n">${kgs(y.needKg)}</td><td class="n">${kgs(y.haveKg)}</td><td class="n ${y.ratio !== null && y.ratio < 1 ? 'red' : ''}">${y.ratio === null ? 'No demand' : num(y.ratio, 2)}</td></tr>`; }).join('')}</tbody><tfoot><tr><td>All</td><td class="n">${num(q.reduce((a, x) => a + x.n, 0))}</td><td class="n">${m1(q.reduce((a, x) => a + x.mm, 0))}</td><td class="n">${kgs(kgT)}</td><td class="n">${kgs(nk)}</td><td class="n">${kgs(hk)}</td><td class="n">${nk ? num(hk / nk, 2) : ''}</td></tr></tfoot></table></div>${c.skipped.length ? `<p class="small dim" style="margin-top:12px">${c.skipped.length} of ${S.bars.length} marks have no position yet, so they are left out of the clash check.</p>` : ''}</section>
  <section><h2>Needs attention</h2>${todo.length ? `<ul class="todo">${todo.join('')}</ul>` : '<p>Nothing is outstanding.</p>'}</section></div>`;
};

/* ---------- schedule ---------- */
let find = '';
const basis = g => { const u = [...new Set(S.bars.length ? S.bars.map(L.sysOf) : [g.sys])]; return 'Shape codes: ' + u.map(y => y === 'UK' ? 'UK, BS 8666:' + g.std : L.SYSTEMS[y].name).join('; ') + '.'; };
VIEW.bbs = (box, g) => {
  const rows = () => {
    const f = find.toLowerCase(), list = L.sortBars(S.bars, g).filter(b => !f || [b.member, b.mark, b.layer, b.type + b.dia, 'shape ' + b.shape].join(' ').toLowerCase().includes(f)); let m = null, kgs_ = 0;
    const h = list.map(b => {
      const c = L.cutLength(b, g), t = L.total(b), w = L.kg(b.dia, t * c.len); kgs_ += w; const sh = L.shapeOf(L.pad(b.shape), g, b.sys);
      const note = c.err ? `<span class="red">${esc(c.err)}</span>` : b.check ? '<span class="tag y">Check</span>' : b.fileLen && b.fileLen !== c.len ? `<span class="small dim">File said ${num(b.fileLen)}</span>` : b.cut ? `<span class="tag">${b.cut >= t ? 'Cut' : num(b.cut) + ' cut'}</span>` : L.limits(b, g).length ? `<span class="tag y" title="${esc(L.limits(b, g).join('; '))}">Check bend</span>` : c.note ? `<span class="tag y" title="${esc(c.note)}">Not confirmed</span>` : '';
      return (b.member !== m ? `<tr class="grp"><td colspan="14">${esc(m = b.member)}</td></tr>` : '') + `<tr data-act="edit" data-sp="bars" data-id="${esc(b.id)}" tabindex="0"><td><b>${esc(b.layer)}</b></td><td><b>${esc(b.mark)}</b></td><td>${size(b)}</td><td class="n">${num(b.members)}</td><td class="n">${num(b.each)}</td><td class="n">${num(t)}</td><td class="n"><b>${c.len ? num(c.len) : '–'}</b></td><td>${esc(codeOf(b))}</td><td>${sketch(b)}</td><td class="nw">${(sh ? sh.use : L.DIMS).filter(k => +b[k]).map(k => k + ' ' + num(b[k])).join('&ensp;')}</td><td class="n">${num(w, 1)}</td><td>${note}</td></tr>`;
    }).join('');
    $('#rows', box).innerHTML = h || `<tr><td colspan="12">${S.bars.length ? 'No mark matches that search.' : 'No bars yet. Import a BBS, read a drawing, or add a mark.'}</td></tr>`; $('#sum', box).textContent = num(list.length) + ' marks, ' + t3(kgs_);
  };
  box.innerHTML = `<div class="head"><h1>Bar bending schedule</h1><button data-act="add" data-sp="bars">Add mark</button><button class="ghost" data-act="import">Import</button><button class="ghost" data-act="excel" ${S.bars.length ? '' : 'disabled'}>Download Excel</button></div>
  <p class="dim">Listed by member, then in the order the steel is fixed: ${g.order.slice(0, 3).map(esc).join(', ')} first, ${esc(g.order[g.order.length - 1] === 'Other' ? g.order[g.order.length - 2] : g.order[g.order.length - 1])} last. ${esc(basis(g))}</p>
  <section><div class="row" style="margin-bottom:10px"><label>Search<input id="find" value="${esc(find)}" placeholder="Member, mark, layer or size"></label><b id="sum" style="padding-bottom:10px"></b>${S.bars.some(b => b.check) ? '<button class="ghost" data-act="checked">Mark all as checked</button>' : ''}</div><div class="scroll"><table><thead><tr><th>Layer</th><th>Mark</th><th>Size</th><th class="n">Members</th><th class="n">Each</th><th class="n">Total</th><th class="n">Cut length</th><th>Code</th><th>Shape</th><th>Dimensions (mm)</th><th class="n">kg</th><th></th></tr></thead><tbody id="rows"></tbody></table></div></section>`;
  $('#find', box).oninput = e => { find = e.target.value; rows(); }; rows();
};
ACT.checked = () => sure('Have you checked every mark against the drawing?', 'Yes, they are checked', () => commit(S.bars.filter(b => b.check).map(b => { const n = Object.assign({}, b); delete n.check; return put('bars', n); })));

/* ---------- import and export ---------- */
const lib = {}; const load = u => lib[u] || (lib[u] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => { delete lib[u]; no(Error('Could not load ' + u)); }; document.head.append(s); }));
ACT.import = () => show(`<form><h2>Import a bar bending schedule</h2><p>Choose an Excel (.xlsx) or CSV file, or paste the table with its heading row. Marks that already exist are updated, so a revised schedule shows up as changes.</p><label>File<input type="file" id="imp" accept=".xlsx,.csv,.txt"></label><label style="margin-top:12px">Shape codes in this table<select id="imp-sys">${Object.keys(L.SYSTEMS).map(y => `<option value="${y}" ${y === cfg().sys ? 'selected' : ''}>${esc(L.SYSTEMS[y].name)}</option>`).join('')}</select></label><label style="margin-top:12px">Or paste the table<textarea id="paste-o"></textarea></label><div id="res"></div><div class="acts"><button id="imp-go" disabled>Import</button><button type="button" class="ghost" data-act="close">Cancel</button></div></form>`, d => {
  let got = null; const res = $('#res', d), go = $('#imp-go', d);
  let last = null; $('#imp-sys', d).onchange = () => last && read(last);
  const read = rows => {
    last = rows; got = L.readTable(rows, $('#imp-sys', d).value); go.disabled = !got.bars.length; if (!got.bars.length) return res.innerHTML = `<p class="red">${esc(got.err || 'No bar rows were found under the headings.')}</p>`;
    got.bars.forEach((b, i) => { if (!b.mark) b.mark = 'R' + (i + 1); }); const seen = {}; let dup = 0; got.bars.forEach(b => { const k = b.member + '|' + b.mark; if (seen[k]) dup++; seen[k] = 1; });
    const off = got.bars.filter(b => { const c = L.cutLength(b, cfg()); return b.fileLen && c.len && c.len !== b.fileLen; }).length, gone = S.bars.filter(b => got.bars.some(x => x.member === b.member) && !got.bars.some(x => x.member === b.member && x.mark === b.mark));
    res.innerHTML = `<p style="margin-top:14px"><b>${got.bars.length} marks found</b>${got.skipped ? `, ${got.skipped} other rows skipped` : ''}. ${off ? `<span class="red">${off} have a length that differs from the shape code calculation.</span> The calculated length will be used and the file's length shown beside it.` : ''}${dup ? ` <span class="red">${dup} repeat a mark in the same member; the last one is kept.</span>` : ''}</p>${gone.length ? `<label class="check"><input type="checkbox" id="gone">Remove ${gone.length} marks in these members that are not in the file</label>` : ''}`; got.gone = gone;
  };
  $('#imp', d).onchange = async e => { const f = e.target.files[0]; if (!f) return; res.innerHTML = '<p>Reading…</p>'; try {
    if (/\.xlsx$/i.test(f.name)) { await load('exceljs.min.js'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer()); let best = null; wb.worksheets.forEach(ws => { const rows = []; ws.eachRow({includeEmpty: true}, r => { const o = []; r.eachCell({includeEmpty: true}, (c, k) => { let v = c.value; if (v && typeof v === 'object' && !(v instanceof Date)) v = v.result !== undefined ? v.result : v.richText ? v.richText.map(x => x.text).join('') : v.text !== undefined ? v.text : ''; if (c.isMerged && c.master !== c) v = ''; o[k - 1] = v; }); rows.push(Array.from(o, x => x === undefined ? '' : x)); }); const n = L.readTable(rows).bars.length; if (!best || n > best.n) best = {n, rows}; }); read(best ? best.rows : []); }
    else read(L.readCSV(await f.text())); } catch (x) { go.disabled = true; res.innerHTML = `<p class="red">That file could not be read. If it is an older .xls file, save it as .xlsx first. (${esc(x.message)})</p>`; } };
  $('#paste-o', d).oninput = e => e.target.value.trim() && read(L.readCSV(e.target.value.trim()));
  d.querySelector('form').onsubmit = e => { e.preventDefault(); if (!got) return; const by = new Map(), g = cfg(), ord = g.members.slice(); got.bars.forEach(b => { if (!ord.includes(b.member)) ord.push(b.member); by.set(b.member + '|' + b.mark, b); });
    const ops = [...by.values()].map(b => { const o = S.bars.find(x => x.member === b.member && x.mark === b.mark), n = Object.assign({id: uid(), src: 'import'}, b); if (o) { const k = Object.assign({}, o); [...L.DIMS, 'sys', 'manual', 'fileLen', 'check'].forEach(z => delete k[z]); if (b.layer === 'Other') n.layer = o.layer; return put('bars', Object.assign(k, n, {id: o.id})); } return put('bars', n); });
    if ($('#gone', d) && $('#gone', d).checked) got.gone.forEach(b => ops.push(['bars', b.id, null])); ops.push(put('config', Object.assign({}, S.config[0] || BASE, {members: ord}))); dlg.close(); commit(ops); toast(by.size + ' marks imported'); location.hash = 'bbs'; };
});
async function save(name, data) {
  try { if (window.claude && claude.use) { const d = await claude.use('downloads'); if (!d) return toast('Downloads are not available in this view.'); await d.save({filename: name, data}); } else { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); } } catch (e) { toast('The file was not saved' + (e && e.message ? ': ' + e.message : '.')); }
}
const fname = s => (cfg().name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'L-FOS') + s;
ACT.excel = async (_, btn) => {
  btn.disabled = true; try {
    await load('exceljs.min.js'); const g = cfg(), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('BBS', {views: [{state: 'frozen', ySplit: 3}], pageSetup: {orientation: 'landscape', paperSize: 9, fitToPage: true, fitToHeight: 0}}), head = ['Member', 'Layer', 'Bar mark', 'Type and size', 'No. of members', 'No. in each', 'Total no.', 'Length of each bar (mm)', 'Shape code', 'Shape', ...L.DIMS, 'Weight (kg)', 'Remarks'], rev = lastRev();
    const top = w => r => { r.font = {bold: true}; r.eachCell(c => { c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FFFFD60A'}}; c.alignment = {wrapText: true, vertical: 'middle'}; c.border = {bottom: {style: 'thin'}}; }); };
    ws.addRow([g.name + ': bar bending schedule']).font = {bold: true, size: 14}; ws.addRow([basis(g) + ' In order of installation. ' + (rev ? 'Last issued: ' + rev.label + '. ' : '') + 'Printed ' + when(Date.now())]); const hr = ws.addRow(head); top()(hr); hr.height = 48;
    const cv = document.createElement('canvas'); cv.width = 276; cv.height = 138; const x = cv.getContext('2d'), pics = {};
    const pic = b => { const k = L.sysOf(b) + L.pad(b.shape); if (pics[k] !== undefined) return pics[k]; const o = lines(b, 92, 46); if (!o) return pics[k] = null; x.setTransform(3, 0, 0, 3, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, 92, 46); x.strokeStyle = '#111'; x.lineWidth = 2; x.beginPath(); o.pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.stroke(); x.font = '600 11px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; o.labels.forEach(l => { x.lineWidth = 3; x.strokeStyle = '#fff'; x.strokeText(l.k, l.x, l.y); x.fillStyle = '#111'; x.fillText(l.k, l.x, l.y); }); return pics[k] = wb.addImage({base64: cv.toDataURL('image/png'), extension: 'png'}); };
    L.sortBars(S.bars, g).forEach(b => { const c = L.cutLength(b, g), r = ws.addRow([b.member, b.layer, b.mark, L.US_SIZES.includes(+b.dia) ? L.sizeName(b.dia) : (b.type || '') + b.dia, +b.members, +b.each, null, c.len || null, b.shape + (L.sysOf(b) === 'UK' && !mixed() ? '' : ' (' + sysName(b) + ')'), '', ...L.DIMS.map(k => +b[k] || null), null, c.err || [b.check && 'To be checked against the drawing', c.note && 'Length formula not confirmed'].filter(Boolean).join('. ')]), n = r.number; r.getCell(7).value = {formula: `E${n}*F${n}`, result: L.total(b)}; r.getCell(19).value = {formula: `ROUND(G${n}*H${n}/1000*${L.MASS[b.dia] || 0},2)`, result: +L.kg(b.dia, L.total(b) * c.len).toFixed(2)}; r.height = 36; r.alignment = {vertical: 'middle'}; [8, 19].forEach(k => r.getCell(k).alignment = {vertical: 'middle', horizontal: 'right', indent: 1}); const p = pic(b); if (p !== null) ws.addImage(p, {tl: {col: 9.05, row: n - 0.95}, ext: {width: 88, height: 44}}); });
    const e = ws.rowCount; if (e > 3) { const r = ws.addRow(['Total']); r.font = {bold: true}; r.getCell(19).value = {formula: `SUM(S4:S${e})`, result: +S.bars.reduce((a, b) => a + L.kg(b.dia, L.total(b) * L.cutLength(b, g).len), 0).toFixed(2)}; }
    [18, 9, 10, 10, 10, 9, 9, 13, 10, 13, 8, 8, 8, 8, 8, 8, 8, 8, 11, 30].forEach((w, i) => ws.getColumn(i + 1).width = w);
    const q = wb.addWorksheet('Quantities'); top()(q.addRow(['Bar size', 'Bars', 'Length (m)', 'Weight (kg)', 'Still to cut (kg)', 'In stock (kg)', 'Stock ÷ demand'])); const u = util(); L.quantities(S.bars, g).forEach(z => { const y = u.find(k => k.dia === z.dia) || {}; q.addRow([L.US_SIZES.includes(z.dia) ? L.sizeName(z.dia) : z.dia, z.n, +(z.mm / 1000).toFixed(1), +z.kg.toFixed(1), +z.leftKg.toFixed(1), +(y.haveKg || 0).toFixed(1), y.ratio == null ? null : +y.ratio.toFixed(2)]); }); q.columns.forEach(c => c.width = 17);
    const k = wb.addWorksheet('Cutting plan'); top()(k.addRow(['Bar size', 'Cut from', 'Bar length (mm)', 'Bars', 'Pieces from each bar', 'Left over (mm)', 'What to do with it'])); plan().forEach(p => p.bars.forEach(b => k.addRow([L.US_SIZES.includes(p.dia) ? L.sizeName(p.dia) : p.dia, srcName(b), b.len, b.n, b.cuts.map(c => c.n + ' × ' + c.len + ' (' + c.name + ')').join(', '), b.rem, b.rem ? b.keep ? 'Keep as off-cut' : 'Scrap' : '']))); [9, 20, 15, 8, 70, 14, 18].forEach((w, i) => k.getColumn(i + 1).width = w);
    await save(fname('-BBS.xlsx'), new Blob([await wb.xlsx.writeBuffer()], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  } catch (e) { toast('The Excel file could not be made: ' + e.message); } btn.disabled = false;
};

/* ---------- cutting plan ---------- */
const srcName = b => b.src === 'offcut' ? 'Off-cut ' + (b.tag || '') : b.src === 'order' ? 'To be ordered' : 'Stock bar';
VIEW.cutting = (box, g) => {
  const P = plan(), sum = P.reduce((a, p) => { const k = L.kg(p.dia, 1), s = p.sum; a.used += s.used * k; a.scrap += s.scrap * k; a.kept += s.kept * k; a.off += s.fromOff * k; return a; }, {used: 0, scrap: 0, kept: 0, off: 0}), can = P.some(p => p.bars.some(b => b.src !== 'order'));
  box.innerHTML = `<div class="head"><h1>Cutting plan</h1><button data-act="cutrun" ${can ? '' : 'disabled'}>Record this cutting</button><button class="ghost" data-act="excel" ${P.length ? '' : 'disabled'}>Download Excel</button></div>
  <p class="dim">Off-cuts are used first. A piece left over at ${num(g.keep)} mm or longer is kept as a new off-cut; anything shorter counts as wastage.</p>
  ${P.length ? `<div class="figs"><div><b>${kgs(sum.used)}</b><small>steel to be used</small></div><div><b>${kgs(sum.off)}</b><small>made from off-cuts</small></div><div><b>${kgs(sum.kept)}</b><small>kept as new off-cuts</small></div><div><b>${sum.used ? pct(sum.scrap / sum.used) : '–'}</b><small>planned wastage, ${kgs(sum.scrap)}</small></div></div>` : `<section><p>${S.bars.length ? 'Every scheduled bar with a cutting length has been cut.' : 'Add bars to the schedule and the plan appears here.'}</p></section>`}
  ${P.map(p => `<section><div class="head"><h2>${L.sizeName(p.dia, 1)} bars</h2><span>${[p.sum.offBars && p.sum.offBars + ' off-cut' + (p.sum.offBars > 1 ? 's' : ''), p.sum.stockBars && p.sum.stockBars + ' from stock', p.sum.orderBars && `<b class="red">${p.sum.orderBars} to order</b>`].filter(Boolean).join(', ')}. Wastage ${pct(p.sum.waste)}</span></div>
  ${p.unplaced.map(u => `<p class="red">${esc(u.name)}: ${num(u.qty)} bars of ${num(u.len)} mm are longer than any bar available. Split them with a lap or coupler.</p>`).join('')}
  <div class="scroll"><table><thead><tr><th>Cut from</th><th class="n">Bars</th><th style="width:60%">Each bar</th><th class="n">Left over</th></tr></thead><tbody>${p.bars.map(b => `<tr><td class="nw">${esc(srcName(b))}<br><span class="small dim">${num(b.len)} mm</span></td><td class="n"><b>${b.n} ×</b></td><td><div class="cut">${b.cuts.flatMap(c => [...Array(c.n)].map(() => `<span style="width:${c.len / b.len * 100}%" title="${esc(c.name)}: ${num(c.len)} mm">${num(c.len)}</span>`)).join('')}${b.rem ? `<span class="${b.keep ? 'k' : 's'}" style="width:${b.rem / b.len * 100}%" title="${b.keep ? 'Keep' : 'Scrap'} ${num(b.rem)} mm">${b.keep ? num(b.rem) : ''}</span>` : ''}</div><span class="small dim">${b.cuts.map(c => `${c.n} × ${esc(c.name)}`).join(', ')}</span></td><td class="n">${b.rem ? num(b.rem) + (b.keep ? '<br><span class="small">keep</span>' : '<br><span class="small red">scrap</span>') : '0'}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}
  ${S.runs.length ? `<section><h2>Cutting recorded</h2><div class="scroll"><table><thead><tr><th>When</th><th class="n">Steel used</th><th class="n">From off-cuts</th><th class="n">Kept</th><th class="n">Wastage</th></tr></thead><tbody>${S.runs.slice().sort((a, b) => b.at - a.at).map(r => { const w = r.sizes.reduce((a, z) => { const k = L.kg(z.dia, 1); a.u += z.used * k; a.s += z.scrap * k; a.k += z.kept * k; a.o += z.fromOff * k; return a; }, {u: 0, s: 0, k: 0, o: 0}); return `<tr><td class="nw">${when(r.at)}</td><td class="n">${kgs(w.u)}</td><td class="n">${kgs(w.o)}</td><td class="n">${kgs(w.k)}</td><td class="n">${pct(w.u ? w.s / w.u : 0)} (${kgs(w.s)})</td></tr>`; }).join('')}</tbody></table></div></section>` : ''}`;
};
ACT.cutrun = () => {
  const P = plan().map(p => ({dia: p.dia, bars: p.bars.filter(b => b.src !== 'order')})).filter(p => p.bars.length), later = plan().reduce((a, p) => a + p.sum.orderBars, 0), seen = ver;
  sure(`Record this cutting?${later ? ` The ${later} bars still to be ordered stay on the plan.` : ''} Stock comes down, and new off-cuts are added.`, 'Record cutting', () => {
    if (seen !== ver) return toast('The schedule or stock changed while you were deciding. Check the new plan first.');
    const ops = [], cut = {}, off = {}, stock = S.stock.map(s => Object.assign({}, s)), run = {id: uid(), at: Date.now(), sizes: []}, use = {}; let t = 0;
    P.forEach(p => { p.bars.forEach(b => {
      b.cuts.forEach(c => { const k = cut[c.id] = cut[c.id] || {n: 0, len: c.len}; k.n += c.n * b.n; });
      if (b.src === 'offcut') use[b.id] = (use[b.id] || 0) + b.n; else { let n = b.n; stock.forEach(s => { if (n && +s.dia === p.dia && +s.len === b.len && s.qty > 0) { const k = Math.min(n, s.qty); s.qty -= k; n -= k; } }); }
      if (b.keep) { const k = p.dia + '|' + b.rem, o = off[k] = off[k] || {dia: p.dia, len: b.rem, qty: 0, from: []}; o.qty += b.n; o.from.push(srcName(b).replace('Off-cut ', '')); }
    }); run.sizes.push(Object.assign({dia: p.dia}, L.sumPlan(p.bars))); });
    S.bars.forEach(b => { const c = cut[b.id]; if (c) ops.push(put('bars', Object.assign({}, b, {cut: (+b.cut || 0) + c.n, cutLen: c.len, cutDia: b.dia}))); });
    stock.forEach(s => ops.push(put('stock', s))); S.offcuts.forEach(o => use[o.id] && ops.push(o.qty - use[o.id] > 0 ? put('offcuts', Object.assign({}, o, {qty: o.qty - use[o.id]})) : ['offcuts', o.id, null]));
    Object.values(off).forEach(o => ops.push(put('offcuts', {id: uid(), tag: nextTag(t++), dia: o.dia, len: o.len, qty: o.qty, from: [...new Set(o.from)].slice(0, 4).join(', '), at: run.at, run: run.id})));
    ops.push(put('runs', run)); commit(ops); toast('Cutting recorded. ' + (t ? t + ' off-cut lengths added.' : 'No off-cuts to keep.'));
  });
};

/* ---------- stock ---------- */
VIEW.stock = box => {
  const u = util(), max = Math.max(1, ...u.flatMap(x => [x.needKg, x.haveKg]));
  box.innerHTML = `<div class="head"><h1>Stock and off-cuts</h1><button data-act="add" data-sp="stock">Add stock</button><button class="ghost" data-act="add" data-sp="offcuts">Add off-cut</button></div>
  <section><h2>Stock against demand</h2>${u.length ? `<p class="dim small">Black is new stock, yellow is off-cuts, and the red mark is what the uncut bars need. Below 1.00 the size is short.</p><div class="scroll"><table><thead><tr><th>Size</th><th style="width:34%">Stock and demand</th><th class="n">Stock ÷ demand</th><th class="n">Demand uses</th><th class="n">In stock</th><th class="n">Needed</th><th class="n">Short by</th></tr></thead><tbody>${u.map(x => `<tr><td><b>${L.sizeName(x.dia)}</b></td><td><div class="meter"><i style="width:${x.haveKg / max * 100}%"></i><i class="o" style="left:${(x.haveKg - x.offKg) / max * 100}%;width:${x.offKg / max * 100}%"></i>${x.need ? `<u style="left:calc(${x.needKg / max * 100}% - 3px)"></u>` : ''}</div></td><td class="n ${x.ratio !== null && x.ratio < 1 ? 'red' : ''}"><b>${x.ratio === null ? '–' : num(x.ratio, 2)}</b></td><td class="n">${x.used === null ? 'No stock' : pct(x.used)}</td><td class="n">${kgs(x.haveKg)}</td><td class="n">${kgs(x.needKg)}</td><td class="n ${x.short ? 'red' : ''}">${x.short ? kgs(x.shortKg) : '–'}</td></tr>`).join('')}</tbody></table></div><p class="small dim" style="margin-top:10px">These weights compare total length only. The cutting plan shows how many whole bars are really needed.</p>` : '<p>Add the bars in your yard to compare them with the schedule.</p>'}</section>
  <div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))"><section><h2>Stockpile</h2><div class="scroll"><table><thead><tr><th>Size</th><th class="n">Length</th><th class="n">Bars</th><th class="n">Weight</th><th>Location</th></tr></thead><tbody>${S.stock.slice().sort((a, b) => a.dia - b.dia || b.len - a.len).map(s => `<tr data-act="edit" data-sp="stock" data-id="${esc(s.id)}" tabindex="0"><td><b>${L.sizeName(s.dia)}</b></td><td class="n">${num(s.len)}</td><td class="n">${num(s.qty)}</td><td class="n">${kgs(L.kg(s.dia, s.len * s.qty))}</td><td>${esc(s.note)}</td></tr>`).join('') || '<tr><td colspan="5">No stock entered yet.</td></tr>'}</tbody></table></div></section>
  <section><h2>Off-cut record</h2><div class="scroll"><table><thead><tr><th>Size</th><th>Tag</th><th class="n">Length</th><th class="n">No.</th><th>From</th></tr></thead><tbody>${freeOff().sort((a, b) => a.dia - b.dia || b.len - a.len).map(o => `<tr data-act="edit" data-sp="offcuts" data-id="${esc(o.id)}" tabindex="0"><td><b>${L.sizeName(o.dia)}</b></td><td>${esc(o.tag)}</td><td class="n">${num(o.len)}</td><td class="n">${num(o.qty)}</td><td>${esc(o.from)}</td></tr>`).join('') || '<tr><td colspan="5">No off-cuts yet. They are added when you record cutting.</td></tr>'}</tbody></table></div></section></div>`;
};

/* ---------- clashes ---------- */
const cam = {az: -0.7, el: 0.5, zoom: 1, px: 0, py: 0, pick: -1};
VIEW.clashes = (box, g) => {
  const c = clash(), cv = cover(), hard = c.list.filter(x => x.hard).length;
  box.innerHTML = `<div class="head"><h1>${hard ? num(hard) + ' clash' + (hard > 1 ? 'es' : '') + ' to resolve' : c.sets.length ? 'No clashes found' : 'Clash check'}</h1><button data-act="add" data-sp="services">Add pipe or sleeve</button><button class="ghost" data-act="add" data-sp="forms">Add concrete form</button></div>
  <p class="dim">${S.bars.length - c.skipped.length} of ${S.bars.length} bar marks and ${S.services.length} pipes or sleeves are checked. ${c.skipped.length ? `<button class="link" data-act="unplaced">See the ${c.skipped.length} not checked</button>` : ''}</p>
  <section style="padding:0"><canvas class="v3" id="v3" tabindex="0" aria-label="3D view of the bars, pipes and clashes"></canvas><div class="row" style="padding:12px 16px">${[['3D', -0.7, 0.5], ['Plan', 0, Math.PI / 2], ['Front', 0, 0], ['Side', -Math.PI / 2, 0]].map(v => `<button class="ghost" data-act="cam" data-a="${v[1]}" data-e="${v[2]}">${v[0]}</button>`).join('')}<button class="ghost" data-act="zoom" data-z="1.3" aria-label="Zoom in">+</button><button class="ghost" data-act="zoom" data-z="0.77" aria-label="Zoom out">−</button><span class="small dim">Drag to turn. Red dots are clashes, yellow dots are too close.</span></div></section>
  <section><h2>Clash list</h2><div class="scroll"><table><thead><tr><th>Bar</th><th>Meets</th><th class="n">Places</th><th>Worst case</th><th class="n">Move apart by</th><th class="n">Location X, Y, Z</th></tr></thead><tbody>${c.list.map((x, i) => `<tr data-act="look" data-i="${i}" tabindex="0"><td><b>${esc(x.an)}</b></td><td>${esc(x.bn)}</td><td class="n">${num(x.hard + x.near)}</td><td>${x.hard ? `<span class="tag red">Clash</span> ${num(-x.free)} mm overlap` : `<span class="tag y">Close</span> ${num(x.free)} mm gap`}</td><td class="n"><b>${num(x.move)} mm</b></td><td class="n">${x.at.map(v => num(v)).join(', ')}</td></tr>`).join('') || `<tr><td colspan="6">${c.sets.length > 1 ? `No bars overlap by more than ${num(g.tol)} mm, and every pipe or sleeve has ${num(g.clear)} mm clear.` : 'Give at least two bar marks a position, or one bar mark and a pipe, to check for clashes.'}</td></tr>`}</tbody></table></div></section>
  ${cv.length ? `<section><h2>Outside the form or short of cover</h2><ul class="todo">${cv.map(x => { const b = S.bars.find(z => z.id === x.bar), f = S.forms.find(z => z.id === x.form); return `<li><span><b>${esc(b.member + ' ' + b.mark)}</b> ${x.big ? `has a ${num(x.big)} mm leg, longer than ${esc(f.name)} can hold (${num(x.room)} mm)` : x.cover < 0 ? `sticks out of ${esc(f.name)} by ${num(-x.cover)} mm` : `has ${num(x.cover)} mm cover where ${num(x.need)} mm is needed`}</span><button class="link" data-act="edit" data-sp="bars" data-id="${esc(b.id)}">Edit</button></li>`; }).join('')}</ul></section>` : ''}
  <div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))"><section><h2>Pipes and sleeves</h2><div class="scroll"><table><thead><tr><th>Name</th><th>Kind</th><th class="n">Dia.</th><th class="n">From</th><th class="n">To</th></tr></thead><tbody>${S.services.map(s => `<tr data-act="edit" data-sp="services" data-id="${esc(s.id)}" tabindex="0"><td><b>${esc(s.name)}</b></td><td>${esc(s.kind)}</td><td class="n">${num(s.od)}</td><td class="n">${[s.x1, s.y1, s.z1].map(v => num(v)).join(', ')}</td><td class="n">${[s.x2, s.y2, s.z2].map(v => num(v)).join(', ')}</td></tr>`).join('') || '<tr><td colspan="5">None yet.</td></tr>'}</tbody></table></div></section><section><h2>Concrete forms</h2><div class="scroll"><table><thead><tr><th>Member</th><th class="n">Length × width × height</th><th class="n">Cover</th></tr></thead><tbody>${S.forms.map(f => `<tr data-act="edit" data-sp="forms" data-id="${esc(f.id)}" tabindex="0"><td><b>${esc(f.name)}</b></td><td class="n">${[f.L, f.W, f.H].map(v => num(v)).join(' × ')}</td><td class="n">${num(f.cover)}</td></tr>`).join('') || '<tr><td colspan="3">None yet.</td></tr>'}</tbody></table></div></section></div>`;
  view3(c);
};
function view3(c) {
  const v = $('#v3'), x = v.getContext('2d'), css = getComputedStyle(document.body), pr = devicePixelRatio || 1; let W, H;
  const tone = n => { x.fillStyle = '#000'; const p = document.createElement('i'); p.style.color = `var(${n})`; v.parentNode.append(p); const r = getComputedStyle(p).color; p.remove(); return r; }, ink = css.color, blue = tone('--blue'), red = tone('--red'), line = tone('--dim');
  const box3 = {lo: [1e12, 1e12, 1e12], hi: [-1e12, -1e12, -1e12]}, grow = p => p.forEach((q, i) => { box3.lo[i] = Math.min(box3.lo[i], q); box3.hi[i] = Math.max(box3.hi[i], q); });
  c.sets.forEach(s => s.kind === 'bar' && s.lines.forEach(l => l.forEach(grow))); const F = S.forms.map(f => ({o: [+f.x || 0, +f.y || 0, +f.z || 0], s: [+f.L || 0, +f.W || 0, +f.H || 0]})); F.forEach(f => { grow(f.o); grow(f.o.map((a, i) => a + f.s[i])); }); if (box3.lo[0] > 1e11) c.sets.forEach(s => s.lines.forEach(l => l.forEach(grow)));
  const none = box3.lo[0] > 1e11, mid = none ? [0, 0, 0] : box3.lo.map((a, i) => (a + box3.hi[i]) / 2), span = none ? 1 : Math.max(1, Math.hypot(...box3.lo.map((a, i) => box3.hi[i] - a)));
  const draw = () => {
    W = v.clientWidth; H = v.clientHeight; if (!W) return; v.width = W * pr; v.height = H * pr; x.setTransform(pr, 0, 0, pr, 0, 0); x.lineCap = 'round';
    if (none) { x.fillStyle = line; x.font = '500 16px Barlow,sans-serif'; x.textAlign = 'center'; x.fillText('Give bars a position to see them here', W / 2, H / 2); return; }
    const k = Math.min(W / span, H / span * 1.35) * 0.95 * cam.zoom, ca = Math.cos(cam.az), sa = Math.sin(cam.az), ce = Math.cos(cam.el), se = Math.sin(cam.el);
    const P = p => { const a = p[0] - mid[0], b = p[1] - mid[1], d = p[2] - mid[2], y = -a * sa + b * ca; return [W / 2 + cam.px + (a * ca + b * sa) * k, H / 2 + cam.py - (y * se + d * ce) * k]; };
    const path = ps => { x.beginPath(); ps.forEach((p, i) => { const q = P(p); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.stroke(); };
    x.strokeStyle = line; x.lineWidth = 1; x.setLineDash([5, 4]); F.forEach(f => { const q = (i, j, m) => [f.o[0] + i * f.s[0], f.o[1] + j * f.s[1], f.o[2] + m * f.s[2]]; [0, 1].forEach(m => path([q(0, 0, m), q(1, 0, m), q(1, 1, m), q(0, 1, m), q(0, 0, m)])); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(a => path([q(...a, 0), q(...a, 1)])); }); x.setLineDash([]);
    const sel = c.list[cam.pick];
    c.sets.forEach(s => { const hit = sel && (sel.a === s.id || sel.b === s.id); x.globalAlpha = sel && !hit ? 0.18 : s.kind === 'service' ? 0.6 : 1; x.strokeStyle = s.kind === 'service' ? blue : ink; x.lineWidth = Math.max(s.kind === 'service' ? 3 : 1.1, s.r * 2 * k); s.lines.forEach(path); }); x.globalAlpha = 1;
    (sel ? [sel] : c.list).forEach(l => l.pts.forEach(p => { const q = P(p.at); x.beginPath(); x.arc(q[0], q[1], 4.5, 0, 7); x.fillStyle = p.hard ? red : '#ffd60a'; x.fill(); x.lineWidth = 1; x.strokeStyle = p.hard ? '#fff' : '#161716'; x.stroke(); }));
  };
  const pt = new Map(); let gap = 0;
  v.onpointerdown = e => { v.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; };
  v.onpointermove = e => { const o = pt.get(e.pointerId); if (!o) return; if (pt.size === 1) { cam.az -= (e.clientX - o[0]) * 0.008; cam.el = Math.max(-1.571, Math.min(1.571, cam.el + (e.clientY - o[1]) * 0.008)); } pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) cam.zoom = Math.max(0.2, Math.min(40, cam.zoom * d / gap)); gap = d; } draw(); };
  v.onpointerup = v.onpointercancel = e => pt.delete(e.pointerId);
  v.onkeydown = e => { const m = {ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1]}[e.key]; if (m) { e.preventDefault(); cam.az += m[0]; cam.el = Math.max(-1.571, Math.min(1.571, cam.el + m[1])); draw(); } };
  view3.draw = draw; view3.obs && view3.obs.disconnect(); view3.obs = new ResizeObserver(draw); view3.obs.observe(v);
}
ACT.cam = d => { cam.az = +d.a; cam.el = +d.e; cam.zoom = 1; cam.pick = -1; view3.draw(); }; ACT.zoom = d => { cam.zoom = Math.max(0.2, Math.min(40, cam.zoom * +d.z)); view3.draw(); };
ACT.look = d => { cam.pick = cam.pick === +d.i ? -1 : +d.i; view3.draw(); $('#v3').scrollIntoView({block: 'center'}); };
ACT.unplaced = () => { const s = clash().skipped; show(`<h2>Not in the clash check</h2><p>These marks have no position, no cutting length, a missing dimension, or a shape code without a sketch.</p><ul class="todo">${s.slice(0, 200).map(id => { const b = S.bars.find(x => x.id === id); return `<li><span><b>${esc(b.member + ' ' + b.mark)}</b> ${!b.placed ? 'no position' : L.cutLength(b, cfg()).err ? 'no cutting length' : L.undrawn(b, cfg()).length ? 'needs dimension ' + L.undrawn(b, cfg()).join(', ') : 'shape ' + esc(b.shape) + ' has no sketch'}</span><button class="link" data-act="edit" data-sp="bars" data-id="${esc(id)}">Edit</button></li>`; }).join('')}</ul><div class="acts"><button data-act="close">Close</button></div>`); };

/* ---------- revisions ---------- */
let cmpA = '', cmpB = '';
const FN = {member: 'member', mark: 'mark', layer: 'layer', type: 'type', dia: 'bar size', members: 'no. of members', each: 'no. in each', shape: 'shape code', sys: 'shape code system', manual: 'typed length', placed: 'position', sp: 'spacing', dir: 'main direction', leg: 'leg direction', run: 'spread direction', name: 'name', L: 'length', W: 'width', H: 'height', cover: 'cover', kind: 'kind', od: 'diameter'};
VIEW.revisions = (box, g) => {
  const R = S.revs.slice().sort((a, b) => b.at - a.at); if (!R.some(r => r.id === cmpA)) cmpA = R[0] ? R[0].id : ''; if (cmpB && !R.some(r => r.id === cmpB)) cmpB = '';
  const A = cmpA && snapOf(cmpA), B = cmpB ? snapOf(cmpB) : live(), c = A && B ? L.compare(A, B, g) : null, st = stale(), val = v => v === true ? 'set' : v == null || v === '' || v === false ? 'none' : typeof v === 'number' ? num(v) : esc(v);
  const rows = (l, nm) => l.map(x => { const o = x.now || x.old; return `<tr><td><span class="tag ${x.type === 'added' ? 'y' : x.type === 'removed' ? 'red' : ''}">${x.type[0].toUpperCase() + x.type.slice(1)}</span></td><td><b>${esc(nm(o))}</b></td><td>${x.ch.map(h => `${FN[h.f] || h.f}: ${val(h.from)} to <b>${val(h.to)}</b>`).join('<br>') || (o.dia ? `${L.total(o)} no. ${size(o)}, shape ${esc(o.shape)}` : '')}</td><td class="n">${x.dkg ? (x.dkg > 0 ? '+' : '−') + kgs(Math.abs(x.dkg)) : ''}</td></tr>`; }).join('');
  const opt = (s, cur) => (cur ? `<option value="" ${s ? '' : 'selected'}>Current schedule</option>` : '') + R.map(r => `<option value="${esc(r.id)}" ${r.id === s ? 'selected' : ''}>${esc(r.label)}</option>`).join('');
  box.innerHTML = `<div class="head"><h1>Revisions</h1><button data-act="issue" ${has() ? '' : 'disabled'}>Issue a revision</button></div><p class="dim">Issuing keeps a fixed copy of every bar, concrete form, pipe and sleeve. Later changes are listed against it.</p>
  ${st.length ? `<section><h2 class="red">Already cut, then changed</h2><ul class="todo">${st.map(x => `<li><span><b>${esc(x.bar.member + ' ' + x.bar.mark)}</b> ${num(x.n)} bars cut ${x.wrong ? `at ${L.sizeName(x.bar.cutDia, 1)} × ${num(x.bar.cutLen)}, now ${L.sizeName(x.bar.dia, 1)} × ${num(x.now)}` : 'more than the schedule now needs'}</span><button class="ghost" data-act="back" data-id="${esc(x.bar.id)}">Move to off-cuts</button></li>`).join('')}</ul><p class="small dim" style="margin-top:10px">Move only bars that are still straight. They become off-cuts, and the mark goes back on the cutting plan.</p></section>` : ''}
  ${R.length ? `<section><div class="row" style="margin-bottom:14px"><label>Compare<select id="ca">${opt(cmpA)}</select></label><label>With<select id="cb">${opt(cmpB, 1)}</select></label></div>
  ${c ? `${c.review.map(r => `<p><span class="tag y">Review</span> Form <b>${esc(r.form.name)}</b> changed, but ${r.bars.length} of its bar marks did not: ${r.bars.slice(0, 12).map(b => esc(b.mark)).join(', ')}${r.bars.length > 12 ? '…' : ''}</p>`).join('')}
  ${c.bars.length + c.forms.length + c.services.length ? `<div class="scroll"><table><thead><tr><th>Change</th><th>Item</th><th>Details</th><th class="n">Weight</th></tr></thead><tbody>${rows(c.forms, o => 'Form ' + o.name)}${rows(c.bars, o => o.member + ' ' + o.mark)}${rows(c.services, o => o.name)}</tbody><tfoot><tr><td colspan="3">Net change in steel</td><td class="n">${c.dkg < 0 ? '−' : '+'}${kgs(Math.abs(c.dkg))}</td></tr></tfoot></table></div>` : '<p>Nothing differs between these two.</p>'}` : '<p class="red">The saved copy of this revision is incomplete, so it cannot be compared.</p>'}</section>
  <section><h2>Issued</h2><div class="scroll"><table><thead><tr><th>Revision</th><th>When</th><th class="n">Marks</th><th class="n">Weight</th><th>Note</th></tr></thead><tbody>${R.map(r => `<tr><td><b>${esc(r.label)}</b></td><td class="nw">${when(r.at)}</td><td class="n">${num(r.n)}</td><td class="n">${kgs(r.kg)}</td><td>${esc(r.note)}</td></tr>`).join('')}</tbody></table></div></section>` : '<section><p>No revision has been issued yet. Issue one when the schedule matches the drawings you were given.</p></section>'}`;
  if (R.length) { $('#ca').onchange = e => { cmpA = e.target.value; render(); }; $('#cb').onchange = e => { cmpB = e.target.value; render(); }; }
};
ACT.issue = () => show(`<form><h2>Issue a revision</h2><div class="grid"><label>Revision name<input name="label" id="f-rev" required value="Rev ${String.fromCharCode(65 + S.revs.length % 26)}"></label><label class="wide">Note<input name="note" id="f-note" placeholder="Drawing numbers or reason"></label></div><div class="acts"><button>Issue</button><button type="button" class="ghost" data-act="close">Cancel</button></div></form>`, d => d.querySelector('form').onsubmit = e => {
  e.preventDefault(); const f = readForm(d.querySelector('form')), id = uid(), pick = (o, k) => { const r = {id: o.id}; k.forEach(x => { if (o[x] !== undefined) r[x] = o[x]; }); return r; };
  const j = JSON.stringify({bars: S.bars.map(b => pick(b, L.BAR_F)), forms: S.forms.map(b => pick(b, L.FORM_F)), services: S.services.map(b => pick(b, L.SVC_F))}), ops = [];
  for (let i = 0; i * 60000 < j.length; i++) ops.push(put('snaps', {id: id + '-' + i, rev: id, i, json: j.slice(i * 60000, (i + 1) * 60000)}));
  ops.push(put('revs', {id, label: f.label, note: f.note || '', at: Date.now(), n: S.bars.length, kg: L.quantities(S.bars, cfg()).reduce((a, q) => a + q.kg, 0)})); dlg.close(); cmpA = id; cmpB = ''; commit(ops); toast(f.label + ' issued');
});
ACT.back = d => { const x = stale().find(z => z.bar.id === d.id); if (!x) return; const b = Object.assign({}, x.bar, {cut: x.bar.cut - x.n}); if (!b.cut) { delete b.cut; delete b.cutLen; delete b.cutDia; } commit([put('bars', b), put('offcuts', {id: uid(), tag: nextTag(0), dia: +x.bar.cutDia, len: +x.bar.cutLen, qty: x.n, from: 'Revised ' + x.bar.member + ' ' + x.bar.mark, at: Date.now()})]); toast(x.n + ' bars moved to the off-cut record'); };

/* ---------- from drawing ---------- */
const D = {pdf: null, page: 1, zoom: 1, k: 0, mode: 'pick', pts: [], notes: [], lines: [], cur: null, member: '', name: ''};
const PT = 25.4 / 72;
VIEW.drawing = box => {
  box.innerHTML = `<div class="head"><h1>Schedule from a drawing</h1><label class="btn" style="color:var(--panel)">Open PDF<input type="file" id="pdf" accept="application/pdf" hidden></label></div>
  <div class="pdf"><div><div class="row" id="tools" style="margin-bottom:10px"></div><div class="sheet"><div class="page"><canvas></canvas><svg></svg></div></div><p class="small dim" id="hint" style="margin-top:8px"></p></div><div class="side" id="side"></div></div>`;
  $('#pdf', box).onchange = e => e.target.files[0] && openPdf(e.target.files[0]);
  const svg = $('.page svg', box); svg.onclick = tap; if (D.pdf) showPage(); else { $('.sheet', box).style.display = 'none'; $('#hint').textContent = ''; $('#side').innerHTML = ''; $('.pdf', box).insertAdjacentHTML('afterbegin', '<section style="margin:0"><h2>How it works</h2><p>Open a structural drawing and set its scale. L-FOS finds bar notes such as 24T16-01-200 B1 and suggests the line each one belongs to. You check it, or tap the bar yourself, and its length is measured from the scale.</p><p>Drawings exported from CAD work best. On a scanned drawing you trace the bars by hand. The PDF stays on this device; open it again when you come back.</p></section>'); }
};
VIEW.drawing.refresh = () => D.pdf && side();
async function openPdf(f) {
  toast('Reading the drawing…'); try {
    await load('pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js'; D.pdf = await pdfjsLib.getDocument({data: await f.arrayBuffer(), isEvalSupported: false}).promise; D.name = f.name; D.page = 1; D.zoom = 1; D.k = 0; D.cur = null; main.innerHTML = ''; render();
  } catch (e) { toast('That PDF could not be opened: ' + e.message); }
}
async function showPage() {
  const my = showPage.n = (showPage.n || 0) + 1, pg = await D.pdf.getPage(D.page), vp = pg.getViewport({scale: 1}); D.vp = vp; D.lines = []; D.notes = []; D.pts = []; D.cur = null; size_(); tools(); await paint(pg);
  const [tx, op] = await Promise.all([pg.getTextContent(), pg.getOperatorList()]); if (my !== showPage.n) return;
  const T = p => vp.convertToViewportPoint(p[0], p[1]);
  D.lines = L.readLines(op.fnArray, op.argsArray, pdfjsLib.OPS).map(l => ({w: l.w, pts: l.pts.map(T)})).filter(l => l.pts.length < 60 && len2(l.pts) > 6);
  const words = tx.items.filter(i => i.str && i.str.trim()).map(i => { const [a, b, , , e, f] = i.transform, p = T([e, f]), q = T([e + a, f + b]), an = Math.atan2(q[1] - p[1], q[0] - p[0]); return {s: i.str, x: p[0], y: p[1], an, w: i.width, h: Math.hypot(a, b) || 8}; });
  const used = new Set(), join = []; /* pieces of one note that sit on the same line */
  words.forEach((w, i) => { if (used.has(i)) return; let s = w.s, end = w.w; used.add(i); for (let again = true; again;) { again = false; words.forEach((v, j) => { if (used.has(j) || Math.abs(v.an - w.an) > 0.02 || Math.abs(v.h - w.h) > 1) return; const dx = v.x - w.x, dy = v.y - w.y, al = dx * Math.cos(w.an) + dy * Math.sin(w.an), ac = -dx * Math.sin(w.an) + dy * Math.cos(w.an); if (Math.abs(ac) < w.h * 0.3 && al - end > -w.h * 0.3 && al - end < w.h * 0.8) { s += (al - end > w.h * 0.15 && !/\s$/.test(s) ? ' ' : '') + v.s; end = al + v.w; used.add(j); again = true; } }); } join.push({s, x: w.x + Math.cos(w.an) * end / 2 + Math.sin(w.an) * w.h / 2, y: w.y + Math.sin(w.an) * end / 2 - Math.cos(w.an) * w.h / 2, w: end, h: w.h}); });
  D.notes = join.map(j => { const n = L.readNote(j.s); return n && Object.assign(n, {text: j.s.trim(), x: j.x, y: j.y}); }).filter(Boolean);
  if (!D.k) { const m = join.map(j => j.s.match(/1\s*:\s*(\d{1,4})\b/)).find(m => m && +m[1] >= 5); if (m) { D.k = PT * +m[1]; D.guess = +m[1]; toast('Scale 1:' + m[1] + ' was read from the sheet. Check it against a known dimension.'); } }
  match(); tools(); side(); mark();
}
const len2 = p => p.reduce((s, q, i) => i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
/* Pair each note with the nearest line that could be a bar: heavy lines are favoured, frames and short ticks are not. */
function match() {
  const A = D.vp.width * D.vp.height; D.notes.forEach(n => { let b = null; D.lines.forEach(l => { const xs = l.pts.map(p => p[0]), ys = l.pts.map(p => p[1]), area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)), long = len2(l.pts); if (area > A * 0.5 || long < 14) return; const d = L.lineDist([n.x, n.y], l.pts); if (d > 45) return; const s = d - Math.min(l.w, 3) * 9; if (!b || s < b.s) b = {s, l}; }); n.line = b && b.l; });
}
function size_() { const p = $('.page'), w = $('.sheet').clientWidth - 2; if (!p) return; const s = Math.max(0.2, w / D.vp.width) * D.zoom; p.style.width = D.vp.width * s + 'px'; p.style.height = D.vp.height * s + 'px'; D.s = s; $('.page svg').setAttribute('viewBox', `0 0 ${D.vp.width} ${D.vp.height}`); }
async function paint(pg) { const c = $('.page canvas'), s = Math.min(D.s * (devicePixelRatio || 1), 5000 / Math.max(D.vp.width, D.vp.height)), vp = pg.getViewport({scale: s}); if (paint.job) paint.job.cancel(); c.width = vp.width; c.height = vp.height; paint.job = pg.render({canvasContext: c.getContext('2d'), viewport: vp}); try { await paint.job.promise; } catch (e) {} }
function tools() {
  const r = D.k ? D.k / PT : 0, near = [5, 10, 20, 25, 50, 75, 100, 200].find(x => Math.abs(x - r) < 0.01);
  $('#tools').innerHTML = `<label style="flex:0 1 150px">Scale<select id="scale"><option value="0">Not set</option>${[5, 10, 20, 25, 50, 75, 100, 200].map(x => `<option value="${x}" ${near === x ? 'selected' : ''}>1:${x}</option>`).join('')}${r && !near ? `<option selected value="${r}">1:${num(r, 1)}</option>` : ''}</select></label>${[['pick', 'Tap a bar'], ['trace', 'Trace'], ['spread', 'Measure spread'], ['cal', 'Set scale from a dimension']].map(m => `<button class="${D.mode === m[0] ? 'on' : 'ghost'}" data-act="mode" data-m="${m[0]}">${m[1]}</button>`).join('')}<button class="ghost" data-act="pz" data-z="1.4" aria-label="Zoom in">+</button><button class="ghost" data-act="pz" data-z="0.714" aria-label="Zoom out">−</button>${D.pdf.numPages > 1 ? `<button class="ghost" data-act="pg" data-p="-1">Previous</button><span class="small">Page ${D.page} of ${D.pdf.numPages}</span><button class="ghost" data-act="pg" data-p="1">Next</button>` : ''}`;
  $('#scale').onchange = e => { D.k = PT * e.target.value; D.guess = 0; if (D.cur) measure(D.cur.raw); side(); mark(); };
  $('#hint').textContent = {pick: 'Tap a bar line on the drawing to measure it.', trace: 'Tap each corner of the bar, then press Finish.', spread: 'Tap the first and last bar of the spread to count the bars from the spacing.', cal: 'Tap both ends of a dimension you know, then type its length.'}[D.mode];
}
ACT.mode = d => { D.mode = d.m; D.pts = []; tools(); side(); mark(); };
ACT.pz = async d => { const sh = $('.sheet'), old = D.zoom, cx = (sh.scrollLeft + sh.clientWidth / 2) / D.zoom, cy = (sh.scrollTop + sh.clientHeight / 2) / D.zoom; D.zoom = Math.max(1, Math.min(8, D.zoom * d.z)); if (old === D.zoom) return; size_(); sh.scrollLeft = cx * D.zoom - sh.clientWidth / 2; sh.scrollTop = cy * D.zoom - sh.clientHeight / 2; mark(); paint(await D.pdf.getPage(D.page)); };
ACT.pg = d => { const n = D.page + +d.p; if (n >= 1 && n <= D.pdf.numPages) { D.page = n; D.k = 0; showPage(); } };
function mark() {
  const s = $('.page svg'); if (!s) return; const u = 1 / (D.s || 1), pl = (p, c, w, o) => `<polyline points="${p.map(q => q.map(x => x.toFixed(2)).join()).join(' ')}" fill="none" stroke="${c}" stroke-width="${w * u}" stroke-opacity="${o || 1}" stroke-linejoin="round"/>`;
  s.innerHTML = D.notes.map((n, i) => `<circle cx="${n.x}" cy="${n.y}" r="${11 * u}" fill="#ffd60a" fill-opacity="${n.done ? .1 : .3}" stroke="#161716" stroke-width="${u}" data-note="${i}"/>`).join('') + (D.cur ? pl(D.cur.raw, '#d5121b', 6, .75) : '') + (D.pts.length ? pl(D.pts, '#0b57a4', 3) + D.pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${5 * u}" fill="#0b57a4"/>`).join('') : '');
}
function measure(raw) { D.cur = Object.assign({}, D.cur, {raw}, {r: D.k ? L.recognise(raw, D.k, cfg().sys) : null}); }
function tap(e) {
  const b = e.currentTarget.getBoundingClientRect(), p = [(e.clientX - b.left) / D.s, (e.clientY - b.top) / D.s];
  if (D.mode === 'pick') { const n = e.target.dataset.note; if (n !== undefined) return pickNote(+n); let m = null; D.lines.forEach(l => { const d = L.lineDist(p, l.pts); if (!m || d < m.d) m = {d, l}; }); if (!m || m.d > 14 / D.s) return toast(D.lines.length ? 'No line there. Zoom in, or use Trace.' : 'This page has no CAD lines, so use Trace.'); measure(m.l.pts); return side(), mark(); }
  let q = p, best = 10 / D.s; D.lines.forEach(l => l.pts.forEach(v => { const d = Math.hypot(v[0] - p[0], v[1] - p[1]); if (d < best) { best = d; q = v; } })); D.pts.push(q);
  if (D.mode === 'cal' && D.pts.length === 2) { const d = len2(D.pts); if (d < 1) { D.pts = []; return mark(); } mark(); return ask('What is this length in millimetres?', '', v => { const n = parseFloat(v.replace(/,/g, '')); D.pts = []; if (n > 0) { D.k = n / d; D.guess = 0; D.mode = 'pick'; if (D.cur) measure(D.cur.raw); toast('Scale set to 1:' + num(D.k / PT, 1)); } tools(); side(); mark(); }); }
  if (D.mode === 'spread' && D.pts.length === 2) { if (!D.k) toast('Set the scale first.'); else { const w = len2(D.pts) * D.k, sp = +($('#f-dsp') || {}).value || (D.cur && D.cur.n && D.cur.n.sp) || 0; if (!sp) toast('Spread is ' + num(w) + ' mm. Type a spacing to count the bars.'); else { const n = Math.floor(w / sp + 0.02) + 1; D.cur = Object.assign({raw: []}, D.cur); D.cur.n = Object.assign({}, D.cur.n, formVals(), {n, sp}); toast(num(w) + ' mm at ' + sp + ' centres is ' + n + ' bars'); D.mode = 'pick'; } } D.pts = []; tools(); }
  side(); mark();
}
const formVals = () => { const f = $('#take'); if (!f) return {}; const o = readForm(f); return {type: o.dtype, dia: o.ddia, mark: o.dmark || '', sp: o.dsp || 0, n: o.dn || 0, layer: o.dlayer}; };
function pickNote(i) { const n = D.notes[i]; D.cur = {raw: [], n: Object.assign({}, n), i}; if (n.line) measure(n.line.pts); D.mode = 'pick'; tools(); side(); mark(); }
ACT.note = d => pickNote(+d.i); ACT.finish = () => { if (D.pts.length < 2) return toast('Tap at least two points.'); measure(D.pts.slice()); D.pts = []; D.mode = 'pick'; tools(); side(); mark(); };
function side() {
  const el = $('#side'); if (!el) return; if ($('#dmember')) D.member = $('#dmember').value; const c = D.cur, r = c && c.r, n = (c && c.n) || {}, g = cfg(), b = r && Object.assign({}, r, {dia: n.dia || 12, type: n.type || g.type}), cl = b && L.cutLength(b, g), todo = D.notes.filter(x => !x.done && x.line).length;
  el.innerHTML = `${D.k ? '' : '<section><p class="red" style="margin:0">Set the drawing scale first. Lengths cannot be measured without it.</p></section>'}
  <section><label>Member these bars belong to<input id="dmember" list="dm" value="${esc(D.member)}" placeholder="Such as Slab S1"></label><datalist id="dm">${mems().map(m => `<option value="${esc(m)}">`).join('')}</datalist></section>
  ${D.mode === 'trace' ? '<section><button data-act="finish">Finish tracing</button></section>' : ''}
  ${c ? `<section><h2>${n.text ? esc(n.text) : 'Measured bar'}</h2>${r ? `<p>Shape ${r.shape}, ${L.DIMS.filter(k => r[k]).map(k => k + ' ' + num(r[k])).join(', ') || num(r.sum) + ' mm along the line'}<br>${cl.err ? `<span class="red">${esc(r.ask ? 'Add the hook length C after saving' : cl.err)}</span>` : `<b>Cutting length ${num(cl.len)} mm</b>`}</p>` : c.raw.length ? '' : '<p>No line was matched. Tap the bar on the drawing.</p>'}
  <form id="take"><div class="grid" style="grid-template-columns:1fr 1fr">${[['dtype', 'Type', 'text'], ['ddia', 'Size', sizes], ['dmark', 'Bar mark', 'text'], ['dn', 'No. of bars', 'int'], ['dsp', 'Spacing', 'num'], ['dlayer', 'Layer', g.order]].map(f => field(f, {dtype: n.type || g.type, ddia: n.dia || 12, dmark: n.mark, dn: n.n || '', dsp: n.sp || '', dlayer: n.layer || 'Other'}[f[0]])).join('')}</div><div class="acts"><button ${r ? '' : 'disabled'}>Add to schedule</button></div></form></section>` : ''}
  <section><h2>${D.notes.length ? num(D.notes.length) + ' bar notes found' : 'No bar notes found'}</h2>${D.notes.length ? `<div class="notes">${D.notes.map((x, i) => `<div class="note"><button class="ghost" data-act="note" data-i="${i}">${esc(x.text)}</button><span class="small">${x.done ? 'Added' : x.line ? D.k ? num(L.recognise(x.line.pts, D.k).sum) + ' mm' : 'Line' : 'No line'}</span></div>`).join('')}</div><div class="acts"><button class="ghost" data-act="allnotes" ${todo && D.k ? '' : 'disabled'}>Add all ${todo} matched</button></div><p class="small dim" style="margin:10px 0 0">They are added with a Check label until you confirm them.</p>` : '<p>Tap or trace the bars and type their details.</p>'}</section>`;
  const f = $('#take'); if (f) f.onsubmit = e => { e.preventDefault(); D.member = $('#dmember').value.trim(); if (!D.member) return toast('Type the member name first.'); const v = formVals(); if (!v.n) return toast('Type the number of bars, or measure the spread.'); addBars([[Object.assign({}, v), D.cur.r]], false); if (D.cur.i !== undefined) D.notes[D.cur.i].done = true; D.cur = null; side(); mark(); };
}
function addBars(list, check) {
  const used = new Set(S.bars.filter(b => b.member === D.member).map(b => b.mark)), g = cfg(), ops = []; let auto = 1, dup = 0;
  list.forEach(([n, r]) => { let m = n.mark; if (m && used.has(m)) { dup++; let k = 2; while (used.has(m + '/' + k)) k++; m += '/' + k; } if (!m) { while (used.has('D' + auto)) auto++; m = 'D' + auto; } used.add(m); const b = {id: uid(), src: 'drawing', member: D.member, mark: m, layer: n.layer || 'Other', type: n.type || g.type, dia: +n.dia, members: 1, each: n.n || 0, shape: r.shape, sp: n.sp || 0}; [...L.DIMS, 'sys', 'manual'].forEach(k => { if (r[k]) b[k] = r[k]; }); if (check || !b.each) b.check = true; ops.push(put('bars', b)); });
  if (!g.members.includes(D.member)) ops.push(put('config', Object.assign({}, S.config[0] || BASE, {members: [...g.members, D.member]}))); commit(ops); toast(list.length + (list.length > 1 ? ' marks' : ' mark') + ' added to the schedule' + (dup ? '. ' + dup + ' repeated a mark already there and were given a suffix' : ''));
}
ACT.allnotes = () => { D.member = $('#dmember').value.trim(); if (!D.member) return toast('Type the member name first.'); const l = D.notes.filter(n => !n.done && n.line); l.forEach(n => n.done = true); addBars(l.map(n => [n, L.recognise(n.line.pts, D.k, cfg().sys)]), true); D.cur = null; side(); mark(); };

/* ---------- setup ---------- */
ACT.signout = () => signOutNow();
let libSys = '';
ACT.lib = d => { libSys = d.y; render(); };
VIEW.setup = (box, g) => {
  const y = libSys || g.sys, codes = codesOf(y);
  box.innerHTML = `<div class="head"><h1>Setup</h1></div><section><h2>Rules</h2><form id="rules"><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">
  <label>Shape codes for new bars<select id="s-sys" name="sys">${Object.keys(L.SYSTEMS).map(y => `<option value="${y}" ${g.sys === y ? 'selected' : ''}>${esc(L.SYSTEMS[y].name)}</option>`).join('')}</select></label>
  <label>UK edition<select id="s-std" name="std"><option value="2020" ${g.std === '2020' ? 'selected' : ''}>BS 8666:2020</option><option value="2005" ${g.std === '2005' ? 'selected' : ''}>BS 8666:2005</option></select></label>
  ${[['round', 'Round cutting lengths up to (mm)'], ['orderLen', 'Standard bar length (mm)'], ['keep', 'Shortest off-cut worth keeping (mm)'], ['kerf', 'Lost at each saw cut (mm)'], ['tol', 'Overlap allowed before a clash (mm)'], ['clear', 'Clear gap around pipes and sleeves (mm)']].map(f => `<label>${f[1]}<input id="s-${f[0]}" name="${f[0]}" type="number" min="0" step="any" required value="${esc(g[f[0]])}"></label>`).join('')}<label>Usual bar type letter<input id="s-type" name="type" value="${esc(g.type)}"></label>
  <label class="wide">Order of installation, first to last<input id="s-order" name="order" value="${esc(g.order.join(', '))}"></label><label class="wide">Order of members, first to last<input id="s-members" name="members" value="${esc(mems().join(', '))}"></label></div><p class="small dim">Bars already in the schedule keep the shape code system they were made in.</p><div class="acts"><button>Save rules</button></div></form></section>
  <section><div class="head"><h2>Shape library</h2><button class="ghost" data-act="shape" data-y="${y}">Add or replace a code</button></div><div class="acts" style="margin:0 0 12px">${Object.keys(L.SYSTEMS).map(k => `<button class="${k === y ? '' : 'ghost'}" data-act="lib" data-y="${k}">${esc(L.SYSTEMS[k].name)}</button>`).join('')}</div>${y === 'US' ? '<p class="small">B to F are the legs and H is the height of a slope, all in mm. In the formulas, n, m and h are standard 90, 135 and 180 degree hooks and b is the length lost at a right angle.</p>' : y === 'ZA' ? '<p class="small">In the formulas, n is a 90 degree end and h a hooked end, from the bar size.</p>' : ''}<p class="dim small">Codes without a sketch still get a cutting length. Add their sketch from your own copy of the standard.</p><div class="scroll"><table><thead><tr><th>Code</th><th>Shape</th><th>Cutting length</th></tr></thead><tbody>${codes.map(c => { const s = L.shapeOf(c, g, y); return `<tr data-act="shape" data-y="${y}" data-c="${esc(c)}" tabindex="0"><td><b>${esc(c)}</b>${s.own ? ' <span class="tag">Yours</span>' : ''}</td><td>${sketch({shape: c, sys: y})}</td><td>${s.f ? esc(s.f) : 'Typed for each bar'}${s.note ? ' <span class="tag y">Not confirmed</span>' : ''}</td></tr>`; }).join('')}</tbody></table></div></section>
  <section><h2>Project file</h2><p>Download a full copy of this project, or load one back.</p><div class="acts"><button class="ghost" data-act="backup">Download backup</button><label class="btn ghost" style="color:var(--ink)">Load backup<input type="file" id="restore" accept=".json" hidden></label><button class="link red" data-act="clear">Clear this project</button></div></section>${cloud ? `<section><h2>Account</h2><p>Signed in as <b>${esc((LfosCloud.session() || {}).email)}</b>. Your project opens on any computer where you sign in.</p><button class="ghost" data-act="signout">Sign out</button></section>` : ''}`;
  $('#rules').onsubmit = e => { e.preventDefault(); const o = {}; $$('input,select', e.target).forEach(i => o[i.name] = i.type === 'number' ? +i.value : i.value.trim()); ['order', 'members'].forEach(k => o[k] = [...new Set(o[k].split(',').map(x => x.trim()).filter(Boolean))]); if (!o.order.length) o.order = L.ORDER; setCfg(o); toast('Rules saved'); };
  $('#restore').onchange = async e => { try { const o = JSON.parse(await e.target.files[0].text()); if (!COLS.some(c => Array.isArray(o[c]) && o[c].length)) throw Error('it is not an L-FOS backup'); const ops = []; COLS.forEach(c => { const n = (Array.isArray(o[c]) ? o[c] : []).filter(r => r && /^[\w-]+$/.test(r.id)); S[c].forEach(r => n.some(x => x.id === r.id) || ops.push([c, r.id, null])); n.forEach(r => ops.push(put(c, r))); }); sure('Replace everything in this project with the backup?', 'Replace', () => { commit(ops); toast('Backup loaded'); }); } catch (x) { toast('That file was not loaded: ' + x.message); } };
};
ACT.shape = d => { const g = cfg(), y = d.y || 'UK', s = d.c ? L.shapeOf(d.c, g, y) : {code: '', f: '', path: ''}; show(`<form><h2>${esc(L.SYSTEMS[y].short)}: ${d.c ? 'shape ' + esc(d.c) : 'new shape code'}</h2><div id="pic"></div><div class="grid" style="grid-template-columns:1fr 1fr;margin-top:12px"><label>Code<input id="sh-code" required maxlength="8" value="${esc(s.code)}"></label><label>Cutting length formula<input id="sh-f" value="${esc(s.f)}" placeholder="A+B+C-r-2d"></label><label class="wide">Sketch: legs with the turn between them<input id="sh-path" value="${esc(s.path)}" placeholder="A 90 *B 90 C"></label></div><p class="small dim" style="margin-top:8px">In the formula, d is the bar size and r the bend radius. In the sketch, turns are in degrees, minus turns the other way, and * marks the main leg.</p><p id="calc" class="red small"></p><div class="acts"><button>Save</button><button type="button" class="ghost" data-act="close">Cancel</button>${s.own ? '<button type="button" class="link red r" id="del">Remove my version</button>' : ''}</div></form>`, m => {
  const v = () => ({code: L.pad($('#sh-code').value), f: $('#sh-f').value.trim(), path: $('#sh-path').value.trim()});
  const bad = () => { const o = v(); if (o.f) try { L.parse(o.f); } catch (e) { return e.message; } if (o.path && !o.path.split(/\s+/).every(t => /^(\*?[A-FH]|[nmh]|-?~[A-FHr]|\*?O[A-F]|-?s(:[A-FH]{2})?|-?\d+(\.\d+)?)$/.test(t))) return 'The sketch can hold only letters A to F, * and turns in degrees.'; if (!/^[\w-]+$/.test(o.code)) return 'Use letters and numbers for the code.'; return ''; };
  const pic = () => { const e = bad(); $('#calc').textContent = e; if (e) return; const o = v(); if (!o.path) return $('#pic').innerHTML = ''; const ln = L.outline(Object.assign(demo(y, o.code), {dia: 0, shape: 'x'}), {shapes: {x: o}}); if (ln) { const xs = ln.pts.map(p => p[0]), ys = ln.pts.map(p => -p[1]); $('#pic').innerHTML = `<svg class="big" viewBox="${Math.min(...xs) - 40} ${Math.min(...ys) - 30} ${Math.max(...xs) - Math.min(...xs) + 80} ${Math.max(...ys) - Math.min(...ys) + 60}"><path d="M${ln.pts.map(p => p[0] + ' ' + -p[1]).join('L')}"/>${ln.labels.map(l => `<text x="${l.x}" y="${-l.y}">${l.k}</text>`).join('')}</svg>`; } };
  m.querySelector('form').oninput = pic; pic(); m.querySelector('form').onsubmit = e => { e.preventDefault(); const x = bad(); if (x) return; const o = v(); dlg.close(); setCfg({shapes: Object.assign({}, g.shapes, {[L.ownKey(o.code, y)]: {f: o.f, path: o.path}})}); };
  if (s.own) $('#del', m).onclick = () => { const n = Object.assign({}, g.shapes); delete n[L.ownKey(d.c, y)]; dlg.close(); setCfg({shapes: n}); };
}); };
ACT.backup = () => save(fname('-backup.json'), new Blob([JSON.stringify(S)], {type: 'application/json'}));
ACT.clear = () => sure('Clear every bar, stock record, off-cut and revision in this project? Download a backup first if you may need it.', 'Clear the project', () => { commit(COLS.flatMap(c => S[c].map(r => [c, r.id, null]))); location.hash = 'overview'; toast('Project cleared. Undo brings it back while this page is open.'); });

/* ---------- example project ---------- */
ACT.example = () => {
  const b = (id, member, layer, mark, dia, members, each, shape, d, p) => put('bars', Object.assign({id: 'ex' + id, member, layer, mark, type: 'T', dia, members, each, shape}, d, p ? Object.assign({placed: true}, p) : {})), S1 = 'Slab S1', B1 = 'Beam B1', C1 = 'Column C1';
  commit([put('config', Object.assign({}, BASE, {name: 'Example: Level 1 slab and beam', members: [S1, B1, C1]})),
    put('forms', {id: 'exf1', name: S1, L: 6000, W: 4000, H: 200, cover: 25, x: 0, y: 0, z: 0}), put('forms', {id: 'exf2', name: B1, L: 6000, W: 300, H: 500, cover: 30, x: 0, y: 4000, z: -300}),
    b(1, S1, 'B1', '01', 16, 1, 20, '00', {A: 5900}, {x: 50, y: 100, z: 33, dir: '+X', leg: '+Z', run: '+Y', sp: 200}), b(2, S1, 'B2', '02', 12, 1, 30, '00', {A: 3900}, {x: 100, y: 50, z: 47, dir: '+Y', leg: '+Z', run: '+X', sp: 200}),
    b(3, S1, 'T2', '03', 12, 1, 30, '21', {A: 120, B: 3900, C: 120}, {x: 100, y: 56, z: 157, dir: '+Y', leg: '-Z', run: '+X', sp: 200}), b(4, S1, 'T1', '04', 12, 1, 20, '21', {A: 120, B: 5900, C: 120}, {x: 56, y: 100, z: 169, dir: '+X', leg: '-Z', run: '+Y', sp: 200}),
    b(5, B1, 'B1', '05', 25, 1, 4, '21', {A: 300, B: 5920, C: 300}, {x: 52, y: 4060, z: -240, dir: '+X', leg: '+Z', run: '+Y', sp: 60}), b(6, B1, 'Link', '06', 10, 1, 30, '51', {A: 440, B: 240, C: 120}), b(7, B1, 'T1', '07', 20, 1, 2, '00', {A: 5900}, {x: 50, y: 4060, z: 150, dir: '+X', leg: '-Z', run: '+Y', sp: 180}),
    b(8, C1, 'V', '08', 20, 6, 8, '26', {A: 2900, B: 300, C: 850, D: 50}), b(9, C1, 'Link', '09', 8, 6, 18, '51', {A: 250, B: 250, C: 100}),
    put('services', {id: 'exs1', name: 'Soil pipe sleeve SP1', kind: 'Sleeve', od: 160, x1: 1500, y1: 1200, z1: -100, x2: 1500, y2: 1200, z2: 300}), put('services', {id: 'exs2', name: 'Conduit CD1', kind: 'Conduit', od: 25, x1: 600, y1: 1000, z1: 100, x2: 600, y2: 3500, z2: 100}),
    ...[[8, 60], [10, 20], [12, 50], [16, 6], [20, 24], [25, 4]].map(([d, q]) => put('stock', {id: 'exk' + d, dia: d, len: 12000, qty: q, note: 'Yard A'})),
    ...[[12, 4100, 3], [16, 6050, 2], [10, 1650, 4], [20, 4300, 2]].map(([d, l, q], i) => put('offcuts', {id: 'exo' + i, tag: 'OC-00' + (i + 1), dia: d, len: l, qty: q, from: 'Earlier job', at: Date.now()}))]);
};

/* ---------- keep an open form across an app update ---------- */
const hot = window.claude && claude.hot; if (hot && hot.snapshot) hot.snapshot(() => openForm ? {sp: openForm.sp, id: openForm.id, v: readForm(dlg)} : {});
const boot = d => { draft = d && d.sp ? d : null; render(); open(); }; hot && hot.ready ? hot.ready(boot) : boot((hot && hot.data) || null);
}
