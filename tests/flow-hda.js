const C = require('../src/chem.js'); Object.assign(globalThis, C);
const F = require('../src/flow.js'); const { show, L } = require('./flow-pg.js');
const a = process.argv.slice(2).map(Number);
const V = a[0] || 30, purge = a[1] || 10, Tin = a[2] || 620, h2 = a[3] || 220;
const fs = { units: {
  tol: { type: 'feed', cfg: { comp: { TOL: 100 }, basis: 'mole', flow: 11057, T: 25, P: 1.5 } },
  hyd: { type: 'feed', cfg: { comp: { H2: 95, CH4: 5 }, basis: 'mole', flow: h2 * (0.95 * 2.016 + 0.05 * 16.04), T: 25, P: 36 } },
  p1: { type: 'pump', cfg: { P: 36 } },
  m1: { type: 'mixer', cfg: {} },
  fe: { type: 'hx', cfg: { Tc: 500 } },
  fur: { type: 'heater', cfg: { T: Tin } },
  r: { type: 'pfr', cfg: { V, mode: 'adiabatic', T: 650, P: 35, cat: '', psv: true } },
  cl: { type: 'heater', cfg: { T: 38 } },
  f1: { type: 'flash', cfg: { mode: 'TP', T: 38, P: 33, psv: true } },
  sp: { type: 'splitter', cfg: { frac: purge } },
  k1: { type: 'comp', cfg: { P: 36 } },
  fg: { type: 'product', cfg: { dest: 'fuel' } },
  c1: { type: 'column', cfg: { lk: 'CH4', hk: 'BEN', rlk: 99.9, rhk: 99.9, Rf: 1.3, P: 10, cond: 'partial', psv: true } },
  fg2: { type: 'product', cfg: { dest: 'fuel' } },
  c2: { type: 'column', cfg: { lk: 'BEN', hk: 'TOL', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: 1.5, cond: 'total', psv: true } },
  bz: { type: 'product', cfg: { dest: 'sell', sp: 'BEN', purity: 99.5 } },
  c3: { type: 'column', cfg: { lk: 'TOL', hk: 'BIP', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: 1.5, cond: 'total', psv: true } },
  p2: { type: 'pump', cfg: { P: 36 } },
  hv: { type: 'product', cfg: { dest: 'fuel' } },
}, links: [
  L('s1', 'tol.out', 'p1.in'), L('s2', 'p1.out', 'm1.in'), L('s3', 'hyd.out', 'm1.in'), L('s4', 'm1.out', 'fe.cin'), L('s5', 'fe.cout', 'fur.in'), L('s6', 'fur.out', 'r.in'),
  L('s7', 'r.out', 'fe.hin'), L('s8', 'fe.hout', 'cl.in'), L('s9', 'cl.out', 'f1.in'), L('s10', 'f1.vap', 'sp.in'), L('s11', 'sp.out2', 'fg.in'), L('s12', 'sp.out1', 'k1.in'), L('s13', 'k1.out', 'm1.in'),
  L('s14', 'f1.liq', 'c1.in'), L('s15', 'c1.dist', 'fg2.in'), L('s16', 'c1.bott', 'c2.in'), L('s17', 'c2.dist', 'bz.in'), L('s18', 'c2.bott', 'c3.in'), L('s19', 'c3.dist', 'p2.in'), L('s20', 'p2.out', 'm1.in'), L('s21', 'c3.bott', 'hv.in')] };
const sol = F.solveFlowsheet(fs); show(fs, sol);
module.exports = fs;
