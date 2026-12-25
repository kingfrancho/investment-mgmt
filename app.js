import * as store from './store.js';
import { CATEGORIES, catById, monthKey, addMonths, uid } from './store.js';
import { donut, lineChart, barChart } from './charts.js';
import { refreshQuotes, toEur, notify, fetchFx } from './market.js';
import { propMonth, monthTotals, propYields, annualFixed, analyzeDeal, portalLinks, parseListing, typeLabel, leverStats, balanceAt, reviewInfo, dueReminders, reviewIcs, yearExpenses, EXPENSE_CATS, REVIEW_TYPES, rentAt } from './realestate.js';
import { esc, eur, eur2, money, pct, signed, compact, monthName, monthShort, timeAgo, icon, toast, openSheet, openForm, closeSheet } from './ui.js';

const S = () => store.get();
const view = document.getElementById('view');
const ui = { tab: 'global', re: 'month', st: 'portfolio', month: monthKey(), ideaFilter: 'active' };

// ======================= Cálculo de posición global =======================
// Una posición puede tener nº de acciones (valor en vivo con la cotización) o solo un valor manual en EUR
// (brókers que no muestran acciones, o activos sin cotización: GDR, ETC europeos, no cotizadas).
function holdingValue(h) {
  const q = h.noQuote ? null : S().quotes[h.ticker];
  const sh = Number(h.shares) || 0;
  const live = !!(q && sh);
  const price = q?.c ?? h.avgCost ?? 0;
  const value = live ? toEur(q.c * sh, h.currency)
    : h.manualValue != null ? Number(h.manualValue) : toEur((h.avgCost || 0) * sh, h.currency);
  const cost = h.costEur != null ? Number(h.costEur) : toEur((h.avgCost || 0) * sh, h.currency);
  return {
    price, value, cost, live, shares: sh,
    dayChg: live ? toEur((q.d || 0) * sh, h.currency) : 0,
    dp: q?.dp ?? null, demo: !!q?.demo, stale: !q,
  };
}
const fmtShares = n => Number(n).toLocaleString('es-ES', { maximumFractionDigits: n < 10 ? 3 : 1 });

function position() {
  const s = S();
  const byCat = Object.fromEntries(CATEGORIES.map(c => [c.id, { total: 0, items: [] }]));
  s.accounts.forEach(a => {
    const v = toEur(Number(a.value) || 0, a.currency);
    byCat[a.category]?.items.push({ kind: 'account', id: a.id, name: a.name, sub: a.institution || '', value: v });
  });
  s.holdings.forEach(h => {
    const hv = holdingValue(h);
    byCat.stocks.items.push({ kind: 'holding', id: h.id, name: h.name || h.ticker, sub: `${h.broker ? h.broker + ' · ' : ''}${Number(h.shares) ? fmtShares(h.shares) + ' acc.' : h.ticker}`, value: hv.value });
  });
  s.properties.forEach(p => byCat.realestate.items.push({ kind: 'property', id: p.id, name: p.name, sub: typeLabel(p.type === 'vivienda' ? 'Vivienda' : p.type === 'local' ? 'Local' : p.type === 'garaje' ? 'Garaje' : p.type), value: Number(p.currentValue) || 0 }));
  Object.values(byCat).forEach(c => c.total = c.items.reduce((a, b) => a + b.value, 0));
  const liabs = [
    ...s.properties.filter(p => Number(p.mortgageBalance) > 0).map(p => ({ kind: 'mortgage', id: p.id, name: `Hipoteca ${p.name}`, value: balanceAt(p, monthKey()) })),
    ...s.liabilities.map(l => ({ kind: 'liability', id: l.id, name: l.name, value: Number(l.balance) || 0 })),
  ];
  const assets = Object.values(byCat).reduce((a, c) => a + c.total, 0);
  const debt = liabs.reduce((a, l) => a + l.value, 0);
  return { byCat, liabs, assets, debt, net: assets - debt };
}

function upsertSnapshot() {
  const s = S();
  const p = position();
  const mk = monthKey();
  const snap = { month: mk, assets: p.assets, liabilities: p.debt, net: p.net, byCat: Object.fromEntries(Object.entries(p.byCat).map(([k, v]) => [k, v.total])) };
  const i = s.snapshots.findIndex(x => x.month === mk);
  if (i >= 0) s.snapshots[i] = snap; else s.snapshots.push(snap);
  s.snapshots.sort((a, b) => a.month.localeCompare(b.month));
  store.save();
}

