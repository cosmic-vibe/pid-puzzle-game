// ===== Generic game UI: editor, run loop, results =====
{
const $ = id => document.getElementById(id);
try { units = localStorage.getItem('pp-units') || 'si'; mode = localStorage.getItem('pp-mode') || 'student'; } catch (e) {}
let LV = LEVELS[0];
try { const id = localStorage.getItem('pp-level'); LV = LEVELS.find(l => l.id === id) || LEVELS[0]; } catch (e) {}
if (location.hash) { const h = LEVELS.find(l => '#level-' + l.num === location.hash); if (h) LV = h; }
let S, sel = null, armed = null, running = null, paused = false;
const keyOf = l => l.id === 'l1' ? 'pp-l1' : 'pp-' + l.id;
function loadS() { S = { items: {}, edges: [] }; try { const j = JSON.parse(localStorage.getItem(keyOf(LV)) || 'null'); if (j && j.items && j.edges) { S = j; for (const k of Object.keys(S.items)) if (!LV.items[k]) delete S.items[k]; S.edges = S.edges.filter(e => portDef(e.from[0], e.from[1]) && portDef(e.to[0], e.to[1])); } } catch (e) {} }
function save() { try { localStorage.setItem(keyOf(LV), JSON.stringify(S)); } catch (e) {} }
function best() { try { return JSON.parse(localStorage.getItem('pp-best') || '{}'); } catch (e) { return {}; } }
function setBest(id, m, r) { const b = best(), k = id + '-' + m; if (!b[k] || r.total > b[k].total) { b[k] = { total: r.total, stars: r.stars }; try { localStorage.setItem('pp-best', JSON.stringify(b)); } catch (e) {} } }

// ---------- geometry ----------
const DIRS = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] };
function portDef(id, port) { const o = LV.fixed[id] || (S && S.items[id] ? LV.items[id] : LV.items[id]); return o && o.ports[port]; }
function portPos(id, port) {
  if (LV.fixed[id]) { const p = LV.fixed[id].ports[port]; return [p[0], p[1]]; }
  const it = S.items[id], p = LV.items[id].ports[port];
  return [it.x + p[0], it.y + p[1]];
}
function edgePath(e) {
  const a = portPos(...e.from), b = portPos(...e.to);
  const da = DIRS[portDef(...e.from)[4]] || [1, 0], db = DIRS[portDef(...e.to)[4]] || [-1, 0];
  const a1 = [a[0] + da[0] * 16, a[1] + da[1] * 16], b1 = [b[0] + db[0] * 16, b[1] + db[1] * 16];
  const mid = da[0] !== 0 ? `H${b1[0]}V${b1[1]}` : `V${b1[1]}H${b1[0]}`;
  return `M${a[0]} ${a[1]}L${a1[0]} ${a1[1]}${mid}L${b[0]} ${b[1]}`;
}

// ---------- topology ----------
function topo() {
  const linked = (a, ap, b, bp) => S.edges.some(e => e.from[0] === a && e.from[1] === ap && e.to[0] === b && e.to[1] === bp);
  const has = id => !!S.items[id];
  return LV.topo(S, linked, has);
}
const design = () => LV.design(S, topo(), mode);

