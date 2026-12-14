// ===== Steady-state flowsheet solver, unit operations, costing and safety (no DOM) =====
if (typeof SPECIES === 'undefined' && typeof require !== 'undefined') Object.assign(globalThis, require('./chem.js'));

const FX = { CE: 812 / 532.9, HRS: 8000, PVF: 6.71, MAINT: 0.05 };
// Utilities: temperature °C and price $/GJ of heat (electricity $/GJ of work)
const UTIL = {
  lps: { name: 'LP steam, 5 barg', T: 159, price: 7.0, h: 6000 },
  hps: { name: 'HP steam, 40 barg', T: 252, price: 10.0, h: 6000 },
  fired: { name: 'Fired heater, natural gas', T: 1100, price: 4.2, h: 0 },
  cw: { name: 'Cooling water, 30 to 40 °C', T: 30, Tout: 40, price: 0.35, h: 3000 },
  chill: { name: 'Chilled water, 5 °C', T: 5, Tout: 12, price: 4.5, h: 2500 },
  refr: { name: 'Refrigerant, −35 °C', T: -35, price: 12.0, h: 1500 },
  elec: { name: 'Electricity', price: 26.4 },
};
const C2K = c => c + 273.15, K2C = k => k - 273.15;
const cap = (a, b, n, S, f) => f * FX.CE * (a + b * Math.pow(S, n));
// Installed costs (Towler & Sinnott 2010 purchased-cost correlations × installation factor), 2025 USD
const COST = {
  vessel: (m, vert, alloy) => cap(vert ? (alloy ? 17400 : 11600) : (alloy ? 12800 : 10200), vert ? (alloy ? 79 : 34) : (alloy ? 73 : 31), 0.85, Math.max(160, m), 4),
  trays: (D, n) => n * cap(110, 380, 1.8, Math.max(0.5, D), 4),
  hx: A => { const n = Math.max(1, Math.ceil(A / 1000)); return n * cap(32000, 70, 1.2, Math.max(10, A / n), 3.5); },
  fired: MW => cap(80000, 109000, 0.8, Math.max(0.2, MW), 2.2),
  pump: Ls => 2 * cap(8000, 240, 0.9, Math.max(0.2, Ls), 4),                        // duty + installed spare
  motor: kW => 2 * 4 * FX.CE * Math.max(800, -1100 + 2100 * Math.pow(Math.max(0.5, kW), 0.6)),
  comp: kW => cap(580000, 20000, 0.6, Math.max(75, kW), 2.5),
  cstr: V => { const n = Math.max(1, Math.ceil(V / 100)); return n * cap(61500, 32500, 0.8, Math.max(0.5, V / n), 4); },
  valve: () => 4 * 4000 * FX.CE,
  psv: () => 15000,
};

// Shell mass (kg) of a cylindrical vessel with heads. P bar abs, D and L m
function shellMass(D, L, P, Tmax) {
  const Pd = Math.max(3.5, 1.1 * (P - 1.013)) * 0.1;                      // design pressure MPa gauge
  const Sa = Tmax > 400 ? 60 : 88.9;
  let t = Pd * D / (2 * Sa * 0.85 - 1.2 * Pd) + 0.002;
  t = Math.max(t, D < 1 ? 0.005 : D < 2 ? 0.007 : D < 2.5 ? 0.009 : 0.010);
  if (P < 0.9) t *= 1.5;                                                   // vacuum: stiffened shell
  return 8000 * Math.PI * D * (L + 0.8 * D) * t;
}

// ---------- stream helpers ----------
const cloneS = s => mkS(s.n.slice(), s.T, s.P);
const scaleS = (s, f) => mkS(s.n.map(v => v * f), s.T, s.P);
function mixAll(list, P) {
  const ss = list.filter(s => s && totN(s) > 1e-12);
  const Pm = P != null ? P : (list.length ? Math.min(...list.map(s => s.P)) : 1.01325);
  if (!ss.length) return mkS(zeros(), list.length ? list[0].T : T0, Pm);
  if (ss.length === 1 && P == null) return cloneS(ss[0]);
  const n = zeros(); let H = 0, Tg = 0, Nt = 0;
  for (const s of ss) { s.n.forEach((v, i) => n[i] += v); H += Hof(s); Tg += s.T * totN(s); Nt += totN(s); }
  return flashPH(n, Pm, H, Tg / Nt);
}
const vapOf = s => { const st = state(s); return mkS(st.y.map(v => v * st.N * st.V), s.T, s.P); };
const liqOf = s => { const st = state(s); return mkS(st.x.map(v => v * st.N * (1 - st.V)), s.T, s.P); };
const massFrac = (s, i) => { const m = massOf(s); return m > 0 ? s.n[i] * SPECIES[i].mw / m : 0; };

function chooseHot(ToutC) { return ToutC + 10 <= UTIL.lps.T ? 'lps' : ToutC + 10 <= UTIL.hps.T ? 'hps' : 'fired'; }
function chooseCold(ToutC) { return ToutC >= 40 ? 'cw' : ToutC >= 15 ? 'chill' : 'refr'; }
const lmtd = (a, b) => { a = Math.max(a, 0.5); b = Math.max(b, 0.5); return Math.abs(a - b) < 1e-6 ? a : (a - b) / Math.log(a / b); };
function hProc(sIn, sOut) {
  const a = state(sIn).V, b = state(sOut).V;
  if (Math.abs(a - b) > 0.2) return 3000;                                  // boiling or condensing
  const v = (a + b) / 2;
  return v > 0.5 ? (sIn.P > 10 ? 500 : 150) : 1500;
}
// Heat a process stream with a utility. Q kW (+ heating). Returns area, utility, capital
function utilityExchange(sIn, sOut, Q) {
  const TiC = K2C(sIn.T), ToC = K2C(sOut.T);
  if (Math.abs(Q) < 0.5) return { util: null, A: 0, capital: 0, warns: [] };
  if (Q > 0) {
    const u = chooseHot(ToC);
    if (u === 'fired') return { util: u, A: 0, capital: COST.fired(Q / 1000), warns: [] };
    const U = 1 / (1 / hProc(sIn, sOut) + 1 / UTIL[u].h), d = lmtd(UTIL[u].T - TiC, UTIL[u].T - ToC), A = Q * 1000 / (U * d);
    return { util: u, A, capital: COST.hx(A), warns: [] };
  }
  const u = chooseCold(ToC), ut = UTIL[u], tout = ut.Tout != null ? ut.Tout : ut.T;
  const U = 1 / (1 / hProc(sIn, sOut) + 1 / ut.h), d = lmtd(TiC - tout, ToC - ut.T), A = -Q * 1000 / (U * d);
  return { util: u, A, capital: COST.hx(A), warns: [] };
}

