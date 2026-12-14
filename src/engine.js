// ===== Simulation and scoring engine (pure, no DOM) =====
const G = 9.81, RHO = 998;
const CEPCI = 812 / 532.9;           // Towler & Sinnott Jan-2010 basis -> 2025
const ELEC = 0.095;                  // $/kWh
const HOURS = 8000, PVF = 6.71;      // h/yr, 10 yr at 8%
const HAND = 4;

const L1 = {
  tankDia: 3.0, tankH: 3.6, inletElev: 3.6, overflowAt: 3.5, span: 3.6,
  area: Math.PI * 1.5 * 1.5,
  pipe: { L: 60, D: 0.0779, f: 0.02, K: 8 },
  designP: 3.5, sp: 3.0, band: 0.15, reach: 2.95,
  fillLimit: 3600,
  overflowC: 2650,
};

const PUMPS = [
  { Q: 25, H: 15 }, { Q: 45, H: 15 }, { Q: 70, H: 15 },
  { Q: 25, H: 35 }, { Q: 45, H: 35 }, { Q: 70, H: 35 },
];
const KVS = [20, 60, 120];
const ORIFICES = [
  { l: 'D', a: 0.71, c: 3000 }, { l: 'E', a: 1.26, c: 3300 }, { l: 'F', a: 1.98, c: 3700 },
  { l: 'G', a: 3.24, c: 4300 }, { l: 'H', a: 5.06, c: 5200 }, { l: 'J', a: 8.30, c: 6500 },
];
const PSV_SETS = [2.0, 2.5, 3.0, 3.5];
const TUNINGS = [
  { id: 'gentle', name: 'Gentle', kc: 1, ti: 10 },
  { id: 'medium', name: 'Medium', kc: 8, ti: 2 },
  { id: 'aggressive', name: 'Aggressive', kc: 40, ti: 0.1 },
  { id: 'ponly', name: 'P only', kc: 8, ti: 0 },
];
const MOTORS = [0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30];
const CV_COST = { 20: 6000, 60: 9000, 120: 14000 };

const pipeK = (() => {
  const p = L1.pipe, A = Math.PI * p.D * p.D / 4;
  // head (m) = k * Q^2 with Q in m3/h
  return (p.f * p.L / p.D + p.K) / (2 * G) / Math.pow(3600 * A, 2);
})();
const SUCK = 0.5 / (45 * 45);

const pumpH0 = p => 1.2 * p.H;
const pumpK = p => 0.2 * p.H / (p.Q * p.Q);
const pumpHead = (p, Q, s) => pumpH0(p) * s * s - pumpK(p) * Q * Q;
const pumpEff = (p, Q, s) => { const q = Q / (p.Q * Math.max(s, 0.05)); return Math.max(0.12, 0.65 * (1 - (q - 1) * (q - 1))); };
const npshr = (p, Q, s) => { const q = Q / (p.Q * Math.max(s, 0.05)); return (2 + 3 * q * q * q) * s * s; };
const ratedShaftKW = p => RHO * G * (p.Q / 3600) * p.H / 0.65 / 1000;
const motorKW = p => MOTORS.find(m => m >= 1.1 * ratedShaftKW(p)) || 30;
const barToHead = b => b * 1e5 / (RHO * G);
const headToBar = h => h * RHO * G / 1e5;
const shutoffBar = p => headToBar(pumpH0(p));
const kvAt = (kv, x) => x <= 0 ? 0 : x < 0.02 ? kv * Math.pow(50, -0.98) * x / 0.02 : kv * Math.pow(50, x - 1);

function psvCapacity(aCm2, pBar) { // m3/h at full lift
  return 0.62 * aCm2 * 1e-4 * Math.sqrt(2 * Math.max(pBar, 0) * 1e5 / RHO) * 3600;
}
function psvRequiredArea(p, set) { // cm2 for relieving at 110% of set
  const pr = set * 1.1, h = barToHead(pr);
  const Q = Math.sqrt(Math.max(0, (pumpH0(p) - h) / pumpK(p)));
  return Q / (0.62 * 1e-4 * Math.sqrt(2 * pr * 1e5 / RHO) * 3600);
}
function autoOrifice(p, set) {
  const need = psvRequiredArea(p, set);
  return (ORIFICES.find(o => o.a >= need) || ORIFICES[ORIFICES.length - 1]).l;
}

