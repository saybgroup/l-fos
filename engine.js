/* L-FOS calculation engine. No page code in here, so it can be tested on its own.
   All lengths are in millimetres and all masses in kilograms. */
(function (root) {
'use strict';

const SIZES = [6, 8, 10, 12, 16, 20, 25, 32, 40, 50];
const MASS = {6: 0.222, 8: 0.395, 10: 0.616, 12: 0.888, 16: 1.579, 20: 2.466, 25: 3.854, 32: 6.313, 40: 9.864, 50: 15.413};
/* Minimum scheduling radius for each bar size (BS 8666, table 2). */
const RADIUS = {6: 12, 8: 16, 10: 20, 12: 24, 16: 32, 20: 70, 25: 87, 32: 112, 40: 140, 50: 175};
/* US bars #3 to #18, kept by their real diameter in mm so they never mix with metric sizes (ASTM A615). */
const US_BARS = {9.5: ['#3', 0.560], 12.7: ['#4', 0.994], 15.9: ['#5', 1.552], 19.1: ['#6', 2.235], 22.2: ['#7', 3.042], 25.4: ['#8', 3.973], 28.7: ['#9', 5.060], 32.3: ['#10', 6.404], 35.8: ['#11', 7.907], 43: ['#14', 11.38], 57.3: ['#18', 20.24]};
const US_SIZES = Object.keys(US_BARS).map(Number).sort((a, b) => a - b);
US_SIZES.forEach(d => MASS[d] = US_BARS[d][1]);
const sizeName = (d, unit) => US_BARS[d] ? US_BARS[d][0] : d + (unit ? ' mm' : '');
const DIMS = ['A', 'B', 'C', 'D', 'E', 'F', 'H', 'R'];
const ORDER = ['B1', 'B2', 'B3', 'B4', 'Starter', 'V', 'H', 'Link', 'Chair', 'T4', 'T3', 'T2', 'T1', 'Other'];

/* Shape library. f = length formula; f05 = the 2005 edition's formula where it differs.
   path = how to draw the bar: leg letters with the turn (degrees) between them. '*' marks the main leg,
   's' is the slope given by the offset D over the sloping leg B ('s:CA' uses C over A instead), '~B' is a half circle
   of outside diameter B ('~r' uses the smallest bend radius, '-~r' turns the other way), 'n', 'm' and 'h' are the tails of 90, 135 and 180 degree hooks, 'OA' is a full circle. A path that ends in a turn is a closed link.
   A code with no path has a length formula but no sketch yet. */
const SHAPES = {
  '00': {f: 'A', path: '*A'},
  '01': {f: 'A', path: '*A'},
  '11': {f: 'A+B-0.5r-d', path: '*A 90 B'},
  '12': {f: 'A+B-0.43R-1.2d', path: '*A 90 B', use: 'ABR'},
  '13': {f: 'A+0.57B+C-1.6d', path: '*A ~B C'},
  '14': {f: 'A+C', f05: 'A+C-4d', path: '*C 180 -s:BA A'},
  '15': {f: 'A+C', path: 'A s:BA *C'},
  '21': {f: 'A+B+C-r-2d', path: 'A 90 *B 90 C'},
  '22': {f: 'A+B+0.57C+D-0.5r-2.6d', f05: 'A+B+C+D-1.5r-3d', path: 'A 90 *B ~C D'},
  '23': {f: 'A+B+C-r-2d', path: 'A 90 *B -90 C'},
  '24': {f: 'A+B+C', path: '*A s B -s 90 C', use: 'ABCD'},
  '25': {f: 'A+B+E', path: 'A s:CA *E s:DB B'},
  '26': {f: 'A+B+C', path: '*A s B -s C', use: 'ABCD'},
  '27': {f: 'A+B+C-0.5r-d', path: 'A -s:DA *B -90 C'},
  '28': {f: 'A+B+C-0.5r-d', path: 'A -s:DA *B 90 C'},
  '29': {f: 'A+B+C', f05: 'A+B+C-r-2d', path: '*A 180 -s B s C', use: 'ABCD'},
  '31': {f: 'A+B+C+D-1.5r-3d', path: 'A 90 B 90 *C 90 D'},
  '32': {f: 'A+B+C+D-1.5r-3d', path: 'A 90 B 90 *C -90 D'},
  '33': {f: '2A+1.7B+2C-4d', path: '*A ~B A ~B'},
  '34': {f: 'A+B+C+E-0.5r-d', path: 'A s B -s *C -90 E', use: 'ABCDE'},
  '35': {f: 'A+B+C+E-0.5r-d', path: 'A s B -s *C 90 E', use: 'ABCDE'},
  '36': {f: 'A+B+C+D-r-2d', path: 'D 90 C 90 *B s:EA A'},
  '41': {f: 'A+B+C+D+E-2r-4d', path: 'A 90 B 90 *C 90 D 90 E'},
  '44': {f: 'A+B+C+D+E-2r-4d', path: 'A -90 B 90 *C 90 D -90 E'},
  '46': {f: 'A+2B+C+E', path: 'A s B -s *C -s B s E', use: 'ABCDE'},
  '47': {f: '2A+B+2C+2q-3r-6d', f05: '2A+B+2C+1.5r-3d', path: 'C ~r A 90 *B 90 A ~r C'},
  '48': {f: '2A+B+2C-r-2d', f05: '', path: 'C 135 A 90 *B 90 A 135 C'},
  '51': {f: '2A+2B+2C-2.5r-5d', path: '*A 90 B 90 A 90 B'},
  '52': {f: '2A+2B+2C-1.5r-3d', f05: '', path: 'C 135 B 90 A 90 *B 90 A 135 C'},
  '56': {f: 'A+B+C+D+2E-1.5r-3d', f05: 'A+B+C+D+2E-2.5r-5d', path: '*A 180 -s:BD D s:BD C 90 B 90'},
  '63': {f: '2A+3B+2C-3r-6d', path: '*B 90 A 90 B 90 A 90'},
  '64': {f: 'A+B+C+2D+E+F-3r-6d', path: 'A 90 B 90 *C 90 D 90 E 90 D 90 F'},
  '67': {f: 'A'},
  '75': {f: 'pi(A-d)+B+25', f05: 'pi(A-d)+B', path: '*OA'},
  '77': {f: 'C*pi*(A-d)', use: 'ABC'},
  '98': {f: 'A+2B+C+D-2r-4d'},
  '99': {f: ''}
};

/* South African chart. The chart gives dimensions but no lengths, so these follow the bar's geometry with the end
   allowances n (90 degree end) and h (hook) from a South African supplier's SANS 282 table. ok = agrees with a
   published South African schedule; every other code is marked as not confirmed. */
const ZA = {
  '20': {f: 'A', path: '*A', ok: 1},
  '32': {f: 'A+h', path: '*A ~r h'},
  '33': {f: 'A+2h', path: 'h ~r *A ~r h'},
  '34': {f: 'A+n', path: '*A 90 n', ok: 1},
  '35': {f: 'A+2n', path: 'n 90 *A 90 n'},
  '37': {f: 'A+B-0.5r-d', path: 'A 90 *B', ok: 1},
  '38': {f: 'A+B+C-r-2d', path: 'A 90 *B 90 C', ok: 1},
  '39': {f: 'A+0.57B+C-1.6d', path: '*A ~B C', ok: 1},
  '41': {f: 'A+B+C', path: '*A s B -s C', use: 'ABCD'},
  '42': {f: 'A+B+C+n', path: 'A s B -s *C -90 n', use: 'ABCD'},
  '43': {f: 'A+2B+C+E', path: 'A -s B s *C s B -s E', use: 'ABCDE'},
  '45': {f: 'A+B+C-0.5r-d', path: 'A -s:DA *B -90 C'},
  '48': {f: 'A+B+C', path: '*A s B -s 90 C', use: 'ABCD'},
  '49': {f: 'A+B+C', path: 'A s:DA *C s:EB B'},
  '51': {f: 'A+B-0.43R-1.2d', path: 'A 90 *B', use: 'ABR'},
  '52': {f: 'A+B+C+D-1.5r-3d', path: 'A 90 B 90 *C 90 D'},
  '53': {f: 'A+B+C+D+E-2r-4d', path: 'A -90 B 90 *C 90 D -90 E'},
  '54': {f: 'A+B+C-r-2d', path: 'A 90 *B -90 C'},
  '55': {f: 'A+B+C+D+E-2r-4d', path: 'A 90 B 90 *C 90 D 90 E', ok: 1},
  '60': {f: '2A+2B-1.5r-3d+2n', path: 'n 90 B 90 A 90 *B 90 A 90 n'},
  '62': {f: 'A+C', path: '*C s:BA A', ok: 1},
  '65': {f: 'A', use: 'AR'},
  '72': {f: '2A+B-r-2d+2h', path: 'h ~r A 90 *B 90 A ~r h'},
  '73': {f: '2A+B+E-1.5r-3d+n', path: 'E 90 A 90 *B 90 A 90 n'},
  '74': {f: '2A+3B-2r-4d+2n', path: 'n 90 B 90 A 90 *B 90 A 90 B 90 n'},
  '75': {f: 'A+B+C+2D+E-2.5r-5d+n', path: 'A 90 B 90 *C 90 D 90 E 90 D 90 n'},
  '81': {f: ''},
  '83': {f: 'A+2B+C+D-2r-4d'},
  '85': {f: 'A+B+0.57C+D-0.5r-2.6d', path: 'A 90 *B ~C D'},
  '86': {f: 'C/B*pi*(A+d)'},
  '99': {f: ''}
};
/* US typical bend shapes. Dimensions are out to out. b = length lost at a 90 degree bend; n, m, h = length added by a
   standard 90, 135 or 180 degree hook. A and G on the chart are those hooks, so they are not typed. */
const US = {
  'Straight': {f: 'B', path: '*B', ok: 1},
  '101': {f: 'B+2h', path: 'h ~r *B ~r h'},
  '102': {f: 'B+2n', path: 'n 90 *B 90 n'},
  '103': {f: 'B+C+D+E+F+2h', path: 'h -~r B -s:HC C s:HC *D s:HE E -s:HE F -~r h'},
  '104': {f: 'B+C+D+E+F+2n', path: 'n -90 B -s:HC C s:HC *D s:HE E -s:HE F -90 n'},
  '105': {f: 'B+C+D+2h', path: 'h -~r B -s:HC C s:HC *D ~r h'},
  '106': {f: 'B+C+D+2n', path: 'n -90 B -s:HC C s:HC *D 90 n'},
  '107': {f: 'C+D+E+2h', path: 'h -~r C s:HC *D s:HE E -~r h'},
  '108': {f: 'B+2n', path: 'n 90 *B -90 n'},
  '109': {f: 'B'}, '110': {f: 'B+C+D'}, '111': {f: 'B+C+D+h'},
  '112': {f: 'B+C+D+h-b', path: 'h -~r B -90 *C -s:HD D'},
  '113': {f: 'B+C+D+h'},
  '114': {f: 'B+C+D+E+F', path: 'B 90 -s:HC C s:HC *D s:HE E 90 -s:HE F'},
  '115': {f: ''},
  '116': {f: 'B+C+D+n-b', path: 'n -90 B -90 *C -s:HD D'},
  '117': {f: 'B+C+D-2b', path: 'B 90 *C 90 D'},
  '118': {f: 'B+C+h-b', path: 'h ~r *B -90 C'},
  '119': {f: 'B+C+D', path: 'B s:HB *C -s:HD D'},
  '120': {f: 'B+C+D-2b', path: 'B 90 *C -90 D'},
  '121': {f: 'B+C+D+h-2b', path: 'h ~r B 90 *C 180 -s:HD D'},
  '122': {f: 'B+C+D+E+F+2h', path: 'h -~r B -s:HC C s:HC *D s:HE E -s:HE F -~r h'},
  '123': {f: 'B+C+D+E+F+2n', path: 'n -90 B -s:HC C s:HC *D s:HE E -s:HE F -90 n'},
  '124': {f: 'B+2h', path: 'h -~r *B ~r h'},
  '125': {f: ''}, '126': {f: 'B+C+D+E+F-4b'},
  '127': {f: 'B+C+D+2n', path: 'n -90 B -s:HC C s:HC *D -90 n'},
  '128': {f: 'B+C+D+2h', path: 'h -~r B -s:HC C s:HC *D -~r h'},
  '129': {f: 'B+C+D', path: 'B s:HB *C -s:HD D'},
  '130': {f: 'B+C+h-b', path: 'B 180 -s:HB *C ~r h'},
  '131': {f: 'B+C+D', path: 'B -s:HC C s:HC *D'},
  '132': {f: 'B+C+h'}, '133': {f: 'B+C+D+2h'},
  '134': {f: 'B+C+D+E+F+n-2b', path: 'n 90 B 90 C 90 *D s:HE E -s:HE F'},
  '135': {f: 'B+C+D+E+n-b', path: 'n 90 B 90 *C s:HD D -s:HD E'},
  '136': {f: 'B+C+D+E+F-4b', path: 'B 90 C 90 *D 90 E -90 F'},
  '137': {f: 'B+C+D+E+F-4b', path: 'B -90 C 90 *D 90 E -90 F'},
  '138': {f: 'B+2h'}, '139': {f: 'B+C+D+E+F-4b'},
  '201': {f: 'B+C+D+2m-2b', path: 'm -135 B 90 *C 90 D -135 m'},
  '202': {f: 'B+C+D+2m-2b', path: 'm 135 B 90 *C 90 D -135 m'},
  '203': {f: 'B+C+D+2m-2b', path: 'm 135 B 90 *C 90 D 135 m'},
  '204': {f: 'B+C+D+2n-2b', path: 'n -90 B 90 *C 90 D -90 n'},
  '205': {f: 'B+C+D+2n-2b', path: 'n 90 B 90 *C 90 D -90 n'},
  '206': {f: 'B+C+D+2n-2b', path: 'n 90 B 90 *C 90 D 90 n'},
  '207': {f: 'B+C+D+2h-2b', path: 'h -~r B 90 *C 90 D -~r h'},
  '208': {f: 'B+C+D+2h-2b', path: 'h ~r B 90 *C 90 D -~r h'},
  '209': {f: 'B+C+D+2h-2b', path: 'h ~r B 90 *C 90 D ~r h'},
  '210': {f: 'B+C+D-2b', path: 'B 90 *C 90 D'},
  '211': {f: 'B'}, '212': {f: 'B+2n'},
  '213': {f: 'B+C+D+2h-b', path: 'h ~r B s:HC C 180 -s:HC *D ~r h'},
  '214': {f: ''},
  '215': {f: 'B+2n', path: 'n 90 *B 90 n'},
  '301': {f: 'B+C+D+E+2m-3b', path: 'm 135 B 90 C 90 *D 90 E 135 m'},
  '302': {f: 'B+C+D+E+2n-3b', path: 'n 90 B 90 C 90 *D 90 E 90 n'},
  '303': {f: 'B+C+2n'}, '304': {f: ''},
  '305': {f: 'B+h+n', path: 'h -~r *B -90 n'},
  '306': {f: 'B+C+D+E+n+m-3b', path: 'n 90 B 90 C 90 *D 90 E 135 m'},
  '307': {f: 'B+C+D+E+2n-3b', path: 'n 90 B 90 *C 180 -s:HD D s:HD E 90 n'},
  '309': {f: 'B+m+n', path: 'm -135 *B -90 n'},
  '310': {f: ''},
  '311': {f: 'B+C+D+E+F+2n-2b', path: 'n 90 B s:HC C 90 -s:HC D 90 *E 90 F 90 n'},
  '312': {f: 'B+2m', path: 'm -135 *B -135 m'},
  '313': {f: ''}, '314': {f: ''}, '315': {f: 'B+C+D+E+F+n-b'}, '316': {f: ''},
  '317': {f: 'B+2h', path: 'h -~r *B -~r h'},
  '400': {f: ''}, '403': {f: ''},
  '99': {f: ''}
};
/* A bar belongs to the system it was scheduled in. Bars saved before there was a choice have no sys and are UK. */
const SYSTEMS = {
  UK: {name: 'UK (BS 8666)', short: 'UK', shapes: SHAPES, straight: '00'},
  ZA: {name: 'South Africa (SANS 282)', short: 'SA', shapes: ZA, straight: '20', note: 'The South African chart gives no length formula. This one is worked out from the bar geometry and has not been checked against SANS 282.'},
  US: {name: 'US (typical bend shapes)', short: 'US', shapes: US, straight: 'Straight', note: 'The US chart gives no length formula. This one is worked out from the bar geometry with standard hooks. Check it against your fabricator\'s bend table.'}
};
const sysOf = b => SYSTEMS[b && b.sys] ? b.sys : 'UK';
/* Bend and hook sizes for one bar: r inside radius, b lost at a right angle, n / m / h added by a 90 / 135 / 180 degree end, q hook width. */
const HOOK_Q = {6: 45, 8: 60, 10: 70, 12: 85, 16: 115, 20: 200, 25: 250, 32: 320, 40: 400};
const ZA_N = {6: 100, 8: 100, 10: 100, 12: 100, 16: 120, 20: 140, 25: 180, 32: 220, 40: 260}, ZA_H = {6: 100, 8: 100, 10: 120, 12: 160, 16: 200, 20: 240, 25: 300, 32: 400, 40: 480};
function bend(bar) {
  const d = +bar.dia, sys = sysOf(bar);
  if (!d) return {};
  if (sys === 'UK') return {d, r: RADIUS[d], q: HOOK_Q[d], b: RADIUS[d] / 2 + d};
  if (sys === 'ZA') { const r = (/^R$/i.test(bar.type || '') ? 2 : 3) * d; return {d, r, b: r / 2 + d, n: ZA_N[d], h: ZA_H[d]}; }
  const small = d < 16.1, stir = /^[23]/.test(bar.shape || ''), main = d * (d < 26 ? 3 : d < 40 ? 4 : 5), r = stir ? d * (small ? 2 : 3) : main, arc = (R, t) => t * (R + d / 2) - (R + d);
  return {d, r, b: 2 * (r + d) - Math.PI / 2 * (r + d / 2), n: (stir && small ? Math.max(6 * d, 76) : 12 * d) + arc(r, Math.PI / 2), m: Math.max(6 * d, 76) + arc(r, Math.PI * 0.75), h: Math.max(4 * d, 64) + arc(main, Math.PI)};
}

/* ---- formulas: a small arithmetic reader, so typed formulas never run as code ---- */
const cache = new Map();
function parse(src) {
  if (cache.has(src)) return cache.get(src);
  const t = String(src).replace(/\s+/g, '').match(/\d+\.?\d*|\.\d+|pi|[A-FHRrdbnmhq]|[-+*/()]|./g) || [];
  let i = 0;
  const starts = x => x === '(' || x === 'pi' || /^([A-FHRrdbnmhq]|\d.*|\..+)$/.test(x || '');
  const add = () => { let a = mul(); while (t[i] === '+' || t[i] === '-') { const o = t[i++], l = a, r = mul(); a = o === '+' ? v => l(v) + r(v) : v => l(v) - r(v); } return a; };
  const mul = () => {
    let a = un();
    for (;;) {
      if (t[i] === '*' || t[i] === '/') { const o = t[i++], l = a, r = un(); a = o === '*' ? v => l(v) * r(v) : v => l(v) / r(v); }
      else if (starts(t[i])) { const l = a, r = un(); a = v => l(v) * r(v); }
      else return a;
    }
  };
  const un = () => { if (t[i] === '-') { i++; const r = un(); return v => -r(v); } return atom(); };
  const atom = () => {
    const x = t[i++];
    if (x === '(') { const a = add(); if (t[i++] !== ')') throw Error('A bracket is not closed'); return a; }
    if (x === 'pi') return () => Math.PI;
    if (/^[\d.]+$/.test(x || '')) { const n = parseFloat(x); return () => n; }
    if (/^[A-FHRrdbnmhq]$/.test(x || '')) return v => +v[x] || 0;
    throw Error(x ? 'Cannot read "' + x + '"' : 'The formula ends too early');
  };
  const fn = add();
  if (i < t.length) throw Error('Cannot read "' + t[i] + '"');
  cache.set(src, fn);
  return fn;
}

const ownKey = (code, sys) => (sys && sys !== 'UK' ? sys + ':' : '') + code;
function shapeOf(code, cfg, sys) {
  const S = SYSTEMS[sys] || SYSTEMS.UK, own = cfg && cfg.shapes && cfg.shapes[ownKey(code, sys)], b = Object.prototype.hasOwnProperty.call(S.shapes, code) ? S.shapes[code] : null;
  if (!own && !b) return null;
  const f = own ? own.f : (cfg && cfg.std === '2005' && b.f05 !== undefined ? b.f05 : b.f);
  const path = own ? own.path || '' : b.path || '';
  const use = DIMS.filter(k => (own ? '' : b.use || '').includes(k) || (f || '').replace(/pi/g, '').includes(k) || path.includes(k));
  return {code, f, path, use, own: !!own, note: own || !f || b.ok ? '' : S.note || ''};
}
const pad = c => { c = String(c == null ? '' : c).trim(); return /^\d$/.test(c) ? '0' + c : c; };

/* Cutting length of one bar. {len, raw, err} */
function cutLength(b, cfg) {
  if (+b.manual > 0) return {len: +b.manual, raw: +b.manual, by: 'typed'};
  const s = shapeOf(pad(b.shape), cfg, b.sys);
  if (!s) return {len: 0, err: 'Shape code ' + (b.shape || 'missing') + ' is not in the library'};
  if (!s.f) return {len: 0, err: 'Shape ' + s.code + ' needs a typed cutting length'};
  const d = +b.dia, need = s.use.filter(k => s.f.replace(/pi/g, '').includes(k) && !(+b[k] > 0));
  if (!d) return {len: 0, err: 'Bar size is missing'};
  if (need.length) return {len: 0, err: 'Dimension ' + need.join(', ') + ' is missing'};
  const v = bend(b), lacks = s.f.replace(/pi/g, '').match(/[rbnmhq]/g);
  if (!MASS[d] || (lacks && lacks.some(k => !(v[k] > 0)))) return {len: 0, err: 'This shape has no bend sizes for bar size ' + sizeName(d) + ', so type the cutting length'};
  DIMS.forEach(k => v[k] = +b[k] || 0);
  let raw;
  /* A helix with a pitch over a fifth of its diameter is measurably longer than its flat turns. */
  const f = s.code === '77' && sysOf(b) === 'UK' && !s.own && v.B > v.A / 5 ? null : s.f;
  try { raw = f ? parse(f)(v) : v.C * Math.hypot(Math.PI * (v.A - d), v.B); } catch (e) { return {len: 0, err: 'Formula: ' + e.message}; }
  if (s.code === '86' && sysOf(b) === 'ZA' && !s.own) raw = v.C / v.B * Math.hypot(Math.PI * (v.A + d), v.B);
  if (!(raw > 0)) return {len: 0, err: 'The dimensions are too small for this shape'};
  const step = cfg && cfg.round !== undefined ? +cfg.round : 25;
  return {len: step > 0 ? Math.ceil(raw / step - 1e-9) * step : Math.round(raw), raw, note: s.note};
}

/* Dimensions too short to bend. PROJ: smallest end projection, [general, links], PROJ20 where the 2020 edition differs. ENDS: the free ends of each shape.
   MID: legs between two square bends, which need 4d of straight bar. Advice only: it never changes a cutting length. */
const PROJ = {6: [110, 110], 8: [115, 115], 10: [120, 130], 12: [125, 160], 16: [130, 210], 20: [190, 290], 25: [240, 365], 32: [305, 465], 40: [380, 580], 50: [475, 725]};
const ENDS = {11: 'AB', 12: 'AB', 13: 'AC', 14: 'AC', 15: 'AC', 21: 'AC', 22: 'AD', 23: 'AC', 25: 'AB', 26: 'AC', 27: 'AC', 28: 'AC', 29: 'AC', 31: 'AD', 32: 'AD', 33: 'C', 34: 'AE', 35: 'AE', 36: 'AD', 41: 'AE', 44: 'AE', 46: 'AE', 47: 'C', 51: 'C', 56: 'E', 63: 'C', 64: 'AF', 98: 'CD'};
const MID = {21: 'B', 23: 'B', 31: 'BC', 32: 'BC', 36: 'C', 41: 'BCD', 44: 'BCD', 51: 'AB', 63: 'AB'};
const PROJ20 = {12: [125, 155], 16: [140, 210], 25: [235, 365]};
function limits(b, cfg) {
  const s = shapeOf(pad(b.shape), cfg, b.sys), d = +b.dia, r = RADIUS[d], c = s && s.code, lo = {}, out = []; if (!s || s.own || !r || sysOf(b) !== 'UK') return out;
  const min = (k, v) => lo[k] = Math.max(lo[k] || 0, v), v = k => +b[k] || 0;
  [...(ENDS[c] || '')].forEach(k => min(k, ((!cfg || cfg.std !== '2005') && PROJ20[d] || PROJ[d])[c === '51' || c === '63' ? 1 : 0]));
  [...(MID[c] || '')].forEach(k => min(k, 2 * r + 6 * d));
  if (c === '12' && v('R')) { min('R', r); min('A', v('R') + 6 * d); min('B', v('R') + 6 * d); }
  if (c === '13') { min('B', 2 * (r + d)); min('A', v('B') / 2 + 5 * d); min('C', v('B') / 2 + 5 * d); }
  if (c === '22') { min('C', 2 * (r + d)); min('D', v('C') / 2 + 5 * d); }
  if (c === '33') { min('A', 12 * d + 30); min('B', 2 * (r + d)); min('C', v('B') / 2 + 5 * d); }
  Object.keys(lo).sort().forEach(k => { if (v(k) && v(k) < lo[k] - 1e-9) out.push(k + ' is ' + v(k) + ', the least is ' + Math.ceil(lo[k])); });
  const cap = {47: ['C', 'A'], 51: ['C', 'AB'], 63: ['C', 'AB'], 56: ['E', 'BC']}[c];
  if (cap) [...cap[1]].forEach(k => { if (v(k) && v(cap[0]) > v(k)) out.push(cap[0] + ' is longer than ' + k); });
  return out;
}

const total = b => (+b.members || 1) * (+b.each || 0);
const left = b => Math.max(0, total(b) - (+b.cut || 0));
const kg = (dia, mm) => (MASS[dia] || 0) * mm / 1000;

/* ---- installation order ---- */
const nat = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', {numeric: true});
function sortBars(bars, cfg) {
  const lay = (cfg.order || ORDER).map(x => x.toLowerCase()), mem = cfg.members || [];
  const li = b => { const i = lay.indexOf(String(b.layer || '').toLowerCase()); return i < 0 ? 999 : i; };
  const mi = b => { const i = mem.indexOf(b.member); return i < 0 ? 999 : i; };
  return bars.slice().sort((a, b) => mi(a) - mi(b) || nat(a.member, b.member) || li(a) - li(b) || nat(a.mark, b.mark));
}

/* ---- quantities, stock ratio ---- */
function quantities(bars, cfg) {
  const m = {};
  for (const b of bars) {
    const L = cutLength(b, cfg).len, q = m[b.dia] || (m[b.dia] = {dia: +b.dia, n: 0, mm: 0, kg: 0, leftN: 0, leftMm: 0, leftKg: 0, bad: 0});
    if (!L) q.bad++;
    q.n += total(b); q.mm += total(b) * L; q.leftN += left(b); q.leftMm += left(b) * L;
    q.kg = kg(q.dia, q.mm); q.leftKg = kg(q.dia, q.leftMm);
  }
  return Object.values(m).sort((a, b) => a.dia - b.dia);
}
function utilisation(bars, stock, offcuts, cfg) {
  const m = {}, g = d => m[d] || (m[d] = {dia: +d, need: 0, stock: 0, off: 0});
  quantities(bars, cfg).forEach(q => g(q.dia).need = q.leftMm);
  stock.forEach(s => g(s.dia).stock += (+s.len || 0) * (+s.qty || 0));
  offcuts.forEach(o => g(o.dia).off += (+o.len || 0) * (+o.qty || 0));
  return Object.values(m).filter(x => x.need || x.stock || x.off).sort((a, b) => a.dia - b.dia).map(x => {
    const have = x.stock + x.off;
    return Object.assign(x, {have, ratio: x.need ? have / x.need : null, used: have ? x.need / have : null, short: Math.max(0, x.need - have),
      needKg: kg(x.dia, x.need), haveKg: kg(x.dia, have), offKg: kg(x.dia, x.off), shortKg: kg(x.dia, Math.max(0, x.need - have))});
  });
}

/* ---- cutting plan for one bar size ---- */
const gcd = (a, b) => b ? gcd(b, a % b) : a;
/* Fullest mix of remaining lengths for one bar. need: [[len, count]], longest first. */
function fill(cap, need, force) {
  let used = need.map(() => 0);
  if (force) { const k = need.findIndex(x => x[1] > 0 && x[0] <= cap); if (k < 0) return null; used[k] = 1; cap -= need[k][0]; }
  const it = need.map((x, i) => [x[0], x[1] - used[i], i]).filter(x => x[1] > 0 && x[0] <= cap);
  if (it.length) {
    const g = it.reduce((a, x) => gcd(a, x[0]), 0), N = Math.floor(cap / g);
    const reach = new Uint8Array(N + 1); reach[0] = 1;
    const lvl = it.map(([len, c]) => {
      const w = len / g, cnt = new Uint16Array(N + 1), before = reach.slice();
      for (let v = w; v <= N; v++) if (!before[v] && reach[v - w] && cnt[v - w] < c) { reach[v] = 1; cnt[v] = cnt[v - w] + 1; }
      return cnt;
    });
    let v = N; while (!reach[v]) v--;
    for (let k = it.length - 1; k >= 0; k--) { const c = lvl[k][v]; used[it[k][2]] += c; v -= c * it[k][0] / g; }
  }
  return used.some(x => x) ? used : null;
}
function fillFFD(cap, need) {
  let any = 0;
  const u = need.map(([l, c]) => { const n = Math.min(c, Math.floor(cap / l)); cap -= n * l; any += n; return n; });
  return any ? u : null;
}
function planSize(jobs, offcuts, stock, opt) {
  const kerf = +opt.kerf || 0, keep = +opt.keep || 0, orderLen = +opt.orderLen || 12000;
  const longest = Math.max(orderLen, 0, ...stock.filter(s => +s.qty > 0).map(s => +s.len));
  const maxAny = Math.max(longest, 0, ...offcuts.map(o => +o.len));
  const unplaced = jobs.filter(j => j.len > maxAny), ok = jobs.filter(j => j.len <= maxAny && j.qty > 0);
  const lens = [...new Set(ok.map(j => j.len))].sort((a, b) => b - a);
  const base = lens.map(l => [l + kerf, ok.filter(j => j.len === l).reduce((a, j) => a + j.qty, 0)]);
  const out = [];
  const take = (need, u, k) => u.forEach((n, i) => need[i][1] -= n * k);
  const times = (need, u) => Math.min(...u.map((n, i) => n ? Math.floor(need[i][1] / n) : Infinity));
  /* Off-cuts go first, shortest first, so a long one is not spent on a short bar. */
  const need0 = base.map(x => x.slice());
  offcuts.filter(o => +o.qty > 0).sort((a, b) => a.len - b.len).forEach(o => {
    let q = +o.qty;
    while (q > 0) {
      const u = fill(+o.len + kerf, need0, false); if (!u) break;
      const k = Math.min(q, times(need0, u)); take(need0, u, k); q -= k;
      out.push({src: 'offcut', id: o.id, tag: o.tag, len: +o.len, n: k, u});
    }
  });
  /* New bars: try four ways of filling and keep the one that uses least steel. */
  const tries = [n => (c => fill(c, n, true)), n => (c => fill(c, n, false)), n => (c => fillFFD(c, n))].flatMap(f => [[f, false], [f, true]]).map(([mk, big]) => {
    const need = need0.map(x => x.slice()), have = {}, res = []; let spent = 0, ordered = 0, guard = 0;
    stock.forEach(s => have[s.len] = (have[s.len] || 0) + (+s.qty || 0));
    const f = mk(need);
    while (need.some(x => x[1] > 0) && guard++ < 20000) {
      const top = need.find(x => x[1] > 0)[0];
      let c = Object.keys(have).map(Number).filter(l => have[l] > 0).map(l => ({l, src: 'stock'}));
      if (!c.some(x => x.l + kerf >= top) && orderLen + kerf >= top) c = [{l: orderLen, src: 'order'}];
      if (big) { const m = Math.max(...c.map(x => x.l)); c = c.filter(x => x.l === m); }
      let best = null;
      for (const x of c) { const u = f(x.l + kerf); if (!u) continue; const s = u.reduce((a, n, i) => a + n * (need[i][0] - kerf), 0), w = 1 - s / x.l; if (!best || w < best.w - 1e-9) best = {w, u, x}; }
      if (!best) break;
      let k = times(need, best.u); if (best.x.src === 'stock') { k = Math.min(k, have[best.x.l]); have[best.x.l] -= k; } else ordered += k * best.x.l;
      take(need, best.u, k); spent += k * best.x.l;
      res.push({src: best.x.src, len: best.x.l, n: k, u: best.u});
    }
    const miss = need.reduce((a, x) => a + x[0] * x[1], 0);
    let scrap = 0, sq = 0; res.forEach(r => { const re = rest(r); if (re < keep) scrap += re * r.n; sq += re * re * r.n; });
    return {need, res, miss, spent, ordered, scrap, sq};
  });
  function rest(r) { return Math.max(0, r.len - r.u.reduce((a, n, i) => a + n * base[i][0], 0)); }
  tries.sort((a, b) => a.miss - b.miss || a.ordered - b.ordered || a.spent - b.spent || a.scrap - b.scrap || b.sq - a.sq);
  const win = tries[0]; out.push(...win.res);
  /* Name the bar marks on each cut, in installation order. */
  const queue = lens.map(l => ok.filter(j => j.len === l).map(j => ({id: j.id, name: j.name, q: j.qty})));
  const bars = [];
  out.forEach(p => {
    for (let i = 0; i < p.n; i++) {
      const cuts = [];
      p.u.forEach((n, k) => { while (n > 0) { const h = queue[k].find(x => x.q > 0), t = Math.min(n, h.q); h.q -= t; n -= t; cuts.push({len: lens[k], n: t, id: h.id, name: h.name}); } });
      const rem = Math.round(rest(p)), key = JSON.stringify([p.src, p.id, p.len, cuts]), last = bars[bars.length - 1];
      if (last && last.key === key) last.n++; else bars.push({key, src: p.src, id: p.id, tag: p.tag, len: p.len, n: 1, cuts, rem, keep: rem >= keep && rem > 0});
    }
  });
  queue.forEach((q, k) => q.forEach(h => h.q > 0 && unplaced.push({id: h.id, name: h.name, len: lens[k], qty: h.q})));
  bars.forEach(b => delete b.key);
  return {bars, unplaced, sum: sumPlan(bars)};
}
function sumPlan(bars) {
  const s = {used: 0, cut: 0, kept: 0, scrap: 0, fromOff: 0, stockBars: 0, orderBars: 0, offBars: 0};
  bars.forEach(b => {
    const c = b.cuts.reduce((a, x) => a + x.len * x.n, 0) * b.n, k = b.keep ? b.rem * b.n : 0, u = b.len * b.n;
    s.used += u; s.cut += c; s.kept += k; s.scrap += u - c - k;
    if (b.src === 'offcut') { s.fromOff += c; s.offBars += b.n; } else if (b.src === 'order') s.orderBars += b.n; else s.stockBars += b.n;
  });
  s.waste = s.used ? s.scrap / s.used : 0;
  return s;
}
function planAll(bars, offcuts, stock, cfg) {
  const by = {};
  sortBars(bars, cfg).forEach(b => {
    const L = cutLength(b, cfg).len, q = left(b); if (!L || !q) return;
    (by[b.dia] = by[b.dia] || []).push({id: b.id, name: b.member + ' ' + b.mark, len: L, qty: q});
  });
  return Object.keys(by).map(Number).sort((a, b) => a - b).map(d => Object.assign({dia: d},
    planSize(by[d], offcuts.filter(o => +o.dia === d), stock.filter(s => +s.dia === d), cfg)));
}

/* ---- geometry ---- */
/* Centre line of a bar in its own plane, main leg starting at 0,0 and running along +u. null when the code has no path. */
function outline(b, cfg) {
  const s = shapeOf(pad(b.shape), cfg, b.sys); if (!s || !s.path) return null;
  const d = +b.dia || 0, tk = s.path.trim().split(/\s+/), P = [[0, 0]], lab = []; let a = 0, x = 0, y = 0, main = null;
  const V = d ? bend(b) : {}, rb = V.r || 14, tail = {n: d ? V.n + V.b : 42, m: d ? Math.max(6 * d, 76) + rb + d : 38, h: d ? V.h - Math.PI * (rb + d / 2) + 2 * (rb + d) : 44};
  const half = k => k === 'r' ? rb + d : (+b[k] || 0) / 2;
  const cut = t => /^-?90$/.test(t || '') ? d / 2 : /^-?~/.test(t || '') ? half(t.slice(-1)) : 0, end = tk[tk.length - 1];
  const shut = /^(-?90|~[A-FHr])$/.test(end) ? end : s.path.trim() === '*A 90 B 90 A 90 B' ? '90' : '';
  const slope = t => { const [, D, B] = t.match(/:(.)(.)$/) || [0, 'D', 'B'], q = +b[D] / +b[B]; return q > 0 && q < 1 ? Math.asin(q) : Math.PI / 6; };
  tk.forEach((t, i) => {
    const m = t[0] === '*', k = t.replace('*', '');
    if (/^[A-FHnmh]$/.test(k)) {
      const hook = tail[k];
      const L = Math.max(0, (hook !== undefined ? Math.max(hook, 1) : +b[k] || 0) - cut(i ? tk[i - 1] : shut) - cut(i < tk.length - 1 ? tk[i + 1] : shut));
      if (m) main = {x, y, a};
      const nx = x + L * Math.cos(a), ny = y + L * Math.sin(a);
      if (hook === undefined) lab.push({k, x: (x + nx) / 2, y: (y + ny) / 2, a}); x = nx; y = ny; P.push([x, y]);
    } else if (/^-?~[A-FHr]$/.test(k)) {
      const g = k[0] === '-' ? -1 : 1, w = k.slice(-1), r = Math.max(1, half(w) - d / 2), cx = x - g * r * Math.sin(a), cy = y + g * r * Math.cos(a), a0 = a - g * Math.PI / 2;
      for (let j = 1; j <= 10; j++) P.push([cx + r * Math.cos(a0 + g * Math.PI * j / 10), cy + r * Math.sin(a0 + g * Math.PI * j / 10)]);
      if (w !== 'r') lab.push({k: w, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), a: a + Math.PI / 2});
      a += g * Math.PI; [x, y] = P[P.length - 1];
    } else if (/^O[A-F]$/.test(k)) {
      const r = Math.max(1, ((+b[k[1]] || 0) - d) / 2); main = {x: 0, y: 0, a: 0}; P.length = 0;
      for (let j = 0; j <= 28; j++) P.push([r + r * Math.cos(Math.PI * 2 * j / 28), r + r * Math.sin(Math.PI * 2 * j / 28)]);
      lab.push({k: k[1], x: r, y: 0, a: 0});
    } else if (/^-?s/.test(k)) a += (k[0] === '-' ? -1 : 1) * slope(k);
    else if (/^-?\d+(\.\d+)?$/.test(k)) a += +k * Math.PI / 180;
  });
  main = main || {x: 0, y: 0, a: 0};
  const c = Math.cos(-main.a), n = Math.sin(-main.a), T = (px, py) => [(px - main.x) * c - (py - main.y) * n, (px - main.x) * n + (py - main.y) * c];
  return {pts: P.map(p => T(p[0], p[1])), labels: lab.map(l => { const q = T(l.x, l.y); return {k: l.k, x: q[0], y: q[1], a: l.a - main.a}; }), bends: tk.length > 1};
}
const AX = {'+X': [1, 0, 0], '-X': [-1, 0, 0], '+Y': [0, 1, 0], '-Y': [0, -1, 0], '+Z': [0, 0, 1], '-Z': [0, 0, -1]};
/* Every placed bar of a mark, as centre lines in the building's X, Y, Z. */
const undrawn = (b, cfg) => { const s = shapeOf(pad(b.shape), cfg, b.sys); return s && s.path ? [...new Set((s.path.replace(/(^|\s)-?s(?=\s)/g, '$1DB').match(/[A-FH]/g)))].sort().filter(k => !(+b[k] > 0)) : []; };
function place(b, cfg) {
  if (!b.placed || undrawn(b, cfg).length) return null;
  const o = outline(b, cfg), u = AX[b.dir || '+X'], v = AX[b.leg || '+Z'], w = AX[b.run || '+Y']; if (!o || !u || !v || !w) return null;
  const n = Math.min(+b.each || 1, 2000), out = [];
  for (let i = 0; i < n; i++) out.push(o.pts.map(p => [0, 1, 2].map(k => (+b['xyz'[k]] || 0) + u[k] * p[0] + v[k] * p[1] + w[k] * i * (+b.sp || 0))));
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x;
/* Shortest distance between two straight pieces, and where it is. */
function segDist(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r); let s, t;
  if (a < 1e-9 && e < 1e-9) { s = t = 0; } else if (a < 1e-9) { s = 0; t = clamp(f / e); } else {
    const c = dot(d1, r);
    if (e < 1e-9) { t = 0; s = clamp(-c / a); } else {
      const b = dot(d1, d2), den = a * e - b * b; s = den > 1e-9 * a * e ? clamp((b * f - c * e) / den) : 0; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); }
    }
  }
  const A = p1.map((x, i) => x + d1[i] * s), B = p2.map((x, i) => x + d2[i] * t), g = sub(A, B);
  return {d: Math.sqrt(dot(g, g)), at: A.map((x, i) => (x + B[i]) / 2)};
}
function box(lines, r) {
  const lo = [1e12, 1e12, 1e12], hi = [-1e12, -1e12, -1e12];
  lines.forEach(l => l.forEach(p => p.forEach((x, i) => { if (x - r < lo[i]) lo[i] = x - r; if (x + r > hi[i]) hi[i] = x + r; })));
  return {lo, hi};
}
const meet = (a, b, g) => a.lo[0] - g <= b.hi[0] && b.lo[0] - g <= a.hi[0] && a.lo[1] - g <= b.hi[1] && b.lo[1] - g <= a.hi[1] && a.lo[2] - g <= b.hi[2] && b.lo[2] - g <= a.hi[2];
/* Clashes between bars, and between bars and pipes or sleeves. Touching bars are not clashes. */
function clashes(bars, services, cfg) {
  const tol = cfg.tol === undefined ? 2 : +cfg.tol, clear = cfg.clear === undefined ? 25 : +cfg.clear, sets = [], skipped = [];
  bars.forEach(b => {
    const L = cutLength(b, cfg).len ? place(b, cfg) : null; if (!L) { skipped.push(b.id); return; }
    const r = +b.dia / 2; sets.push({kind: 'bar', id: b.id, name: b.member + ' ' + b.mark, r, lines: L, boxes: L.map(l => box([l], r)), box: box(L, r)});
  });
  services.forEach(s => {
    const l = [[+s.x1 || 0, +s.y1 || 0, +s.z1 || 0], [+s.x2 || 0, +s.y2 || 0, +s.z2 || 0]], r = (+s.od || 0) / 2;
    sets.push({kind: 'service', id: s.id, name: s.name, r, lines: [l], boxes: [box([l], r)], box: box([l], r)});
  });
  const out = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const A = sets[i], B = sets[j]; if (A.kind === 'service') continue;
    const svc = B.kind === 'service', gap = svc ? clear : 0; if (!meet(A.box, B.box, gap)) continue;
    let hard = 0, near = 0, worst = null; const pts = [];
    A.lines.forEach((la, x) => { if (!meet(A.boxes[x], B.box, gap)) return; B.lines.forEach((lb, y) => {
      if (!meet(A.boxes[x], B.boxes[y], gap)) return;
      let m = null;
      for (let p = 0; p + 1 < la.length; p++) for (let q = 0; q + 1 < lb.length; q++) { const h = segDist(la[p], la[p + 1], lb[q], lb[q + 1]); if (!m || h.d < m.d) m = h; }
      const free = m.d - A.r - B.r, isHard = free < -tol, isNear = !isHard && svc && free < clear - 1e-6; if (!isHard && !isNear) return;
      isHard ? hard++ : near++; if (!worst || free < worst.free) worst = {free, at: m.at};
      if (pts.length < 400) pts.push({at: m.at, hard: isHard});
    }); });
    if (worst) out.push({a: A.id, b: B.id, an: A.name, bn: B.name, svc, hard, near, free: worst.free, move: Math.ceil(gap - worst.free), at: worst.at, pts});
  }
  out.sort((a, b) => (b.hard > 0) - (a.hard > 0) || a.free - b.free);
  return {list: out, skipped, sets};
}
/* Placed bars that leave the concrete form or eat into its cover. */
function coverCheck(bars, forms, cfg) {
  const out = [];
  bars.forEach(b => {
    const f = forms.find(x => x.name === b.member); if (!f) return;
    const c = +f.cover || 0, L = place(b, cfg);
    if (L) {
      const bx = box(L, +b.dia / 2), s = [+f.L || 0, +f.W || 0, +f.H || 0], o = [+f.x || 0, +f.y || 0, +f.z || 0]; let w = Infinity;
      s.forEach((n, i) => { w = Math.min(w, bx.lo[i] - o[i], o[i] + n - bx.hi[i]); });
      if (w < c - 1) out.push({bar: b.id, form: f.id, cover: Math.round(w), need: c});
    } else {
      const big = Math.max(...DIMS.slice(0, 7).map(k => +b[k] || 0)), room = Math.hypot(+f.L || 0, +f.W || 0, +f.H || 0);
      if (room && big > room) out.push({bar: b.id, form: f.id, big, room: Math.round(room)});
    }
  });
  return out;
}