// ---------- reactions in a reactor ----------
// Solve CSTR extents at fixed T. n: inlet flows. Returns outlet flows.
function cstrExtents(n, T, P, Vr, cat, ph, rx, guess) {
  const xi = guess ? guess.slice() : rx.map(() => 0);
  const outN = () => { const o = n.slice(); rx.forEach((r, j) => r.nuA.forEach((v, i) => { if (v) o[i] += v * xi[j]; })); return o.map(v => Math.max(0, v)); };
  const Vph = ph === 'L' ? 0.8 * Vr : Vr;
  for (let outer = 0; outer < 40; outer++) {
    let ch = 0;
    rx.forEach((r, j) => {
      const k = rateK(r, T, cat);
      // bounds for xi_j with others fixed
      const base = n.slice(); rx.forEach((q, m) => { if (m !== j) q.nuA.forEach((v, i) => { if (v) base[i] += v * xi[m]; }); });
      let hi = Infinity, lo = r.K ? -Infinity : 0;
      r.nuA.forEach((v, i) => { if (v < 0) hi = Math.min(hi, Math.max(0, base[i]) / -v); if (v > 0 && r.K) lo = Math.max(lo, -Math.max(0, base[i]) / v); });
      if (!isFinite(hi)) hi = 0; if (!isFinite(lo)) lo = 0;
      const g = x => { const o = base.map((b, i) => Math.max(0, b + r.nuA[i] * x)); return x - 3600 * Vph * r.rate(k, concOf(o, T, P, ph), r); };
      let a = lo, b = hi;
      if (g(a) >= 0) { ch = Math.max(ch, Math.abs(xi[j] - a)); xi[j] = a; return; }
      if (g(b) <= 0) { ch = Math.max(ch, Math.abs(xi[j] - b)); xi[j] = b; return; }
      for (let it = 0; it < 60; it++) { const m = (a + b) / 2; if (g(m) > 0) b = m; else a = m; }
      const nx = (a + b) / 2; ch = Math.max(ch, Math.abs(nx - xi[j]) / (Math.abs(nx) + 1e-6)); xi[j] = nx;
    });
    if (ch < 1e-7) break;
  }
  return { n: outN(), xi };
}

// Reactions that can run: every reactant is fed or made by another active reaction
function activeRx(n) {
  const have = new Set(n.map((v, i) => v > 1e-12 ? i : -1).filter(i => i >= 0)), act = [];
  let grew = true;
  while (grew) { grew = false; for (const r of REACTIONS) { if (act.includes(r)) continue; if (r.nuA.every((v, i) => v >= 0 || have.has(i))) { act.push(r); r.nuA.forEach((v, i) => { if (v > 0) have.add(i); }); grew = true; } } }
  return REACTIONS.filter(r => act.includes(r));
}

