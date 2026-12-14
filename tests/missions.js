const C = require('../src/chem.js'); Object.assign(globalThis, C);
const F = require('../src/flow.js'); Object.assign(globalThis, F);
const M = require('../src/missions.js');
for (const m of M.MISSIONS.filter(m => m.ref)) {
  const fs = M.refSheet(m), sol = F.solveFlowsheet(fs), eco = F.economics(fs, sol), saf = F.safety(fs, sol);
  const sc = M.missionScore(m, fs, sol, eco, saf, eco, 1); const r = M.missionScore(m, fs, sol, eco, saf, eco, sc.yld);
  console.log(m.id, 'conv', sol.converged, sol.iters, sol.ms + 'ms', 'NPV', Math.round(eco.npv / 1e6) + 'M', 'cap', Math.round(eco.capital / 1e6 * 10) / 10 + 'M', 'yield', sc.yld.toFixed(3), JSON.stringify({ pass: r.pass, S: r.S, E: r.E, Y: r.Y, T: r.total, st: r.stars }));
  r.find.forEach(f => console.log('   ', f[0], f[1])); saf.items.forEach(i => console.log('    -', i.sev, i.unit, i.text));
}