/* ---- revisions ---- */
const BAR_F = ['member', 'mark', 'layer', 'type', 'dia', 'members', 'each', 'shape', 'A', 'B', 'C', 'D', 'E', 'F', 'H', 'R', 'sys', 'manual', 'placed', 'x', 'y', 'z', 'dir', 'leg', 'run', 'sp'];
const FORM_F = ['name', 'L', 'W', 'H', 'cover', 'x', 'y', 'z'], SVC_F = ['name', 'kind', 'od', 'x1', 'y1', 'z1', 'x2', 'y2', 'z2'];
const same = (a, b) => (a == null || a === false ? '' : String(a)) === (b == null || b === false ? '' : String(b));
function diffList(old, now, fields, key) {
  const out = [], seen = new Set();
  now.forEach(n => {
    const o = old.find(x => x.id === n.id) || old.find(x => key(x) === key(n) && !now.some(y => y.id === x.id));
    if (!o) return out.push({type: 'added', now: n, ch: []});
    seen.add(o.id); const ch = fields.filter(f => !same(o[f], n[f])).map(f => ({f, from: o[f], to: n[f]}));
    if (ch.length) out.push({type: 'changed', old: o, now: n, ch});
  });
  old.forEach(o => seen.has(o.id) || out.push({type: 'removed', old: o, ch: []}));
  return out;
}
function compare(a, b, cfg) {
  const w = x => x ? kg(+x.dia, total(x) * cutLength(x, cfg).len) : 0;
  const bars = diffList(a.bars, b.bars, BAR_F, x => x.member + '|' + x.mark).map(c => Object.assign(c, {dkg: w(c.now) - w(c.old)}));
  const forms = diffList(a.forms, b.forms, FORM_F, x => x.name), services = diffList(a.services, b.services, SVC_F, x => x.name);
  /* A form that changed while its bars did not: those bars need looking at. */
  const review = forms.filter(f => f.type === 'changed' && f.ch.some(c => c.f !== 'name')).map(f => ({form: f.now, bars: b.bars.filter(x => x.member === f.now.name && !bars.some(c => c.now && c.now.id === x.id))})).filter(x => x.bars.length);
  return {bars, forms, services, review, dkg: bars.reduce((s, c) => s + c.dkg, 0)};
}
/* Bars already cut to a size or length the schedule no longer asks for. */
function staleCuts(bars, cfg) {
  return bars.filter(b => +b.cut > 0).map(b => {
    const L = cutLength(b, cfg).len, wrong = +b.cutLen !== L || +b.cutDia !== +b.dia;
    return {bar: b, n: wrong ? +b.cut : Math.max(0, +b.cut - total(b)), wrong, now: L};
  }).filter(x => x.n > 0);
}