// ---------- unit operations ----------
// Each unit: ports, defaults, and calc(cfg, ins) → { outs, ... }. ins: { port: [streams] }
const UNITS = {
  feed: { name: 'Feed', ins: [], outs: ['out'],
    def: () => ({ comp: { H2O: 100 }, basis: 'mass', flow: 1000, T: 25, P: 1.5, price: null }),
    calc(c) {
      const n = zeros(), tot = sum(Object.values(c.comp).map(Number));
      if (tot > 0) {
        if (c.basis === 'mole') { let mw = 0; for (const k in c.comp) mw += c.comp[k] / tot * SPECIES[SI[k]].mw; for (const k in c.comp) n[SI[k]] = c.flow / mw * c.comp[k] / tot; }
        else for (const k in c.comp) n[SI[k]] = c.flow * c.comp[k] / tot / SPECIES[SI[k]].mw;
      }
      const s = mkS(n, C2K(c.T), c.P);
      return { outs: { out: s }, warns: [] };
    } },
  product: { name: 'Product', ins: ['in'], outs: [],
    def: () => ({ dest: 'sell', sp: 'H2O', purity: 99 }),
    calc(c, ins) { return { outs: {}, inS: mixAll(ins.in || []), warns: [] }; } },
  mixer: { name: 'Mixer', ins: ['in'], outs: ['out'], def: () => ({}),
    calc(c, ins) { return { outs: { out: mixAll(ins.in || []) }, capital: 5000 * FX.CE, warns: [] }; } },
  splitter: { name: 'Splitter', ins: ['in'], outs: ['out1', 'out2'], def: () => ({ frac: 10 }),
    calc(c, ins) { const s = mixAll(ins.in || []), f = Math.min(1, Math.max(0, c.frac / 100)); return { outs: { out1: scaleS(s, 1 - f), out2: scaleS(s, f) }, capital: COST.valve(), warns: [] }; } },
  pump: { name: 'Pump', ins: ['in'], outs: ['out'], def: () => ({ P: 5 }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), st = state(s), warns = [];
      if (c.P < s.P) warns.push(['err', `Outlet pressure is below the inlet (${s.P.toFixed(2)} bar). Use a valve to let pressure down.`]);
      if (st.N > 0 && st.V > 0.01) warns.push(['fail', 'Vapour at the pump suction: the pump will cavitate. Cool the feed or raise the suction pressure.']);
      const Q = liqVol(s.n) / 3600, dP = Math.max(0, c.P - s.P) * 1e5, eta = 0.7, kW = Q * dP / eta / 1000;
      const out = mkS(s.n.slice(), s.T, c.P);
      return { outs: { out }, power: kW, capital: kW > 0.01 ? COST.pump(Q * 1000) + COST.motor(kW) : 0, size: `${(Q * 3600).toFixed(1)} m³/h`, warns };
    } },
  comp: { name: 'Compressor', ins: ['in'], outs: ['out'], def: () => ({ P: 10 }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), st = state(s), warns = [];
      if (st.N <= 0) return { outs: { out: mkS(s.n, s.T, c.P) }, warns };
      if (st.V < 0.999) warns.push(['fail', 'Liquid at the compressor suction will wreck the machine. Put a knock-out drum in front of it.']);
      if (c.P < s.P) warns.push(['err', 'Outlet pressure is below the inlet. Use a valve to let pressure down.']);
      const r = Math.max(1, c.P / s.P), ns = Math.max(1, Math.ceil(Math.log(r) / Math.log(3.5))), rs = Math.pow(r, 1 / ns);
      let T = s.T, P = s.P, W = 0, Qic = 0; const n = s.n;
      for (let k = 0; k < ns; k++) {
        const Cp = n.reduce((a, v, i) => a + v * cpV(i, T), 0) / st.N, g = Cp / (Cp - RG);
        const T2s = T * Math.pow(rs, (g - 1) / g), T2 = T + (T2s - T) / 0.75;
        W += n.reduce((a, v, i) => a + v * (hV(i, T2) - hV(i, T)), 0) / 3600; P *= rs;
        if (k < ns - 1) { Qic += n.reduce((a, v, i) => a + v * (hV(i, T2) - hV(i, s.T)), 0) / 3600; T = s.T; } else T = T2;
      }
      if (K2C(T) > 200) warns.push(['warn', `Discharge is ${K2C(T).toFixed(0)} °C. Above about 200 °C seals and lubricants suffer: add a stage or intercooling.`]);
      return { outs: { out: mkS(n.slice(), T, c.P) }, power: W, util: Qic > 0 ? [['cw', Qic]] : [], capital: COST.comp(W) + (Qic > 0 ? COST.hx(Qic * 1000 / (150 * 30)) : 0), size: `${ns} stage${ns > 1 ? 's' : ''}, ${W.toFixed(0)} kW`, warns };
    } },
  valve: { name: 'Valve', ins: ['in'], outs: ['out'], def: () => ({ P: 1.5 }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), warns = [];
      if (c.P > s.P + 1e-6) warns.push(['err', `A valve can only lower pressure. The inlet is at ${s.P.toFixed(2)} bar.`]);
      const out = totN(s) > 0 ? flashPH(s.n, Math.min(c.P, s.P), Hof(s), s.T) : mkS(s.n, s.T, c.P);
      return { outs: { out }, capital: COST.valve(), warns };
    } },
  heater: { name: 'Heater or cooler', ins: ['in'], outs: ['out'], def: () => ({ T: 80 }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), out = mkS(s.n.slice(), C2K(c.T), s.P), Q = Hof(out) - Hof(s), ux = utilityExchange(s, out, Q);
      return { outs: { out }, duty: Q, util: ux.util ? [[ux.util, Math.abs(Q)]] : [], capital: ux.capital, size: ux.util === 'fired' ? `${(Q / 1000).toFixed(2)} MW fired` : `${ux.A.toFixed(0)} m²`, area: ux.A, warns: ux.warns };
    } },
  hx: { name: 'Heat exchanger', ins: ['hin', 'cin'], outs: ['hout', 'cout'], def: () => ({ Tc: 150 }),
    calc(c, ins) {
      const h = mixAll(ins.hin || []), k = mixAll(ins.cin || []), warns = [];
      if (totN(h) <= 0 || totN(k) <= 0) return { outs: { hout: h, cout: k }, warns };
      let cout = mkS(k.n.slice(), C2K(c.Tc), k.P), Q = Hof(cout) - Hof(k);
      if (Q < 0) { warns.push(['err', 'The cold-side outlet target is below its inlet temperature.']); Q = 0; cout = cloneS(k); }
      const hout = flashPH(h.n, h.P, Hof(h) - Q, h.T);
      // temperature profile in 10 slices to catch crosses
      let minAp = Infinity, A = 0, prevH = h.T, prevC = cout.T;
      const U = 1 / (1 / hProc(h, hout) + 1 / hProc(k, cout));
      for (let j = 1; j <= 10; j++) {
        const q = Q * j / 10, th = flashPH(h.n, h.P, Hof(h) - q, prevH).T, tc = flashPH(k.n, k.P, Hof(cout) - q, prevC).T;
        minAp = Math.min(minAp, th - tc);
        if (j === 1) minAp = Math.min(minAp, h.T - cout.T);
        const d = lmtd(prevH - prevC, th - tc); A += Q / 10 * 1000 / (U * Math.max(d, 1)); prevH = th; prevC = tc;
      }
      if (minAp < 0) warns.push(['err', 'Temperature cross: the cold stream cannot be heated hotter than the hot stream. Lower the cold outlet target.']);
      else if (minAp < 8) warns.push(['warn', `The closest approach is only ${minAp.toFixed(0)} K, which makes a very large exchanger. 10 to 20 K is typical.`]);
      return { outs: { hout, cout }, duty: Q, capital: COST.hx(A), area: A, size: `${A.toFixed(0)} m², approach ${minAp.toFixed(0)} K`, warns };
    } },
  cstr: { name: 'Stirred tank reactor', ins: ['in'], outs: ['out'], def: () => ({ V: 10, mode: 'iso', T: 60, P: 5, cat: 'acid', psv: true }),
    calc(c, ins, prev) {
      const s = mixAll(ins.in || []), warns = [], P = c.P, Vr = Math.max(0.01, c.V), rx = activeRx(s.n);
      if (totN(s) <= 0) return { outs: { out: mkS(s.n, s.T, P) }, warns };
      const ph = state(mkS(s.n, c.mode === 'iso' ? C2K(c.T) : s.T, P)).V > 0.5 ? 'V' : 'L';
      let T, res, roots = 1;
      const Hin = Hof(s);
      if (c.mode === 'iso') { T = C2K(c.T); res = cstrExtents(s.n, T, P, Vr, c.cat, ph, rx, prev && prev.xi && prev.xi.length === rx.length ? prev.xi : null); }
      else {
        const Q = T => { const r = cstrExtents(s.n, T, P, Vr, c.cat, ph, rx); return [Hat(r.n, T, P) - Hin, r]; };
        let a = s.T, qa = Q(a);
        const dir = qa[0] < 0 ? 1 : -1; let b = a, qb = qa, found = false; roots = 0;
        for (let step = 0; step < 400; step++) {
          b = a + dir * 3; if (b < 150 || b > 1500) break; qb = Q(b);
          if (Math.sign(qb[0]) !== Math.sign(qa[0])) { if (!found) { found = true; let lo = Math.min(a, b), hi = Math.max(a, b); for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2, qm = Q(m); if ((qm[0] < 0) === (dir > 0)) { if (dir > 0) lo = m; else hi = m; } else { if (dir > 0) hi = m; else lo = m; } } T = (lo + hi) / 2; res = Q(T)[1]; } roots++; }
          a = b; qa = qb; if (found && (dir < 0 || b > T + 300)) break;
        }
        if (!found) { T = s.T; res = { n: s.n.slice(), xi: rx.map(() => 0) }; }
        if (roots > 1) warns.push(['warn', 'This adiabatic reactor has more than one possible steady state. A small upset could ignite it to a much hotter state.']);
      }
      const out = mkS(res.n, T, P), Q = Hof(out) - Hin, st = state(out);
      if (ph === 'V' && rx.some(r => r.phase === 'L')) warns.push(['warn', `At ${K2C(T).toFixed(0)} °C and ${P.toFixed(1)} bar the contents are vapour, so the liquid-phase reaction barely runs. Raise the pressure.`]);
      if (ph === 'L' && st.V > 0.02) warns.push(['warn', `Contents boil at ${K2C(T).toFixed(0)} °C and ${P.toFixed(1)} bar (${(st.V * 100).toFixed(0)} % vapour). Raise the pressure to keep the liquid reacting.`]);
      // heat removal: jacket area for H/D = 1.5
      const D = Math.cbrt(4 * Vr / (1.5 * Math.PI)), Aj = Math.PI * D * 1.5 * D;
      let extraA = 0, util = [];
      if (Math.abs(Q) > 1) {
        const ToC = K2C(T);
        if (Q < 0) { const u = chooseCold(ToC), ut = UTIL[u]; const need = -Q * 1000 / (500 * Math.max(3, ToC - (ut.Tout != null ? (ut.T + ut.Tout) / 2 : ut.T))); util = [[u, -Q]]; if (need > Aj) { extraA = need - Aj; warns.push(['info', `The jacket only has ${Aj.toFixed(0)} m² but ${need.toFixed(0)} m² of cooling is needed. An external cooling loop has been added.`]); } }
        else { const u = chooseHot(ToC); util = [[u, Q]]; }
      }
      const exo = rx.some((r, j) => res.xi[j] > 1e-9 && dHrxn(r, T, ph) < 0) || rx.some(r => dHrxn(r, T, ph) < 0);
      const sf = mtsr(out, ph, c.cat, Vr);
      if (exo && sf.dT > 50) warns.push([sf.dT > 150 && !c.psv ? 'fail' : 'warn', `If cooling fails, the unreacted feed can still heat the reactor by ${sf.dT.toFixed(0)} K to about ${K2C(T + sf.dT).toFixed(0)} °C.${c.psv ? '' : ' Fit a relief valve.'}`]);
      if (!c.psv) warns.push(['warn', 'No relief valve on the reactor. Every pressure vessel needs one, for fire if nothing else.']);
      const alloy = c.cat === 'acid' || rx.some((r, j) => res.xi[j] > 0 && r.id === 'ester');
      let capital = COST.cstr(Vr) * (alloy ? 1.3 : 1) * (P > 10 ? 1 + (P - 10) / 40 : 1) + (extraA ? COST.hx(extraA) + COST.pump(liqVol(s.n) / 3.6) : 0) + (c.psv ? COST.psv() : 0);
      return { outs: { out }, duty: Q, util, capital, T, xi: res.xi, size: `${Vr} m³, ${K2C(T).toFixed(0)} °C`, mtsr: sf, warns, phase: ph };
    } },
  pfr: { name: 'Tubular reactor', ins: ['in'], outs: ['out'], def: () => ({ V: 20, mode: 'adiabatic', T: 650, P: 30, cat: '', psv: true }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), warns = [], P = c.P, Vt = Math.max(0.01, c.V), rx = activeRx(s.n);
      if (totN(s) <= 0) return { outs: { out: mkS(s.n, s.T, P) }, warns };
      const iso = c.mode === 'iso';
      let T = iso ? C2K(c.T) : s.T, n = s.n.slice(), V = 0, Tmax = T, steps = 0;
      const ph = state(mkS(n, T, P)).V > 0.5 ? 'V' : 'L';
      const Hin = Hof(s);
      const deriv = (n, T) => {
        const C = concOf(n, T, P, ph), dn = zeros(); let q = 0;
        rx.forEach(r => { const rr = r.rate(rateK(r, T, c.cat), C, r); if (!rr) return; r.nuA.forEach((v, i) => { if (v) dn[i] += v * rr * 3600; }); q += -dHrxn(r, T, ph) * rr * 1000; });
        const fc = n.reduce((a, v, i) => a + v * (ph === 'V' ? cpV(i, T) : SPECIES[i].cpl), 0) * 1000 / 3600;
        return { dn, dT: iso ? 0 : q / Math.max(fc, 1e-9) };
      };
      while (V < Vt - 1e-12 && steps < 6000) {
        const d1 = deriv(n, T);
        let dV = Math.min(Vt - V, Vt / 100);
        n.forEach((v, i) => { if (d1.dn[i] < 0) dV = Math.min(dV, 0.1 * Math.max(v, 1e-9) / -d1.dn[i]); });
        if (d1.dT) dV = Math.min(dV, 3 / Math.abs(d1.dT));
        dV = Math.max(dV, Vt * 1e-6);
        const nm = n.map((v, i) => Math.max(0, v + d1.dn[i] * dV / 2)), d2 = deriv(nm, T + d1.dT * dV / 2);
        n = n.map((v, i) => Math.max(0, v + d2.dn[i] * dV)); T += d2.dT * dV; V += dV; steps++; Tmax = Math.max(Tmax, T);
      }
      let out = mkS(n, T, P);
      if (!iso) out = flashPH(n, P, Hin, T);           // exact energy balance at the outlet
      const Q = iso ? Hof(out) - Hin : 0;
      if (K2C(Tmax) > 700 && n[SI.BEN] + n[SI.TOL] > 0) warns.push(['warn', `Peak temperature ${K2C(Tmax).toFixed(0)} °C. Above about 700 °C aromatics crack and coke the reactor. Use a quench or more hydrogen.`]);
      if (ph === 'L' && state(out).V > 0.02) warns.push(['warn', 'The liquid boils inside the tube. Raise the pressure.']);
      const D = Math.cbrt(4 * Vt / (5 * Math.PI)), L = 5 * D, hot = K2C(Tmax) > 400, h2 = n[SI.H2] > 0 && K2C(Tmax) > 260;
      const alloy = hot || h2 || c.cat === 'acid';
      if (h2 && K2C(Tmax) > 260) warns.push(['info', 'Hot hydrogen attacks carbon steel (Nelson curve), so the reactor is costed in chrome-moly alloy.']);
      let capital = COST.vessel(shellMass(D, L, P, K2C(Tmax)), true, alloy) * (hot ? 1.4 : 1) + (c.psv ? COST.psv() : 0);
      const util = [];
      if (iso && Math.abs(Q) > 1) { const ux = utilityExchange(s, out, Q); if (ux.util) util.push([ux.util, Math.abs(Q)]); capital += ux.capital; }
      if (!c.psv) warns.push(['warn', 'No relief valve on the reactor.']);
      const sf = ph === 'L' ? mtsr(out, ph, c.cat, Vt) : { dT: 0 };
      if (sf.dT > 50) warns.push(['warn', `If flow stops, the unreacted liquid can still heat up by ${sf.dT.toFixed(0)} K.`]);
      return { outs: { out }, duty: Q, util, capital, T, Tmax, size: `${Vt} m³, D ${D.toFixed(1)} m × ${L.toFixed(1)} m`, warns, phase: ph };
    } },
  conv: { name: 'Conversion reactor', ins: ['in'], outs: ['out'], def: () => ({ rxn: 'pg', X: 90, mode: 'iso', T: 60, P: 5, psv: true }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), warns = [], r = REACTIONS[RI[c.rxn]], P = c.P;
      if (totN(s) <= 0) return { outs: { out: mkS(s.n, s.T, P) }, warns };
      // limiting reactant
      let xi = Infinity; r.nuA.forEach((v, i) => { if (v < 0) xi = Math.min(xi, s.n[i] / -v); });
      xi = (isFinite(xi) ? xi : 0) * Math.min(1, Math.max(0, c.X / 100));
      const n = s.n.map((v, i) => Math.max(0, v + r.nuA[i] * xi));
      let out = c.mode === 'iso' ? mkS(n, C2K(c.T), P) : flashPH(n, P, Hof(s), s.T);
      const Q = c.mode === 'iso' ? Hof(out) - Hof(s) : 0, util = [];
      let capital = COST.cstr(Math.max(1, liqVol(s.n) * 0.5)) + (c.psv ? COST.psv() : 0);
      if (Math.abs(Q) > 1) { const ux = utilityExchange(s, out, Q); if (ux.util) util.push([ux.util, Math.abs(Q)]); capital += ux.capital; }
      if (!xi) warns.push(['warn', `Nothing reacts: the feed lacks a reactant for ${r.eq}.`]);
      return { outs: { out }, duty: Q, util, capital, T: out.T, size: `${c.X} % conversion`, warns };
    } },
  flash: { name: 'Flash drum', ins: ['in'], outs: ['vap', 'liq'], def: () => ({ mode: 'TP', T: 40, P: 5, psv: true }),
    calc(c, ins) {
      const s = mixAll(ins.in || []), warns = [];
      if (totN(s) <= 0) return { outs: { vap: emptyS(), liq: emptyS() }, warns };
      const o = c.mode === 'TP' ? mkS(s.n.slice(), C2K(c.T), c.P) : flashPH(s.n, c.P, Hof(s), s.T);
      const st = state(o), Q = Hof(o) - Hof(s), vap = vapOf(o), liq = liqOf(o);
      if (st.V < 1e-6) warns.push(['info', 'Everything is liquid at these conditions, so the drum separates nothing.']);
      if (st.V > 1 - 1e-6) warns.push(['info', 'Everything is vapour at these conditions, so the drum separates nothing.']);
      // Souders–Brown sizing with a mesh pad
      const rv = st.V > 0 ? vapRho(st.y, o.T, o.P) : 1, ml = massOf(liq), ql = liqVol(liq.n), rl = ql > 0 ? ml / ql : 900;
      const umax = 0.107 * Math.sqrt(Math.max(1, rl - rv) / rv), Qv = massOf(vap) / rv / 3600;
      let D = Math.max(0.6, Math.sqrt(4 * Qv / (Math.PI * 0.8 * umax)));
      let hl = ql * 5 / 60 / (Math.PI * D * D / 4); let L = Math.max(3 * D, hl + 1.5 * D + 0.5);
      if (L / D > 5) { D = Math.cbrt(4 * (ql * 5 / 60) / (Math.PI * 3)); L = Math.max(3 * D, 4 * D); }
      const util = [], ux = Math.abs(Q) > 1 ? utilityExchange(s, o, Q) : null;
      if (ux && ux.util) util.push([ux.util, Math.abs(Q)]);
      if (!c.psv) warns.push(['warn', 'No relief valve on the drum.']);
      return { outs: { vap, liq }, duty: Q, util, capital: COST.vessel(shellMass(D, L, o.P, K2C(o.T)), true, false) + (ux ? ux.capital : 0) + (c.psv ? COST.psv() : 0), size: `D ${D.toFixed(1)} m × ${L.toFixed(1)} m, ${(st.V * 100).toFixed(0)} % vapour`, warns };
    } },
  column: { name: 'Distillation column', ins: ['in'], outs: ['dist', 'bott'], def: () => ({ lk: 'H2O', hk: 'PG', rlk: 99.5, rhk: 99.5, Rf: 1.3, P: 1.2, cond: 'total', psv: true }),
    calc(c, ins) { return columnCalc(c, mixAll(ins.in || [])); } },
  oxid: { name: 'Thermal oxidiser', ins: ['in'], outs: ['out'], def: () => ({}),
    calc(c, ins) {
      const s = mixAll(ins.in || []), warns = [], n = s.n.slice();
      let need = 0; n.forEach((v, i) => need += v * o2Need(i));
      if (need <= 0) return { outs: { out: s }, warns: [['info', 'Nothing combustible in the feed.']] };
      const f = Math.min(1, n[SI.O2] / need);
      if (f < 1) warns.push(['fail', `Not enough air: only ${(f * 100).toFixed(0)} % of the fuel can burn, making carbon monoxide and smoke. Feed more air.`]);
      const o = n.slice(); let rel = 0;
      n.forEach((v, i) => { const need_i = o2Need(i); if (need_i > 0 && v > 0) { const b = v * f, [C, H] = SPECIES[i].cho; o[i] -= b; o[SI.O2] -= b * need_i; o[SI.CO2] += b * C; o[SI.H2O] += b * H / 2; rel += b * 1000 / 3600 * SPECIES[i].mw * SPECIES[i].lhv / 1000; } });
      const out = flashPH(o.map(v => Math.max(0, v)), s.P, Hof(s), s.T + 800);
      if (K2C(out.T) < 750) warns.push(['warn', `Flame temperature is only ${K2C(out.T).toFixed(0)} °C. Thermal oxidisers need about 850 °C to destroy organics: use less excess air.`]);
      return { outs: { out }, capital: COST.fired(rel / 1000), size: `${(rel / 1000).toFixed(2)} MW released, ${K2C(out.T).toFixed(0)} °C`, warns, excessAir: n[SI.O2] / need - 1 };
    } },
};

