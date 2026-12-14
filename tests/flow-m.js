const C = require('../src/chem.js'); Object.assign(globalThis, C);
const F = require('../src/flow.js'); const { show, L } = require('./flow-pg.js');
const which = process.argv[2];
let fs;
if (which === 'm1') fs = { units: {
    po: { type: 'feed', cfg: { comp: { PO: 100 }, basis: 'mass', flow: 2000, T: 25, P: 1.5 } },
    w: { type: 'feed', cfg: { comp: { H2O: 100 }, basis: 'mass', flow: 9300, T: 25, P: 1.5 } },
    pa: { type: 'pump', cfg: { P: 6 } }, pb: { type: 'pump', cfg: { P: 6 } },
    r: { type: 'cstr', cfg: { V: +process.argv[3] || 15, mode: 'iso', T: +process.argv[4] || 60, P: 5, cat: 'acid', psv: true } },
    r2: { type: 'pfr', cfg: { V: +process.argv[5] || 5, mode: 'adiabatic', T: 60, P: 4.5, cat: 'acid', psv: true } },
    p: { type: 'product', cfg: { dest: 'sell', sp: 'PG', purity: 15 } } },
    links: [L('s1', 'po.out', 'pa.in'), L('s2', 'w.out', 'pb.in'), L('s3', 'pa.out', 'r.in'), L('s4', 'pb.out', 'r.in'), L('s5', 'r.out', 'r2.in'), L('s6', 'r2.out', 'p.in')] };
if (which === 'm2') fs = { units: {
    po: { type: 'feed', cfg: { comp: { PO: 100 }, basis: 'mass', flow: 2000, T: 25, P: 1.5 } },
    w: { type: 'feed', cfg: { comp: { H2O: 100 }, basis: 'mass', flow: 700, T: 25, P: 1.5 } },
    pa: { type: 'pump', cfg: { P: 6 } }, pb: { type: 'pump', cfg: { P: 6 } }, pc: { type: 'pump', cfg: { P: 6 } },
    m: { type: 'mixer', cfg: {} },
    r: { type: 'cstr', cfg: { V: 15, mode: 'iso', T: 60, P: 5, cat: 'acid', psv: true } },
    r2: { type: 'pfr', cfg: { V: 5, mode: 'adiabatic', T: 60, P: 4.5, cat: 'acid', psv: true } },
    c1: { type: 'column', cfg: { lk: 'H2O', hk: 'PG', rlk: 99.9, rhk: 99.9, Rf: 1.3, P: +process.argv[3] || 0.3, cond: 'total', psv: true } },
    sp: { type: 'splitter', cfg: { frac: 3 } }, ww: { type: 'product', cfg: { dest: 'waste' } },
    c2: { type: 'column', cfg: { lk: 'PG', hk: 'DPG', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: +process.argv[4] || 0.1, cond: 'total', psv: true } },
    p: { type: 'product', cfg: { dest: 'sell', sp: 'PG', purity: 99.5 } },
    d: { type: 'product', cfg: { dest: 'sell', sp: 'DPG', purity: 98 } } },
    links: [L('s1', 'po.out', 'pa.in'), L('s2', 'w.out', 'pb.in'), L('s3', 'pa.out', 'm.in'), L('s4', 'pb.out', 'm.in'), L('s5', 'm.out', 'r.in'), L('s6', 'r.out', 'r2.in'), L('s7', 'r2.out', 'c1.in'),
      L('s8', 'c1.dist', 'sp.in'), L('s9', 'sp.out2', 'ww.in'), L('s10', 'sp.out1', 'pc.in'), L('s11', 'pc.out', 'm.in'), L('s12', 'c1.bott', 'c2.in'), L('s13', 'c2.dist', 'p.in'), L('s14', 'c2.bott', 'd.in')] };
const sol = F.solveFlowsheet(fs); show(fs, sol);