// ---------- ports ----------
const SHORT = { in: 'in', out: 'out', sig: 'signal', pv: 'measure in', op: 'output', trip: 'trip out', lt: 'level tap', ret: 'return', sp: 'setpoint in', meas: 'signal out', tin: 'tube in', tout: 'tube out', sin: 'steam in', sout: 'condensate', tt: 'temp tap' };
function portLabel(id, pn) {
  const n = { in: 'inlet', out: 'outlet', sig: 'signal input', pv: 'measurement input', op: 'controller output', trip: 'trip output', lt: 'level tap', ret: 'return', sp: 'setpoint input', meas: 'signal output', tin: 'tube inlet', tout: 'tube outlet', sin: 'shell steam inlet', sout: 'shell condensate outlet', tt: 'temperature tap' }[pn] || pn;
  return `${(LV.fixed[id] || LV.items[id]).tag} ${n}`;
}
function portsSvg() {
  const out = [];
  const all = [...Object.keys(LV.fixed).map(id => [id, LV.fixed[id].ports]), ...Object.keys(S.items).map(id => [id, LV.items[id].ports])];
  for (const [id, ports] of all) for (const pn in ports) {
    const [x, y] = portPos(id, pn), d = ports[pn];
    const isArmed = armed && armed[0] === id && armed[1] === pn;
    const hot = armed && !isArmed && canLink(armed, [id, pn]);
    const dim = armed && !isArmed && !hot;
    const dv = DIRS[d[4]] || [1, 0];
    let lx = x + dv[0] * 12, ly = y + dv[1] * 14 + 4, anchor = dv[0] > 0 ? 'start' : dv[0] < 0 ? 'end' : 'start';
    if (dv[0] === 0) { lx = x + 11; ly = y + (dv[1] < 0 ? -6 : 14); }
    out.push(`<g style="${dim ? 'opacity:.25' : ''}"><circle class="port ${d[2] === 's' ? 'sig' : ''} ${d[3] === 'out' ? 'outp' : ''} ${isArmed ? 'armed' : ''} ${hot ? 'hot' : ''}" data-port="${id}.${pn}" cx="${x}" cy="${y}" r="${hot ? 9 : 7}"><title>${esc(portLabel(id, pn))}</title></circle><text class="plbl ${d[2] === 's' ? 'sig' : ''}" x="${lx}" y="${ly}" text-anchor="${anchor}">${SHORT[pn] || pn}</text></g>`);
  }
  return out.join('');
}
function canLink(a, b) {
  const ka = `${a[0]}.${a[1]}`, kb = `${b[0]}.${b[1]}`;
  let k = null;
  if (LV.allowed.includes(`${ka}>${kb}`)) k = [a, b]; else if (LV.allowed.includes(`${kb}>${ka}`)) k = [b, a];
  if (!k) return null;
  const [f, t] = k, kf = `${f[0]}.${f[1]}`, kt = `${t[0]}.${t[1]}`;
  if (!LV.fixed[f[0]] && !S.items[f[0]]) return null;
  if (!LV.fixed[t[0]] && !S.items[t[0]]) return null;
  if (S.edges.some(e => e.from[0] === f[0] && e.from[1] === f[1] && e.to[0] === t[0] && e.to[1] === t[1])) return null;
  if (!LV.multiOut[kf] && S.edges.some(e => e.from[0] === f[0] && e.from[1] === f[1])) return null;
  if (!LV.multiIn[kt] && S.edges.some(e => e.to[0] === t[0] && e.to[1] === t[1])) return null;
  return k;
}
function connPanel(id) {
  const ports = LV.items[id].ports, rows = [];
  const targets = [...Object.keys(LV.fixed).flatMap(t => Object.keys(LV.fixed[t].ports).map(p => [t, p])), ...Object.keys(S.items).flatMap(t => Object.keys(LV.items[t].ports).map(p => [t, p]))];
  for (const pn in ports) {
    const have = S.edges.map((e, i) => [e, i]).filter(([e]) => (e.from[0] === id && e.from[1] === pn) || (e.to[0] === id && e.to[1] === pn));
    const opts = targets.filter(t => t[0] !== id && canLink([id, pn], t));
    const linked = have.map(([e, i]) => { const o = e.from[0] === id ? e.to : e.from; return `<span class="chip">${esc(portLabel(o[0], o[1]))} <button class="x" data-unlink="${i}" aria-label="Remove line">×</button></span>`; }).join('');
    const btns = opts.map(t => `<button class="cbtn" data-link="${id}.${pn}>${t[0]}.${t[1]}">+ ${esc(portLabel(t[0], t[1]))}</button>`).join('');
    rows.push(`<div class="conn"><div class="cname"><i class="dot ${ports[pn][2] === 's' ? 'sig' : ''}"></i>${SHORT[pn] || pn}</div><div>${linked}${btns || (linked ? '' : '<span class="muted">Place more items to connect this</span>')}</div></div>`);
  }
  return `<label>Connections</label>${rows.join('')}`;
}

