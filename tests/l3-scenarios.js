process.argv = process.argv.slice(0,2).concat(['l3.js']);
const ctx = require('./harness.js');
const L = ctx.LEVELS.find(l => l.id === 'l3');
const run = (d, m) => { const s = L.createSim(d, m); while (!s.st.done) s.step(1); return s; };
for (const m of ['student', 'pro']) {
  const ref = run(L.refDesign(m), m), rt = L.lifecycle(ref).total;
  const b = () => JSON.parse(JSON.stringify(L.refDesign(m)));
  const V = { ref: b() }; let v;
  v = b(); v.psv = null; v.topo.psvOn = false; v.topo.psvBack=null; V.noPSV = v;
  v = b(); v.psv.orifice = 'D'; V.smallPSV = v;
  v = b(); v.gear = { Q: 20 }; v.psv.orifice='J'; V.g20 = v;
  v = b(); v.gear = { Q: 50 }; v.psv.orifice='J'; V.g50 = v;
  v = b(); v.gear = null; v.cent = { Q: 70, H: 45 }; V.cent = v;
  v = b(); v.lsh = null; v.topo.lshOK = false; V.noLSH = v;
  v = b(); v.lsh.set = 4.4; V.lsh44 = v;
  v = b(); v.topo.psvBack='suction'; V.psvSuct = v;
  console.log('==', m, 'ref', Math.round(rt), 'orif', L.refDesign(m).psv.orifice);
  for (const [k, d] of Object.entries(V)) { const s = run(d, m), r = L.score(s, rt); console.log(k.padEnd(9), 'S', r.S, 'P', r.P, 'C', r.C, 'T', r.total, r.pass ? 'PASS' : 'FAIL', r.stars, 'rate', r.rate.toFixed(1), 'fill', (r.fillFrac*100).toFixed(0), 'maxP', s.acc.maxP.toFixed(2), 'L', s.st.level.toFixed(2), 'min', ((s.st.stopT||0)/60).toFixed(0), 'cap', Math.round(r.lc.capex), r.fails.join('|')); }
}
