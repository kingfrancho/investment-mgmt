// Utilidades de interfaz: formato, iconos, hojas inferiores (formularios) y avisos.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const eurFmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2Fmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const eur = v => eurFmt.format(Math.round(v || 0));
export const eur2 = v => eur2Fmt.format(v || 0);
export const money = (v, cur = 'EUR') => new Intl.NumberFormat('es-ES', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(v || 0);
export const pct = (v, d = 1) => `${(v || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
export const signed = (v, f = eur) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v))}`;
export const compact = v => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })}M`;
  if (a >= 1e3) return `${(v / 1e3).toLocaleString('es-ES', { maximumFractionDigits: 0 })}k`;
  return `${Math.round(v)}`;
};
export const monthName = (mk, opts = { month: 'long', year: 'numeric' }) => {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('es-ES', opts);
};
export const monthShort = mk => monthName(mk, { month: 'short' }).replace('.', '');
export const timeAgo = iso => {
  if (!iso) return 'nunca';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'ahora mismo';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};

const I = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  left: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  ext: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5"/></svg>',
  shop: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/></svg>',
  car: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 16V11l2-5h10l2 5v5M5 16h14M5 16v2M19 16v2"/><circle cx="8" cy="13.5" r=".8" fill="currentColor"/><circle cx="16" cy="13.5" r=".8" fill="currentColor"/></svg>',
};
export const icon = n => I[n] || '';

export function toast(msg, ms = 2400) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Hojas inferiores ----------
let closeCb = null;
export function closeSheet() {
  const root = document.getElementById('sheet-root');
  root.innerHTML = '';
  document.body.style.overflow = '';
  const cb = closeCb; closeCb = null;
  cb && cb();
}

/** Hoja libre: html + hook de montaje */
export function openSheet({ title, html, onMount, onClose, right = null }) {
  const root = document.getElementById('sheet-root');
  root.innerHTML = `<div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      <div class="sheet-head"><button data-close>Cerrar</button><h3>${esc(title)}</h3>${right ? `<button class="done" data-right>${esc(right.label)}</button>` : '<span style="width:52px"></span>'}</div>
      <div class="sheet-body">${html}</div>
    </div>`;
  document.body.style.overflow = 'hidden';
  closeCb = onClose || null;
  root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
  if (right) root.querySelector('[data-right]').addEventListener('click', () => right.onClick(root.querySelector('.sheet')));
  onMount && onMount(root.querySelector('.sheet'));
}

/** Formulario declarativo.
 * groups: [{title, note, fields:[{key,label,type,options,suffix,placeholder,step,full}]}]
 */
export function openForm({ title, groups, values = {}, onSave, onDelete, deleteLabel = 'Eliminar', extraHtml = '', onMount, onClose }) {
  const field = f => {
    const v = values[f.key];
    const id = `f_${f.key}`;
    if (f.type === 'textarea') return `<div class="field textarea"><label for="${id}">${esc(f.label)}</label><textarea id="${id}" name="${f.key}" placeholder="${esc(f.placeholder || '')}">${esc(v ?? '')}</textarea></div>`;
    if (f.type === 'checkbox') return `<div class="field check"><label for="${id}">${esc(f.label)}</label><input type="checkbox" id="${id}" name="${f.key}" ${v ? 'checked' : ''}></div>`;
    if (f.type === 'select') return `<div class="field"><label for="${id}">${esc(f.label)}</label><select id="${id}" name="${f.key}" dir="rtl">${f.options.map(o => {
      const [val, lab] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}" ${String(v ?? '') === String(val) ? 'selected' : ''}>${esc(lab)}</option>`;
    }).join('')}</select></div>`;
    const type = f.type === 'number' ? 'text' : (f.type || 'text');
    const mode = f.type === 'number' ? `inputmode="decimal" data-num="1"` : '';
    const val = f.type === 'number' && v != null && v !== '' ? String(v).replace('.', ',') : (v ?? '');
    return `<div class="field"><label for="${id}">${esc(f.label)}</label><input id="${id}" name="${f.key}" type="${type}" ${mode} value="${esc(val)}" placeholder="${esc(f.placeholder || '')}" autocomplete="off">${f.suffix ? `<span class="suffix">${esc(f.suffix)}</span>` : ''}</div>`;
  };
  const html = groups.map(g => `${g.title ? `<div class="form-group-title">${esc(g.title)}</div>` : ''}<div class="form-group">${g.fields.map(field).join('')}</div>${g.note ? `<div class="form-note">${g.note}</div>` : ''}`).join('')
    + extraHtml
    + (onDelete ? `<button class="btn danger block" data-delete style="margin-top:6px">${esc(deleteLabel)}</button>` : '');
  openSheet({
    title, html, onClose,
    right: { label: 'Guardar', onClick: sheet => {
      const out = {};
      groups.flatMap(g => g.fields).forEach(f => {
        const el = sheet.querySelector(`[name="${f.key}"]`);
        if (!el) return;
        if (f.type === 'checkbox') out[f.key] = el.checked;
        else if (f.type === 'number') {
          const raw = el.value.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
          out[f.key] = raw === '' ? null : Number(raw);
        } else out[f.key] = el.value.trim();
      });
      if (onSave(out, sheet) !== false) closeSheet();
    } },
    onMount: sheet => {
      sheet.querySelector('[data-delete]')?.addEventListener('click', () => {
        if (confirm('¿Seguro que quieres eliminarlo?')) { onDelete(); closeSheet(); }
      });
      onMount && onMount(sheet);
    },
  });
}
