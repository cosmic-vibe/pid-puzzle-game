process.argv = process.argv.slice(0,2).concat(['l4.js']);
const ctx = require('./harness.js');
const L = ctx.LEVELS.find(l => l.id === 'l4');
const run = (d, m) => { const s = L.createSim(d, m); while (!s.st.done) s.step(1); return s; };
for (const m of ['student', 'pro']) {
  const ref = run(L.refDesign(m), m), rt = L.lifecycle(ref).total;
  const b = () => JSON.parse(JSON.stringify(L.refDesign(m)));
  const V = { ref: b() }; let v;
  for (const a of [10, 20, 45]) { v = b(); v.hx.area = a; V['A' + a] = v; }
  for (const k of [20, 80]) { v = b(); v.cv.kv = k; v.psv.orifice = 'L'; V['kv' + k] = v; }
  v = b(); v.psv = null; v.topo.psvOn = false; V.noPSV = v;
  v = b(); v.topo.cond = 'direct'; V.noTrap = v;
  v = b(); v.topo.cond = null; V.flood = v;
  for (const tu of [[1,2],[10,0.1],[3,0],[2,1]]) { v = b(); v.tic.kc = tu[0]; v.tic.ti = tu[1]; V['tun'+tu.join('/')] = v; }
  v = b(); v.tshh = null; v.topo.tshhPV=false; v.topo.tshhTo=false; V.noTSHH = v;
  console.log('==', m, 'ref', Math.round(rt), 'orif', L.refDesign(m).psv.orifice, 'steam kg/h', L.lifecycle(ref).kgph.toFixed(0));
  for (const [k, d] of Object.entries(V)) { const s = run(d, m), r = L.score(s, rt); console.log(k.padEnd(11), 'S', r.S, 'P', r.P, 'C', r.C, 'T', r.total, r.pass ? 'PASS' : 'FAIL', r.stars, 'band', (r.frac * 100).toFixed(0), 'maxT', s.acc.maxT.toFixed(0), 'maxPs', s.acc.maxPs.toFixed(2), 'trav', s.acc.travel.toFixed(1), r.fails.join('|')); }
}
