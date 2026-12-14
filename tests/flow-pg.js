const C = require('../src/chem.js'); Object.assign(globalThis, C);
const F = require('../src/flow.js');
const L = (id, a, b) => ({ id, from: a.split('.'), to: b.split('.') });
function show(fs, sol) {
  for (const id in fs.units) { const r = sol.units[id]; console.log(id.padEnd(6), (r.size || '').padEnd(46), r.duty ? 'Q ' + r.duty.toFixed(0) + ' kW' : '', r.power ? 'W ' + r.power.toFixed(1) : '', r.capital ? '$' + Math.round(r.capital).toLocaleString() : ''); }
  for (const l of fs.links) { const s = sol.streams[l.id], st = C.state(s); const comp = s.n.map((v, i) => v > 1e-3 ? C.SPECIES[i].id + ' ' + (v * C.SPECIES[i].mw).toFixed(0) : '').filter(x => x).join(', '); console.log('  ', l.id.padEnd(4), (s.T - 273.15).toFixed(1).padStart(6) + 'C', s.P.toFixed(2).padStart(6) + 'bar', 'V' + st.V.toFixed(2), comp); }
  const e = F.economics(fs, sol), sf = F.safety(fs, sol);
  console.log('conv', sol.converged, 'iters', sol.iters, sol.ms + 'ms', 'capital', Math.round(e.capital).toLocaleString(), 'raw', Math.round(e.raw).toLocaleString(), 'rev', Math.round(e.rev).toLocaleString(), 'util', Math.round(e.util).toLocaleString(), 'NPV', Math.round(e.npv).toLocaleString());
  e.prod.forEach(p => console.log('product', p.sp, p.purity.toFixed(2), p.mass.toFixed(0), p.spec));
  sf.items.forEach(i => console.log(' -', i.sev, i.unit, i.text));
}
module.exports = { show, L };
if (require.main === module) {
  // Mission 1: aqueous PG, PO fully reacted
  const fs = { units: {
    po: { type: 'feed', cfg: { comp: { PO: 100 }, basis: 'mass', flow: 2000, T: 25, P: 6 } },
    w: { type: 'feed', cfg: { comp: { H2O: 100 }, basis: 'mass', flow: 9300, T: 25, P: 6 } },
    r: { type: 'cstr', cfg: { V: +(process.argv[2] || 20), mode: process.argv[3] || 'iso', T: +(process.argv[4] || 60), P: 6, cat: process.argv[5] || 'acid', psv: true } },
    p: { type: 'product', cfg: { dest: 'sell', sp: 'PG', purity: 10 } } },
    links: [L('s1', 'po.out', 'r.in'), L('s2', 'w.out', 'r.in'), L('s3', 'r.out', 'p.in')] };
  const sol = F.solveFlowsheet(fs); show(fs, sol);
}
