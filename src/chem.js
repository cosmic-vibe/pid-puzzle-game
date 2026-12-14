// ===== Chemical library: species, thermodynamics, reactions (no DOM) =====
// Ideal-solution thermodynamics: Raoult's law with Antoine vapour pressures, Henry's law for
// permanent gases. Enthalpies are referenced to the elements at 25 °C, so heats of reaction
// come out of the energy balance automatically.
const RG = 8.314, T0 = 298.15;

// ant: Antoine [A, B, C, upper limit °C] with log10(P mmHg) = A − B/(C + t °C)
// henry: pseudo vapour pressure for permanent gases, bar
// rho kg/m³ liquid; cpl J/mol·K liquid; cpg [a, b] ideal gas Cp = a + bT J/mol·K
// hf: ideal-gas heat of formation kJ/mol at 25 °C; hv: heat of vaporisation at 25 °C kJ/mol
// price $/kg (approximate US contract level, 2026); lhv MJ/kg
// lfl/ufl vol %; fp flash point °C; tox: 0 none, 1 harmful, 2 toxic, 3 carcinogen / highly toxic
const SPECIES = [
  { id: 'H2O', name: 'Water', f: 'H₂O', cho: [0, 2, 1], mw: 18.015, ant: [[8.07131, 1730.63, 233.426, 100], [8.14019, 1810.94, 244.485, 400]], rho: 997, cpl: 75.3, cpg: [30.0, 0.0107], hf: -241.8, hv: 44.0, price: 0.0005, lhv: 0, tox: 0 },
  { id: 'H2', name: 'Hydrogen', f: 'H₂', cho: [0, 2, 0], mw: 2.016, henry: 5000, rho: 71, cpl: 28.8, cpg: [28.0, 0.0021], hf: 0, hv: 0.9, price: 1.5, lhv: 120, lfl: 4, ufl: 75, tox: 0 },
  { id: 'N2', name: 'Nitrogen', f: 'N₂', cho: [0, 0, 0], mw: 28.013, henry: 4000, rho: 808, cpl: 29.1, cpg: [27.0, 0.0060], hf: 0, hv: 5.6, price: 0.10, lhv: 0, tox: 0, inert: 1 },
  { id: 'O2', name: 'Oxygen', f: 'O₂', cho: [0, 0, 2], mw: 31.999, henry: 3000, rho: 1141, cpl: 29.4, cpg: [27.5, 0.0080], hf: 0, hv: 6.8, price: 0.10, lhv: 0, tox: 0, ox: 1 },
  { id: 'CH4', name: 'Methane', f: 'CH₄', cho: [1, 4, 0], mw: 16.043, henry: 700, rho: 423, cpl: 55, cpg: [16.0, 0.065], hf: -74.6, hv: 8.2, price: 0.19, lhv: 50.0, lfl: 5.0, ufl: 15, tox: 0 },
  { id: 'CO2', name: 'Carbon dioxide', f: 'CO₂', cho: [1, 0, 2], mw: 44.01, henry: 300, rho: 1101, cpl: 85, cpg: [28.0, 0.030], hf: -393.5, hv: 16.0, price: 0, lhv: 0, tox: 1 },
  { id: 'MeOH', name: 'Methanol', f: 'CH₃OH', cho: [1, 4, 1], mw: 32.042, ant: [[8.08097, 1582.271, 239.726, 400]], rho: 787, cpl: 81.1, cpg: [20.0, 0.070], hf: -201.0, hv: 37.4, price: 0.40, lhv: 19.9, lfl: 6.0, ufl: 36, fp: 11, tox: 2 },
  { id: 'EtOH', name: 'Ethanol', f: 'C₂H₅OH', cho: [2, 6, 1], mw: 46.069, ant: [[8.20417, 1642.89, 230.3, 400]], rho: 785, cpl: 112.3, cpg: [15.0, 0.160], hf: -234.8, hv: 42.3, price: 0.70, lhv: 26.8, lfl: 3.3, ufl: 19, fp: 13, tox: 0 },
  { id: 'AcOH', name: 'Acetic acid', f: 'CH₃COOH', cho: [2, 4, 2], mw: 60.052, ant: [[7.38782, 1533.313, 222.309, 400]], rho: 1045, cpl: 123.1, cpg: [20.0, 0.150], hf: -432.8, hv: 51.7, price: 0.55, lhv: 13.1, lfl: 4.0, ufl: 16, fp: 39, tox: 1 },
  { id: 'EtOAc', name: 'Ethyl acetate', f: 'CH₃COOC₂H₅', cho: [4, 8, 2], mw: 88.106, ant: [[7.10179, 1244.95, 217.88, 400]], rho: 897, cpl: 170, cpg: [20.0, 0.300], hf: -443.6, hv: 35.7, price: 1.10, lhv: 23.4, lfl: 2.0, ufl: 11.5, fp: -4, tox: 0 },
  { id: 'PO', name: 'Propylene oxide', f: 'C₃H₆O', cho: [3, 6, 1], mw: 58.08, ant: [[6.96997, 1065.27, 226.283, 400]], rho: 826, cpl: 120, cpg: [10.0, 0.220], hf: -94.7, hv: 28.3, price: 1.70, lhv: 31.0, lfl: 2.3, ufl: 36, fp: -37, tox: 3 },
  { id: 'PG', name: 'Propylene glycol', f: 'C₃H₈O₂', cho: [3, 8, 2], mw: 76.095, ant: [[8.2082, 2085.9, 203.54, 400]], rho: 1033, cpl: 190, cpg: [20.0, 0.280], hf: -429.8, hv: 71.2, price: 1.90, lhv: 21.0, lfl: 2.6, ufl: 12.5, fp: 99, tox: 0 },
  { id: 'DPG', name: 'Dipropylene glycol', f: 'C₆H₁₄O₃', cho: [6, 14, 3], mw: 134.17, ant: [[7.5, 1903.1, 180.0, 400]], rho: 1023, cpl: 330, cpg: [30.0, 0.500], hf: -628.0, hv: 85.0, price: 1.50, lhv: 24.0, lfl: 2.2, ufl: 12.6, fp: 138, tox: 0 },
  { id: 'BEN', name: 'Benzene', f: 'C₆H₆', cho: [6, 6, 0], mw: 78.11, ant: [[6.90565, 1211.033, 220.79, 400]], rho: 874, cpl: 136, cpg: [15.0, 0.210], hf: 82.9, hv: 33.9, price: 1.20, lhv: 40.2, lfl: 1.2, ufl: 7.8, fp: -11, tox: 3 },
  { id: 'TOL', name: 'Toluene', f: 'C₇H₈', cho: [7, 8, 0], mw: 92.14, ant: [[6.95464, 1344.8, 219.482, 400]], rho: 862, cpl: 157, cpg: [18.0, 0.260], hf: 50.1, hv: 38.0, price: 0.82, lhv: 40.6, lfl: 1.1, ufl: 7.1, fp: 4, tox: 1 },
  { id: 'BIP', name: 'Biphenyl', f: 'C₁₂H₁₀', cho: [12, 10, 0], mw: 154.21, ant: [[7.24541, 1998.725, 202.733, 500]], rho: 990, cpl: 280, cpg: [20.0, 0.480], hf: 181.4, hv: 65.0, price: 0.40, lhv: 39.0, lfl: 0.6, ufl: 5.8, fp: 113, tox: 1 },
];
const NS = SPECIES.length;
const SI = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
const zeros = () => new Array(NS).fill(0);