/* ---- reading a schedule from a table ---- */
const HEAD = [['member', /^(member|element|location|structure|component)/], ['members', /(no\.?|number|nos|qty).*(of)?.*(members?|elements?|mbrs?)/], ['each', /(no\.?|number|nos|bars?).*(in each|each|per)|per member/],
  ['total', /total\s*(no|number|bars|qty)|^(qty|quantity|no\.?|nos\.?|number)( of bars)?$/], ['len', /(cut|cutting|total|bar)?\s*length/], ['shape', /shape/], ['layer', /layer|position|^level/], ['type', /^(type|grade)$/],
  ['size', /type.*size|bar.*(size|dia)|^(size|dia|diameter|ø)/], ['mark', /mark|^b\.?m\.?$/], ['rev', /^rev/]];
function readTable(rows, sys) {
  const norm = x => String(x == null ? '' : x).trim().toLowerCase().replace(/\s+/g, ' ');
  let best = null;
  rows.slice(0, 40).forEach((r, i) => {
    const m = {};
    r.forEach((c, k) => { const t = norm(c); if (!t) return; if (/^[a-fhr]\s*(\(?mm\)?)?\*?$/.test(t)) { const L = t[0].toUpperCase(); if (m[L] === undefined) m[L] = k; return; } const h = HEAD.find(h => m[h[0]] === undefined && h[1].test(t)); if (h) m[h[0]] = k; });
    const n = Object.keys(m).length; if (n >= 3 && (!best || n > best.n)) best = {i, m, n};
  });
  if (!best) return {bars: [], err: 'No heading row was found. The table needs headings such as Member, Bar mark, Size, No. of members, No. in each, Shape code, A, B, C.'};
  const {m} = best, out = []; let member = '', skipped = 0;
  rows.slice(best.i + 1).forEach(r => {
    const g = k => m[k] === undefined ? '' : String(r[m[k]] == null ? '' : r[m[k]]).trim(), num = k => parseFloat(g(k).replace(/,/g, '')) || 0;
    if (g('member')) member = g('member');
    const s = parseSize(g('size') || g('type')); if (!s) { if (r.some(c => String(c == null ? '' : c).trim())) skipped++; return; }
    const tag = g('shape').match(/\((UK|SA|US)\)$/), y = tag ? {SA: 'ZA'}[tag[1]] || tag[1] : SYSTEMS[sys] ? sys : 'UK', code = pad(g('shape').replace(/\s*\((UK|SA|US)\)$/, '')) || SYSTEMS[y].straight;
    const b = {member: member || 'Member 1', mark: g('mark'), layer: layerOf(g('layer')) || 'Other', type: s.type || (/^[A-Z]{1,3}$/i.test(g('type')) ? g('type').toUpperCase() : 'H'), dia: s.dia, members: num('members') || 1, each: num('each'), shape: /^straight$/i.test(code) ? SYSTEMS[y].straight : code}; if (y !== 'UK') b.sys = y;
    if (!b.each) b.each = Math.ceil(num('total') / b.members);
    if (!b.each) { skipped++; return; }
    DIMS.forEach(k => { if (num(k)) b[k] = num(k); });
    let L = num('len'); if (L && L < 60) L *= 1000; if (L) b.fileLen = Math.round(L);
    const one = y === 'US' ? 'B' : 'A'; if (b.shape === SYSTEMS[y].straight && !b[one] && L) b[one] = b.fileLen;
    if (!SYSTEMS[y].shapes[b.shape] || !DIMS.some(k => b[k])) { if (L) b.manual = b.fileLen; }
    out.push(b);
  });
  return {bars: out, skipped};
}
function parseSize(t) { const u = String(t || '').match(/#\s?(\d+)/), k = u && US_SIZES.find(d => US_BARS[d][0] === '#' + u[1]); if (k) return {type: '', dia: k}; const m = String(t || '').match(/([A-Za-zØø]{0,3})\s*(50|40|32|25|20|16|12|10|8|6)(?!\d)/); return m ? {type: /ø/i.test(m[1]) ? '' : m[1].toUpperCase(), dia: +m[2]} : null; }
function layerOf(t) { const m = String(t || '').match(/\b(B[1-4]|T[1-4]|links?|stirrups?|chairs?|starters?|V|H)\b/i); if (!m) return ''; const x = m[1].toLowerCase(); return /^[bt]\d/.test(x) ? x.toUpperCase() : /link|stir/.test(x) ? 'Link' : /chair/.test(x) ? 'Chair' : /start/.test(x) ? 'Starter' : x.toUpperCase(); }
function readCSV(t) {
  const first = t.split('\n')[0], sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ','), rows = [[]]; let c = '', q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && !c) q = true; else if (x === sep) { rows[rows.length - 1].push(c); c = ''; } else if (x === '\n') { rows[rows.length - 1].push(c); c = ''; rows.push([]); } else if (x !== '\r') c += x; }
  rows[rows.length - 1].push(c); return rows;
}