// ---------- render ----------
const DEFS = `<defs><pattern id="gr" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--grid)"/></pattern><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--line)"/></marker></defs><rect width="1000" height="560" fill="url(#gr)"/>`;
function render(live) {
  const edges = S.edges.map((e, i) => {
    const d = edgePath(e), proc = e.kind === 'p';
    const flowing = live && proc && live.flowing && live.flowing(e);
    const toFixed = LV.fixed[e.to[0]];
    return `<g class="edge ${sel && sel.edge === i ? 'sel' : ''}" data-edge="${i}"><path class="${proc ? 'pl' : 'sl'}" d="${d}" ${proc && toFixed ? 'marker-end="url(#ar)"' : ''}/>${flowing ? `<path class="flow" d="${d}"/>` : ''}<path class="edge-hit" d="${d}"/></g>`;
  }).join('');
  const items = Object.keys(S.items).map(id => `<g class="item ${sel && sel.item === id ? 'sel' : ''}" data-item="${id}">${sym(LV.items[id], S.items[id], live && live.sym[id])}</g>`).join('');
  $('cv').innerHTML = DEFS + LV.fixedArt(live) + edges + items + (live ? '' : portsSvg());
  $('tip').textContent = live ? '' : armed ? `${portLabel(armed[0], armed[1])} selected. The ports it can join are enlarged; click one. Press Esc to cancel.` : 'Place items from the palette and drag them into position. To connect, click a port then a highlighted port, or select an item and use the + buttons in the inspector. Blue = process lines, orange = signals. Filled dots are outlets, hollow dots are inlets.';
  if (!live) { renderHints(); renderInsp(); }
}
function renderHints() {
  if (mode === 'pro') { $('hints').innerHTML = '<p class="muted">Pro mode: no hints. Read the brief and design it as you would on a real job.</p>'; return; }
  const steps = LV.hints(S, topo());
  $('hints').innerHTML = `<h2>Hints</h2><ol>${steps.map(([d, s]) => `<li class="${d ? 'done' : ''}">${s}</li>`).join('')}</ol>`;
}
function renderInsp() {
  const d = design(), items = LV.costItems(d), capex = items.reduce((a, b) => a + b.c, 0);
  const it = sel && sel.item ? S.items[sel.item] : null;
  let h;
  if (sel && sel.edge != null && S.edges[sel.edge]) {
    const e = S.edges[sel.edge];
    h = `<h2>Line</h2><p>${esc(portLabel(...e.from))} to ${esc(portLabel(...e.to))}</p><p class="muted">${e.kind === 'p' ? 'Process line' : 'Instrument signal'}</p><button id="delEdge">Delete line</button>`;
  } else if (it) {
    const def = LV.items[sel.item];
    h = `<h2>${def.tag} · ${def.name}</h2>` + LV.fields(sel.item, it.cfg, d) + connPanel(sel.item) + `<p><button id="delItem">Remove ${def.tag}</button></p>`;
  } else h = `<h2>Inspector</h2><p class="muted">Select an item on the drawing to size it and connect it. Each item lists its connection points with buttons for everything it can join.</p>`;
  h += `<div class="cost"><span>Installed capital</span><b>${money(capex)}</b></div><details><summary class="muted" style="font-size:13.5px;cursor:pointer">Cost breakdown</summary><table>${items.map(x => `<tr><td>${fmtText(x.name)}</td><td class="n">${money(x.c)}</td></tr>`).join('') || '<tr><td class="muted">Nothing placed yet</td></tr>'}</table></details>`;
  $('insp').innerHTML = h;
}
function renderPalette() {
  $('palette').innerHTML = Object.keys(LV.items).map(t => `<button data-add="${t}" ${S.items[t] || running ? 'disabled' : ''}>${iconFor(LV.items[t])}<span>${LV.items[t].name}<small>${LV.items[t].note}</small></span></button>`).join('');
}
function renderHeader() {
  $('lvTitle').textContent = `Level ${LV.num}: ${LV.title}`;
  $('lvSub').textContent = LV.concepts;
  const b = best();
  $('lvSel').innerHTML = LEVELS.map(l => { const r = b[l.id + '-' + mode]; return `<option value="${l.id}" ${l === LV ? 'selected' : ''}>Level ${l.num}: ${l.title}${r ? '  ' + '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : ''}</option>`; }).join('') + `<option value="board" ${SBX.isOpen() ? 'selected' : ''}>Open design board</option>`;
  if (SBX.isOpen()) { SBX.header(); return; }
  $('briefTitle').textContent = `Client brief: ${LV.title.toLowerCase()}`;
  $('briefBody').innerHTML = tokFill(LV.brief());
  $('proNote').textContent = mode === 'pro' ? LV.proNote : LV.studentNote;
  document.title = `Process puzzles: Level ${LV.num}`;
}

