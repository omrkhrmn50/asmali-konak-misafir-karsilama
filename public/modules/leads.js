/* Talepler: satış hattı (pano/liste), talep detayı, teklif oluşturma ve gönderme, zaman çizelgesi */
import { $, esc, api, toast, confirmModal, state, I, fmtPhone, fmtDate, fmtDT, badge, hooks, registerModule, countrySelect, today } from '../core.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/></svg>';
export const STAGES = [['new', 'Yeni talep', 'pending'], ['offered', 'Teklif verildi', 'queued'], ['awaiting_payment', 'Ödeme bekleniyor', 'paused'], ['confirmed', 'Onaylandı', 'sent'], ['lost', 'Kaybedildi', 'cancelled']];
const SL = Object.fromEntries(STAGES.map(([k, l, b]) => [k, { label: l, badge: b }]));
const SOURCES = [['whatsapp', 'WhatsApp'], ['phone', 'Telefon'], ['email', 'E-posta'], ['web', 'Web sitesi'], ['agency', 'Acente'], ['walkin', 'Otelde']];
const CUR = ['EUR', 'TRY', 'USD', 'GBP'];
const S = { rows: [], counts: {}, overdue: 0, q: '', view: localStorage.getItem('leads-view') || 'board', roomTypes: [] };
state.leadsOverdue = 0;