// Vapour pressure, bar
function psat(i, T) {
  const s = SPECIES[i];
  if (s.henry) return s.henry * Math.exp(Math.min(3, 0.002 * (T - T0)));
  const t = T - 273.15;
  let a = s.ant[0];
  for (const x of s.ant) { a = x; if (t <= x[3]) break; }
  const tt = Math.max(t, -a[2] + 25);
  return Math.pow(10, a[0] - a[1] / (a[2] + tt)) / 750.062;
}
const Kval = (i, T, P) => psat(i, T) / P;

// Molar enthalpies, J/mol, relative to elements at 25 °C
const hV = (i, T) => { const s = SPECIES[i]; return s.hf * 1000 + s.cpg[0] * (T - T0) + s.cpg[1] / 2 * (T * T - T0 * T0); };
const hL = (i, T) => { const s = SPECIES[i]; return (s.hf - s.hv) * 1000 + s.cpl * (T - T0); };
const cpV = (i, T) => SPECIES[i].cpg[0] + SPECIES[i].cpg[1] * T;

const sum = a => a.reduce((x, y) => x + y, 0);
const norm = a => { const t = sum(a); return t > 0 ? a.map(v => v / t) : a.map(() => 0); };

// Isothermal flash (Rachford–Rice). z: mole fractions. Returns vapour fraction and phase compositions.
function flashTP(z, T, P) {
  const K = z.map((zi, i) => zi > 0 ? Kval(i, T, P) : 1);
  let a = 0, b = 0;
  for (let i = 0; i < NS; i++) if (z[i] > 0) { a += z[i] * K[i]; b += z[i] / K[i]; }
  if (a <= 1) return { V: 0, x: z.slice(), y: norm(z.map((zi, i) => zi * K[i])), K };
  if (b <= 1) return { V: 1, x: norm(z.map((zi, i) => zi / K[i])), y: z.slice(), K };
  let lo = 0, hi = 1;
  for (let it = 0; it < 60; it++) {
    const V = (lo + hi) / 2; let f = 0;
    for (let i = 0; i < NS; i++) if (z[i] > 0) f += z[i] * (K[i] - 1) / (1 + V * (K[i] - 1));
    if (f > 0) lo = V; else hi = V;
  }
  const V = (lo + hi) / 2;
  const x = z.map((zi, i) => zi / (1 + V * (K[i] - 1)));
  return { V, x: norm(x), y: norm(x.map((xi, i) => xi * K[i])), K };
}