// ======================= Render principal =======================
const TITLES = { global: 'Posición global', realestate: 'Inmuebles', stocks: 'Acciones' };
function render() {
  document.getElementById('title').textContent = TITLES[ui.tab];
  document.querySelectorAll('.tabbar [data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  const unread = S().alerts.filter(a => !a.read).length;
  const badge = document.getElementById('alert-badge');
  badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : unread;
  const reTab = document.querySelector('.tabbar [data-tab=realestate]');
  let reBadge = reTab.querySelector('.badge');
  if (!reBadge) { reBadge = document.createElement('i'); reBadge.className = 'badge'; reTab.appendChild(reBadge); }
  const due = dueReminders().filter(x => x.r.level !== 'ok').length;
  reBadge.hidden = !due; reBadge.textContent = due;
  ({ global: renderGlobal, realestate: renderRealEstate, stocks: renderStocks })[ui.tab]();
}

const fmtDate = d => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const inDays = n => n === 0 ? 'hoy' : n > 0 ? `en ${n} días` : `hace ${-n} días`;
function remindersCard() {
  const list = dueReminders();
  if (!list.length) return '';
  return `<div class="card flush"><div class="row" style="min-height:40px"><div class="grow"><div class="t">Recordatorios de contratos</div></div></div>${list.map(({ p, r }) => {
    const rows = [];
    if (r.level !== 'ok') rows.push(`<div class="row tap" data-action="open-property" data-id="${p.id}"><span class="pill ${r.level}" style="padding:4px 6px">${icon(r.overdue ? 'x' : 'clock')}</span><div class="grow"><div class="t">${esc(p.name)}: revisión de renta</div><div class="st">${r.overdue ? 'Pendiente desde el ' + fmtDate(r.date) : fmtDate(r.date) + ' · ' + inDays(r.days)} · ${esc(p.reviewType || 'IPC')}</div></div>${icon('chev')}</div>`);
    if (r.end && r.end.level === 'warn') rows.push(`<div class="row tap" data-action="open-property" data-id="${p.id}"><span class="pill warn" style="padding:4px 6px">${icon('clock')}</span><div class="grow"><div class="t">${esc(p.name)}: fin de contrato</div><div class="st">${fmtDate(r.end.date)} · ${inDays(r.end.days)}</div></div>${icon('chev')}</div>`);
    return rows.join('');
  }).join('')}</div>`;
}

const demoBanner = () => S().demo ? `<div class="card small" style="background:var(--accent-soft)"><b>Datos de ejemplo.</b> Edita cada elemento con tus cifras reales, o empieza de cero desde <a href="#" data-action="open-settings">Ajustes</a>. <a href="#" data-action="hide-demo">Ocultar aviso</a></div>` : '';

// ------------------------------- GLOBAL -------------------------------
function renderGlobal() {
  upsertSnapshot();
  const s = S();
  const p = position();
  const prev = [...s.snapshots].reverse().find(x => x.month < monthKey());
  const delta = prev ? p.net - prev.net : null;
  const liquid = p.byCat.cash.total;
  const cats = CATEGORIES.map(c => ({ ...c, ...p.byCat[c.id] })).filter(c => c.total > 0);
  view.innerHTML = `
    ${demoBanner()}
    ${remindersCard()}
    <div class="card">
      <div class="hero-label">Patrimonio neto</div>
      <div class="hero-value num">${eur(p.net)}</div>
      ${delta !== null ? `<span class="delta ${delta >= 0 ? 'up' : 'down'}"><span style="width:14px;height:14px;display:inline-block">${icon(delta >= 0 ? 'up' : 'down')}</span>${signed(delta)} (${pct(prev.net ? delta / Math.abs(prev.net) * 100 : 0)}) vs ${monthName(prev.month, { month: 'long' })}</span>` : '<span class="muted small">Primer mes registrado</span>'}
    </div>
    <div class="kpis">
      <div class="kpi"><div class="l">Activos</div><div class="v num">${compact(p.assets)}€</div></div>
      <div class="kpi"><div class="l">Deuda</div><div class="v num">${compact(p.debt)}€</div><div class="s">${pct(p.assets ? p.debt / p.assets * 100 : 0, 0)} LTV total</div></div>
      <div class="kpi"><div class="l">Liquidez</div><div class="v num">${compact(liquid)}€</div><div class="s">${pct(p.assets ? liquid / p.assets * 100 : 0, 0)} del total</div></div>
    </div>

    <div class="section-title"><h2>Distribución</h2></div>
    <div class="card">
      <div class="donut-wrap">
        <div class="chart" id="donut"></div>
        <div class="legend">${cats.map(c => `<div class="li"><span class="swatch" style="background:var(--s${c.slot})"></span><span class="n">${c.label}</span><span class="p">${pct(c.total / p.assets * 100, 0)}</span></div>`).join('')}</div>
      </div>
      <details class="table-view"><summary>Ver tabla</summary><table><tr><th>Categoría</th><th>Valor</th><th>%</th></tr>${cats.map(c => `<tr><td>${c.label}</td><td>${eur(c.total)}</td><td>${pct(c.total / p.assets * 100)}</td></tr>`).join('')}</table></details>
    </div>

    <div class="section-title"><h2>Evolución</h2></div>
    <div class="card"><div class="chart" id="line"></div>
      <details class="table-view"><summary>Ver tabla</summary><table><tr><th>Mes</th><th>Activos</th><th>Deuda</th><th>Neto</th></tr>${s.snapshots.slice(-12).reverse().map(x => `<tr><td>${monthName(x.month, { month: 'short', year: '2-digit' })}</td><td>${compact(x.assets)}</td><td>${compact(x.liabilities)}</td><td>${eur(x.net)}</td></tr>`).join('')}</table></details>
    </div>

    <div class="section-title"><h2>Activos</h2><button class="link" data-action="add-account">Añadir</button></div>
    ${CATEGORIES.map(c => {
      const g = p.byCat[c.id];
      if (!g.items.length) return '';
      return `<div class="card flush"><div class="row" style="min-height:44px"><span class="swatch" style="background:var(--s${c.slot})"></span><div class="grow"><div class="t">${c.label}</div></div><div class="r"><div class="t num">${eur(g.total)}</div></div></div>
        ${g.items.map(it => `<div class="row tap" data-action="open-item" data-kind="${it.kind}" data-id="${it.id}"><div class="grow"><div class="t" style="font-weight:400">${esc(it.name)}</div><div class="st">${esc(it.sub)}${it.kind !== 'account' ? ' · automático' : ''}</div></div><div class="r num">${eur(it.value)}</div>${icon('chev')}</div>`).join('')}</div>`;
    }).join('')}

    <div class="section-title"><h2>Deudas</h2><button class="link" data-action="add-liability">Añadir</button></div>
    <div class="card flush">${p.liabs.length ? p.liabs.map(l => `<div class="row tap" data-action="open-item" data-kind="${l.kind}" data-id="${l.id}"><div class="grow"><div class="t" style="font-weight:400">${esc(l.name)}</div><div class="st">${l.kind === 'mortgage' ? 'Desde la ficha del inmueble' : 'Manual'}</div></div><div class="r num">${eur(l.value)}</div>${icon('chev')}</div>`).join('') : '<div class="empty small">Sin deudas registradas</div>'}</div>
    <p class="tiny muted" style="text-align:center">Las acciones e inmuebles se calculan automáticamente desde sus pestañas. Divisas convertidas a EUR (${s.settings.fxUpdated ? 'BCE, ' + timeAgo(s.settings.fxUpdated) : 'tipo manual'}).</p>
  `;
  donut(view.querySelector('#donut'), cats.map(c => ({ label: c.label, value: c.total, color: `var(--s${c.slot})` })), { fmt: eur, center: compact(p.assets) + '€' });
  lineChart(view.querySelector('#line'), s.snapshots.slice(-12).map(x => ({ label: monthShort(x.month), full: monthName(x.month), value: x.net })), { fmt: eur, fmtAxis: compact });
}

function accountForm(acc) {
  const isNew = !acc;
  acc = acc || { category: 'cash', currency: 'EUR' };
  openForm({
    title: isNew ? 'Nuevo activo' : 'Editar activo',
    values: acc,
    groups: [{ fields: [
      { key: 'name', label: 'Nombre', placeholder: 'p. ej. Cuenta ahorro' },
      { key: 'category', label: 'Categoría', type: 'select', options: CATEGORIES.map(c => [c.id, c.label]) },
      { key: 'institution', label: 'Entidad', placeholder: 'Banco, bróker…' },
      { key: 'value', label: 'Valor actual', type: 'number' },
      { key: 'currency', label: 'Divisa', type: 'select', options: ['EUR', 'USD', 'GBP', 'CHF'] },
    ], note: 'Para acciones individuales con cotización en vivo usa la pestaña Acciones; aquí puedes añadir carteras agregadas (p. ej. un bróker completo).' }],
    onSave: v => {
      if (!v.name) { toast('Pon un nombre'); return false; }
      const s = S();
      if (isNew) s.accounts.push({ id: uid(), ...v, updated: monthKey() });
      else Object.assign(s.accounts.find(a => a.id === acc.id), v, { updated: monthKey() });
      store.save(); toast('Guardado');
    },
    onDelete: isNew ? null : () => { S().accounts = S().accounts.filter(a => a.id !== acc.id); store.save(); },
    onClose: render,
  });
}

function liabilityForm(l) {
  const isNew = !l;
  openForm({
    title: isNew ? 'Nueva deuda' : 'Editar deuda', values: l || {},
    groups: [{ fields: [
      { key: 'name', label: 'Nombre', placeholder: 'Préstamo coche' },
      { key: 'balance', label: 'Saldo pendiente', type: 'number', suffix: '€' },
      { key: 'payment', label: 'Cuota mensual', type: 'number', suffix: '€' },
    ] }],
    onSave: v => {
      if (!v.name) { toast('Pon un nombre'); return false; }
      if (isNew) S().liabilities.push({ id: uid(), ...v }); else Object.assign(S().liabilities.find(x => x.id === l.id), v);
      store.save();
    },
    onDelete: isNew ? null : () => { S().liabilities = S().liabilities.filter(x => x.id !== l.id); store.save(); },
    onClose: render,
  });
}

// ------------------------------- INMUEBLES -------------------------------
// Meses anteriores al primer registro de cobros no cuentan (ni pendientes ni gastos)
const noData = m => { const ks = Object.keys(S().ledger).filter(k => Object.values(S().ledger[k]).some(e => !e.extrasOnly)).sort(); return m < monthKey() && !S().ledger[m] && (!ks.length || m < ks[0]); };
const propIcon = t => icon(t === 'local' ? 'shop' : t === 'garaje' ? 'car' : 'home');

function renderRealEstate() {
  const seg = `<div class="segmented">${[['month', 'Mes a mes'], ['props', 'Propiedades'], ['opps', 'Oportunidades']].map(([k, l]) => `<button data-action="re-sub" data-v="${k}" class="${ui.re === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
  view.innerHTML = demoBanner() + seg + (ui.re !== 'opps' ? remindersCard() : '') + `<div id="re-body"></div>`;
  const body = view.querySelector('#re-body');
  if (ui.re === 'month') renderReMonth(body);
  else if (ui.re === 'props') renderReProps(body);
  else renderReOpps(body);
}

function renderReMonth(el) {
  const s = S();
  const mk = ui.month;
  const t = monthTotals(mk);
  const collectedCount = t.rows.filter(r => r.collected).length;
  const active = t.rows.filter(r => !r.vacant).length;
  const year = mk.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const cur = monthKey();
  const yearBars = months.map(m => {
    const future = m > cur || noData(m);
    const mt = future ? { income: 0, expenses: 0 } : monthTotals(m);
    return { label: monthShort(m).slice(0, 1).toUpperCase(), full: monthName(m), value: future ? 0 : mt.income - mt.expenses, future,
      detail: `<div class="tt-r"><span>Cobrado</span><b>${eur(mt.income)}</b></div><div class="tt-r"><span>Gastos</span><b>${eur(mt.expenses)}</b></div>`, mt };
  });
  const ytd = yearBars.filter(b => !b.future);
  yearBars.forEach(b => { if (b.future) b.detail = '<div class="tt-r muted">Sin datos</div>'; });
  const ytdIncome = ytd.reduce((a, b) => a + b.mt.income, 0), ytdExp = ytd.reduce((a, b) => a + b.mt.expenses, 0);

  if (!s.properties.length) {
    el.innerHTML = `<div class="card empty"><b>Aún no tienes inmuebles</b>Añade tus propiedades para empezar a registrar cobros y gastos.<div style="margin-top:12px"><button class="btn" data-action="add-property">${icon('plus')} Añadir inmueble</button></div></div>`;
    return;
  }

  el.innerHTML = `
    <div class="month-switch">
      <button data-action="month" data-v="-1" aria-label="Mes anterior">${icon('left')}</button>
      <div class="m">${(n => n[0].toUpperCase() + n.slice(1))(monthName(mk))}</div>
      <button data-action="month" data-v="1" aria-label="Mes siguiente">${icon('right')}</button>
    </div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline">
        <div><div class="hero-label">Cobrado</div><div class="hero-value num" style="font-size:30px">${eur(t.income)} <span class="muted" style="font-size:17px;font-weight:500">/ ${eur(t.expected)}</span></div></div>
        <span class="pill ${collectedCount === active ? 'good' : 'warn'}">${icon(collectedCount === active ? 'check' : 'clock')} ${collectedCount}/${active}</span>
      </div>
      <div class="bar-track" style="margin:8px 0 12px"><div class="bar-fill" style="width:${t.expected ? Math.min(100, t.income / t.expected * 100) : 0}%;background:var(--good)"></div></div>
      <div class="kpis two">
        <div><div class="small muted">Gastos del mes</div><div class="num" style="font-weight:700;font-size:18px">${eur(t.expenses)}</div></div>
        <div><div class="small muted">Neto del mes</div><div class="num" style="font-weight:700;font-size:18px;color:${t.income - t.expenses >= 0 ? 'var(--good-text)' : 'var(--critical)'}">${signed(t.income - t.expenses)}</div></div>
      </div>
      ${t.pending.length ? `<div class="small" style="margin-top:10px;color:var(--warning-text)">Pendiente de cobro: ${t.pending.map(r => esc(r.p.name)).join(', ')} (${eur(t.pending.reduce((a, r) => a + r.expected, 0))})</div>` : ''}
    </div>

    <div class="card flush">
      ${t.rows.map(r => `
        <div class="prop-month">
          <div class="head">
            <div class="avatar">${propIcon(r.p.type)}</div>
            <div class="grow" style="flex:1;min-width:0"><div class="t" style="font-weight:600">${esc(r.p.name)}</div><div class="st small muted">${esc(r.p.tenant || 'Sin inquilino')}${r.date ? ' · cobrado el ' + new Date(r.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : r.p.rentDay ? ' · vence día ' + r.p.rentDay : ''}</div></div>
            ${r.vacant ? `<button class="pill neutral" data-action="toggle-paid" data-id="${r.p.id}">Vacío</button>`
              : `<button class="pill ${r.collected ? 'good' : 'warn'}" data-action="toggle-paid" data-id="${r.p.id}" aria-pressed="${r.collected}">${icon(r.collected ? 'check' : 'clock')} ${r.collected ? 'Cobrado' : 'Pendiente'}</button>`}
          </div>
          <div class="lines">
            <span class="lbl">Renta</span><span class="val">${r.vacant ? '—' : eur(r.expected)}</span>
            ${r.mortgage ? `<span class="lbl">Hipoteca</span><span class="val">−${eur(r.mortgage)}</span>` : ''}
            ${r.fixed.map(f => `<span class="lbl">${esc(f.concept)}</span><span class="val">−${eur(f.amount)}</span>`).join('')}
            ${r.extras.map(x => `<span class="lbl" data-action="edit-extra" data-id="${r.p.id}" data-x="${x.id}" style="cursor:pointer;text-decoration:underline dotted">${esc(x.concept)}</span><span class="val">−${eur(x.amount)}</span>`).join('')}
            <span class="lbl tot">Neto ${r.collected ? '' : '(previsto)'}</span><span class="val tot" style="color:${(r.collected ? r.net : r.netExpected) >= 0 ? 'var(--good-text)' : 'var(--critical)'}">${signed(r.collected ? r.net : r.netExpected)}</span>
          </div>
          <div class="actions">
            <button class="btn ghost sm" data-action="add-extra" data-id="${r.p.id}">${icon('plus')} Gasto</button>
            <button class="btn ghost sm" data-action="edit-month" data-id="${r.p.id}">Ajustar mes</button>
          </div>
        </div>`).join('')}
    </div>

    <div class="section-title"><h2>Año ${year}</h2></div>
    <div class="kpis">
      <div class="kpi"><div class="l">Ingresos YTD</div><div class="v num">${compact(ytdIncome)}€</div></div>
      <div class="kpi"><div class="l">Gastos YTD</div><div class="v num">${compact(ytdExp)}€</div></div>
      <div class="kpi"><div class="l">Neto YTD</div><div class="v num">${compact(ytdIncome - ytdExp)}€</div></div>
    </div>
    <div class="card" style="margin-top:10px">
      <div class="small muted" style="margin-bottom:6px">Flujo neto mensual (cobrado − gastos, incl. hipoteca)</div>
      <div class="chart" id="bars"></div>
      <details class="table-view"><summary>Ver tabla</summary><table><tr><th>Mes</th><th>Cobrado</th><th>Gastos</th><th>Neto</th></tr>${ytd.map(b => `<tr><td>${b.full}</td><td>${eur(b.mt.income)}</td><td>${eur(b.mt.expenses)}</td><td>${eur(b.value)}</td></tr>`).join('')}</table></details>
    </div>
    <div class="card">
      <div class="small muted" style="margin-bottom:8px">Estado de cobros</div>
      <div class="ygrid" style="grid-template-columns: minmax(70px,1.4fr) repeat(12, 1fr)">
        <span></span>${months.map(m => `<span class="h">${monthShort(m).slice(0, 1)}</span>`).join('')}
        ${s.properties.map(p => `<span class="n">${esc(p.name)}</span>${months.map(m => {
          const e = s.ledger[m]?.[p.id];
          if (m > cur) return '<span class="c future"></span>';
          if (noData(m)) return '<span class="c" title="Sin datos"></span>';
          if (e?.vacant) return '<span class="c" title="Vacío">–</span>';
          if (!e || e.extrasOnly) return '<span class="c" title="Sin datos de cobro"></span>';
          return e?.collected ? `<span class="c good" title="Cobrado">${icon('check')}</span>` : `<span class="c warn" title="Pendiente">${icon('clock')}</span>`;
        }).join('')}`).join('')}
      </div>
      <div class="tiny muted" style="margin-top:8px;display:flex;gap:12px"><span style="display:inline-flex;gap:4px;align-items:center"><span class="pill good" style="padding:2px 4px">${icon('check')}</span> Cobrado</span><span style="display:inline-flex;gap:4px;align-items:center"><span class="pill warn" style="padding:2px 4px">${icon('clock')}</span> Pendiente</span></div>
    </div>`;
  barChart(el.querySelector('#bars'), yearBars, { fmt: eur, fmtAxis: compact });
}

function ledgerEntry(mk, propId) {
  const s = S();
  s.ledger[mk] = s.ledger[mk] || {};
  const p = s.properties.find(x => x.id === propId);
  s.ledger[mk][propId] = s.ledger[mk][propId] || { collected: false, amount: Number(p?.rent) || 0, extras: [] };
  s.ledger[mk][propId].extras = s.ledger[mk][propId].extras || [];
  return s.ledger[mk][propId];
}

function togglePaid(propId) {
  const e = ledgerEntry(ui.month, propId);
  delete e.extrasOnly;
  if (e.vacant) { e.vacant = false; }
  else {
    e.collected = !e.collected;
    e.date = e.collected ? new Date().toISOString().slice(0, 10) : null;
    if (e.collected && ui.month !== monthKey()) e.date = `${ui.month}-${String(S().properties.find(p => p.id === propId)?.rentDay || 1).padStart(2, '0')}`;
  }
  store.save();
  if (navigator.vibrate) navigator.vibrate(10);
  render();
}

function extraForm(propId, extraId) {
  const e = ledgerEntry(ui.month, propId);
  const x = extraId ? e.extras.find(i => i.id === extraId) : null;
  openForm({
    title: x ? 'Editar gasto' : 'Nuevo gasto puntual', values: x || { category: EXPENSE_CATS[0] },
    groups: [{ fields: [
      { key: 'concept', label: 'Concepto', placeholder: 'Fontanero, pintura…' },
      { key: 'category', label: 'Categoría', type: 'select', options: EXPENSE_CATS },
      { key: 'amount', label: 'Importe', type: 'number', suffix: '€' },
    ], note: `${esc(S().properties.find(p => p.id === propId)?.name)} · ${monthName(ui.month)}. Los gastos recurrentes (comunidad, IBI, seguro) se configuran en la ficha del inmueble.` }],
    onSave: v => {
      if (!v.concept || !v.amount) { toast('Concepto e importe'); return false; }
      if (x) Object.assign(x, v); else e.extras.push({ id: uid(), ...v });
      store.save();
    },
    onDelete: x ? () => { e.extras = e.extras.filter(i => i.id !== extraId); store.save(); } : null,
    onClose: render,
  });
}

function monthAdjustForm(propId) {
  const e = ledgerEntry(ui.month, propId);
  openForm({
    title: `Ajustar ${monthName(ui.month, { month: 'long' })}`,
    values: { amount: e.amount, date: e.date || '', vacant: !!e.vacant, note: e.note || '' },
    groups: [{ fields: [
      { key: 'amount', label: 'Renta de este mes', type: 'number', suffix: '€' },
      { key: 'date', label: 'Fecha de cobro', type: 'date' },
      { key: 'vacant', label: 'Inmueble vacío este mes', type: 'checkbox' },
      { key: 'note', label: 'Nota', type: 'textarea', placeholder: 'Pago parcial, retraso…' },
    ] }],
    onSave: v => {
      delete e.extrasOnly;
      Object.assign(e, { amount: v.amount ?? 0, date: v.date || null, vacant: v.vacant, note: v.note, collected: v.vacant ? false : (v.date ? true : e.collected) });
      store.save();
    },
    onClose: render,
  });
}

const LEVERS = [['cf', 'Cash flow', 1], ['princ', 'Amortización de deuda', 2], ['appr', 'Revalorización', 3]];
function leverBars(vals) {
  const max = Math.max(1, ...vals.map(v => Math.abs(v)));
  return LEVERS.map(([k, l, slot], i) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;margin-top:10px">
      <div class="small" style="display:flex;align-items:center;gap:6px"><span class="swatch" style="background:var(--s${slot})"></span>${l}</div>
      <div class="small num" style="font-weight:600;text-align:right">${signed(vals[i])}</div>
      <div class="bar-track" style="grid-column:1/-1;height:8px"><div class="bar-fill" style="width:${Math.abs(vals[i]) / max * 100}%;background:var(--s${slot});${vals[i] < 0 ? 'opacity:.45' : ''}"></div></div>
    </div>`).join('');
}

function renderReProps(el) {
  const s = S();
  const st = s.properties.map(p => ({ p, l: leverStats(p) }));
  const sum = k => st.reduce((a, x) => a + (x.l[k] || 0), 0);
  const equity = sum('equity'), value = sum('value'), debt = sum('bal');
  const mode = ui.lever || 'year';
  const vals = mode === 'year' ? [sum('cf12'), sum('princ12'), sum('apprYear')] : mode === 'ytd' ? [sum('cfYTD'), sum('princYTD'), 0] : [sum('cfAcc'), sum('princAcc'), sum('appr')];
  const tot = vals.reduce((a, b) => a + b, 0);
  const missing = st.filter(x => x.l.missing.length);
  el.innerHTML = `
    <div class="card">
      <div class="hero-label">Retorno total ${mode === 'year' ? 'anual estimado' : mode === 'ytd' ? 'en ' + monthKey().slice(0, 4) : 'desde la compra'}</div>
      <div class="hero-value num" style="font-size:32px">${signed(tot)}</div>
      <div class="small muted">${equity > 0 ? `${pct(tot / equity * 100)} sobre ${eur(equity)} de capital propio invertido` : 'Añade precio de compra, gastos e hipoteca inicial para calcular el retorno sobre tu capital'}</div>
      <div class="segmented" style="margin:12px 0 2px">${[['year', 'Anual'], ['ytd', 'Este año'], ['total', 'Desde compra']].map(([k, l]) => `<button data-action="lever-mode" data-v="${k}" class="${mode === k ? 'active' : ''}">${l}</button>`).join('')}</div>
      ${leverBars(vals)}
      <details class="table-view"><summary>Ver tabla por inmueble</summary><table><tr><th>Inmueble</th><th>Cash flow</th><th>Deuda</th><th>Revalor.</th></tr>${st.map(({ p, l }) => {
        const v = mode === 'year' ? [l.cf12, l.princ12, l.apprYear] : mode === 'ytd' ? [l.cfYTD, l.princYTD, 0] : [l.cfAcc, l.princAcc, l.appr];
        return `<tr><td>${esc(p.name)}</td>${v.map(x => `<td>${compact(x)}</td>`).join('')}</tr>`;
      }).join('')}</table></details>
      <p class="tiny muted" style="margin:10px 0 0">${mode === 'year' ? `Cash flow: renta − gastos − cuota de los próximos 12 meses. Deuda: capital que amortizarás en 12 meses. Revalorización: esperada al ${S().settings.apprRate ?? 3} % anual sobre el valor actual (ajústalo en Tesis de inversión).` : mode === 'ytd' ? 'Cash flow real de los meses registrados este año y capital amortizado desde enero. La revalorización se ve en «Desde compra».' : 'Cash flow registrado (más el previo que indiques), capital amortizado desde la hipoteca inicial y valor actual frente al precio de compra.'}</p>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="l">Valor</div><div class="v num">${compact(value)}€</div></div>
      <div class="kpi"><div class="l">Deuda viva</div><div class="v num">${compact(debt)}€</div><div class="s">LTV ${pct(value ? debt / value * 100 : 0, 0)}</div></div>
      <div class="kpi"><div class="l">Equity</div><div class="v num">${compact(value - debt)}€</div></div>
    </div>
    ${missing.length ? `<div class="card small" style="margin-top:12px;background:var(--warning-soft)">Faltan datos para calcular bien las palancas: ${missing.map(x => `<b>${esc(x.p.name)}</b> (${x.l.missing.join(', ')})`).join('; ')}.</div>` : ''}
    <div class="section-title"><h2>Mis inmuebles</h2><button class="link" data-action="add-property">Añadir</button></div>
    ${st.map(({ p, l }) => {
      const r = reviewInfo(p);
      return `<div class="card tap" data-action="open-property" data-id="${p.id}" style="cursor:pointer">
        <div style="display:flex;gap:12px;align-items:center">
          <div class="avatar">${propIcon(p.type)}</div>
          <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(p.name)}</div><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${eur(rentAt(p, monthKey()))}/mes · ${esc(p.tenant || 'Sin inquilino')}</div></div>
          ${r ? `<span class="pill ${r.level === 'ok' ? 'neutral' : r.level}" style="padding:3px 8px;font-size:11.5px">${icon('clock')} ${r.overdue ? 'Revisión' : inDays(r.days).replace('en ', '')}</span>` : ''}
          ${icon('chev')}
        </div>
        <div class="kpis" style="margin-top:12px;gap:8px">
          <div><div class="tiny muted"><span class="swatch" style="display:inline-block;width:8px;height:8px;background:var(--s1)"></span> Cash flow/año</div><div class="num small" style="font-weight:600">${signed(l.cf12)}</div></div>
          <div><div class="tiny muted"><span class="swatch" style="display:inline-block;width:8px;height:8px;background:var(--s2)"></span> Amortiz./año</div><div class="num small" style="font-weight:600">${eur(l.princ12)}</div></div>
          <div><div class="tiny muted"><span class="swatch" style="display:inline-block;width:8px;height:8px;background:var(--s3)"></span> Revalorización</div><div class="num small" style="font-weight:600">${signed(l.appr)}</div><div class="tiny muted">${signed(l.apprPct, v => pct(v))}</div></div>
        </div>
        <div class="small" style="margin-top:8px;display:flex;justify-content:space-between"><span class="muted">Retorno anual s/ capital</span><b class="num">${l.annualPct == null ? '—' : pct(l.annualPct)}</b></div>
      </div>`;
    }).join('') || '<div class="card empty"><b>Sin inmuebles</b>Pulsa Añadir para crear el primero.</div>'}`;
}

function propertyDetail(id, year = monthKey().slice(0, 4)) {
  const p = S().properties.find(x => x.id === id);
  if (!p) return;
  const l = leverStats(p), r = reviewInfo(p), ye = yearExpenses(p, year);
  const ics = reviewIcs(p);
  const cats = Object.entries(ye.byCat).sort((a, b) => b[1] - a[1]);
  const lines = (arr) => arr.map(([k, v, strong]) => `<div class="row" style="min-height:40px"><div class="grow small">${k}</div><div class="r num small" style="font-weight:${strong ? 700 : 600}">${v}</div></div>`).join('');
  openSheet({
    title: p.name, onClose: render,
    right: { label: 'Editar', onClick: () => { closeSheet(); setTimeout(() => propertyForm(p), 30); } },
    html: `
      <div class="form-group-title">Las tres palancas</div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:baseline"><div><div class="small muted">Retorno anual estimado</div><div class="num" style="font-size:26px;font-weight:700">${signed(l.annual)}</div></div><div style="text-align:right"><div class="small muted">sobre capital</div><div class="num" style="font-size:20px;font-weight:700">${l.annualPct == null ? '—' : pct(l.annualPct)}</div></div></div>
        ${leverBars([l.cf12, l.princ12, l.apprYear])}
      </div>
      <div class="card flush">${lines([
        ['Capital propio invertido', eur(l.equity)],
        ['Cash flow acumulado', signed(l.cfAcc)],
        ['Deuda amortizada desde la compra', eur(l.princAcc)],
        ['Revalorización (' + signed(l.apprPct, v => pct(v)) + ')', signed(l.appr)],
        ['Retorno total desde la compra', signed(l.total) + (l.totalPct == null ? '' : ' · ' + pct(l.totalPct)), true],
        ['Hipoteca viva hoy (estimada)', eur(l.bal)],
        ['Equity (valor − deuda)', eur(l.value - l.bal)],
      ])}</div>
      ${l.missing.length ? `<p class="small" style="color:var(--warning-text);margin:-6px 4px 14px">Falta: ${l.missing.join(', ')}. Pulsa Editar para completarlo.</p>` : ''}

      <div class="form-group-title">Contrato y revisión de renta</div>
      <div class="card">
        ${r ? `<div style="display:flex;align-items:center;gap:10px"><span class="pill ${r.level === 'ok' ? 'good' : r.level}">${icon(r.level === 'ok' ? 'check' : 'clock')} ${r.overdue ? 'Revisión pendiente' : 'Próxima revisión'}</span></div>
          <div style="margin-top:8px;font-weight:600">${fmtDate(r.date)} · ${inDays(r.days)}</div>
          <div class="small muted">Actualización: ${esc((REVIEW_TYPES.find(t => t[0] === p.reviewType) || ['', p.reviewType || 'IPC'])[1])}${p.reviewType === 'fijo' && p.reviewPct ? ` (${pct(p.reviewPct)})` : ''} · aviso ${r.notice} días antes${p.lastReview ? ' · última revisión ' + fmtDate(new Date(p.lastReview)) : ''}</div>
          ${r.end ? `<div class="small" style="margin-top:6px">Fin de contrato: <b>${fmtDate(r.end.date)}</b> (${inDays(r.end.days)})</div>` : ''}
          <div class="btn-row" style="margin-top:12px"><button class="btn sm" data-x="review">Registrar revisión</button>${ics ? `<a class="btn secondary sm" href="${ics}" download="revision-${esc(p.name)}.ics">Añadir a Calendario</a>` : ''}</div>`
        : '<div class="small muted">Añade la fecha de inicio del contrato (Editar) para calcular las revisiones anuales.</div>'}
        ${(p.rentHistory || []).length > 1 ? `<details class="table-view"><summary>Historial de renta</summary><table><tr><th>Desde</th><th>Renta</th></tr>${[...p.rentHistory].filter(h => h.from > '1900').reverse().map(h => `<tr><td>${monthName(h.from)}</td><td>${eur(h.rent)}</td></tr>`).join('')}</table></details>` : ''}
      </div>

      <div class="form-group-title" style="display:flex;justify-content:space-between;align-items:center">Gastos ${year}<span><button class="btn ghost sm" data-y="-1">${icon('left')}</button> <button class="btn ghost sm" data-y="1">${icon('right')}</button></span></div>
      <div class="card">
        <div style="display:flex;justify-content:space-between"><div><div class="small muted">Gastado ${year === monthKey().slice(0, 4) ? 'hasta hoy' : ''}</div><div class="num" style="font-size:24px;font-weight:700">${eur(ye.total)}</div></div><div style="text-align:right"><div class="small muted">Previsto año</div><div class="num" style="font-size:18px;font-weight:600">${eur(ye.projected)}</div></div></div>
        <div style="margin-top:10px;display:grid;gap:8px">${cats.map(([k, v]) => `<div><div class="small" style="display:flex;justify-content:space-between"><span>${esc(k)}</span><b class="num">${eur(v)}</b></div><div class="bar-track" style="height:6px;margin-top:3px"><div class="bar-fill" style="width:${ye.total ? v / ye.total * 100 : 0}%"></div></div></div>`).join('') || '<div class="small muted">Sin gastos registrados</div>'}</div>
        ${ye.principal ? `<div class="small muted" style="margin-top:10px">Además, ${eur(ye.principal)} de capital de hipoteca amortizado (no es gasto: aumenta tu equity).</div>` : ''}
      </div>
      ${ye.items.length ? `<div class="card flush">${ye.items.map(x => `<div class="row" style="min-height:46px"><div class="grow"><div class="t small">${esc(x.concept)}</div><div class="st">${monthName(x.mk)} · ${esc(x.category || 'Otros')}</div></div><div class="r num small" style="font-weight:600">${eur(x.amount)}</div></div>`).join('')}</div>` : ''}
      <button class="btn ghost block sm" data-x="add-extra">${icon('plus')} Añadir gasto puntual (${monthName(monthKey(), { month: 'long' })})</button>
      <p class="tiny muted" style="margin:10px 4px">Intereses, IBI, comunidad, seguro, reparaciones y gestión suelen ser deducibles en la renta (rendimientos del capital inmobiliario); las mejoras se amortizan. Confírmalo con tu asesor.</p>`,
    onMount: sheet => {
      sheet.querySelectorAll('[data-y]').forEach(b => b.onclick = () => { closeSheet(); propertyDetail(id, String(Number(year) + Number(b.dataset.y))); });
      sheet.querySelector('[data-x=review]')?.addEventListener('click', () => { closeSheet(); setTimeout(() => reviewForm(p), 30); });
      sheet.querySelector('[data-x=add-extra]').onclick = () => { closeSheet(); ui.month = monthKey(); setTimeout(() => extraForm(p.id), 30); };
    },
  });
}

function reviewForm(p) {
  const cur = rentAt(p, monthKey());
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  openForm({
    title: 'Revisión de renta', values: { date: iso, pctUp: p.reviewType === 'fijo' ? p.reviewPct : null, newRent: null },
    groups: [{ fields: [
      { key: 'date', label: 'Fecha de la revisión', type: 'date' },
      { key: 'pctUp', label: 'Subida', type: 'number', suffix: '%' },
      { key: 'newRent', label: 'O nueva renta', type: 'number', suffix: '€/mes' },
    ], note: `Renta actual: ${eur(cur)}. Pon el % (IPC, IRAV o el pactado) o directamente la nueva renta; se aplicará desde el mes de la fecha. Si decides no subirla, guarda con 0 %.` }],
    onSave: v => {
      const newRent = v.newRent ?? Math.round(cur * (1 + (v.pctUp || 0) / 100) * 100) / 100;
      if (!v.date) { toast('Pon la fecha'); return false; }
      const from = v.date.slice(0, 7);
      p.rentHistory = p.rentHistory || [];
      if (!p.rentHistory.length) p.rentHistory.push({ from: '0000-01', rent: cur });
      p.rentHistory = p.rentHistory.filter(h => h.from !== from);
      p.rentHistory.push({ from, rent: newRent });
      p.rentHistory.sort((a, b) => a.from.localeCompare(b.from));
      p.rent = rentAt(p, monthKey());
      p.lastReview = v.date;
      // actualiza el importe esperado de los meses ya creados desde esa fecha y aún sin cobrar
      Object.keys(S().ledger).forEach(mk => { const e = S().ledger[mk][p.id]; if (mk >= from && e && !e.collected) e.amount = newRent; });
      store.save(); toast(`Renta actualizada a ${eur(newRent)}`);
    },
    onClose: () => { render(); propertyDetail(p.id); },
  });
}

function propertyForm(p) {
  const isNew = !p;
  p = p || { type: 'vivienda', fixedExpenses: [], rentDay: 5, reviewType: 'IPC', noticeDays: 30 };
  let fixed = JSON.parse(JSON.stringify(p.fixedExpenses || []));
  const MONTHS = Array.from({ length: 12 }, (_, i) => [i + 1, new Date(2000, i, 1).toLocaleDateString('es-ES', { month: 'long' })]);
  const fixedHtml = () => `<div class="form-group-title">Gastos recurrentes</div><div class="form-group" id="fixed-list">
      ${fixed.map((f, i) => `<div class="field" data-fx="${i}" style="cursor:pointer"><label style="flex:1">${esc(f.name)}</label><span class="num">${eur(f.amount)} ${f.freq === 'monthly' ? '/mes' : '/año · ' + MONTHS[(f.month || 1) - 1][1]}</span>${icon('chev')}</div>`).join('')}
      <div class="field" data-fx="new" style="cursor:pointer;color:var(--accent)">${icon('plus')}<label style="flex:1">Añadir gasto recurrente</label></div>
    </div><div class="form-note">Comunidad, IBI, seguros, tasa de basuras… Los anuales se imputan en su mes de pago.</div>`;
  const bindFixed = sheet => {
    sheet.querySelectorAll('[data-fx]').forEach(row => row.addEventListener('click', () => {
      const idx = row.dataset.fx;
      const cur = idx === 'new' ? { freq: 'monthly' } : fixed[idx];
      // sub-formulario inline sencillo con prompt-like sheet
      const box = document.createElement('div');
      box.className = 'card';
      box.innerHTML = `<div class="form-group" style="margin:0 0 10px">
          <div class="field"><label>Concepto</label><input name="fx_name" value="${esc(cur.name || '')}" placeholder="Comunidad"></div>
          <div class="field"><label>Importe</label><input name="fx_amount" inputmode="decimal" value="${cur.amount ?? ''}"><span class="suffix">€</span></div>
          <div class="field"><label>Frecuencia</label><select name="fx_freq" dir="rtl"><option value="monthly" ${cur.freq === 'monthly' ? 'selected' : ''}>Mensual</option><option value="annual" ${cur.freq === 'annual' ? 'selected' : ''}>Anual</option></select></div>
          <div class="field"><label>Mes de pago (anual)</label><select name="fx_month" dir="rtl">${MONTHS.map(([n, l]) => `<option value="${n}" ${Number(cur.month) === n ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div><div class="btn-row"><button class="btn sm" data-ok>OK</button>${idx !== 'new' ? '<button class="btn danger sm" data-del>Quitar</button>' : ''}<button class="btn ghost sm" data-cancel>Cancelar</button></div>`;
      const list = sheet.querySelector('#fixed-list');
      list.replaceWith(box);
      const done = () => { box.outerHTML = fixedHtml().replace(/^<div class="form-group-title">Gastos recurrentes<\/div>/, ''); rebind(sheet); };
      box.querySelector('[data-ok]').onclick = () => {
        const v = { id: cur.id || uid(), name: box.querySelector('[name=fx_name]').value.trim() || 'Gasto', amount: Number(box.querySelector('[name=fx_amount]').value.replace(',', '.')) || 0, freq: box.querySelector('[name=fx_freq]').value, month: Number(box.querySelector('[name=fx_month]').value) };
        if (idx === 'new') fixed.push(v); else fixed[idx] = v;
        done();
      };
      box.querySelector('[data-cancel]').onclick = done;
      box.querySelector('[data-del]')?.addEventListener('click', () => { fixed.splice(idx, 1); done(); });
    }));
  };
  const rebind = sheet => {
    const wrap = sheet.querySelector('#fixed-wrap');
    wrap.innerHTML = fixedHtml();
    bindFixed(sheet);
  };
  openForm({
    title: isNew ? 'Nuevo inmueble' : p.name,
    values: p,
    groups: [
      { title: 'Ficha', fields: [
        { key: 'name', label: 'Nombre', placeholder: 'Piso Centro' },
        { key: 'address', label: 'Dirección' },
        { key: 'type', label: 'Tipo', type: 'select', options: [['vivienda', 'Vivienda'], ['local', 'Local'], ['garaje', 'Garaje'], ['trastero', 'Trastero'], ['otro', 'Otro']] },
      ] },
      { title: 'Compra', fields: [
        { key: 'purchaseDate', label: 'Fecha de compra', type: 'date' },
        { key: 'purchasePrice', label: 'Precio de compra', type: 'number', suffix: '€' },
        { key: 'purchaseCosts', label: 'Gastos de compra', type: 'number', suffix: '€' },
        { key: 'reformCost', label: 'Reforma inicial', type: 'number', suffix: '€' },
        { key: 'currentValue', label: 'Valor actual estimado', type: 'number', suffix: '€' },
      ], note: 'Gastos de compra: ITP o IVA + AJD, notaría, registro, gestoría y tasación. El valor actual puedes actualizarlo cuando quieras (tasación, comparables).' },
      { title: 'Hipoteca', fields: [
        { key: 'noMortgage', label: 'No tiene hipoteca', type: 'checkbox' },
                { key: 'initialLoan', label: 'Importe inicial', type: 'number', suffix: '€' },
        { key: 'mortgageBalance', label: 'Saldo pendiente', type: 'number', suffix: '€' },
        { key: 'mortgageBalanceDate', label: 'Saldo a fecha de', type: 'month' },
        { key: 'mortgageRate', label: 'Tipo de interés', type: 'number', suffix: '%' },
        { key: 'mortgagePayment', label: 'Cuota mensual', type: 'number', suffix: '€' },
      ], note: 'Con el saldo a una fecha, el tipo y la cuota, la app calcula cada mes cuánto capital amortizas y cuántos intereses pagas.' },
      { title: 'Alquiler', fields: [
        { key: 'tenant', label: 'Inquilino' },
        { key: 'rent', label: 'Renta mensual actual', type: 'number', suffix: '€' },
        { key: 'rentDay', label: 'Día de cobro', type: 'number' },
        { key: 'historicCashflow', label: 'Cash flow acumulado antes de la app', type: 'number', suffix: '€' },
      ] },
      { title: 'Contrato', fields: [
        { key: 'contractStart', label: 'Inicio del contrato', type: 'date' },
        { key: 'contractEnd', label: 'Fin del contrato', type: 'date' },
        { key: 'reviewType', label: 'Actualización anual', type: 'select', options: REVIEW_TYPES },
        { key: 'reviewPct', label: '% fijo (si aplica)', type: 'number', suffix: '%' },
        { key: 'noticeDays', label: 'Avisarme con', type: 'number', suffix: 'días' },
        { key: 'lastReview', label: 'Última revisión hecha', type: 'date' },
      ], note: 'La revisión se calcula en cada aniversario del inicio del contrato. En contratos de vivienda firmados desde el 26/05/2023 la subida anual se limita al índice IRAV del INE; revisa lo que diga tu contrato.' },
    ],
    extraHtml: `<div id="fixed-wrap"></div>`,
    onMount: rebind,
    onSave: v => {
      if (!v.name) { toast('Pon un nombre'); return false; }
      const s = S();
      if (v.reviewType === undefined || v.reviewType === '') v.reviewType = 'IPC';
      v.fixedExpenses = fixed;
      if (!v.noticeDays) v.noticeDays = 30;
      // si cambia la renta a mano, queda registrada desde este mes
      if (!isNew && v.rent != null && Number(v.rent) !== rentAt(p, monthKey())) {
        const hist = p.rentHistory?.length ? [...p.rentHistory] : [{ from: '0000-01', rent: rentAt(p, monthKey()) }];
        v.rentHistory = [...hist.filter(h => h.from !== monthKey()), { from: monthKey(), rent: Number(v.rent) }].sort((a, b) => a.from.localeCompare(b.from));
      }
      if (isNew) s.properties.push({ id: uid(), ...v });
      else Object.assign(s.properties.find(x => x.id === p.id), v);
      store.save(); toast('Inmueble guardado');
    },
    onDelete: isNew ? null : () => { S().properties = S().properties.filter(x => x.id !== p.id); store.save(); },
    onClose: render,
  });
}

// ---- Oportunidades ----
function renderReOpps(el) {
  const s = S();
  const t = s.thesis;
  const deals = s.deals.map(d => ({ d, a: analyzeDeal(d) })).sort((x, y) => y.a.score - x.a.score);
  const links = portalLinks();
  el.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:700">Mi tesis de inversión</div><button class="btn secondary sm" data-action="edit-thesis">Editar</button></div>
      <div style="margin-top:8px">
        ${t.types.map(x => `<span class="chip">${typeLabel(x)}</span>`).join('')}
        ${t.zones.map(z => `<span class="chip">${esc(z.name)}</span>`).join('')}
        <span class="chip">${compact(t.minPrice)}–${compact(t.maxPrice)}€</span>
        <span class="chip">Bruta ≥ ${t.minGrossYield}%</span><span class="chip">Neta ≥ ${t.minNetYield}%</span>
        <span class="chip">LTV ${t.ltv}% · ${t.rate}% · ${t.years}a</span>
      </div>
    </div>
    <button class="btn block" data-action="new-deal" style="margin-bottom:14px">${icon('plus')} Analizar un anuncio</button>

    <div class="section-title"><h2>Pipeline</h2><span class="small muted">${deals.length} anuncios</span></div>
    <div class="card flush">${deals.length ? deals.map(({ d, a }) => `
      <div class="row tap" data-action="open-deal" data-id="${d.id}">
        <div class="avatar" style="background:var(--${a.verdict === 'good' ? 'good' : a.verdict === 'warn' ? 'warning' : 'critical'}-soft);color:var(--${a.verdict === 'good' ? 'good-text' : a.verdict === 'warn' ? 'warning-text' : 'critical'});font-size:14px">${a.score}</div>
        <div class="grow"><div class="t">${esc(d.title || 'Anuncio')}</div><div class="st">${eur(d.price)} · ${d.size ? d.size + ' m² · ' : ''}${pct(a.gross)} bruta · ${pct(a.net)} neta</div></div>
        <div class="r"><span class="pill neutral" style="padding:3px 8px;font-size:11.5px">${esc(d.status || 'analizando')}</span></div>${icon('chev')}
      </div>`).join('') : '<div class="empty small"><b>Aún no hay anuncios</b>Abre un portal desde abajo, copia el enlace o el texto del anuncio y pulsa «Analizar un anuncio».</div>'}
    </div>

    <div class="section-title"><h2>Buscar en portales</h2><button class="link" data-action="edit-zones">Zonas</button></div>
    <p class="small muted" style="margin:-4px 4px 10px">Búsquedas ya filtradas con tu tesis, ordenadas por lo más reciente. Ábrelas, y lo que te encaje pásalo al analizador.</p>
    <div class="links-grid">
      ${links.map(g => g.links.map(([portal, url]) => `<a class="link-card" href="${esc(url)}" target="_blank" rel="noopener"><span class="portal">${portal}</span><span class="what">${typeLabel(g.type)} · ${esc(g.zone)}</span>${icon('ext')}</a>`).join('')).join('')}
    </div>
    <p class="tiny muted" style="margin:12px 4px">Idealista y Fotocasa no permiten leer sus anuncios de forma automática (scraping) y la API oficial de Idealista requiere aprobación. Si te la conceden, se puede integrar para traer anuncios solos.</p>`;
}

function thesisForm() {
  const t = S().thesis;
  openForm({
    title: 'Tesis de inversión',
    values: { ...t, apprRate: S().settings.apprRate ?? 3, viviendas: t.types.includes('viviendas'), locales: t.types.includes('locales'), garajes: t.types.includes('garajes'), purchaseCostsPct: S().settings.purchaseCostsPct },
    groups: [
      { title: 'Tipos de activo', fields: [
        { key: 'viviendas', label: 'Viviendas (alquiler tradicional)', type: 'checkbox' },
        { key: 'locales', label: 'Locales', type: 'checkbox' },
        { key: 'garajes', label: 'Garajes', type: 'checkbox' },
      ] },
      { title: 'Filtros', fields: [
        { key: 'minPrice', label: 'Precio mínimo', type: 'number', suffix: '€' },
        { key: 'maxPrice', label: 'Precio máximo', type: 'number', suffix: '€' },
        { key: 'minSize', label: 'Superficie mínima', type: 'number', suffix: 'm²' },
      ] },
      { title: 'Objetivos de rentabilidad', fields: [
        { key: 'minGrossYield', label: 'Bruta mínima', type: 'number', suffix: '%' },
        { key: 'minNetYield', label: 'Neta mínima', type: 'number', suffix: '%' },
      ] },
      { title: 'Financiación y costes', fields: [
        { key: 'ltv', label: 'Financiación (LTV)', type: 'number', suffix: '%' },
        { key: 'rate', label: 'Tipo de interés', type: 'number', suffix: '%' },
        { key: 'years', label: 'Plazo', type: 'number', suffix: 'años' },
        { key: 'purchaseCostsPct', label: 'Gastos de compra', type: 'number', suffix: '%' },
        { key: 'apprRate', label: 'Revalorización anual esperada', type: 'number', suffix: '%' },
      ], note: 'Gastos de compra: ITP + notaría + registro + gestoría (en general entre el 8% y el 12% según la comunidad autónoma). La rentabilidad neta descuenta comunidad, IBI, seguro, un 5% de vacío y un 5% de mantenimiento.' },
    ],
    onSave: v => {
      const types = ['viviendas', 'locales', 'garajes'].filter(k => v[k]);
      if (!types.length) { toast('Elige al menos un tipo'); return false; }
      Object.assign(t, { types, minPrice: v.minPrice || 0, maxPrice: v.maxPrice || 0, minSize: v.minSize || 0, minGrossYield: v.minGrossYield || 0, minNetYield: v.minNetYield || 0, ltv: v.ltv ?? 0, rate: v.rate ?? 0, years: v.years || 25 });
      S().settings.purchaseCostsPct = v.purchaseCostsPct ?? 10;
      S().settings.apprRate = v.apprRate ?? 3;
      store.save();
    },
    onClose: render,
  });
}

function zonesSheet() {
  const draw = () => {
    const t = S().thesis;
    return `<div class="form-note" style="margin:0 6px 12px">Cada zona usa el «slug» de la URL de cada portal. Para sacarlo, haz una búsqueda en el portal y copia el trozo de la URL: idealista.com/venta-viviendas/<b>madrid-madrid</b>/, fotocasa.es/es/comprar/viviendas/<b>madrid-capital</b>/…, pisos.com/venta/pisos-<b>madrid</b>/</div>
      <div class="card flush">${t.zones.map(z => `<div class="row tap" data-zone="${z.id}"><div class="grow"><div class="t">${esc(z.name)}</div><div class="st">${esc([z.idealista, z.fotocasa, z.pisos].filter(Boolean).join(' · '))}</div></div>${icon('chev')}</div>`).join('') || '<div class="empty small">Sin zonas</div>'}</div>
      <button class="btn block" data-zone="new">${icon('plus')} Añadir zona</button>`;
  };
  const mount = sheet => sheet.querySelectorAll('[data-zone]').forEach(b => b.addEventListener('click', () => zoneForm(b.dataset.zone === 'new' ? null : S().thesis.zones.find(z => z.id === b.dataset.zone))));
  openSheet({ title: 'Zonas objetivo', html: draw(), onMount: mount, onClose: render });
}

function zoneForm(z) {
  const isNew = !z;
  const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  openForm({
    title: isNew ? 'Nueva zona' : z.name, values: z || {},
    groups: [{ fields: [
      { key: 'name', label: 'Nombre', placeholder: 'Valencia' },
      { key: 'idealista', label: 'Slug Idealista', placeholder: 'valencia-valencia' },
      { key: 'fotocasa', label: 'Slug Fotocasa', placeholder: 'valencia-capital' },
      { key: 'pisos', label: 'Slug pisos.com', placeholder: 'valencia' },
    ], note: 'Si dejas los slugs vacíos, se generan a partir del nombre (formato ciudad-provincia de Idealista y ciudad-capital de Fotocasa). Revisa que el enlace abre la zona correcta.' }],
    onSave: v => {
      if (!v.name) return false;
      const sl = slug(v.name);
      v.idealista = v.idealista || `${sl}-${sl}`;
      v.fotocasa = v.fotocasa || `${sl}-capital`;
      v.pisos = v.pisos || sl;
      if (isNew) S().thesis.zones.push({ id: uid(), ...v }); else Object.assign(S().thesis.zones.find(x => x.id === z.id), v);
      store.save();
    },
    onDelete: isNew ? null : () => { S().thesis.zones = S().thesis.zones.filter(x => x.id !== z.id); store.save(); },
    onClose: () => { render(); zonesSheet(); },
  });
}

function dealForm(d) {
  const isNew = !d;
  const t = S().thesis;
  d = d || { type: t.types[0], zone: t.zones[0]?.name || '', status: 'analizando' };
  openForm({
    title: isNew ? 'Analizar anuncio' : 'Editar anuncio', values: d,
    groups: [
      ...(isNew ? [{ title: 'Pegar anuncio (opcional)', fields: [{ key: 'paste', label: 'Pega el enlace o el texto del anuncio y rellenaré precio y m²', type: 'textarea', placeholder: 'https://www.idealista.com/inmueble/…' }] }] : []),
      { title: 'Anuncio', fields: [
        { key: 'title', label: 'Título', placeholder: 'Piso 3 hab. Chamberí' },
        { key: 'url', label: 'Enlace', type: 'url' },
        { key: 'type', label: 'Tipo', type: 'select', options: [['viviendas', 'Vivienda'], ['locales', 'Local'], ['garajes', 'Garaje']] },
        { key: 'zone', label: 'Zona', type: 'select', options: [...t.zones.map(z => z.name), 'Otra'] },
        { key: 'price', label: 'Precio', type: 'number', suffix: '€' },
        { key: 'size', label: 'Superficie', type: 'number', suffix: 'm²' },
      ] },
      { title: 'Supuestos de alquiler y gastos', fields: [
        { key: 'rent', label: 'Renta estimada', type: 'number', suffix: '€/mes' },
        { key: 'community', label: 'Comunidad', type: 'number', suffix: '€/mes' },
        { key: 'ibi', label: 'IBI', type: 'number', suffix: '€/año' },
        { key: 'insurance', label: 'Seguro', type: 'number', suffix: '€/año' },
        { key: 'reform', label: 'Reforma', type: 'number', suffix: '€' },
      ], note: 'Para estimar la renta, busca comparables en la sección de alquiler del mismo portal y zona.' },
      { title: 'Seguimiento', fields: [
        { key: 'status', label: 'Estado', type: 'select', options: ['analizando', 'visitar', 'oferta', 'descartado', 'comprado'] },
        { key: 'notes', label: 'Notas', type: 'textarea' },
      ] },
    ],
    onMount: sheet => {
      const ta = sheet.querySelector('[name=paste]');
      ta?.addEventListener('input', () => {
        const p = parseListing(ta.value);
        const set = (k, v) => { const el = sheet.querySelector(`[name=${k}]`); if (el && v != null && !el.value) el.value = typeof v === 'number' ? String(v) : v; };
        set('price', p.price); set('size', p.size); set('url', p.url); set('title', p.title);
        if (p.type) sheet.querySelector('[name=type]').value = p.type;
        if (p.portal) toast(`Detectado anuncio de ${p.portal}`);
      });
    },
    onSave: v => {
      delete v.paste;
      if (!v.price) { toast('Introduce al menos el precio'); return false; }
      v.portal = /idealista/.test(v.url) ? 'Idealista' : /fotocasa/.test(v.url) ? 'Fotocasa' : /pisos\.com/.test(v.url) ? 'pisos.com' : (v.url ? 'Otro' : '');
      let id = d.id;
      if (isNew) { id = uid(); S().deals.push({ id, ...v, created: new Date().toISOString() }); }
      else Object.assign(S().deals.find(x => x.id === d.id), v);
      store.save();
      setTimeout(() => dealDetail(id), 50);
    },
    onDelete: isNew ? null : () => { S().deals = S().deals.filter(x => x.id !== d.id); store.save(); },
    onClose: render,
  });
}

function dealDetail(id) {
  const d = S().deals.find(x => x.id === id);
  if (!d) return;
  const a = analyzeDeal(d);
  const vl = { good: ['good', 'Encaja con tu tesis', 'check'], warn: ['warn', 'Revisar', 'clock'], crit: ['crit', 'No encaja', 'x'] }[a.verdict];
  openSheet({
    title: d.title || 'Anuncio', onClose: render,
    right: { label: 'Editar', onClick: () => { closeSheet(); setTimeout(() => dealForm(d), 30); } },
    html: `
      <div class="card"><div class="fit"><div class="score num" style="color:var(--${vl[0] === 'good' ? 'good-text' : vl[0] === 'warn' ? 'warning-text' : 'critical'})">${a.score}</div><div><span class="pill ${vl[0]}">${icon(vl[2])} ${vl[1]}</span><div class="small muted" style="margin-top:4px">Puntuación sobre 100 frente a tu tesis</div></div></div>
        <div style="margin-top:12px;display:grid;gap:6px">${a.checks.map(c => `<div class="small" style="display:flex;gap:8px;align-items:center"><span class="pill ${c.ok ? 'good' : 'crit'}" style="padding:2px 4px">${icon(c.ok ? 'check' : 'x')}</span>${esc(c.label)}</div>`).join('')}</div>
      </div>
      <div class="kpis">
        <div class="kpi" style="background:var(--card)"><div class="l">Bruta</div><div class="v num">${pct(a.gross)}</div></div>
        <div class="kpi"><div class="l">Neta</div><div class="v num">${pct(a.net)}</div></div>
        <div class="kpi"><div class="l">Cash-on-cash</div><div class="v num">${pct(a.coc)}</div></div>
      </div>
      <div class="card flush" style="margin-top:14px">
        ${[['Precio', eur(d.price)], ['€/m²', a.ppm2 ? eur(a.ppm2) : '—'], ['Gastos de compra', eur(a.purchaseCosts)], ['Reforma', eur(d.reform)], ['Inversión total', eur(a.totalCost)], ['Hipoteca (' + S().thesis.ltv + '%)', eur(a.loan)], ['Capital propio necesario', eur(a.equity)], ['Cuota mensual', eur(a.pay)], ['Renta anual', eur((d.rent || 0) * 12)], ['Gastos operativos anuales', '−' + eur(a.opex)], ['NOI (renta − gastos)', eur(a.noi)], ['Cash flow anual tras hipoteca', signed(a.cashflow)]]
          .map(([l, v]) => `<div class="row" style="min-height:42px"><div class="grow small">${l}</div><div class="r num small" style="font-weight:600">${v}</div></div>`).join('')}
      </div>
      ${d.url ? `<a class="btn secondary block" href="${esc(d.url)}" target="_blank" rel="noopener">${icon('ext')} Abrir anuncio en ${esc(d.portal || 'el portal')}</a>` : ''}
      ${d.notes ? `<p class="small muted">${esc(d.notes)}</p>` : ''}`,
  });
}

// ------------------------------- ACCIONES -------------------------------
function renderStocks() {
  const unread = S().alerts.filter(a => !a.read).length;
  const seg = `<div class="segmented">${[['portfolio', 'Cartera'], ['alerts', `Alertas${unread ? ` (${unread})` : ''}`], ['ideas', 'Ideas']].map(([k, l]) => `<button data-action="st-sub" data-v="${k}" class="${ui.st === k ? 'active' : ''}">${l}</button>`).join('')}</div>`;
  view.innerHTML = demoBanner() + seg + '<div id="st-body"></div>';
  const body = view.querySelector('#st-body');
  ({ portfolio: renderPortfolio, alerts: renderAlerts, ideas: renderIdeas })[ui.st](body);
}

function renderPortfolio(el) {
  const s = S();
  const rows = s.holdings.map(h => ({ h, ...holdingValue(h) })).sort((a, b) => b.value - a.value);
  const tot = rows.reduce((a, r) => ({ v: a.v + r.value, c: a.c + r.cost, d: a.d + r.dayChg }), { v: 0, c: 0, d: 0 });
  const anyDemo = rows.some(r => r.demo);
  el.innerHTML = `
    <div class="card">
      <div class="hero-label">Valor cartera</div>
      <div class="hero-value num">${eur(tot.v)}</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap">
        <span class="delta ${tot.d >= 0 ? 'up' : 'down'}">${signed(tot.d)} hoy</span>
        <span class="delta ${tot.v - tot.c >= 0 ? 'up' : 'down'}">${signed(tot.v - tot.c)} (${pct(tot.c ? (tot.v / tot.c - 1) * 100 : 0)}) total</span>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px">
        <span class="tiny muted">${anyDemo ? 'Precios de ejemplo. Configura Finnhub en Ajustes.' : 'Actualizado ' + timeAgo(s.quotesUpdated)}</span>
        <button class="btn secondary sm" data-action="refresh-quotes">${icon('refresh')} Actualizar</button>
      </div>
    </div>
    ${(() => {
      const by = {};
      rows.forEach(r => { const k = r.h.broker || 'Sin bróker'; by[k] = by[k] || { v: 0, c: 0, n: 0 }; by[k].v += r.value; by[k].c += r.cost; by[k].n++; });
      const ks = Object.keys(by);
      return ks.length > 1 ? `<div class="section-title"><h2>Por bróker</h2></div><div class="card flush">${ks.sort((a, b) => by[b].v - by[a].v).map(k => `<div class="row" style="min-height:48px"><div class="grow"><div class="t">${esc(k)}</div><div class="st">${by[k].n} posiciones</div></div><div class="r"><div class="t num">${eur(by[k].v)}</div><div class="tiny ${by[k].v >= by[k].c ? 'delta up' : 'delta down'}">${signed(by[k].v - by[k].c)}</div></div></div>`).join('')}</div>` : '';
    })()}
    <div class="section-title"><h2>Posiciones</h2><button class="link" data-action="add-holding">Añadir</button></div>
    <div class="card flush">${rows.length ? rows.map(r => {
      const pl = r.cost ? (r.value / r.cost - 1) * 100 : 0;
      const cls = r.dp == null ? 'flat' : r.dp > 0.05 ? 'up' : r.dp < -0.05 ? 'down' : 'flat';
      const alertOn = r.h.movePct || r.h.above || r.h.below;
      return `<div class="row tap" data-action="edit-holding" data-id="${r.h.id}">
        <div class="avatar">${esc(r.h.ticker.slice(0, 4))}</div>
        <div class="grow"><div class="t">${esc(r.h.name || r.h.ticker)}</div><div class="st">${r.h.broker ? esc(r.h.broker) + ' · ' : ''}${r.shares ? `${r.h.sharesEstimated ? '≈' : ''}${fmtShares(r.shares)}${r.live ? ' × ' + money(r.price, r.h.currency) : ' acc.'}` : (r.h.noQuote ? 'sin cotización' : 'valor manual')} · <span style="color:${pl >= 0 ? 'var(--good-text)' : 'var(--critical)'}">${signed(pl, v => pct(v))}</span>${alertOn ? ' · 🔔' : ''}</div></div>
        <div class="r"><div class="t num">${eur(r.value)}</div><span class="chg ${cls} num">${r.dp == null ? '—' : (r.dp > 0 ? '+' : '') + r.dp.toFixed(2) + '%'}</span></div>
      </div>`;
    }).join('') : '<div class="empty small"><b>Sin posiciones</b>Añade tus acciones con su ticker (p. ej. AAPL, MSFT).</div>'}</div>
    <p class="tiny muted" style="margin:0 4px">El plan gratuito de Finnhub cubre bien EE. UU.; para acciones europeas usa su ADR o el ticker de EE. UU. si lo tienen (ASML, SAP…). Las posiciones sin nº de acciones usan el valor manual; al recibir la primera cotización se estima el nº de acciones (≈) y a partir de ahí se actualizan solas.</p>`;
}

function holdingForm(h) {
  const isNew = !h;
  h = h || { currency: 'USD', movePct: S().settings.defaultMovePct };
  openForm({
    title: isNew ? 'Nueva posición' : h.ticker, values: h,
    groups: [
      { fields: [
        { key: 'ticker', label: 'Ticker', placeholder: 'AAPL' },
        { key: 'name', label: 'Nombre', placeholder: 'Apple' },
        { key: 'broker', label: 'Bróker', placeholder: 'Trading 212…' },
        { key: 'shares', label: 'Nº de acciones', type: 'number' },
        { key: 'costEur', label: 'Coste total', type: 'number', suffix: '€' },
        { key: 'currency', label: 'Divisa de cotización', type: 'select', options: ['USD', 'EUR', 'GBP', 'CHF'] },
        { key: 'manualValue', label: 'Valor actual (manual)', type: 'number', suffix: '€' },
        { key: 'noQuote', label: 'Sin cotización automática', type: 'checkbox' },
      ], note: 'Con nº de acciones y ticker de EE. UU. el valor se actualiza solo. Si no, se usa el valor manual: márcalo «sin cotización» para GDR, ETC europeos o empresas no cotizadas.' },
      { title: 'Alertas', fields: [
        { key: 'movePct', label: 'Movimiento diario ≥', type: 'number', suffix: '%' },
        { key: 'above', label: 'Avisar si sube de', type: 'number' },
        { key: 'below', label: 'Avisar si baja de', type: 'number' },
      ], note: 'Se comprueban cada vez que actualizas precios (al abrir la app o con el botón Actualizar).' },
      { fields: [{ key: 'notes', label: 'Tesis / notas', type: 'textarea', placeholder: '¿Por qué la tengo? ¿Cuándo vendería?' }] },
    ],
    onSave: v => {
      if (!v.ticker && !v.name) { toast('Ticker o nombre'); return false; }
      if (!v.shares && v.manualValue == null) { toast('Nº de acciones o valor manual'); return false; }
      v.ticker = (v.ticker || v.name).toUpperCase();
      if (!isNew && v.shares !== h.shares) v.sharesEstimated = false;
      if (isNew) S().holdings.push({ id: uid(), ...v }); else Object.assign(S().holdings.find(x => x.id === h.id), v);
      store.save();
    },
    onDelete: isNew ? null : () => { S().holdings = S().holdings.filter(x => x.id !== h.id); store.save(); },
    onClose: render,
  });
}

function renderAlerts(el) {
  const s = S();
  const lvl = { good: ['good', 'up'], crit: ['crit', 'down'], info: ['info', 'target'], idea: ['info', 'bulb'] };
  const notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px">
      <button class="btn secondary sm" data-action="refresh-quotes">${icon('refresh')} Comprobar ahora</button>
      ${s.alerts.some(a => !a.read) ? '<button class="btn ghost sm" data-action="read-all">Marcar leídas</button>' : ''}
      ${notifState === 'default' ? '<button class="btn ghost sm" data-action="enable-notif">Activar avisos</button>' : ''}
    </div>
    <div class="card flush">${s.alerts.length ? s.alerts.slice(0, 80).map(a => {
      const [c, ic] = lvl[a.level] || lvl.info;
      return `<div class="alert-item ${a.read ? '' : 'unread'}" data-action="read-alert" data-id="${a.id}">
        <div class="ic pill ${c}" style="padding:0">${icon(ic)}</div>
        <div style="flex:1;min-width:0"><div class="t" style="font-weight:600">${esc(a.ticker || 'Nota')}${a.source ? ` <span class="tiny muted">· ${esc(a.source)}</span>` : ''}</div><div class="small">${esc(a.message)}</div><div class="tiny muted" style="margin-top:2px">${timeAgo(a.ts)}</div></div>
      </div>`;
    }).join('') : '<div class="empty small"><b>Sin alertas</b>Configura umbrales en cada posición (movimiento diario %, precio objetivo) y precios de entrada en tus ideas.</div>'}</div>
    ${s.alerts.length ? '<button class="btn ghost block sm" data-action="clear-alerts">Borrar historial</button>' : ''}
    <p class="tiny muted" style="margin:12px 4px">En iPhone, los avisos funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o posterior) y se comprueban al abrirla. Para recibir alertas con la app cerrada habría que añadir un pequeño servidor; lo vemos en la siguiente iteración si lo quieres.</p>`;
}

const IDEA_STATUS = { idea: ['Idea', 'neutral'], watching: ['Vigilando', 'info'], bought: ['Comprada', 'good'], discarded: ['Descartada', 'crit'] };
function renderIdeas(el) {
  const s = S();
  const list = s.ideas.filter(i => ui.ideaFilter === 'all' || (ui.ideaFilter === 'active' ? !['discarded', 'bought'].includes(i.status) : true))
    .sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  el.innerHTML = `
    <div class="btn-row" style="margin-bottom:12px">
      <button class="btn sm" data-action="add-idea">${icon('plus')} Nueva idea</button>
      <button class="btn secondary sm" data-action="import-claude">Importar de Claude</button>
    </div>
    <div class="segmented" style="margin-top:0">${[['active', 'Activas'], ['all', 'Todas']].map(([k, l]) => `<button data-action="idea-filter" data-v="${k}" class="${ui.ideaFilter === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    ${list.map(i => {
      const q = s.quotes[i.ticker];
      const [sl, sc] = IDEA_STATUS[i.status] || IDEA_STATUS.idea;
      const dist = q && i.entry ? (q.c / i.entry - 1) * 100 : null;
      const up = q && i.target ? (i.target / q.c - 1) * 100 : null;
      return `<div class="card tap" data-action="edit-idea" data-id="${i.id}" style="cursor:pointer">
        <div style="display:flex;align-items:center;gap:10px">
          <div class="avatar">${esc((i.ticker || '?').slice(0, 4))}</div>
          <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(i.name || i.ticker)}</div><div class="small muted">${q ? money(q.c, 'USD').replace('US$', '$') + (q.dp != null ? ` · ${q.dp > 0 ? '+' : ''}${q.dp.toFixed(2)}%` : '') : 'Sin cotización'}${i.source ? ' · ' + esc(i.source) : ''}</div></div>
          <span class="pill ${sc}" style="padding:3px 9px;font-size:12px">${sl}</span>
        </div>
        ${i.thesis ? `<p class="small" style="margin:10px 0 0">${esc(i.thesis)}</p>` : ''}
        ${(i.entry || i.target) ? `<div style="display:flex;gap:16px;margin-top:10px" class="small">
          ${i.entry ? `<div><span class="muted">Entrada</span> <b class="num">${i.entry}</b>${dist !== null ? ` <span class="muted">(${dist >= 0 ? 'a ' + pct(dist) + ' por encima' : pct(-dist) + ' por debajo'})</span>` : ''}</div>` : ''}
          ${i.target ? `<div><span class="muted">Objetivo</span> <b class="num">${i.target}</b>${up !== null ? ` <span class="muted">(${signed(up, v => pct(v))})</span>` : ''}</div>` : ''}
        </div>` : ''}
      </div>`;
    }).join('') || '<div class="card empty"><b>Sin ideas</b>Añade ideas de inversión o impórtalas desde una conversación con Claude.</div>'}`;
}

function ideaForm(i) {
  const isNew = !i;
  i = i || { status: 'idea', source: 'Propia' };
  openForm({
    title: isNew ? 'Nueva idea' : (i.ticker || 'Idea'), values: i,
    groups: [
      { fields: [
        { key: 'ticker', label: 'Ticker', placeholder: 'GOOGL' },
        { key: 'name', label: 'Nombre' },
        { key: 'status', label: 'Estado', type: 'select', options: Object.entries(IDEA_STATUS).map(([k, [l]]) => [k, l]) },
        { key: 'entry', label: 'Precio de entrada', type: 'number' },
        { key: 'target', label: 'Precio objetivo', type: 'number' },
        { key: 'source', label: 'Origen', placeholder: 'Claude, propia, newsletter…' },
      ], note: 'Si la cotización cae hasta tu precio de entrada, recibirás una alerta.' },
      { fields: [{ key: 'thesis', label: 'Tesis', type: 'textarea', placeholder: 'Por qué, catalizadores, riesgos…' }] },
    ],
    onSave: v => {
      if (!v.ticker && !v.name) { toast('Ticker o nombre'); return false; }
      v.ticker = (v.ticker || '').toUpperCase();
      if (isNew) S().ideas.push({ id: uid(), ...v, created: new Date().toISOString() }); else Object.assign(S().ideas.find(x => x.id === i.id), v);
      store.save();
    },
    onDelete: isNew ? null : () => { S().ideas = S().ideas.filter(x => x.id !== i.id); store.save(); },
    onClose: render,
  });
}

const CLAUDE_FORMAT = `{
  "ideas": [{ "ticker": "NVDA", "name": "Nvidia", "thesis": "…", "entry": 120, "target": 170 }],
  "alerts": [{ "ticker": "AAPL", "message": "Resultados el jueves; ojo a márgenes." }],
  "deals": [{ "title": "Piso 2 hab.", "url": "https://…", "price": 140000, "size": 65, "rent": 850, "type": "viviendas", "zone": "Madrid" }]
}`;
function importClaudeSheet() {
  openSheet({
    title: 'Importar datos', onClose: render,
    right: { label: 'Importar', onClick: sheet => {
      try {
        const txt = sheet.querySelector('textarea').value;
        const json = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
        // Si aún hay datos de ejemplo y llegan datos reales, se borran los de ejemplo primero
        if (S().demo && ['accounts', 'properties', 'holdings', 'liabilities'].some(k => json[k]?.length)) store.resetEmpty();
        const s = S(); let n = 0;
        const num = v => (v === '' || v == null) ? null : Number(v);
        // Altas o actualizaciones (por nombre/ticker) para poder reimportar sin duplicar
        const upsert = (list, x, match) => { const cur = list.find(match); if (cur) Object.assign(cur, x); else list.push({ id: uid(), ...x }); n++; };
        (json.accounts || []).forEach(x => upsert(s.accounts, { currency: 'EUR', category: 'cash', ...x, value: num(x.value), updated: monthKey() }, a => a.name === x.name));
        (json.liabilities || []).forEach(x => upsert(s.liabilities, { ...x, balance: num(x.balance), payment: num(x.payment) }, a => a.name === x.name));
        (json.properties || []).forEach(x => {
          const { extras, ...rest } = x;
          const exists = s.properties.some(a => a.name === x.name);
          const data = exists ? { ...rest } : { type: 'vivienda', rentDay: 5, reviewType: 'IPC', noticeDays: 30, ...rest };
          if (x.fixedExpenses) data.fixedExpenses = x.fixedExpenses.map(f => ({ id: uid(), freq: 'monthly', ...f, amount: num(f.amount) }));
          else if (!exists) data.fixedExpenses = [];
          upsert(s.properties, data, a => a.name === x.name);
          const pr = s.properties.find(a => a.name === x.name);
          // Gastos puntuales: [{ "month": "2026-03", "concept": "Fontanero", "amount": 180, "category": "Reparación y mantenimiento" }]
          (extras || []).forEach(g => {
            if (!g.month) return;
            s.ledger[g.month] = s.ledger[g.month] || {};
            const e = s.ledger[g.month][pr.id] = s.ledger[g.month][pr.id] || { collected: false, amount: rentAt(pr, g.month), extras: [], extrasOnly: true };
            e.extras = e.extras || [];
            if (!e.extras.some(z => z.concept === g.concept && Number(z.amount) === Number(g.amount))) e.extras.push({ id: uid(), concept: g.concept, amount: num(g.amount), category: g.category || 'Otros' });
          });
        });
        (json.holdings || []).forEach(x => upsert(s.holdings, { currency: 'USD', movePct: s.settings.defaultMovePct, ...x, ticker: String(x.ticker || '').toUpperCase() }, a => a.ticker === String(x.ticker || '').toUpperCase() && (a.broker || '') === (x.broker || '')));
        // Historial de cobros opcional: { "2026-11": { "Piso Centro": true } }
        Object.entries(json.collections || {}).forEach(([mk, byName]) => Object.entries(byName).forEach(([name, paid]) => {
          const pr = s.properties.find(p => p.name === name); if (!pr) return;
          s.ledger[mk] = s.ledger[mk] || {};
          const prev = s.ledger[mk][pr.id];
          s.ledger[mk][pr.id] = { ...(prev || {}), collected: !!paid, amount: rentAt(pr, mk), date: paid ? `${mk}-${String(pr.rentDay || 1).padStart(2, '0')}` : null, extras: prev?.extras || [] };
          delete s.ledger[mk][pr.id].extrasOnly;
        }));
        if (json.thesis) Object.assign(s.thesis, json.thesis, { zones: (json.thesis.zones || s.thesis.zones).map(z => ({ id: uid(), ...z })) });
        (json.ideas || []).forEach(x => { s.ideas.push({ id: uid(), status: 'idea', source: 'Claude', created: new Date().toISOString(), ...x, ticker: (x.ticker || '').toUpperCase() }); n++; });
        (json.alerts || []).forEach(x => { s.alerts.unshift({ id: uid(), level: 'idea', source: 'Claude', ts: new Date().toISOString(), read: false, ...x }); n++; });
        (json.deals || []).forEach(x => { s.deals.push({ id: uid(), status: 'analizando', created: new Date().toISOString(), ...x }); n++; });
        store.save(); closeSheet(); toast(`${n} elementos importados`);
      } catch (e) { toast('No es un JSON válido'); }
    } },
    html: `<p class="small muted" style="margin:0 4px 10px">Pega aquí el bloque que te prepare Claude: tus inmuebles, posiciones o cuentas, o ideas, alertas y oportunidades. Si reimportas un elemento con el mismo nombre o ticker, se actualiza en vez de duplicarse.</p>
      <div class="form-group"><div class="field textarea"><textarea style="min-height:180px;font-family:ui-monospace,monospace;font-size:13px" placeholder='${esc(CLAUDE_FORMAT)}'></textarea></div></div>
      <details class="table-view"><summary>Ver formato</summary><pre class="tiny" style="white-space:pre-wrap;background:var(--card);padding:10px;border-radius:10px">${esc(CLAUDE_FORMAT)}</pre></details>`,
  });
}

// ------------------------------- AJUSTES -------------------------------
function settingsSheet() {
  const s = S();
  openForm({
    title: 'Ajustes', values: { ...s.settings, usd: s.settings.fx.USD, gbp: s.settings.fx.GBP },
    groups: [
      { title: 'Cotizaciones', fields: [
        { key: 'finnhubKey', label: 'API key Finnhub', type: 'password', placeholder: 'Pega tu key' },
        { key: 'defaultMovePct', label: 'Alerta por defecto', type: 'number', suffix: '%' },
      ], note: 'Crea una key gratuita en <a href="https://finnhub.io/register" target="_blank" rel="noopener">finnhub.io/register</a> (60 consultas/min). Se guarda solo en este dispositivo.' },
      { title: 'Tipos de cambio (1 € = …)', fields: [
        { key: 'usd', label: 'USD', type: 'number' },
        { key: 'gbp', label: 'GBP', type: 'number' },
      ], note: `Se actualizan solos con los datos del BCE al refrescar las cotizaciones. ${s.settings.fxUpdated ? 'Última actualización: ' + timeAgo(s.settings.fxUpdated) + '.' : ''}` },
    ],
    extraHtml: `
      <div class="form-group-title">Datos</div>
      <button class="btn block" data-x="paste" style="margin-bottom:8px">Pegar datos de Claude</button>
      <div class="btn-row" style="margin-bottom:8px"><button class="btn secondary sm" data-x="export">Exportar copia</button><button class="btn secondary sm" data-x="import">Importar copia</button></div>
      <input type="file" accept="application/json,.json" id="import-file" hidden>
      <div class="form-note" style="margin:0 6px 14px">Tus datos viven solo en este iPhone (en el almacenamiento de Safari). Exporta una copia de vez en cuando y guárdala en iCloud Drive.</div>
      <div class="btn-row" style="margin-bottom:8px"><button class="btn ghost sm" data-x="empty">Empezar de cero</button><button class="btn ghost sm" data-x="demo">Cargar ejemplo</button></div>
      <div class="form-group-title" style="margin-top:18px">Instalar en el iPhone</div>
      <div class="card small">Abre la web en Safari → botón Compartir → «Añadir a pantalla de inicio». Se abrirá a pantalla completa como una app.</div>`,
    onMount: sheet => {
      sheet.querySelector('[data-x=export]').onclick = () => {
        const blob = new Blob([JSON.stringify(S(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `mis-inversiones-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
      };
      sheet.querySelector('[data-x=paste]').onclick = () => { closeSheet(); setTimeout(importClaudeSheet, 30); };
      const file = sheet.querySelector('#import-file');
      sheet.querySelector('[data-x=import]').onclick = () => file.click();
      file.onchange = async () => {
        try { const j = JSON.parse(await file.files[0].text()); if (!j.version) throw 0; store.replace(j); toast('Copia restaurada'); closeSheet(); }
        catch { toast('Archivo no válido'); }
      };
      sheet.querySelector('[data-x=empty]').onclick = () => { if (confirm('Se borrarán todos los datos (se mantiene la API key). ¿Continuar?')) { store.resetEmpty(); closeSheet(); toast('Datos borrados'); } };
      sheet.querySelector('[data-x=demo]').onclick = () => { if (confirm('Se reemplazarán tus datos por los de ejemplo. ¿Continuar?')) { store.resetDemo(); closeSheet(); } };
    },
    onSave: v => {
      const st = S().settings;
      st.finnhubKey = v.finnhubKey; st.defaultMovePct = v.defaultMovePct ?? 3;
      if (v.usd) st.fx.USD = v.usd; if (v.gbp) st.fx.GBP = v.gbp;
      store.save(); toast('Ajustes guardados');
      if (v.finnhubKey) setTimeout(doRefresh, 200);
    },
    onClose: render,
  });
}

