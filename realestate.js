// Cálculos inmobiliarios: cobros/gastos por mes, rentabilidades, análisis de oportunidades y enlaces a portales.
import { get, monthKey, addMonths } from './store.js';

export function fixedForMonth(prop, mk) {
  const m = Number(mk.split('-')[1]);
  return (prop.fixedExpenses || []).filter(e => e.freq === 'monthly' || Number(e.month) === m)
    .map(e => ({ concept: e.name, amount: Number(e.amount) || 0 }));
}

/** Resumen de un inmueble en un mes */
export function propMonth(prop, mk) {
  const s = get();
  const pm0 = (prop.purchaseDate || '').slice(0, 7);
  if (pm0 && mk < pm0) return { expected: 0, collected: false, date: null, fixed: [], extras: [], mortgage: 0, expenses: 0, income: 0, net: 0, netExpected: 0, vacant: true, notOwned: true };
  const entry = s.ledger[mk]?.[prop.id] || {};
  const expected = entry.amount ?? rentAt(prop, mk);
  const collected = !!entry.collected;
  const fixed = fixedForMonth(prop, mk);
  const mortgage = Number(prop.mortgagePayment) || 0;
  const extras = entry.extras || [];
  const expenses = fixed.reduce((a, b) => a + b.amount, 0) + extras.reduce((a, b) => a + (Number(b.amount) || 0), 0) + mortgage;
  const income = collected ? expected : 0;
  return { expected, collected, date: entry.date, fixed, extras, mortgage, expenses, income, net: income - expenses, netExpected: expected - expenses, vacant: entry.vacant };
}

export function monthTotals(mk) {
  const s = get();
  const rows = s.properties.map(p => ({ p, ...propMonth(p, mk) })).filter(r => !r.notOwned);
  return {
    rows,
    expected: rows.reduce((a, r) => a + (r.vacant ? 0 : r.expected), 0),
    income: rows.reduce((a, r) => a + r.income, 0),
    expenses: rows.reduce((a, r) => a + r.expenses, 0),
    pending: rows.filter(r => !r.collected && !r.vacant),
  };
}

export function annualFixed(prop) {
  return (prop.fixedExpenses || []).reduce((a, e) => a + (Number(e.amount) || 0) * (e.freq === 'monthly' ? 12 : 1), 0);
}

export function propYields(prop) {
  const price = Number(prop.purchasePrice) || 0;
  const rent12 = (Number(prop.rent) || 0) * 12;
  const fixed = annualFixed(prop);
  const equity = (Number(prop.currentValue) || 0) - (Number(prop.mortgageBalance) || 0);
  const cash12 = rent12 - fixed - (Number(prop.mortgagePayment) || 0) * 12;
  return {
    gross: price ? rent12 / price * 100 : 0,
    net: price ? (rent12 - fixed) / price * 100 : 0,
    onValue: prop.currentValue ? (rent12 - fixed) / prop.currentValue * 100 : 0,
    equity, cash12,
    appreciation: price ? ((Number(prop.currentValue) || 0) / price - 1) * 100 : 0,
  };
}

export function mortgagePayment(principal, ratePct, years) {
  if (!principal || !years) return 0;
  const r = ratePct / 100 / 12, n = years * 12;
  if (!r) return principal / n;
  return principal * r / (1 - Math.pow(1 + r, -n));
}