// Stream: n = molar flows kmol/h, T K, P bar (absolute)
const mkS = (n, T, P) => ({ n, T, P });
const emptyS = () => mkS(zeros(), T0, 1.01325);
const totN = s => sum(s.n);
const massOf = s => s.n.reduce((a, v, i) => a + v * SPECIES[i].mw, 0);

// Phase state of a stream (cached)
function state(s) {
  if (s._st && s._st.T === s.T && s._st.P === s.P) return s._st;
  const N = totN(s);
  if (N <= 1e-12) return (s._st = { T: s.T, P: s.P, N: 0, V: 0, x: zeros(), y: zeros(), H: 0, mass: 0 });
  const z = s.n.map(v => v / N), f = flashTP(z, s.T, s.P);
  let h = 0;
  for (let i = 0; i < NS; i++) if (z[i] > 0) h += (1 - f.V) * f.x[i] * hL(i, s.T) + f.V * f.y[i] * hV(i, s.T);
  return (s._st = { T: s.T, P: s.P, N, z, V: f.V, x: f.x, y: f.y, K: f.K, H: N * h / 3600, mass: massOf(s) });   // H in kW
}
const Hof = s => state(s).H;

// Enthalpy (kW) of flows n at T, P
const Hat = (n, T, P) => Hof(mkS(n, T, P));

// Find T such that H(n, T, P) = Htarget (kW)
function flashPH(n, P, Ht, Tguess) {
  const N = sum(n);
  if (N <= 1e-12) return mkS(n.slice(), Tguess || T0, P);
  let lo = 120, hi = 2500;
  if (Tguess) { // bracket around the guess first: faster in recycle loops
    let a = Math.max(120, Tguess - 30), b = Math.min(2500, Tguess + 30);
    if (Hat(n, a, P) <= Ht && Hat(n, b, P) >= Ht) { lo = a; hi = b; }
  }
  for (let it = 0; it < 60 && hi - lo > 1e-4; it++) {
    const T = (lo + hi) / 2;
    if (Hat(n, T, P) > Ht) hi = T; else lo = T;
  }
  return mkS(n.slice(), (lo + hi) / 2, P);
}