// ---------- Shortcut distillation (Fenske–Underwood–Gilliland) ----------
const AZEO = [['EtOH', 'H2O', 'ethanol and water (95.6 wt% ethanol at 78 °C)'], ['EtOAc', 'H2O', 'ethyl acetate and water (heterogeneous, 70 °C)'], ['EtOAc', 'EtOH', 'ethyl acetate and ethanol (72 °C)'], ['BEN', 'H2O', 'benzene and water (heterogeneous)'], ['TOL', 'H2O', 'toluene and water (heterogeneous)'], ['EtOAc', 'MeOH', 'ethyl acetate and methanol']];
function columnCalc(c, F) {
  const warns = [], P = c.P, lk = SI[c.lk], hk = SI[c.hk], N = totN(F);
  const none = { outs: { dist: emptyS(), bott: emptyS() }, warns };
  if (N <= 0) return none;
  if (lk == null || hk == null || lk === hk) { warns.push(['err', 'Choose two different key components.']); return none; }
  if (F.n[lk] <= 1e-9 || F.n[hk] <= 1e-9) { warns.push(['err', `The feed needs both keys: ${SPECIES[lk].name} and ${SPECIES[hk].name}.`]); return { outs: { dist: totN(F) && F.n[lk] > F.n[hk] ? cloneS(F) : emptyS(), bott: F.n[lk] > F.n[hk] ? emptyS() : cloneS(F) }, warns }; }
  const rl = Math.min(0.99999, Math.max(0.5, c.rlk / 100)), rh = Math.min(0.99999, Math.max(0.5, c.rhk / 100));
  const fed = flashPH(F.n, P, Hof(F), F.T), q = 1 - state(fed).V, z = F.n.map(v => v / N);
  let Ttop = fed.T, Tbot = fed.T, alpha, d, b, Nmin;
  const alphaAt = T => { const Kh = Kval(hk, T, P); return SPECIES.map((_, i) => Kval(i, T, P) / Kh); };
  for (let it = 0; it < 6; it++) {
    const at = alphaAt(Ttop), ab = alphaAt(Tbot);
    alpha = at.map((v, i) => Math.sqrt(v * ab[i]));
    if (alpha[lk] <= 1.0) { warns.push(['err', `${SPECIES[lk].name} is not more volatile than ${SPECIES[hk].name} here. Swap the keys.`]); return none; }
    Nmin = Math.log((rl / (1 - rl)) * (rh / (1 - rh))) / Math.log(alpha[lk]);
    const hr = (1 - rh) / rh;
    d = F.n.map((v, i) => { if (i === lk) return v * rl; if (i === hk) return v * (1 - rh); const ratio = Math.pow(alpha[i], Nmin) * hr; return isFinite(ratio) ? v * ratio / (1 + ratio) : v; });
    b = F.n.map((v, i) => Math.max(0, v - d[i]));
    const xd = norm(d), xb = norm(b);
    const tt = c.cond === 'partial' ? dewT(xd, P) : bubbleT(xd, P), tb = bubbleT(xb, P);
    if (tt == null) { warns.push(['err', 'The distillate contains gases that will not condense at this pressure. Use a partial condenser, or strip the gases out first in a flash drum.']); return none; }
    Ttop = tt; Tbot = tb != null ? tb : Tbot;
  }
  if (alpha[lk] < 1.1) warns.push(['warn', `Relative volatility is only ${alpha[lk].toFixed(2)}, so this split needs a huge number of trays.`]);
  // Underwood
  const lower = Math.max(1, ...alpha.filter((a, i) => F.n[i] > 0 && a < alpha[lk] - 1e-9));
  const fU = th => z.reduce((a, zi, i) => a + (zi > 0 ? alpha[i] * zi / (alpha[i] - th) : 0), 0) - (1 - q);
  let lo = lower + 1e-9, hi = alpha[lk] - 1e-9;
  for (let it = 0; it < 100; it++) { const m = (lo + hi) / 2; if (fU(m) > 0) hi = m; else lo = m; }
  const th = (lo + hi) / 2, D = sum(d), B = sum(b);
  let Rmin = d.reduce((a, di, i) => a + (di > 0 ? alpha[i] * di / (alpha[i] - th) : 0), 0) / D - 1;
  Rmin = Math.max(0.05, Rmin);
  const R = Math.max(1.02, c.Rf) * Rmin, X = (R - Rmin) / (R + 1), Y = 0.75 * (1 - Math.pow(X, 0.5668)), Nth = (Y + Nmin) / (1 - Y);
  const trays = Math.max(3, Math.ceil((Nth - 1) / 0.7));
  const Dist = mkS(d, Ttop, P), Bott = mkS(b, Tbot, P);
  // energy balance
  const HvapD = d.reduce((a, v, i) => a + v * hV(i, Ttop), 0) / 3600, HliqD = d.reduce((a, v, i) => a + v * hL(i, Ttop), 0) / 3600;
  const Qc = (c.cond === 'partial' ? R : R + 1) * (HvapD - HliqD);
  const Qr = Hof(Dist) + Hof(Bott) + Qc - Hof(F);
  // diameter from flooding
  const yD = norm(d), rv = vapRho(yD, Ttop, P), rlq = massOf(Dist) / Math.max(1e-9, liqVol(d)), Vtop = (R + 1) * D;
  const mwD = massOf(Dist) / D, Qv = Vtop * mwD / rv / 3600, uf = 0.08 * Math.sqrt(Math.max(1, rlq - rv) / rv);
  const Vbot = Math.max(Vtop - (1 - q) * N, 0.1 * Vtop), xB = norm(b), rvb = vapRho(xB, Tbot, P), Qvb = Vbot * (massOf(Bott) / Math.max(B, 1e-9)) / rvb / 3600;
  const Dia = Math.max(0.5, Math.sqrt(4 * Math.max(Qv, Qvb) / (Math.PI * 0.8 * uf * 0.88)));
  const H = trays * 0.6 + 4;
  const ToC = K2C(Ttop), TbC = K2C(Tbot);
  const cu = chooseCold(ToC - 5), hu = chooseHot(TbC + 5);
  const Ac = Qc * 1000 / (900 * lmtd(ToC - (UTIL[cu].Tout != null ? UTIL[cu].Tout : UTIL[cu].T), ToC - UTIL[cu].T));
  const Ar = hu === 'fired' ? 0 : Qr * 1000 / (1200 * Math.max(5, UTIL[hu].T - TbC));
  let capital = COST.vessel(shellMass(Dia, H, P, TbC), true, false) + COST.trays(Dia, trays) + COST.hx(Ac) + (hu === 'fired' ? COST.fired(Qr / 1000) : COST.hx(Ar)) + COST.vessel(shellMass(Math.max(0.6, Dia * 0.6), Math.max(2, Dia * 1.8), P, ToC), false, false) + COST.pump(liqVol(d) * (R + 1) / 3.6) + (c.psv ? COST.psv() : 0);
  if (cu !== 'cw') warns.push(['info', `The condenser at ${ToC.toFixed(0)} °C needs ${UTIL[cu].name}, which is expensive. A higher column pressure would let cooling water do it.`]);
  if (hu === 'fired') warns.push(['info', `The reboiler at ${TbC.toFixed(0)} °C is too hot for steam, so it is fired. Vacuum operation would allow steam heating.`]);
  if (TbC > 200 && (F.n[SI.PG] > 0 || F.n[SI.DPG] > 0)) warns.push(['warn', `Glycols degrade above about 200 °C. The reboiler is at ${TbC.toFixed(0)} °C: run this column under vacuum.`]);
  if (trays > 120) warns.push(['warn', `${trays} trays is more than one shell can hold. Consider an easier split or a different pressure.`]);
  for (const [a, bb, txt] of AZEO) { const ia = SI[a], ib = SI[bb]; if (z[ia] > 0.01 && z[ib] > 0.01 && ((ia === lk && ib === hk) || (ia === hk && ib === lk) || (d[ia] / F.n[ia] > 0.5) !== (d[ib] / F.n[ib] > 0.5))) warns.push(['warn', `Real ${txt} form an azeotrope. This ideal model is optimistic: a real column cannot cross it.`]); }
  if (!c.psv) warns.push(['warn', 'No relief valve on the column.']);
  const util = [[cu, Qc], [hu, Qr]];
  return { outs: { dist: Dist, bott: Bott }, duty: Qr - Qc, Qc, Qr, util, capital, R, Rmin, Nmin, trays, Dia, H, size: `${trays} trays, D ${Dia.toFixed(1)} m, R ${R.toFixed(2)} (min ${Rmin.toFixed(2)})`, warns };
}