/** Analiza una oportunidad contra la tesis */
export function analyzeDeal(d) {
  const t = get().thesis;
  const costsPct = Number(get().settings.purchaseCostsPct) || 10;
  const price = Number(d.price) || 0;
  const rent = Number(d.rent) || 0;
  const reform = Number(d.reform) || 0;
  const purchaseCosts = price * costsPct / 100;
  const totalCost = price + purchaseCosts + reform;
  const vacancy = 0.05, maint = 0.05; // 5% vacío + 5% mantenimiento sobre renta
  const opex = (Number(d.community) || 0) * 12 + (Number(d.ibi) || 0) + (Number(d.insurance) || 0) + rent * 12 * (vacancy + maint);
  const noi = rent * 12 - opex;
  const loan = price * (Number(t.ltv) || 0) / 100;
  const pay = mortgagePayment(loan, Number(t.rate) || 0, Number(t.years) || 25);
  const equity = totalCost - loan;
  const cashflow = noi - pay * 12;
  const r = {
    purchaseCosts, totalCost, opex, noi, loan, pay, equity, cashflow,
    gross: price ? rent * 12 / price * 100 : 0,
    net: totalCost ? noi / totalCost * 100 : 0,
    coc: equity > 0 ? cashflow / equity * 100 : 0,
    ppm2: d.size ? price / d.size : 0,
  };
  // Puntuación 0-100 frente a la tesis
  const checks = [];
  const add = (ok, weight, label, partial = null) => checks.push({ ok, weight, label, partial });
  add(r.gross >= t.minGrossYield, 30, `Rentab. bruta ${r.gross.toFixed(1)}% vs objetivo ${t.minGrossYield}%`, Math.min(1, r.gross / (t.minGrossYield || 1)));
  add(r.net >= t.minNetYield, 30, `Rentab. neta ${r.net.toFixed(1)}% vs objetivo ${t.minNetYield}%`, Math.min(1, Math.max(0, r.net) / (t.minNetYield || 1)));
  add(price <= t.maxPrice && price >= (t.minPrice || 0), 15, `Precio dentro del rango (${fmtK(t.minPrice)}-${fmtK(t.maxPrice)})`);
  add(!d.type || t.types.includes(d.type), 10, `Tipo de activo en tesis (${d.type || '—'})`);
  add(!d.zone || t.zones.some(z => z.name.toLowerCase() === String(d.zone).toLowerCase()), 10, `Zona objetivo (${d.zone || '—'})`);
  add(r.cashflow >= 0, 5, `Cash flow ${r.cashflow >= 0 ? 'positivo' : 'negativo'} con ${t.ltv}% LTV`);
  r.checks = checks;
  r.score = Math.round(checks.reduce((a, c) => a + c.weight * (c.ok ? 1 : (c.partial ?? 0) * 0.6), 0));
  r.verdict = r.score >= 75 ? 'good' : r.score >= 50 ? 'warn' : 'crit';
  return r;
}
const fmtK = v => v >= 1000 ? `${Math.round(v / 1000)}k€` : `${v || 0}€`;

const TYPE_LABEL = { viviendas: 'Viviendas', locales: 'Locales', garajes: 'Garajes' };
export const typeLabel = t => TYPE_LABEL[t] || t;

/** Enlaces de búsqueda filtrados para cada portal */
export function portalLinks() {
  const t = get().thesis;
  const out = [];
  for (const z of t.zones) {
    for (const type of t.types) {
      // Idealista: /venta-{tipo}/{zona}/con-precio-hasta_X,precio-desde_Y/
      const idf = [];
      if (t.maxPrice) idf.push(`precio-hasta_${t.maxPrice}`);
      if (t.minPrice) idf.push(`precio-desde_${t.minPrice}`);
      if (t.minSize && type !== 'garajes') idf.push(`metros-cuadrados-mas-de_${t.minSize}`);
      const idealista = z.idealista ? `https://www.idealista.com/venta-${type}/${z.idealista}/${idf.length ? 'con-' + idf.join(',') + '/' : ''}?ordenado-por=fecha-publicacion-desc` : null;
      // Fotocasa: /es/comprar/{tipo}/{zona}/todas-las-zonas/l?maxPrice=...
      const fq = new URLSearchParams();
      if (t.maxPrice) fq.set('maxPrice', t.maxPrice);
      if (t.minPrice) fq.set('minPrice', t.minPrice);
      if (t.minSize && type !== 'garajes') fq.set('minSurface', t.minSize);
      fq.set('sortType', 'publicationDate');
      const fotocasa = z.fotocasa ? `https://www.fotocasa.es/es/comprar/${type}/${z.fotocasa}/todas-las-zonas/l?${fq}` : null;
      // pisos.com: /venta/{pisos|locales|garajes}-{zona}/
      const pt = { viviendas: 'pisos', locales: 'locales', garajes: 'garajes' }[type];
      const pisos = z.pisos ? `https://www.pisos.com/venta/${pt}-${z.pisos}/` : null;
      out.push({ zone: z.name, type, links: [['Idealista', idealista], ['Fotocasa', fotocasa], ['pisos.com', pisos]].filter(l => l[1]) });
    }
  }
  return out;
}

