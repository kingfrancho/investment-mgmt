// Persistencia local (localStorage) + modelo de datos + datos de ejemplo.
const KEY = 'mis-inversiones:v1';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
};

export const CATEGORIES = [
  { id: 'stocks',  label: 'Renta variable',     slot: 1 },
  { id: 'funds',   label: 'Fondos indexados',   slot: 2 },
  { id: 'cash',    label: 'Cuentas y liquidez', slot: 3 },
  { id: 'realestate', label: 'Inmobiliario',    slot: 4 },
  { id: 'pension', label: 'Planes de pensiones', slot: 5 },
  { id: 'crypto',  label: 'Cripto',             slot: 6 },
  { id: 'other',   label: 'Otros',              slot: 7 },
];
export const catById = id => CATEGORIES.find(c => c.id === id) || CATEGORIES[6];

function emptyState() {
  return {
    version: 1,
    demo: false,
    settings: { finnhubKey: '', fx: { USD: 1.05, GBP: 0.83, CHF: 0.94 }, fxUpdated: null, defaultMovePct: 3, purchaseCostsPct: 10, apprRate: 3 },
    accounts: [],
    liabilities: [],
    properties: [],
    ledger: {},
    holdings: [],
    quotes: {},
    quotesUpdated: null,
    alerts: [],
    ideas: [],
    thesis: {
      zones: [{ id: uid(), name: 'Madrid', idealista: 'madrid-madrid', fotocasa: 'madrid-capital', pisos: 'madrid' }],
      types: ['viviendas', 'locales', 'garajes'],
      minPrice: 60000, maxPrice: 250000, minSize: 0,
      minGrossYield: 7, minNetYield: 5,
      ltv: 70, rate: 3.2, years: 25,
    },
    deals: [],
    snapshots: [],
  };
}

