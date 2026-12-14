process.argv = process.argv.slice(0,2).concat(['l2.js']);
const ctx = require('./harness.js');
const L = ctx.LEVELS.find(l => l.id === 'l2');
const run = (d, m) => { const s = L.createSim(d, m); while (!s.st.done) s.step(1); return s; };
for (const m of ['student', 'pro']) {
  const ref = run(L.refDesign(m), m), rt = L.lifecycle(ref).total;
  const b = () => JSON.parse(JSON.stringify(L.refDesign(m)));
  const V = { ref: b() };
  let v;
  v = b(); v.pumpB = null; v.topo.bOK = false; v.topo.chkB = false; v.chkB=false; V.single70 = v;
  v = b(); v.pumpA = { Q: 30, H: 20 }; v.pumpB = { Q: 30, H: 20, mode: 'parallel' }; V.par30 = v;
  v = b(); v.pumpA = { Q: 50, H: 20 }; v.pumpB = { Q: 50, H: 20, mode: 'parallel' }; V.par50 = v;
  v = b(); v.pumpB.mode='parallel'; V.par70 = v;
  v = b(); v.topo.chkA = false; v.chkA = false; V.noChkA = v;
  v = b(); v.fic = null; v.ft=false; v.topo.licTo = 'cv'; v.topo.ficMeasured=false; v.topo.ficTo=false; V.noCascade = v;
  v = b(); v.cv.kv = 40; V.kv40 = v;
  v = b(); v.pumpA = { Q: 50, H: 35 }; v.pumpB = { Q: 50, H: 35, mode: 'standby' }; V.hi35 = v;
  console.log('==', m, 'ref total', Math.round(rt));
  for (const [k, d] of Object.entries(V)) { const s = run(d, m), r = L.score(s, rt); console.log(k.padEnd(10), 'S', r.S, 'P', r.P, 'C', r.C, 'T', r.total, r.pass ? 'PASS' : 'FAIL', r.stars, 'band', (r.frac * 100).toFixed(0), 'minL', s.acc.minL.toFixed(2), 'cap', Math.round(r.lc.capex), 'kW', r.lc.avgKW.toFixed(1), r.fails.join('|')); }
}