/** Intenta extraer datos de un texto pegado de un anuncio (precio, m², portal) */
export function parseListing(text, url = '') {
  const out = {};
  const clean = text.replace(/\u00a0/g, ' ');
  const price = clean.match(/(\d{1,3}(?:[.\s]\d{3})+|\d{4,7})\s*€/);
  if (price) out.price = Number(price[1].replace(/[.\s]/g, ''));
  const size = clean.match(/(\d{2,4})\s*m(?:²|2)/i);
  if (size) out.size = Number(size[1]);
  const u = url || (clean.match(/https?:\/\/\S+/) || [])[0] || '';
  if (u) {
    out.url = u;
    out.portal = /idealista/.test(u) ? 'Idealista' : /fotocasa/.test(u) ? 'Fotocasa' : /pisos\.com/.test(u) ? 'pisos.com' : /habitaclia/.test(u) ? 'Habitaclia' : 'Otro';
    if (/local/.test(u)) out.type = 'locales'; else if (/garaje/.test(u)) out.type = 'garajes'; else out.type = 'viviendas';
  }
  const firstLine = clean.split('\n').map(l => l.trim()).find(l => l && !/^https?:/.test(l));
  if (firstLine) out.title = firstLine.slice(0, 80);
  return out;
}

// ======================= Palancas de rentabilidad, revisiones y gastos anuales =======================
const num = v => Number(v) || 0;
/** meses de a hasta b (b - a), con claves YYYY-MM */
export const monthDiff = (a, b) => {
  const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
};
const purchaseMonth = p => (p.purchaseDate || '').slice(0, 7) || null;

/** Renta vigente en un mes, según el historial de revisiones */
export function rentAt(p, mk) {
  const h = (p.rentHistory || []).filter(r => r.from <= mk).sort((a, b) => a.from.localeCompare(b.from));
  return h.length ? num(h[h.length - 1].rent) : num(p.rent);
}

/** Saldo de la hipoteca tras el pago del mes mk (sistema francés), a partir del saldo conocido en una fecha */
export function balanceAt(p, mk) {
  const B = num(p.mortgageBalance);
  if (!B) return 0;
  const r = num(p.mortgageRate) / 1200, pay = num(p.mortgagePayment);
  if (!pay) return B;
  const ref = p.mortgageBalanceDate || monthKey();
  const n = monthDiff(ref, mk);
  let b = B;
  if (n > 0) for (let i = 0; i < n && b > 0; i++) b = Math.max(0, b * (1 + r) - pay);
  else for (let i = 0; i < -n; i++) {
    b = (b + pay) / (1 + r);
    if (num(p.initialLoan) && b >= num(p.initialLoan)) { b = num(p.initialLoan); break; }
  }
  return b;
}

/** Desglose de la cuota de un mes en intereses y capital */
export function mortgageSplit(p, mk) {
  const pm = purchaseMonth(p);
  if (!num(p.mortgagePayment) || (pm && mk < pm)) return { interest: 0, principal: 0, payment: 0 };
  const before = balanceAt(p, addMonths(mk, -1));
  if (before <= 0) return { interest: 0, principal: 0, payment: 0 };
  const interest = before * num(p.mortgageRate) / 1200;
  const principal = Math.max(0, before - balanceAt(p, mk));
  return { interest, principal, payment: interest + principal };
}

