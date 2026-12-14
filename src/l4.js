// ===== Level 4: Heat the water (steam heater, temperature control) =====
(() => {
const AREAS = [10, 20, 30, 45];
const KV4 = [20, 40, 80];
const CV4 = { 20: 10000, 40: 14000, 80: 20000 };
const SETS = [4, 5, 6];
const P1 = 11.01, SHELL = 6, Uw = 1.5, HFG = 2150;     // bar abs supply; barg shell rating; kW/m2K; kJ/kg
const SP = 80, BAND = 3, HOT = 95;
const TUN = [
  { id: 'gentle', name: 'Gentle', kc: 1, ti: 2 }, { id: 'medium', name: 'Medium', kc: 3, ti: 0.5 },
  { id: 'aggressive', name: 'Aggressive', kc: 10, ti: 0.1 }, { id: 'ponly', name: 'P only', kc: 3, ti: 0 },
];
const steamRelief = (aCm2, pAbs) => 51.5 * 0.4536 * (aCm2 * 0.155) * (pAbs * 14.504) * 0.975; // kg/h, Napier
const valveFlow = (kv, ps) => 12 * kv * Math.sqrt(Math.max(0, P1 * P1 - ps * ps));             // kg/h
const autoOrif = (kv, set) => (ORIFICES.find(o => steamRelief(o.a, (set * 1.1) + 1.013) >= valveFlow(kv, set * 1.1 + 1.013)) || ORIFICES[ORIFICES.length - 1]).l;
const END = m => (m === 'pro' ? 60 : 55) * 60;

function costItems(d) {
  const it = [];
  if (d.hx) it.push({ name: `Steam heater E-101, ${tok('S', d.hx.area)}`, c: hxCost(d.hx.area) });
  if (d.cv) it.push({ name: `Steam control valve TV-101, Kv ${d.cv.kv}`, c: HAND * CV4[d.cv.kv] });
  if (d.tic) it.push({ name: 'Temperature transmitter and controller', c: HAND * 5000 });
  if (d.tshh) it.push({ name: 'High-high temperature trip TSHH-101', c: HAND * 4500 });
  if (d.trap) it.push({ name: 'Steam trap ST-101', c: HAND * 1500 });
  if (d.psv) { const o = ORIFICES.find(o => o.l === d.psv.orifice); it.push({ name: `Relief valve PSV-101, orifice ${o.l}`, c: HAND * o.c }); }
  return it;
}
function validate(d) {
  const errs = [], warns = [], t = d.topo;
  if (!t.water) errs.push('Water must pass through the heater: connect the water inlet to the tube side in, and tube side out to the users.');
  if (!t.steam) errs.push('The heater has no steam. Connect the steam header to the shell inlet, through the control valve.');
  if (!t.cvOn) warns.push('Steam goes straight to the shell with no control valve, so nothing controls the temperature.');
  if (d.tic && !(t.ticPV && t.ticTo)) warns.push('TIC-101 needs the outlet temperature tap as input and the steam valve as output.');
  if (!t.cond) warns.push('The shell condensate outlet goes nowhere. Condensate will flood the heater.');
  if (d.psv && !t.psvOn) warns.push('PSV-101 must connect to the steam line after the control valve, where it sees shell pressure.');
  if (d.tshh && !(t.tshhPV && t.tshhTo)) warns.push('TSHH-101 must read the outlet temperature tap and act on the steam valve.');
  return { errs, warns };
}
function createSim(d, mode) {
  const t = d.topo, pro = mode === 'pro';
  const st = { t: 0, F: 30, Tin: 25, Tout: 25, ttRead: 25, x: 0, ps: 1.0, ms: 0, mr: 0, Q: 0, events: [], hist: [], done: false, tripped: false, ttFail: false };
  const acc = { inBand: 0, win: 0, steam: 0, waste: 0, overP: false, overPP: false, hot: false, travel: 0, maxPs: 0, maxT: 0, saved: false, nuisance: false };
  const ev = makeEvents(st), rnd = lcg(4242);
  const A = d.hx ? d.hx.area : 0;
  const flood = t.cond ? 1 : 0.35, blow = t.cond === 'direct';
  const psvA = d.psv && t.psvOn ? ORIFICES.find(o => o.l === d.psv.orifice).a : 0;
  const ticOK = d.tic && t.ticPV && t.ticTo && t.cvOn, tshhOK = d.tshh && t.tshhPV && t.tshhTo && t.cvOn;
  function solve() {
    const kvx = t.cvOn ? kvAt(d.cv.kv, st.x) : (t.steam ? 40 : 0);
    const mcp = st.F * 1000 / 3600 * 4.18, UA = Uw * A * flood;
    const eff = mcp > 0 ? 1 - Math.exp(-UA / mcp) : 1;
    const need = ps => { const Ts = tsat(ps); return Math.max(0, mcp * (Ts - st.Tin) * eff) * 3600 / HFG; };
    const relief = ps => { if (!psvA) return 0; const pg = ps - 1.013; if (pg <= d.psv.set) return 0; return steamRelief(psvA, ps) * Math.min(1, (pg - d.psv.set) / (0.1 * d.psv.set)); };
    let lo = 0.1, hi = P1;
    for (let i = 0; i < 50; i++) { const ps = (lo + hi) / 2; if (valveFlow(kvx, ps) - need(ps) - relief(ps) > 0) lo = ps; else hi = ps; }
    st.ps = (lo + hi) / 2; st.ms = valveFlow(kvx, st.ps); st.mr = relief(st.ps);
    st.Q = (st.ms - st.mr) * HFG / 3600;
    return mcp > 0 ? st.Tin + st.Q / mcp : st.Tin;
  }
  function step(dt) {
    if (st.done) return;
    const m = st.t / 60;
    const Ft = m < 15 ? 30 : m < 30 ? 40 : 20;
    if (Ft !== st.Ft) { if (st.Ft != null) ev('info', `Water flow starts changing to ${tok('Q', Ft)} over 2 minutes.`); st.Ft = Ft; }
    st.F += Math.max(-dt / 12, Math.min(dt / 12, Ft - st.F));
    if (m >= 40 && !st.cold) { st.cold = true; ev('info', `Inlet water temperature starts falling to ${tok('T', 15)}.`); }
    if (st.cold) st.Tin = Math.max(15, st.Tin - dt / 12);
    if (pro && m >= 45 && !st.ttFail) { st.ttFail = true; ev('fault', `Fault: temperature transmitter TT-101 fails and reads a steady ${tok('T', 40)}.`); }
    const real = st.ttRead + (st.Tout - st.ttRead) * Math.min(1, dt / 5);
    st.ttRead = real + (rnd() - 0.5) * 0.2;
    const pv = st.ttFail ? 40 : st.ttRead;
    let target = t.cvOn ? 1 : 1;
    if (ticOK) { const e = (d.tic.sp - pv) / 150 * 100; target = pi(st, 'iT', d.tic.kc, d.tic.ti, e, dt, d.tic.ti > 0 ? 0 : 50) / 100; }
    if (tshhOK && !st.tripped && st.ttRead >= d.tshh.set) { st.tripped = true; ev('trip', `TSHH-101 trips and shuts the steam valve at ${tok('T', st.ttRead.toFixed(0))}.`); if (st.ttFail) acc.saved = true; else acc.nuisance = true; }
    if (st.tripped) target = 0;
    if (t.cvOn) { const rate = st.tripped ? 0.5 : 0.1; const dx = Math.max(-rate * dt, Math.min(rate * dt, st.tripped ? target - st.x : (target - st.x) * Math.min(1, dt / 4))); acc.travel += Math.abs(dx); st.x = Math.max(0, Math.min(1, st.x + dx)); }
    const Tss = solve();
    st.Tout += (Tss - st.Tout) * Math.min(1, dt / 25);
    acc.maxPs = Math.max(acc.maxPs, st.ps - 1.013); acc.maxT = Math.max(acc.maxT, st.Tout);
    if (st.ps - 1.013 > SHELL + 0.02 && !psvA && !acc.overP) { acc.overP = true; ev('fail', `Heater shell reached ${tok('P', (st.ps - 1.013).toFixed(1))}, above its ${tok('P', SHELL)} rating, with no relief valve.`); }
    if (psvA && st.ps - 1.013 > SHELL * 1.1 + 0.02 && !acc.overPP) { acc.overPP = true; ev('fail', `Heater shell reached ${tok('P', (st.ps - 1.013).toFixed(1))}. PSV-101 is too small.`); }
    if (st.mr > 1 && !acc.lifted) { acc.lifted = true; ev('alarm', 'PSV-101 lifts and vents steam.'); }
    if (st.Tout > HOT && !acc.hot) { acc.hot = true; ev('fail', `Water at ${tok('T', st.Tout.toFixed(0))} reached the users. Above ${tok('T', HOT)} it can scald and flash to steam.`); }
    if (m >= 5) { const scored = !pro || m < 45; if (scored) { acc.win += dt; if (Math.abs(st.Tout - SP) <= BAND) acc.inBand += dt; } }
    acc.steam += st.ms * dt / 3600; if (blow) acc.waste += 0.3 * st.ms * dt / 3600;
    st.t += dt;
    if (Math.round(st.t) % 10 === 0) st.hist.push({ t: st.t, T: st.Tout, ttr: pv, ms: st.ms, F: st.F, ps: st.ps - 1.013 });
    if (st.t >= END(mode)) st.done = true;
  }
  return { st, acc, step, design: d, mode };
}
function lifecycle(sim) {
  const capex = costItems(sim.design).reduce((a, b) => a + b.c, 0), hrs = sim.st.t / 3600;
  const kgph = (sim.acc.steam + sim.acc.waste) / Math.max(0.01, hrs);
  return Object.assign(lifecycleOf(capex, kgph * HOURS * STEAM), { avgKW: 0, kgph });
}
function score(sim, refTotal) {
  const d = sim.design, a = sim.acc, t = d.topo, f = [], fails = []; let S = 100;
  const pen = (n, s) => { S -= n; f.push({ k: 'bad', t: s, n: -n }); }, good = s => f.push({ k: 'good', t: s });
  if (!(d.psv && t.psvOn)) pen(30, `Steam arrives at ${tok('P', 10)} but the shell is rated for ${tok('P', SHELL)}. If the control valve fails open, the shell overpressures. It needs a relief valve.`);
  else if (!t.psvVent) pen(10, 'PSV-101 outlet is not piped to a safe vent location.');
  else good('PSV-101 protects the shell if the steam valve fails open.');
  if (d.cv) { if (d.cv.fail === 'FO') pen(15, 'The steam valve fails open. On air loss it would overheat the water and overpressure the shell.'); else good('The steam valve fails closed.'); }
  if (t.cond === 'direct') f.push({ k: 'bad', t: 'Condensate drains straight to the header with no steam trap, so live steam blows through and is wasted (about 30% more steam).' });
  else if (!t.cond) f.push({ k: 'bad', t: 'Condensate has nowhere to go, so it floods the shell and covers most of the tubes.' });
  else good('A steam trap holds steam in the shell and lets only condensate out.');
  if (sim.mode === 'pro' && !(d.tshh && t.tshhPV && t.tshhTo)) pen(15, 'No independent high temperature trip. One failed transmitter can send scalding water to users.');
  if (a.saved) good('TSHH-101 shut the steam when TT-101 failed, keeping the water safe.');
  if (a.nuisance) pen(5, 'The high temperature trip fired in normal operation. Set it higher or tune the controller.');
  if (a.overP) fails.push('The heater shell was overpressured.');
  if (a.overPP) fails.push('The relief valve was too small.');
  if (a.hot) fails.push(`Water hotter than ${HOT} °C reached the users.`);
  const frac = a.inBand / Math.max(1, a.win), smooth = Math.max(0, Math.min(1, 1 - (a.travel - 8) / 24));
  if (smooth < 0.7) f.push({ k: 'bad', t: `The steam valve moved ${a.travel.toFixed(0)} full strokes. Tuning this aggressive wears the valve.` });
  f.push({ k: frac > 0.85 ? 'good' : 'bad', t: `Outlet temperature stayed within ${tok('T', SP)} ±${tok('D', BAND)} for ${Math.round(frac * 100)}% of the time.` });
  const lc = lifecycle(sim);
  return finalScore(S, 85 * frac + 15 * smooth, costScore(refTotal, lc.total), fails, f, lc, { frac });
}
function refDesign(mode) {
  return { hx: { area: 30 }, cv: { kv: 40, fail: 'FC' }, tic: { sp: 80, kc: 3, ti: 0.5 }, tshh: mode === 'pro' ? { set: 88 } : null, trap: true, psv: { set: 6, orifice: autoOrif(40, 6) },
    topo: { water: true, steam: true, cvOn: true, ticPV: true, ticTo: true, cond: 'trap', psvOn: true, psvVent: true, tshhPV: mode === 'pro', tshhTo: mode === 'pro' } };
}

const LV = {
  id: 'l4', num: 4, title: 'Heat the water', concepts: 'Heat exchangers, steam, temperature control',
  brief: () => `<p>Our users need hot water at ${tok('T', SP)} ±${tok('D', BAND)}. Heat it with plant steam in a shell and tube heater, while the water flow swings and the inlet water gets colder. Never send water above ${tok('T', HOT)}.</p>
  <dl><dt>Water</dt><dd>${tok('Q', 30)} at ${tok('T', 25)}, changing to ${tok('Q', 40)}, then ${tok('Q', 20)}. Inlet later drops to ${tok('T', 15)}</dd>
  <dt>Steam</dt><dd>Saturated steam header at ${tok('P', 10)}. Condensate returns to a header</dd>
  <dt>Heater shell</dt><dd>Rated for ${tok('P', SHELL)}. Overall U = 1.5 kW/m²K</dd>
  <dt>Cost basis</dt><dd>Installed capital plus 10 years of steam at $15 per tonne</dd></dl>`,
  proNote: 'Pro mode: no hints, free PI tuning, manual relief sizing, and an instrument fault during the run.',
  studentNote: 'Student mode: hints are on, tuning comes as presets, and the relief valve can size itself.',
  tunings: TUN,
  items: {
    hx: { sym: 'hx', tag: 'E-101', name: 'Steam heater', note: 'Shell and tube exchanger', ports: { tin: [-76, 0, 'p', 'in', 'l'], tout: [76, 0, 'p', 'out', 'r'], sin: [-30, -30, 'p', 'in', 'u'], sout: [30, 30, 'p', 'out', 'd'] } },
    cv: { sym: 'cv', tag: 'TV-101', name: 'Steam control valve', note: 'Throttles steam', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [28, 0, 'p', 'out', 'r'], sig: [0, -40, 's', 'in', 'u'] } },
    tic: { sym: 'bubble', letters: 'TIC', loop: '101', tag: 'TIC-101', name: 'Temperature controller', note: 'Transmitter + PID controller', ports: { pv: [22, 0, 's', 'in', 'r'], op: [-22, 0, 's', 'out', 'l'] } },
    tshh: { sym: 'bubble', letters: 'TSHH', loop: '101', tag: 'TSHH-101', name: 'High-high temperature trip', note: 'Independent sensor, shuts steam', ports: { pv: [22, 0, 's', 'in', 'r'], trip: [-22, 0, 's', 'out', 'l'] } },
    trap: { sym: 'trap', tag: 'ST-101', name: 'Steam trap', note: 'Passes condensate, holds steam', ports: { in: [0, -20, 'p', 'in', 'u'], out: [0, 20, 'p', 'out', 'd'] } },
    psv: { sym: 'psv', tag: 'PSV-101', name: 'Relief valve', note: 'Opens above its set pressure', ports: { in: [0, 26, 'p', 'in', 'd'], out: [26, 0, 'p', 'out', 'r'] } },
  },
  fixed: {
    win: { tag: 'Water in', ports: { out: [120, 400, 'p', 'out', 'r'] } },
    wout: { tag: 'Hot water out', ports: { in: [860, 400, 'p', 'in', 'l'], tt: [900, 360, 's', 'out', 'u'] } },
    stm: { tag: 'Steam header', ports: { out: [120, 120, 'p', 'out', 'r'] } },
    cond: { tag: 'Condensate', ports: { in: [560, 520, 'p', 'in', 'd'] } },
    vent: { tag: 'Vent', ports: { in: [660, 60, 'p', 'in', 'u'] } },
  },
  allowed: ['win.out>hx.tin', 'hx.tout>wout.in', 'stm.out>cv.in', 'cv.out>hx.sin', 'stm.out>hx.sin', 'cv.out>psv.in', 'psv.out>vent.in', 'hx.sout>trap.in', 'trap.out>cond.in', 'hx.sout>cond.in', 'wout.tt>tic.pv', 'wout.tt>tshh.pv', 'tic.op>cv.sig', 'tshh.trip>cv.sig'],
  multiIn: { 'cv.sig': 1 }, multiOut: { 'cv.out': 1, 'wout.tt': 1 },
  defCfg: { hx: () => ({ area: 30 }), cv: () => ({ kv: 40, fail: 'FC' }), tic: () => ({ sp: 80, tuning: 'medium', kc: 3, ti: 0.5 }), tshh: () => ({ set: 88 }), trap: () => ({}), psv: () => ({ set: 6, orifice: 'auto' }) },
  defPos: { hx: [460, 400], cv: [300, 200], tic: [560, 220], tshh: [740, 250], trap: [490, 470], psv: [420, 120] },
  fixedArt(live) {
    const T = live ? live.T : null;
    return `<path d="M40 400H120" class="pl"/><text class="tag" x="30" y="430">Water in</text><text class="small" x="30" y="446">${live ? U.Q(live.F) + ', ' + U.T(live.Tin) : 'from upstream pump'}</text>
    <path d="M860 400H960" class="pl" marker-end="url(#ar)"/><circle cx="900" cy="400" r="4" fill="var(--line)"/><path d="M900 400V360" class="sl"/><text class="tag" x="870" y="430">Hot water to users</text><text class="small" x="870" y="446">TT tap${T != null ? ': ' + U.T(T) : ''}</text>
    <path d="M40 120H120" class="pl" style="stroke-width:4"/><text class="tag" x="30" y="100">Steam header</text><text class="small" x="30" y="146">${U.P(10)} saturated</text>
    <path d="M500 540H700" class="pl" style="stroke-width:4"/><text class="small" x="580" y="556">Condensate header</text>
    <path d="M660 60V30" class="pl"/><text class="small" x="670" y="40">To safe vent</text>
    ${live && live.ps != null ? `<text class="small" x="300" y="290">Shell ${U.P(live.ps)}</text>` : ''}`;
  },
  topo(S, linked, has) {
    const hx = has('hx'), cv = has('cv');
    return {
      water: hx && linked('win', 'out', 'hx', 'tin') && linked('hx', 'tout', 'wout', 'in'),
      steam: hx && ((cv && linked('stm', 'out', 'cv', 'in') && linked('cv', 'out', 'hx', 'sin')) || linked('stm', 'out', 'hx', 'sin')),
      cvOn: hx && cv && linked('stm', 'out', 'cv', 'in') && linked('cv', 'out', 'hx', 'sin'),
      ticPV: has('tic') && linked('wout', 'tt', 'tic', 'pv'), ticTo: has('tic') && cv && linked('tic', 'op', 'cv', 'sig'),
      tshhPV: has('tshh') && linked('wout', 'tt', 'tshh', 'pv'), tshhTo: has('tshh') && cv && linked('tshh', 'trip', 'cv', 'sig'),
      cond: hx && has('trap') && linked('hx', 'sout', 'trap', 'in') && linked('trap', 'out', 'cond', 'in') ? 'trap' : hx && linked('hx', 'sout', 'cond', 'in') ? 'direct' : null,
      psvOn: has('psv') && cv && linked('cv', 'out', 'psv', 'in'), psvVent: has('psv') && linked('psv', 'out', 'vent', 'in'),
    };
  },
  design(S, t, m) {
    const c = k => S.items[k] && S.items[k].cfg;
    const tic = c('tic') ? { ...c('tic') } : null;
    if (tic && m === 'student') { const tu = TUN.find(x => x.id === tic.tuning) || TUN[1]; tic.kc = tu.kc; tic.ti = tu.ti; }
    if (tic) { tic.kc = Math.max(0, +tic.kc || 0); tic.ti = Math.max(0, +tic.ti || 0); }
    const psv = c('psv') ? { ...c('psv') } : null;
    if (psv && psv.orifice === 'auto') psv.orifice = m === 'pro' ? 'G' : autoOrif(c('cv') ? c('cv').kv : 40, psv.set);
    return { hx: c('hx') ? { ...c('hx') } : null, cv: c('cv') ? { ...c('cv') } : null, tic, tshh: c('tshh') ? { ...c('tshh') } : null, trap: !!c('trap'), psv, topo: t };
  },
  validate, costItems, createSim, score, refDesign, lifecycle,
  fields(id, c, d) {
    if (id === 'hx') return optsH('Heat transfer area', AREAS.map(a => optH('area', a, c.area, U.S(a), money(hxCost(a)), 'n')).join('')) + `<p class="muted">Heating ${U.Q(40)} from ${U.T(15)} to ${U.T(80)} takes about 2.5 MW, roughly 4,300 kg/h of steam. More area lets the shell run at lower steam pressure.</p>`;
    if (id === 'cv') return optsH('Valve size (Kv)', KV4.map(k => optH('kv', k, c.kv, `Kv ${k}`, `${U.M(valveFlow(k, 4))} max into a ${U.P(3)} shell`, 'n')).join('')) + optsH('Fail position', optH('fail', 'FC', c.fail, 'Fail closed (FC)') + optH('fail', 'FO', c.fail, 'Fail open (FO)'));
    if (id === 'tic') {
      let h = selH('sp', 'Setpoint', [78, 80, 82].map(v => [v, U.T(v)]), c.sp);
      if (mode === 'student') h += optsH('Tuning', TUN.map(tu => optH('tuning', tu.id, c.tuning, tu.name, `Kc ${tu.kc}${tu.ti ? ', Ti ' + tu.ti + ' min' : ''}`, 'tuning')).join(''));
      else h += `<div class="row">${numH('kc', 'Gain Kc (%/%)', c.kc, 0.1)}${numH('ti', 'Reset Ti (min, 0 = off)', c.ti, 0.1)}</div>`;
      return h;
    }
    if (id === 'tshh') return selH('set', 'Trip point', [85, 88, 90, 92, 95].map(v => [v, U.T(v)]), c.set) + '<p class="muted">Its own sensor in the same outlet tap. When it trips, it slams the steam valve shut in about 2 seconds. Allow for the delay: the water is still heating while the trip acts.</p>';
    if (id === 'trap') return '<p>A float and thermostatic trap. Fit it between the shell condensate outlet and the condensate header.</p>';
    if (id === 'psv') {
      const kv = d.cv ? d.cv.kv : 40;
      return selH('set', 'Set pressure', SETS.map(v => [v, U.P(v)]), c.set) + optsH('Orifice', (mode === 'student' ? optH('orifice', 'auto', c.orifice, 'Auto-size for the steam valve', autoOrif(kv, c.set)) : '') + ORIFICES.map(o => optH('orifice', o.l, c.orifice, `${o.l}: ${U.A(o.a)}`, U.M(steamRelief(o.a, c.set * 1.1 + 1.013)))).join('')) + `<p class="muted">Steam capacity at 110% of set. The worst case is TV-101 stuck wide open: Kv ${kv} then passes ${U.M(valveFlow(kv, c.set * 1.1 + 1.013))}.</p>`;
    }
    return '';
  },
  refLayout(pro) {
    const S = { items: { hx: { x: 460, y: 400, cfg: { area: 30 } }, cv: { x: 300, y: 200, cfg: { kv: 40, fail: 'FC' } }, tic: { x: 560, y: 220, cfg: { sp: 80, tuning: 'medium', kc: 3, ti: 0.5 } }, trap: { x: 490, y: 470, cfg: {} }, psv: { x: 420, y: 120, cfg: { set: 6, orifice: 'auto' } } },
      edges: [['win.out', 'hx.tin'], ['hx.tout', 'wout.in'], ['stm.out', 'cv.in'], ['cv.out', 'hx.sin'], ['cv.out', 'psv.in'], ['psv.out', 'vent.in'], ['hx.sout', 'trap.in'], ['trap.out', 'cond.in'], ['wout.tt', 'tic.pv'], ['tic.op', 'cv.sig']].map(([a, b], i) => ({ from: a.split('.'), to: b.split('.'), kind: i < 8 ? 'p' : 's' })) };
    if (pro) { S.items.tshh = { x: 740, y: 250, cfg: { set: 88 } }; S.edges.push({ from: ['wout', 'tt'], to: ['tshh', 'pv'], kind: 's' }, { from: ['tshh', 'trip'], to: ['cv', 'sig'], kind: 's' }); }
    return S;
  },
  live(sim) {
    const st = sim.st;
    const steamy = e => ['stm', 'cv', 'psv', 'trap'].includes(e.from[0]) || e.to[0] === 'trap' || e.to[0] === 'cond' || e.to[1] === 'sin';
    return { T: st.Tout, F: st.F, Tin: st.Tin, ps: st.ps - 1.013, flowing: e => (e.from[0] === 'psv' || e.to[0] === 'psv') ? st.mr > 1 : steamy(e) ? st.ms > 5 : st.F > 0, sym: {
      cv: { x: st.x, note: st.tripped ? 'TRIPPED' : '' }, tic: { v: tok('T', (st.ttFail ? 40 : st.ttRead).toFixed(0)) }, tshh: { trip: st.tripped }, psv: { relief: st.mr > 1 }, hx: { note: st.Tout > 95 ? 'OVERHEATING' : '' } } };
  },
  readouts: st => [['Outlet', tok('T', st.Tout.toFixed(1))], ['Water', tok('Q', st.F)], ['Steam', tok('M', st.ms.toFixed(0))], ['Shell', tok('P', (st.ps - 1.013).toFixed(2))]],
  trends: [
    { label: 'Outlet temperature (band = spec)', u: 'T', vmax: 120, band: [SP - BAND, SP + BAND], series: [['T', '--red']] },
    { label: 'Shell pressure', u: 'P', vmax: 8, series: [['ps', '--water']] },
  ],
  hints(S, t) {
    return [
      [t.water, 'Place E-101 and run the water through its tubes (tube in, tube out)'],
      [t.cvOn, 'Feed steam from the header through TV-101 into the shell'],
      [t.cond === 'trap', 'Drain the shell condensate through a steam trap to the condensate header'],
      [t.ticPV && t.ticTo, 'Control the outlet temperature: tap to TIC-101, TIC-101 to TV-101'],
      [t.psvOn, 'The shell is rated lower than the steam header. What protects it?'],
    ];
  },
  debrief(sim) {
    return `<p>Size the heater for the worst case: ${tok('Q', 40)} heated from ${tok('T', 15)} needs about 2.5 MW. With ${tok('S', 30)} the shell runs below ${tok('P', 1)}, leaving the control valve room to respond. A small heater has to run the shell hot and close to its rating. A large one costs more but controls gently.</p>
    <p>Control the steam, not the water. TV-101 sets the shell pressure, and so the condensing temperature. Make it fail closed. A steam trap keeps live steam in the shell and lets condensate out. Without one, steam is wasted or the shell floods.</p>
    <p>Whenever a supply (here ${tok('P', 10)} steam) can exceed equipment ratings (the ${tok('P', SHELL)} shell), add a relief valve sized for the control valve stuck wide open.${sim.mode === 'pro' ? ' And protect the users with an independent high-high temperature trip, because the controller cannot save you when its own transmitter fails. Set the trip with margin: the water keeps heating for several seconds after the trip fires, so a trip at ' + tok('T', 92) + ' lets water past ' + tok('T', 95) + '.' : ''}</p>`;
  },
};
LEVELS.push(LV);
})();
