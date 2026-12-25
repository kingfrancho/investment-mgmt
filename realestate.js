// Cálculos inmobiliarios: cobros/gastos por mes, rentabilidades, análisis de oportunidades y enlaces a portales.
import { get } from './store.js';

export function fixedForMonth(prop, mk) {
  const m = Number(mk.split('-')[1]);
  return (prop.fixedExpenses || []).filter(e => e.freq === 'monthly' || Number(e.month) === m)
    .map(e => ({ concept: e.name, amount: Number(e.amount) || 0 }));
}

/** Resumen de un inmueble en un mes */
export function propMonth(prop, mk) {
  const s = get();
  const entry = s.ledger[mk]?.[prop.id] || {};
  const expected = entry.amount ?? (Number(prop.rent) || 0);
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
  const rows = s.properties.map(p => ({ p, ...propMonth(p, mk) }));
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
