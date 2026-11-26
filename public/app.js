/* Asmalı Konak · Misafir Karşılama · Panel uygulaması */

// ───────────────────────── Yardımcılar ─────────────────────────
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtPhone = (p) => {
  p = String(p || '').replace(/\D/g, ''); if (!p) return '';
  if (p.startsWith('90') && p.length === 12) return `+90 ${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10)}`;
  for (const len of [3, 2, 1]) { const cc = p.slice(0, len); if ((state.countries || []).some((c) => c[0] === cc)) return `+${cc} ${p.slice(len).replace(/(\d{3})(?=\d)/g, '$1 ')}`; }
  return '+' + p;
};
const flag = (iso) => String(iso || '').toUpperCase().replace(/./g, (ch) => String.fromCodePoint(0x1F1E6 + ch.charCodeAt(0) - 65));
/** Ülke kodu seçimi; varsayılan otelin ülke kodu (Ayarlar). */
function countrySelect(attrs, selected) {
  const cur = String(selected || state.settings.country_code || '90');
  return `<select class="input cc-select" ${attrs} title="Ülke kodu">${(state.countries || []).map(([cc, iso, name]) => `<option value="${cc}" ${cc === cur ? 'selected' : ''}>${flag(iso)} +${cc} ${esc(name)}</option>`).join('')}</select>`;
}
/** Önizleme için yerel normalleştirme (sunucudaki normalizePhone'un sade hali). */
function normalizeLocal(raw, cc) {
  const text = String(raw || '').trim(); let d = text.replace(/\D/g, ''); if (!d) return '';
  if (text.startsWith('+')) return d; if (d.startsWith('00')) return d.slice(2);
  cc = String(cc || state.settings.country_code || '90');
  if (cc === '90') { if (d.length === 11 && d.startsWith('0')) d = d.slice(1); if (d.length === 10 && d.startsWith('5')) return '90' + d; if (d.length === 12 && d.startsWith('90')) return d; }
  d = d.replace(/^0+/, ''); return d.startsWith(cc) && d.length >= 11 ? d : cc + d;
}
const fmtDate = (s) => { if (!s) return '—'; const [y, m, d] = s.split('-'); return d ? `${d}.${m}.${y}` : s; };
const fmtDT = (s) => (s ? s.replace(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2}).*$/, '$3.$2.$1 $4') : '—');
const nowTime = () => new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const today = () => new Date().toISOString().slice(0, 10);

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && path !== '/me' && path !== '/login') { showLogin(); throw new Error('Oturum gerekli'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'İstek başarısız');
  return data;
}

function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, 2800);
}