/* ---- reading a drawing ---- */
/* A bar note such as "24T16-01-200 B1", "T12-03 @ 150 T2" or "4H20-05". */
function readNote(t) {
  const m = String(t).match(/(?:^|[^A-Za-z0-9])(\d{1,3})?\s*(?:no\.?\s*)?([HTBYRX])\s?(50|40|32|25|20|16|12|10|8|6)(?!\d)(.*)$/i); if (!m) return null;
  const o = {n: +m[1] || 0, type: m[2].toUpperCase(), dia: +m[3], mark: '', sp: 0, layer: ''}, rest = m[4];
  const at = rest.match(/(?:@|c\/c)\s*(\d{2,3})/i); let r = rest; if (at) { o.sp = +at[1]; r = r.replace(at[0], ' '); }
  const p = r.match(/^\s*-\s*([A-Z]?\d{1,3}[A-Za-z]?)(?:\s*-\s*(\d{2,3}))?/);
  if (p) { if (p[2]) { o.mark = p[1]; o.sp = o.sp || +p[2]; } else if (!o.sp && /^\d{3}$/.test(p[1]) && +p[1] >= 75 && +p[1] % 25 === 0) o.sp = +p[1]; else o.mark = p[1]; }
  o.layer = layerOf(r.replace(/\b[VH]\b/g, '')); return o.n || o.sp || o.mark ? o : null;
}
/* Lines drawn on a PDF page, joined end to end. w is the drawn line weight in points. */
function readLines(fn, args, OPS) {
  let m = [1, 0, 0, 1, 0, 0], w = 1, cur = []; const st = [], out = [], mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], sc = () => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const draw = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke];
  for (let i = 0; i < fn.length; i++) {
    const f = fn[i], a = args[i];
    if (f === OPS.save) st.push([m, w]); else if (f === OPS.restore) { if (st.length) [m, w] = st.pop(); }
    else if (f === OPS.transform) m = mul(m, a); else if (f === OPS.setLineWidth) w = a[0];
    else if (f === OPS.paintFormXObjectBegin) { st.push([m, w]); if (a && a[0]) m = mul(m, a[0]); } else if (f === OPS.paintFormXObjectEnd) { if (st.length) [m, w] = st.pop(); }
    else if (f === OPS.constructPath) {
      const [ops, c] = a; let k = 0;
      ops.forEach(o => {
        const L = cur[cur.length - 1];
        if (o === OPS.moveTo) cur.push([P(c[k++], c[k++])]);
        else if (o === OPS.lineTo) { const p = P(c[k++], c[k++]); L ? L.push(p) : cur.push([p]); }
        else if (o === OPS.rectangle) { const [x, y, W, H] = [c[k++], c[k++], c[k++], c[k++]]; cur.push([P(x, y), P(x + W, y), P(x + W, y + H), P(x, y + H), P(x, y)]); }
        else if (o === OPS.closePath) { if (L) L.push(L[0]); }
        else { const n = o === OPS.curveTo ? 6 : 4, q = []; for (let z = 0; z < n; z += 2) q.push(P(c[k++], c[k++])); if (!L) return; const s = L[L.length - 1], c1 = o === OPS.curveTo2 ? s : q[0], c2 = o === OPS.curveTo ? q[1] : o === OPS.curveTo2 ? q[0] : q[1], e = q[q.length - 1]; for (let z = 1; z <= 4; z++) { const t = z / 4, u = 1 - t; L.push([0, 1].map(j => u * u * u * s[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * e[j])); } }
      });
    } else if (draw.includes(f)) { if (f === OPS.closeStroke || f === OPS.closeFillStroke || f === OPS.closeEOFillStroke) cur.forEach(l => l.push(l[0])); cur.forEach(l => l.length > 1 && out.push({pts: l, w: w * sc()})); cur = []; }
    else if (f === OPS.fill || f === OPS.eoFill || f === OPS.endPath) cur = [];
  }
  return joinLines(out);
}
function joinLines(L) {
  const key = p => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2), ends = new Map(), dead = new Set();
  const add = (p, l) => { const k = key(p); ends.has(k) ? ends.get(k).push(l) : ends.set(k, [l]); };
  const closed = l => key(l.pts[0]) === key(l.pts[l.pts.length - 1]);
  L.forEach(l => { if (!closed(l)) { add(l.pts[0], l); add(l.pts[l.pts.length - 1], l); } });
  for (const [k, v] of ends) {
    const live = [...new Set(v)].filter(l => !dead.has(l)); if (v.length !== 2 || live.length !== 2) continue;
    const [a, b] = live; if (Math.abs(a.w - b.w) > 0.05 || closed(a) || closed(b)) continue;
    if (key(a.pts[0]) === k) a.pts.reverse(); if (key(b.pts[0]) !== k) b.pts.reverse(); if (key(a.pts[a.pts.length - 1]) !== k || key(b.pts[0]) !== k) continue;
    a.pts = a.pts.concat(b.pts.slice(1)); dead.add(b); const e = ends.get(key(a.pts[a.pts.length - 1])); if (e) { const i = e.indexOf(b); if (i >= 0) e[i] = a; }
  }
  return L.filter(l => !dead.has(l));
}
/* Straight legs of a traced line: joins pieces in line and squares off drawn bend curves. */
function legs(pts) {
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); let p = pts.filter((q, i) => !i || D(q, pts[i - 1]) > 1e-6); if (p.length < 2) return {pts: p, len: [], turn: []};
  const shut = p.length > 3 && D(p[0], p[p.length - 1]) < 0.5, tot = p.reduce((s, q, i) => i ? s + D(q, p[i - 1]) : 0, 0), ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), wrap = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  const flat = () => { for (let i = 1; i < p.length - 1;) Math.abs(wrap(ang(p[i], p[i + 1]) - ang(p[i - 1], p[i]))) < 0.035 ? p.splice(i, 1) : i++; };
  flat();
  let seg = p.slice(1).map((q, i) => ({a: p[i], b: q, l: D(p[i], q)})); const big = seg.filter(s => s.l > tot * 0.04);
  if (big.length > 1 && big.length < seg.length) {
    const q = [big[0].a];
    for (let i = 0; i + 1 < big.length; i++) {
      const A = big[i], B = big[i + 1]; if (D(A.b, B.a) < 1e-6) { q.push(A.b); continue; }
      const x1 = A.b[0] - A.a[0], y1 = A.b[1] - A.a[1], x2 = B.b[0] - B.a[0], y2 = B.b[1] - B.a[1], den = x1 * y2 - y1 * x2;
      if (Math.abs(den) < 1e-6 * A.l * B.l) { q.push(A.b, B.a); continue; }
      const t = ((B.a[0] - A.a[0]) * y2 - (B.a[1] - A.a[1]) * x2) / den; q.push([A.a[0] + x1 * t, A.a[1] + y1 * t]);
    }
    q.push(big[big.length - 1].b); p = q; flat();
  }
  const len = p.slice(1).map((q, i) => D(p[i], q)), turn = p.slice(2).map((q, i) => Math.round(wrap(ang(p[i + 1], q) - ang(p[i], p[i + 1])) * 180 / Math.PI));
  return {pts: p, len, turn, shut};
}
/* Which shape code a traced line is, with its dimensions. k turns drawing units into millimetres. */
function recognise(pts, k, sys) { return recode(trace(pts, k), sys); }
/* The traced shape under another system's code and letters. A shape that system does not list is measured along the line. */
const TO_ZA = {'00': '20', 11: '37', 15: '62', 21: '38', 23: '54', 26: '41', 41: '55', 44: '53', 46: '43', 51: '60', 99: '99'};
const TO_US = {'00': ['Straight', {A: 'B'}], 21: ['117', {A: 'B', B: 'C', C: 'D'}], 23: ['120', {A: 'B', B: 'C', C: 'D'}], 26: ['131', {A: 'B', B: 'C', C: 'D', D: 'H'}], 44: ['137', {A: 'B', B: 'C', C: 'D', D: 'E', E: 'F'}]};
function recode(o, sys) {
  if (sys === 'ZA') { const n = Object.assign({}, o, {sys, shape: TO_ZA[o.shape]}); delete n.ask; if (o.shape === '11') { n.A = o.B; n.B = o.A; } if (o.shape === '51') { n.A = o.B; n.B = o.A; } return n; }
  if (sys !== 'US') return o;
  const t = TO_US[o.shape], n = {pts: o.pts, sum: o.sum, sys}; if (!t) return Object.assign(n, {shape: '99', manual: Math.ceil(o.sum / 25) * 25});
  n.shape = t[0]; Object.keys(t[1]).forEach(k => { if (o[k]) n[t[1][k]] = o[k]; }); return n;
}
function trace(pts, k) {
  const g = legs(pts), L = g.len.map(x => Math.round(x * k / 5) * 5), t = g.turn, sq = x => Math.abs(Math.abs(x) - 90) <= 4, n = L.length, sum = Math.round(g.len.reduce((a, b) => a + b, 0) * k), opp = (a, b) => Math.sign(a) !== Math.sign(b) && Math.abs(Math.abs(a) - Math.abs(b)) <= 5;
  const D = (i, a) => Math.round(g.len[i] * k * Math.sin(Math.abs(a) * Math.PI / 180) / 5) * 5; let r = null;
  if (n === 1) r = {shape: '00', A: L[0]};
  else if (g.shut && n === 4 && t.every(sq)) r = {shape: '51', A: Math.max(L[0], L[1]), B: Math.min(L[0], L[1]), ask: 'C'};
  else if (n === 2 && sq(t[0])) r = {shape: '11', A: Math.max(...L), B: Math.min(...L)};
  else if (n === 2 && Math.abs(t[0]) < 86) r = {shape: '15', A: L[0], B: D(0, t[0]), C: L[1]};
  else if (n === 3 && sq(t[0]) && sq(t[1])) r = {shape: t[0] * t[1] > 0 ? '21' : '23', A: L[0], B: L[1], C: L[2]};
  else if (n === 3 && opp(t[0], t[1]) && Math.abs(t[0]) < 86) r = {shape: '26', A: L[0], B: L[1], C: L[2], D: D(1, t[0])};
  else if (n === 5 && t.every(sq) && opp(t[0], t[1]) && t[1] * t[2] > 0 && opp(t[2], t[3])) r = {shape: '44', A: L[0], B: L[1], C: L[2], D: L[3], E: L[4]};
  else if (n === 5 && t.every(x => sq(x) && x * t[0] > 0)) r = {shape: '41', A: L[0], B: L[1], C: L[2], D: L[3], E: L[4]};
  else if (n === 5 && t.every(x => Math.abs(x) < 86) && opp(t[0], t[1]) && t[1] * t[2] > 0 && opp(t[2], t[3]) && Math.abs(L[1] - L[3]) <= 0.05 * L[1]) r = {shape: '46', A: L[0], B: L[1], C: L[2], E: L[4], D: D(1, t[0])};
  return Object.assign({pts: g.pts, sum}, r || {shape: '99', manual: Math.ceil(sum / 25) * 25});
}
function lineDist(p, pts) { let m = Infinity; for (let i = 0; i + 1 < pts.length; i++) m = Math.min(m, segDist([p[0], p[1], 0], [p[0], p[1], 0], [pts[i][0], pts[i][1], 0], [pts[i + 1][0], pts[i + 1][1], 0]).d); return m; }

const api = {SIZES, US_SIZES, SYSTEMS, sysOf, sizeName, bend, ownKey, MASS, RADIUS, DIMS, ORDER, SHAPES, parse, shapeOf, pad, cutLength, limits, undrawn, PROJ, total, left, kg, sortBars, quantities, utilisation, planSize, planAll, sumPlan, outline, place, segDist, clashes, coverCheck, compare, staleCuts, readTable, readCSV, parseSize, layerOf, readNote, readLines, joinLines, legs, recognise, lineDist, BAR_F, FORM_F, SVC_F};
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LFOS = api;
})(typeof self !== 'undefined' ? self : this);
