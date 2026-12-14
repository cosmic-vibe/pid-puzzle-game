// ===== Shared physics, cost and scoring helpers (no DOM) =====
const G = 9.81, RHO = 998;
const CEPCI = 812 / 532.9;            // Towler & Sinnott Jan-2010 basis -> 2025
const ELEC = 0.095;                   // $/kWh, US industrial average
const STEAM = 0.015;                  // $/kg, approximate cost of 10 barg steam
const HOURS = 8000, PVF = 6.71;       // h/yr; 10 years at 8%
const HAND = 4;
const LEVELS = [];

const MOTORS = [0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45];
const ORIFICES = [
  { l: 'D', a: 0.71, c: 3000 }, { l: 'E', a: 1.26, c: 3300 }, { l: 'F', a: 1.98, c: 3700 },
  { l: 'G', a: 3.24, c: 4300 }, { l: 'H', a: 5.06, c: 5200 }, { l: 'J', a: 8.30, c: 6500 },
  { l: 'K', a: 11.85, c: 7500 }, { l: 'L', a: 18.40, c: 9000 },
];
const motorFor = kw => MOTORS.find(m => m >= 1.1 * kw) || MOTORS[MOTORS.length - 1];
const pumpCost = Qm3h => HAND * CEPCI * (8000 + 240 * Math.pow(Qm3h / 3.6, 0.9));
const motorCost = kw => HAND * CEPCI * Math.max(800, -1100 + 2100 * Math.pow(kw, 0.6));
const hxCost = A => 3.5 * CEPCI * (28000 + 54 * Math.pow(Math.max(10, A), 1.2));
const barToHead = (b, rho = RHO) => b * 1e5 / (rho * G);
const headToBar = (h, rho = RHO) => h * rho * G / 1e5;
const kvAt = (kv, x) => x <= 0 ? 0 : x < 0.02 ? kv * Math.pow(50, -0.98) * x / 0.02 : kv * Math.pow(50, x - 1);
const liqRelief = (aCm2, pBar, rho = RHO) => 0.62 * aCm2 * 1e-4 * Math.sqrt(2 * Math.max(pBar, 0) * 1e5 / rho) * 3600;
const tsat = pAbs => 100 * Math.pow(Math.max(pAbs, 0.05) / 1.01325, 0.2548);
function lcg(seed) { let s = seed >>> 0; return () => ((s = (1664525 * s + 1013904223) >>> 0) / 4294967296); }

// Positional PI with conditional anti-windup. st holds integ; returns output 0..100
function pi(st, key, kc, tiMin, err, dt, bias = 50) {
  const ti = tiMin * 60;
  if (!(key in st)) st[key] = 0;
  if (ti <= 0) return Math.max(0, Math.min(100, kc * err + bias));
  const cand = st[key] + kc * err * dt / ti, opc = kc * err + cand;
  if (!((opc > 100 && err > 0) || (opc < 0 && err < 0))) st[key] = cand;
  return Math.max(0, Math.min(100, kc * err + st[key]));
}

function makeEvents(st) { return (kind, text) => st.events.push({ t: st.t, kind, text }); }

function lifecycleOf(capex, opexYr) { return { capex, opexYr, opexPV: opexYr * PVF, total: capex + opexYr * PVF }; }

function finalScore(S, P, C, fails, findings, lc, extra) {
  S = fails.length ? 0 : Math.max(0, Math.round(S));
  P = Math.max(0, Math.min(100, Math.round(P)));
  const total = Math.round(0.4 * S + 0.35 * P + 0.25 * C);
  const pass = !fails.length && P >= 50 && S >= 50;
  const stars = !pass ? 0 : total >= 93 ? 3 : total >= 80 ? 2 : 1;
  return Object.assign({ S, P, C, total, pass, stars, fails, findings, lc }, extra || {});
}
const costScore = (ref, total) => Math.round(Math.min(100, 80 * ref / total));

if (typeof module !== 'undefined' && module.exports) {
  Object.assign(globalThis, { G, RHO, CEPCI, ELEC, STEAM, HOURS, PVF, HAND, LEVELS, MOTORS, ORIFICES, motorFor, pumpCost, motorCost, hxCost, barToHead, headToBar, kvAt, liqRelief, tsat, lcg, pi, makeEvents, lifecycleOf, finalScore, costScore });
}