// ---------- linking ----------
function addEdge(k) { S.edges.push({ from: k[0], to: k[1], kind: portDef(k[0][0], k[0][1])[2] }); }
function clickPort(id, pn) {
  if (!armed) { armed = [id, pn]; render(); return; }
  if (armed[0] === id && armed[1] === pn) { armed = null; render(); return; }
  const k = canLink(armed, [id, pn]);
  if (k) { addEdge(k); armed = null; sel = { edge: S.edges.length - 1 }; save(); }
  else { flash(`Those two ports can't be joined. ${portDef(...armed)[2] !== portDef(id, pn)[2] ? 'Process lines and signal lines are different.' : 'Check the flow direction, or the port already has a line.'}`); armed = [id, pn]; }
  render();
}
function flash(t) { $('msg').innerHTML = `<li class="w">${esc(t)}</li>`; }

// ---------- canvas events ----------
const svg = $('cv');
function svgPt(ev) { const r = svg.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * 1000, (ev.clientY - r.top) / r.height * 560]; }
let drag = null;
svg.addEventListener('pointerdown', ev => {
  if (running) return;
  const port = ev.target.closest('[data-port]');
  if (port) { const [id, pn] = port.dataset.port.split('.'); clickPort(id, pn); return; }
  const g = ev.target.closest('[data-item]');
  if (g) { const id = g.dataset.item, [px, py] = svgPt(ev); drag = { id, dx: S.items[id].x - px, dy: S.items[id].y - py, moved: false }; try { svg.setPointerCapture(ev.pointerId); } catch (e) {} sel = { item: id }; render(); return; }
  const e = ev.target.closest('[data-edge]');
  if (e) { sel = { edge: +e.dataset.edge }; render(); return; }
  sel = null; armed = null; render();
});
svg.addEventListener('pointermove', ev => {
  if (!drag) return;
  const [px, py] = svgPt(ev), it = S.items[drag.id];
  it.x = Math.max(60, Math.min(900, Math.round((px + drag.dx) / 10) * 10)); it.y = Math.max(50, Math.min(520, Math.round((py + drag.dy) / 10) * 10));
  drag.moved = true; render();
});
svg.addEventListener('pointerup', () => { if (drag && drag.moved) save(); drag = null; });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { armed = null; if (!running) render(); }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && !running && sel && !/INPUT|SELECT/.test(document.activeElement.tagName)) { ev.preventDefault(); deleteSel(); }
});
function deleteSel() {
  if (sel.edge != null) S.edges.splice(sel.edge, 1);
  else if (sel.item) { const id = sel.item; delete S.items[id]; S.edges = S.edges.filter(e => e.from[0] !== id && e.to[0] !== id); }
  sel = null; save(); renderPalette(); render();
}
$('palette').addEventListener('click', ev => {
  const b = ev.target.closest('[data-add]'); if (!b || running) return;
  const t = b.dataset.add;
  S.items[t] = { x: LV.defPos[t][0], y: LV.defPos[t][1], cfg: LV.defCfg[t]() };
  sel = { item: t }; save(); renderPalette(); render();
});
$('insp').addEventListener('click', ev => {
  if (running) return;
  if (ev.target.id === 'delItem' || ev.target.id === 'delEdge') { deleteSel(); return; }
  const lb = ev.target.closest('[data-link]');
  if (lb) { const [a, b] = lb.dataset.link.split('>').map(x => x.split('.')); const k = canLink(a, b); if (k) { addEdge(k); save(); render(); } }
  const ub = ev.target.closest('[data-unlink]');
  if (ub) { S.edges.splice(+ub.dataset.unlink, 1); save(); render(); }
});
$('insp').addEventListener('change', ev => {
  const t = ev.target, it = sel && sel.item && S.items[sel.item]; if (!it || !t.dataset.k) return;
  const c = it.cfg, k = t.dataset.k, ty = t.dataset.t;
  if (ty === 'pair') { const [q, h] = t.value.split('|').map(Number); c.Q = q; c.H = h; }
  else if (ty === 'tuning') { c.tuning = t.value; const tu = (LV.tunings || []).find(x => x.id === t.value); if (tu) { c.kc = tu.kc; c.ti = tu.ti; } }
  else if (ty === 'b') c[k] = t.checked;
  else if (ty === 'n') c[k] = +t.value;
  else if (ty === 'nn') c[k] = t.value === '' ? null : +t.value;
  else c[k] = t.value;
  save(); render();
});