function demoState() {
  const s = emptyState();
  s.demo = true;
  const now = new Date();
  const cur = monthKey(now);
  s.accounts = [
    { id: uid(), name: 'Cuenta nómina', category: 'cash', value: 18500, currency: 'EUR', institution: 'Banco', updated: cur },
    { id: uid(), name: 'Cuenta remunerada', category: 'cash', value: 25000, currency: 'EUR', institution: 'Neobanco', updated: cur },
    { id: uid(), name: 'MSCI World indexado', category: 'funds', value: 62000, currency: 'EUR', institution: 'Gestora', updated: cur },
    { id: uid(), name: 'S&P 500 indexado', category: 'funds', value: 31000, currency: 'EUR', institution: 'Gestora', updated: cur },
    { id: uid(), name: 'Plan de pensiones', category: 'pension', value: 14200, currency: 'EUR', institution: 'Gestora', updated: cur },
  ];
  const p = (name, address, type, purchasePrice, currentValue, mortgageBalance, mortgagePayment, rent, tenant, fixed) =>
    ({ id: uid(), name, address, type, purchasePrice, purchaseDate: '', currentValue, mortgageBalance, mortgagePayment, rent, tenant, rentDay: 5, fixedExpenses: fixed });
  s.properties = [
    p('Piso Centro', 'C/ Ejemplo 1, Madrid', 'vivienda', 180000, 215000, 95000, 520, 1050, 'Inquilino A', [
      { id: uid(), name: 'Comunidad', amount: 80, freq: 'monthly' },
      { id: uid(), name: 'IBI', amount: 420, freq: 'annual', month: 6 },
      { id: uid(), name: 'Seguro hogar + impago', amount: 310, freq: 'annual', month: 3 },
    ]),
    p('Piso Norte', 'Av. Ejemplo 22, Madrid', 'vivienda', 145000, 162000, 70000, 410, 850, 'Inquilino B', [
      { id: uid(), name: 'Comunidad', amount: 65, freq: 'monthly' },
      { id: uid(), name: 'IBI', amount: 360, freq: 'annual', month: 6 },
      { id: uid(), name: 'Seguro', amount: 240, freq: 'annual', month: 9 },
    ]),
    p('Local comercial', 'C/ Ejemplo 8, Madrid', 'local', 95000, 105000, 0, 0, 750, 'Comercio C', [
      { id: uid(), name: 'Comunidad', amount: 40, freq: 'monthly' },
      { id: uid(), name: 'IBI', amount: 520, freq: 'annual', month: 6 },
    ]),
    p('Plaza de garaje', 'C/ Ejemplo 3, Madrid', 'garaje', 22000, 25000, 0, 0, 110, 'Vecino D', [
      { id: uid(), name: 'Comunidad', amount: 15, freq: 'monthly' },
      { id: uid(), name: 'IBI', amount: 60, freq: 'annual', month: 6 },
    ]),
  ];
  // Historial de cobros: meses anteriores cobrados, el actual con uno pendiente
  for (let i = -5; i <= 0; i++) {
    const mk = addMonths(cur, i);
    s.ledger[mk] = {};
    s.properties.forEach((pr, idx) => {
      const collected = i < 0 || idx % 2 === 0;
      s.ledger[mk][pr.id] = { collected, amount: pr.rent, date: collected ? `${mk}-0${pr.rentDay}` : null, extras: [] };
    });
  }
  const m2 = addMonths(cur, -2);
  s.ledger[m2][s.properties[0].id].extras.push({ id: uid(), concept: 'Reparación caldera', amount: 240 });

  s.holdings = [
    { id: uid(), ticker: 'AAPL', name: 'Apple', shares: 40, avgCost: 165, currency: 'USD', movePct: 3, above: null, below: 180, notes: '' },
    { id: uid(), ticker: 'MSFT', name: 'Microsoft', shares: 20, avgCost: 330, currency: 'USD', movePct: 3, above: null, below: null, notes: '' },
    { id: uid(), ticker: 'ASML', name: 'ASML (ADR)', shares: 8, avgCost: 690, currency: 'USD', movePct: 4, above: null, below: null, notes: '' },
    { id: uid(), ticker: 'V', name: 'Visa', shares: 25, avgCost: 240, currency: 'USD', movePct: 3, above: 360, below: null, notes: '' },
  ];
  s.ideas = [
    { id: uid(), ticker: 'GOOGL', name: 'Alphabet', thesis: 'Múltiplo razonable frente al resto de megacaps; opcionalidad en cloud e IA.', entry: 150, target: 220, status: 'watching', created: new Date().toISOString(), source: 'Claude' },
    { id: uid(), ticker: 'BRK.B', name: 'Berkshire Hathaway', thesis: 'Defensiva, mucha caja; entrar si cae por debajo de 1,4x book.', entry: null, target: null, status: 'idea', created: new Date().toISOString(), source: 'Propia' },
  ];
  // Valores de ejemplo para que la app no esté vacía antes de configurar la API
  s.quotes = {
    AAPL: { c: 252.1, dp: 0.8, d: 2.0, pc: 250.1, demo: true },
    MSFT: { c: 455.3, dp: -1.2, d: -5.5, pc: 460.8, demo: true },
    ASML: { c: 735.0, dp: -4.6, d: -35.4, pc: 770.4, demo: true },
    V:    { c: 318.7, dp: 0.3, d: 1.0, pc: 317.7, demo: true },
    GOOGL:{ c: 182.4, dp: 1.4, d: 2.5, pc: 179.9, demo: true },
  };
  s.alerts = [
    { id: uid(), key: 'demo1', ticker: 'ASML', kind: 'down', level: 'crit', message: 'ASML cae un 4,6% hoy (735,00 USD). Supera tu umbral del 4%.', ts: new Date().toISOString(), read: false },
    { id: uid(), ticker: 'GOOGL', level: 'idea', source: 'Claude', message: 'Idea: Alphabet cotiza a ~19x beneficios; revisa la tesis antes de resultados.', ts: new Date(Date.now() - 864e5).toISOString(), read: true },
  ];
  s.deals = [
    { id: uid(), title: 'Piso 3 hab. junto a metro', url: '', portal: 'Idealista', type: 'viviendas', zone: 'Madrid', price: 165000, size: 78, rent: 1000, community: 70, ibi: 380, insurance: 260, reform: 8000, status: 'analizando', notes: 'Ejemplo: sustituir por anuncios reales', created: new Date().toISOString() },
  ];
  // Snapshots de patrimonio de ejemplo (6 meses)
  const base = 640000;
  for (let i = -6; i <= -1; i++) {
    const mk = addMonths(cur, i);
    const assets = base + (i + 6) * 5200 + (i === -3 ? -9000 : 0);
    s.snapshots.push({ month: mk, assets, liabilities: 168000 - (i + 6) * 900, net: assets - (168000 - (i + 6) * 900), byCat: {} });
  }
  return s;
}

let state;

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      state = Object.assign(emptyState(), JSON.parse(raw));
      state.settings = Object.assign(emptyState().settings, state.settings);
      state.thesis = Object.assign(emptyState().thesis, state.thesis);
      return state;
    }
  } catch (e) { console.warn('No se pudo leer el estado', e); }
  state = demoState();
  save();
  return state;
}

export const get = () => state;

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function replace(newState) {
  state = Object.assign(emptyState(), newState);
  state.settings = Object.assign(emptyState().settings, state.settings);
  state.thesis = Object.assign(emptyState().thesis, state.thesis);
  save();
}

export function resetEmpty() {
  const keep = state?.settings;
  state = emptyState();
  if (keep) state.settings = Object.assign(state.settings, { finnhubKey: keep.finnhubKey });
  save();
}

export function resetDemo() { state = demoState(); save(); }