// ---------- costs ----------
function costItems(d) {
  const items = [];
  if (d.pump) {
    const Ls = d.pump.Q / 3.6, kw = motorKW(d.pump);
    items.push({ name: `Pump P-101, ⟨Q:${d.pump.Q}⟩ at ⟨H:${d.pump.H}⟩`, c: HAND * CEPCI * (8000 + 240 * Math.pow(Ls, 0.9)) });
    items.push({ name: `Motor, ⟨W:${kw}⟩`, c: HAND * CEPCI * Math.max(800, -1100 + 2100 * Math.pow(kw, 0.6)) });
    if (d.topo.licTarget === 'pump') items.push({ name: 'Variable speed drive', c: 2 * (3000 + 250 * kw) });
    if (d.pump.minflow) items.push({ name: 'Minimum flow recirculation', c: HAND * 4000 });
  }
  if (d.cv) items.push({ name: `Control valve LV-101, Kv ${d.cv.kv}`, c: HAND * CV_COST[d.cv.kv] });
  if (d.lic) {
    items.push({ name: 'Level transmitter and controller', c: HAND * 5000 });
    if (d.lic.lah != null) items.push({ name: 'High level alarm', c: HAND * 1000 });
  }
  if (d.lshh) items.push({ name: 'High-high level switch and trip', c: HAND * 4500 });
  if (d.psv) {
    const o = ORIFICES.find(o => o.l === psvLetter(d));
    items.push({ name: `Relief valve PSV-101, orifice ${o.l}`, c: HAND * o.c });
  }
  return items;
}
function psvLetter(d) { return d.psv.orifice === 'auto' ? autoOrifice(d.pump || PUMPS[1], d.psv.set) : d.psv.orifice; }

// ---------- validation ----------
function validate(d) {
  const errs = [], warns = [];
  const t = d.topo;
  if (!t.pathOK) errs.push('Water cannot reach the tank yet. Connect the supply to the pump suction, then onward to the tank inlet.');
  else if (!d.pump) errs.push('The feed line has no pump. The tank inlet is ⟨L:3.6⟩ above the supply, so water needs a pump.');
  if (d.lic && !t.licMeasured) warns.push('LIC-101 has no measurement. Connect its input to the level tap on the tank.');
  if (d.lic && !t.licTarget) warns.push('LIC-101 output goes nowhere. Connect it to the control valve (or the pump, for speed control).');
  if (d.cv && !t.cvOnPath) warns.push('LV-101 is not on the feed line, so it does nothing.');
  if (d.lshh && (!t.lshhMeasured || !t.lshhTarget)) warns.push('LSHH-101 must be connected to the level tap and to the pump to trip it.');
  if (d.psv && !t.psvOnDischarge) warns.push('PSV-101 is not connected to the pump discharge, so it protects nothing.');
  if (d.psv && t.psvOnDischarge && !t.psvToSump) warns.push('PSV-101 outlet is not piped anywhere. It will discharge to grade.');
  if (!d.lic) warns.push('There is no level controller, so nothing will stop the tank filling.');
  return { errs, warns };
}

// ---------- simulation ----------
function lcg(seed) { let s = seed >>> 0; return () => ((s = (1664525 * s + 1013904223) >>> 0) / 4294967296); }