// ---------- run ----------
const refTotal = {};
function refFor(m) { const k = LV.id + m; if (!refTotal[k]) { const s = LV.createSim(LV.refDesign(m), m); let n = 0; while (!s.st.done && n++ < 20000) s.step(1); refTotal[k] = LV.lifecycle(s).total; } return refTotal[k]; }
function setRunUI(on) { $('runBtn').disabled = on; $('pauseBtn').disabled = !on; $('skipBtn').disabled = !on; $('resetBtn').disabled = !on; $('lvSel').disabled = on; renderPalette(); }
$('runBtn').addEventListener('click', () => {
  const d = design(), v = LV.validate(d);
  $('msg').innerHTML = [...v.errs.map(e => `<li class="e">${fmtText(e)}</li>`), ...v.warns.map(w => `<li class="w">${fmtText(w)}</li>`)].join('');
  if (v.errs.length) return;
  sel = null; armed = null;
  running = LV.createSim(d, mode); paused = false;
  $('log').innerHTML = ''; logN = 0;
  setRunUI(true); $('pauseBtn').textContent = 'Pause';
  last = performance.now(); requestAnimationFrame(tick);
});
$('pauseBtn').addEventListener('click', () => { paused = !paused; $('pauseBtn').textContent = paused ? 'Resume' : 'Pause'; if (!paused) { last = performance.now(); requestAnimationFrame(tick); } });
$('skipBtn').addEventListener('click', () => { if (!running) return; let n = 0; while (!running.st.done && n++ < 20000) running.step(1); finish(); });
$('resetBtn').addEventListener('click', backToDesign);
function backToDesign() { running = null; setRunUI(false); $('read').innerHTML = ''; render(); }
let last = 0, logN = 0;
function tick(now) {
  if (!running || paused || running.st.done) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const n = Math.round(dt * +$('speed').value);
  for (let i = 0; i < n && !running.st.done; i++) running.step(1);
  draw();
  if (running.st.done) finish(); else requestAnimationFrame(tick);
}
function draw() {
  const st = running.st;
  render(LV.live(running));
  const mm = Math.floor(st.t / 60), ss = Math.floor(st.t % 60);
  $('read').innerHTML = `<span>Time <b>${mm}:${String(ss).padStart(2, '0')}</b></span>` + LV.readouts(st).map(([l, v]) => `<span>${l} <b>${fmtText(v)}</b></span>`).join('');
  for (; logN < st.events.length; logN++) { const e = st.events[logN]; const li = document.createElement('li'); li.className = 'k-' + e.kind; li.innerHTML = `<time>${Math.floor(e.t / 60)}:${String(Math.floor(e.t % 60)).padStart(2, '0')}</time>${fmtText(e.text)}`; $('log').prepend(li); }
  drawTrend(st.hist);
}
function finish() {
  draw();
  const r = LV.score(running, refFor(running.mode));
  setBest(LV.id, running.mode, r); renderHeader();
  $('pauseBtn').disabled = true; $('skipBtn').disabled = true;
  showResults(r, running);
}
function drawTrend(h) {
  const c = $('trend'), w = c.clientWidth, ht = c.clientHeight, dpr = devicePixelRatio || 1;
  if (!w) return;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = ht * dpr; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, ht);
  const probe = document.createElement('i'); document.body.appendChild(probe); const cache = {};
  const col = n => cache[n] || (probe.style.color = `var(${n})`, cache[n] = getComputedStyle(probe).color);
  const tmax = Math.max(3600, h.length ? h[h.length - 1].t : 0), L = 44, R = w - 12, panes = LV.trends, ph = (ht - 18) / panes.length;
  const X = t => L + t / tmax * (R - L);
  panes.forEach((p, i) => {
    const y0 = i * ph + 6, y1 = (i + 1) * ph - 10, Y = v => y1 - Math.min(1, Math.max(0, v / p.vmax)) * (y1 - y0);
    g.strokeStyle = col('--edge'); g.lineWidth = 1; g.font = '11.5px "IBM Plex Sans", sans-serif';
    if (p.band) { g.fillStyle = col('--sel'); g.fillRect(L, Y(p.band[1]), R - L, Y(p.band[0]) - Y(p.band[1])); }
    g.fillStyle = col('--mute');
    for (let k = 0; k <= 2; k++) { const v = p.vmax * k / 2, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke(); const n = UNUM[p.u] ? UNUM[p.u](v) : v; g.fillText(n >= 10 ? n.toFixed(0) : n.toFixed(1), 2, y + 4); }
    g.fillText(p.label + ` (${(U[p.u] ? U[p.u](0) : '').replace(/^[\d.\-]+\s*/, '')})`, L + 4, y0 + 11);
    for (const [key, color, dash] of p.series) {
      g.strokeStyle = col(color); g.lineWidth = 2; g.setLineDash(dash || []); g.beginPath();
      h.forEach((q, j) => { const x = X(q.t), y = Y(q[key]); j ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke(); g.setLineDash([]);
    }
  });
  probe.remove();
  g.fillStyle = col('--mute');
  for (let t = 0; t <= tmax; t += 1200) g.fillText(`${t / 60} min`, X(t) - 14, ht - 3);
}
const ro = new ResizeObserver(() => drawTrend(running ? running.st.hist : [])); ro.observe($('trend'));

// ---------- results ----------
function showResults(r, sim) {
  const stars = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars), lc = r.lc, items = LV.costItems(sim.design);
  const bar = (n, v) => `<div class="sc">${n}<b>${v}</b><div class="m"><i style="width:${v}%"></i></div></div>`;
  const next = LEVELS.find(l => l.num === LV.num + 1);
  $('res').innerHTML = `
    <div class="total"><span class="big">${r.total}</span><span class="stars" aria-label="${r.stars} of 3 stars">${stars}</span><span class="${r.pass ? 'pass' : 'fail'}">${r.pass ? 'Level passed' : 'Level failed'}</span></div>
    ${r.fails.length ? `<p class="fail">${r.fails.map(fmtText).join(' ')}</p>` : ''}
    <div class="scores">${bar('Safety (40%)', r.S)}${bar('Performance (35%)', r.P)}${bar('Cost (25%)', r.C)}</div>
    <h3>What happened</h3><ul>${r.findings.map(f => `<li class="f-${f.k}">${fmtText(f.t)}${f.n ? ` <span class="muted">(${f.n})</span>` : ''}</li>`).join('')}</ul>
    <h3>Lifetime cost: ${money(lc.total)}</h3>
    <table><tr><td>Installed capital</td><td class="n">${money(lc.capex)}</td></tr><tr><td>Operating cost, 10 years discounted</td><td class="n">${money(lc.opexPV)}</td></tr><tr><td class="muted">Reference design lifetime cost</td><td class="n muted">${money(refFor(sim.mode))}</td></tr></table>
    <details><summary class="muted" style="cursor:pointer;margin-top:8px">Capital breakdown</summary><table>${items.map(x => `<tr><td>${fmtText(x.name)}</td><td class="n">${money(x.c)}</td></tr>`).join('')}</table></details>
    <h3>How an engineer would do it</h3>${tokFill(LV.debrief(sim))}
    <div class="acts"><button class="primary" id="again">Back to design</button><button id="loadRef">Load the reference design</button><button id="closeRes">Close and view trends</button>${r.pass && next ? `<button id="nextLv">Next: Level ${next.num}</button>` : ''}</div>`;
  $('resDlg').showModal();
}
$('res').addEventListener('click', ev => {
  const id = ev.target.id;
  if (id === 'again') { $('resDlg').close(); backToDesign(); }
  if (id === 'closeRes') $('resDlg').close();
  if (id === 'loadRef') { $('resDlg').close(); running = null; setRunUI(false); loadRef(); }
  if (id === 'nextLv') { $('resDlg').close(); running = null; setRunUI(false); switchLevel(LEVELS.find(l => l.num === LV.num + 1).id, true); }
});
function loadRef() { S = LV.refLayout(mode === 'pro'); sel = null; save(); renderPalette(); render(); $('read').innerHTML = ''; $('msg').innerHTML = '<li>Reference design loaded. Run it to compare.</li>'; }
function switchLevel(id, brief) {
  LV = LEVELS.find(l => l.id === id) || LEVELS[0];
  try { localStorage.setItem('pp-level', LV.id); } catch (e) {}
  if (history.replaceState) try { history.replaceState(null, '', '#level-' + LV.num); } catch (e) {}
  loadS(); sel = null; armed = null; $('msg').innerHTML = ''; $('read').innerHTML = ''; $('log').innerHTML = '<li class="muted">Events appear here during the run.</li>';
  renderHeader(); renderPalette(); render(); drawTrend([]);
  if (brief) $('briefDlg').showModal();
}

