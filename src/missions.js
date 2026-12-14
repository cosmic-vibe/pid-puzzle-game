// ===== Design board missions (optional goals) and starter layouts =====
const LK = (id, a, b) => ({ id, from: a.split('.'), to: b.split('.') });
const MISSIONS = [
  { id: 'free', title: 'Free design', sub: 'Any chemicals, any equipment',
    brief: `<p>An empty site with every chemical and piece of equipment in the library. Add feeds, react, separate, recycle and sell. The solver balances mass and energy, sizes and prices every unit, and reviews the design for safety.</p><p>Open the chemical handbook to see what reacts with what, and what each chemical is worth.</p>`,
    units: {}, links: [] },
  { id: 'pg1', title: 'Glycol solution', sub: 'Reactor design, heat removal, runaway hazards', level: 'Mission 1',
    brief: `<p>A neighbouring plant buys aqueous propylene glycol for its evaporators. Make it from propylene oxide (PO) and water.</p>
<dl><dt>Product</dt><dd>At least 2,000 kg/h of propylene glycol (PG) as a solution of at least 15 wt% PG</dd><dt>Purity</dt><dd>PO below 0.01 wt% (100 ppm). PO is toxic and a carcinogen</dd><dt>Feeds</dt><dd>PO and process water from tanks at 1.5 bar and 25 °C. You set the flows</dd><dt>Chemistry</dt><dd>PO + H₂O → PG releases 92 kJ/mol. PO also reacts with PG to make dipropylene glycol (DPG), a less valuable by-product</dd><dt>Watch out</dt><dd>PO boils at 34 °C</dd></dl>`,
    hints: ['Pump both feeds up to reactor pressure. PO boils at 34 °C, so a reactor near 60 °C needs about 5 bar', 'Use 10 to 20 mol of water per mol of PO. The excess soaks up heat and keeps DPG down', 'An acid catalyst lets the reaction run at 50 to 70 °C, where cooling water can remove the heat', 'One stirred tank leaves some PO unreacted. A small tubular reactor after it finishes the job', 'Fit relief valves on the reactors'],
    units: {
      fpo: { type: 'feed', x: 90, y: 200, fixed: 1, edit: ['flow'], cfg: { name: 'PO tank', comp: { PO: 100 }, basis: 'mass', flow: 2000, T: 25, P: 1.5 } },
      fw: { type: 'feed', x: 90, y: 420, fixed: 1, edit: ['flow'], cfg: { name: 'Process water', comp: { H2O: 100 }, basis: 'mass', flow: 9000, T: 25, P: 1.5 } },
      prod: { type: 'product', x: 1290, y: 300, fixed: 1, edit: [], cfg: { name: 'Glycol solution to customer', dest: 'sell', sp: 'PG', purity: 15 } } },
    links: [],
    spec: { unit: 'prod', sp: 'PG', purity: 15, rate: 2000, maxImp: { PO: 0.01 }, yieldOf: 'PO' },
    ref: { units: { pa: { type: 'pump', x: 220, y: 210, cfg: { P: 6 } }, pb: { type: 'pump', x: 220, y: 430, cfg: { P: 6 } },
      r1: { type: 'cstr', x: 520, y: 300, cfg: { V: 15, mode: 'iso', T: 60, P: 5, cat: 'acid', psv: true } },
      r2: { type: 'pfr', x: 850, y: 300, cfg: { V: 5, mode: 'adiabatic', T: 60, P: 4.5, cat: 'acid', psv: true } } },
      flows: { fpo: 2000, fw: 9300 },
      links: [LK('a', 'fpo.out', 'pa.in'), LK('b', 'fw.out', 'pb.in'), LK('c', 'pa.out', 'r1.in'), LK('d', 'pb.out', 'r1.in'), LK('e', 'r1.out', 'r2.in'), LK('f', 'r2.out', 'prod.in')] } },
  { id: 'pg2', title: 'Pure propylene glycol', sub: 'Separation trains, vacuum distillation, recycle', level: 'Mission 2',
    brief: `<p>Now make food-grade propylene glycol. Same chemistry, but the customer wants it pure.</p>
<dl><dt>Product</dt><dd>At least 1,800 kg/h of PG at 99.5 wt% or better</dd><dt>By-product</dt><dd>DPG at 98 wt% sells for about $1.50/kg</dd><dt>Feeds</dt><dd>PO and fresh water at 1.5 bar and 25 °C</dd><dt>Waste</dt><dd>Wastewater costs money to treat, and organics in it cost far more</dd><dt>Watch out</dt><dd>Glycols degrade above about 200 °C</dd></dl>`,
    hints: ['Start from your Mission 1 reactors', 'Boil the water off first: water is the light key and PG the heavy key', 'Recycle the recovered water to the reactor instead of buying fresh. Purge a little so impurities cannot build up', 'Separate PG from DPG in a second column', 'Run the glycol columns under vacuum (0.1 to 0.3 bar) to keep the reboilers below 200 °C'],
    units: {
      fpo: { type: 'feed', x: 70, y: 160, fixed: 1, edit: ['flow'], cfg: { name: 'PO tank', comp: { PO: 100 }, basis: 'mass', flow: 2000, T: 25, P: 1.5 } },
      fw: { type: 'feed', x: 70, y: 330, fixed: 1, edit: ['flow'], cfg: { name: 'Fresh water', comp: { H2O: 100 }, basis: 'mass', flow: 700, T: 25, P: 1.5 } },
      prod: { type: 'product', x: 1310, y: 200, fixed: 1, edit: [], cfg: { name: 'PG product', dest: 'sell', sp: 'PG', purity: 99.5 } },
      dpg: { type: 'product', x: 1310, y: 560, fixed: 1, edit: [], cfg: { name: 'DPG by-product', dest: 'sell', sp: 'DPG', purity: 98 } },
      ww: { type: 'product', x: 1310, y: 740, fixed: 1, edit: [], cfg: { name: 'Wastewater treatment', dest: 'waste' } } },
    links: [],
    spec: { unit: 'prod', sp: 'PG', purity: 99.5, rate: 1800, yieldOf: 'PO' },
    ref: { units: { pa: { type: 'pump', x: 190, y: 170, cfg: { P: 6 } }, pb: { type: 'pump', x: 190, y: 340, cfg: { P: 6 } }, pc: { type: 'pump', x: 250, y: 700, cfg: { P: 6 } },
      m: { type: 'mixer', x: 320, y: 260, cfg: {} },
      r1: { type: 'cstr', x: 460, y: 260, cfg: { V: 15, mode: 'iso', T: 60, P: 5, cat: 'acid', psv: true } },
      r2: { type: 'pfr', x: 650, y: 288, cfg: { V: 5, mode: 'adiabatic', T: 60, P: 4.5, cat: 'acid', psv: true } },
      c1: { type: 'column', x: 840, y: 360, cfg: { lk: 'H2O', hk: 'PG', rlk: 99.9, rhk: 99.9, Rf: 1.3, P: 0.3, cond: 'total', psv: true } },
      sp: { type: 'splitter', x: 960, y: 700, cfg: { frac: 3 } },
      c2: { type: 'column', x: 1110, y: 380, cfg: { lk: 'PG', hk: 'DPG', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: 0.1, cond: 'total', psv: true } } },
      flows: { fpo: 2000, fw: 700 },
      links: [LK('a', 'fpo.out', 'pa.in'), LK('b', 'fw.out', 'pb.in'), LK('c', 'pa.out', 'm.in'), LK('d', 'pb.out', 'm.in'), LK('e', 'm.out', 'r1.in'), LK('f', 'r1.out', 'r2.in'), LK('g', 'r2.out', 'c1.in'),
        LK('h', 'c1.dist', 'sp.in'), LK('i', 'sp.out2', 'ww.in'), LK('j', 'sp.out1', 'pc.in'), LK('k', 'pc.out', 'm.in'), LK('l', 'c1.bott', 'c2.in'), LK('n', 'c2.dist', 'prod.in'), LK('o', 'c2.bott', 'dpg.in')] } },
  { id: 'hda', title: 'Benzene from toluene', sub: 'Gas recycle, purge, furnaces, heat integration', level: 'Mission 3',
    brief: `<p>Turn toluene into benzene by hydrodealkylation, the classic process design problem.</p>
<dl><dt>Product</dt><dd>At least 8,000 kg/h of benzene at 99.5 wt% or better</dd><dt>Feeds</dt><dd>Toluene at 1.5 bar. Hydrogen (95 mol% H₂, 5 % methane) at 36 bar</dd><dt>Chemistry</dt><dd>C₇H₈ + H₂ → C₆H₆ + CH₄ in the gas phase at 600 to 700 °C and about 35 bar, with no catalyst. Benzene also slowly turns into biphenyl and hydrogen</dd><dt>Outlets</dt><dd>Fuel gas and heavy fuel are worth their heating value</dd><dt>Watch out</dt><dd>Above about 700 °C the aromatics crack and coke the reactor. Benzene is a carcinogen</dd></dl>`,
    hints: ['Keep at least 5 mol of hydrogen per mol of aromatics at the reactor inlet, using a recycle gas loop with a compressor', 'Methane is made by the reaction and comes in with the hydrogen. Purge part of the recycle gas or it builds up forever', 'Heat the reactor feed with the hot reactor effluent first. A furnace then only has to top it up', 'Cool the effluent and split gas from liquid in a flash drum near 38 °C', 'Distil out dissolved gases, then benzene, then recycle the toluene and send biphenyl to fuel', 'Stop at about 75 % conversion per pass. Pushing harder turns benzene into biphenyl'],
    units: {
      ftol: { type: 'feed', x: 70, y: 140, fixed: 1, edit: ['flow'], cfg: { name: 'Toluene', comp: { TOL: 100 }, basis: 'mass', flow: 11057, T: 25, P: 1.5 } },
      fh2: { type: 'feed', x: 70, y: 330, fixed: 1, edit: ['flow'], cfg: { name: 'Hydrogen', comp: { H2: 95, CH4: 5 }, basis: 'mole', flow: 520, T: 25, P: 36 } },
      bz: { type: 'product', x: 1320, y: 420, fixed: 1, edit: [], cfg: { name: 'Benzene product', dest: 'sell', sp: 'BEN', purity: 99.5 } },
      fg: { type: 'product', x: 1320, y: 250, fixed: 1, edit: [], cfg: { name: 'Fuel gas', dest: 'fuel' } },
      hv: { type: 'product', x: 1320, y: 740, fixed: 1, edit: [], cfg: { name: 'Heavy fuel', dest: 'fuel' } } },
    links: [],
    spec: { unit: 'bz', sp: 'BEN', purity: 99.5, rate: 8000, yieldOf: 'TOL' },
    ref: { units: {
      p1: { type: 'pump', x: 190, y: 150, cfg: { P: 36 } }, m1: { type: 'mixer', x: 310, y: 320, cfg: {} },
      fe: { type: 'hx', x: 440, y: 320, cfg: { Tc: 500 } }, fur: { type: 'heater', x: 580, y: 320, cfg: { T: 630 } },
      r: { type: 'pfr', x: 760, y: 320, cfg: { V: 45, mode: 'adiabatic', T: 650, P: 35, cat: '', psv: true } },
      cl: { type: 'heater', x: 440, y: 480, cfg: { T: 38 } }, f1: { type: 'flash', x: 640, y: 540, cfg: { mode: 'TP', T: 38, P: 33, psv: true } },
      sp: { type: 'splitter', x: 760, y: 140, cfg: { frac: 12 } }, k1: { type: 'comp', x: 900, y: 140, cfg: { P: 36 } },
      c1: { type: 'column', x: 850, y: 560, cfg: { lk: 'CH4', hk: 'BEN', rlk: 99.9, rhk: 99.9, Rf: 1.3, P: 10, cond: 'partial', psv: true } },
      c2: { type: 'column', x: 1020, y: 560, cfg: { lk: 'BEN', hk: 'TOL', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: 1.5, cond: 'total', psv: true } },
      c3: { type: 'column', x: 1190, y: 600, cfg: { lk: 'TOL', hk: 'BIP', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: 1.5, cond: 'total', psv: true } },
      p2: { type: 'pump', x: 1300, y: 300, cfg: { P: 36 } } },
      flows: { ftol: 11057, fh2: 230 * (0.95 * 2.016 + 0.05 * 16.043) },
      links: [LK('a', 'ftol.out', 'p1.in'), LK('b', 'p1.out', 'm1.in'), LK('c', 'fh2.out', 'm1.in'), LK('d', 'm1.out', 'fe.cin'), LK('e', 'fe.cout', 'fur.in'), LK('f', 'fur.out', 'r.in'),
        LK('g', 'r.out', 'fe.hin'), LK('h', 'fe.hout', 'cl.in'), LK('i', 'cl.out', 'f1.in'), LK('j', 'f1.vap', 'sp.in'), LK('k', 'sp.out2', 'fg.in'), LK('l', 'sp.out1', 'k1.in'), LK('m', 'k1.out', 'm1.in'),
        LK('n', 'f1.liq', 'c1.in'), LK('o', 'c1.dist', 'fg.in'), LK('q', 'c1.bott', 'c2.in'), LK('r', 'c2.dist', 'bz.in'), LK('s', 'c2.bott', 'c3.in'), LK('t', 'c3.dist', 'p2.in'), LK('u', 'p2.out', 'm1.in'), LK('v', 'c3.bott', 'hv.in')] } },
];

