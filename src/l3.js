// ===== Level 3: Unload the fuel oil tanker (positive displacement pump, relief) =====
(() => {
const RHO_O = 950, NU = 1500e-6;                  // heavy fuel oil at 15 C
const GEAR = [20, 35, 50];                        // m3/h rated, max 10 bar diff
const CENT = [{ Q: 45, H: 35 }, { Q: 70, H: 45 }];
const SETS = [6, 8, 10];
const DESIGN = 10;                                // barg line rating
const TA = Math.PI * 2 * 2;                       // T-201 area, 4 m dia
const D = 0.0779, LEN = 40, KF = 6, PA = Math.PI * D * D / 4;
const fricHead = Q => { if (Q <= 0) return 0; const v = Q / 3600 / PA, Re = v * D / NU, f = Re < 2000 ? 64 / Re : 0.3164 / Math.pow(Re, 0.25); return (f * LEN / D + KF) * v * v / (2 * G); };
const gearKW = Q => Q / 3600 * DESIGN * 1e5 / 0.75 / 1000;
const centShaft = p => RHO_O * G * p.Q / 3600 * p.H / 0.65 / 1000;
const START = m => m === 'pro' ? 3.9 : 3.4, OVER = 4.9, TANKER = 20;
const reliefCap = (a, p) => liqRelief(a, p, RHO_O);
const autoOrif = (Q, set) => (ORIFICES.find(o => reliefCap(o.a, set * 1.1) >= Q) || ORIFICES[ORIFICES.length - 1]).l;

function pumpOf(d) { return d.gear ? { kind: 'gear', Q: d.gear.Q } : d.cent ? { kind: 'cent', ...d.cent } : null; }
function costItems(d) {
  const it = [];
  if (d.gear) { const kw = motorFor(gearKW(d.gear.Q)); it.push({ name: `Gear pump P-201, ${tok('Q', d.gear.Q)}`, c: 1.5 * pumpCost(d.gear.Q) }, { name: `Motor, ${tok('W', kw)}`, c: motorCost(kw) }); }
  if (d.cent) { const kw = motorFor(centShaft(d.cent)); it.push({ name: `Centrifugal pump P-201, ${tok('Q', d.cent.Q)} at ${tok('H', d.cent.H)}`, c: pumpCost(d.cent.Q) }, { name: `Motor, ${tok('W', kw)}`, c: motorCost(kw) }); }
  if (d.psv) { const o = ORIFICES.find(o => o.l === d.psv.orifice); it.push({ name: `Relief valve PSV-201, orifice ${o.l}`, c: HAND * o.c }); }
  if (d.lsh) it.push({ name: 'High level switch LSH-201 and pump stop', c: HAND * 4500 });
  return it;
}
function validate(d) {
  const errs = [], warns = [], t = d.topo;
  if (d.gear && d.cent) errs.push('Use one pump only for this transfer.');
  if (!t.pathOK) errs.push('Oil cannot reach the tank yet. Connect the tanker outlet to a pump suction and the pump discharge to the tank inlet.');
  if (d.psv && !t.psvOn) warns.push('PSV-201 must take its inlet from the pump discharge.');
  if (d.psv && t.psvOn && !t.psvBack) warns.push('PSV-201 outlet goes nowhere. Pipe it back to the tanker or the pump suction.');
  if (d.lsh && !t.lshOK) warns.push('LSH-201 must be connected to the tank level tap and to the pump.');
  return { errs, warns };
}

function createSim(d, mode) {
  const t = d.topo, p = pumpOf(d), pro = mode === 'pro';
  const st = { t: 0, level: START(mode), tankerV: TANKER, Q: 0, Qr: 0, Pd: 0, kw: 0, running: true, stopT: null, hvClosed: false, events: [], hist: [], done: false, moved: 0 };
  const acc = { overP: false, overflow: false, lift: 0, energy: 0, maxP: 0, stopLevel: null, dry: 0 };
  const ev = makeEvents(st);
  const psvA = d.psv && t.psvOn ? ORIFICES.find(o => o.l === d.psv.orifice).a : 0;
  const lshOK = d.lsh && t.lshOK;
  function step(dt) {
    if (st.done) return;
    const m = st.t / 60;
    if (!st.hvClosed && m >= 12 && m < 13.5) { st.hvClosed = true; ev('fault', 'An operator closes block valve HV-201 at the tank inlet by mistake.'); }
    if (st.hvClosed && m >= 13.5) { st.hvClosed = false; ev('info', 'HV-201 is opened again.'); }
    const tankerLvl = 1.8 * st.tankerV / TANKER;
    const statH = Math.max(0, 5.2 - tankerLvl);                  // to the top inlet of T-201
    st.Q = 0; st.Qr = 0; st.Pd = 0;
    if (st.running && p && t.pathOK && st.tankerV > 0.05) {
      if (p.kind === 'gear') {
        const Qp = p.Q * (1 - 0.02 * Math.min(1, st.Pd / DESIGN));
        if (st.hvClosed) {
          if (psvA) { let P = d.psv.set; const cap = reliefCap(psvA, d.psv.set * 1.1); P = cap >= Qp ? d.psv.set * (1 + 0.1 * Qp / cap) : Math.min(16, d.psv.set * 1.1 * Math.pow(Qp / cap, 2)); st.Pd = P; st.Qr = Qp; }
          else st.Pd = 16;
        } else {
          const need = headToBar(statH + fricHead(Qp), RHO_O);
          if (psvA && need > d.psv.set) {
            let lo = 0, hi = Qp; for (let i = 0; i < 40; i++) { const q = (lo + hi) / 2, P = headToBar(statH + fricHead(q), RHO_O); const r = reliefCap(psvA, P) * Math.min(1, Math.max(0, (P - d.psv.set) / (0.1 * d.psv.set))); if (q + r > Qp) hi = q; else lo = q; }
            st.Q = lo; st.Pd = headToBar(statH + fricHead(lo), RHO_O); st.Qr = Qp - lo;
          } else { st.Q = Qp; st.Pd = need; }
        }
        st.kw = (st.Q + st.Qr) / 3600 * st.Pd * 1e5 / 0.75 / 1000 / 0.9 + 0.3;
      } else {
        const CQ = 0.4, CH = 0.6;
        const Hp = q => CH * (1.2 * p.H - 0.2 * p.H * Math.pow(q / (CQ * p.Q), 2));
        if (!st.hvClosed) { let lo = 0, hi = 2 * p.Q; for (let i = 0; i < 40; i++) { const q = (lo + hi) / 2; if (Hp(q) - statH - fricHead(q) > 0) lo = q; else hi = q; } st.Q = lo; }
        st.Pd = headToBar(Math.max(0, Hp(st.Q)), RHO_O);
        if (psvA && st.Pd > d.psv.set) st.Qr = 0.5;
        st.kw = Math.max(centShaft(p) * 0.35, RHO_O * G * st.Q / 3600 * Hp(st.Q) / (0.65 * 0.12) / 1000) / 0.9;
      }
    } else st.kw = 0;
    acc.maxP = Math.max(acc.maxP, st.Pd);
    if (st.Pd > DESIGN + 0.01 && !psvA && !acc.overP) { acc.overP = true; ev('fail', `The pump drove the blocked line to ${tok('P', st.Pd.toFixed(1))}, past its ${tok('P', DESIGN)} rating, with no relief valve. The line ruptures.`); st.running = false; }
    if (psvA && st.Pd > DESIGN * 1.1 + 0.01 && !acc.overP) { acc.overP = true; ev('fail', `Discharge reached ${tok('P', st.Pd.toFixed(1))}. PSV-201 is too small to pass the pump’s full flow.`); st.running = false; }
    if (st.Qr > 0.1) { if (acc.lift === 0) ev('alarm', 'PSV-201 lifts and returns oil to the suction side.'); acc.lift += dt; }
    const back = t.psvBack === 'tanker' ? st.Qr : 0;
    st.tankerV = Math.max(0, st.tankerV - (st.Q + back * 0 + (t.psvBack === 'tanker' ? 0 : 0)) / 3600 * dt + 0);
    st.level += st.Q / 3600 * dt / TA; st.moved += st.Q / 3600 * dt;
    if (st.level >= OVER && !acc.overflow) { acc.overflow = true; ev('fail', 'Storage tank T-201 overflowed. Heavy fuel oil spills into the bund.'); st.running = false; }
    if (lshOK && st.running && st.level >= d.lsh.set) { st.running = false; acc.stopLevel = st.level; ev('trip', `LSH-201 stops the pump at ${tok('L', st.level.toFixed(2))}.`); }
    if (st.running && st.tankerV <= 0.05) { acc.dry += dt; if (acc.dry > 60) { st.running = false; ev('bad', 'The tanker is empty and the pump ran dry for a minute.'); } }
    if (st.running) acc.energy += st.kw * dt;
    if (!st.running && st.stopT == null) st.stopT = st.t;
    st.t += dt;
    if (Math.round(st.t) % 10 === 0) st.hist.push({ t: st.t, L: st.level, Q: st.Q, P: st.Pd });
    if ((st.stopT != null && st.t > st.stopT + 120) || st.t > 90 * 60) st.done = true;
  }
  return { st, acc, step, design: d, mode };
}
function lifecycle(sim) {
  const capex = costItems(sim.design).reduce((a, b) => a + b.c, 0);
  const kWh = sim.acc.energy / 3600, perYear = kWh * 300; // 300 tanker loads a year
  return Object.assign(lifecycleOf(capex, perYear * ELEC), { avgKW: sim.acc.energy / Math.max(1, sim.st.stopT || sim.st.t) });
}
function score(sim, refTotal) {
  const d = sim.design, a = sim.acc, st = sim.st, t = d.topo, f = [], fails = []; let S = 100;
  const pen = (n, s) => { S -= n; f.push({ k: 'bad', t: s, n: -n }); }, good = s => f.push({ k: 'good', t: s });
  if (d.gear) { if (!(d.psv && t.psvOn)) pen(40, 'A positive displacement pump keeps pushing the same flow whatever the pressure, so it must have a relief valve on its discharge.'); else good('PSV-201 protects the discharge line from the gear pump.'); }
  if (d.cent) f.push({ k: 'info', t: `A centrifugal pump loses most of its flow and efficiency on oil this thick (${tok('C', 1500)}).` });
  if (d.psv && t.psvOn) { if (!t.psvBack) pen(15, 'PSV-201 discharges oil to grade. Route relief back to the tanker or the pump suction.'); else if (t.psvBack === 'suction') f.push({ k: 'info', t: 'Relief returns straight to the pump suction. That is fine for a short block like this, but long relief heats the oil. Returning to the tanker is better.' }); }
  if (!(d.lsh && t.lshOK)) pen(25, 'Nothing stops the pump at high level. The tank cannot take the whole tanker, so it relies on an operator watching the gauge.');
  else good(`LSH-201 stopped the pump at ${tok('L', (a.stopLevel || st.level).toFixed(2))}, short of the ${tok('L', OVER)} overflow.`);
  if (a.overP) fails.push('The discharge line was overpressured.');
  if (a.overflow) fails.push('The storage tank overflowed.');
  const start = START(sim.mode), usable = 4.75 - start;
  const fillFrac = Math.min(1, Math.max(0, (Math.min(st.level, 4.75) - start) / usable));
  const runMin = (st.stopT || st.t) / 60, rate = st.moved / Math.max(1e-6, runMin / 60);
  const rateS = Math.max(0, Math.min(1, (rate - 15) / 15));
  f.push({ k: rateS >= 1 ? 'good' : 'bad', t: `Average transfer rate ${tok('Q', rate.toFixed(0))} (full marks at ${tok('Q', 30)}, none below ${tok('Q', 15)}).` });
  f.push({ k: fillFrac > 0.85 ? 'good' : 'bad', t: `The tank was filled to ${tok('L', st.level.toFixed(2))}, using ${Math.round(fillFrac * 100)}% of its safe space up to ${tok('L', 4.75)}.` });
  const lc = lifecycle(sim);
  return finalScore(S, 60 * rateS + 40 * fillFrac, costScore(refTotal, lc.total), fails, f, lc, { rate, fillFrac });
}
function refDesign() {
  return { gear: { Q: 35 }, cent: null, psv: { set: 10, orifice: autoOrif(35, 10) }, lsh: { set: 4.7 }, topo: { pathOK: true, psvOn: true, psvBack: 'tanker', lshOK: true } };
}

const LV = {
  id: 'l3', num: 3, title: 'Unload the oil tanker', concepts: 'Positive displacement pumps, viscosity, relief',
  brief: () => `<p>A road tanker has delivered ${tok('V', TANKER)} of heavy fuel oil. Pump it into storage tank T-201 at ${tok('Q', 30)} or better, fill the tank as far as is safe, and never let it overflow. The oil is cold and as thick as honey.</p>
  <dl><dt>Oil</dt><dd>Heavy fuel oil at ${tok('T', 15)}, viscosity ${tok('C', 1500)}, density 950 kg/m³</dd>
  <dt>Tanker</dt><dd>TK-200 at grade, ${tok('V', TANKER)} on board</dd>
  <dt>Tank</dt><dd>T-201, ${tok('L', 4.0)} diameter, overflow at ${tok('L', OVER)}, fill no higher than ${tok('L', 4.75)}. The gauge reads ${tok('L', 3.4)} now</dd>
  <dt>Line</dt><dd>80 mm pipe, 40 m long, rated ${tok('P', DESIGN)}. Block valve HV-201 sits at the tank inlet</dd>
  <dt>Cost basis</dt><dd>Installed capital plus electricity for 300 tanker loads a year, over 10 years</dd></dl>`,
  proNote: 'Pro mode: no hints, manual relief valve sizing, and the tank gauge is wrong. T-201 actually holds 3.9 m.',
  studentNote: 'Student mode: hints are on and the relief valve can size itself.',
  items: {
    gear: { sym: 'pdp', tag: 'P-201', name: 'Gear pump', note: 'Positive displacement', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [28, 0, 'p', 'out', 'r'], sig: [0, 30, 's', 'in', 'd'] } },
    cent: { sym: 'pump', tag: 'P-201', name: 'Centrifugal pump', note: 'Fine for water', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [0, -28, 'p', 'out', 'u'], sig: [24, 22, 's', 'in', 'r'] } },
    psv: { sym: 'psv', tag: 'PSV-201', name: 'Relief valve', note: 'Opens above its set pressure', ports: { in: [0, 26, 'p', 'in', 'd'], out: [26, 0, 'p', 'out', 'r'] } },
    lsh: { sym: 'bubble', letters: 'LSH', loop: '201', tag: 'LSH-201', name: 'High level switch', note: 'Stops the pump at high level', ports: { pv: [22, 0, 's', 'in', 'r'], trip: [-22, 0, 's', 'out', 'l'] } },
  },
  fixed: {
    tanker: { tag: 'TK-200', ports: { out: [200, 440, 'p', 'out', 'r'], ret: [120, 360, 'p', 'in', 'u'] } },
    tank: { tag: 'T-201', ports: { in: [700, 80, 'p', 'in', 'l'], lt: [740, 300, 's', 'out', 'l'] } },
  },
  allowed: ['tanker.out>gear.in', 'tanker.out>cent.in', 'gear.out>tank.in', 'cent.out>tank.in', 'gear.out>psv.in', 'cent.out>psv.in', 'psv.out>tanker.ret', 'psv.out>gear.in', 'psv.out>cent.in', 'tank.lt>lsh.pv', 'lsh.trip>gear.sig', 'lsh.trip>cent.sig'],
  multiIn: { 'gear.in': 1, 'cent.in': 1 }, multiOut: { 'gear.out': 1, 'cent.out': 1 },
  defCfg: { gear: () => ({ Q: 35 }), cent: () => ({ Q: 70, H: 45 }), psv: () => ({ set: 10, orifice: 'auto' }), lsh: () => ({ set: 4.7 }) },
  defPos: { gear: [340, 440], cent: [340, 440], psv: [460, 330], lsh: [600, 300] },
  fixedArt(live) {
    const L = live ? live.L : START(mode), top = 120, bot = 460, H = 5.0, ly = bot - Math.min(L, H) / H * (bot - top), ofY = bot - OVER / H * (bot - top), mY = bot - 4.75 / H * (bot - top);
    const tv = live ? live.tv : TANKER, tl = 470 - 70 * tv / TANKER;
    return `<rect x="30" y="390" width="170" height="80" rx="38" class="sym"/><rect x="40" y="${tl}" width="150" height="${Math.max(0, 468 - tl)}" rx="10" fill="var(--oilf)"/><circle cx="60" cy="490" r="14" class="sym"/><circle cx="170" cy="490" r="14" class="sym"/>
    <text class="tag" x="40" y="525">TK-200 Road tanker</text><text class="small" x="40" y="541">${live ? U.V(tv) + ' left' : 'Heavy fuel oil, ' + U.V(TANKER)}</text>
    <rect x="750" y="${top}" width="200" height="${bot - top}" class="sym"/>
    <rect x="752" y="${ly}" width="196" height="${Math.max(0, bot - 1 - ly)}" fill="var(--oilf)"/><path d="M752 ${ly}H948" stroke="var(--oil)" stroke-width="2"/>
    <path d="M752 ${mY}H948" stroke="var(--mute)" stroke-dasharray="4 3"/><text class="small" x="880" y="${mY + 12}">max fill</text>
    <path d="M950 ${ofY}H975V540" class="pl" marker-end="url(#ar)"/><text class="small" x="958" y="${ofY - 10}">Overflow</text><text class="small" x="940" y="555">To bund</text>
    <text class="tag" x="770" y="250">T-201</text><text class="small" x="770" y="266">Fuel oil storage</text>
    <text class="tag" x="770" y="${Math.max(ly - 8, top + 14)}" style="fill:var(--oil)">${U.L(L)}</text><path d="M740 300H750" class="pl"/>
    <path d="M700 80H734M766 80H790V120" class="pl"/><path d="M734 70L766 90V70L734 90Z" class="sym" style="${live && live.hv ? 'fill:var(--red)' : ''}"/><text class="small" x="728" y="62">HV-201${live && live.hv ? ' closed' : ''}</text>`;
  },
  topo(S, linked, has) {
    const pk = has('gear') ? 'gear' : has('cent') ? 'cent' : null;
    const pathOK = !!pk && linked('tanker', 'out', pk, 'in') && linked(pk, 'out', 'tank', 'in');
    return { pathOK, psvOn: !!pk && has('psv') && linked(pk, 'out', 'psv', 'in'), psvBack: has('psv') ? (linked('psv', 'out', 'tanker', 'ret') ? 'tanker' : pk && linked('psv', 'out', pk, 'in') ? 'suction' : null) : null, lshOK: !!pk && has('lsh') && linked('tank', 'lt', 'lsh', 'pv') && linked('lsh', 'trip', pk, 'sig') };
  },
  design(S, t, m) {
    const c = k => S.items[k] && S.items[k].cfg;
    const psv = c('psv') ? { ...c('psv') } : null;
    const Qp = c('gear') ? c('gear').Q : c('cent') ? c('cent').Q * 0.4 : 35;
    if (psv && psv.orifice === 'auto') psv.orifice = m === 'pro' ? 'G' : autoOrif(Qp, psv.set);
    return { gear: c('gear') ? { ...c('gear') } : null, cent: c('cent') ? { ...c('cent') } : null, psv, lsh: c('lsh') ? { ...c('lsh') } : null, topo: t };
  },
  validate, costItems, createSim, score, refDesign, lifecycle,
  fields(id, c, d) {
    if (id === 'gear') return optsH('Rated flow (fixed displacement)', GEAR.map(q => optH('Q', q, c.Q, U.Q(q), U.W(motorFor(gearKW(q))), 'n')).join('')) + `<p class="muted">Delivers its rated flow at any pressure up to ${U.P(DESIGN)}. The motor is sized for that pressure. Friction in this line at ${U.Q(c.Q)}: about ${U.P(headToBar(fricHead(c.Q) + 4, RHO_O))}.</p>`;
    if (id === 'cent') return optsH('Rated flow and head (on water)', CENT.map(p => optH('pair', `${p.Q}|${p.H}`, `${c.Q}|${c.H}`, `${U.Q(p.Q)} at ${U.H(p.H)}`, U.W(motorFor(centShaft(p))), 'pair')).join('')) + '<p class="muted">Ratings are for water. Thick oil cuts the flow, head and efficiency of a centrifugal pump.</p>';
    if (id === 'psv') {
      const Q = d.gear ? d.gear.Q : 35;
      return selH('set', 'Set pressure', SETS.map(v => [v, U.P(v)]), c.set) + optsH('Orifice', (mode === 'student' ? optH('orifice', 'auto', c.orifice, 'Auto-size for this pump', autoOrif(Q, c.set)) : '') + ORIFICES.map(o => optH('orifice', o.l, c.orifice, `${o.l}: ${U.A(o.a)}`, U.Q(reliefCap(o.a, c.set * 1.1)))).join('')) + `<p class="muted">Capacity of oil at 110% of set pressure. The relief must pass the pump’s full ${U.Q(Q)} when the outlet is blocked.</p>`;
    }
    if (id === 'lsh') return selH('set', 'Stop point', [4.3, 4.4, 4.5, 4.6, 4.7, 4.8].map(v => [v, U.L(v)]), c.set) + `<p class="muted">Overflow is at ${U.L(OVER)}. Filling above ${U.L(4.75)} leaves no margin.</p>`;
    return '';
  },
  refLayout(pro) {
    return { items: { gear: { x: 340, y: 440, cfg: { Q: 35 } }, psv: { x: 460, y: 330, cfg: { set: 10, orifice: pro ? autoOrif(35, 10) : 'auto' } }, lsh: { x: 600, y: 300, cfg: { set: 4.7 } } },
      edges: [['tanker.out', 'gear.in'], ['gear.out', 'tank.in'], ['gear.out', 'psv.in'], ['psv.out', 'tanker.ret'], ['tank.lt', 'lsh.pv'], ['lsh.trip', 'gear.sig']].map(([a, b], i) => ({ from: a.split('.'), to: b.split('.'), kind: i < 4 ? 'p' : 's' })) };
  },
  live(sim) {
    const st = sim.st;
    return { L: st.level, tv: st.tankerV, hv: st.hvClosed, flowing: e => (e.to[0] === 'psv' || e.from[0] === 'psv') ? st.Qr > 0.1 : st.Q + st.Qr > 0.3 && !(e.to[0] === 'tank' && st.hvClosed), sym: {
      gear: { run: st.running && st.Q + st.Qr > 0.1, trip: !st.running && st.t > 1 ? 'STOPPED' : '' }, cent: { run: st.running && st.Q > 0.1, trip: !st.running && st.t > 1 ? 'STOPPED' : '' },
      psv: { relief: st.Qr > 0.1 }, lsh: { trip: !st.running && sim.acc.stopLevel != null } } };
  },
  readouts: st => [['T-201', tok('L', st.level.toFixed(2))], ['Flow', tok('Q', st.Q.toFixed(1))], ['Discharge', tok('P', st.Pd.toFixed(2))], ['Moved', tok('V', st.moved.toFixed(1))], ['Power', tok('W', st.kw.toFixed(1))]],
  trends: [
    { label: 'T-201 level', u: 'L', vmax: 5, get band() { return [4.5, 4.75]; }, series: [['L', '--oil']] },
    { label: 'Discharge pressure', u: 'P', vmax: 16, series: [['P', '--red']] },
  ],
  hints(S, t) {
    const I = S.items;
    return [
      [!!(I.gear || I.cent), 'Choose a pump. Think about how thick this oil is'],
      [t.pathOK, 'Connect the tanker outlet to the pump suction, and the discharge to the tank'],
      [t.psvOn && t.psvBack, 'What happens if someone closes HV-201 while the pump runs? Protect the line, and route the relief back'],
      [t.lshOK, 'The tank cannot hold the whole tanker. Stop the pump automatically'],
    ];
  },
  debrief(sim) {
    return `<p>Thick oil needs a positive displacement pump. A gear pump moves a fixed volume each turn, so it delivers ${tok('Q', 35)} whatever the friction. A centrifugal pump rated on water loses more than half its flow and most of its efficiency at ${tok('C', 1500)}.</p>
    <p>The same property makes a PD pump dangerous: against a closed valve it keeps pushing until something breaks. Every PD pump needs a relief valve on its discharge, set at or below the line rating and big enough for the full pump flow, returning to the source or the suction. A pressure switch alone is not enough.</p>
    <p>Finally, check the receiving tank before you start. T-201 cannot take the whole load, so a high level switch that stops the pump is essential. In Pro mode the gauge is wrong as well, and only the automatic stop saves the day.</p>`;
  },
};
LEVELS.push(LV);
})();
