/* Panel çekirdeği: yardımcılar, durum, ikonlar ve modül kaydı (app.js ve modules/* tarafından paylaşılır) */

export const hooks = { showLogin: null, navigate: null };

// ───────────────────────── Yardımcılar ─────────────────────────
export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtPhone = (p) => {
  p = String(p || '').replace(/\D/g, ''); if (!p) return '';
  if (p.startsWith('90') && p.length === 12) return `+90 ${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10)}`;
  for (const len of [3, 2, 1]) { const cc = p.slice(0, len); if ((state.countries || []).some((c) => c[0] === cc)) return `+${cc} ${p.slice(len).replace(/(\d{3})(?=\d)/g, '$1 ')}`; }
  return '+' + p;
};
export const flag = (iso) => String(iso || '').toUpperCase().replace(/./g, (ch) => String.fromCodePoint(0x1F1E6 + ch.charCodeAt(0) - 65));
/** Ülke kodu seçimi; varsayılan otelin ülke kodu (Ayarlar). */
export function countrySelect(attrs, selected) {
  const cur = String(selected || state.settings.country_code || '90');
  return `<select class="input cc-select" ${attrs} title="Ülke kodu">${(state.countries || []).map(([cc, iso, name]) => `<option value="${cc}" ${cc === cur ? 'selected' : ''}>${flag(iso)} +${cc} ${esc(name)}</option>`).join('')}</select>`;
}
/** Önizleme için yerel normalleştirme (sunucudaki normalizePhone'un sade hali). */
export function normalizeLocal(raw, cc) {
  const text = String(raw || '').trim(); let d = text.replace(/\D/g, ''); if (!d) return '';
  if (text.startsWith('+')) return d; if (d.startsWith('00')) return d.slice(2);
  cc = String(cc || state.settings.country_code || '90');
  if (cc === '90') { if (d.length === 11 && d.startsWith('0')) d = d.slice(1); if (d.length === 10 && d.startsWith('5')) return '90' + d; if (d.length === 12 && d.startsWith('90')) return d; }
  d = d.replace(/^0+/, ''); return d.startsWith(cc) && d.length >= 11 ? d : cc + d;
}
export const fmtDate = (s) => { if (!s) return '—'; const [y, m, d] = s.split('-'); return d ? `${d}.${m}.${y}` : s; };
export const fmtDT = (s) => (s ? s.replace(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2}).*$/, '$3.$2.$1 $4') : '—');
export const nowTime = () => new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && path !== '/me' && path !== '/login') { hooks.showLogin?.(); throw new Error('Oturum gerekli'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'İstek başarısız');
  return data;
}

export function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, 2800);
}

export function confirmModal({ title, text, okText = 'Onayla', danger = false }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    root.innerHTML = `
      <div class="modal-bg">
        <div class="modal">
          <h2>${esc(title)}</h2>
          <p class="muted">${esc(text)}</p>
          <div class="actions">
            <button class="btn" data-x="0">Vazgeç</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-x="1">${esc(okText)}</button>
          </div>
        </div>
      </div>`;
    root.querySelectorAll('[data-x]').forEach((b) => b.onclick = () => { root.innerHTML = ''; resolve(b.dataset.x === '1'); });
    root.querySelector('.modal-bg').onclick = (e) => { if (e.target.classList.contains('modal-bg')) { root.innerHTML = ''; resolve(false); } };
  });
}

// ───────────────────────── İkonlar ─────────────────────────
export const I = {
  reply: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 5l7 7-7 7"/><path d="M4 5v4a6 6 0 0 0 6 6h10" transform="scale(-1,1) translate(-24,0)"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  msg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
  mega: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 5v14M15 5v14"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l12 8-12 8z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>',
};

// ───────────────────────── Durum ─────────────────────────
export const state = {
  wa: { status: 'starting' },
  stats: {},
  templates: [],
  settings: {},
  route: 'home',
};

export const VARS = [
  ['ad', 'Ad'], ['soyad', 'Soyad'], ['adsoyad', 'Ad Soyad'], ['hitap', 'Bey / Hanım'], ['hitapli', 'Ömer Bey / Ömer Kahraman'],
  ['oda', 'Oda No'], ['otel', 'Otel Adı'], ['giris', 'Giriş'], ['cikis', 'Çıkış'], ['tarih', 'Bugün'],
];

export function renderLocal(body, g) {
  const vars = {
    ad: g.first_name || '', soyad: g.last_name || '',
    adsoyad: [g.first_name, g.last_name].filter(Boolean).join(' '),
    hitap: g.title || '', hitapli: g.title ? `${g.first_name} ${g.title}`.trim() : [g.first_name, g.last_name].filter(Boolean).join(' '),
    oda: g.room || '—', otel: state.settings.hotel_name || 'Asmalı Konak',
    giris: fmtDate(g.checkin), cikis: fmtDate(g.checkout), tarih: new Date().toLocaleDateString('tr-TR'),
  };
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`))
    .replace(/[ \t]+([,.!?])/g, '$1').replace(/ {2,}/g, ' ').trim();
}

export function bubbles(steps, guest, { showDelay = true } = {}) {
  const def = Number(state.settings.step_delay_sec) || 0;
  return steps.map((s, i) => {
    const body = renderLocal(s.body || '', guest);
    if (!body) return '';
    const d = s.delay == null || s.delay === '' ? def : Number(s.delay);
    return (i > 0 && showDelay && d > 0 ? `<div class="bubble delay">⏱ ${d} sn sonra</div>` : '') +
      `<div class="bubble" style="animation-delay:${i * 80}ms">${esc(body)}<span class="time">${nowTime()} ✓✓</span></div>`;
  }).join('') || '<div class="empty small">Önizleme için mesaj yazın</div>';
}

export function phonePreview(steps, guest, opts) {
  const name = [guest.first_name, guest.last_name].filter(Boolean).join(' ') || 'Misafir';
  return `
    <div class="phone">
      <div class="phone-head">
        <div class="av">${esc(name.trim()[0]?.toUpperCase() || '?')}</div>
        <div><b>${esc(name)}</b><span>${esc(guest.phone ? fmtPhone(guest.phone) : 'WhatsApp')}</span></div>
      </div>
      ${bubbles(steps, guest, opts)}
    </div>`;
}

export function badge(status, label) {
  const L = { sent: 'Gönderildi', pending: 'Bekliyor', sending: 'Gönderiliyor', failed: 'Hatalı', cancelled: 'İptal', partial: 'Kısmen', queued: 'Kuyrukta',
              paused: 'Duraklatıldı', active: 'Gönderiliyor', done: 'Tamamlandı' };
  return `<span class="badge badge-${status}">${esc(label || L[status] || status)}</span>`;
}
// ───────────────────────── Modül kaydı ─────────────────────────
/** Modüller: { routes: [{ route, label, icon, group, badge? }], pages: { route: async () => html }, afterRender(route), actions: { act: async (el, id) => {} }, onEvent(type, data) } */
export const registry = { routes: [], pages: {}, after: [], actions: {}, events: [] };
export function registerModule(m) {
  for (const r of m.routes || []) registry.routes.push(r);
  Object.assign(registry.pages, m.pages || {});
  if (m.afterRender) registry.after.push(m.afterRender);
  Object.assign(registry.actions, m.actions || {});
  if (m.onEvent) registry.events.push(m.onEvent);
}
export const NAV_GROUPS = ['', 'Satış', 'Misafir Karşılama', 'Mesajlar', 'Yönetim'];
