// Gráficos SVG ligeros: donut (composición), línea (evolución) y barras (flujo mensual).
// Siguen las reglas de dataviz: marcas finas, 2px de separación, tooltip al pasar/tocar, vista en tabla.

const NS = 'http://www.w3.org/2000/svg';
const tip = () => document.getElementById('tooltip');

export function showTip(html, x, y) {
  const t = tip();
  t.innerHTML = html;
  t.hidden = false;
  const r = t.getBoundingClientRect();
  let left = x + 14, top = y - r.height - 12;
  if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
  if (top < 8) top = y + 16;
  t.style.left = `${Math.max(8, left)}px`;
  t.style.top = `${top}px`;
}
export function hideTip() { tip().hidden = true; }
document.addEventListener('scroll', hideTip, { passive: true });
document.addEventListener('touchstart', e => { if (!e.target.closest('.chart')) hideTip(); }, { passive: true });

const point = e => (e.touches && e.touches[0]) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : { x: e.clientX, y: e.clientY };

/** Donut: items [{label, value, color}] */
export function donut(el, items, { fmt, center = '' } = {}) {
  const size = 200, r = 84, w = 26, cx = size / 2, cy = size / 2;
  const total = items.reduce((a, b) => a + b.value, 0);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Composición del patrimonio');
  if (!total) { el.replaceChildren(svg); return; }
  let a0 = -Math.PI / 2;
  const gap = items.length > 1 ? 2 / r : 0; // 2px de separación en el arco
  items.forEach(it => {
    const frac = it.value / total;
    const a1 = a0 + frac * Math.PI * 2;
    const s = a0 + gap / 2, e = Math.max(s + 0.001, a1 - gap / 2);
    const large = e - s > Math.PI ? 1 : 0;
    const p = document.createElementNS(NS, 'path');
    const x0 = cx + r * Math.cos(s), y0 = cy + r * Math.sin(s);
    const x1 = cx + r * Math.cos(e), y1 = cy + r * Math.sin(e);
    p.setAttribute('d', frac >= 0.9999
      ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}`
      : `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', it.color);
    p.setAttribute('stroke-width', w);
    p.style.cursor = 'pointer';
    const html = `<div class="tt-h">${it.label}</div><div class="tt-r"><span>${fmt(it.value)}</span><b>${(frac * 100).toFixed(1)}%</b></div>`;
    const on = ev => { p.setAttribute('stroke-width', w + 6); const pt = point(ev); showTip(html, pt.x, pt.y); };
    const off = () => { p.setAttribute('stroke-width', w); hideTip(); };
    p.addEventListener('pointerenter', on); p.addEventListener('pointermove', on);
    p.addEventListener('pointerleave', off);
    p.addEventListener('touchstart', on, { passive: true });
    svg.appendChild(p);
    a0 = a1;
  });
  if (center) {
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', cx); t.setAttribute('y', cy + 5); t.setAttribute('text-anchor', 'middle');
    t.setAttribute('style', 'font-size:15px;font-weight:700;fill:var(--text)');
    t.textContent = center;
    svg.appendChild(t);
  }
  el.replaceChildren(svg);
}

function niceTicks(min, max, n = 4) {
  if (min === max) { max = min + 1; }
  const span = max - min;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return ticks;
}

