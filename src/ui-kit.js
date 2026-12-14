// ===== Shared UI helpers: units, text, symbols =====
let units = 'si', mode = 'student';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const U = {
  L: v => units === 'si' ? `${(+v).toFixed(2)} m` : `${(v * 3.2808).toFixed(2)} ft`,
  H: v => units === 'si' ? `${(+v).toFixed(0)} m` : `${(v * 3.2808).toFixed(0)} ft`,
  Q: v => units === 'si' ? `${(+v).toFixed(v < 10 ? 1 : 0)} m³/h` : `${(v * 4.4029).toFixed(0)} gpm`,
  P: v => units === 'si' ? `${(+v).toFixed(2)} barg` : `${(v * 14.504).toFixed(1)} psig`,
  W: v => units === 'si' ? `${(+v).toFixed(1)} kW` : `${(v * 1.341).toFixed(1)} hp`,
  A: v => units === 'si' ? `${(+v).toFixed(2)} cm²` : `${(v * 0.155).toFixed(3)} in²`,
  T: v => units === 'si' ? `${(+v).toFixed(0)} °C` : `${(v * 1.8 + 32).toFixed(0)} °F`,
  D: v => units === 'si' ? `${(+v).toFixed(0)} K` : `${(v * 1.8).toFixed(0)} °F`,
  M: v => units === 'si' ? `${(+v).toFixed(0)} kg/h` : `${(v * 2.2046).toFixed(0)} lb/h`,
  S: v => units === 'si' ? `${(+v).toFixed(0)} m²` : `${(v * 10.764).toFixed(0)} ft²`,
  V: v => units === 'si' ? `${(+v).toFixed(1)} m³` : `${(v * 264.17).toFixed(0)} gal`,
  C: v => `${(+v).toFixed(0)} cSt`,
};
const fmtText = s => esc(s).replace(/⟨([A-Z]):([\d.\-]+)⟩/g, (_, k, v) => U[k] ? U[k](parseFloat(v)) : v);
const tok = (k, v) => `⟨${k}:${v}⟩`;
const money = v => '$' + Math.round(v).toLocaleString('en-US');