const nights = (a, b) => { if (!a || !b) return 0; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n > 0 ? n : 0; };
const money = (n, c) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('tr-TR')} ${c || ''}`);
const overdue = (l) => l.follow_up_at && l.follow_up_at.replace('T', ' ') <= new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ') && !['confirmed', 'lost'].includes(l.stage);
const pax = (l) => [l.adults ? `${l.adults} yetişkin` : '', l.children ? `${l.children} çocuk` : ''].filter(Boolean).join(', ');

async function load() {
  const r = await api(`/leads?q=${encodeURIComponent(S.q)}${S.view === 'list' ? '&stage=all' : ''}`);
  S.rows = r.rows; S.counts = r.counts; S.overdue = r.overdue; state.leadsOverdue = r.overdue;
}
async function loadRoomTypes() { try { const r = await api('/room-types'); S.roomTypes = Array.isArray(r) ? r : []; } catch { S.roomTypes = []; } }

function card(l) {
  const n = nights(l.checkin, l.checkout);
  return `<div class="lead-card ${overdue(l) ? 'overdue' : ''}" draggable="true" data-act="lead-open" data-id="${l.id}" data-lead="${l.id}">
    <div class="lead-top"><b>${esc(l.name || fmtPhone(l.phone) || 'İsimsiz')}</b>${l.conv_unread ? `<i class="ib-unread">${l.conv_unread}</i>` : ''}</div>
    <div class="lead-meta">${l.checkin ? `📅 ${fmtDate(l.checkin)} – ${fmtDate(l.checkout)}${n ? ` · ${n} gece` : ''}` : '<span class="muted">Tarih yok</span>'}</div>
    <div class="lead-meta">${[pax(l), l.rooms > 1 ? `${l.rooms} oda` : '', l.room_type].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</div>
    <div class="lead-foot"><span>${l.offer_amount != null ? `<b>${money(l.offer_amount, l.currency)}</b>` : ''}</span><span class="small ${overdue(l) ? 'lead-due' : 'muted'}">${l.follow_up_at ? '⏰ ' + fmtDT(l.follow_up_at) : fmtDT(l.updated_at)}</span></div>
  </div>`;
}

function boardHtml() {
  return `<div class="lead-board">${STAGES.map(([k, label]) => {
    const items = S.rows.filter((l) => l.stage === k);
    return `<div class="lead-col" data-stage="${k}"><div class="lead-col-head"><b>${label}</b><span>${S.counts[k] || 0}</span></div><div class="lead-col-body">${items.map(card).join('') || '<div class="lead-drop muted small">—</div>'}</div></div>`;
  }).join('')}</div>`;
}
function listHtml() {
  if (!S.rows.length) return '<div class="card empty"><div class="ic">📋</div>Talep yok</div>';
  return `<div class="card"><div class="table-wrap"><table><thead><tr><th>Misafir</th><th>Tarihler</th><th>Kişi / Oda</th><th>Teklif</th><th>Aşama</th><th>Takip</th><th>Güncelleme</th></tr></thead><tbody>
    ${S.rows.map((l) => `<tr class="row-link" data-act="lead-open" data-id="${l.id}">
      <td class="cell-name"><b>${esc(l.name || '—')}</b><span class="mono">${esc(fmtPhone(l.phone))}</span></td>
      <td class="small">${l.checkin ? `${fmtDate(l.checkin)} – ${fmtDate(l.checkout)} <span class="muted">(${nights(l.checkin, l.checkout)} gece)</span>` : '—'}</td>
      <td class="small">${esc([pax(l), `${l.rooms} oda`, l.room_type].filter(Boolean).join(' · '))}</td>
      <td class="mono">${money(l.offer_amount, l.currency)}</td>
      <td>${badge(SL[l.stage]?.badge, SL[l.stage]?.label)}</td>
      <td class="small ${overdue(l) ? 'lead-due' : 'muted'}">${l.follow_up_at ? fmtDT(l.follow_up_at) : '—'}</td>
      <td class="small muted mono">${fmtDT(l.updated_at)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

function formHtml(l, { isNew = false, conv = null } = {}) {
  const rt = S.roomTypes.filter((r) => r.active !== 0);
  const roomField = rt.length
    ? `<select class="input" name="room_type_id">${['<option value="">— Seçin —</option>', ...rt.map((r) => `<option value="${r.id}" ${Number(l.room_type_id) === r.id ? 'selected' : ''}>${esc(r.name)}</option>`)].join('')}</select>`
    : `<input class="input" name="room_type" value="${esc(l.room_type || '')}" placeholder="Deluxe Room, Suite…">`;
  return `<form id="lead-form" autocomplete="off"><div class="form-grid">
    <div class="field"><label>Misafir adı *</label><input class="input" name="name" value="${esc(l.name || '')}" required></div>
    ${isNew && !conv ? `<div class="field"><label>Telefon (WhatsApp)</label><div class="phone-row">${countrySelect('name="country_code"')}<input class="input" name="phone" inputmode="tel" placeholder="532 123 45 67"></div></div>`
      : `<div class="field"><label>Telefon</label><input class="input" value="${esc(fmtPhone(l.phone || conv?.phone || ''))}" disabled></div>`}
    <div class="field"><label>Giriş</label><input class="input" type="date" name="checkin" value="${esc(l.checkin || '')}"></div>
    <div class="field"><label>Çıkış</label><input class="input" type="date" name="checkout" value="${esc(l.checkout || '')}"></div>
    <div class="field"><label>Yetişkin</label><input class="input" type="number" min="0" name="adults" value="${l.adults ?? 2}"></div>
    <div class="field"><label>Çocuk <span class="muted">(yaşlar)</span></label><div class="phone-row"><input class="input" type="number" min="0" name="children" value="${l.children ?? 0}" style="width:80px;flex:none"><input class="input" name="children_ages" value="${esc(l.children_ages || '')}" placeholder="5, 9"></div></div>
    <div class="field"><label>Oda sayısı</label><input class="input" type="number" min="1" name="rooms" value="${l.rooms ?? 1}"></div>
    <div class="field"><label>Oda kategorisi</label>${roomField}</div>
    <div class="field"><label>Kaynak</label><select class="input" name="source">${SOURCES.map(([v, t]) => `<option value="${v}" ${(l.source || (conv ? 'whatsapp' : 'phone')) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="field"><label>E-posta</label><input class="input" type="email" name="email" value="${esc(l.email || '')}"></div>
    <div class="field"><label>Teklif tutarı</label><div class="phone-row"><input class="input" type="number" step="0.01" name="offer_amount" value="${l.offer_amount ?? ''}" placeholder="Toplam"><select class="input" name="currency" style="width:90px;flex:none">${CUR.map((c) => `<option ${(l.currency || state.settings.default_currency || 'EUR') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
    <div class="field"><label>Takip hatırlatması</label><input class="input" type="datetime-local" name="follow_up_at" value="${esc((l.follow_up_at || '').replace(' ', 'T'))}"></div>
    <div class="field span-2"><label>Not (dahili)</label><textarea class="input" name="note" rows="2" placeholder="Balkon istiyor, bütçe 300 €…">${esc(l.note || '')}</textarea></div>
    ${l.stage === 'lost' ? `<div class="field span-2"><label>Kaybedilme nedeni</label><input class="input" name="lost_reason" value="${esc(l.lost_reason || '')}" placeholder="Fiyat, müsaitlik, vazgeçti…"></div>` : ''}
  </div></form>`;
}

async function newPage() {
  const convId = Number(state.query?.conv) || null;
  const conv = convId ? await api(`/conversations/${convId}`).catch(() => null) : null;
  await loadRoomTypes();
  const l = { name: conv?.name || '', phone: conv?.phone || '', adults: 2, children: 0, rooms: 1, currency: state.settings.default_currency || 'EUR' };
  return `
    <div class="page-head"><div><h1>Yeni Talep</h1><p class="muted">${conv ? `Sohbet: ${esc(conv.name || fmtPhone(conv.phone))}` : 'Telefon, e-posta ya da otelde alınan talep'}</p></div>
      <div class="actions"><a class="btn" href="#leads">Vazgeç</a><button class="btn btn-primary" data-act="lead-create" data-conv="${convId || ''}">Talebi kaydet</button></div></div>
    <div class="grid grid-split">
      <div class="card">${formHtml(l, { isNew: true, conv })}</div>
      ${conv ? `<div class="card"><div class="card-head"><h3>Son mesajlar</h3><a class="btn btn-sm" href="#inbox?c=${conv.id}">Sohbeti aç</a></div>${conv.messages.slice(-6).map((m) => `<div class="lead-msg ${m.direction}">${esc(m.body || '[medya]')}</div>`).join('') || '<div class="empty small">Mesaj yok</div>'}</div>` : ''}
    </div>`;
}

async function detailPage(id) {
  const l = await api(`/leads/${id}`);
  await loadRoomTypes();
  S.cur = l;
  const EV = { created: '✨', stage: '➡️', note: '📝', offer_sent: '📤', follow_up: '⏰' };
  return `
    <div class="page-head"><div><a class="small" href="#leads">← Talepler</a><h1>${esc(l.name || fmtPhone(l.phone))}</h1>
        <p class="muted">${l.checkin ? `${fmtDate(l.checkin)} – ${fmtDate(l.checkout)} · ${l.nights} gece · ` : ''}${esc(pax(l))}${l.room_type ? ' · ' + esc(l.room_type) : ''} · ${esc(fmtPhone(l.phone))}</p></div>
      <div class="actions">${l.conversation_id ? `<a class="btn" href="#inbox?c=${l.conversation_id}">💬 Sohbet${l.conv_unread ? ` <i class="ib-unread">${l.conv_unread}</i>` : ''}</a>` : ''}
        ${l.stage === 'confirmed' && !l.reservation_id ? `<button class="btn btn-wa" data-act="lead-reserve" data-id="${l.id}">🏨 Rezervasyona çevir</button>` : ''}
        ${l.reservation_id ? `<a class="btn" href="#reservations/${l.reservation_id}">🏨 Rezervasyon #${l.reservation_id}</a>` : ''}
        <button class="btn btn-ghost btn-danger btn-sm" data-act="lead-delete" data-id="${l.id}">Sil</button></div></div>
    <div class="segment lead-stages" id="lead-stage">${STAGES.map(([k, label]) => `<button data-act="lead-stage" data-id="${l.id}" data-v="${k}" class="${l.stage === k ? 'active' : ''}">${label}</button>`).join('')}</div>
    <div class="grid grid-split" style="margin-top:18px">
      <div>
        <div class="card"><div class="card-head"><h3>Talep bilgileri</h3><button class="btn btn-primary btn-sm" data-act="lead-save" data-id="${l.id}">Kaydet</button></div>${formHtml(l)}</div>
        <div class="card"><div class="card-head"><h3>Teklif</h3><span class="small muted">Otelin teklif şablonu talep bilgileriyle doldurulur</span></div>
          <div class="form-grid"><div class="field"><label>Gecelik fiyat <span class="muted">(isteğe bağlı)</span></label><input class="input" type="number" step="0.01" id="offer-nightly" placeholder="${esc(l.currency)}"></div>
            <div class="field"><label>&nbsp;</label><div class="actions"><button class="btn" data-act="lead-offer-preview" data-id="${l.id}">Metni oluştur</button></div></div></div>
          <textarea class="input" id="offer-text" rows="12" style="margin-top:12px;font-size:13px" placeholder="“Metni oluştur” ile teklif metni burada belirir; göndermeden önce düzenleyebilirsiniz.">${esc(l.offer_text || '')}</textarea>
          <div class="actions" style="margin-top:12px;justify-content:flex-end"><button class="btn btn-wa" data-act="lead-offer-send" data-id="${l.id}" ${l.phone ? '' : 'disabled title="Telefon yok"'}>${I.send} WhatsApp'tan gönder</button></div></div>
      </div>
      <div>
        <div class="card"><div class="card-head"><h3>Zaman çizelgesi</h3></div>
          <div class="actions" style="margin-bottom:12px"><input class="input" id="lead-note" placeholder="Not ekle…" style="flex:1"><button class="btn btn-sm" data-act="lead-note" data-id="${l.id}">Ekle</button></div>
          <div class="timeline">${l.events.map((e) => `<div class="tl-item"><i>${EV[e.type] || '•'}</i><div><div>${esc(e.text)}</div><span class="small muted">${fmtDT(e.created_at)}${e.user_name ? ' · ' + esc(e.user_name) : ''}</span></div></div>`).join('')}</div></div>
        ${l.lastMsgs.length ? `<div class="card"><div class="card-head"><h3>Son mesajlar</h3><a class="btn btn-sm" href="#inbox?c=${l.conversation_id}">Sohbeti aç</a></div>${l.lastMsgs.map((m) => `<div class="lead-msg ${m.direction}">${esc(m.body || '[medya]')}</div>`).join('')}</div>` : ''}
      </div>
    </div>`;
}

const formData = () => { const f = $('#lead-form'); const d = Object.fromEntries(new FormData(f).entries()); if (d.room_type_id) d.room_type = S.roomTypes.find((r) => r.id === Number(d.room_type_id))?.name || ''; return d; };

registerModule({
  routes: [{ route: 'leads', label: 'Talepler', icon: ICON, group: 'Satış', badge: () => state.leadsOverdue, roles: ['admin', 'sales'] }],
  pages: {
    async leads() {
      if (state.sub === 'new') return newPage();
      if (state.sub) return detailPage(state.sub);
      await load();
      return `
        <div class="page-head"><div><h1>Talepler</h1><p class="muted">${S.overdue ? `<b style="color:var(--red)">${S.overdue} takip gecikti</b> · ` : ''}${Object.entries(S.counts).filter(([k]) => k !== 'lost').reduce((a, [, n]) => a + n, 0)} aktif talep</p></div>
          <div class="actions"><input class="input" id="lead-q" placeholder="Ara…" value="${esc(S.q)}" style="width:220px">
            <div class="segment"><button data-act="lead-view" data-v="board" class="${S.view === 'board' ? 'active' : ''}">Pano</button><button data-act="lead-view" data-v="list" class="${S.view === 'list' ? 'active' : ''}">Liste</button></div>
            <a class="btn btn-primary" href="#leads/new">${I.plus} Yeni talep</a></div></div>
        <div id="lead-body">${S.view === 'board' ? boardHtml() : listHtml()}</div>`;
    },
  },
  afterRender(route) {
    if (route !== 'leads') return;
    const q = $('#lead-q'); let t;
    q?.addEventListener('input', (e) => { S.q = e.target.value; clearTimeout(t); t = setTimeout(async () => { await load(); $('#lead-body').innerHTML = S.view === 'board' ? boardHtml() : listHtml(); }, 250); });
    // Sürükle-bırak ile aşama değiştirme
    const board = $('.lead-board'); if (!board) return;
    board.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-lead]'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.lead); c.classList.add('dragging'); } });
    board.addEventListener('dragend', (e) => e.target.closest?.('[data-lead]')?.classList.remove('dragging'));
    board.querySelectorAll('.lead-col').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', async (e) => {
        e.preventDefault(); col.classList.remove('over');
        const id = e.dataTransfer.getData('text/plain'); if (!id) return;
        try { await api(`/leads/${id}`, { method: 'PUT', body: { stage: col.dataset.stage } }); await load(); $('#lead-body').innerHTML = boardHtml(); hooks.navigate(); }
        catch (err) { toast(err.message, 'err'); }
      });
    });
  },
  actions: {
    'lead-open': (_el, id) => { location.hash = `#leads/${id}`; },
    'lead-view': async (el) => { S.view = el.dataset.v; localStorage.setItem('leads-view', S.view); hooks.navigate(); },
    'lead-create': async (el) => {
      const d = formData(); if (!d.name && !d.phone) throw new Error('İsim veya telefon girin');
      const l = await api('/leads', { method: 'POST', body: { ...d, conversation_id: el.dataset.conv || null } });
      toast('Talep oluşturuldu', 'ok'); location.hash = `#leads/${l.id}`;
    },
    'lead-save': async (_el, id) => { await api(`/leads/${id}`, { method: 'PUT', body: formData() }); toast('Kaydedildi', 'ok'); hooks.navigate(); },
    'lead-stage': async (el, id) => {
      const v = el.dataset.v;
      if (v === 'lost') { const ok = await confirmModal({ title: 'Kaybedildi olarak işaretle', text: 'Talep kapanacak; nedenini detayda yazabilirsiniz.', okText: 'Kaybedildi', danger: true }); if (!ok) return; }
      await api(`/leads/${id}`, { method: 'PUT', body: { ...formData(), stage: v } }); toast(`Aşama: ${SL[v].label}`, 'ok'); hooks.navigate();
    },
    'lead-note': async (_el, id) => { const t = $('#lead-note').value.trim(); if (!t) return; await api(`/leads/${id}/note`, { method: 'POST', body: { text: t } }); hooks.navigate(); },
    'lead-offer-preview': async (_el, id) => {
      const r = await api(`/leads/${id}/offer`, { method: 'POST', body: { ...formData(), nightly: $('#offer-nightly').value, send: false } });
      $('#offer-text').value = r.text; toast('Teklif metni oluşturuldu', 'ok');
    },
    'lead-offer-send': async (el, id) => {
      let text = $('#offer-text').value.trim();
      if (!text) { const r = await api(`/leads/${id}/offer`, { method: 'POST', body: { ...formData(), nightly: $('#offer-nightly').value, send: false } }); text = r.text; $('#offer-text').value = text; }
      const ok = await confirmModal({ title: 'Teklifi gönder', text: `Teklif ${fmtPhone(S.cur.phone)} numarasına WhatsApp'tan gönderilecek ve aşama "Teklif verildi" olacak.`, okText: 'Gönder' });
      if (!ok) return;
      el.disabled = true;
      try { await api(`/leads/${id}/offer`, { method: 'POST', body: { ...formData(), text, send: true } }); toast('Teklif kuyruğa alındı', 'ok'); hooks.navigate(); } finally { el.disabled = false; }
    },
    'lead-reserve': (_el, id) => { location.hash = `#reservations/new?lead=${id}`; },
    'lead-delete': async (_el, id) => {
      if (!(await confirmModal({ title: 'Talebi sil', text: 'Talep ve zaman çizelgesi silinecek; sohbet kalır.', okText: 'Sil', danger: true }))) return;
      await api(`/leads/${id}`, { method: 'DELETE' }); toast('Silindi'); location.hash = '#leads';
    },
  },
  onEvent(type) { if (type === 'lead' && state.route === 'leads' && !state.sub) load().then(() => { const b = $('#lead-body'); if (b) b.innerHTML = S.view === 'board' ? boardHtml() : listHtml(); }); },
});