// ------------------------------- Acciones -------------------------------
let refreshing = false;
async function doRefresh(silent = false) {
  if (refreshing) return;
  if (!S().settings.finnhubKey) { if (!silent) { toast('Añade tu API key de Finnhub en Ajustes'); settingsSheet(); } return; }
  refreshing = true;
  if (!silent) toast('Actualizando precios…', 8000);
  try {
    // al recibir precios reales se eliminan los de ejemplo
    Object.keys(S().quotes).forEach(k => { if (S().quotes[k].demo) delete S().quotes[k]; });
    const r = await refreshQuotes();
    if (!silent || r.newAlerts.length) toast(r.errors.length ? `${r.updated} actualizados · ${r.errors[0]}` : `${r.updated} cotizaciones actualizadas${r.newAlerts.length ? ` · ${r.newAlerts.length} alertas nuevas` : ''}`, 3500);
    notify(r.newAlerts);
  } catch (e) { if (!silent) toast(e.message, 3500); }
  refreshing = false;
  render();
}

const actions = {
  'open-settings': settingsSheet,
  'hide-demo': () => { S().demo = false; store.save(); render(); },
  'add-account': () => accountForm(),
  'add-liability': () => liabilityForm(),
  'open-item': el => {
    const { kind, id } = el.dataset;
    if (kind === 'account') accountForm(S().accounts.find(a => a.id === id));
    else if (kind === 'liability') liabilityForm(S().liabilities.find(a => a.id === id));
    else if (kind === 'property' || kind === 'mortgage') propertyDetail(id);
    else if (kind === 'holding') holdingForm(S().holdings.find(h => h.id === id));
  },
  're-sub': el => { ui.re = el.dataset.v; render(); },
  'st-sub': el => { ui.st = el.dataset.v; render(); },
  'month': el => { ui.month = addMonths(ui.month, Number(el.dataset.v)); render(); },
  'toggle-paid': el => togglePaid(el.dataset.id),
  'add-extra': el => extraForm(el.dataset.id),
  'edit-extra': el => extraForm(el.dataset.id, el.dataset.x),
  'edit-month': el => monthAdjustForm(el.dataset.id),
  'add-property': () => propertyForm(),
  'edit-property': el => propertyForm(S().properties.find(p => p.id === el.dataset.id)),
  'open-property': el => propertyDetail(el.dataset.id),
  'lever-mode': el => { ui.lever = el.dataset.v; render(); },
  'edit-thesis': thesisForm,
  'edit-zones': zonesSheet,
  'new-deal': () => dealForm(),
  'open-deal': el => dealDetail(el.dataset.id),
  'refresh-quotes': () => doRefresh(),
  'add-holding': () => holdingForm(),
  'edit-holding': el => holdingForm(S().holdings.find(h => h.id === el.dataset.id)),
  'read-all': () => { S().alerts.forEach(a => a.read = true); store.save(); render(); },
  'read-alert': el => { const a = S().alerts.find(x => x.id === el.dataset.id); if (a && !a.read) { a.read = true; store.save(); render(); } },
  'clear-alerts': () => { if (confirm('¿Borrar todas las alertas?')) { S().alerts = []; store.save(); render(); } },
  'enable-notif': async () => { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Avisos activados' : 'Avisos no permitidos'); render(); },
  'add-idea': () => ideaForm(),
  'edit-idea': el => ideaForm(S().ideas.find(i => i.id === el.dataset.id)),
  'idea-filter': el => { ui.ideaFilter = el.dataset.v; render(); },
  'import-claude': importClaudeSheet,
};

document.addEventListener('click', e => {
  const tab = e.target.closest('.tabbar [data-tab]');
  if (tab) { ui.tab = tab.dataset.tab; render(); window.scrollTo({ top: 0 }); return; }
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) { e.preventDefault(); actions[el.dataset.action](el); }
});

// ------------------------------- Arranque -------------------------------
store.load();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// Refresco automático al abrir si los precios tienen más de 15 minutos
const stale = !S().quotesUpdated || Date.now() - new Date(S().quotesUpdated) > 15 * 60 * 1000;
if (S().settings.finnhubKey && stale) doRefresh(true);
else if (!S().settings.fxUpdated) fetchFx().then(render).catch(() => {});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S().settings.finnhubKey && Date.now() - new Date(S().quotesUpdated || 0) > 15 * 60 * 1000) doRefresh(true);
});