// Maximum temperature of synthesis reaction after loss of cooling: let the remaining reactants react adiabatically.
function mtsr(s, ph, cat, V) {
  const n = s.n.slice(); let dT = 0;
  const cpTot = n.reduce((a, v, i) => a + v * (ph === 'V' ? cpV(i, s.T) : SPECIES[i].cpl), 0);
  if (cpTot <= 0) return { dT: 0 };
  let heat = 0;
  for (const r of REACTIONS) {
    const dh = dHrxn(r, s.T, ph); if (dh >= 0) continue;
    if (r.cat && cat !== r.cat && r.unc < 0.01 && K2C(s.T) < 120) continue;
    let xi = Infinity; r.nuA.forEach((v, i) => { if (v < 0) xi = Math.min(xi, n[i] / -v); });
    if (r.K) xi *= 0.5;
    if (!isFinite(xi) || xi <= 0) continue;
    r.nuA.forEach((v, i) => n[i] += v * xi); heat += -dh * xi;
  }
  dT = heat / cpTot;
  return { dT };
}

// ---------- Flowsheet solver ----------
// fs = { units: { id: { type, cfg, x, y } }, links: [ { id, from: [unit, port], to: [unit, port] } ] }
function solveFlowsheet(fs, opts = {}) {
  const t0 = Date.now(), ids = Object.keys(fs.units), res = {}, errs = [];
  const links = fs.links.filter(l => fs.units[l.from[0]] && fs.units[l.to[0]]);
  const S = {}; links.forEach(l => S[l.id] = emptyS());
  // order: depth-first from feeds
  const order = [], seen = new Set();
  const visit = id => { if (seen.has(id)) return; seen.add(id); order.push(id); links.filter(l => l.from[0] === id).forEach(l => visit(l.to[0])); };
  ids.filter(id => fs.units[id].type === 'feed').forEach(visit); ids.forEach(visit);
  const pos = Object.fromEntries(order.map((id, i) => [id, i]));
  const tears = links.filter(l => pos[l.from[0]] >= pos[l.to[0]]);
  const prevX = {}, prevG = {};
  let it = 0, conv = false, err = 1, hist = [], vhist = [];
  const maxIt = opts.maxIt || 500;
  for (; it < maxIt; it++) {
    err = 0;
    const tearOld = Object.fromEntries(tears.map(l => [l.id, cloneS(S[l.id])]));
    for (const id of order) {
      const u = fs.units[id], def = UNITS[u.type]; if (!def) continue;
      const ins = {}; links.filter(l => l.to[0] === id).forEach(l => (ins[l.to[1]] = ins[l.to[1]] || []).push(S[l.id]));
      const key = JSON.stringify([u.cfg, Object.entries(ins).map(([p, a]) => [p, a.map(s => [s.n.map(v => +v.toPrecision(10)), +s.T.toFixed(5), s.P])])]);
      let r = res[id] && res[id]._key === key ? res[id] : null;
      if (!r) { try { r = def.calc(u.cfg, ins, res[id]); } catch (e) { r = { outs: {}, warns: [['err', 'Calculation failed: ' + e.message]] }; } r._key = key; }
      res[id] = r;
      for (const l of links.filter(l => l.from[0] === id)) {
        const o = r.outs && r.outs[l.from[1]] ? r.outs[l.from[1]] : emptyS();
        if (tears.includes(l)) continue;
        S[l.id] = o;
      }
      // tear streams: Wegstein-accelerated update
      for (const l of tears.filter(l => l.from[0] === id)) {
        const g = r.outs && r.outs[l.from[1]] ? r.outs[l.from[1]] : emptyS(), x = tearOld[l.id];
        const nn = g.n.map((gv, i) => {
          const xo = x.n[i]; let nv = gv;
          if (it > 2 && it % 4 !== 0 && prevX[l.id] && prevG[l.id]) {
            const dx = xo - prevX[l.id].n[i], dg = gv - prevG[l.id].n[i];
            if (Math.abs(dx) > 1e-12) { const s = dg / dx; let qq = s / (s - 1); qq = Math.max(-5, Math.min(0, qq)); nv = qq * xo + (1 - qq) * gv; }
          }
          return Math.max(0, nv);
        });
        prevX[l.id] = x; prevG[l.id] = cloneS(g);
        S[l.id] = mkS(nn, g.T, g.P);
        const Nt = Math.max(totN(g), 1e-6);
        err = Math.max(err, ...g.n.map((v, i) => Math.abs(v - x.n[i]) / Nt), Math.abs(g.T - x.T) / g.T);
      }
    }
    const tot = tears.reduce((a, l) => a + totN(S[l.id]), 0); hist.push(tot);
    const vec = zeros(); tears.forEach(l => S[l.id].n.forEach((v, i) => vec[i] += v)); vhist.push(vec); if (vhist.length > 60) vhist.shift();
    if (!tears.length) { conv = true; it++; break; }
    if (err < 1e-6 && it > 1) { conv = true; it++; break; }
    if (tot > 1e7 || !isFinite(tot)) break;
  }
  // accumulation diagnosis
  let buildUp = null;
  if (!conv && tears.length) {
    const a = vhist[0], b = vhist[vhist.length - 1], grow = b.map((v, i) => v - a[i]);
    const top = grow.map((g, i) => [g, i]).filter(([g]) => g > 0.02 * Math.max(...grow)).sort((x, y) => y[0] - x[0]).slice(0, 2).map(([, i]) => SPECIES[i].name.toLowerCase());
    const h = hist.slice(-50), rising = h.length > 10 && h.every((v, i) => !i || v >= h[i - 1] * 0.999);
    buildUp = rising && top.length ? top.join(' and ').replace(/^./, c => c.toUpperCase()) : null;
    errs.push(['err', buildUp ? `The recycle does not settle: ${buildUp} ${buildUp && buildUp.includes(' and ') ? 'build' : 'builds'} up with no way out. Add a purge, or a separation that removes it.` : 'The recycle did not converge. Check the loop for a missing purge or an impossible specification.']);
  }
  // unconnected outlets
  for (const id of ids) {
    const u = fs.units[id], def = UNITS[u.type]; if (!def) continue;
    for (const p of def.outs) if (!links.some(l => l.from[0] === id && l.from[1] === p)) { const o = res[id] && res[id].outs && res[id].outs[p]; if (o && totN(o) > 1e-6) errs.push(['err', `${u.tag || id}: the ${p} outlet is not connected to anything.`]); }
    for (const p of def.ins) if (!links.some(l => l.to[0] === id && l.to[1] === p) && u.type !== 'hx') errs.push(['err', `${u.tag || id}: nothing is connected to its inlet.`]);
  }
  return { units: res, streams: S, converged: conv, iters: it, err, errs, ms: Date.now() - t0 };
}

