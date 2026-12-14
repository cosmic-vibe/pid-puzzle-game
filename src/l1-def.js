
// ---------- Level 1 definition for the UI ----------
const L1UI = {
  id: 'l1', num: 1, title: 'Fill the tank',
  concepts: 'Pump selection, level control, relief',
  brief: () => `<p>Our new storage tank T-101 needs a feed system. Fill it from empty to <b>${tok('L', 3.0)}</b> within 60 minutes, then hold it at ${tok('L', 3.0)} ±${tok('L', 0.15)} while our users draw water. Keep it safe, and keep the lifetime cost low.</p>
  <dl><dt>Supply</dt><dd>Open sump S-100 at grade, water at ${tok('T', 20)}</dd>
  <dt>Tank</dt><dd>Atmospheric, ${tok('L', 3.0)} diameter, ${tok('L', 3.6)} tall. Vent and overflow (at ${tok('L', 3.5)}) already fitted</dd>
  <dt>Feed line</dt><dd>80 mm pipe, 60 m long, entering the tank top at ${tok('L', 3.6)}. Design pressure ${tok('P', 3.5)}</dd>
  <dt>Demand</dt><dd>None during the fill. Then ${tok('Q', 23)}, stepping to ${tok('Q', 34)}, a short shutdown, then back to ${tok('Q', 23)}</dd>
  <dt>Cost basis</dt><dd>Installed capital plus 10 years of electricity at $0.095/kWh, discounted at 8%</dd></dl>`,
  proNote: 'Pro mode: no hints, free PI tuning and controller action, manual relief valve sizing, minimum flow recirculation, and an instrument fault during the run.',
  studentNote: 'Student mode: hints are on, tuning comes as presets, and the relief valve can size itself.',
  items: {
    pump: { sym: 'pump', tag: 'P-101', name: 'Centrifugal pump', note: 'Lifts water and builds pressure', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [0, -28, 'p', 'out', 'u'], sig: [24, 22, 's', 'in', 'r'] } },
    cv: { sym: 'cv', tag: 'LV-101', name: 'Control valve', note: 'Throttles flow on a signal', ports: { in: [-28, 0, 'p', 'in', 'l'], out: [28, 0, 'p', 'out', 'r'], sig: [0, -40, 's', 'in', 'u'] } },
    lic: { sym: 'bubble', letters: 'LIC', loop: '101', tag: 'LIC-101', name: 'Level controller', note: 'Transmitter + PID controller', badge: c => c && c.lah != null ? 'LAH' : '', ports: { pv: [-22, 0, 's', 'in', 'l'], op: [22, 0, 's', 'out', 'r'] } },
    lshh: { sym: 'bubble', letters: 'LSHH', loop: '101', tag: 'LSHH-101', name: 'High-high level trip', note: 'Independent switch, stops the pump', ports: { pv: [-22, 0, 's', 'in', 'l'], trip: [22, 0, 's', 'out', 'r'] } },
    psv: { sym: 'psv', tag: 'PSV-101', name: 'Relief valve', note: 'Opens above its set pressure', ports: { in: [0, 26, 'p', 'in', 'd'], out: [26, 0, 'p', 'out', 'r'] } },
  },
  fixed: {
    sump: { tag: 'S-100', ports: { out: [170, 432, 'p', 'out', 'r'], ret: [70, 392, 'p', 'in', 'u'] } },
    tank: { tag: 'T-101', ports: { in: [790, 132, 'p', 'in', 'u'], lt: [758, 330, 's', 'out', 'l'] } },
  },
  allowed: ['sump.out>pump.in', 'sump.out>cv.in', 'pump.out>cv.in', 'pump.out>tank.in', 'cv.out>tank.in', 'cv.out>pump.in',
    'pump.out>psv.in', 'psv.out>sump.ret', 'tank.lt>lic.pv', 'tank.lt>lshh.pv', 'lic.op>cv.sig', 'lic.op>pump.sig', 'lshh.trip>pump.sig'],
  multiIn: { 'sump.ret': 1, 'pump.sig': 1 }, multiOut: { 'tank.lt': 1, 'pump.out': 1 },
  defCfg: {
    pump: () => ({ Q: 45, H: 15, minflow: false }), cv: () => ({ kv: 60, fail: 'FC' }),
    lic: () => ({ sp: 3.0, tuning: 'medium', kc: 8, ti: 2, action: 'reverse', lah: 3.3 }),
    lshh: () => ({ set: 3.45 }), psv: () => ({ set: 3.5, orifice: 'auto' }),
  },
  defPos: { pump: [270, 432], cv: [520, 300], lic: [600, 200], lshh: [640, 420], psv: [270, 300] },
  fixedArt(live) {
    const L = live ? live.L : 0, ly = 460 - Math.min(L, 3.6) / 3.6 * 320, spY = 460 - 3.0 / 3.6 * 320, ofY = 460 - 3.5 / 3.6 * 320;
    return `<path d="M30 400V470H170V400" class="sym" style="fill:none"/><rect x="32" y="415" width="136" height="53" fill="var(--waterf)"/><path d="M32 415H168" stroke="var(--water)" stroke-width="2"/>
    <text class="tag" x="40" y="495">S-100 Supply sump</text><text class="small" x="40" y="511">Water, 20 °C, at grade</text>
    <rect x="770" y="140" width="160" height="320" class="sym"/><path d="M770 140L850 120L930 140" class="sym" style="fill:var(--paper)"/>
    <rect x="772" y="${ly}" width="156" height="${Math.max(0, 459 - ly)}" fill="var(--waterf)"/><path d="M772 ${ly}H928" stroke="var(--water)" stroke-width="2"/>
    <path d="M928 ${spY}H940" stroke="var(--mute)"/><text class="small" x="944" y="${spY + 4}">SP</text>
    <path d="M930 ${ofY}H962V540" class="pl" marker-end="url(#ar)"/><text class="small" x="936" y="${ofY - 6}">Overflow</text><text class="small" x="924" y="555">To drain</text>
    <path d="M850 120V96H866V104" class="pl"/><text class="small" x="872" y="106">Vent</text>
    <path d="M850 460V510H940" class="pl" marker-end="url(#ar)"/><text class="small" x="790" y="530">To users${live ? ': ' + U.Q(live.dem) : ''}</text>
    <text class="tag" x="790" y="300">T-101</text><text class="small" x="790" y="316">Atmospheric tank</text>
    <text class="tag" x="790" y="${Math.max(ly - 8, 154)}" style="fill:var(--water)">${live ? U.L(L) : ''}</text><path d="M758 330H770" class="pl"/>`;
  },
  topo(S, linked, has) {
    const from = (id, port) => S.edges.filter(e => e.from[0] === id && e.from[1] === port);
    const walk = (id, port, seen) => {
      for (const e of from(id, port)) {
        const [tid, tp] = e.to;
        if (tid === 'tank' && tp === 'in') return [...seen];
        if ((tid === 'pump' || tid === 'cv') && tp === 'in' && !seen.includes(tid)) { const r = walk(tid, 'out', [...seen, tid]); if (r) return r; }
      }
      return null;
    };
    const order = walk('sump', 'out', []);
    return {
      pathOK: !!order, order: order || [], cvOnPath: !!order && order.includes('cv'),
      licMeasured: has('lic') && linked('tank', 'lt', 'lic', 'pv'),
      licTarget: !has('lic') ? null : linked('lic', 'op', 'cv', 'sig') && has('cv') ? 'cv' : linked('lic', 'op', 'pump', 'sig') && has('pump') ? 'pump' : null,
      lshhMeasured: has('lshh') && linked('tank', 'lt', 'lshh', 'pv'),
      lshhTarget: has('lshh') && has('pump') && linked('lshh', 'trip', 'pump', 'sig') ? 'pump' : null,
      psvOnDischarge: has('psv') && has('pump') && linked('pump', 'out', 'psv', 'in'),
      psvToSump: has('psv') && linked('psv', 'out', 'sump', 'ret'),
    };
  },
  design(S, t, mode) {
    const c = k => S.items[k] && S.items[k].cfg;
    const lic = c('lic') ? { ...c('lic') } : null;
    if (lic && mode === 'student') { const tu = TUNINGS.find(x => x.id === lic.tuning) || TUNINGS[1]; lic.kc = tu.kc; lic.ti = tu.ti; lic.action = 'reverse'; }
    if (lic) { lic.kc = Math.max(0, +lic.kc || 0); lic.ti = Math.max(0, +lic.ti || 0); }
    const psv = c('psv') ? { ...c('psv') } : null;
    if (psv && mode === 'pro' && psv.orifice === 'auto') psv.orifice = 'G';
    const pump = c('pump') ? { ...c('pump'), minflow: mode === 'pro' && c('pump').minflow } : null;
    return { pump, cv: c('cv') ? { ...c('cv') } : null, lic, lshh: c('lshh') ? { ...c('lshh') } : null, psv, topo: t };
  },
  tunings: TUNINGS,
  validate, costItems, createSim, score,
  refDesign: referenceDesign,
  lifecycle: sim => lifecycle(sim),
  fields(id, c, d) {
    if (id === 'pump') {
      let h = optsH('Rated flow and head', PUMPS.map(p => optH('pair', `${p.Q}|${p.H}`, `${c.Q}|${c.H}`, `${U.Q(p.Q)} at ${U.H(p.H)}`, U.W(motorKW(p)), 'pair')).join(''));
      h += `<p class="muted">Shutoff pressure ${U.P(shutoffBar(c))}. Motor ${U.W(motorKW(c))}.</p>` + curveSvg([c], 3.6 + 0, (d.cv ? 10.2 / (d.cv.kv * d.cv.kv) : 0) + 0.00405);
      if (mode === 'pro') h += chkH('minflow', 'Minimum flow recirculation line', c.minflow, money(16000));
      return h;
    }
    if (id === 'cv') return optsH('Valve size (Kv)', KVS.map(k => optH('kv', k, c.kv, `Kv ${k}`, `${U.Q(k)} at 1 bar drop`, 'n')).join('')) + optsH('Fail position on loss of air or signal', optH('fail', 'FC', c.fail, 'Fail closed (FC)') + optH('fail', 'FO', c.fail, 'Fail open (FO)')) + '<p class="muted">Equal percentage trim.</p>';
    if (id === 'lic') {
      let h = selH('sp', 'Setpoint', [2.9, 2.95, 3.0, 3.05, 3.1].map(v => [v, U.L(v)]), c.sp);
      if (mode === 'student') h += optsH('Tuning', TUNINGS.map(tu => optH('tuning', tu.id, c.tuning, tu.name, `Kc ${tu.kc}${tu.ti ? ', Ti ' + tu.ti + ' min' : ''}`, 'tuning')).join(''));
      else h += `<div class="row">${numH('kc', 'Gain Kc (%/%)', c.kc, 0.5)}${numH('ti', 'Reset Ti (min, 0 = off)', c.ti, 0.1)}</div>` + optsH('Action', optH('action', 'reverse', c.action, 'Reverse', 'output falls as level rises') + optH('action', 'direct', c.action, 'Direct', 'output rises with level'));
      return h + selH('lah', 'High level alarm (LAH)', [3.15, 3.2, 3.25, 3.3, 3.35, 3.4, 3.45].map(v => [v, U.L(v)]), c.lah, 'nn', 'None');
    }
    if (id === 'lshh') return selH('set', 'Trip point', [3.2, 3.25, 3.3, 3.35, 3.4, 3.45, 3.5].map(v => [v, U.L(v)]), c.set) + '<p class="muted">Uses its own level sensor, separate from LT-101. When it trips, it stops P-101.</p>';
    if (id === 'psv') {
      const pp = d.pump || PUMPS[1];
      return selH('set', 'Set pressure', PSV_SETS.map(v => [v, U.P(v)]), c.set) + optsH('Orifice', (mode === 'student' ? optH('orifice', 'auto', c.orifice, 'Auto-size for this pump', autoOrifice(pp, c.set)) : '') + ORIFICES.map(o => optH('orifice', o.l, c.orifice, `${o.l}: ${U.A(o.a)}`, U.Q(liqRelief(o.a, c.set * 1.1)))).join('')) +
        `<p class="muted">Flow shown is capacity at 110% of set pressure.${mode === 'pro' ? ' The pump would push ' + U.Q(Math.sqrt(Math.max(0, (1.2 * pp.H - barToHead(c.set * 1.1)) / (0.2 * pp.H / pp.Q / pp.Q)))) + ' at that pressure.' : ''}</p>`;
    }
    return '';
  },
  refLayout(pro) {
    const S = { items: {
      pump: { x: 270, y: 432, cfg: { Q: 45, H: 15, minflow: pro } }, cv: { x: 520, y: 300, cfg: { kv: 60, fail: 'FC' } },
      lic: { x: 600, y: 200, cfg: { sp: 3.0, tuning: 'medium', kc: 8, ti: 2, action: 'reverse', lah: 3.3 } } },
    edges: [{ from: ['sump', 'out'], to: ['pump', 'in'], kind: 'p' }, { from: ['pump', 'out'], to: ['cv', 'in'], kind: 'p' }, { from: ['cv', 'out'], to: ['tank', 'in'], kind: 'p' },
      { from: ['tank', 'lt'], to: ['lic', 'pv'], kind: 's' }, { from: ['lic', 'op'], to: ['cv', 'sig'], kind: 's' }] };
    if (pro) { S.items.lshh = { x: 640, y: 420, cfg: { set: 3.42 } }; S.edges.push({ from: ['tank', 'lt'], to: ['lshh', 'pv'], kind: 's' }, { from: ['lshh', 'trip'], to: ['pump', 'sig'], kind: 's' }); }
    return S;
  },
  live(sim) {
    const st = sim.st, d = sim.design;
    return { L: st.level, dem: st.demand, flowing: e => (e.to[0] === 'psv' || e.from[0] === 'psv') ? st.Qr > 0.05 : st.Qm > 0.3, sym: {
      pump: { run: st.Qp > 0.2 && !st.tripped, note: d.topo.licTarget === 'pump' ? 'VFD' : '', trip: st.tripped },
      cv: { x: st.x }, lic: { alarm: st.lahOn }, lshh: { trip: st.tripped }, psv: { relief: st.Qr > 0.05 } } };
  },
  readouts: st => [['Level', tok('L', st.level.toFixed(2))], ['Feed', tok('Q', st.Qm.toFixed(1))], ['Discharge', tok('P', st.Pd.toFixed(2))], ['Power', tok('W', st.kw.toFixed(1))]],
  trends: [
    { label: 'Tank level (band = spec)', u: 'L', vmax: 3.6, band: [2.85, 3.15], series: [['L', '--water']] },
    { label: 'Feed flow (solid) and demand (dashed)', u: 'Q', vmax: 80, series: [['Qm', '--water'], ['dem', '--warn', [5, 4]]] },
  ],
  hints(S, t) {
    const I = S.items;
    return [
      [!!I.pump && S.edges.some(e => e.from[0] === 'sump' && e.to[0] === 'pump'), 'Place a pump and connect the sump outlet to its suction (in)'],
      [t.pathOK, 'Connect onward to the tank inlet, with the control valve on the pump discharge'],
      [t.licMeasured && t.licTarget === 'cv', 'Place LIC-101. Connect the tank level tap to it, and its output to the valve signal'],
      [!!I.pump && !!I.cv, 'Click each item to choose its size'],
      [!!(I.lic && I.lic.cfg.lah != null), 'Think about safety: an alarm, and does the pump need a relief valve?'],
    ];
  },
  debrief(sim) {
    const pro = sim.mode === 'pro';
    return `<p>Pick the pump from the system curve. The tank inlet is ${tok('L', 3.6)} up and the 80 mm line loses several metres more at full flow, so a ${tok('Q', 45)} pump at ${tok('H', 15)} covers the ${tok('Q', 34)} peak with margin to fill quickly. A ${tok('H', 35)} pump wastes power and its shutoff pressure exceeds the line rating, which then forces a relief valve. Too small a pump runs off the end of its curve and cavitates.</p>
    <p>Put a Kv 60 control valve on the pump discharge, never the suction, and make it fail closed so a lost signal can't overfill the tank. Use PI control: proportional-only control leaves an offset, and very high gain just wears the valve. Add a high level alarm so the operator can act first.${pro ? ' Then add an independent high-high trip that stops the pump, because the alarm and the controller share one transmitter, and one failure defeats both. Minimum flow recirculation protects the pump when users shut off and the valve closes. A variable speed drive in place of the valve is a good alternative that saves power.' : ''}</p>
    <p class="muted">Open tanks use a vent and an overflow, not a relief valve. A PSV belongs where a pump or other source can push pressure above a line’s rating.</p>`;
  },
};
LEVELS.push(L1UI);
