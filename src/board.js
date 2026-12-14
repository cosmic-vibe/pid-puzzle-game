// ===== Open design board: free-form process flowsheets with chemistry =====
const SBX = (() => {
  const $ = id => document.getElementById(id);
  let isOpen = false, M = MISSIONS[0], FS = null, sel = null, armed = null, sol = null, eco = null, saf = null, drag = null, tab = 'streams', timer = null;
  const refCache = {};
  const si = () => units === 'si';

  // ---------- units ----------
  const nf = (v, d = 0) => (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const fT = K => si() ? `${nf(K - 273.15)} °C` : `${nf((K - 273.15) * 1.8 + 32)} °F`;
  const fP = b => si() ? `${nf(b, b < 10 ? 2 : 1)} bar` : `${nf(b * 14.504, 1)} psia`;
  const fM = m => si() ? `${nf(m, m < 10 ? 1 : 0)} kg/h` : `${nf(m * 2.2046, m < 10 ? 1 : 0)} lb/h`;
  const fQ = kW => si() ? (Math.abs(kW) >= 1000 ? `${nf(kW / 1000, 2)} MW` : `${nf(kW, Math.abs(kW) < 10 ? 1 : 0)} kW`) : `${nf(kW * 3412.14 / 1e6, 2)} MMBtu/h`;
  const fV = v => si() ? `${nf(v, 1)} m³` : `${nf(v * 35.315)} ft³`;
  const CONV = { T: [c => si() ? c : c * 1.8 + 32, v => si() ? v : (v - 32) / 1.8, () => si() ? '°C' : '°F'], P: [b => si() ? b : b * 14.504, v => si() ? v : v / 14.504, () => si() ? 'bar abs' : 'psia'],
    M: [m => si() ? m : m * 2.2046, v => si() ? v : v / 2.2046, () => si() ? 'kg/h' : 'lb/h'], V: [m => si() ? m : m * 35.315, v => si() ? v : v / 35.315, () => si() ? 'm³' : 'ft³'],
    pct: [v => v, v => v, () => '%'], num: [v => v, v => v, () => ''], price: [v => v, v => v, () => '$/kg'] };
  const rnd = v => Math.round(v * 1000) / 1000;
  const money = v => (v < 0 ? '−$' : '$') + Math.round(Math.abs(v)).toLocaleString('en-US');

  // ---------- equipment shapes ----------
  const PN = { in: 'in', out: 'out', hin: 'hot in', hout: 'hot out', cin: 'cold in', cout: 'cold out', vap: 'vapour', liq: 'liquid', dist: 'distillate', bott: 'bottoms', out1: 'main', out2: 'split' };
  const SH = {
    feed: { tag: 'F', note: 'Raw material supply', ports: { out: [36, 0, 'r'] } },
    product: { tag: 'PR', note: 'Sell, burn, treat or vent', ports: { in: [-36, 0, 'l'] } },
    pump: { tag: 'P', note: 'Raises liquid pressure', ports: { in: [-22, 6, 'l'], out: [0, -22, 'u'] } },
    comp: { tag: 'K', note: 'Raises gas pressure', ports: { in: [-24, 0, 'l'], out: [24, 0, 'r'] } },
    valve: { tag: 'CV', note: 'Lets pressure down', ports: { in: [-20, 0, 'l'], out: [20, 0, 'r'] } },
    mixer: { tag: 'M', note: 'Joins streams', ports: { in: [-18, 0, 'l'], out: [18, 0, 'r'] } },
    splitter: { tag: 'S', note: 'Splits a stream, e.g. a purge', ports: { in: [-18, 0, 'l'], out1: [18, 0, 'r'], out2: [0, 18, 'd'] } },
    heater: { tag: 'E', note: 'Heats or cools with utilities', ports: { in: [-22, 0, 'l'], out: [22, 0, 'r'] } },
    hx: { tag: 'E', note: 'Hot stream heats cold stream', ports: { hin: [0, -26, 'u'], hout: [0, 26, 'd'], cin: [-26, 0, 'l'], cout: [26, 0, 'r'] } },
    cstr: { tag: 'R', note: 'Well-mixed liquid reactor with a cooling jacket', ports: { in: [-30, -22, 'l'], out: [30, 28, 'r'] } },
    pfr: { tag: 'R', note: 'Plug flow: reacts as it travels down the tube', ports: { in: [-62, 0, 'l'], out: [62, 0, 'r'] } },
    conv: { tag: 'R', note: 'Simple reactor: you set conversion', ports: { in: [-26, -18, 'l'], out: [26, 24, 'r'] } },
    flash: { tag: 'D', note: 'Separates vapour from liquid', ports: { in: [-22, 0, 'l'], vap: [0, -48, 'u'], liq: [0, 48, 'd'] } },
    column: { tag: 'C', note: 'Distillation by boiling point', ports: { in: [-20, 10, 'l'], dist: [42, -82, 'r'], bott: [42, 96, 'r'] } },
    oxid: { tag: 'TO', note: 'Burns waste gas safely', ports: { in: [-30, 10, 'l'], out: [0, -40, 'u'] } },
  };
  const ORDER = ['feed', 'product', 'pump', 'comp', 'valve', 'mixer', 'splitter', 'heater', 'hx', 'cstr', 'pfr', 'conv', 'flash', 'column', 'oxid'];
  const DIR = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] };

  function shape(t, x, y, u, r) {
    const s = 'class="sym"';
    switch (t) {
      case 'feed': case 'product': return `<path ${s} d="M${x - 34} ${y - 16}H${x + 20}L${x + 34} ${y}L${x + 20} ${y + 16}H${x - 34}Z"/>`;
      case 'pump': return `<circle ${s} cx="${x}" cy="${y}" r="20"/><path ${s} d="M${x - 14} ${y + 26}H${x + 14}L${x + 8} ${y + 16}H${x - 8}Z"/><path d="M${x} ${y - 20}L${x + 20} ${y}" stroke="var(--line)" stroke-width="2"/>`;
      case 'comp': return `<path ${s} d="M${x - 22} ${y - 22}L${x + 22} ${y - 11}V${y + 11}L${x - 22} ${y + 22}Z"/>`;
      case 'valve': return `<path ${s} d="M${x - 18} ${y - 11}L${x + 18} ${y + 11}V${y - 11}L${x - 18} ${y + 11}Z"/>`;
      case 'mixer': return `<path ${s} d="M${x - 16} ${y - 16}L${x + 16} ${y}L${x - 16} ${y + 16}Z"/>`;
      case 'splitter': return `<path ${s} d="M${x - 16} ${y}L${x + 16} ${y - 16}V${y + 16}Z"/>`;
      case 'heater': { const hot = r && r.duty > 0, cold = r && r.duty < 0; return `<circle ${s} cx="${x}" cy="${y}" r="20" style="${hot ? 'stroke:var(--red)' : cold ? 'stroke:var(--water)' : ''}"/><path d="M${x - 20} ${y + 8}L${x - 8} ${y - 8}L${x} ${y + 8}L${x + 8} ${y - 8}L${x + 20} ${y + 8}" fill="none" stroke="var(--line)" stroke-width="1.6"/>`; }
      case 'hx': return `<circle ${s} cx="${x}" cy="${y}" r="24"/><path d="M${x} ${y - 24}V${y - 8}L${x - 12} ${y}L${x + 12} ${y + 2}L${x} ${y + 10}V${y + 24}" fill="none" stroke="var(--line)" stroke-width="1.6"/>`;
      case 'cstr': return `<rect ${s} x="${x - 28}" y="${y - 36}" width="56" height="76" rx="16"/><path d="M${x} ${y - 50}V${y + 18}M${x - 14} ${y + 18}H${x + 14}" stroke="var(--line)" stroke-width="2"/><rect ${s} x="${x - 8}" y="${y - 58}" width="16" height="10"/>`;
      case 'pfr': return `<rect ${s} x="${x - 60}" y="${y - 15}" width="120" height="30" rx="14"/><path d="M${x - 40} ${y - 15}V${y + 15}M${x - 20} ${y - 15}V${y + 15}M${x} ${y - 15}V${y + 15}M${x + 20} ${y - 15}V${y + 15}M${x + 40} ${y - 15}V${y + 15}" stroke="var(--grid)" stroke-width="2"/>`;
      case 'conv': return `<rect ${s} x="${x - 24}" y="${y - 32}" width="48" height="66" rx="14"/><text x="${x}" y="${y + 5}" text-anchor="middle" style="font-size:12px;font-weight:600">X %</text>`;
      case 'flash': return `<rect ${s} x="${x - 20}" y="${y - 46}" width="40" height="92" rx="18"/><path d="M${x - 20} ${y + 10}H${x + 20}" stroke="var(--water)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      case 'column': { let tr = ''; for (let k = -60; k <= 70; k += 16) tr += `M${x - 20} ${y + k}H${x + 20}`; return `<rect ${s} x="${x - 20}" y="${y - 88}" width="40" height="180" rx="18"/><path d="${tr}" stroke="var(--grid)" stroke-width="1.5"/><circle ${s} cx="${x + 34}" cy="${y - 104}" r="9"/><path d="M${x} ${y - 88}V${y - 104}H${x + 25}M${x + 34} ${y - 95}V${y - 82}H${x + 42}" fill="none" stroke="var(--line)" stroke-width="1.6"/><circle ${s} cx="${x + 34}" cy="${y + 112}" r="9"/><path d="M${x} ${y + 92}V${y + 112}H${x + 25}M${x + 34} ${y + 103}V${y + 96}H${x + 42}" fill="none" stroke="var(--line)" stroke-width="1.6"/>`; }
      case 'oxid': return `<rect ${s} x="${x - 28}" y="${y - 22}" width="56" height="50" rx="6"/><path d="M${x - 6} ${y - 22}V${y - 40}H${x + 6}V${y - 22}" class="sym"/><path d="M${x} ${y + 18}C${x - 14} ${y + 8} ${x - 6} ${y - 2} ${x} ${y - 10}C${x + 6} ${y - 2} ${x + 14} ${y + 8} ${x} ${y + 18}Z" fill="var(--warn)" stroke="none"/>`;
    }
    return '';
  }
  function iconOf(t) {
    const sc = { column: 0.2, pfr: 0.3, flash: 0.36, cstr: 0.42, feed: 0.5, product: 0.5, oxid: 0.5, conv: 0.5 }[t] || 0.75;
    return `<svg width="40" height="40" viewBox="-30 -30 60 60" aria-hidden="true"><g transform="scale(${sc})">${shape(t, 0, 0)}</g></svg>`;
  }

  // ---------- state ----------
  const store = () => 'pp-board-' + M.id;
  function fresh() { return { units: JSON.parse(JSON.stringify(M.units)), links: JSON.parse(JSON.stringify(M.links)), next: 1 }; }
  function loadFS() { try { const j = JSON.parse(localStorage.getItem(store())); if (j && j.units) { for (const id in M.units) j.units[id] = { ...M.units[id], x: j.units[id] ? j.units[id].x : M.units[id].x, y: j.units[id] ? j.units[id].y : M.units[id].y, cfg: { ...M.units[id].cfg, ...pick(j.units[id] && j.units[id].cfg, M.units[id].edit) } }; FS = j; return; } } catch (e) {} FS = fresh(); }
  const pick = (o, keys) => { const r = {}; (keys || []).forEach(k => { if (o && o[k] != null) r[k] = o[k]; }); return r; };
  function fixTags() { for (const id in FS.units) { const u = FS.units[id]; if (!u.tag && u.type !== 'feed' && u.type !== 'product') u.tag = newTag(u.type); } }
  function save() { fixTags(); try { localStorage.setItem(store(), JSON.stringify(FS)); localStorage.setItem('pp-board-m', M.id); } catch (e) {} }
  function tagOf(id) {
    const u = FS.units[id]; if (u.cfg && u.cfg.name) return u.cfg.name;
    if (u.tag) return u.tag;
    return id;
  }
  function newTag(t) {
    const p = SH[t].tag, used = new Set(Object.values(FS.units).map(u => u.tag));
    for (let n = 101; ; n++) if (!used.has(`${p}-${n}`)) return `${p}-${n}`;
  }
  function addUnit(t) {
    const id = 'u' + Date.now().toString(36) + Math.floor(Math.random() * 1e3);
    const cfg = UNITS[t].def();
    if (t === 'feed') cfg.name = 'Feed ' + (Object.values(FS.units).filter(u => u.type === 'feed').length + 1);
    if (t === 'product') { cfg.name = 'Product ' + (Object.values(FS.units).filter(u => u.type === 'product').length + 1); if (M.id !== 'free') cfg.dest = 'fuel'; }
    // find a free spot near the centre
    let x = 140, y = 160;
    find: for (let cx = 140; cx < 1300; cx += 170) for (let cy = 160; cy < 700; cy += 180) { if (!Object.values(FS.units).some(u => Math.abs(u.x - cx) < 120 && Math.abs(u.y - cy) < 120)) { x = cx; y = cy; break find; } }
    FS.units[id] = { type: t, x, y, tag: newTag(t), cfg };
    sel = { unit: id }; armed = null; save(); render(); solveSoon();
  }
  const portPos = (id, p) => { const u = FS.units[id], d = SH[u.type].ports[p]; return [u.x + d[0], u.y + d[1], d[2]]; };
  const isOut = (t, p) => UNITS[t].outs.includes(p);
  function link(a, b) {
    // a, b: [unit, port]; orient outlet → inlet
    const ta = FS.units[a[0]].type, tb = FS.units[b[0]].type;
    let from = a, to = b;
    if (!isOut(ta, a[1]) && isOut(tb, b[1])) { from = b; to = a; }
    if (!isOut(FS.units[from[0]].type, from[1]) || isOut(FS.units[to[0]].type, to[1])) return 'Join an outlet (filled dot) to an inlet (open dot).';
    if (from[0] === to[0]) return 'A unit cannot feed itself directly.';
    if (FS.links.some(l => l.from[0] === from[0] && l.from[1] === from[1])) return 'That outlet already has a line. Use a splitter to send it two places.';
    FS.links.push({ id: 's' + (FS.next++), from, to }); save(); solveSoon(); return null;
  }

  // ---------- drawing ----------
  function route(l) {
    const [x1, y1, d1] = portPos(...l.from), [x2, y2, d2] = portPos(...l.to);
    const a = DIR[d1], b = DIR[d2], sx = x1 + a[0] * 16, sy = y1 + a[1] * 16, ex = x2 + b[0] * 16, ey = y2 + b[1] * 16;
    let pts;
    const hA = a[1] === 0, hB = b[1] === 0;
    if (hA && hB) {
      const fwd = (d1 === 'r' && ex >= sx) || (d1 === 'l' && ex <= sx);
      if (fwd) { const mx = (sx + ex) / 2; pts = [[sx, sy], [mx, sy], [mx, ey], [ex, ey]]; }
      else { const lane = Math.min(sy, ey) - 60; pts = [[sx, sy], [sx, lane], [ex, lane], [ex, ey]]; }
    } else if (hA && !hB) {
      pts = (d2 === 'u' && ey < sy) || (d2 === 'd' && ey > sy) ? [[sx, sy], [sx, ey], [ex, ey]] : [[sx, sy], [ex, sy], [ex, ey]];
    } else if (!hA && hB) {
      pts = (d1 === 'u' && ey < sy) || (d1 === 'd' && ey > sy) ? [[sx, sy], [sx, ey], [ex, ey]] : [[sx, sy], [ex, sy], [ex, ey]];
    } else { const my = (sy + ey) / 2; pts = [[sx, sy], [sx, my], [ex, my], [ex, ey]]; }
    const all = [[x1, y1], ...pts, [x2, y2]];
    // label on the longest segment
    let best = 0, lx = sx, ly = sy;
    for (let i = 0; i < all.length - 1; i++) { const L = Math.abs(all[i + 1][0] - all[i][0]) + Math.abs(all[i + 1][1] - all[i][1]); if (L > best) { best = L; lx = (all[i][0] + all[i + 1][0]) / 2; ly = (all[i][1] + all[i + 1][1]) / 2; } }
    return { d: 'M' + all.map(p => p.join(' ')).join('L'), lx, ly };
  }
  let NUM = {};
  const numOf = id => NUM[id] || '?';
  function render() {
    if (!isOpen) return;
    NUM = Object.fromEntries(FS.links.map((l, i) => [l.id, i + 1]));
    const svg = $('bcv');
    let h = `<defs><pattern id="bgr" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--grid)"/></pattern><marker id="bar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs><rect width="1400" height="800" fill="url(#bgr)"/>`;
    FS.links.forEach(l => {
      if (!FS.units[l.from[0]] || !FS.units[l.to[0]]) return;
      const r = route(l), s = sol && sol.streams[l.id], st = s && totN(s) > 0 ? state(s) : null;
      const col = !st ? 'var(--line)' : st.V > 0.99 ? 'var(--gas)' : st.V < 0.01 ? 'var(--water)' : 'var(--mix)';
      const on = sel && sel.link === l.id;
      h += `<g class="blk${on ? ' sel' : ''}" data-link="${l.id}"><path d="${r.d}" class="edge-hit"/><path d="${r.d}" fill="none" stroke="${col}" stroke-width="${on ? 4 : 2.5}" marker-end="url(#bar)"/>
        <g class="snum"><rect x="${r.lx - 15}" y="${r.ly - 10}" width="30" height="20" rx="10" fill="var(--paper)" stroke="${col}" stroke-width="1.5"/><text x="${r.lx}" y="${r.ly + 4}" text-anchor="middle" style="font-size:12px;font-weight:600">${numOf(l.id)}</text></g>
        ${st && (on || $('bLbl').checked) ? `<text class="small" x="${r.lx + 18}" y="${r.ly - 4}">${fT(s.T)} · ${fP(s.P)}</text><text class="small" x="${r.lx + 18}" y="${r.ly + 9}">${fM(st.mass)}</text>` : ''}</g>`;
    });
    for (const id in FS.units) {
      const u = FS.units[id], d = SH[u.type], r = sol && sol.units[id], on = sel && sel.unit === id;
      const bad = r && r.warns && r.warns.some(w => w[0] === 'fail' || w[0] === 'err'), warn = r && r.warns && r.warns.some(w => w[0] === 'warn');
      h += `<g class="bu${on ? ' sel' : ''}" data-unit="${id}">${shape(u.type, u.x, u.y, u, r)}`;
      const lab = u.type === 'feed' || u.type === 'product' ? u.cfg.name : u.tag;
      const side = { hx: [34, 34], flash: [28, 30], splitter: [0, -26] }[u.type];
      const lx = side ? u.x + side[0] : u.x, ly = side ? u.y + side[1] : u.y + ({ column: 132, cstr: 56, conv: 50, pump: 44, oxid: 44, pfr: 32 }[u.type] || 32), anc = side && side[0] ? 'start' : 'middle';
      const lyy = u.type === 'splitter' ? ly - 14 : ly;
      h += `<text class="tag" x="${lx}" y="${lyy}" text-anchor="${anc}">${esc(lab)}</text>`;
      if (r && r.size && u.type !== 'feed' && u.type !== 'product') { const ss = shortSize(u, r); if (ss) h += `<text class="small" x="${lx}" y="${lyy + 15}" text-anchor="${anc}">${esc(ss)}</text>`; }
      if (u.type === 'feed' && r && r.outs.out) h += `<text class="small" x="${lx}" y="${ly + 15}" text-anchor="middle">${fM(massOf(r.outs.out))}</text>`;
      if (bad || warn) h += `<circle cx="${u.x + 26}" cy="${u.y - 26}" r="9" fill="${bad ? 'var(--red)' : 'var(--warn)'}"/><text x="${u.x + 26}" y="${u.y - 22}" text-anchor="middle" style="font-size:12px;font-weight:700;fill:#fff">!</text>`;
      for (const p in d.ports) {
        const [px, py] = [u.x + d.ports[p][0], u.y + d.ports[p][1]], out = isOut(u.type, p), used = FS.links.some(l => (out ? l.from : l.to)[0] === id && (out ? l.from : l.to)[1] === p);
        const arm = armed && armed[0] === id && armed[1] === p;
        h += `<circle class="port${out ? ' outp' : ''}${arm ? ' armed' : ''}" data-port="${id}|${p}" cx="${px}" cy="${py}" r="${used ? 5 : 7}"><title>${esc(lab)} ${PN[p]}</title></circle>`;
        if (Object.keys(d.ports).length > 2 || (on && !used)) h += `<text class="plbl" x="${px + (d.ports[p][2] === 'l' ? -8 : 8)}" y="${py + (d.ports[p][2] === 'u' ? -9 : d.ports[p][2] === 'd' ? 16 : -8)}" text-anchor="${d.ports[p][2] === 'l' ? 'end' : 'start'}">${PN[p]}</text>`;
      }
      h += '</g>';
    }
    svg.innerHTML = h;
    renderInsp(); renderTab(); renderHints(); renderStat();
  }
  function shortSize(u, r) {
    if (u.type === 'column') return `${r.trays} trays`;
    if (u.type === 'heater') return `${r.duty >= 0 ? '+' : ''}${fQ(r.duty || 0)}`;
    if (u.type === 'hx') return fQ(r.duty || 0);
    if (u.type === 'pump' || u.type === 'comp') return fQ(r.power || 0);
    if (u.type === 'cstr' || u.type === 'pfr') return `${fV(u.cfg.V)}, ${fT(r.T || T0)}`;
    return '';
  }

  // ---------- inspector ----------
  const SEL = {
    basis: [['mass', 'Mass %'], ['mole', 'Mole %']], dest: [['sell', 'Sell it'], ['fuel', 'Burn it as fuel'], ['waste', 'Send to waste treatment'], ['vent', 'Vent to atmosphere']],
    mode: [['iso', 'Held at a set temperature'], ['adiabatic', 'Adiabatic, no cooling']], cat: [['', 'None'], ['acid', 'Acid catalyst']], fmode: [['TP', 'Set temperature and pressure'], ['adiab', 'Adiabatic at set pressure']], cond: [['total', 'Total, liquid distillate'], ['partial', 'Partial, vapour distillate']],
  };
  const FIELDS = {
    feed: [['flow', 'Mass flow', 'M'], ['T', 'Temperature', 'T'], ['P', 'Pressure', 'P'], ['basis', 'Composition basis', 'basis']],
    product: [['dest', 'Destination', 'dest'], ['sp', 'Sell as', 'sp', c => c.dest === 'sell'], ['purity', 'Minimum purity, wt%', 'pct', c => c.dest === 'sell']],
    pump: [['P', 'Outlet pressure', 'P']], comp: [['P', 'Outlet pressure', 'P']], valve: [['P', 'Outlet pressure', 'P']],
    mixer: [], splitter: [['frac', 'Fraction to the split outlet, %', 'pct']],
    heater: [['T', 'Outlet temperature', 'T']], hx: [['Tc', 'Cold side outlet temperature', 'T']],
    cstr: [['V', 'Volume', 'V'], ['mode', 'Temperature control', 'mode'], ['T', 'Reactor temperature', 'T', c => c.mode === 'iso'], ['P', 'Pressure', 'P'], ['cat', 'Catalyst', 'cat'], ['psv', 'Relief valve fitted', 'chk']],
    pfr: [['V', 'Volume', 'V'], ['mode', 'Temperature control', 'mode'], ['T', 'Wall temperature', 'T', c => c.mode === 'iso'], ['P', 'Pressure', 'P'], ['cat', 'Catalyst', 'cat'], ['psv', 'Relief valve fitted', 'chk']],
    conv: [['rxn', 'Reaction', 'rxn'], ['X', 'Conversion of the limiting reactant, %', 'pct'], ['mode', 'Temperature control', 'mode'], ['T', 'Temperature', 'T', c => c.mode === 'iso'], ['P', 'Pressure', 'P'], ['psv', 'Relief valve fitted', 'chk']],
    flash: [['mode', 'Operation', 'fmode'], ['T', 'Temperature', 'T', c => c.mode === 'TP'], ['P', 'Pressure', 'P'], ['psv', 'Relief valve fitted', 'chk']],
    column: [['lk', 'Light key, goes up', 'sp'], ['hk', 'Heavy key, goes down', 'sp'], ['rlk', 'Light key recovered at the top, %', 'pct'], ['rhk', 'Heavy key recovered at the bottom, %', 'pct'], ['Rf', 'Reflux as a multiple of the minimum', 'num'], ['P', 'Column pressure', 'P'], ['cond', 'Condenser', 'cond'], ['psv', 'Relief valve fitted', 'chk']],
    oxid: [],
  };
  function fieldH(u, id, [k, label, kind, show]) {
    const c = u.cfg, lock = u.fixed && !(u.edit || []).includes(k);
    if (show && !show(c)) return '';
    const dis = lock ? 'disabled' : '';
    if (kind === 'chk') return `<label class="opt ${c[k] ? 'on' : ''}"><input type="checkbox" data-f="${k}" data-kind="chk" ${c[k] ? 'checked' : ''} ${dis}><span>${label}</span><span class="muted">${k === 'psv' ? money(COST.psv()) : ''}</span></label>`;
    if (SEL[kind]) return `<label for="bf-${k}">${label}</label><select id="bf-${k}" data-f="${k}" data-kind="sel" ${dis}>${SEL[kind].map(([v, l]) => `<option value="${v}" ${String(c[k] || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    if (kind === 'sp') {
      return `<label for="bf-${k}">${label}</label><select id="bf-${k}" data-f="${k}" data-kind="sel" ${dis}>${SPECIES.map(s => `<option value="${s.id}" ${c[k] === s.id ? 'selected' : ''}>${s.name}</option>`).join('')}</select>`;
    }
    if (kind === 'rxn') return `<label for="bf-${k}">${label}</label><select id="bf-${k}" data-f="${k}" data-kind="sel" ${dis}>${REACTIONS.map(r => `<option value="${r.id}" ${c[k] === r.id ? 'selected' : ''}>${r.eq}</option>`).join('')}</select>`;
    const cv = CONV[kind] || CONV.num;
    return `<label for="bf-${k}">${label}${cv[2]() ? ` (${cv[2]()})` : ''}</label><input id="bf-${k}" type="number" step="any" data-f="${k}" data-kind="${kind}" value="${c[k] == null || c[k] === '' ? '' : rnd(cv[0](c[k]))}" ${dis}>`;
  }
  function compH(u) {
    const c = u.cfg, lock = u.fixed;
    const rows = Object.keys(c.comp).map(k => `<tr><td>${SPECIES[SI[k]].name}</td><td style="width:90px"><input type="number" step="any" min="0" data-comp="${k}" value="${c.comp[k]}" ${lock ? 'disabled' : ''} aria-label="${SPECIES[SI[k]].name} ${c.basis === 'mole' ? 'mole' : 'mass'} percent"></td>${lock ? '' : `<td style="width:36px"><button class="x" data-uncomp="${k}" aria-label="Remove ${SPECIES[SI[k]].name}">×</button></td>`}</tr>`).join('');
    return `<label>Composition, ${c.basis === 'mole' ? 'mole' : 'mass'} %</label><table class="comp">${rows}</table>${lock ? '' : `<select data-addcomp="1" aria-label="Add a chemical"><option value="">Add a chemical…</option>${SPECIES.filter(s => c.comp[s.id] == null).map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>`}
      ${lock ? '' : `<label for="bf-price">Price override, $/kg (blank for market price)</label><input id="bf-price" type="number" step="any" data-f="price" data-kind="price" value="${c.price == null ? '' : c.price}">`}`;
  }
  function streamH(s, title) {
    if (!s || totN(s) <= 0) return `<p class="muted">No flow${title ? '' : ' yet'}.</p>`;
    const st = state(s), m = st.mass;
    const rows = s.n.map((v, i) => v > 1e-9 ? [i, v] : null).filter(Boolean).sort((a, b) => b[1] * SPECIES[b[0]].mw - a[1] * SPECIES[a[0]].mw)
      .map(([i, v]) => `<tr><td>${SPECIES[i].name}</td><td class="n">${fM(v * SPECIES[i].mw)}</td><td class="n">${nf(v * SPECIES[i].mw / m * 100, v * SPECIES[i].mw / m < 0.001 ? 4 : 2)}</td><td class="n">${nf(v / st.N * 100, 2)}</td></tr>`).join('');
    return `<table><tr><td>Temperature</td><td class="n">${fT(s.T)}</td></tr><tr><td>Pressure</td><td class="n">${fP(s.P)}</td></tr><tr><td>Vapour fraction</td><td class="n">${nf(st.V * 100, 1)} %</td></tr><tr><td>Total flow</td><td class="n">${fM(m)}</td></tr></table>
      <table style="margin-top:8px"><tr><th>Chemical</th><th class="n">Flow</th><th class="n">wt%</th><th class="n">mol%</th></tr>${rows}</table>`;
  }
  function connH(id) {
    const u = FS.units[id], d = SH[u.type]; let h = '<h3 class="bh">Connections</h3>';
    for (const p of UNITS[u.type].ins) {
      const ls = FS.links.filter(l => l.to[0] === id && l.to[1] === p);
      h += `<div class="conn"><span class="cname"><i class="dot"></i>${PN[p]}</span><span>${ls.map(l => `<span class="chip">from ${esc(tagOf(l.from[0]))} ${PN[l.from[1]]}<button class="x" data-unlink="${l.id}" aria-label="Disconnect">×</button></span>`).join('') || '<span class="muted">nothing yet</span>'}</span></div>`;
    }
    for (const p of UNITS[u.type].outs) {
      const l = FS.links.find(l => l.from[0] === id && l.from[1] === p);
      const opts = Object.keys(FS.units).filter(k => k !== id).flatMap(k => UNITS[FS.units[k].type].ins.map(q => `<option value="${k}|${q}">${esc(tagOf(k))}: ${PN[q]}</option>`)).join('');
      h += `<div class="conn"><span class="cname"><i class="dot" style="background:var(--water)"></i>${PN[p]}</span><span>${l ? `<span class="chip">to ${esc(tagOf(l.to[0]))} ${PN[l.to[1]]}<button class="x" data-unlink="${l.id}" aria-label="Disconnect">×</button></span>` : `<select data-connect="${id}|${p}" aria-label="Send ${PN[p]} to"><option value="">Send to…</option>${opts}</select>`}</span></div>`;
    }
    return h;
  }
  const SEV = { err: 'e', fail: 'e', warn: 'w', info: '' };
  function renderInsp() {
    let h = '';
    if (sel && sel.unit && FS.units[sel.unit]) {
      const id = sel.unit, u = FS.units[id], r = sol && sol.units[id];
      const nm = u.type === 'feed' || u.type === 'product' ? `<label for="bf-name">Name</label><input id="bf-name" data-f="name" data-kind="text" value="${esc(u.cfg.name || '')}" ${u.fixed ? 'disabled' : ''}>` : '';
      h += `<h2>${esc(u.type === 'feed' || u.type === 'product' ? (u.cfg.name || '') : u.tag)} · ${UNITS[u.type].name}</h2><p class="muted" style="margin-top:0">${SH[u.type].note}</p>${nm}`;
      h += FIELDS[u.type].map(f => fieldH(u, id, f)).join('');
      if (u.type === 'feed') h += compH(u);
      h += connH(id);
      if (r) {
        h += '<h3 class="bh">Results</h3><table>';
        if (u.type === 'feed' && r.outs.out) { const s = r.outs.out; const pr = u.cfg.price != null && u.cfg.price !== '' ? +u.cfg.price : s.n.reduce((a, v, i) => a + v * SPECIES[i].mw * SPECIES[i].price, 0) / Math.max(1e-9, massOf(s)); h += `<tr><td>Cost</td><td class="n">$${nf(pr, 3)}/kg · ${money(massOf(s) * pr * FX.HRS)}/yr</td></tr>`; }
        if (u.type === 'product' && r.inS) { const e = eco && eco.prod.find(p => p.id === id); h += `<tr><td>Flow</td><td class="n">${fM(massOf(r.inS))}</td></tr>${e ? `<tr><td>${SPECIES[SI[e.sp]].name}</td><td class="n">${nf(e.purity, 2)} wt% ${e.spec ? '✓' : '✗ off spec, burned as fuel'}</td></tr>` : ''}`; }
        if (r.size) h += `<tr><td>Size</td><td class="n">${esc(r.size)}</td></tr>`;
        if (r.duty) h += `<tr><td>${r.duty > 0 ? 'Heat added' : 'Heat removed'}</td><td class="n">${fQ(Math.abs(r.duty))}</td></tr>`;
        if (r.Qc) h += `<tr><td>Condenser</td><td class="n">${fQ(r.Qc)}</td></tr><tr><td>Reboiler</td><td class="n">${fQ(r.Qr)}</td></tr>`;
        if (r.power) h += `<tr><td>Power</td><td class="n">${fQ(r.power)}</td></tr>`;
        (r.util || []).forEach(([k, kW]) => { if (kW > 0.5) h += `<tr><td>${UTIL[k].name}</td><td class="n">${money(kW * FX.HRS * 3.6e-3 * UTIL[k].price)}/yr</td></tr>`; });
        if (r.mtsr && r.mtsr.dT > 1) h += `<tr><td>Rise if cooling fails</td><td class="n">${nf(r.mtsr.dT)} K</td></tr>`;
        if (r.capital) h += `<tr><td>Installed cost</td><td class="n">${money(r.capital)}</td></tr>`;
        h += '</table>';
        if (r.warns && r.warns.length) h += `<ul class="msg">${r.warns.map(([s, t]) => `<li class="${SEV[s]}">${esc(t)}</li>`).join('')}</ul>`;
      }
      h += `<p><button id="bDel" ${u.fixed ? 'disabled' : ''}>Remove</button></p>`;
    } else if (sel && sel.link) {
      const l = FS.links.find(l => l.id === sel.link);
      if (l) h += `<h2>Stream ${numOf(l.id)}</h2><p class="muted" style="margin-top:0">${esc(tagOf(l.from[0]))} ${PN[l.from[1]]} → ${esc(tagOf(l.to[0]))} ${PN[l.to[1]]}</p>${streamH(sol && sol.streams[l.id])}<p><button id="bDelLink">Delete stream</button></p>`;
    } else {
      h += `<h2>${esc(M.title)}</h2><p class="muted" style="margin-top:0">${esc(M.sub)}</p><p>Click equipment in the palette to place it. Join an outlet (filled dot) to an inlet (open dot) by clicking one and then the other, or use the Send to lists here. The plant solves itself as you build.</p>`;
      if (M.spec) h += `<p><b>Goal:</b> ${nf(M.spec.rate)} kg/h of ${SPECIES[SI[M.spec.sp]].name.toLowerCase()} at ${M.spec.purity} wt% or better.</p>`;
    }
    if (eco) h += `<div class="cost"><span>Installed capital</span><b>${money(eco.capital)}</b></div><div class="cost" style="margin-top:4px;border:0;padding-top:0"><span>Profit per year</span><b style="color:${eco.cash >= 0 ? 'var(--ok)' : 'var(--red)'}">${money(eco.cash)}</b></div>`;
    $('bInsp').innerHTML = h;
  }
  function renderHints() {
    if (mode === 'pro' || !M.hints) { $('bHints').innerHTML = M.hints ? '<p class="muted">Pro mode: no hints.</p>' : ''; return; }
    $('bHints').innerHTML = `<h2>Hints</h2><ol>${M.hints.map(t => `<li>${esc(t)}</li>`).join('')}</ol>`;
  }
  function renderStat() {
    const el = $('bStat');
    if (!sol) { el.textContent = ''; return; }
    const f = saf ? saf.items.filter(i => i.sev === 'fail' || i.sev === 'err').length : 0, w = saf ? saf.items.filter(i => i.sev === 'warn').length : 0;
    el.innerHTML = `${sol.converged ? `Solved in ${sol.iters} pass${sol.iters > 1 ? 'es' : ''}` : '<span style="color:var(--red)">Not converged</span>'} · NPV <b>${money(eco.npv)}</b> · <span style="color:${f ? 'var(--red)' : w ? 'var(--warn)' : 'var(--ok)'}">${f} problem${f === 1 ? '' : 's'}, ${w} warning${w === 1 ? '' : 's'}</span>`;
  }
  function renderTab() {
    document.querySelectorAll('#bTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    let h = '';
    if (!sol) { $('bTab').innerHTML = '<p class="muted">Results appear once the flowsheet has something in it.</p>'; return; }
    if (tab === 'streams') {
      const ls = FS.links.filter(l => sol.streams[l.id]);
      const sp = SPECIES.map((s, i) => i).filter(i => ls.some(l => sol.streams[l.id].n[i] > 1e-6));
      h = `<div class="tscroll"><table class="stab"><tr><th>Stream</th>${ls.map(l => `<th class="n"><button class="lnk" data-sel-link="${l.id}">${numOf(l.id)}</button></th>`).join('')}</tr>
        <tr><td>From</td>${ls.map(l => `<td class="n">${esc(tagOf(l.from[0]))}</td>`).join('')}</tr><tr><td>To</td>${ls.map(l => `<td class="n">${esc(tagOf(l.to[0]))}</td>`).join('')}</tr>
        <tr><td>Temperature</td>${ls.map(l => `<td class="n">${fT(sol.streams[l.id].T)}</td>`).join('')}</tr><tr><td>Pressure</td>${ls.map(l => `<td class="n">${fP(sol.streams[l.id].P)}</td>`).join('')}</tr>
        <tr><td>Vapour %</td>${ls.map(l => `<td class="n">${nf(state(sol.streams[l.id]).V * 100)}</td>`).join('')}</tr><tr><td><b>Total</b></td>${ls.map(l => `<td class="n"><b>${fM(massOf(sol.streams[l.id]))}</b></td>`).join('')}</tr>
        ${sp.map(i => `<tr><td>${SPECIES[i].name}</td>${ls.map(l => `<td class="n">${fM(sol.streams[l.id].n[i] * SPECIES[i].mw)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    } else if (tab === 'money') {
      const ub = Object.entries(eco.utilBy).filter(([, v]) => v > 0.5);
      h = `<div class="mgrid"><div><h3 class="bh">Per year</h3><table><tr><td>Sales</td><td class="n">${money(eco.rev)}</td></tr><tr><td>Raw materials</td><td class="n">−${money(eco.raw)}</td></tr>
        ${ub.map(([k, v]) => `<tr><td>${UTIL[k].name} (${fQ(v)})</td><td class="n">−${money(v * FX.HRS * 3.6e-3 * UTIL[k].price)}</td></tr>`).join('')}
        <tr><td>Waste treatment</td><td class="n">−${money(eco.waste)}</td></tr><tr><td>Maintenance and overheads (5 % of capital)</td><td class="n">−${money(eco.fixed)}</td></tr>
        <tr><td><b>Cash flow</b></td><td class="n"><b>${money(eco.cash)}</b></td></tr><tr><td><b>Net present value</b> (10 years at 8 %)</td><td class="n"><b>${money(eco.npv)}</b></td></tr></table>
        <p class="muted">Prices are approximate 2026 US levels. Equipment costs use Towler and Sinnott correlations escalated to today, times installation factors. ${FX.HRS} operating hours a year.</p></div>
        <div><h3 class="bh">Installed capital: ${money(eco.capital)}</h3><table>${eco.lines.map(([t, n, c]) => `<tr><td>${esc(t)} <span class="muted">${n}</span></td><td class="n">${money(c)}</td></tr>`).join('')}</table></div></div>`;
    } else if (tab === 'safety') {
      h = saf.items.length ? `<ul class="msg">${saf.items.map(i => `<li class="${SEV[i.sev]}">${i.unit ? `<b>${esc(i.unit)}:</b> ` : ''}${esc(i.text)}</li>`).join('')}</ul>` : '<p class="pass">No safety findings.</p>';
      h += '<p class="muted">The review checks relief valves, runaway potential if cooling fails, boiling in liquid reactors, pump and compressor suction, flammable mixtures, toxic vents, hot hydrogen and temperature crosses.</p>';
    } else if (tab === 'goal') {
      if (!M.spec) h = '<p>This is a free design. Pick a mission from the list above for a goal and a score.</p>';
      else { const sc = scoreNow(); h = `<p><b>Goal:</b> ${nf(M.spec.rate)} kg/h of ${SPECIES[SI[M.spec.sp]].name.toLowerCase()} at ${M.spec.purity} wt% or better.</p><ul>${sc.find.map(([k, t]) => `<li class="f-${k}">${esc(t)}</li>`).join('')}</ul><p>Current score: <b>${sc.total}</b> (${sc.pass ? '<span class="pass">passing</span>' : '<span class="fail">not passing yet</span>'}). Submit for the full debrief.</p>`; }
    }
    $('bTab').innerHTML = h;
  }

  // ---------- solving and scoring ----------
  function solveSoon() { clearTimeout(timer); $('bStat').textContent = 'Solving…'; timer = setTimeout(solveNow, 200); }
  function solveNow() {
    if (!Object.keys(FS.units).length) { sol = eco = saf = null; render(); return; }
    const prices = {};
    sol = solveFlowsheet(FS); eco = economics(FS, sol, prices); saf = safety(FS, sol);
    if (M.id !== 'free') for (const id in FS.units) { const u = FS.units[id]; if (u.type === 'product' && !u.fixed && u.cfg.dest === 'sell') { saf.items.push({ sev: 'err', unit: tagOf(id), text: 'In a mission you can only sell through the customer outlets provided. Burn, treat or recycle anything else.' }); } }
    render();
  }
  function refFor() {
    if (!refCache[M.id]) { const fs = refSheet(M), s = solveFlowsheet(fs), e = economics(fs, s), f = safety(fs, s); const y = missionScore(M, fs, s, e, f, e, 1).yld; refCache[M.id] = { eco: e, yld: y }; }
    return refCache[M.id];
  }
  function scoreNow() { const r = refFor(); return missionScore(M, FS, sol, eco, saf, r.eco, r.yld); }
  function submit() {
    if (!M.spec) return;
    solveNow();
    const sc = scoreNow(), r = refFor();
    const key = `board-${M.id}-${mode}`; let best = {};
    try { best = JSON.parse(localStorage.getItem('pp-best') || '{}'); if (sc.pass && (!best[key] || best[key].score < sc.total)) { best[key] = { score: sc.total, stars: sc.stars }; localStorage.setItem('pp-best', JSON.stringify(best)); } } catch (e) {}
    const fails = saf.items.filter(i => i.sev === 'fail' || i.sev === 'err');
    $('bDlgBody').innerHTML = `<p class="muted" style="margin:0">${esc(M.level)}: ${esc(M.title)}</p>
      <div class="total"><span class="big">${sc.total}</span><span class="stars" aria-label="${sc.stars} of 3 stars">${'★'.repeat(sc.stars)}${'☆'.repeat(3 - sc.stars)}</span><span class="${sc.pass ? 'pass' : 'fail'}">${sc.pass ? 'Mission passed' : 'Mission failed'}</span></div>
      <div class="scores"><div class="sc">Safety (40%)<b>${sc.S}</b><div class="m"><i style="width:${sc.S}%"></i></div></div><div class="sc">Economics (35%)<b>${sc.E}</b><div class="m"><i style="width:${sc.E}%"></i></div></div><div class="sc">Yield (25%)<b>${sc.Y}</b><div class="m"><i style="width:${sc.Y}%"></i></div></div></div>
      <h3>What happened</h3><ul>${sc.find.map(([k, t]) => `<li class="f-${k}">${esc(t)}</li>`).join('')}<li class="f-info">Yield ${nf(sc.yld, 3)} kg of product per kg of ${SPECIES[SI[M.spec.yieldOf]].name.toLowerCase()} (reference design ${nf(r.yld, 3)}).</li>
      <li class="f-info">Net present value ${money(eco.npv)} (reference design ${money(r.eco.npv)}). Capital ${money(eco.capital)}.</li>${fails.map(i => `<li class="f-bad">${i.unit ? esc(i.unit) + ': ' : ''}${esc(i.text)}</li>`).join('')}</ul>
      <div class="acts"><button class="primary" id="bDlgClose">Back to design</button><button id="bDlgRef">Load the reference design</button></div>`;
    $('bDlg').showModal();
  }
  function handbook() {
    const tox = ['', 'Harmful', 'Toxic', 'Carcinogen or highly toxic'];
    $('bDlgBody').innerHTML = `<h2>Chemical handbook</h2><p class="muted">Properties used by the simulator. Vapour pressures follow Antoine equations, gases follow Henry's law, and mixtures are treated as ideal.</p>
      <div class="tscroll"><table><tr><th>Chemical</th><th>Formula</th><th class="n">Mol. wt.</th><th class="n">Boils at 1 atm</th><th class="n">Price $/kg</th><th>Hazards</th></tr>
      ${SPECIES.map((s, i) => { const b = nbp(i); return `<tr><td>${s.name}</td><td>${s.f}</td><td class="n">${nf(s.mw, 1)}</td><td class="n">${b ? fT(b) : 'gas'}</td><td class="n">${nf(s.price, s.price < 0.01 ? 4 : 2)}</td><td>${[s.lfl ? `Flammable ${s.lfl} to ${s.ufl} %` : '', s.fp != null ? `flash point ${fT(s.fp + 273.15)}` : '', s.ox ? 'Oxidiser' : '', tox[s.tox]].filter(Boolean).join(', ') || '<span class="muted">Low</span>'}</td></tr>`; }).join('')}</table></div>
      <h3>Reactions</h3><ul>${REACTIONS.map(r => `<li><b>${r.eq}</b>, ${r.name.toLowerCase()}. Heat of reaction ${nf(dHrxn(r, T0, r.phase) / 1000, 1)} kJ/mol, ${r.phase === 'L' ? 'liquid' : 'gas'} phase${r.cat ? ', acid catalysed' : ''}. ${esc(r.note)}</li>`).join('')}</ul>
      <p class="muted">The thermal oxidiser burns anything combustible with the oxygen it is fed: methane, hydrogen and every organic here.</p>
      <div class="acts"><button class="primary" id="bDlgClose">Close</button></div>`;
    $('bDlg').showModal();
  }
  function brief() {
    $('bDlgBody').innerHTML = `<h2>${esc(M.title)}</h2><div class="brief">${M.brief}</div>${M.spec ? '<p class="muted">Scoring: safety 40 %, economics (net present value against a reference design) 35 %, yield 25 %. Missing the product target, an unconverged recycle or any serious safety finding fails the mission.</p>' : ''}<div class="acts"><button class="primary" id="bDlgClose">Start designing</button></div>`;
    $('bDlg').showModal();
  }
  function setMission(id, showBrief) {
    M = MISSIONS.find(m => m.id === id) || MISSIONS[0];
    loadFS(); sel = null; armed = null; sol = null; save();
    $('bRef').hidden = $('bScore').hidden = !M.spec;
    header(); render(); solveSoon();
    if (showBrief) brief();
  }
  function header() {
    $('lvTitle').textContent = M.id === 'free' ? 'Open design board' : `Design board: ${M.title}`;
    $('lvSub').textContent = M.sub;
    document.title = 'Process puzzles: design board';
    let best = {}; try { best = JSON.parse(localStorage.getItem('pp-best') || '{}'); } catch (e) {}
    $('bMis').innerHTML = MISSIONS.map(m => { const r = best[`board-${m.id}-${mode}`]; return `<option value="${m.id}" ${m === M ? 'selected' : ''}>${m.level ? m.level + ': ' : ''}${m.title}${r ? '  ' + '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : ''}</option>`; }).join('');
  }

  // ---------- events ----------
  let wired = false;
  function svgPt(ev) { const svg = $('bcv'), p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
  function wire() {
    if (wired) return; wired = true;
    $('bItems').innerHTML = ORDER.map(t => `<button data-addu="${t}" title="${SH[t].note}">${iconOf(t)}<span>${UNITS[t].name}</span></button>`).join('');
    $('bItems').addEventListener('click', ev => { const b = ev.target.closest('[data-addu]'); if (b) addUnit(b.dataset.addu); });
    const svg = $('bcv');
    svg.addEventListener('pointerdown', ev => {
      const port = ev.target.closest('[data-port]');
      if (port) {
        const pp = port.dataset.port.split('|');
        if (!armed) { armed = pp; sel = { unit: pp[0] }; render(); return; }
        if (armed[0] === pp[0] && armed[1] === pp[1]) { armed = null; render(); return; }
        const err = link(armed, pp); if (err) { tip(err); armed = pp; } else { armed = null; tip('Connected.'); }
        render(); return;
      }
      const u = ev.target.closest('[data-unit]');
      if (u) { const p = svgPt(ev), id = u.dataset.unit; sel = { unit: id }; drag = { id, dx: FS.units[id].x - p.x, dy: FS.units[id].y - p.y, moved: false }; try { svg.setPointerCapture(ev.pointerId); } catch (e) {} render(); return; }
      const l = ev.target.closest('[data-link]');
      if (l) { sel = { link: l.dataset.link }; render(); return; }
      sel = null; armed = null; render();
    });
    svg.addEventListener('pointermove', ev => {
      if (!drag) return; const p = svgPt(ev), u = FS.units[drag.id];
      u.x = Math.max(50, Math.min(1350, Math.round((p.x + drag.dx) / 10) * 10)); u.y = Math.max(60, Math.min(740, Math.round((p.y + drag.dy) / 10) * 10)); drag.moved = true;
      render();
    });
    svg.addEventListener('pointerup', () => { if (drag && drag.moved) save(); drag = null; });
    const insp = $('bInsp');
    insp.addEventListener('change', ev => {
      const t = ev.target, u = sel && sel.unit ? FS.units[sel.unit] : null;
      if (t.dataset.connect) { const [id, p] = t.dataset.connect.split('|'); if (t.value) { const err = link([id, p], t.value.split('|')); if (err) tip(err); } render(); return; }
      if (t.dataset.addcomp && u) { if (t.value) { u.cfg.comp[t.value] = 10; save(); solveSoon(); } render(); return; }
      if (t.dataset.comp && u) { u.cfg.comp[t.dataset.comp] = Math.max(0, +t.value || 0); save(); solveSoon(); return; }
      if (t.dataset.f && u) {
        const k = t.dataset.f, kind = t.dataset.kind;
        if (kind === 'chk') u.cfg[k] = t.checked;
        else if (kind === 'sel' || kind === 'text') u.cfg[k] = t.value;
        else if (kind === 'price') u.cfg[k] = t.value === '' ? null : Math.max(0, +t.value);
        else { let v = (CONV[kind] || CONV.num)[1](parseFloat(t.value)); if (!isFinite(v)) return; if (kind === 'pct') v = Math.max(0, Math.min(100, v)); if (kind === 'P') v = Math.max(0.05, v); if (kind === 'V' || kind === 'M' || kind === 'num') v = Math.max(0, v); u.cfg[k] = v; }
        save(); solveSoon(); if (kind === 'sel' || kind === 'chk') render();
      }
    });
    insp.addEventListener('click', ev => {
      const t = ev.target;
      if (t.dataset.unlink) { FS.links = FS.links.filter(l => l.id !== t.dataset.unlink); save(); solveSoon(); render(); }
      if (t.dataset.uncomp && sel && sel.unit) { delete FS.units[sel.unit].cfg.comp[t.dataset.uncomp]; save(); solveSoon(); render(); }
      if (t.id === 'bDel') delSel();
      if (t.id === 'bDelLink') delSel();
    });
    $('bTabs').addEventListener('click', ev => { const b = ev.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; renderTab(); } });
    $('bTab').addEventListener('click', ev => { const b = ev.target.closest('[data-sel-link]'); if (b) { sel = { link: b.dataset.selLink }; render(); } });
    $('bMis').addEventListener('change', ev => setMission(ev.target.value, true));
    $('bBrief').addEventListener('click', brief);
    $('bBook').addEventListener('click', handbook);
    $('bClear').addEventListener('click', () => { FS = fresh(); sel = null; save(); render(); solveSoon(); tip('Design cleared.'); });
    $('bRef').addEventListener('click', () => { FS = refSheet(M); FS.next = 100; sel = null; save(); render(); solveSoon(); tip('Reference design loaded.'); });
    $('bScore').addEventListener('click', submit);
    $('bLbl').addEventListener('change', render);
    $('bZoom').addEventListener('click', () => { const z = $('bcv').classList.toggle('full'); $('bZoom').textContent = z ? 'Fit to width' : 'Zoom to 100 %'; });
    $('bDlg').addEventListener('click', ev => { if (ev.target.id === 'bDlgClose') $('bDlg').close(); if (ev.target.id === 'bDlgRef') { $('bDlg').close(); $('bRef').click(); } });
    addEventListener('keydown', ev => { if (!isOpen || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || $('bDlg').open) return; if (ev.key === 'Delete' || ev.key === 'Backspace') { delSel(); ev.preventDefault(); } if (ev.key === 'Escape') { armed = null; sel = null; render(); } });
  }
  function delSel() {
    if (sel && sel.unit && FS.units[sel.unit] && !FS.units[sel.unit].fixed) { const id = sel.unit; delete FS.units[id]; FS.links = FS.links.filter(l => l.from[0] !== id && l.to[0] !== id); }
    else if (sel && sel.link) FS.links = FS.links.filter(l => l.id !== sel.link);
    else return;
    sel = null; save(); solveSoon(); render();
  }
  function tip(t) { $('bTip').textContent = t; }

  // ---------- public ----------
  return {
    open(showBrief) {
      isOpen = true; wire();
      document.querySelector('main').hidden = true; document.querySelector('.below').hidden = true; $('board').hidden = false;
      try { localStorage.setItem('pp-level', 'board'); if (history.replaceState) history.replaceState(null, '', '#board'); } catch (e) {}
      let mid = 'free'; try { mid = localStorage.getItem('pp-board-m') || 'free'; } catch (e) {}
      setMission(mid, showBrief);
    },
    close() { if (!isOpen) return; isOpen = false; document.querySelector('main').hidden = false; document.querySelector('.below').hidden = false; $('board').hidden = true; },
    isOpen: () => isOpen, refresh() { if (isOpen) { header(); render(); } }, brief, header,
  };
})();