// ---------- Economics ----------
function economics(fs, sol, prices = {}) {
  const pr = i => prices[SPECIES[i].id] != null ? prices[SPECIES[i].id] : SPECIES[i].price;
  let capital = 0, raw = 0, rev = 0, utilC = 0, power = 0, waste = 0; const lines = [], utilBy = {}, prod = [];
  for (const id in fs.units) {
    const u = fs.units[id], r = sol.units[id]; if (!r) continue;
    if (r.capital) { capital += r.capital; lines.push([u.tag || id, UNITS[u.type].name, r.capital]); }
    if (r.power) { power += r.power; utilBy.elec = (utilBy.elec || 0) + r.power; }
    (r.util || []).forEach(([k, kW]) => utilBy[k] = (utilBy[k] || 0) + kW);
    if (u.type === 'feed') { const s = r.outs.out; const c = s.n.reduce((a, v, i) => a + v * SPECIES[i].mw * (u.cfg.price != null ? u.cfg.price : pr(i)), 0); raw += c * FX.HRS; }
    if (u.type === 'product') {
      const s = r.inS || emptyS(), m = massOf(s); let val = 0, spec = null;
      if (m > 0) {
        if (u.cfg.dest === 'sell') { const i = SI[u.cfg.sp], p = massFrac(s, i) * 100; spec = p >= u.cfg.purity; val = spec ? s.n[i] * SPECIES[i].mw * pr(i) : s.n.reduce((a, v, j) => a + v * SPECIES[j].mw * SPECIES[j].lhv, 0) * 3.5e-3; prod.push({ id, sp: u.cfg.sp, purity: p, mass: m, spec }); }
        else if (u.cfg.dest === 'fuel') val = s.n.reduce((a, v, j) => a + v * SPECIES[j].mw * SPECIES[j].lhv, 0) * 3.5e-3;
        else if (u.cfg.dest === 'waste') { const w = s.n[SI.H2O] * SPECIES[SI.H2O].mw; val = -(w * 0.002 + (m - w) * 0.30); waste += -val * FX.HRS; }
      }
      rev += Math.max(0, val) * FX.HRS;
    }
  }
  // kW × h/yr × 3.6e-3 GJ/kWh × $/GJ
  utilC = Object.entries(utilBy).reduce((a, [k, kW]) => a + kW * FX.HRS * 3.6e-3 * UTIL[k].price, 0);
  const fixed = FX.MAINT * capital;
  const cash = rev - raw - utilC - waste - fixed;
  const npv = -capital + FX.PVF * cash;
  return { capital, raw, rev, util: utilC, utilBy, waste, fixed, cash, npv, power, lines: lines.sort((a, b) => b[2] - a[2]), prod };
}