function createSim(d, mode) {
  const pro = mode === 'pro';
  const t = d.topo;
  const p = d.pump;
  const cvActive = d.cv && t.cvOnPath;
  const cvSuction = cvActive && t.order[0] === 'cv';
  const licOK = d.lic && t.licMeasured && t.licTarget;
  const lshhOK = d.lshh && t.lshhMeasured && t.lshhTarget;
  const psvOK = d.psv && t.psvOnDischarge;
  const psvA = psvOK ? ORIFICES.find(o => o.l === psvLetter(d)).a : 0;
  const recK = p && p.minflow ? (0.15 * p.Q) / Math.sqrt(p.H) : 0;
  const rnd = lcg(12345);
  const st = {
    t: 0, level: 0, ltRead: 0, ltFailed: false, x: 0, op: 100, integ: 0, speed: 1,
    tripped: false, reach: null, demand: 0, Qp: 0, Qm: 0, Qr: 0, Qrec: 0, Qof: 0, Pd: 0,
    npsha: 10, npshr: 0, kw: 0, lahOn: false, events: [], log: [], hist: [], phase: 'fill',
    cav: 0, dead: 0, done: false,
  };
  const ev = (kind, text) => st.events.push({ t: st.t, kind, text });
  const acc = { inBand: 0, win: 0, energy: 0, ewin: 0, overP: false, overPP: false, overflow: false, cavT: 0, deadT: 0, psvNormal: false, nuisance: false, empty: false, maxP: 0, maxL: 0, lshhSaved: false, travel: 0 };
  const endAfter = (pro ? 62 : 50) * 60;
  const faultAt = 44 * 60;

  function demandAt(rel) {
    if (rel < 0) return 0;
    if (rel < 20 * 60) return 23;
    if (rel < 35 * 60) return 34;
    if (rel < 40 * 60) return 0;
    return 23;
  }

  function solve() {
    if (!p || !t.pathOK || st.tripped) return { Qp: 0, Qm: 0, Qr: 0, Qrec: 0, Pd: 0, hs: -0, s: 0 };
    let s = st.speed;
    if (s <= 0) return { Qp: 0, Qm: 0, Qr: 0, Qrec: 0, Pd: 0, hs: 0, s: 0 };
    const kvx = cvActive ? kvAt(d.cv.kv, st.x) : Infinity;
    const kValve = cvActive ? (kvx > 0 ? barToHead(1) / (kvx * kvx) : Infinity) : 0;
    const cavF = st.cav > 0 ? 0.75 : 1;
    const calc = Qp => {
      const hs = -(SUCK + (cvSuction ? kValve : 0)) * Qp * Qp;
      if (!isFinite(hs)) return null;
      const hd = hs + cavF * pumpHead(p, Qp, s);
      const R = pipeK + (cvActive && !cvSuction ? kValve : 0);
      const Qm = isFinite(R) ? Math.sqrt(Math.max(0, hd - L1.inletElev) / R) : 0;
      const pd = Math.max(0, headToBar(hd));
      let Qr = 0;
      if (psvOK && pd > d.psv.set) Qr = psvCapacity(psvA, pd) * Math.min(1, (pd - d.psv.set) / (0.1 * d.psv.set));
      const Qrec = recK ? recK * Math.sqrt(Math.max(0, hd)) : 0;
      return { hs, hd, Qm, Qr, Qrec, pd };
    };
    if (cvSuction && !isFinite(kValve)) return { Qp: 0, Qm: 0, Qr: 0, Qrec: 0, Pd: 0, hs: -10, s };
    let lo = 0, hi = 3 * p.Q * s + 1, r;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2; r = calc(mid);
      const f = mid - r.Qm - r.Qr - r.Qrec;
      if (f > 0) hi = mid; else lo = mid;
    }
    const Qp = (lo + hi) / 2; r = calc(Qp);
    return { Qp, Qm: r.Qm, Qr: r.Qr, Qrec: r.Qrec, Pd: r.pd, hs: r.hs, s };
  }

  function step(dt) {
    if (st.done) return;
    // demand & phase
    if (st.reach == null && (st.level >= L1.reach || st.t >= L1.fillLimit)) {
      st.reach = st.t; st.phase = 'operate';
      ev('info', st.level >= L1.reach ? 'Tank reached ⟨L:3.0⟩. Users start drawing ⟨Q:23⟩.' : 'The 60 minute fill deadline passed before the tank reached ⟨L:3.0⟩. Users start drawing water anyway.');
    }
    const rel = st.reach == null ? -1 : st.t - st.reach;
    const dem = demandAt(rel);
    if (dem !== st.demand) {
      if (rel > 0) ev('info', dem === 0 ? 'Users shut off. Demand drops to zero.' : `Demand changes to ⟨Q:${dem}⟩.`);
      st.demand = dem;
    }
    if (pro && !st.ltFailed && rel >= faultAt) { st.ltFailed = true; st.ltStuck = 2.6; ev('fault', 'Fault: level transmitter LT-101 fails and reads a steady ⟨L:2.6⟩.'); }
    // transmitter
    const noise = (rnd() - 0.5) * 0.02;
    st.ltRead += (st.level + noise - st.ltRead) * Math.min(1, dt / 2);
    const pv = st.ltFailed ? st.ltStuck : st.ltRead;
    // controller
    if (licOK) {
      const e = (d.lic.sp - pv) / L1.span * 100 * (d.lic.action === 'direct' ? -1 : 1);
      const ti = d.lic.ti * 60;
      let op = d.lic.kc * e + (ti > 0 ? st.integ : 50);
      if (ti > 0) {
        const cand = st.integ + d.lic.kc * e * dt / ti;
        const opc = d.lic.kc * e + cand;
        if (!((opc > 100 && e > 0) || (opc < 0 && e < 0))) st.integ = cand;
        op = d.lic.kc * e + st.integ;
      }
      st.op = Math.max(0, Math.min(100, op));
      if (d.lic.lah != null) {
        const on = pv >= d.lic.lah;
        if (on && !st.lahOn) ev('alarm', `LAH-101 high level alarm at ⟨L:${pv.toFixed(2)}⟩.`);
        st.lahOn = on;
      }
    } else st.op = 100;
    const toValve = licOK && t.licTarget === 'cv';
    const toPump = licOK && t.licTarget === 'pump';
    if (cvActive) {
      const target = toValve ? st.op / 100 : 1;
      const dx = Math.max(-0.1 * dt, Math.min(0.1 * dt, (target - st.x) * Math.min(1, dt / 3)));
      const nx = Math.max(0, Math.min(1, st.x + dx)); if (st.reach != null) acc.travel += Math.abs(nx - st.x); st.x = nx;
    }
    const ns = toPump ? (st.op < 2 ? 0 : Math.max(0.3, st.op / 100)) : 1; if (toPump && st.reach != null) acc.travel += Math.abs(ns - st.speed); st.speed = ns;
    // LSHH
    if (lshhOK && !st.tripped && st.level >= d.lshh.set) {
      st.tripped = true;
      ev('trip', `LSHH-101 tripped pump P-101 at ⟨L:${st.level.toFixed(2)}⟩.`);
      if (st.ltFailed) acc.lshhSaved = true; else acc.nuisance = true;
    }
    // hydraulics
    const h = solve();
    Object.assign(st, { Qp: h.Qp, Qm: h.Qm, Qr: h.Qr, Qrec: h.Qrec, Pd: h.Pd });
    if (p && h.s > 0) {
      st.npsha = 10.09 + h.hs; st.npshr = npshr(p, h.Qp, h.s);
      if (st.npsha < st.npshr) { if (st.cav === 0) ev('bad', 'Pump P-101 is cavitating: NPSH available is below NPSH required.'); st.cav += dt; acc.cavT += dt; } else st.cav = 0;
      const shaft = RHO * G * (h.Qp / 3600) * Math.max(0, pumpHead(p, h.Qp, h.s)) / pumpEff(p, h.Qp, h.s) / 1000;
      st.kw = Math.max(shaft, 0.35 * ratedShaftKW(p) * h.s ** 3) / 0.9 / (toPump ? 0.97 : 1);
      if (h.Qp < 0.1 * p.Q * h.s && h.s > 0.5) { st.dead += dt; if (st.dead > 120 && st.dead - dt <= 120) ev(pro ? 'bad' : 'info', 'Pump P-101 has run against a closed valve for 2 minutes and is heating up.'); acc.deadT = Math.max(acc.deadT, st.dead); } else st.dead = 0;
    } else { st.kw = 0; st.npshr = 0; st.dead = 0; st.cav = 0; }
    // pressure checks
    acc.maxP = Math.max(acc.maxP, st.Pd);
    if (st.Pd > L1.designP + 0.01 && !psvOK && !acc.overP) { acc.overP = true; ev('fail', `Overpressure: pump discharge reached ⟨P:${st.Pd.toFixed(2)}⟩, above the ⟨P:3.5⟩ line rating, with no relief valve.`); }
    if (psvOK && st.Pd > L1.designP * 1.1 + 0.01 && !acc.overPP) { acc.overPP = true; ev('fail', `Overpressure: discharge reached ⟨P:${st.Pd.toFixed(2)}⟩. PSV-101 is too small to hold pressure within 110% of design.`); }
    if (st.Qr > 0.05 && rel < 35 * 60 && !acc.psvNormal) { acc.psvNormal = true; ev('bad', 'PSV-101 lifted during normal operation. Its set pressure is too close to the operating pressure.'); }
    // inventory
    const qout = st.demand * Math.min(1, st.level / 0.05);
    st.Qof = st.level > L1.overflowAt ? L1.overflowC * Math.pow(st.level - L1.overflowAt, 1.5) : 0;
    if (st.Qof > 0.05 && !acc.overflow) { acc.overflow = true; ev('fail', 'Tank T-101 overflowed to drain.'); }
    st.level = Math.max(0, st.level + (st.Qm - qout - st.Qof) / 3600 * dt / L1.area);
    acc.maxL = Math.max(acc.maxL, st.level);
    // accumulate
    if (rel >= 0) {
      const scored = !pro || rel < faultAt;
      if (scored) {
        acc.win += dt;
        if (Math.abs(st.level - L1.sp) <= L1.band) acc.inBand += dt;
        if (st.level < 0.1 && st.demand > 0) acc.empty = true;
        acc.energy += st.kw * dt; acc.ewin += dt;
      }
    }
    st.t += dt;
    if (Math.round(st.t) % 10 === 0) st.hist.push({ t: st.t, L: st.level, sp: d.lic ? d.lic.sp : L1.sp, Qm: st.Qm, dem: st.demand, Pd: st.Pd, x: st.x, op: st.op });
    if (st.reach != null && rel >= endAfter) { st.done = true; }
    if (st.t > L1.fillLimit + endAfter + 60) st.done = true;
  }
  return { st, acc, step, design: d, mode };
}