/** Las tres palancas: cash flow, amortización de deuda y revalorización */
export function leverStats(p) {
  const s = get();
  const now = monthKey(), year = now.slice(0, 4);
  const price = num(p.purchasePrice), loan = num(p.initialLoan);
  const invested = price + num(p.purchaseCosts) + num(p.reformCost);
  const equity = invested - loan;
  const bal = balanceAt(p, now);
  const value = num(p.currentValue) || price;
  const pm = purchaseMonth(p);
  const years = p.purchaseDate ? Math.max(0.25, (Date.now() - new Date(p.purchaseDate)) / 31557600000) : null;

  // Próximos 12 meses (estimado)
  const cf12 = rentAt(p, now) * 12 - annualFixed(p) - num(p.mortgagePayment) * 12;
  const princ12 = Math.max(0, bal - balanceAt(p, addMonths(now, 12)));
  const appr = value - price;
  // La vista anual usa una revalorización esperada (% del valor actual); la plusvalía real se ve en «desde la compra»
  const apprRate = s.settings.apprRate ?? 3;
  const apprYear = value * apprRate / 100;

  // Año en curso (real): cash flow de los meses registrados + capital amortizado
  let cfYTD = 0, monthsYTD = 0;
  for (let m = 1; m <= Number(now.slice(5)); m++) {
    const mk = `${year}-${String(m).padStart(2, '0')}`;
    if (pm && mk < pm) continue;
    if (!s.ledger[mk]?.[p.id] || s.ledger[mk][p.id].extrasOnly) continue;
    cfYTD += propMonth(p, mk).net; monthsYTD++;
  }
  const decPrev = `${Number(year) - 1}-12`;
  const princYTD = num(p.mortgageBalance) ? Math.max(0, balanceAt(p, pm && pm > decPrev ? addMonths(pm, -1) : decPrev) - bal) : 0;

  // Desde la compra
  let cfApp = 0;
  Object.keys(s.ledger).forEach(mk => { if (mk <= now && s.ledger[mk][p.id] && !s.ledger[mk][p.id].extrasOnly && !(pm && mk < pm)) cfApp += propMonth(p, mk).net; });
  const cfAcc = cfApp + num(p.historicCashflow);
  const princAcc = loan ? Math.max(0, loan - bal) : 0;

  const annual = cf12 + princ12 + apprYear;
  const total = cfAcc + princAcc + appr;
  return {
    invested, equity, bal, value, apprRate, apprSinceYear: years ? appr / years : 0, years, ltv: value ? bal / value * 100 : 0,
    cf12, princ12, apprYear, annual, annualPct: equity > 0 ? annual / equity * 100 : null,
    cfYTD, monthsYTD, princYTD,
    cfAcc, princAcc, appr, apprPct: price ? appr / price * 100 : 0, total, totalPct: equity > 0 ? total / equity * 100 : null,
    missing: [
      !price && 'precio de compra', !p.purchaseDate && 'fecha de compra',
      !num(p.mortgageBalance) && !loan && !p.noMortgage && 'hipoteca (o marca «No tiene hipoteca»)',
      num(p.mortgageBalance) && !loan && 'importe inicial de la hipoteca',
      num(p.mortgageBalance) && !num(p.mortgageRate) && 'tipo de interés',
      num(p.mortgageBalance) && !num(p.mortgagePayment) && 'cuota de la hipoteca',
    ].filter(Boolean),
  };
}

const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const parseDate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
export const REVIEW_TYPES = [['IPC', 'IPC'], ['IRAV', 'Índice IRAV (INE)'], ['fijo', '% fijo pactado'], ['contrato', 'Según contrato'], ['ninguna', 'Sin actualización']];