function confirmModal({ title, text, okText = 'Onayla', danger = false }) {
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
const I = {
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
const state = {
  wa: { status: 'starting' },
  stats: {},
  templates: [],
  settings: {},
  route: 'home',
};

const VARS = [
  ['ad', 'Ad'], ['soyad', 'Soyad'], ['adsoyad', 'Ad Soyad'], ['hitap', 'Bey / Hanım'], ['hitapli', 'Ömer Bey / Ömer Kahraman'],
  ['oda', 'Oda No'], ['otel', 'Otel Adı'], ['giris', 'Giriş'], ['cikis', 'Çıkış'], ['tarih', 'Bugün'],
];

function renderLocal(body, g) {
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

function bubbles(steps, guest, { showDelay = true } = {}) {
  const def = Number(state.settings.step_delay_sec) || 0;
  return steps.map((s, i) => {
    const body = renderLocal(s.body || '', guest);
    if (!body) return '';
    const d = s.delay == null || s.delay === '' ? def : Number(s.delay);
    return (i > 0 && showDelay && d > 0 ? `<div class="bubble delay">⏱ ${d} sn sonra</div>` : '') +
      `<div class="bubble" style="animation-delay:${i * 80}ms">${esc(body)}<span class="time">${nowTime()} ✓✓</span></div>`;
  }).join('') || '<div class="empty small">Önizleme için mesaj yazın</div>';
}

function phonePreview(steps, guest, opts) {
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

// ───────────────────────── WhatsApp durumu ─────────────────────────
const WA_LABEL = {
  starting: ['Başlatılıyor…', 'Bağlantı hazırlanıyor'],
  qr: ['QR bekleniyor', 'Telefonunuzla QR kodu okutun'],
  authenticating: ['Doğrulanıyor…', 'Oturum açılıyor'],
  ready: ['Bağlı', ''],
  disconnected: ['Bağlantı kesildi', 'Yeniden bağlanılıyor'],
  error: ['Hata', ''],
};
function renderWaPill() {
  const s = state.wa;
  const [t, sub] = WA_LABEL[s.status] || ['Bilinmiyor', ''];
  $('#wa-pill').innerHTML = `<div class="dot ${s.status}"></div>
    <div><b>WhatsApp · ${esc(t)}</b><span>${esc(s.status === 'ready' ? fmtPhone(s.me?.number || '') : sub || s.error || '')}</span></div>`;
}

function waCard() {
  const s = state.wa;
  if (s.status === 'ready') {
    return `
      <div class="card wa-card">
        <div class="wa-avatar">✓</div>
        <div>
          <h2>WhatsApp bağlı</h2>
          <p class="muted" style="margin:6px 0 16px">
            <b>${esc(s.me?.name || 'Resepsiyon')}</b> · ${esc(fmtPhone(s.me?.number || ''))}<br>
            Yeni eklenen misafirlere karşılama mesajları bu numaradan otomatik gönderilir.
          </p>
          <div class="actions">
            <button class="btn btn-sm" data-act="wa-restart">${I.refresh} Yeniden bağlan</button>
            <button class="btn btn-sm btn-danger" data-act="wa-logout">Hesabı ayır</button>
          </div>
        </div>
      </div>`;
  }
  const qr = s.status === 'qr' && s.qr ? `<img src="${s.qr}" alt="WhatsApp QR">` : `<div class="spinner"></div>`;
  return `
    <div class="card wa-card">
      <div class="qr-box">${qr}</div>
      <div>
        <h2>${s.status === 'qr' ? 'WhatsApp’ı bağlayın' : esc(WA_LABEL[s.status]?.[0] || 'Bağlanıyor')}</h2>
        <p class="muted" style="margin-top:6px">${esc(s.error || 'Otelin WhatsApp numarasının bulunduğu telefonla QR kodu okutun. Oturum kaydedilir, her açılışta tekrar gerekmez.')}</p>
        <ol class="steps">
          <li><i>1</i>Telefonda WhatsApp’ı açın</li>
          <li><i>2</i>Ayarlar → Bağlı Cihazlar → Cihaz Bağla</li>
          <li><i>3</i>Ekrandaki QR kodu okutun</li>
        </ol>
        <div class="actions"><button class="btn btn-sm" data-act="wa-restart">${I.refresh} Yeni QR kod iste</button>
        <button class="btn btn-sm btn-ghost" data-act="wa-diag">Tanılama</button></div>
        <div id="wa-diag" class="small muted" style="margin-top:12px"></div>
      </div>
    </div>`;
}

// ───────────────────────── Sayfalar ─────────────────────────
const ROUTES = [
  ['home', 'Genel Bakış', I.home],
  ['new', 'Yeni Misafir', I.plus],
  ['guests', 'Misafirler', I.users],
  ['campaigns', 'Toplu Gönderim', I.mega],
  ['replies', 'Hızlı Yanıtlar', I.reply],
  ['templates', 'Mesaj Şablonları', I.msg],
  ['history', 'Gönderim Geçmişi', I.clock],
  ['settings', 'Ayarlar', I.gear],
];

const KIND_LABEL = { welcome: 'Karşılama', campaign: 'Toplu gönderim', reply: 'Hızlı yanıt' };
function replyOptions(selected) {
  const tpls = state.templates.filter((t) => t.kind === 'reply');
  return `<option value="">— Gönderme —</option>` + tpls.map((t) => `<option value="${t.id}" ${Number(selected) === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
}
const pages = {
  // ── Genel Bakış ──
  async home() {
    const guests = await api('/guests?limit=8');
    const st = state.stats;
    return `
      <div class="page-head"><div><h1>Genel Bakış</h1><p class="muted">${new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        <a class="btn btn-primary" href="#new">${I.plus} Yeni Misafir</a></div>
      <div id="wa-slot">${waCard()}</div>
      <div class="grid grid-4" style="margin-top:18px" id="stats-slot">${statTiles(st)}</div>
      <div class="card" style="margin-top:18px">
        <div class="card-head"><h2>Son Misafirler</h2><a class="btn btn-sm" href="#guests">Tümünü gör</a></div>
        ${guestTable(guests, { compact: true })}
      </div>`;
  },

  // ── Yeni Misafir ──
  async new() {
    const tpls = state.templates.filter((t) => t.kind === 'welcome');
    const def = tpls.find((t) => t.is_default) || tpls[0];
    return `
      <div class="page-head"><div><h1>Yeni Misafir</h1><p class="muted">Bilgileri girin, karşılama mesajı otomatik gönderilsin.</p></div></div>
      <div class="grid grid-split">
        <form class="card" id="guest-form" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>Ad *</label><input class="input" name="first_name" placeholder="Ömer" required autofocus></div>
            <div class="field"><label>Soyad</label><input class="input" name="last_name" placeholder="Kahraman"></div>
            <div class="field span-2"><label>Hitap</label>
              <div class="segment" id="title-seg">
                <button type="button" data-v="Bey" class="active">Bey</button>
                <button type="button" data-v="Hanım">Hanım</button>
                <button type="button" data-v="">Hitapsız</button>
              </div>
              <input type="hidden" name="title" value="Bey">
            </div>
            <div class="field span-2"><label>Telefon (WhatsApp) *</label>
              <div class="phone-row">${countrySelect('name="country_code"')}<input class="input" name="phone" inputmode="tel" placeholder="532 123 45 67" required></div>
              <span class="small muted">Yabancı misafir için ülkeyi seçin ya da numarayı +49 151… biçiminde yazın.</span></div>
            <div class="field"><label>Oda No</label><input class="input" name="room" placeholder="204"></div>
            <div class="field"><label>Şablon</label>
              <select class="input" name="template_id">${tpls.map((t) => `<option value="${t.id}" ${t.id === def?.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Giriş Tarihi</label><input class="input" type="date" name="checkin" value="${today()}"></div>
            <div class="field"><label>Çıkış Tarihi</label><input class="input" type="date" name="checkout"></div>
            <div class="field span-2"><label>Not (dahili)</label><input class="input" name="note" placeholder="Balayı çifti, geç giriş…"></div>
          </div>
          <div style="margin-top:22px">
            <button class="btn btn-wa btn-lg" type="submit" id="guest-submit">${I.send} Kaydet ve WhatsApp’tan Gönder</button>
            ${state.wa.status !== 'ready' ? `<p class="small muted" style="text-align:center;margin-top:10px">WhatsApp şu an bağlı değil. Misafir kaydedilir, mesajlar bağlantı kurulunca gönderilir.</p>` : ''}
          </div>
        </form>
        <div class="card">
          <div class="card-head"><h3>Canlı Önizleme</h3><span class="small muted" id="preview-tpl">${esc(def?.name || '')}</span></div>
          <div id="preview"></div>
        </div>
      </div>`;
  },

  // ── Misafirler ──
  async guests() {
    const guests = await api('/guests');
    return `
      <div class="page-head"><div><h1>Misafirler</h1><p class="muted">${guests.length} kayıt</p></div>
        <div class="actions"><input class="input" id="guest-search" placeholder="Ad, telefon veya oda ara…" style="width:280px"><a class="btn btn-primary" href="#new">${I.plus} Yeni</a></div></div>
      <div class="card" id="guest-list">${guestTable(guests)}</div>`;
  },

  // ── Hızlı Yanıtlar ──
  async replies() {
    const all = state.templates.filter((t) => t.kind === 'reply').sort((a, b) => a.id - b.id);
    const q = (state.replyQuery || '').toLocaleLowerCase('tr');
    const tpls = q ? all.filter((t) => (t.name + ' ' + t.steps.map((s) => s.body).join(' ')).toLocaleLowerCase('tr').includes(q)) : all;
    const cur = all.find((t) => t.id === state.replyId) || tpls[0] || all[0];
    state.replyId = cur?.id;
    const s = state.settings;
    const autoOn = s.auto_reply === '1';
    const isAuto = cur && [Number(s.auto_reply_template_id), Number(s.auto_reply_afterhours_template_id)].includes(cur.id);
    return `
      <div class="page-head"><div><h1>Hızlı Yanıtlar</h1><p class="muted">Rezervasyon ve satış sorularına tek tıkla hazır yanıt gönderin ya da kopyalayın.</p></div>
        <div class="actions"><span class="small muted">Otomatik yanıt: ${autoOn ? '<b style="color:var(--green)">Açık</b>' : 'Kapalı'}</span><a class="btn btn-sm" href="#settings">Ayarlar</a><a class="btn btn-sm" href="#templates">${I.msg} Düzenle</a></div></div>
      ${all.length ? `
      <div class="grid reply-layout">
        <div class="card" style="padding:12px">
          <input class="input" id="reply-search" placeholder="Yanıt ara…" value="${esc(state.replyQuery || '')}" style="margin-bottom:10px">
          <div class="tpl-list">${tpls.map((t) => `
            <div class="tpl-item ${t.id === state.replyId ? 'active' : ''}" data-act="reply-select" data-id="${t.id}">
              <div><b>${esc(t.name)}</b><span>${esc(t.steps[0]?.body.replace(/\s+/g, ' ').slice(0, 64) || '')}…</span></div>
            </div>`).join('') || '<div class="empty small">Eşleşen yanıt yok</div>'}</div>
        </div>
        ${cur ? `
        <div class="card">
          <div class="card-head"><h3>${esc(cur.name)}</h3>${isAuto ? badge(autoOn ? 'sent' : 'pending', autoOn ? 'Otomatik yanıt' : 'Otomatik (kapalı)') : ''}</div>
          <div id="reply-preview">${phonePreview(cur.steps, { first_name: 'Misafir', phone: '' }, { showDelay: false })}</div>
          <div class="actions" style="margin-top:16px;justify-content:space-between;flex-wrap:wrap">
            <button class="btn" data-act="reply-copy" data-id="${cur.id}">${I.copy} Metni kopyala</button>
            <div class="actions" style="flex:1;min-width:280px;justify-content:flex-end">
              ${countrySelect('id="reply-cc"')}<input class="input" id="reply-phone" placeholder="532 123 45 67" inputmode="tel" style="flex:1;max-width:200px">
              <button class="btn btn-wa" data-act="reply-send" data-id="${cur.id}">${I.send} WhatsApp'tan gönder</button>
            </div>
          </div>
          ${state.wa.status !== 'ready' ? '<p class="small muted" style="margin-top:10px">WhatsApp bağlı değil; gönderilen yanıt bağlantı kurulunca iletilir.</p>' : ''}
        </div>` : ''}
      </div>` : `<div class="card empty"><div class="ic">💬</div>Bu otel için hızlı yanıt tanımlı değil. <a href="#templates">Mesaj Şablonları</a>'ndan “Hızlı yanıt” türünde şablon ekleyin.</div>`}`;
  },

  // ── Şablonlar ──
  async templates() {
    const tpls = state.templates;
    const cur = tpls.find((t) => t.id === state.tplId) || tpls.find((t) => t.is_default) || tpls[0];
    state.tplId = cur?.id;
    state.tplDraft = cur ? structuredClone(cur) : { name: 'Yeni Şablon', kind: 'welcome', steps: [{ body: 'Hoş geldiniz {{ad}} {{hitap}} 🌿', delay: 0 }], is_default: false };
    return `
      <div class="page-head"><div><h1>Mesaj Şablonları</h1><p class="muted">Misafire sırayla gönderilecek mesaj adımlarını düzenleyin.</p></div>
        <button class="btn" data-act="tpl-new">${I.plus} Yeni Şablon</button></div>
      <div class="grid tpl-layout">
        <div class="card" style="padding:12px"><div class="tpl-list">${tpls.map((t) => `
          <div class="tpl-item ${t.id === state.tplId ? 'active' : ''}" data-act="tpl-select" data-id="${t.id}">
            <div><b>${esc(t.name)}</b><span>${KIND_LABEL[t.kind] || 'Karşılama'} · ${t.steps.length} adım${t.is_default ? ' · Varsayılan' : ''}</span></div>
          </div>`).join('')}</div></div>
        <div class="card" id="tpl-editor"></div>
        <div class="card"><div class="card-head"><h3>Önizleme</h3><span class="small muted">Örnek misafir</span></div><div id="tpl-preview"></div>
          <div style="margin-top:16px;display:grid;gap:8px">
            <label class="small muted">Test gönder (numara)</label>
            <div class="actions">${countrySelect('id="test-cc" style="max-width:120px"')}<input class="input" id="test-phone" placeholder="532 123 45 67" style="flex:1"><button class="btn btn-sm" data-act="tpl-test">${I.send} Gönder</button></div>
          </div>
        </div>
      </div>`;
  },

  // ── Toplu Gönderim ──
  async campaigns() {
    if (state.campaignId) return campaignDetail(state.campaignId);
    if (state.campaignNew) return campaignNew();
    const list = await api('/campaigns');
    return `
      <div class="page-head"><div><h1>Toplu Gönderim</h1><p class="muted">Eski misafirlere davet, kampanya ve bilgilendirme mesajları</p></div>
        <button class="btn btn-primary" data-act="camp-new">${I.plus} Yeni Kampanya</button></div>
      ${list.length ? `<div class="grid grid-2">${list.map(campaignCard).join('')}</div>`
        : `<div class="card empty"><div class="ic">📣</div>Henüz kampanya yok.<br><a href="#" data-act="camp-new">İlk kampanyayı oluşturun</a></div>`}`;
  },

  // ── Geçmiş ──
  async history() {
    const f = state.histFilter || '';
    const rows = await api('/messages' + (f ? `?status=${f}` : ''));
    const filters = [['', 'Tümü'], ['sent', 'Gönderildi'], ['pending', 'Bekliyor'], ['paused', 'Duraklatıldı'], ['failed', 'Hatalı'], ['cancelled', 'İptal']];
    return `
      <div class="page-head"><div><h1>Gönderim Geçmişi</h1><p class="muted">Tüm WhatsApp mesaj kayıtları</p></div>
        <div class="segment">${filters.map(([v, l]) => `<button data-act="hist-filter" data-v="${v}" class="${v === f ? 'active' : ''}">${l}</button>`).join('')}</div></div>
      <div class="card"><div class="table-wrap"><table>
        <thead><tr><th>Zaman</th><th>Misafir</th><th>Telefon</th><th>Mesaj</th><th>Durum</th><th></th></tr></thead>
        <tbody>${rows.length ? rows.map((m) => `
          <tr>
            <td class="mono small muted">${fmtDT(m.sent_at || m.created_at)}</td>
            <td class="cell-name"><b>${esc(m.first_name ? `${m.first_name} ${m.last_name || ''}`.trim() : ({ auto: 'Otomatik yanıt', reply: 'Hızlı yanıt', test: 'Test' }[m.source] || 'Doğrudan'))}</b><span>${m.room ? 'Oda ' + esc(m.room) : (m.campaign_name ? '📣 ' + esc(m.campaign_name) : '')}</span></td>
            <td class="mono small">${esc(fmtPhone(m.phone))}</td>
            <td class="small" style="max-width:380px"><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(m.body)}">${esc(m.body)}</div>${m.error ? `<div class="small" style="color:var(--red)">${esc(m.error)}</div>` : ''}</td>
            <td>${badge(m.status)}</td>
            <td>${['pending','paused'].includes(m.status) ? `<button class="btn btn-sm btn-ghost" data-act="msg-cancel" data-id="${m.id}">İptal</button>` : ''}</td>
          </tr>`).join('') : `<tr><td colspan="6"><div class="empty"><div class="ic">📭</div>Henüz kayıt yok</div></td></tr>`}</tbody>
      </table></div></div>`;
  },

  // ── Ayarlar ──
  async settings() {
    const s = state.settings = await api('/settings');
    const blocklist = await api('/blocklist');
    return `
      <div class="page-head"><div><h1>Ayarlar</h1><p class="muted">Otel bilgileri, gönderim davranışı ve güvenlik</p></div></div>
      <div class="grid grid-2" style="align-items:start">
        <form class="card" id="settings-form">
          <div class="card-head"><h2>Genel</h2></div>
          <div class="form-grid">
            <div class="field span-2"><label>Otel adı</label><input class="input" name="hotel_name" value="${esc(s.hotel_name)}"></div>
            <div class="field"><label>Varsayılan ülke kodu</label><input class="input" name="country_code" value="${esc(s.country_code)}"></div>
            <div class="field"><label>Adımlar arası bekleme (sn)</label><input class="input" type="number" min="0" name="step_delay_sec" value="${esc(s.step_delay_sec)}"></div>
            <div class="field"><label>Misafirler arası bekleme (sn)</label><input class="input" type="number" min="0" name="guest_gap_sec" value="${esc(s.guest_gap_sec)}"></div>
          </div>
          <div class="card-head" style="margin-top:26px"><h2>Toplu Gönderim Limitleri</h2></div>
          <p class="muted small" style="margin-bottom:14px">WhatsApp'ın spam filtresine takılmamak için kampanya mesajları yavaş ve çalışma saatleri içinde gönderilir.</p>
          <div class="form-grid">
            <div class="field"><label>Alıcılar arası bekleme (sn)</label><input class="input" type="number" min="5" name="campaign_gap_sec" value="${esc(s.campaign_gap_sec)}"></div>
            <div class="field"><label>Günlük en fazla mesaj</label><input class="input" type="number" min="1" name="campaign_daily_limit" value="${esc(s.campaign_daily_limit)}"></div>
            <div class="field"><label>Gönderim başlangıç saati</label><input class="input" type="number" min="0" max="23" name="campaign_hour_start" value="${esc(s.campaign_hour_start)}"></div>
            <div class="field"><label>Gönderim bitiş saati</label><input class="input" type="number" min="1" max="24" name="campaign_hour_end" value="${esc(s.campaign_hour_end)}"></div>
          </div>
          <div class="switch-row" style="margin-top:14px">
            <div><b>“Yazıyor…” simülasyonu</b><span>Mesajdan önce kısa süre yazıyor görünür; daha doğal algılanır.</span></div>
            <button type="button" class="switch ${s.typing_simulation === '1' ? 'on' : ''}" id="typing-switch"></button>
          </div>
          <div class="card-head" style="margin-top:26px"><h2>Otomatik Yanıt</h2></div>
          <p class="muted small" style="margin-bottom:14px">Bu hatta yazan yeni kişilere ilk mesajlarında otomatik yanıt gönderilir: mesai içinde “karşılama”, mesai dışında “mesai dışı” şablonu. Son ${esc(s.auto_reply_cooldown_hours || 24)} saat içinde mesaj gönderdiğimiz numaralara (misafirler, kampanya alıcıları) tekrar yanıt verilmez.</p>
          <div class="switch-row" style="padding-top:0">
            <div><b>Otomatik yanıt</b><span>Kapalıyken hızlı yanıtlar yalnızca elle gönderilir.</span></div>
            <button type="button" class="switch ${s.auto_reply === '1' ? 'on' : ''}" id="autoreply-switch"></button>
          </div>
          <div class="form-grid" style="margin-top:12px">
            <div class="field"><label>Mesai başlangıcı (saat)</label><input class="input" type="number" min="0" max="23" name="auto_reply_hour_start" value="${esc(s.auto_reply_hour_start)}"></div>
            <div class="field"><label>Mesai bitişi (saat)</label><input class="input" type="number" min="1" max="24" name="auto_reply_hour_end" value="${esc(s.auto_reply_hour_end)}"></div>
            <div class="field"><label>Mesai içi yanıt</label><select class="input" name="auto_reply_template_id">${replyOptions(s.auto_reply_template_id)}</select></div>
            <div class="field"><label>Mesai dışı yanıt</label><select class="input" name="auto_reply_afterhours_template_id">${replyOptions(s.auto_reply_afterhours_template_id)}</select></div>
            <div class="field"><label>Aynı numaraya en az (saat)</label><input class="input" type="number" min="1" name="auto_reply_cooldown_hours" value="${esc(s.auto_reply_cooldown_hours)}"></div>
          </div>
          <div class="actions" style="margin-top:18px"><button class="btn btn-primary" type="submit">Kaydet</button></div>
        </form>
        <div>
          <form class="card" id="password-form">
            <div class="card-head"><h2>Panel Şifresi</h2></div>
            <div class="form-grid">
              <div class="field span-2"><label>Mevcut şifre</label><input class="input" type="password" name="current_password"></div>
              <div class="field span-2"><label>Yeni şifre</label><input class="input" type="password" name="new_password" minlength="4"></div>
            </div>
            <div class="actions" style="margin-top:18px"><button class="btn" type="submit">Şifreyi Değiştir</button></div>
          </form>
          <div class="card">
            <div class="card-head"><h2>WhatsApp Bağlantısı</h2>${badge(state.wa.status === 'ready' ? 'sent' : 'pending', state.wa.status === 'ready' ? 'Bağlı' : 'Bağlı değil')}</div>
            <p class="muted small">${state.wa.status === 'ready' ? `${esc(state.wa.me?.name || '')} · ${esc(fmtPhone(state.wa.me?.number || ''))}` : 'Genel Bakış sayfasından QR kodu okutarak bağlanın.'}</p>
            <div class="actions" style="margin-top:14px">
              <button class="btn btn-sm" data-act="wa-restart">${I.refresh} Yeniden bağlan</button>
              <button class="btn btn-sm btn-danger" data-act="wa-logout">Hesabı ayır (çıkış)</button>
            </div>
          </div>
          <div class="card">
            <div class="card-head"><h2>Engel Listesi</h2><span class="small muted">${blocklist.length} numara</span></div>
            <p class="muted small" style="margin-bottom:10px">“İPTAL” yazan misafirler otomatik eklenir; bu numaralara kampanya mesajı gitmez.</p>
            <div class="actions" style="margin-bottom:10px">${countrySelect('id="block-cc" style="max-width:130px"')}<input class="input" id="block-phone" placeholder="Numara ekle" style="flex:1"><button class="btn btn-sm" data-act="block-add">Ekle</button></div>
            ${blocklist.length ? `<div class="table-wrap"><table><tbody>${blocklist.map((b) => `<tr><td class="mono">${esc(fmtPhone(b.phone))}</td><td class="small muted">${esc(b.reason)}</td><td class="small muted mono">${fmtDT(b.created_at)}</td><td><button class="btn btn-sm btn-ghost" data-act="block-del" data-id="${b.phone}">Kaldır</button></td></tr>`).join('')}</tbody></table></div>` : ''}
          </div>
          <div class="card">
            <div class="card-head"><h2>Değişkenler</h2></div>
            <p class="muted small" style="margin-bottom:10px">Şablonlarda kullanabileceğiniz alanlar:</p>
            <div class="chips">${VARS.map(([k, l]) => `<span class="chip" title="${l}">{{${k}}}</span>`).join('')}</div>
          </div>
        </div>
      </div>`;
  },
};

// ───────────────────────── Kampanya parçaları ─────────────────────────
const fmtMs = (ms) => (ms ? new Date(Number(ms)).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const dur = (sec) => { if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} dk`; const h = sec / 3600; return h < 48 ? `${h.toFixed(1)} saat` : `${(h / 24).toFixed(1)} gün`; };

function progressBar(c) {
  const t = c.total || 1;
  const w = (n) => `${(100 * n / t).toFixed(1)}%`;
  return `<div class="progress"><i class="p-sent" style="width:${w(c.sent)}"></i><i class="p-failed" style="width:${w(c.failed)}"></i><i class="p-cancel" style="width:${w(c.cancelled)}"></i></div>`;
}
function campaignCard(c) {
  return `
    <div class="card camp-card" data-act="camp-open" data-id="${c.id}">
      <div class="card-head" style="margin-bottom:10px"><div><h2 style="font-size:17px">${esc(c.name)}</h2><span class="small muted">${esc(c.template_name || '—')} · ${fmtDT(c.created_at)}</span></div>${badge(c.status)}</div>
      ${progressBar(c)}
      <div class="camp-stats"><span><b class="green">${c.sent}</b> gönderildi</span><span><b class="orange">${c.pending}</b> bekliyor</span><span><b class="${c.failed ? 'red' : ''}">${c.failed}</b> hatalı</span><span class="muted">${c.total} alıcı</span></div>
      ${c.pending && c.next_at ? `<p class="small muted" style="margin-top:8px">Sıradaki: ${fmtMs(c.next_at)} · Tahmini bitiş: ${fmtMs(c.last_at)}</p>` : ''}
    </div>`;
}
async function campaignDetail(id) {
  const c = await api(`/campaigns/${id}`);
  const actions = [];
  if (c.status === 'active') actions.push(`<button class="btn" data-act="camp-pause" data-id="${c.id}">${I.pause} Duraklat</button>`);
  if (c.status === 'paused') actions.push(`<button class="btn btn-primary" data-act="camp-resume" data-id="${c.id}">${I.play} Devam et</button>`);
  if (c.failed) actions.push(`<button class="btn" data-act="camp-retry" data-id="${c.id}">${I.refresh} Hatalıları yeniden dene</button>`);
  if (['active', 'paused'].includes(c.status)) actions.push(`<button class="btn btn-danger" data-act="camp-cancel" data-id="${c.id}">İptal et</button>`);
  actions.push(`<button class="btn btn-ghost btn-danger btn-icon" title="Kampanyayı sil" data-act="camp-delete" data-id="${c.id}">${I.trash}</button>`);
  return `
    <div class="page-head"><div><a href="#" data-act="camp-back" class="small">← Tüm kampanyalar</a><h1>${esc(c.name)}</h1><p class="muted">${esc(c.template_name || '')} · ${c.gap_sec} sn aralık · ${badge(c.status)}</p></div>
      <div class="actions">${actions.join('')}</div></div>
    <div class="card">${progressBar(c)}
      <div class="camp-stats" style="margin-top:10px"><span><b class="green">${c.sent}</b> gönderildi</span><span><b class="orange">${c.pending}</b> bekliyor</span><span><b class="${c.failed ? 'red' : ''}">${c.failed}</b> hatalı</span><span><b>${c.cancelled}</b> iptal</span><span class="muted">${c.total} alıcı</span>
      ${c.pending && c.last_at ? `<span class="muted">· Tahmini bitiş ${fmtMs(c.last_at)}</span>` : ''}</div></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Alıcı</th><th>Telefon</th><th>Durum</th><th>Zaman</th></tr></thead>
      <tbody>${c.recipients.map((r) => `<tr>
        <td class="cell-name"><b>${esc(r.first_name)} ${esc(r.last_name)}${r.title ? ` <span class="muted" style="font-weight:400">${esc(r.title)}</span>` : ''}</b></td>
        <td class="mono">${esc(fmtPhone(r.phone))}</td>
        <td>${badge(r.status || 'cancelled')}${r.error && r.status === 'failed' ? `<div class="small" style="color:var(--red)">${esc(r.error)}</div>` : ''}</td>
        <td class="small muted mono">${r.sent_at ? fmtDT(r.sent_at) : (r.scheduled_at ? fmtMs(r.scheduled_at) : '—')}</td></tr>`).join('')}</tbody>
    </table></div></div>`;
}
function campaignNew() {
  const tpls = state.templates.filter((t) => t.kind === 'campaign');
  const s = state.settings;
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return `
    <div class="page-head"><div><a href="#" data-act="camp-back" class="small">← Tüm kampanyalar</a><h1>Yeni Kampanya</h1><p class="muted">Excel'den isim ve telefon sütunlarını kopyalayıp aşağıya yapıştırın.</p></div></div>
    <div class="grid grid-split">
      <div class="card">
        <div class="form-grid">
          <div class="field"><label>Kampanya adı *</label><input class="input" id="camp-name" placeholder="Yılbaşı Daveti 2027"></div>
          <div class="field"><label>Mesaj şablonu *</label><select class="input" id="camp-tpl">${tpls.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>
            ${tpls.length ? '' : '<span class="small" style="color:var(--red)">Önce Mesaj Şablonları sayfasından “Toplu gönderim” türünde şablon oluşturun.</span>'}</div>
          <div class="field span-2"><label>Alıcı listesi * <span class="muted">(her satır: Ad Soyad, Telefon, isteğe bağlı Bey/Hanım)</span></label>
            <textarea class="input" id="camp-text" style="min-height:180px;font-family:ui-monospace,Menlo,monospace;font-size:13px" placeholder="Ömer Kahraman	0532 123 45 67	Bey
Ayşe Yılmaz	0533 987 65 43	Hanım
Mehmet Demir	+49 151 234 56 78"></textarea>
            <div class="actions"><label class="btn btn-sm">📄 Dosyadan yükle (.csv / .txt)<input type="file" id="camp-file" accept=".csv,.txt,.tsv" class="hidden"></label><span class="small muted">Excel'de sütunları seçip kopyalayın, buraya yapıştırın; sistem telefonu kendisi bulur.</span></div></div>
          <div class="field"><label>Ülke kodu yazılmamış numaralar için</label>${countrySelect('id="camp-cc"')}
            <span class="small muted">+ ile yazılmış numaralar (+49 151…) kendi ülke koduyla alınır.</span></div>
          <div class="field"><label>Hitap belirtilmeyenler için</label>
            <div class="segment" id="camp-title"><button type="button" data-v="" class="active">Ad Soyad</button><button type="button" data-v="Bey">Bey</button><button type="button" data-v="Hanım">Hanım</button></div></div>
          <div class="field"><label>Alıcılar arası bekleme (sn)</label><input class="input" type="number" min="5" id="camp-gap" value="${esc(s.campaign_gap_sec || 45)}"></div>
          <div class="field span-2"><label>Başlangıç</label>
            <div class="actions"><div class="segment" id="camp-when"><button type="button" data-v="now" class="active">Hemen başla</button><button type="button" data-v="later">Zamanla</button></div>
            <input class="input hidden" type="datetime-local" id="camp-start" value="${now}" style="width:auto"></div></div>
        </div>
        <div style="margin-top:18px" class="actions"><button class="btn btn-primary" data-act="camp-parse">Listeyi Çözümle</button><span class="small muted">Mesaj gönderilmez, sadece liste kontrol edilir.</span></div>
      </div>
      <div class="card" id="camp-preview-card"><div class="card-head"><h3>Önizleme</h3><span class="small muted" id="camp-count"></span></div><div id="camp-preview"><div class="empty small">Şablon ve örnek alıcı burada görünür</div></div></div>
    </div>
    <div class="card hidden" id="camp-result"></div>`;
}
function campaignResult(rows) {
  const ok = rows.filter((r) => r.valid), bad = rows.filter((r) => !r.valid);
  const gap = Number($('#camp-gap').value) || 45;
  const s = state.settings;
  const perDay = Math.min(Number(s.campaign_daily_limit) || 150, Math.floor(((Number(s.campaign_hour_end) || 24) - (Number(s.campaign_hour_start) || 0)) * 3600 / gap));
  const days = Math.ceil(ok.length / Math.max(1, perDay));
  const el = $('#camp-result'); el.classList.remove('hidden');
  el.innerHTML = `
    <div class="card-head"><div><h2>Liste kontrolü</h2><p class="muted small">${ok.length} geçerli alıcı${bad.length ? `, ${bad.length} satır atlanacak` : ''} · Tahmini süre: ${dur(ok.length * gap)}${days > 1 ? ` (${days} güne yayılır, günde ~${perDay})` : ''}</p></div>
      <button class="btn btn-wa" data-act="camp-create" ${ok.length ? '' : 'disabled'}>${I.send} ${ok.length} kişiye kampanyayı başlat</button></div>
    <div class="table-wrap"><table><thead><tr><th>#</th><th>Ad</th><th>Soyad</th><th>Hitap</th><th>Telefon</th><th>Durum</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr class="${r.valid ? '' : 'row-bad'}"><td class="muted small">${i + 1}</td><td>${esc(r.first_name)}</td><td>${esc(r.last_name)}</td><td>${esc(r.title || '—')}</td><td class="mono">${r.phone ? esc(fmtPhone(r.phone)) : `<span class="muted">${esc(r.line)}</span>`}</td><td>${r.valid ? badge('sent', 'Hazır') : badge('failed', r.error)}</td></tr>`).join('')}</tbody></table></div>`;
  state.campRows = ok;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ───────────────────────── Parçalar ─────────────────────────
function statTiles(st) {
  return `
    <div class="card stat"><div class="label">Bugün eklenen misafir</div><div class="value accent">${st.guests_today ?? 0}</div></div>
    <div class="card stat"><div class="label">Bugün gönderilen mesaj</div><div class="value green">${st.sent_today ?? 0}</div></div>
    <div class="card stat"><div class="label">Kuyrukta bekleyen</div><div class="value orange">${st.pending ?? 0}</div></div>
    <div class="card stat"><div class="label">Hatalı gönderim</div><div class="value ${st.failed ? 'red' : ''}">${st.failed ?? 0}</div></div>`;
}
function badge(status, label) {
  const L = { sent: 'Gönderildi', pending: 'Bekliyor', sending: 'Gönderiliyor', failed: 'Hatalı', cancelled: 'İptal', partial: 'Kısmen', queued: 'Kuyrukta',
              paused: 'Duraklatıldı', active: 'Gönderiliyor', done: 'Tamamlandı' };
  return `<span class="badge badge-${status}">${esc(label || L[status] || status)}</span>`;
}
function guestStatus(g) {
  if (!g.total_msgs) return badge('cancelled', 'Mesaj yok');
  if (g.failed_msgs) return badge('failed');
  if (g.pending_msgs) return badge('pending', g.sent_msgs ? `${g.sent_msgs}/${g.total_msgs} gönderildi` : 'Bekliyor');
  if (g.sent_msgs === g.total_msgs) return badge('sent');
  return badge('partial');
}
function guestTable(guests, { compact = false } = {}) {
  if (!guests.length) return `<div class="empty"><div class="ic">🛎️</div>Henüz misafir eklenmedi.<br><a href="#new">İlk misafiri ekleyin</a></div>`;
  return `<div class="table-wrap"><table>
    <thead><tr><th>Misafir</th><th>Telefon</th><th>Oda</th>${compact ? '' : '<th>Konaklama</th><th>Şablon</th>'}<th>Durum</th><th>Eklenme</th><th></th></tr></thead>
    <tbody>${guests.map((g) => `
      <tr>
        <td class="cell-name"><b>${esc(g.first_name)} ${esc(g.last_name)}${g.title ? ` <span class="muted" style="font-weight:400">${esc(g.title)}</span>` : ''}</b>${g.note ? `<span>${esc(g.note)}</span>` : ''}</td>
        <td class="mono">${esc(fmtPhone(g.phone))}</td>
        <td>${esc(g.room || '—')}</td>
        ${compact ? '' : `<td class="small muted">${fmtDate(g.checkin)} – ${fmtDate(g.checkout)}</td><td class="small muted">${esc(g.template_name || '—')}</td>`}
        <td>${guestStatus(g)}${g.last_error && g.failed_msgs ? `<div class="small" style="color:var(--red);margin-top:4px">${esc(g.last_error)}</div>` : ''}</td>
        <td class="small muted mono">${fmtDT(g.created_at)}</td>
        <td><div class="actions" style="justify-content:flex-end;flex-wrap:nowrap">
          <button class="btn btn-icon btn-ghost" title="Yeniden gönder" data-act="guest-resend" data-id="${g.id}">${I.refresh}</button>
          <button class="btn btn-icon btn-ghost btn-danger" title="Sil" data-act="guest-delete" data-id="${g.id}">${I.trash}</button>
        </div></td>
      </tr>`).join('')}</tbody></table></div>`;
}

function tplEditor() {
  const d = state.tplDraft;
  $('#tpl-editor').innerHTML = `
    <div class="form-grid">
      <div class="field span-2"><label>Şablon adı</label><input class="input" id="tpl-name" value="${esc(d.name)}"></div>
    </div>
    <div class="switch-row wrap"><div><b>Şablon türü</b><span>Karşılama: yeni misafir girişinde. Toplu gönderim: kampanyalarda. Hızlı yanıt: gelen sorulara tek tıkla / otomatik.</span></div>
      <div class="segment" id="tpl-kind"><button type="button" data-v="welcome" class="${!['campaign','reply'].includes(d.kind) ? 'active' : ''}">Karşılama</button><button type="button" data-v="campaign" class="${d.kind === 'campaign' ? 'active' : ''}">Toplu gönderim</button><button type="button" data-v="reply" class="${d.kind === 'reply' ? 'active' : ''}">Hızlı yanıt</button></div></div>
    <div class="switch-row ${d.kind !== 'welcome' ? 'hidden' : ''}"><div><b>Varsayılan şablon</b><span>Yeni misafir formunda otomatik seçilir.</span></div><button type="button" class="switch ${d.is_default ? 'on' : ''}" id="tpl-default"></button></div>
    <p class="small muted" style="margin:10px 0 6px">Değişken eklemek için tıklayın:</p>
    <div class="chips" style="margin-bottom:16px">${VARS.map(([k, l]) => `<button type="button" class="chip" data-act="tpl-var" data-v="${k}" title="${l}">{{${k}}}</button>`).join('')}</div>
    <div style="display:grid;gap:12px" id="tpl-steps">${d.steps.map((s, i) => `
      <div class="step-card" data-i="${i}">
        <div class="step-head"><b>${i + 1}. MESAJ</b>${d.steps.length > 1 ? `<button type="button" class="btn btn-sm btn-ghost btn-danger" data-act="tpl-step-del" data-i="${i}">Kaldır</button>` : ''}</div>
        <textarea class="input tpl-body" data-i="${i}" placeholder="Mesaj metni…">${esc(s.body)}</textarea>
        ${i > 0 ? `<div class="delay-row">Bir önceki mesajdan <input class="input tpl-delay" type="number" min="0" data-i="${i}" value="${s.delay ?? ''}" placeholder="${esc(state.settings.step_delay_sec ?? 4)}"> saniye sonra gönder</div>` : '<div class="delay-row">Hemen gönderilir</div>'}
      </div>`).join('')}</div>
    <div class="actions" style="margin-top:14px;justify-content:space-between">
      <button type="button" class="btn btn-sm" data-act="tpl-step-add">${I.plus} Mesaj adımı ekle</button>
      <div class="actions">
        ${d.id ? `<button type="button" class="btn btn-sm btn-danger" data-act="tpl-delete">Sil</button>` : ''}
        <button type="button" class="btn btn-primary" data-act="tpl-save">Kaydet</button>
      </div>
    </div>`;
  tplPreview();
}
const SAMPLE_GUEST = { first_name: 'Ömer', last_name: 'Kahraman', title: 'Bey', room: '204', checkin: today(), checkout: today(), phone: '905321234567' };
function tplPreview() { $('#tpl-preview').innerHTML = phonePreview(state.tplDraft.steps, SAMPLE_GUEST); }
function readTplDraft() {
  const d = state.tplDraft;
  d.name = $('#tpl-name').value;
  d.is_default = $('#tpl-default').classList.contains('on');
  document.querySelectorAll('.tpl-body').forEach((t) => { d.steps[+t.dataset.i].body = t.value; });
  document.querySelectorAll('.tpl-delay').forEach((t) => { d.steps[+t.dataset.i].delay = t.value === '' ? null : Number(t.value); });
}

// ───────────────────────── Yönlendirme ─────────────────────────
function renderNav() {
  $('#nav').innerHTML = ROUTES.map(([r, l, ic]) => `<a href="#${r}" class="${r === state.route ? 'active' : ''}">${ic}<span>${l}</span></a>`).join('');
}
async function navigate() {
  const r = location.hash.replace('#', '') || 'home';
  if (r !== state.route) { state.campaignNew = false; state.campaignId = null; }
  state.route = pages[r] ? r : 'home';
  renderNav();
  const main = $('#main');
  try {
    if (!state.templates.length || ['new', 'templates', 'replies', 'settings'].includes(state.route)) state.templates = await api('/templates');
    if (!state.settings.hotel_name) state.settings = await api('/settings');
    if (!state.countries) state.countries = await api('/countries');
    main.innerHTML = `<div class="page">${await pages[state.route]()}</div>`;
    afterRender();
  } catch (e) {
    if (e.message !== 'Oturum gerekli') main.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
  }
}
function afterRender() {
  if (state.route === 'new') {
    const form = $('#guest-form');
    const guestFromForm = () => Object.fromEntries(new FormData(form).entries());
    const update = () => {
      const g = guestFromForm();
      const t = state.templates.find((x) => x.id === Number(g.template_id)) || state.templates[0];
      $('#preview-tpl').textContent = t?.name || '';
      $('#preview').innerHTML = phonePreview(t?.steps || [], { ...g, phone: normalizeLocal(g.phone, g.country_code) });
    };
    form.addEventListener('input', update);
    $('#title-seg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $('#title-seg .active')?.classList.remove('active'); b.classList.add('active');
      form.title.value = b.dataset.v; update();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#guest-submit'); btn.disabled = true;
      try {
        const g = await api('/guests', { method: 'POST', body: guestFromForm() });
        toast(`${g.first_name} ${g.title} için karşılama mesajı kuyruğa alındı ✓`, 'ok');
        form.reset(); form.title.value = 'Bey'; form.checkin.value = today();
        $('#title-seg .active')?.classList.remove('active'); $('#title-seg button').classList.add('active');
        form.first_name.focus(); update();
      } catch (err) { toast(err.message, 'err'); }
      finally { btn.disabled = false; }
    });
    update();
  }
  if (state.route === 'guests') {
    let t;
    $('#guest-search').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(async () => { $('#guest-list').innerHTML = guestTable(await api('/guests?q=' + encodeURIComponent(e.target.value))); }, 200);
    });
  }
  if (state.route === 'templates') {
    tplEditor();
    $('#tpl-editor').addEventListener('input', () => { readTplDraft(); tplPreview(); });
    $('#tpl-editor').addEventListener('click', (e) => {
      const b = e.target.closest('#tpl-kind button'); if (!b) return;
      readTplDraft(); state.tplDraft.kind = b.dataset.v; tplEditor();
    });
  }
  if (state.route === 'campaigns' && state.campaignNew) {
    const seg = (id, cb) => $(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $(`${id} .active`)?.classList.remove('active'); b.classList.add('active'); cb?.(b.dataset.v); });
    seg('#camp-title', () => updateCampPreview());
    seg('#camp-when', (v) => $('#camp-start').classList.toggle('hidden', v !== 'later'));
    $('#camp-tpl').addEventListener('change', updateCampPreview);
    $('#camp-text').addEventListener('input', () => { $('#camp-result').classList.add('hidden'); state.campRows = null; updateCampPreview(); });
    $('#camp-cc')?.addEventListener('change', () => { $('#camp-result').classList.add('hidden'); state.campRows = null; });
    $('#camp-file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      $('#camp-text').value = await f.text(); $('#camp-text').dispatchEvent(new Event('input')); toast(`${f.name} yüklendi`);
    });
    updateCampPreview();
  }
  if (state.route === 'replies') {
    $('#reply-search')?.addEventListener('input', (e) => { state.replyQuery = e.target.value; const v = e.target.value; navigate().then(() => { const i = $('#reply-search'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }); });
  }
  if (state.route === 'settings') {
    $('#typing-switch').onclick = (e) => e.target.classList.toggle('on');
    $('#autoreply-switch').onclick = (e) => e.target.classList.toggle('on');
    $('#settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      body.typing_simulation = $('#typing-switch').classList.contains('on') ? '1' : '0';
      body.auto_reply = $('#autoreply-switch').classList.contains('on') ? '1' : '0';
      try { await api('/settings', { method: 'PUT', body }); state.settings = await api('/settings'); $('#brand-name').textContent = state.settings.hotel_name; toast('Ayarlar kaydedildi', 'ok'); }
      catch (err) { toast(err.message, 'err'); }
    });
    $('#password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('/settings', { method: 'PUT', body: Object.fromEntries(new FormData(e.target).entries()) }); e.target.reset(); toast('Şifre güncellendi', 'ok'); }
      catch (err) { toast(err.message, 'err'); }
    });
  }
}

function updateCampPreview() {
  const t = state.templates.find((x) => x.id === Number($('#camp-tpl')?.value));
  if (!t) return;
  const firstLine = ($('#camp-text').value.split('\n').find((l) => (l.replace(/\D/g, '').length >= 10)) || '');
  const def = $('#camp-title .active')?.dataset.v || '';
  const m = firstLine.match(/[A-Za-zÇĞİÖŞÜçğıöşü][^\t;,\d]*/);
  const name = (m ? m[0].trim() : 'Ömer Kahraman').split(' ');
  const g = { first_name: name.slice(0, -1).join(' ') || name[0], last_name: name.length > 1 ? name[name.length - 1] : '', title: /bey/i.test(firstLine) ? 'Bey' : /han[ıi]m/i.test(firstLine) ? 'Hanım' : def, phone: '' };
  $('#camp-preview').innerHTML = phonePreview(t.steps, g);
  const n = $('#camp-text').value.split('\n').filter((l) => l.trim()).length;
  $('#camp-count').textContent = n ? `${n} satır` : '';
}

// ───────────────────────── Eylemler (delegasyon) ─────────────────────────
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  try {
    switch (act) {
      case 'wa-restart': await api('/whatsapp/restart', { method: 'POST' }); toast('WhatsApp yeniden başlatılıyor…'); break;
      case 'wa-diag': {
        const box = $('#wa-diag'); if (box) box.textContent = 'Kontrol ediliyor…';
        const d = await api('/whatsapp/diagnostics');
        const row = (k, v, ok) => `<div><span style="display:inline-block;width:160px">${k}</span><b style="color:${ok === false ? 'var(--red)' : ok ? 'var(--green)' : 'inherit'}">${esc(v)}</b></div>`;
        if (box) box.innerHTML =
          row('Tarayıcı', `${d.browserPath || 'bulunamadı'}${d.browserVersion ? ` (sürüm ${d.browserVersion})` : ''}`, d.browserExists) +
          row('WhatsApp Web erişimi', d.web?.ok ? `erişildi (${d.web.ms} ms)` : `erişilemedi: ${d.web?.error || ''}`, !!d.web?.ok) +
          row('Durum', `${d.status}${d.startedAgoSec != null ? ` · ${d.startedAgoSec} sn` : ''} · ${d.attempts}. deneme`) +
          (d.error ? row('Son hata', d.error, false) : '') +
          row('Sistem', `Node ${d.node} · ${d.platform}`) +
          `<div style="margin-top:8px"><button class="btn btn-sm" data-act="wa-shot">Tarayıcı ekranını göster</button></div><div id="wa-shot"></div>`;
        break;
      }
      case 'wa-shot': {
        const r = await api('/whatsapp/screenshot', { method: 'POST' });
        $('#wa-shot').innerHTML = `<p class="small muted" style="margin:8px 0 4px">${esc(r.title || '')} · ${esc(r.url || '')}</p><img src="/api/whatsapp/screenshot.png?t=${Date.now()}" style="max-width:100%;border-radius:10px;border:1px solid var(--line)">`;
        break;
      }
      case 'wa-logout':
        if (await confirmModal({ title: 'Hesabı ayır', text: 'WhatsApp oturumu kapatılacak. Tekrar bağlanmak için QR kodu yeniden okutmanız gerekir.', okText: 'Ayır', danger: true }))
        { await api('/whatsapp/logout', { method: 'POST' }); toast('Oturum kapatıldı'); }
        break;
      case 'guest-resend': await api(`/guests/${id}/resend`, { method: 'POST' }); toast('Mesajlar yeniden kuyruğa alındı', 'ok'); refreshLists(); break;
      case 'guest-delete':
        if (await confirmModal({ title: 'Misafiri sil', text: 'Bu misafir ve mesaj kayıtları silinecek.', okText: 'Sil', danger: true }))
        { await api(`/guests/${id}`, { method: 'DELETE' }); toast('Silindi'); refreshLists(); }
        break;
      case 'msg-cancel': await api(`/messages/${id}/cancel`, { method: 'POST' }); navigate(); break;
      case 'camp-new': e.preventDefault(); state.campaignNew = true; state.campaignId = null; state.templates = await api('/templates'); navigate(); break;
      case 'camp-back': e.preventDefault(); state.campaignNew = false; state.campaignId = null; navigate(); break;
      case 'camp-open': state.campaignId = Number(id); navigate(); break;
      case 'camp-parse': {
        const text = $('#camp-text').value; if (!text.trim()) throw new Error('Alıcı listesi boş');
        const { rows } = await api('/campaigns/parse', { method: 'POST', body: { text, default_title: $('#camp-title .active')?.dataset.v || '', country_code: $('#camp-cc')?.value } });
        if (!rows.length) throw new Error('Listede çözümlenebilir satır bulunamadı');
        campaignResult(rows); break;
      }
      case 'camp-create': {
        const rows = state.campRows || []; if (!rows.length) throw new Error('Geçerli alıcı yok');
        const name = $('#camp-name').value.trim(); if (!name) throw new Error('Kampanya adı girin');
        if (state.wa.status !== 'ready' && !(await confirmModal({ title: 'WhatsApp bağlı değil', text: 'Kampanya kaydedilir, mesajlar WhatsApp bağlanınca gönderilmeye başlar. Devam edilsin mi?', okText: 'Devam' }))) break;
        if (!(await confirmModal({ title: 'Kampanyayı başlat', text: `${rows.length} kişiye “${name}” mesajı gönderilecek. Onaylıyor musunuz?`, okText: 'Başlat' }))) break;
        const later = $('#camp-when .active')?.dataset.v === 'later';
        const c = await api('/campaigns', { method: 'POST', body: { name, template_id: Number($('#camp-tpl').value), recipients: rows, gap_sec: Number($('#camp-gap').value) || 45, start_at: later ? $('#camp-start').value : null } });
        toast(`Kampanya başlatıldı: ${c.total} alıcı`, 'ok'); state.campaignNew = false; state.campaignId = c.id; navigate(); break;
      }
      case 'camp-pause': await api(`/campaigns/${id}/pause`, { method: 'POST' }); toast('Duraklatıldı'); navigate(); break;
      case 'camp-resume': await api(`/campaigns/${id}/resume`, { method: 'POST' }); toast('Devam ediyor', 'ok'); navigate(); break;
      case 'camp-retry': { const r = await api(`/campaigns/${id}/retry-failed`, { method: 'POST' }); toast(`${r.count} alıcı yeniden kuyruğa alındı`, 'ok'); navigate(); break; }
      case 'camp-cancel':
        if (await confirmModal({ title: 'Kampanyayı iptal et', text: 'Henüz gönderilmemiş mesajlar iptal edilir. Gönderilenler geri alınamaz.', okText: 'İptal et', danger: true }))
        { await api(`/campaigns/${id}/cancel`, { method: 'POST' }); toast('Kampanya iptal edildi'); navigate(); }
        break;
      case 'camp-delete':
        if (await confirmModal({ title: 'Kampanyayı sil', text: 'Kampanya ve alıcı listesi silinir, bekleyen mesajlar iptal edilir.', okText: 'Sil', danger: true }))
        { await api(`/campaigns/${id}`, { method: 'DELETE' }); state.campaignId = null; toast('Silindi'); navigate(); }
        break;
      case 'block-add': { const v = $('#block-phone').value.trim(); if (!v) throw new Error('Numara girin'); await api('/blocklist', { method: 'POST', body: { phone: v, country_code: $('#block-cc')?.value } }); toast('Engel listesine eklendi', 'ok'); navigate(); break; }
      case 'block-del': await api(`/blocklist/${id}`, { method: 'DELETE' }); toast('Kaldırıldı'); navigate(); break;
      case 'hist-filter': state.histFilter = el.dataset.v; navigate(); break;
      case 'tpl-select': state.tplId = Number(id); navigate(); break;
      case 'reply-select': state.replyId = Number(id); navigate(); break;
      case 'reply-copy': {
        const t = state.templates.find((x) => x.id === Number(id));
        const text = t.steps.map((st) => renderLocal(st.body, {})).join('\n\n');
        try { await navigator.clipboard.writeText(text); toast('Metin kopyalandı', 'ok'); }
        catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Metin kopyalandı', 'ok'); }
        break;
      }
      case 'reply-send': {
        const phone = $('#reply-phone').value.trim(); if (!phone) throw new Error('Gönderilecek numarayı girin');
        const r = await api(`/templates/${id}/send`, { method: 'POST', body: { phone, country_code: $('#reply-cc')?.value } });
        $('#reply-phone').value = ''; toast(`Yanıt kuyruğa alındı · ${fmtPhone(r.phone)}`, 'ok'); break;
      }
      case 'tpl-new': state.tplId = -1; state.tplDraft = { name: 'Yeni Şablon', kind: 'welcome', steps: [{ body: 'Hoş geldiniz {{ad}} {{hitap}} 🌿', delay: 0 }], is_default: false }; tplEditor(); break;
      case 'tpl-var': {
        const ta = document.activeElement?.classList?.contains('tpl-body') ? document.activeElement : $('.tpl-body');
        const v = `{{${el.dataset.v}}}`; const s = ta.selectionStart ?? ta.value.length;
        ta.value = ta.value.slice(0, s) + v + ta.value.slice(ta.selectionEnd ?? s); ta.focus(); ta.selectionStart = ta.selectionEnd = s + v.length;
        readTplDraft(); tplPreview(); break;
      }
      case 'tpl-step-add': readTplDraft(); state.tplDraft.steps.push({ body: '', delay: null }); tplEditor(); break;
      case 'tpl-step-del': readTplDraft(); state.tplDraft.steps.splice(+el.dataset.i, 1); tplEditor(); break;
      case 'tpl-save': {
        readTplDraft(); const d = state.tplDraft;
        const saved = d.id ? await api(`/templates/${d.id}`, { method: 'PUT', body: d }) : await api('/templates', { method: 'POST', body: d });
        state.tplId = saved.id; toast('Şablon kaydedildi', 'ok'); navigate(); break;
      }
      case 'tpl-delete':
        if (await confirmModal({ title: 'Şablonu sil', text: `“${state.tplDraft.name}” silinecek.`, okText: 'Sil', danger: true }))
        { await api(`/templates/${state.tplDraft.id}`, { method: 'DELETE' }); state.tplId = null; toast('Şablon silindi'); navigate(); }
        break;
      case 'tpl-test': {
        readTplDraft();
        const phone = $('#test-phone').value.trim(); if (!phone) throw new Error('Test için numara girin');
        for (const s of state.tplDraft.steps) await api('/messages/test', { method: 'POST', body: { phone, country_code: $('#test-cc')?.value, body: renderLocal(s.body, SAMPLE_GUEST) } });
        toast('Test mesajları kuyruğa alındı', 'ok'); break;
      }
    }
  } catch (err) { toast(err.message, 'err'); }
});
$('#wa-pill').onclick = () => { location.hash = '#home'; };
$('#logout-btn').onclick = async () => { await api('/logout', { method: 'POST' }); showLogin(); };