// ---------- Safety review ----------
function safety(fs, sol) {
  const items = [];
  for (const id in fs.units) { const u = fs.units[id], r = sol.units[id]; if (r && r.warns) r.warns.forEach(([sev, t]) => items.push({ sev, unit: u.tag || id, text: t })); }
  sol.errs.forEach(([sev, t]) => items.push({ sev, unit: '', text: t }));
  for (const id in fs.units) {
    const u = fs.units[id], r = sol.units[id];
    if (u.type === 'product' && r && r.inS && u.cfg.dest === 'vent') {
      const s = r.inS, flam = s.n.reduce((a, v, i) => a + (SPECIES[i].lfl ? v * SPECIES[i].mw : 0), 0), tox = s.n.reduce((a, v, i) => a + (SPECIES[i].tox >= 2 ? v * SPECIES[i].mw : 0), 0);
      if (tox > 0.1) items.push({ sev: 'fail', unit: u.tag || id, text: `Venting ${tox.toFixed(1)} kg/h of toxic or carcinogenic vapour to the atmosphere. Send it to a thermal oxidiser.` });
      else if (flam > 1) items.push({ sev: 'fail', unit: u.tag || id, text: `Venting ${flam.toFixed(0)} kg/h of flammable gas to the atmosphere. Burn it as fuel or in a thermal oxidiser.` });
    }
  }
  // flammable mixtures with oxygen in process vapour
  for (const l of fs.links) {
    const s = sol.streams[l.id]; if (!s || totN(s) <= 0) continue;
    const st = state(s); if (st.V < 0.01 || !(s.n[SI.O2] > 0)) continue;
    const y = st.y, yo = y[SI.O2]; let fuel = 0, inv = 0;
    y.forEach((v, i) => { if (SPECIES[i].lfl && v > 0) { fuel += v; inv += v / SPECIES[i].lfl; } });
    if (fuel <= 0) continue;
    const lfl = fuel / inv;
    if (fuel * 100 >= lfl * 0.5 && yo > 0.08 && fs.units[l.to[0]].type !== 'oxid') items.push({ sev: 'fail', unit: '', text: `A pipe carries fuel and oxygen inside the flammable range (${(fuel * 100).toFixed(1)} % fuel, ${(yo * 100).toFixed(0)} % oxygen). One spark and it explodes.` });
  }
  const fails = items.filter(i => i.sev === 'fail' || i.sev === 'err').length, warns = items.filter(i => i.sev === 'warn').length;
  return { items, fails, warns, score: Math.max(0, 100 - 35 * fails - 8 * warns) };
}

if (typeof module !== 'undefined') module.exports = { UNITS, UTIL, FX, COST, solveFlowsheet, economics, safety, columnCalc, mixAll, C2K, K2C, massFrac };