function runToEnd(sim) { let n = 0; while (!sim.st.done && n < 20000) { sim.step(1); n++; } return sim; }

// ---------- reference designs ----------
function referenceDesign(mode) {
  const pro = mode === 'pro';
  return {
    pump: { Q: 45, H: 15, minflow: pro },
    cv: { kv: 60, fail: 'FC' },
    lic: { sp: 3.0, kc: 8, ti: 2, action: 'reverse', lah: 3.3 },
    lshh: pro ? { set: 3.42 } : null,
    psv: null,
    topo: { pathOK: true, order: ['pump', 'cv'], cvOnPath: true, licMeasured: true, licTarget: 'cv', lshhMeasured: pro, lshhTarget: pro ? 'pump' : null, psvOnDischarge: false, psvToSump: false },
  };
}

function lifecycle(sim) {
  const capex = costItems(sim.design).reduce((a, b) => a + b.c, 0);
  const avgKW = sim.acc.ewin > 0 ? sim.acc.energy / sim.acc.ewin : 0;
  const opexYr = avgKW * HOURS * ELEC;
  return { capex, avgKW, opexYr, opexPV: opexYr * PVF, total: capex + opexYr * PVF };
}

// ---------- scoring ----------
function score(sim, refTotal) {
  const d = sim.design, a = sim.acc, st = sim.st, pro = sim.mode === 'pro';
  const f = [];
  const fails = [];
  let S = 100;
  const pen = (n, text) => { S -= n; f.push({ k: 'bad', t: text, n: -n }); };
  const good = text => f.push({ k: 'good', t: text });
  // design checks
  if (d.pump) {
    const so = shutoffBar(d.pump);
    if (so > L1.designP) {
      if (!(d.psv && d.topo.psvOnDischarge)) pen(30, `The pump can reach ⟨P:${so.toFixed(2)}⟩ at shutoff, above the ⟨P:3.5⟩ line rating, but has no relief valve.`);
      else good('The relief valve protects the line from the pump’s shutoff pressure.');
    } else if (d.psv) f.push({ k: 'info', t: `A relief valve was not needed: this pump shuts off at only ⟨P:${so.toFixed(2)}⟩, below the ⟨P:3.5⟩ rating.` });
    else good(`No relief valve needed: the pump shuts off at ⟨P:${so.toFixed(2)}⟩, below the ⟨P:3.5⟩ line rating.`);
  }
  if (d.psv && d.topo.psvOnDischarge && !d.topo.psvToSump) pen(10, 'The relief valve discharges to grade. Pipe it back to the supply sump.');
  if (d.cv) { if (d.cv.fail === 'FO') pen(15, 'The level valve fails open. On air or signal loss it would overfill the tank. Feed valves should fail closed.'); else good('The level valve fails closed, the safe position for a tank feed.'); }
  if (!d.lic || d.lic.lah == null) pen(10, 'No high level alarm. The operator gets no warning before an overflow.');
  else good('A high level alarm warns the operator before an overflow.');
  if (pro) {
    if (!d.lshh) pen(15, 'No independent high-high level trip. One failed transmitter can overflow the tank.');
    else if (d.lic && d.lic.lah != null && d.lshh.set <= d.lic.lah) pen(5, 'The trip is set at or below the alarm, so the operator gets no time to act first.');
    if (d.lic && d.lic.action === 'direct') f.push({ k: 'info', t: 'The controller was direct acting. A feed valve on level control needs reverse action.' });
  }
  if (d.topo.order && d.topo.order[0] === 'cv') f.push({ k: 'info', t: 'The control valve is on the pump suction. Throttling the suction starves the pump and causes cavitation. Put control valves on the discharge.' });
  // run events
  if (a.overP) fails.push('The line was overpressured with no relief valve.');
  if (a.overPP) fails.push('The relief valve was too small to hold pressure.');
  if (a.overflow) fails.push('The tank overflowed.');
  if (a.cavT > 300) fails.push(`The pump cavitated for ${Math.round(a.cavT / 60)} min and damaged its impeller. A pump pushed far past its rated flow runs off the end of its curve.`);
  else if (a.cavT > 30) pen(20, `The pump cavitated for ${Math.round(a.cavT / 60 * 10) / 10} min, which damages the impeller.`);
  if (pro && a.deadT > 120) pen(10, 'The pump ran deadheaded against a closed valve. Add minimum flow recirculation or stop the pump.');
  if (a.psvNormal) pen(10, 'The relief valve lifted in normal operation, wasting water and wearing the valve.');
  if (a.nuisance) pen(5, 'The high-high trip fired during normal operation (a nuisance trip). Set it higher or tune the controller.');
  if (a.lshhSaved) good('The independent high-high trip stopped the pump when the transmitter failed, preventing an overflow.');
  if (a.empty) f.push({ k: 'bad', t: 'The tank ran dry and users lost supply.' });
  S = Math.max(0, S);
  if (fails.length) S = 0;
  // performance
  const frac = a.win > 0 ? a.inBand / a.win : 0;
  const tf = st.reach != null && st.level >= 0 ? st.reach : L1.fillLimit;
  const reached = sim.st.events.some(e => e.text.startsWith('Tank reached'));
  const fillS = !reached ? 0 : tf <= 2400 ? 1 : Math.max(0, (3600 - tf) / 1200);
  const smooth = Math.max(0, Math.min(1, 1 - (a.travel - 8) / 24));
  const P = Math.round(60 * frac + 25 * fillS + 15 * smooth);
  if (smooth < 0.7) f.push({ k: 'bad', t: `The control valve moved ${a.travel.toFixed(0)} full strokes. Tuning this aggressive amplifies noise and wears the valve.` });
  f.push({ k: frac > 0.8 ? 'good' : 'bad', t: `Level stayed within ⟨L:3.0⟩ ±⟨L:0.15⟩ for ${Math.round(frac * 100)}% of the operating period.` });
  f.push({ k: fillS === 1 ? 'good' : 'bad', t: reached ? `The tank filled in ${Math.round(tf / 60)} min (target 40 min, limit 60 min).` : 'The tank never reached ⟨L:3.0⟩ within 60 minutes.' });
  // cost
  const lc = lifecycle(sim);
  const C = Math.round(Math.min(100, 80 * refTotal / lc.total));
  const total = Math.round(0.4 * S + 0.35 * P + 0.25 * C);
  const pass = !fails.length && P >= 50 && S >= 50;
  const stars = !pass ? 0 : total >= 93 ? 3 : total >= 80 ? 2 : 1;
  return { S, P, C, total, pass, stars, fails, findings: f, lc, frac, tf, reached, travel: a.travel };
}

if (typeof module !== 'undefined') module.exports = { L1, PUMPS, KVS, ORIFICES, PSV_SETS, TUNINGS, createSim, runToEnd, referenceDesign, score, lifecycle, costItems, validate, shutoffBar, autoOrifice, psvRequiredArea, motorKW, CEPCI };