async function refreshLists() {
  if (state.route === 'guests') $('#guest-list').innerHTML = guestTable(await api('/guests?q=' + encodeURIComponent($('#guest-search')?.value || '')));
  if (state.route === 'home') { const g = await api('/guests?limit=8'); const c = $('#main .card:last-child'); if (c) c.querySelector('.table-wrap, .empty')?.replaceWith(Object.assign(document.createElement('div'), { innerHTML: guestTable(g, { compact: true }) }).firstElementChild); }
}

// ───────────────────────── Canlı akış (SSE) ─────────────────────────
let es;
function connectEvents() {
  es?.close();
  es = new EventSource('/api/events');
  es.addEventListener('state', (e) => {
    const d = JSON.parse(e.data);
    const prev = state.wa.status;
    state.wa = d.whatsapp; state.stats = d.stats;
    renderWaPill();
    const waSlot = $('#wa-slot'), statSlot = $('#stats-slot');
    if (waSlot) waSlot.innerHTML = waCard();
    if (statSlot) statSlot.innerHTML = statTiles(state.stats);
    if (prev !== 'ready' && state.wa.status === 'ready') toast('WhatsApp bağlandı ✓', 'ok');
    if (state.route === 'settings' && prev !== state.wa.status) navigate();
  });
  let t;
  es.addEventListener('message', (e) => {
    const d = JSON.parse(e.data);
    state.stats = d.stats;
    const statSlot = $('#stats-slot'); if (statSlot) statSlot.innerHTML = statTiles(state.stats);
    if (d.status === 'failed') toast('Gönderim hatası: ' + (d.error || ''), 'err');
    clearTimeout(t);
    t = setTimeout(() => { if (state.route === 'history' || (state.route === 'campaigns' && !state.campaignNew)) navigate(); else refreshLists(); }, 400);
  });
  es.onerror = () => { es.close(); setTimeout(connectEvents, 3000); };
}

// ───────────────────────── Giriş ─────────────────────────
function showLogin() { es?.close(); $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); setTimeout(() => $('#login-pass').focus(), 50); }
async function showApp() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  state.settings = await api('/settings'); $('#brand-name').textContent = state.settings.hotel_name;
  connectEvents(); navigate();
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  try { await api('/login', { method: 'POST', body: { password: $('#login-pass').value } }); $('#login-pass').value = ''; showApp(); }
  catch (err) { $('#login-error').textContent = err.message; }
});
window.addEventListener('hashchange', navigate);

(async () => {
  const me = await api('/me');
  $('#login-title').textContent = me.hotel_name;
  document.title = `${me.hotel_name} · Misafir Karşılama`;
  if (me.logo) {
    $('.login-logo').outerHTML = `<img class="login-logo-img" src="${me.logo.full}" alt="${esc(me.hotel_name)}">`;
    $('.brand-mark').innerHTML = `<img src="${me.logo.mark}" alt="">`; $('.brand-mark').classList.add('has-logo');
    $('link[rel=icon]').href = me.logo.mark;
  } else if (me.emoji) { $('.login-logo').textContent = me.emoji; $('.brand-mark').textContent = me.emoji; }
  me.authenticated ? showApp() : showLogin();
})();
