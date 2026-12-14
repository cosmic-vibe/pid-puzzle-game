// ===== Level 2: Keep users supplied (parallel pumps, check valves, cascade) =====
(() => {
const P2 = [{ Q: 30, H: 20 }, { Q: 50, H: 20 }, { Q: 70, H: 20 }, { Q: 50, H: 35 }];
const KV2 = [40, 80, 160];
const CV2 = { 40: 9000, 80: 13000, 160: 20000 };
const TUN = [
  { id: 'gentle', name: 'Gentle', kc: 1, ti: 10 }, { id: 'medium', name: 'Medium', kc: 8, ti: 2 },
  { id: 'aggressive', name: 'Aggressive', kc: 40, ti: 0.1 }, { id: 'ponly', name: 'P only', kc: 8, ti: 0 },
];
const AREA = Math.PI * 1.5 * 1.5, SP = 3.0;
const bandOf = m => m === 'pro' ? 0.1 : 0.2;
const pipeK = (0.02 * 60 / 0.1023 + 8) / (2 * G) / Math.pow(3600 * Math.PI * 0.1023 * 0.1023 / 4, 2);
const H0 = p => 1.2 * p.H, K = p => 0.2 * p.H / (p.Q * p.Q);
const shaft = p => RHO * G * (p.Q / 3600) * p.H / 0.65 / 1000;
const eff = (p, Q) => { const q = Q / p.Q; return Math.max(0.12, 0.65 * (1 - (q - 1) * (q - 1))); };
const npshr = (p, Q) => { const q = Q / p.Q; return 2 + 3 * q * q * q; };
const END = 60 * 60;

function demandAt(t) { const m = t / 60; return m < 10 ? 30 : m < 30 ? 50 : m < 45 ? 25 : 52; }

function costItems(d) {
  const it = [];
  for (const k of ['pumpA', 'pumpB']) if (d[k]) {
    const p = d[k], kw = motorFor(shaft(p));
    it.push({ name: `Pump ${k === 'pumpA' ? 'P-101A' : 'P-101B'}, ${tok('Q', p.Q)} at ${tok('H', p.H)}`, c: pumpCost(p.Q) });
    it.push({ name: `Motor, ${tok('W', kw)}`, c: motorCost(kw) });
  }
  if (d.chkA) it.push({ name: 'Check valve on P-101A', c: HAND * 2500 });
  if (d.chkB) it.push({ name: 'Check valve on P-101B', c: HAND * 2500 });
  if (d.ft) it.push({ name: 'Flow meter FT-101', c: HAND * 4000 });
  if (d.fic) it.push({ name: 'Flow controller FIC-101', c: HAND * 1000 });
  if (d.cv) it.push({ name: `Control valve CV-101, Kv ${d.cv.kv}`, c: HAND * CV2[d.cv.kv] });
  if (d.lic) { it.push({ name: 'Level transmitter and controller', c: HAND * 5000 }); if (d.lic.lah != null) it.push({ name: 'High level alarm', c: HAND * 1000 }); if (d.lic.lal != null) it.push({ name: 'Low level alarm', c: HAND * 1000 }); }
  return it;
}

function validate(d) {
  const errs = [], warns = [], t = d.topo;
  if (!t.anyPath) errs.push('Water cannot reach the tank yet. Connect the sump to a pump suction, and the pump discharge onward to the tank inlet.');
  if (d.pumpB && !t.bOK) warns.push('P-101B is not piped from the sump to the tank, so it cannot take over.');
  if (d.lic && !t.licMeasured) warns.push('LIC-101 has no measurement. Connect the tank level tap to it.');
  if (d.lic && !t.licTo) warns.push('LIC-101 output goes nowhere. Connect it to the valve, or to the flow controller setpoint for cascade.');
  if (d.fic && (!t.ficMeasured || !t.ficTo)) warns.push('FIC-101 needs FT-101 as its measurement and the valve as its output.');
  if (d.ft && !t.ftOnPath) warns.push('FT-101 is not on the feed line.');
  if (!d.lic) warns.push('There is no level controller.');
  return { errs, warns };
}

function createSim(d, mode) {
  const pro = mode === 'pro', t = d.topo;
  const st = { t: 0, level: SP, demand: 30, events: [], hist: [], done: false, x: 0.5, op: 50, Qm: 0, QA: 0, QB: 0, hd: 0, kw: 0, runA: !!(d.pumpA && t.aOK), runB: !!(d.pumpB && t.bOK && d.pumpB.mode === 'parallel'), tripA: false, bStartAt: null, ltRead: SP, ftRead: 0, drop: 0, lahOn: false, lalOn: false, cavA: 0, cavB: 0 };
  const acc = { inBand: 0, win: 0, energy: 0, travel: 0, cav: 0, back: false, empty: false, overflow: false, minL: SP, maxL: SP };
  const ev = makeEvents(st), rnd = lcg(777);
  const cvOn = d.cv && t.cvOnPath;
  const cascade = d.lic && d.fic && t.licTo === 'fic' && t.ficMeasured && t.ficTo;
  const licDirect = d.lic && t.licMeasured && t.licTo === 'cv';
  const ficOnly = d.fic && t.ficMeasured && t.ficTo && !cascade;
  function solve() {
    const kv = cvOn ? kvAt(d.cv.kv, st.x) : null;
    const kValve = cvOn ? (kv > 0 ? barToHead(1) / (kv * kv) : Infinity) : 0;
    const hs = -st.drop;
    const branch = (p, run, chk, cav, hd) => {
      if (!p) return 0;
      if (run) return Math.sqrt(Math.max(0, (H0(p) * cav + hs - hd) / K(p)));
      if (chk) return 0;
      return -Math.sqrt(Math.max(0, hd - hs) / (2 * K(p)));
    };
    let lo = 0, hi = 80, QA = 0, QB = 0, Qm = 0;
    for (let i = 0; i < 50; i++) {
      const hd = (lo + hi) / 2;
      QA = t.aOK ? branch(d.pumpA, st.runA, t.chkA, st.cavA > 0 ? 0.75 : 1, hd) : 0;
      QB = t.bOK ? branch(d.pumpB, st.runB, t.chkB, st.cavB > 0 ? 0.75 : 1, hd) : 0;
      Qm = isFinite(kValve) ? Math.sqrt(Math.max(0, hd - 3.6) / (pipeK + kValve)) : 0;
      if (QA + QB - Qm > 0) lo = hd; else hi = hd;
    }
    st.hd = (lo + hi) / 2; st.QA = QA; st.QB = QB; st.Qm = Math.max(0, Qm);
  }
  function step(dt) {
    if (st.done) return;
    const m = st.t / 60;
    const dem = demandAt(st.t);
    if (dem !== st.demand) { ev('info', `Demand changes to ${tok('Q', dem)}.`); st.demand = dem; }
    if (!st.tripA && m >= 20) { st.tripA = true; st.runA = false; ev('fault', 'Fault: duty pump P-101A trips on motor overload.'); if (d.pumpB && t.bOK && d.pumpB.mode === 'standby') st.bStartAt = st.t + 5; }
    if (st.bStartAt != null && st.t >= st.bStartAt && !st.runB) { st.runB = true; ev('info', 'Standby pump P-101B starts automatically.'); }
    if (m >= 40 && st.drop === 0) { st.drop = 2.0; ev('info', `Supply sump level falls by ${tok('L', 2.0)}, so the pumps lose suction head.`); }
    st.ltRead += (st.level + (rnd() - 0.5) * 0.02 - st.ltRead) * Math.min(1, dt / 2);
    st.ftRead += (st.Qm * (1 + (rnd() - 0.5) * 0.01) - st.ftRead) * Math.min(1, dt / 1);
    let target = 1;
    if (licDirect || cascade) {
      const c = d.lic, e = (c.sp - st.ltRead) / 3.6 * 100 * (c.action === 'direct' ? -1 : 1);
      st.op = pi(st, 'iL', c.kc, c.ti, e, dt);
      if (licDirect) target = st.op / 100;
      if (c.lah != null) { const on = st.ltRead >= c.lah; if (on && !st.lahOn) ev('alarm', `LAH-101 high level alarm at ${tok('L', st.ltRead.toFixed(2))}.`); st.lahOn = on; }
      if (c.lal != null) { const on = st.ltRead <= c.lal; if (on && !st.lalOn) ev('alarm', `LAL-101 low level alarm at ${tok('L', st.ltRead.toFixed(2))}.`); st.lalOn = on; }
    }
    if (cascade || ficOnly) {
      const sp = cascade ? st.op / 100 * 80 : d.fic.sp;
      st.fsp = sp;
      target = pi(st, 'iF', 1.0, 0.1, (sp - st.ftRead) / 80 * 100, dt, 50) / 100;
    }
    if (cvOn) { const dx = Math.max(-0.1 * dt, Math.min(0.1 * dt, (target - st.x) * Math.min(1, dt / 3))); acc.travel += Math.abs(dx); st.x = Math.max(0, Math.min(1, st.x + dx)); }
    solve();
    // pump health
    st.kw = 0;
    for (const [k, run, Q, ck] of [['pumpA', st.runA, st.QA, 'cavA'], ['pumpB', st.runB, st.QB, 'cavB']]) {
      const p = d[k]; if (!p) continue;
      if (run) {
        const na = 10.09 - st.drop - 0.5 * (Q / 50) ** 2, nr = npshr(p, Q);
        if (na < nr) { if (st[ck] === 0) ev('bad', `${k === 'pumpA' ? 'P-101A' : 'P-101B'} is cavitating: NPSH available is below NPSH required.`); st[ck] += dt; acc.cav += dt; } else st[ck] = 0;
        st.kw += Math.max(RHO * G * (Q / 3600) * Math.max(0, H0(p) - K(p) * Q * Q) / eff(p, Q) / 1000, 0.35 * shaft(p)) / 0.9;
      } else if (Q < -1 && !acc.back) { acc.back = true; ev('bad', `Water is flowing backwards through the stopped ${k === 'pumpA' ? 'P-101A' : 'P-101B'}, spinning it in reverse. It has no check valve.`); }
    }
    // tank
    const qout = st.demand * Math.min(1, st.level / 0.05);
    const qof = st.level > 3.5 ? 2650 * Math.pow(st.level - 3.5, 1.5) : 0;
    if (qof > 0.05 && !acc.overflow) { acc.overflow = true; ev('fail', 'Tank T-101 overflowed to drain.'); }
    st.level = Math.max(0, st.level + (st.Qm - qout - qof) / 3600 * dt / AREA);
    if (st.level < 0.1 && !acc.empty) { acc.empty = true; ev('bad', 'Tank T-101 ran dry. Users have lost supply.'); }
    acc.minL = Math.min(acc.minL, st.level); acc.maxL = Math.max(acc.maxL, st.level);
    acc.win += dt; if (Math.abs(st.level - SP) <= bandOf(mode)) acc.inBand += dt;
    acc.energy += st.kw * dt;
    st.t += dt;
    if (Math.round(st.t) % 10 === 0) st.hist.push({ t: st.t, L: st.level, Qm: st.Qm, dem: st.demand });
    if (st.t >= END) st.done = true;
  }
  return { st, acc, step, design: d, mode };
}

function lifecycle(sim) { const capex = costItems(sim.design).reduce((a, b) => a + b.c, 0); const kw = sim.acc.energy / Math.max(1, sim.acc.win); return Object.assign(lifecycleOf(capex, kw * HOURS * ELEC), { avgKW: kw }); }

function score(sim, refTotal) {
  const d = sim.design, a = sim.acc, t = d.topo, pro = sim.mode === 'pro';
  const f = [], fails = []; let S = 100;
  const pen = (n, s) => { S -= n; f.push({ k: 'bad', t: s, n: -n }); }, good = s => f.push({ k: 'good', t: s });
  const two = d.pumpA && d.pumpB && t.bOK;
  if (two) {
    if (!t.chkA || !t.chkB) pen(20, 'Parallel pumps need a check valve on each discharge. Without one, a stopped pump lets water flow backwards to the sump.');
    else good('Each pump has a check valve on its discharge, so a stopped pump cannot backflow.');
  }
  if (!two) f.push({ k: 'bad', t: 'There is no spare pump. When P-101A tripped, nothing could keep the tank supplied.' });
  else if (d.pumpB.mode === 'standby') good('P-101B was on auto-start standby, so it took over within seconds of the trip.');
  if (d.cv) { if (d.cv.fail === 'FO') pen(15, 'The control valve fails open. On air or signal loss it would overfill the tank.'); else good('The control valve fails closed, the safe position for a tank feed.'); }
  if (!d.lic || d.lic.lah == null) pen(10, 'No high level alarm.');
  if (!d.lic || d.lic.lal == null) pen(10, 'No low level alarm. The operator would not know the users are about to lose supply.');
  if (d.lic && d.lic.lah != null && d.lic.lal != null) good('High and low level alarms give the operator warning either way.');
  if (t.licTo === 'fic' && d.fic && t.ficMeasured) good('Cascade control: the level controller sets the flow setpoint, so the flow loop rejects pressure upsets before they reach the level.');
  if (a.overflow) fails.push('The tank overflowed.');
  if (a.cav > 300) fails.push(`A pump cavitated for ${Math.round(a.cav / 60)} min and damaged its impeller.`); else if (a.cav > 30) pen(20, `A pump cavitated for ${(a.cav / 60).toFixed(1)} min.`);
  if (a.empty) f.push({ k: 'bad', t: 'The tank ran dry and users lost supply.' });
  const frac = a.inBand / Math.max(1, a.win);
  const smooth = Math.max(0, Math.min(1, 1 - (a.travel - 10) / 30));
  if (smooth < 0.7) f.push({ k: 'bad', t: `The control valve moved ${a.travel.toFixed(0)} full strokes. Tuning this aggressive wears the valve.` });
  const P = 80 * frac + 20 * smooth;
  f.push({ k: frac > 0.85 ? 'good' : 'bad', t: `Level stayed within ${tok('L', 3.0)} ±${tok('L', bandOf(sim.mode))} for ${Math.round(frac * 100)}% of the hour (lowest ${tok('L', a.minL.toFixed(2))}).` });
  const lc = lifecycle(sim);
  return finalScore(S, P, costScore(refTotal, lc.total), fails, f, lc, { frac });
}

function refDesign(mode) {
  return {
    pumpA: { Q: 70, H: 20 }, pumpB: { Q: 70, H: 20, mode: 'standby' }, chkA: true, chkB: true, ft: true,
    fic: { sp: 40 }, cv: { kv: 80, fail: 'FC' }, lic: { sp: 3.0, kc: 8, ti: 2, action: 'reverse', lah: 3.3, lal: 2.7 },
    topo: { anyPath: true, aOK: true, bOK: true, chkA: true, chkB: true, cvOnPath: true, ftOnPath: true, licMeasured: true, licTo: 'fic', ficMeasured: true, ficTo: true },
  };
}

const onLine = ['pumpA', 'pumpB', 'chkA', 'chkB', 'ft', 'cv'];
const LV = {
  id: 'l2', num: 2, title: 'Keep users supplied', concepts: 'Parallel pumps, check valves, cascade control',
  brief: () => `<p>T-101 now feeds a process plant that must never run out of water. Hold the tank at ${tok('L', 3.0)} ±${tok('L', bandOf(mode))} for an hour while demand swings between ${tok('Q', 25)} and ${tok('Q', 52)}. Expect trouble: pumps trip, and the supply sump level falls.</p>
  <dl><dt>Supply</dt><dd>Open sump S-100 at grade. Its level can fall by up to ${tok('L', 2.0)}</dd>
  <dt>Tank</dt><dd>As Level 1: ${tok('L', 3.0)} diameter, ${tok('L', 3.6)} tall, overflow at ${tok('L', 3.5)}. Starts full at ${tok('L', 3.0)}</dd>
  <dt>Feed line</dt><dd>100 mm pipe, 60 m long, entering the tank top at ${tok('L', 3.6)}</dd>
  <dt>Demand</dt><dd>${tok('Q', 30)}, then ${tok('Q', 50)}, ${tok('Q', 25)} and ${tok('Q', 52)}</dd>
  <dt>New tools</dt><dd>A second pump, check valves, a flow meter and a flow controller for cascade control</dd></dl>`,
  proNote: 'Pro mode: no hints, free PI tuning, and a tighter spec of ±0.1 m.',
  studentNote: 'Student mode: hints are on and tuning comes as presets.',
  tunings: TUN,
  items: {
    pumpA: { sym: 'pump', tag: 'P-101A', name: 'Duty pump', note: 'Runs from the start', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [0, -28, 'p', 'out', 'u'] } },
    pumpB: { sym: 'pump', tag: 'P-101B', name: 'Second pump', note: 'Standby or parallel', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [0, -28, 'p', 'out', 'u'] } },
    chkA: { sym: 'chk', tag: 'CK-101A', name: 'Check valve A', note: 'Stops backflow through P-101A', ports: { in: [0, 24, 'p', 'in', 'd'], out: [0, -24, 'p', 'out', 'u'] } },
    chkB: { sym: 'chk', tag: 'CK-101B', name: 'Check valve B', note: 'Stops backflow through P-101B', ports: { in: [0, 24, 'p', 'in', 'd'], out: [0, -24, 'p', 'out', 'u'] } },
    ft: { sym: 'ft', tag: 'FT-101', name: 'Flow meter', note: 'Measures feed flow', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [28, 0, 'p', 'out', 'r'], meas: [0, -54, 's', 'out', 'u'] } },
    fic: { sym: 'bubble', letters: 'FIC', loop: '101', tag: 'FIC-101', name: 'Flow controller', note: 'Holds flow at a setpoint', ports: { pv: [-22, 0, 's', 'in', 'l'], sp: [0, -22, 's', 'in', 'u'], op: [22, 0, 's', 'out', 'r'] } },
    cv: { sym: 'cv', tag: 'CV-101', name: 'Control valve', note: 'Throttles the feed', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [28, 0, 'p', 'out', 'r'], sig: [0, -40, 's', 'in', 'u'] } },
    lic: { sym: 'bubble', letters: 'LIC', loop: '101', tag: 'LIC-101', name: 'Level controller', note: 'Transmitter + PID, with alarms', badge: c => c ? [c.lah != null ? 'LAH' : '', c.lal != null ? 'LAL' : ''].filter(Boolean).join(' ') : '', ports: { pv: [-22, 0, 's', 'in', 'l'], op: [22, 0, 's', 'out', 'r'] } },
  },
  fixed: {
    sump: { tag: 'S-100', ports: { out: [170, 432, 'p', 'out', 'r'] } },
    tank: { tag: 'T-101', ports: { in: [790, 132, 'p', 'in', 'u'], lt: [758, 330, 's', 'out', 'l'] } },
  },
  allowed: (() => {
    const a = ['sump.out>pumpA.in', 'sump.out>pumpB.in', 'pumpA.out>chkA.in', 'pumpB.out>chkB.in', 'ft.out>cv.in', 'cv.out>ft.in', 'ft.out>tank.in', 'cv.out>tank.in',
      'tank.lt>lic.pv', 'ft.meas>fic.pv', 'lic.op>fic.sp', 'lic.op>cv.sig', 'fic.op>cv.sig'];
    for (const s of ['pumpA.out', 'pumpB.out', 'chkA.out', 'chkB.out']) for (const d of ['ft.in', 'cv.in', 'tank.in']) a.push(`${s}>${d}`);
    return a;
  })(),
  multiIn: { 'ft.in': 1, 'cv.in': 1, 'tank.in': 1 }, multiOut: { 'sump.out': 1, 'tank.lt': 1 },
  defCfg: {
    pumpA: () => ({ Q: 70, H: 20 }), pumpB: () => ({ Q: 70, H: 20, mode: 'standby' }), chkA: () => ({}), chkB: () => ({}), ft: () => ({}),
    fic: () => ({ sp: 40 }), cv: () => ({ kv: 80, fail: 'FC' }), lic: () => ({ sp: 3.0, tuning: 'medium', kc: 8, ti: 2, action: 'reverse', lah: 3.3, lal: 2.7 }),
  },
  defPos: { pumpA: [260, 432], pumpB: [260, 300], chkA: [330, 400], chkB: [330, 260], ft: [470, 180], fic: [470, 90], cv: [620, 180], lic: [640, 330] },
  fixedArt(live) {
    const L = live ? live.L : 3.0, ly = 460 - Math.min(L, 3.6) / 3.6 * 320, spY = 460 - 3.0 / 3.6 * 320, ofY = 460 - 3.5 / 3.6 * 320;
    const sl = live && live.drop ? 440 : 415;
    return `<path d="M30 400V470H170V400" class="sym" style="fill:none"/><rect x="32" y="${sl}" width="136" height="${Math.max(0, 468 - sl)}" fill="var(--waterf)"/><path d="M32 ${sl}H168" stroke="var(--water)" stroke-width="2"/>
    <text class="tag" x="40" y="495">S-100 Supply sump</text><text class="small" x="40" y="511">Level can fall ${U.L(2.0)}</text>
    <rect x="770" y="140" width="160" height="320" class="sym"/><path d="M770 140L850 120L930 140" class="sym" style="fill:var(--paper)"/>
    <rect x="772" y="${ly}" width="156" height="${Math.max(0, 459 - ly)}" fill="var(--waterf)"/><path d="M772 ${ly}H928" stroke="var(--water)" stroke-width="2"/>
    <path d="M928 ${spY}H940" stroke="var(--mute)"/><text class="small" x="944" y="${spY + 4}">SP</text>
    <path d="M930 ${ofY}H962V540" class="pl" marker-end="url(#ar)"/><text class="small" x="936" y="${ofY - 6}">Overflow</text><text class="small" x="924" y="555">To drain</text>
    <path d="M850 120V96H866V104" class="pl"/><text class="small" x="872" y="106">Vent</text>
    <path d="M850 460V510H940" class="pl" marker-end="url(#ar)"/><text class="small" x="790" y="530">To process plant${live ? ': ' + U.Q(live.dem) : ''}</text>
    <text class="tag" x="790" y="300">T-101</text><text class="small" x="790" y="316">Atmospheric tank</text>
    <text class="tag" x="790" y="${Math.max(ly - 8, 154)}" style="fill:var(--water)">${live ? U.L(L) : ''}</text><path d="M758 330H770" class="pl"/>`;
  },
  topo(S, linked, has) {
    const from = (id, port) => S.edges.filter(e => e.from[0] === id && e.from[1] === port);
    const walk = (id, seen) => { // from item's out
      for (const e of from(id, 'out')) {
        const [tid, tp] = e.to;
        if (tid === 'tank') return seen;
        if (onLine.includes(tid) && tp === 'in' && !seen.includes(tid)) { const r = walk(tid, [...seen, tid]); if (r) return r; }
      }
      return null;
    };
    const pa = has('pumpA') && linked('sump', 'out', 'pumpA', 'in') ? walk('pumpA', []) : null;
    const pb = has('pumpB') && linked('sump', 'out', 'pumpB', 'in') ? walk('pumpB', []) : null;
    const line = [...(pa || []), ...(pb || [])];
    return {
      anyPath: !!(pa || pb), aOK: !!pa, bOK: !!pb, chkA: !!pa && pa[0] === 'chkA', chkB: !!pb && pb[0] === 'chkB',
      cvOnPath: line.includes('cv'), ftOnPath: line.includes('ft'),
      licMeasured: has('lic') && linked('tank', 'lt', 'lic', 'pv'),
      licTo: !has('lic') ? null : has('fic') && linked('lic', 'op', 'fic', 'sp') ? 'fic' : has('cv') && linked('lic', 'op', 'cv', 'sig') ? 'cv' : null,
      ficMeasured: has('fic') && has('ft') && linked('ft', 'meas', 'fic', 'pv') && line.includes('ft'),
      ficTo: has('fic') && has('cv') && linked('fic', 'op', 'cv', 'sig'),
    };
  },
  design(S, t, mode) {
    const c = k => S.items[k] && S.items[k].cfg;
    const lic = c('lic') ? { ...c('lic') } : null;
    if (lic && mode === 'student') { const tu = TUN.find(x => x.id === lic.tuning) || TUN[1]; lic.kc = tu.kc; lic.ti = tu.ti; lic.action = 'reverse'; }
    if (lic) { lic.kc = Math.max(0, +lic.kc || 0); lic.ti = Math.max(0, +lic.ti || 0); }
    return { pumpA: c('pumpA') ? { ...c('pumpA') } : null, pumpB: c('pumpB') ? { ...c('pumpB') } : null, chkA: !!c('chkA'), chkB: !!c('chkB'), ft: !!c('ft'), fic: c('fic') ? { ...c('fic') } : null, cv: c('cv') ? { ...c('cv') } : null, lic, topo: t };
  },
  validate, costItems, createSim, score, refDesign, lifecycle,
  fields(id, c, d) {
    if (id === 'pumpA' || id === 'pumpB') {
      let h = optsH('Rated flow and head', P2.map(p => optH('pair', `${p.Q}|${p.H}`, `${c.Q}|${c.H}`, `${U.Q(p.Q)} at ${U.H(p.H)}`, U.W(motorFor(shaft(p))), 'pair')).join(''));
      if (id === 'pumpB') h += optsH('Operating mode', optH('mode', 'standby', c.mode, 'Standby, auto-starts if P-101A trips') + optH('mode', 'parallel', c.mode, 'Runs in parallel with P-101A'));
      const both = d.pumpA && d.pumpB && d.pumpB.mode === 'parallel';
      h += curveSvg(both ? [d.pumpA, d.pumpB] : [c], 3.6, pipeK + (d.cv ? 10.2 / (d.cv.kv * d.cv.kv) : 0), both ? 'Combined curve of both pumps in parallel (solid) against the system curve with the valve fully open (dashed).' : null);
      return h;
    }
    if (id === 'chkA' || id === 'chkB') return '<p>A swing check valve lets water pass forward only. Fit it on the pump discharge.</p>';
    if (id === 'ft') return '<p>A magnetic flow meter. Put it on the common feed line and send its signal to FIC-101.</p>';
    if (id === 'fic') return selH('sp', 'Setpoint (used only when nothing sets it remotely)', [20, 30, 40, 50].map(v => [v, U.Q(v)]), c.sp) + '<p class="muted">Tuning is preset for a fast flow loop (Kc 1, Ti 0.1 min). For cascade, connect LIC-101 output to this controller’s setpoint input.</p>';
    if (id === 'cv') return optsH('Valve size (Kv)', KV2.map(k => optH('kv', k, c.kv, `Kv ${k}`, `${U.Q(k)} at 1 bar drop`, 'n')).join('')) + optsH('Fail position', optH('fail', 'FC', c.fail, 'Fail closed (FC)') + optH('fail', 'FO', c.fail, 'Fail open (FO)'));
    if (id === 'lic') {
      let h = selH('sp', 'Setpoint', [2.9, 3.0, 3.1].map(v => [v, U.L(v)]), c.sp);
      if (mode === 'student') h += optsH('Tuning', TUN.map(tu => optH('tuning', tu.id, c.tuning, tu.name, `Kc ${tu.kc}${tu.ti ? ', Ti ' + tu.ti + ' min' : ''}`, 'tuning')).join(''));
      else h += `<div class="row">${numH('kc', 'Gain Kc (%/%)', c.kc, 0.5)}${numH('ti', 'Reset Ti (min, 0 = off)', c.ti, 0.1)}</div>` + optsH('Action', optH('action', 'reverse', c.action, 'Reverse') + optH('action', 'direct', c.action, 'Direct'));
      return h + selH('lah', 'High level alarm (LAH)', [3.2, 3.3, 3.4].map(v => [v, U.L(v)]), c.lah, 'nn', 'None') + selH('lal', 'Low level alarm (LAL)', [2.5, 2.6, 2.7, 2.8].map(v => [v, U.L(v)]), c.lal, 'nn', 'None') + '<p class="muted">In cascade, the output becomes the flow setpoint: 0 to 100% means 0 to ' + U.Q(80) + '.</p>';
    }
    return '';
  },
  refLayout() {
    return { items: {
      pumpA: { x: 260, y: 432, cfg: { Q: 70, H: 20 } }, pumpB: { x: 260, y: 300, cfg: { Q: 70, H: 20, mode: 'standby' } },
      chkA: { x: 340, y: 400, cfg: {} }, chkB: { x: 340, y: 260, cfg: {} }, ft: { x: 470, y: 180, cfg: {} }, fic: { x: 470, y: 90, cfg: { sp: 40 } },
      cv: { x: 620, y: 180, cfg: { kv: 80, fail: 'FC' } }, lic: { x: 640, y: 330, cfg: { sp: 3.0, tuning: 'medium', kc: 8, ti: 2, action: 'reverse', lah: 3.3, lal: 2.7 } } },
    edges: [['sump.out', 'pumpA.in'], ['sump.out', 'pumpB.in'], ['pumpA.out', 'chkA.in'], ['pumpB.out', 'chkB.in'], ['chkA.out', 'ft.in'], ['chkB.out', 'ft.in'], ['ft.out', 'cv.in'], ['cv.out', 'tank.in'],
      ['tank.lt', 'lic.pv'], ['lic.op', 'fic.sp'], ['ft.meas', 'fic.pv'], ['fic.op', 'cv.sig']].map(([a, b], i) => ({ from: a.split('.'), to: b.split('.'), kind: i < 8 ? 'p' : 's' })) };
  },
  live(sim) {
    const st = sim.st;
    const onA = e => ['pumpA', 'chkA'].includes(e.from[0]) || e.to[0] === 'pumpA', onB = e => ['pumpB', 'chkB'].includes(e.from[0]) || e.to[0] === 'pumpB';
    return { L: st.level, dem: st.demand, drop: st.drop > 0, flowing: e => onA(e) ? Math.abs(st.QA) > 0.5 : onB(e) ? Math.abs(st.QB) > 0.5 : st.Qm > 0.5, sym: {
      pumpA: { run: st.runA && st.QA > 0.2, trip: st.tripA, note: st.QA < -1 ? 'REVERSE' : '' }, pumpB: { run: st.runB && st.QB > 0.2, note: st.runB ? 'running' : st.QB < -1 ? 'REVERSE' : 'standby' },
      cv: { x: st.x }, ft: { v: tok('Q', st.ftRead.toFixed(1)) }, fic: { v: st.fsp != null ? 'SP ' + tok('Q', st.fsp.toFixed(0)) : null }, lic: { alarm: st.lahOn || st.lalOn } } };
  },
  readouts: st => [['Level', tok('L', st.level.toFixed(2))], ['Feed', tok('Q', st.Qm.toFixed(1))], ['P-101A', tok('Q', st.QA.toFixed(1))], ['P-101B', tok('Q', st.QB.toFixed(1))], ['Power', tok('W', st.kw.toFixed(1))]],
  trends: [
    { label: 'Tank level (band = spec)', u: 'L', vmax: 3.6, get band() { return [SP - bandOf(mode), SP + bandOf(mode)]; }, series: [['L', '--water']] },
    { label: 'Feed flow (solid) and demand (dashed)', u: 'Q', vmax: 80, series: [['Qm', '--water'], ['dem', '--warn', [5, 4]]] },
  ],
  hints(S, t) {
    const I = S.items;
    return [
      [t.aOK, 'Pipe the sump to P-101A, then on to the tank'],
      [t.bOK, 'Add P-101B in parallel so the plant survives a pump trip'],
      [t.chkA && t.chkB, 'Fit a check valve on each pump discharge'],
      [t.cvOnPath && t.licTo, 'Add the control valve and level controller'],
      [t.licTo === 'fic' && t.ficMeasured, 'For tighter control, try cascade: LIC-101 output to the FIC-101 setpoint, FT-101 to FIC-101, FIC-101 to the valve'],
    ];
  },
  debrief(sim) {
    return `<p>A critical service needs a spare pump. Two 100% pumps in duty and standby, with auto-start, ride through a trip with barely a dip in level. Two 50% pumps running in parallel cost less but lose half the capacity when one trips. Each parallel pump needs a check valve: without one, the running pump pushes water backwards through the stopped one.</p>
    <p>Cascade control puts a fast flow loop inside the slow level loop. LIC-101 decides how much flow the tank needs, and FIC-101 delivers exactly that flow, whatever the pumps and sump are doing. Pump changeovers and the falling sump level are corrected in seconds instead of showing up as level swings.</p>
    <p class="muted">Low and high level alarms give the operator time to act. On a tank feeding a plant, the low alarm matters as much as the high one.</p>`;
  },
};
LEVELS.push(LV);
if (typeof module !== 'undefined' && module.exports) module.exports.l2 = LV;
})();