// Bubble and dew temperatures at P (K). Return null if they do not exist in range.
function bubbleT(z, P) {
  const f = T => z.reduce((a, zi, i) => a + (zi > 0 ? zi * Kval(i, T, P) : 0), 0) - 1;
  let lo = 150, hi = 1200;
  if (f(lo) > 0) return null;
  if (f(hi) < 0) return hi;
  for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
function dewT(z, P) {
  const f = T => z.reduce((a, zi, i) => a + (zi > 0 ? zi / Kval(i, T, P) : 0), 0) - 1;
  let lo = 150, hi = 1200;
  if (f(lo) < 0) return lo;
  if (f(hi) > 0) return null;
  for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const nbp = i => { const z = zeros(); z[i] = 1; return bubbleT(z, 1.01325); };

// Liquid volumetric flow m³/h and vapour density kg/m³
const liqVol = n => n.reduce((a, v, i) => a + v * SPECIES[i].mw / SPECIES[i].rho, 0);
const vapRho = (y, T, P) => P * 1e5 * y.reduce((a, v, i) => a + v * SPECIES[i].mw, 0) / 1000 / (RG * T);

// ---------- Reactions ----------
// Rates in kmol/(m³·s). C: concentrations kmol/m³ in the reacting phase.
// cat: catalyst needed for full rate ('acid'), otherwise the uncatalysed factor applies.
const REACTIONS = [
  { id: 'pg', name: 'Propylene oxide hydration', eq: 'PO + H₂O → PG', nu: { PO: -1, H2O: -1, PG: 1 }, phase: 'L', cat: 'acid', unc: 0.002,
    k0: 1.18e8, E: 75360, rate: (k, C) => k * C[SI.PO] * C[SI.H2O],
    note: 'Strongly exothermic (about −92 kJ/mol). Fast with an acid catalyst at 50 to 80 °C, or uncatalysed at 180 to 200 °C under pressure. PO boils at 34 °C.' },
  { id: 'dpg', name: 'Glycol over-reaction', eq: 'PO + PG → DPG', nu: { PO: -1, PG: -1, DPG: 1 }, phase: 'L', cat: 'acid', unc: 0.002,
    k0: 2.36e8, E: 75360, rate: (k, C) => k * C[SI.PO] * C[SI.PG],
    note: 'PO reacts with product glycol about twice as fast as with water. A large excess of water keeps this side reaction down.' },
  { id: 'ester', name: 'Esterification', eq: 'EtOH + AcOH ⇌ EtOAc + H₂O', nu: { EtOH: -1, AcOH: -1, EtOAc: 1, H2O: 1 }, phase: 'L', cat: 'acid', unc: 0.01,
    k0: 5500, E: 50000, K: 4.0, rate: (k, C, r) => k * (C[SI.EtOH] * C[SI.AcOH] - C[SI.EtOAc] * C[SI.H2O] / r.K),
    note: 'Equilibrium limited (K ≈ 4), nearly thermoneutral. Needs an acid catalyst. Remove water or use excess of one reactant to push conversion.' },
  { id: 'hda', name: 'Hydrodealkylation', eq: 'C₇H₈ + H₂ → C₆H₆ + CH₄', nu: { TOL: -1, H2: -1, BEN: 1, CH4: 1 }, phase: 'V', cat: '', unc: 1,
    k0: 2.0e11, E: 217600, rate: (k, C) => k * C[SI.TOL] * Math.sqrt(Math.max(0, C[SI.H2])),
    note: 'Thermal, gas phase, 600 to 700 °C and 25 to 35 bar. Exothermic (about −42 kJ/mol). Above about 700 °C the product starts to crack and coke.' },
  { id: 'bip', name: 'Biphenyl formation', eq: '2 C₆H₆ ⇌ C₁₂H₁₀ + H₂', nu: { BEN: -2, BIP: 1, H2: 1 }, phase: 'V', cat: '', unc: 1,
    k0: 1.0e12, E: 217600, K: 0.25, rate: (k, C, r) => k * (C[SI.BEN] * C[SI.BEN] - C[SI.BIP] * C[SI.H2] / r.K),
    note: 'Side reaction that wastes benzene. It grows with benzene concentration and conversion, so recycling toluene and stopping at 70 to 80 % conversion keeps selectivity high.' },
];
const RI = Object.fromEntries(REACTIONS.map((r, i) => [r.id, i]));
REACTIONS.forEach(r => { r.nuA = zeros(); for (const k in r.nu) r.nuA[SI[k]] = r.nu[k]; r.dH = r.nuA.reduce((a, v, i) => a + v * SPECIES[i].hf, 0); });
const rateK = (r, T, cat) => r.k0 * Math.exp(-r.E / (RG * T)) * (r.cat && cat !== r.cat ? r.unc : 1);

// Heat of reaction (J/mol of extent) at T in the given phase
const dHrxn = (r, T, ph) => r.nuA.reduce((a, v, i) => a + (v ? v * (ph === 'V' ? hV(i, T) : hL(i, T)) : 0), 0);

// Concentrations kmol/m³ in phase ph for flows n (kmol/h) at T, P
function concOf(n, T, P, ph) {
  const N = sum(n);
  if (N <= 0) return zeros();
  if (ph === 'V') { const ct = P * 1e5 / (RG * T) / 1000; return n.map(v => v / N * ct); }
  const q = liqVol(n);
  return n.map(v => q > 0 ? v / q : 0);
}

// Combustion stoichiometry: O2 needed per mole
const o2Need = i => { const [c, h, o] = SPECIES[i].cho; return SPECIES[i].lhv > 0 ? c + h / 4 - o / 2 : 0; };

if (typeof module !== 'undefined') module.exports = { SPECIES, NS, SI, REACTIONS, RI, psat, Kval, hV, hL, cpV, flashTP, flashPH, state, Hof, Hat, mkS, emptyS, totN, massOf, bubbleT, dewT, nbp, liqVol, vapRho, concOf, rateK, dHrxn, o2Need, zeros, sum, norm, RG, T0 };
