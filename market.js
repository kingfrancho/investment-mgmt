// Cotizaciones (Finnhub), tipos de cambio (Frankfurter/BCE) y motor de alertas.
import { get, save, uid } from './store.js';

export async function fetchFx() {
  const s = get();
  const res = await fetch('https://api.frankfurter.app/latest?from=EUR&to=USD,GBP,CHF');
  if (!res.ok) throw new Error('FX no disponible');
  const j = await res.json();
  s.settings.fx = Object.assign(s.settings.fx, j.rates);
  s.settings.fxUpdated = new Date().toISOString();
  save();
}

export const toEur = (value, currency = 'EUR') => {
  if (!currency || currency === 'EUR') return value;
  const r = get().settings.fx[currency];
  return r ? value / r : value;
};

async function quote(symbol, key) {
  const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(key)}`);
  if (res.status === 429) throw new Error('Límite de la API alcanzado, prueba en un minuto');
  if (!res.ok) throw new Error(`Error ${res.status} en ${symbol}`);
  const j = await res.json();
  if (!j || !j.c) throw new Error(`${symbol}: sin datos (¿ticker correcto?)`);
  return j;
}

/** Refresca cotizaciones de cartera + ideas. Devuelve {updated, errors, newAlerts} */
export async function refreshQuotes() {
  const s = get();
  const key = s.settings.finnhubKey;
  if (!key) throw new Error('Añade tu API key de Finnhub en Ajustes');
  const tickers = [...new Set([...s.holdings.filter(h => !h.noQuote).map(h => h.ticker), ...s.ideas.filter(i => i.status !== 'discarded').map(i => i.ticker)].filter(Boolean))];
  const errors = [];
  let updated = 0;
  for (const t of tickers) {
    try {
      s.quotes[t] = { ...(await quote(t, key)), fetched: new Date().toISOString() };
      updated++;
    } catch (e) { errors.push(e.message); }
  }
  s.quotesUpdated = new Date().toISOString();
  try { await fetchFx(); } catch { /* mantiene el último tipo de cambio */ }
  // Posiciones con valor manual y sin nº de acciones: se estima el nº a partir de la primera cotización real
  for (const h of s.holdings) {
    const q = s.quotes[h.ticker];
    if (h.noQuote || Number(h.shares) || h.manualValue == null || !q || q.demo || !q.c) continue;
    h.shares = Number(h.manualValue) / toEur(q.c, h.currency);
    h.sharesEstimated = true;
  }
  const newAlerts = evaluateAlerts();
  save();
  return { updated, errors, newAlerts };
}

/** Genera alertas nuevas (una por ticker/tipo/día) */
export function evaluateAlerts() {
  const s = get();
  const day = new Date().toISOString().slice(0, 10);
  const created = [];
  const push = (ticker, kind, level, message) => {
    const key = `${ticker}|${kind}|${day}`;
    if (s.alerts.some(a => a.key === key)) return;
    const a = { id: uid(), key, ticker, kind, level, message, ts: new Date().toISOString(), read: false };
    s.alerts.unshift(a);
    created.push(a);
  };
  for (const h of s.holdings) {
    const q = s.quotes[h.ticker];
    if (h.noQuote || !q || q.demo) continue;
    const th = Number(h.movePct || s.settings.defaultMovePct);
    if (th && Math.abs(q.dp) >= th) {
      push(h.ticker, q.dp > 0 ? 'up' : 'down', q.dp > 0 ? 'good' : 'crit',
        `${h.ticker} ${q.dp > 0 ? 'sube' : 'cae'} un ${Math.abs(q.dp).toFixed(1)}% hoy (${q.c.toFixed(2)} ${h.currency}).`);
    }
    if (h.above && q.c >= h.above) push(h.ticker, 'above', 'good', `${h.ticker} supera tu objetivo de ${h.above} ${h.currency} (ahora ${q.c.toFixed(2)}).`);
    if (h.below && q.c <= h.below) push(h.ticker, 'below', 'crit', `${h.ticker} cae por debajo de ${h.below} ${h.currency} (ahora ${q.c.toFixed(2)}).`);
  }
  for (const i of s.ideas) {
    const q = s.quotes[i.ticker];
    if (!q || q.demo || i.status === 'discarded' || i.status === 'bought') continue;
    if (i.entry && q.c <= i.entry) push(i.ticker, 'entry', 'info', `Idea ${i.ticker}: precio ${q.c.toFixed(2)} en o por debajo de tu precio de entrada (${i.entry}).`);
  }
  if (s.alerts.length > 300) s.alerts.length = 300;
  return created;
}

export async function notify(alerts) {
  if (!alerts.length || !('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  const body = alerts.map(a => a.message).join('\n');
  const title = alerts.length === 1 ? 'Alerta de cartera' : `${alerts.length} alertas de cartera`;
  if (reg) reg.showNotification(title, { body, icon: 'icon-192.png', tag: 'cartera' });
  else new Notification(title, { body });
}
