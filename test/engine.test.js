const test = require('node:test'), eq = require('node:assert/strict').equal, ok = require('node:assert/strict').ok, L = require('../engine.js');
const cfg = {round: 25, keep: 500, kerf: 0, orderLen: 12000};
const len = (o, c) => L.cutLength(Object.assign({dia: 16}, o), c || cfg);
test('cutting lengths by hand', () => {
  eq(len({shape: '00', A: 5010}).len, 5025);
  eq(len({shape: '11', A: 1000, B: 300}).raw, 1000 + 300 - 16 - 16);
  eq(len({shape: '21', A: 300, B: 4000, C: 300}).raw, 4600 - 32 - 32); eq(len({shape: '21', A: 300, B: 4000, C: 300}).len, 4550);
  eq(L.cutLength({dia: 10, shape: '51', A: 400, B: 250, C: 120}, cfg).raw, 1540 - 50 - 50);
  ok(Math.abs(len({shape: '75', A: 500, B: 600}).raw - (Math.PI * 484 + 625)) < 1e-6);
  ok(Math.abs(len({shape: '77', A: 500, C: 10}).raw - 10 * Math.PI * 484) < 1e-6);
  eq(len({shape: '14', A: 500, C: 500}, {std: '2005', round: 0}).len, 936);
  ok(len({shape: '21', A: 300, B: 100}).err); ok(len({shape: '88', A: 1}).err); ok(len({shape: '99'}).err); eq(len({shape: '99', manual: 1234}).len, 1234);
});
test('every formula reads', () => { for (const c in L.SHAPES) for (const f of [L.SHAPES[c].f, L.SHAPES[c].f05]) if (f) ok(isFinite(L.parse(f)({A: 1, B: 1, C: 1, D: 1, E: 1, F: 1, R: 1, r: 1, d: 1}))); });
test('typed formulas cannot run code', () => { for (const f of ['alert(1)', 'A+', '(A', 'A;B', 'constructor']) { let t = 0; try { L.parse(f); } catch { t = 1; } eq(t, 1, f); } });
test('order of installation', () => eq(L.sortBars([{member: 'S1', layer: 'T1', mark: '4'}, {member: 'S1', layer: 'T2', mark: '3'}, {member: 'S1', layer: 'B2', mark: '10'}, {member: 'S1', layer: 'B2', mark: '2'}, {member: 'S1', layer: 'B1', mark: '1'}], {}).map(b => b.mark).join(), '1,2,10,3,4'));
const conserve = (p, jobs) => {
  p.bars.forEach(b => { const c = b.cuts.reduce((a, x) => a + x.n * x.len, 0); ok(c <= b.len, 'fits'); });
  const got = p.bars.reduce((a, b) => a + b.n * b.cuts.reduce((s, x) => s + x.n, 0), 0) + p.unplaced.reduce((a, u) => a + u.qty, 0);
  eq(got, jobs.reduce((a, j) => a + j.qty, 0)); ok(Math.abs(p.sum.used - p.sum.cut - p.sum.kept - p.sum.scrap) < 1e-6);
  jobs.forEach(j => eq(p.bars.reduce((a, b) => a + b.n * b.cuts.filter(c => c.id === j.id).reduce((s, x) => s + x.n, 0), 0) + p.unplaced.filter(u => u.id === j.id).reduce((a, u) => a + u.qty, 0), j.qty));
};
test('off-cuts are used before stock', () => {
  const jobs = [{id: 'a', len: 2000, qty: 3}], p = L.planSize(jobs, [{id: 'o1', len: 2100, qty: 1}, {id: 'o2', len: 5000, qty: 1}, {id: 'o3', len: 1900, qty: 5}], [{len: 12000, qty: 10}], cfg);
  conserve(p, jobs); eq(p.sum.stockBars, 0); eq(p.sum.offBars, 2); ok(!p.bars.some(b => b.id === 'o3')); eq(p.sum.scrap, 100); eq(p.sum.kept, 1000);
});
test('perfect fits are found', () => {
  const jobs = [{id: 'a', len: 7000, qty: 4}, {id: 'b', len: 5000, qty: 4}, {id: 'c', len: 4000, qty: 6}], p = L.planSize(jobs, [], [{len: 12000, qty: 50}], cfg);
  conserve(p, jobs); eq(p.sum.stockBars, 6); eq(p.sum.scrap, 0);
});
test('short stock goes to order, too long is reported', () => {
  const jobs = [{id: 'a', len: 6000, qty: 5}, {id: 'b', len: 13000, qty: 2}], p = L.planSize(jobs, [], [{len: 12000, qty: 1}], cfg);
  conserve(p, jobs); eq(p.sum.stockBars, 1); eq(p.sum.orderBars, 2); eq(p.unplaced[0].qty, 2);
});
test('saw cut allowance', () => { const jobs = [{id: 'a', len: 4000, qty: 3}], p = L.planSize(jobs, [], [{len: 12000, qty: 9}], {...cfg, kerf: 5}); conserve(p, jobs); eq(p.sum.stockBars, 2); });
test('random cutting plans balance and stay near the bound', () => {
  let s = 7; const R = n => (s = (s * 16807) % 2147483647) % n; let over = 0, bound = 0;
  for (let t = 0; t < 60; t++) {
    const jobs = [...Array(3 + R(9))].map((_, i) => ({id: 'j' + i, len: 25 * (20 + R(380)), qty: 1 + R(40)})), off = [...Array(R(6))].map((_, i) => ({id: 'o' + i, len: 500 + 25 * R(200), qty: 1 + R(2)}));
    const p = L.planSize(jobs, off, [{len: 12000, qty: R(80)}, {len: 9000, qty: R(20)}], {...cfg, kerf: R(2) * 3}); conserve(p, jobs);
    const q = L.planSize(jobs, [], [{len: 12000, qty: 9999}], cfg); conserve(q, jobs); bound += Math.max(Math.ceil(jobs.reduce((a, j) => a + j.len * j.qty, 0) / 12000), jobs.reduce((a, j) => a + (j.len > 6000 ? j.qty : 0), 0)); over += q.sum.stockBars;
  }
  console.log('bars used', over, 'theoretical minimum', bound, ((over / bound - 1) * 100).toFixed(1) + '% above');
});
test('stock ratio', () => { const u = L.utilisation([{dia: 16, shape: '00', A: 6000, members: 1, each: 10}], [{dia: 16, len: 12000, qty: 4}], [], cfg)[0]; eq(u.ratio, 0.8); eq(u.used, 1.25); eq(u.short, 12000); });
const bar = o => Object.assign({member: 'S', mark: o.id, dia: 16, shape: '00', A: 4000, members: 1, each: 1, placed: true, x: 0, y: 0, z: 0, dir: '+X', leg: '+Z', run: '+Y', sp: 200}, o);
test('clashes', () => {
  const b1 = bar({id: '1', each: 5}), touch = bar({id: '2', dir: '+Y', run: '+X', x: 100, y: -100, z: 16}), hit = bar({id: '3', dir: '+Y', run: '+X', x: 100, y: -100, z: 5});
  eq(L.clashes([b1, touch], [], cfg).list.length, 0);
  const c = L.clashes([b1, hit], [], cfg).list[0]; eq(c.hard, 5); eq(c.move, 11);
  const s = z => [{id: 'p', name: 'Pipe', od: 100, x1: 500, y1: -1000, z1: z, x2: 500, y2: 3000, z2: z}];
  eq(L.clashes([b1], s(0), cfg).list[0].hard, 5); const n = L.clashes([b1], s(70), cfg).list[0]; eq(n.hard, 0); eq(n.near, 5); eq(n.move, 13); eq(L.clashes([b1], s(90), cfg).list.length, 0);
  eq(L.clashes([bar({id: 'x', shape: '44', A: 1, B: 1, C: 1, D: 1, E: 1})], [], cfg).skipped.length, 1);
});
test('a bent leg clashes, not just the main bar', () => {
  const u = bar({id: 'u', shape: '21', A: 200, B: 1000, C: 200}); const o = L.outline(u, cfg).pts; eq(o.length, 4); ok(Math.abs(o[0][1] - 192) < 1e-6 && Math.abs(o[3][1] - 192) < 1e-6 && Math.abs(o[2][0] - 984) < 1e-6);
  eq(L.clashes([u, bar({id: 'v', dir: '+Y', x: 984, y: -500, z: 100, A: 1000})], [], cfg).list.length, 1);
  const k = L.outline({dia: 10, shape: '51', A: 400, B: 200, C: 100}, cfg).pts; ok(Math.abs(k[4][0]) < 1e-6 && Math.abs(k[4][1]) < 1e-6 && Math.abs(k[1][0] - 390) < 1e-6);
});
test('cover', () => { const f = [{id: 'f', name: 'S', L: 4100, W: 1000, H: 200, cover: 30, x: 0, y: 0, z: 0}]; eq(L.coverCheck([bar({id: '1', x: 50, y: 100, z: 38})], f, cfg).length, 0); eq(L.coverCheck([bar({id: '1', x: 50, y: 100, z: 28})], f, cfg)[0].cover, 20); });
test('revisions', () => {
  const a = {bars: [bar({id: '1'}), bar({id: '2'}), bar({id: '3', member: 'W'})], forms: [{id: 'f', name: 'S', L: 1}], services: []}, b = {bars: [bar({id: '1'}), bar({id: 'new', mark: '2', A: 5000})], forms: [{id: 'f', name: 'S', L: 2}], services: []}, c = L.compare(a, b, cfg);
  eq(c.bars.map(x => x.type).join(), 'changed,removed'); eq(c.bars[0].ch[0].f, 'A'); eq(c.review[0].bars[0].id, '1'); ok(Math.abs(c.dkg - 1.579 * (1 - 4)) < 1e-9);
  eq(L.staleCuts([bar({id: '1', cut: 1, cutLen: 3000, cutDia: 16}), bar({id: '2', cut: 1, cutLen: 4000, cutDia: 16})], cfg).length, 1);
});
test('schedule table', () => {
  const r = L.readTable(L.readCSV('Project,X\nMember,Bar mark,Type and size,No. of members,No. in each,Total no.,Length of each bar (mm),Shape code,A (mm),B,C\nSlab,01,T16,2,12,24,4550,21,300,"4,000",300\n,02,H12,1,8,8,3.0,0,,,\nTotals,,,,,,,,,,\n'));
  eq(r.bars.length, 2); eq(r.skipped, 1); const [a, b] = r.bars; eq(a.B, 4000); eq(a.members, 2); eq(a.each, 12); eq(a.shape, '21'); eq(a.fileLen, 4550); eq(b.member, 'Slab'); eq(b.shape, '00'); eq(b.A, 3000);
});
test('bar notes', () => {
  const n = t => { const o = L.readNote(t); return o && [o.n, o.type, o.dia, o.mark, o.sp, o.layer].join(); };
  eq(n('24T16-01-200 B1'), '24,T,16,01,200,B1'); eq(n('T12-03 @ 150 T2'), '0,T,12,03,150,T2'); eq(n('T10-200'), '0,T,10,,200,'); eq(n('4H20-05'), '4,H,20,05,0,'); eq(n('20 T10-07-150 LINKS'), '20,T,10,07,150,Link'); eq(n('SHEET 10'), null); eq(n('GRID B2'), null); eq(n('BLOCK B12'), null);
});
test('shape recognition', () => {
  const s = (p, k) => { const o = L.recognise(p, k || 10); return [o.shape, o.A || 0, o.B || 0, o.C || 0, o.D || 0, o.E || 0].join(); };
  eq(s([[0, 0], [100, 0], [250, 0]]), '00,2500,0,0,0,0'); eq(s([[0, 30], [0, 0], [400, 0], [400, 30]]), '21,300,4000,300,0,0'); eq(s([[0, 30], [0, 0], [400, 0], [400, -30]]), '23,300,4000,300,0,0');
  eq(s([[0, 0], [40, 0], [40, 20], [0, 20], [0, 0]]), '51,400,200,0,0,0'); eq(s([[0, 0], [100, 0], [130, 40], [200, 40]]), '26,1000,500,700,400,0');
  eq(s([[0, 0], [98, 0], [99.4, 0.6], [100, 2], [100, 50]]), '11,1000,500,0,0,0');
});