// inspector field helpers: data-k = config key, data-t = parse type
function optH(key, val, cur, label, extra, t = 's') {
  const on = String(val) === String(cur);
  return `<label class="opt ${on ? 'on' : ''}"><input type="radio" name="${key}" data-k="${key}" data-t="${t}" value="${esc(val)}" ${on ? 'checked' : ''}><span>${label}</span><span class="muted">${extra || ''}</span></label>`;
}
const optsH = (label, inner) => `<label>${label}</label><div class="opts">${inner}</div>`;
function selH(key, label, list, cur, t = 'n', none) {
  return `<label for="f-${key}">${label}</label><select id="f-${key}" data-k="${key}" data-t="${t}">${none ? `<option value="">${none}</option>` : ''}${list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
}
const numH = (key, label, cur, step) => `<div><label for="f-${key}">${label}</label><input id="f-${key}" type="number" min="0" step="${step}" data-k="${key}" data-t="n" value="${esc(cur)}"></div>`;
const chkH = (key, label, cur, extra) => `<label class="opt ${cur ? 'on' : ''}"><input type="checkbox" data-k="${key}" data-t="b" ${cur ? 'checked' : ''}><span>${label}</span><span class="muted">${extra || ''}</span></label>`;

// ---------- P&ID symbols ----------
function sym(def, it, live) {
  const x = it.x, y = it.y, tag = def.tag, s = def.sym;
  if (s === 'pump' || s === 'pdp') {
    const spin = live && live.run ? ' spin' : '';
    const body = s === 'pump'
      ? `<circle class="sym" cx="${x}" cy="${y}" r="24"/><path class="sym" d="M${x - 24} ${y}L${x} ${y - 24}" style="fill:none"/><g class="${spin}"><path d="M${x - 10} ${y}L${x + 10} ${y}M${x} ${y - 10}L${x} ${y + 10}" stroke="var(--line)" stroke-width="2"/></g>`
      : `<circle class="sym" cx="${x}" cy="${y}" r="24"/><g class="${spin}"><circle cx="${x - 7}" cy="${y}" r="7" fill="none" stroke="var(--line)" stroke-width="2"/><circle cx="${x + 7}" cy="${y}" r="7" fill="none" stroke="var(--line)" stroke-width="2"/></g>`;
    return `${body}<path d="M${x - 14} ${y + 26}L${x - 20} ${y + 36}H${x + 20}L${x + 14} ${y + 26}" class="sym"/>
    <text class="tag" x="${x - 30}" y="${y + 54}">${tag}</text>${live && live.note ? `<text class="small" x="${x + 26}" y="${y + 54}">${esc(live.note)}</text>` : it.cfg && it.cfg.mode ? `<text class="small" x="${x + 26}" y="${y + 54}">${it.cfg.mode === 'standby' ? 'standby' : ''}</text>` : ''}${live && live.trip ? `<text class="alarm" x="${x - 30}" y="${y - 32}">${live.trip === true ? 'TRIPPED' : esc(live.trip)}</text>` : ''}`;
  }
  if (s === 'cv' || s === 'hv') {
    const op = live && live.x != null ? live.x : 1, f = `rgba(42,125,225,${0.15 + 0.6 * op})`;
    const act = s === 'cv' ? `<path class="sym" d="M${x} ${y}V${y - 26}" style="fill:none"/><path class="sym" d="M${x - 15} ${y - 26}A15 12 0 0 1 ${x + 15} ${y - 26}Z"/><text class="small" x="${x + 18}" y="${y - 30}">${it.cfg && it.cfg.fail || ''}</text>` : `<path d="M${x} ${y}V${y - 18}M${x - 9} ${y - 18}H${x + 9}" stroke="var(--line)" stroke-width="2"/>`;
    return `<path class="sym" d="M${x - 20} ${y - 13}L${x + 20} ${y + 13}V${y - 13}L${x - 20} ${y + 13}Z" style="fill:${live && live.x != null ? f : 'var(--paper)'}"/>${act}
    <text class="tag" x="${x - 26}" y="${y + 32}">${tag}</text>${live && live.x != null && s === 'cv' ? `<text class="small" x="${x - 26}" y="${y + 46}">${Math.round(op * 100)}% open</text>` : ''}${live && live.note ? `<text class="alarm" x="${x - 26}" y="${y + 60}">${esc(live.note)}</text>` : ''}`;
  }
  if (s === 'chk') {
    return `<path class="sym" d="M${x - 18} ${y - 12}L${x + 18} ${y + 12}V${y - 12}L${x - 18} ${y + 12}Z"/><path d="M${x - 8} ${y - 20}L${x + 8} ${y - 20}" stroke="var(--line)" stroke-width="2" marker-end="url(#ar)"/><text class="tag" x="${x - 24}" y="${y + 30}">${tag}</text>`;
  }
  if (s === 'ft') {
    return `<path d="M${x - 4} ${y - 16}V${y + 16}M${x + 4} ${y - 16}V${y + 16}" stroke="var(--line)" stroke-width="2.5"/><path d="M${x - 26} ${y}H${x + 26}" class="pl"/><circle class="sym" cx="${x}" cy="${y - 38}" r="15"/><text x="${x}" y="${y - 34}" text-anchor="middle" style="font-size:10.5px;font-weight:600">FT</text><path d="M${x} ${y - 16}V${y - 23}" stroke="var(--line)" stroke-width="1.4" stroke-dasharray="3 3"/><text class="tag" x="${x - 24}" y="${y + 32}">${tag}</text>${live && live.v != null ? `<text class="small" x="${x - 24}" y="${y + 46}">${fmtText(live.v)}</text>` : ''}`;
  }
  if (s === 'bubble') {
    const al = live && live.alarm;
    return `<circle class="sym" cx="${x}" cy="${y}" r="21"/><path d="M${x - 21} ${y}H${x + 21}" stroke="var(--line)" stroke-width="1.5"/>
    <text x="${x}" y="${y - 5}" text-anchor="middle" style="font-size:${def.letters.length > 3 ? 10.5 : 12}px;font-weight:600">${def.letters}</text><text x="${x}" y="${y + 14}" text-anchor="middle" style="font-size:11px">${def.loop}</text>
    ${def.badge && def.badge(it.cfg) ? `<text class="${al ? 'alarm' : 'small'}" x="${x + 24}" y="${y - 18}">${def.badge(it.cfg)}</text>` : ''}${live && live.trip ? `<text class="alarm" x="${x - 20}" y="${y - 28}">TRIP</text>` : ''}${live && live.v != null ? `<text class="small" x="${x - 22}" y="${y + 36}">${fmtText(live.v)}</text>` : ''}`;
  }
  if (s === 'psv') {
    const lift = live && live.relief;
    return `<path class="sym" d="M${x - 12} ${y + 24}L${x} ${y}L${x + 12} ${y + 24}Z"/><path class="sym" d="M${x + 24} ${y - 12}L${x} ${y}L${x + 24} ${y + 12}Z"/><path d="M${x} ${y}V${y - 26}M${x - 7} ${y - 8}L${x + 7} ${y - 12}L${x - 7} ${y - 16}L${x + 7} ${y - 20}" stroke="var(--line)" stroke-width="1.6" fill="none"/>
    <text class="tag" x="${x - 44}" y="${y - 30}">${tag}</text>${lift ? `<text class="alarm" x="${x + 30}" y="${y - 14}">LIFTING</text>` : `<text class="small" x="${x + 30}" y="${y - 14}">${it.cfg ? U.P(it.cfg.set) : ''}</text>`}`;
  }
  if (s === 'hx') {
    return `<rect class="sym" x="${x - 70}" y="${y - 26}" width="140" height="52" rx="26"/><path d="M${x - 56} ${y}L${x - 40} ${y - 12}L${x - 24} ${y + 12}L${x - 8} ${y - 12}L${x + 8} ${y + 12}L${x + 24} ${y - 12}L${x + 40} ${y + 12}L${x + 56} ${y}" fill="none" stroke="var(--line)" stroke-width="2"/>
    <text class="tag" x="${x - 30}" y="${y + 46}">${tag}</text>${it.cfg ? `<text class="small" x="${x + 6}" y="${y + 46}">${U.S(it.cfg.area)}</text>` : ''}${live && live.note ? `<text class="alarm" x="${x - 30}" y="${y - 34}">${esc(live.note)}</text>` : ''}`;
  }
  if (s === 'trap') {
    return `<rect class="sym" x="${x - 14}" y="${y - 14}" width="28" height="28"/><text x="${x}" y="${y + 5}" text-anchor="middle" style="font-size:13px;font-weight:700">T</text><text class="tag" x="${x + 20}" y="${y + 4}">${tag}</text>`;
  }
  return '';
}

function iconFor(def) {
  const fake = { x: def.sym === 'hx' ? 22 : 22, y: 22, cfg: null };
  const inner = sym(def, fake, null).replace(/<text[\s\S]*?<\/text>/g, '');
  const vb = def.sym === 'hx' ? '-52 -10 148 64' : def.sym === 'ft' ? '-8 -26 60 70' : '-6 -14 56 66';
  return `<svg width="44" height="44" viewBox="${vb}" aria-hidden="true">${inner}</svg>`;
}

// pump curve(s) vs system curve, as an inline SVG string
function curveSvg(pumps, stat, kSys, caption) {
  const qmax = 100, hmax = 50, X = q => 34 + q / qmax * 256, Y = h => 150 - h / hmax * 140;
  const comb = q => { // parallel pumps: head where sum of flows = q
    let lo = 0, hi = 80; for (let i = 0; i < 40; i++) { const h = (lo + hi) / 2; const Q = pumps.reduce((a, p) => a + Math.sqrt(Math.max(0, (1.2 * p.H - h) / (0.2 * p.H / p.Q / p.Q))), 0); if (Q > q) lo = h; else hi = h; } return (lo + hi) / 2;
  };
  let pc = '', sc = '';
  for (let q = 0; q <= qmax; q += 2) {
    const h = pumps.length > 1 ? comb(q) : 1.2 * pumps[0].H - 0.2 * pumps[0].H / (pumps[0].Q * pumps[0].Q) * q * q;
    if (h > 0.2) pc += (pc ? 'L' : 'M') + X(q).toFixed(1) + ' ' + Y(Math.min(hmax, h)).toFixed(1);
    const s = stat + kSys * q * q; if (s < hmax) sc += (sc ? 'L' : 'M') + X(q).toFixed(1) + ' ' + Y(s).toFixed(1);
  }
  let ax = '';
  for (let q = 0; q <= qmax; q += 25) ax += `<text class="small" x="${X(q)}" y="166" text-anchor="middle">${units === 'si' ? q : Math.round(q * 4.4029)}</text>`;
  for (let h = 0; h <= hmax; h += 25) ax += `<text class="small" x="28" y="${Y(h) + 4}" text-anchor="end">${units === 'si' ? h : Math.round(h * 3.28)}</text><path d="M34 ${Y(h)}H290" stroke="var(--grid)"/>`;
  return `<svg class="curve" viewBox="0 0 300 170" role="img" aria-label="Pump curve against system curve">${ax}<path d="${sc}" fill="none" stroke="var(--mute)" stroke-width="1.5" stroke-dasharray="5 4"/><path d="${pc}" fill="none" stroke="var(--water)" stroke-width="2.5"/><text class="small" x="290" y="12" text-anchor="end">head ${units === 'si' ? 'm' : 'ft'} vs flow ${units === 'si' ? 'm³/h' : 'gpm'}</text></svg><p class="muted" style="font-size:12.5px">${caption || 'Pump curve (solid) against the system curve with the valve fully open (dashed). They cross at the most flow you can get.'}</p>`;
}
const UNUM = { L: v => units === 'si' ? v : v * 3.2808, Q: v => units === 'si' ? v : v * 4.4029, P: v => units === 'si' ? v : v * 14.504, T: v => units === 'si' ? v : v * 1.8 + 32 };
const tokFill = html => html.replace(/⟨([A-Z]):([\d.\-]+)⟩/g, (_, k, v) => U[k] ? esc(U[k](parseFloat(v))) : v);