// Build the full flowsheet of a mission's reference design
function refSheet(m) {
  const fs = { units: JSON.parse(JSON.stringify(m.units)), links: m.ref.links.map(l => ({ ...l })) };
  for (const id in m.ref.units) fs.units[id] = JSON.parse(JSON.stringify(m.ref.units[id]));
  for (const id in m.ref.flows) fs.units[id].cfg.flow = m.ref.flows[id];
  return fs;
}

// Score a solved flowsheet against a mission
function missionScore(m, fs, sol, eco, saf, refEco, refYield) {
  const sp = m.spec, r = sol.units[sp.unit], s = r && r.inS, find = [];
  const mass = s ? massOf(s) : 0, i = SI[sp.sp], made = s ? s.n[i] * SPECIES[i].mw : 0, pur = mass > 0 ? made / mass * 100 : 0;
  let specOK = sol.converged && pur >= sp.purity && made >= sp.rate;
  for (const k in (sp.maxImp || {})) { const w = mass > 0 ? s.n[SI[k]] * SPECIES[SI[k]].mw / mass * 100 : 0; if (w > sp.maxImp[k]) { specOK = false; find.push(['bad', `${SPECIES[SI[k]].name} in the product is ${w.toFixed(3)} wt%, above the ${sp.maxImp[k]} wt% limit.`]); } }
  if (!sol.converged) find.push(['bad', 'The flowsheet did not converge.']);
  find.push([made >= sp.rate ? 'good' : 'bad', `Made ${Math.round(made).toLocaleString('en-US')} kg/h of ${SPECIES[i].name.toLowerCase()} (target ${sp.rate.toLocaleString('en-US')}).`]);
  find.push([pur >= sp.purity ? 'good' : 'bad', `Product purity ${pur.toFixed(2)} wt% (target ${sp.purity}).`]);
  const feedRaw = Object.keys(fs.units).filter(id => fs.units[id].type === 'feed').reduce((a, id) => { const o = sol.units[id] && sol.units[id].outs.out; return a + (o ? o.n[SI[sp.yieldOf]] * SPECIES[SI[sp.yieldOf]].mw : 0); }, 0);
  const yld = feedRaw > 0 ? made / feedRaw : 0;
  const S = saf.score;
  const E = Math.max(0, Math.min(100, 82 + 18 * (eco.npv - refEco.npv) / Math.max(Math.abs(refEco.npv), 1e6)));
  const Y = refYield > 0 ? Math.max(0, Math.min(100, 100 * yld / refYield)) : 0;
  const fails = saf.items.filter(x => x.sev === 'fail' || x.sev === 'err').length;
  const pass = specOK && fails === 0;
  const total = Math.round(0.4 * S + 0.35 * E + 0.25 * Y);
  return { pass, specOK, S: Math.round(S), E: Math.round(E), Y: Math.round(Y), total, stars: !pass ? 0 : total >= 93 ? 3 : total >= 80 ? 2 : 1, yld, find, made, pur };
}

if (typeof module !== 'undefined') module.exports = { MISSIONS, refSheet, missionScore };