/** Línea con crosshair. points [{label, value}] */
export function lineChart(el, points, { fmt, fmtAxis, color = 'var(--s1)', height = 180, zeroBase = false } = {}) {
  const W = 340, H = height, padL = 46, padR = 10, padT = 10, padB = 24;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Evolución');
  if (points.length < 2) {
    el.innerHTML = `<div class="empty small">Se necesitan al menos 2 meses de histórico. La app guarda una foto de tu patrimonio cada mes que la abras.</div>`;
    return;
  }
  const vals = points.map(p => p.value);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (zeroBase) min = Math.min(0, min);
  const pad = (max - min) * 0.1 || Math.abs(max) * 0.05 || 1;
  const ticks = niceTicks(zeroBase ? min : min - pad, max + pad);
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const x = i => padL + (i / (points.length - 1)) * (W - padL - padR);
  const y = v => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
  let g = '';
  ticks.forEach(t => {
    g += `<line class="gridline" x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"/>`;
    g += `<text x="${padL - 6}" y="${y(t) + 3.5}" text-anchor="end">${fmtAxis(t)}</text>`;
  });
  const step = Math.ceil(points.length / 6);
  points.forEach((p, i) => {
    if (i % step === 0 || i === points.length - 1) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${p.label}</text>`;
  });
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${d} L${x(points.length - 1)},${y(yMin)} L${x(0)},${y(yMin)} Z`;
  svg.innerHTML = `${g}
    <path d="${area}" fill="${color}" opacity=".10"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <line class="xh" y1="${padT}" y2="${H - padB}" stroke="var(--text-3)" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>
    <circle class="dot" r="4.5" fill="${color}" stroke="var(--card)" stroke-width="2" visibility="hidden"/>
    <circle cx="${x(points.length - 1)}" cy="${y(vals[vals.length - 1])}" r="4" fill="${color}" stroke="var(--card)" stroke-width="2"/>
    <rect class="hit" x="${padL}" y="0" width="${W - padL - padR}" height="${H}" fill="transparent"/>`;
  const xh = svg.querySelector('.xh'), dot = svg.querySelector('.dot'), hit = svg.querySelector('.hit');
  const move = ev => {
    const pt = point(ev);
    const rect = svg.getBoundingClientRect();
    const sx = (pt.x - rect.left) * (W / rect.width);
    const i = Math.max(0, Math.min(points.length - 1, Math.round((sx - padL) / (W - padL - padR) * (points.length - 1))));
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(points[i].value)); dot.setAttribute('visibility', 'visible');
    const prev = i ? points[i].value - points[i - 1].value : null;
    showTip(`<div class="tt-h">${points[i].full || points[i].label}</div><div class="tt-r"><b>${fmt(points[i].value)}</b></div>${prev !== null ? `<div class="tt-r small muted"><span>vs mes ant.</span><span>${prev >= 0 ? '+' : ''}${fmt(prev)}</span></div>` : ''}`, pt.x, pt.y);
  };
  const leave = () => { xh.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip(); };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', leave);
  hit.addEventListener('touchmove', move, { passive: true });
  el.replaceChildren(svg);
}

/** Barras divergentes (neto mensual): bars [{label, value, full, detail}] */
export function barChart(el, bars, { fmt, fmtAxis, height = 170 } = {}) {
  const W = 340, H = height, padL = 44, padR = 6, padT = 10, padB = 22;
  const vals = bars.map(b => b.value);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals, 1));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const y = v => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
  const slot = (W - padL - padR) / bars.length;
  const bw = Math.max(4, Math.min(22, slot - 2)); // ≥2px de separación
  let g = '';
  ticks.forEach(t => {
    g += `<line class="${t === 0 ? 'baseline' : 'gridline'}" x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}"/>`;
    g += `<text x="${padL - 6}" y="${y(t) + 3.5}" text-anchor="end">${fmtAxis(t)}</text>`;
  });
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Flujo neto mensual');
  svg.innerHTML = g;
  bars.forEach((b, i) => {
    const cx = padL + slot * i + slot / 2;
    const top = y(Math.max(0, b.value)), bot = y(Math.min(0, b.value));
    const h = Math.max(b.value === 0 ? 0 : 1.5, bot - top);
    const r = Math.min(4, bw / 2, h);
    const pos = b.value >= 0;
    // extremo redondeado (4px) en el lado de datos, recto en la línea base
    const x0 = cx - bw / 2, x1 = cx + bw / 2;
    const d = pos
      ? `M${x0},${top + h} L${x0},${top + r} Q${x0},${top} ${x0 + r},${top} L${x1 - r},${top} Q${x1},${top} ${x1},${top + r} L${x1},${top + h} Z`
      : `M${x0},${top} L${x1},${top} L${x1},${top + h - r} Q${x1},${top + h} ${x1 - r},${top + h} L${x0 + r},${top + h} Q${x0},${top + h} ${x0},${top + h - r} Z`;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', b.future ? 'var(--grid)' : (pos ? 'var(--pos)' : 'var(--neg)'));
    svg.appendChild(path);
    const lbl = document.createElementNS(NS, 'text');
    lbl.setAttribute('x', cx); lbl.setAttribute('y', H - 6); lbl.setAttribute('text-anchor', 'middle');
    lbl.textContent = b.label;
    svg.appendChild(lbl);
    const hit = document.createElementNS(NS, 'rect');
    hit.setAttribute('x', padL + slot * i); hit.setAttribute('y', 0);
    hit.setAttribute('width', slot); hit.setAttribute('height', H); hit.setAttribute('fill', 'transparent');
    const on = ev => { path.setAttribute('opacity', '.75'); const pt = point(ev); showTip(`<div class="tt-h">${b.full}</div>${b.detail || ''}<div class="tt-r"><span>Neto</span><b>${fmt(b.value)}</b></div>`, pt.x, pt.y); };
    const off = () => { path.removeAttribute('opacity'); hideTip(); };
    hit.addEventListener('pointerenter', on); hit.addEventListener('pointermove', on);
    hit.addEventListener('pointerleave', off);
    hit.addEventListener('touchstart', on, { passive: true });
    svg.appendChild(hit);
  });
  el.replaceChildren(svg);
}