// ---------- header ----------
function setMode(m) { mode = m; try { localStorage.setItem('pp-mode', m); } catch (e) {} $('mStudent').setAttribute('aria-pressed', m === 'student'); $('mPro').setAttribute('aria-pressed', m === 'pro'); renderHeader(); SBX.refresh(); if (!running) render(); }
function setUnits(u) { units = u; try { localStorage.setItem('pp-units', u); } catch (e) {} $('uSI').setAttribute('aria-pressed', u === 'si'); $('uUS').setAttribute('aria-pressed', u === 'us'); renderHeader(); SBX.refresh(); if (running) draw(); else { render(); drawTrend([]); } }
$('mStudent').addEventListener('click', () => !running && setMode('student'));
$('mPro').addEventListener('click', () => !running && setMode('pro'));
$('uSI').addEventListener('click', () => setUnits('si'));
$('uUS').addEventListener('click', () => setUnits('us'));
$('lvSel').addEventListener('change', ev => { if (running) return; if (ev.target.value === 'board') { SBX.open(true); renderHeader(); return; } SBX.close(); switchLevel(ev.target.value, true); });
$('briefBtn').addEventListener('click', () => SBX.isOpen() ? SBX.brief() : $('briefDlg').showModal());
$('briefGo').addEventListener('click', () => $('briefDlg').close());
addEventListener('hashchange', () => { if (location.hash === '#board' && !SBX.isOpen() && !running) { SBX.open(true); renderHeader(); return; } const h = LEVELS.find(l => '#level-' + l.num === location.hash); if (h && (h !== LV || SBX.isOpen()) && !running) { SBX.close(); switchLevel(h.id, true); } });

loadS();
setUnits(units); setMode(mode); renderPalette(); render(); drawTrend([]);
let seen = false; try { seen = localStorage.getItem('pp-seen') === '1'; localStorage.setItem('pp-seen', '1'); } catch (e) {}
let wantBoard = location.hash === '#board'; try { if (!location.hash && localStorage.getItem('pp-level') === 'board') wantBoard = true; } catch (e) {}
if (wantBoard) { SBX.open(false); renderHeader(); }
else if (!seen) $('briefDlg').showModal();
}