/** Próxima revisión anual de la renta (aniversario del contrato) y fin de contrato */
export function reviewInfo(p) {
  if (!p.contractStart || p.reviewType === 'ninguna') return null;
  const start = parseDate(p.contractStart), today = startOfDay(new Date());
  const notice = num(p.noticeDays) || 30;
  const ann = y => new Date(y, start.getMonth(), start.getDate());
  let last = ann(today.getFullYear());
  if (last > today) last = ann(today.getFullYear() - 1);
  const next = ann(last.getFullYear() + 1);
  const lastReview = p.lastReview ? parseDate(p.lastReview) : null;
  const overdue = last > start && (!lastReview || lastReview < addDays(last, -notice - 31));
  const date = overdue ? last : next;
  const days = daysBetween(today, date);
  const level = overdue ? 'crit' : days <= notice + 15 ? 'warn' : 'ok';
  let end = null;
  if (p.contractEnd) {
    const e = parseDate(p.contractEnd), d = daysBetween(today, e);
    end = { date: e, days: d, level: d < 0 ? 'neutral' : d <= 130 ? 'warn' : 'ok' };
  }
  return { date, days, overdue, level, notice, end, yearN: date.getFullYear() - start.getFullYear() };
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

/** Inmuebles con revisión vencida o próxima, o fin de contrato cercano */
export function dueReminders() {
  return get().properties.map(p => ({ p, r: reviewInfo(p) }))
    .filter(x => x.r && (x.r.level !== 'ok' || (x.r.end && x.r.end.level === 'warn')))
    .sort((a, b) => a.r.days - b.r.days);
}

/** Evento de calendario (.ics) anual con aviso previo, para tener el recordatorio con la app cerrada */
export function reviewIcs(p) {
  const r = reviewInfo(p);
  if (!r) return null;
  const ymd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const start = parseDate(p.contractStart);
  const first = new Date(Math.max(start, new Date(r.date.getFullYear(), start.getMonth(), start.getDate())));
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const name = String(p.name || 'inmueble').replace(/[,;\\\n]/g, ' ');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MisInversiones//ES', 'BEGIN:VEVENT',
    `UID:revision-${p.id}@mis-inversiones`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(first)}`, `DTEND;VALUE=DATE:${ymd(addDays(first, 1))}`, 'RRULE:FREQ=YEARLY',
    `SUMMARY:Revisión renta · ${name}`,
    `DESCRIPTION:Aniversario del contrato. Actualizar renta (${p.reviewType || 'IPC'}) y comunicarlo al inquilino.`,
    'BEGIN:VALARM', `TRIGGER:-P${r.notice}D`, 'ACTION:DISPLAY', `DESCRIPTION:Revisión de renta ${name} en ${r.notice} días`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
}

export const EXPENSE_CATS = ['Reparación y mantenimiento', 'Comunidad', 'IBI y tasas', 'Seguro', 'Suministros', 'Gestión y agencia', 'Derrama', 'Mejora o reforma', 'Abogado o gestoría', 'Otros'];

/** Gastos del año de un inmueble: recurrentes + puntuales + intereses; el capital amortizado aparte */
export function yearExpenses(p, year) {
  const s = get();
  const now = monthKey();
  const pm = purchaseMonth(p);
  const byCat = {}, items = [];
  let interest = 0, principal = 0, projected = 0;
  const add = (k, v) => { byCat[k] = (byCat[k] || 0) + v; };
  for (let m = 1; m <= 12; m++) {
    const mk = `${year}-${String(m).padStart(2, '0')}`;
    if (pm && mk < pm) continue;
    const fixed = fixedForMonth(p, mk).reduce((a, f) => a + f.amount, 0);
    const ms = mortgageSplit(p, mk);
    projected += fixed + ms.interest;
    if (mk > now) continue;
    fixedForMonth(p, mk).forEach(f => add(f.concept, f.amount));
    (s.ledger[mk]?.[p.id]?.extras || []).forEach(x => {
      const v = num(x.amount);
      add(x.category || 'Otros', v); projected += v;
      items.push({ mk, ...x });
    });
    interest += ms.interest; principal += ms.principal;
  }
  if (interest) byCat['Intereses hipoteca'] = interest;
  const total = Object.values(byCat).reduce((a, b) => a + b, 0);
  return { byCat, items, interest, principal, total, projected };
}
