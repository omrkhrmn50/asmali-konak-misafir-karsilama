/* Takvim (müsaitlik), Rezervasyonlar ve Odalar & Fiyatlar */
import { $, esc, api, toast, confirmModal, state, I, fmtPhone, fmtDate, fmtDT, badge, hooks, registerModule, countrySelect, today } from '../core.js';

const CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const BED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 18h18M5 10V6h6v4M13 10V6h6v4"/></svg>';
const KEY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M10.9 12.1L21 2M15 8l3 3M18 5l3 3"/></svg>';
const RST = { option: ['Opsiyon', 'pending'], confirmed: ['Onaylı', 'sent'], checked_in: ['Otelde', 'queued'], checked_out: ['Çıkış yaptı', 'done'], cancelled: ['İptal', 'cancelled'] };
const CUR = ['EUR', 'TRY', 'USD', 'GBP'];
const nights = (a, b) => { if (!a || !b) return 0; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n > 0 ? n : 0; };
const money = (n, c) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('tr-TR')} ${c || ''}`);
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const monthStart = (d) => d.slice(0, 8) + '01';
const S = { month: monthStart(today()), filter: 'upcoming', q: '', types: [] };

// ───────── Takvim ─────────
async function calendarPage() {
  const from = S.month, to = addDays(monthStart(addDays(from, 35)), 0);
  const av = await api(`/availability?from=${from}&to=${to}`);
  const arr = await api(`/reservations/arrivals?date=${today()}`);
  const label = new Date(from + 'T00:00:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  const dow = (d) => new Date(d + 'T00:00:00').toLocaleDateString('tr-TR', { weekday: 'short' }).slice(0, 2);
  const grid = av.types.length ? `
    <div class="cal-wrap"><table class="cal">
      <thead><tr><th class="cal-type">Oda tipi</th>${av.days.map((d) => `<th class="${[0, 6].includes(new Date(d + 'T00:00:00').getDay()) ? 'we' : ''} ${d === today() ? 'today' : ''}"><span>${dow(d)}</span><b>${Number(d.slice(8))}</b></th>`).join('')}</tr></thead>
      <tbody>${av.types.map((t) => `<tr><td class="cal-type"><b>${esc(t.name)}</b><span class="small muted">${t.count} oda${t.base_price != null ? ' · ' + money(t.base_price, t.currency) : ''}</span></td>
        ${t.cells.map((c) => { const pms = c.pms_free != null; const free = pms ? c.pms_free : c.free; const price = pms && c.pms_price != null ? c.pms_price : c.price; const ratio = t.count ? (pms ? 1 - free / Math.max(t.count, free) : c.booked / t.count) : 0; const cls = free === 0 || c.stopsell ? 'full' : ratio >= .5 ? 'busy' : ''; return `<td class="cal-cell ${cls} ${c.date === today() ? 'today' : ''} ${pms ? 'pms' : ''}" data-act="cal-new" data-type="${t.id}" data-date="${c.date}" title="${esc(t.name)} · ${fmtDate(c.date)} · ${free} boş${pms ? ' (Elektraweb)' : ' / ' + t.count}${c.stopsell ? ' · satışa kapalı' : ''}${price != null ? ' · ' + money(price, t.currency) : ''}"><b>${c.stopsell ? '✕' : free}</b>${price != null ? `<span>${Number(price).toLocaleString('tr-TR')}</span>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody>
    </table></div>${av.pms ? '<p class="small muted" style="margin-top:8px">Müsaitlik ve fiyatlar <b>Elektraweb</b>\'den canlı alınır (eşlenmiş oda tipleri için); ✕ satışa kapalı.</p>' : av.pms_error ? `<p class="small" style="margin-top:8px;color:var(--red)">Elektraweb: ${esc(av.pms_error)} — yerel veriler gösteriliyor.</p>` : ''}` : `<div class="card empty"><div class="ic">🛏️</div>Henüz oda tipi yok. <a href="#rooms">Odalar &amp; Fiyatlar</a>'dan ekleyin.</div>`;
  const dayList = (list, kind) => list.length ? list.map((r) => `<div class="arr-row"><div><b>${esc(r.name)}</b><span class="small muted">${esc(r.type_name || r.room_type || '')}${r.rooms > 1 ? ` · ${r.rooms} oda` : ''} · ${r.adults}+${r.children} · ${esc(fmtPhone(r.phone))}</span></div>
      ${kind === 'arr' ? (r.welcomed ? badge('sent', 'Karşılandı') : r.phone ? `<button class="btn btn-sm btn-wa" data-act="res-welcome" data-id="${r.id}">${I.send} Karşılama</button>` : '') : `<a class="btn btn-sm" href="#reservations/${r.id}">Aç</a>`}</div>`).join('') : '<div class="empty small" style="padding:14px">Yok</div>';
  return `
    <div class="page-head"><div><h1>Takvim</h1><p class="muted">Müsaitlik ve gecelik fiyat · hücreye tıklayarak rezervasyon açın</p></div>
      <div class="actions"><button class="btn btn-icon" data-act="cal-prev">‹</button><b style="min-width:150px;text-align:center">${label}</b><button class="btn btn-icon" data-act="cal-next">›</button><button class="btn btn-sm" data-act="cal-today">Bugün</button><a class="btn btn-primary" href="#reservations/new">${I.plus} Rezervasyon</a></div></div>
    ${grid}
    <div class="grid grid-2" style="margin-top:18px">
      <div class="card"><div class="card-head"><h3>Bugün giriş</h3><span class="small muted">${arr.arrivals.length}</span></div>${dayList(arr.arrivals, 'arr')}</div>
      <div class="card"><div class="card-head"><h3>Bugün çıkış</h3><span class="small muted">${arr.departures.length}</span></div>${dayList(arr.departures, 'dep')}</div>
    </div>`;
}

// ───────── Rezervasyonlar ─────────
async function loadTypes() { S.types = await api('/room-types'); }
function resForm(r, { isNew = false } = {}) {
  return `<form id="res-form" autocomplete="off"><div class="form-grid">
    <div class="field"><label>Misafir adı *</label><input class="input" name="name" value="${esc(r.name || '')}" required></div>
    ${isNew || !r.phone ? `<div class="field"><label>Telefon</label><div class="phone-row">${countrySelect('name="country_code"')}<input class="input" name="phone" inputmode="tel" placeholder="532 123 45 67" value="${esc(r.phone_raw || '')}"></div></div>`
      : `<div class="field"><label>Telefon</label><input class="input" value="${esc(fmtPhone(r.phone))}" disabled></div>`}
    <div class="field"><label>Giriş *</label><input class="input" type="date" name="checkin" value="${esc(r.checkin || '')}" required></div>
    <div class="field"><label>Çıkış *</label><input class="input" type="date" name="checkout" value="${esc(r.checkout || '')}" required></div>
    <div class="field"><label>Oda tipi</label><select class="input" name="room_type_id"><option value="">— Seçin —</option>${S.types.map((t) => `<option value="${t.id}" ${Number(r.room_type_id) === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Oda sayısı</label><input class="input" type="number" min="1" name="rooms" value="${r.rooms ?? 1}"></div>
    <div class="field"><label>Yetişkin</label><input class="input" type="number" min="0" name="adults" value="${r.adults ?? 2}"></div>
    <div class="field"><label>Çocuk</label><input class="input" type="number" min="0" name="children" value="${r.children ?? 0}"></div>
    <div class="field"><label>Toplam tutar</label><div class="phone-row"><input class="input" type="number" step="0.01" name="total" value="${r.total ?? ''}" id="res-total"><select class="input" name="currency" style="width:90px;flex:none">${CUR.map((c) => `<option ${(r.currency || state.settings.default_currency || 'EUR') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div><span class="small muted" id="res-quote"></span></div>
    <div class="field"><label>Alınan ödeme</label><input class="input" type="number" step="0.01" name="paid" value="${r.paid ?? 0}"></div>
    <div class="field"><label>Durum</label><select class="input" name="status">${Object.entries(RST).map(([k, [l]]) => `<option value="${k}" ${(r.status || 'confirmed') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>PMS / Onay no</label><input class="input" name="pms_ref" value="${esc(r.pms_ref || '')}" placeholder="PMS'deki rezervasyon no"></div>
    <div class="field"><label>E-posta</label><input class="input" type="email" name="email" value="${esc(r.email || '')}"></div>
    <div class="field"><label>Kaynak</label><select class="input" name="source">${[['whatsapp', 'WhatsApp'], ['phone', 'Telefon'], ['email', 'E-posta'], ['web', 'Web'], ['agency', 'Acente'], ['walkin', 'Otelde']].map(([v, l]) => `<option value="${v}" ${(r.source || 'whatsapp') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field span-2"><label>Not</label><textarea class="input" name="note" rows="2">${esc(r.note || '')}</textarea></div>
  </div></form>`;
}
const resData = () => Object.fromEntries(new FormData($('#res-form')).entries());
async function bindQuote() {
  const f = $('#res-form'); if (!f) return;
  const run = async () => {
    const d = resData(); const q = $('#res-quote'); if (!q) return;
    if (!d.room_type_id || !d.checkin || !d.checkout) { q.textContent = ''; return; }
    try {
      const r = await api('/quote', { method: 'POST', body: { room_type_id: d.room_type_id, checkin: d.checkin, checkout: d.checkout, rooms: d.rooms } });
      if (!r.ok) { q.textContent = 'Bu tarihler için fiyat tanımlı değil'; return; }
      q.innerHTML = `Fiyat listesi: <b>${money(r.total, r.currency)}</b> (${r.nights} gece × ${d.rooms} oda) · boş: ${r.free ?? '—'} ${!$('#res-total').value ? '<a href="#" data-act="res-use-quote" data-v="' + r.total + '">tutarı kullan</a>' : ''}`;
    } catch { q.textContent = ''; }
  };
  f.addEventListener('change', run); run();
}
async function resNewPage() {
  await loadTypes();
  const leadId = Number(state.query?.lead) || null;
  const lead = leadId ? await api(`/leads/${leadId}`).catch(() => null) : null;
  const r = lead ? { name: lead.name, phone: lead.phone, room_type_id: lead.room_type_id, rooms: lead.rooms, adults: lead.adults, children: lead.children, checkin: lead.checkin, checkout: lead.checkout, total: lead.offer_amount, currency: lead.currency, source: lead.source, email: lead.email }
    : { checkin: state.query?.date || today(), checkout: state.query?.date ? addDays(state.query.date, 1) : '', room_type_id: state.query?.type || '' };
  return `
    <div class="page-head"><div><h1>Yeni Rezervasyon</h1><p class="muted">${lead ? `Talep #${lead.id} · ${esc(lead.name)}` : 'Onaylanan konaklamayı kaydedin; PMS numarasını da yazabilirsiniz'}</p></div>
      <div class="actions"><a class="btn" href="${lead ? '#leads/' + lead.id : '#reservations'}">Vazgeç</a><button class="btn btn-primary" data-act="res-create" data-lead="${leadId || ''}">Kaydet</button></div></div>
    <div class="card">${resForm({ ...r, phone: lead ? lead.phone : '' }, { isNew: !lead })}${lead && lead.phone ? `<p class="small muted" style="margin-top:8px">Telefon: ${esc(fmtPhone(lead.phone))} (talepten)</p>` : ''}</div>`;
}
async function resDetailPage(id) {
  await loadTypes();
  const r = await api(`/reservations/${id}`);
  return `
    <div class="page-head"><div><a class="small" href="#reservations">← Rezervasyonlar</a><h1>${esc(r.name)} ${badge(RST[r.status]?.[1], RST[r.status]?.[0])}</h1>
        <p class="muted">${fmtDate(r.checkin)} – ${fmtDate(r.checkout)} · ${r.nights} gece · ${esc(r.type_name || r.room_type || 'Oda tipi yok')}${r.rooms > 1 ? ` × ${r.rooms}` : ''} · ${money(r.total, r.currency)}${r.pms_ref ? ' · PMS ' + esc(r.pms_ref) : ''}</p></div>
      <div class="actions">${r.conversation_id ? `<a class="btn" href="#inbox?c=${r.conversation_id}">💬 Sohbet</a>` : ''}${r.lead_id ? `<a class="btn" href="#leads/${r.lead_id}">Talep #${r.lead_id}</a>` : ''}
        ${r.phone && r.status !== 'cancelled' ? (r.guest ? badge('sent', 'Karşılama gönderildi') : `<button class="btn btn-wa" data-act="res-welcome" data-id="${r.id}">${I.send} Karşılama mesajı</button>`) : ''}
        ${r.status !== 'cancelled' ? `<button class="btn btn-sm btn-danger btn-ghost" data-act="res-cancel" data-id="${r.id}">İptal et</button>` : `<button class="btn btn-sm btn-ghost btn-danger" data-act="res-delete" data-id="${r.id}">Sil</button>`}</div></div>
    <div class="card"><div class="card-head"><h3>Rezervasyon bilgileri</h3><button class="btn btn-primary btn-sm" data-act="res-save" data-id="${r.id}">Kaydet</button></div>${resForm(r)}
      <p class="small muted" style="margin-top:10px">Oluşturma: ${fmtDT(r.created_at)} · Güncelleme: ${fmtDT(r.updated_at)}</p></div>`;
}
async function resListPage() {
  const rows = await api(`/reservations?filter=${S.filter}&q=${encodeURIComponent(S.q)}`);
  const F = [['upcoming', 'Yaklaşan'], ['inhouse', 'Oteldekiler'], ['past', 'Geçmiş'], ['cancelled', 'İptal'], ['all', 'Tümü']];
  return `
    <div class="page-head"><div><h1>Rezervasyonlar</h1><p class="muted">${rows.length} kayıt</p></div>
      <div class="actions"><input class="input" id="res-q" placeholder="Ad, telefon, PMS no…" value="${esc(S.q)}" style="width:220px"><div class="segment">${F.map(([v, l]) => `<button data-act="res-filter" data-v="${v}" class="${S.filter === v ? 'active' : ''}">${l}</button>`).join('')}</div><a class="btn btn-primary" href="#reservations/new">${I.plus} Yeni</a></div></div>
    <div class="card">${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Misafir</th><th>Giriş – Çıkış</th><th>Oda</th><th>Kişi</th><th>Tutar</th><th>Durum</th><th>PMS</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="row-link" data-act="res-open" data-id="${r.id}"><td class="cell-name"><b>${esc(r.name)}</b><span class="mono">${esc(fmtPhone(r.phone))}</span></td>
        <td class="small">${fmtDate(r.checkin)} – ${fmtDate(r.checkout)} <span class="muted">(${nights(r.checkin, r.checkout)} gece)</span></td>
        <td class="small">${esc(r.type_name || r.room_type || '—')}${r.rooms > 1 ? ` × ${r.rooms}` : ''}</td><td class="small">${r.adults}+${r.children}</td>
        <td class="mono">${money(r.total, r.currency)}${r.paid ? `<div class="small muted">ödenen ${money(r.paid, r.currency)}</div>` : ''}</td>
        <td>${badge(RST[r.status]?.[1], RST[r.status]?.[0])}</td><td class="small mono muted">${esc(r.pms_ref || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><div class="ic">🏨</div>Rezervasyon yok</div>'}</div>`;
}

// ───────── Odalar & Fiyatlar ─────────
async function roomsPage() {
  const types = await api('/room-types?all=1');
  const rates = await api('/rates');
  const cur = state.settings.default_currency || 'EUR';
  return `
    <div class="page-head"><div><h1>Odalar &amp; Fiyatlar</h1><p class="muted">Oda tipleri, adetleri ve dönemsel gecelik fiyatlar (teklif ve takvimde kullanılır)</p></div></div>
    <div class="grid grid-split">
      <div>
        ${types.map((t) => `<div class="card ${t.active ? '' : 'muted'}" id="rt-${t.id}">
          <form class="form-grid rt-form" data-id="${t.id}">
            <div class="field span-2"><label>Oda tipi</label><input class="input" name="name" value="${esc(t.name)}"></div>
            <div class="field"><label>Oda adedi</label><input class="input" type="number" min="0" name="count" value="${t.count}"></div>
            <div class="field"><label>Kapasite (kişi)</label><input class="input" type="number" min="1" name="capacity" value="${t.capacity}"></div>
            <div class="field"><label>Taban gecelik fiyat</label><div class="phone-row"><input class="input" type="number" step="0.01" name="base_price" value="${t.base_price ?? ''}"><select class="input" name="currency" style="width:90px;flex:none">${CUR.map((c) => `<option ${t.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
            <div class="field"><label>Açıklama</label><input class="input" name="description" value="${esc(t.description || '')}" placeholder="Balkonlu, manzaralı…"></div>
          </form>
          <div class="actions" style="margin-top:12px;justify-content:space-between">
            <div class="actions"><button class="btn btn-sm btn-primary" data-act="rt-save" data-id="${t.id}">Kaydet</button>${t.active ? `<button class="btn btn-sm btn-ghost btn-danger" data-act="rt-delete" data-id="${t.id}">Kaldır</button>` : `<button class="btn btn-sm" data-act="rt-restore" data-id="${t.id}">Geri al</button>`}</div>
            <span class="small muted">${rates.filter((r) => r.room_type_id === t.id).length} dönem fiyatı${t.ew_room_type_id ? ` · Elektraweb #${t.ew_room_type_id}` : ''}</span>
          </div>
          <div class="rate-list">${rates.filter((r) => r.room_type_id === t.id).map((r) => `<div class="rate-row"><span>${fmtDate(r.start_date)} – ${fmtDate(r.end_date)}</span><b>${money(r.price, t.currency)}</b><span class="small muted">${esc(r.note)}</span><button class="btn btn-sm btn-ghost" data-act="rate-del" data-id="${r.id}">×</button></div>`).join('')}
            <form class="rate-add" data-type="${t.id}"><input class="input" type="date" name="start_date" required><input class="input" type="date" name="end_date" required><input class="input" type="number" step="0.01" name="price" placeholder="Gecelik" required style="width:110px"><input class="input" name="note" placeholder="Yılbaşı, yaz…" style="width:120px"><button class="btn btn-sm" type="submit">${I.plus} Dönem</button></form>
          </div>
        </div>`).join('')}
        <div class="card"><div class="card-head"><h3>Yeni oda tipi</h3></div>
          <form class="form-grid" id="rt-new"><div class="field span-2"><label>Ad</label><input class="input" name="name" placeholder="Deluxe Room"></div>
            <div class="field"><label>Adet</label><input class="input" type="number" min="0" name="count" value="1"></div><div class="field"><label>Kapasite</label><input class="input" type="number" min="1" name="capacity" value="2"></div>
            <div class="field"><label>Taban fiyat</label><input class="input" type="number" step="0.01" name="base_price"></div><div class="field"><label>Para birimi</label><select class="input" name="currency">${CUR.map((c) => `<option ${cur === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div></form>
          <div class="actions" style="margin-top:12px"><button class="btn btn-primary" data-act="rt-create">${I.plus} Ekle</button></div></div>
      </div>
      <div class="card"><div class="card-head"><h3>Nasıl çalışır?</h3></div>
        <ul class="small muted" style="padding-left:18px;display:grid;gap:8px">
          <li><b>Oda adedi</b> takvimdeki müsaitliği belirler: onaylı rezervasyonlar düşülür, kalan boş oda görünür. Adet 0 ise tip takvimde görünür ama satılamaz.</li>
          <li><b>Taban fiyat</b> her gün için geçerlidir; <b>dönem fiyatı</b> tanımlı tarihlerde tabanı ezer (ör. yılbaşı, yaz sezonu).</li>
          <li>Talep detayında oda tipi ve tarih seçiliyse teklif tutarı bu listeden otomatik hesaplanır; gecelik fiyat yazarsanız o kullanılır.</li>
          <li>PMS'deki rezervasyonları buraya yazmak zorunda değilsiniz; ancak takvimin doğru olması için WhatsApp dışı satışları da girmeniz önerilir.</li>
        </ul></div>
    </div>`;
}

registerModule({
  routes: [
    { route: 'calendar', label: 'Takvim', icon: CAL, group: 'Satış' },
    { route: 'reservations', label: 'Rezervasyonlar', icon: KEY, group: 'Satış' },
    { route: 'rooms', label: 'Odalar & Fiyatlar', icon: BED, group: 'Yönetim', roles: ['admin'] },
  ],
  pages: {
    calendar: calendarPage,
    async reservations() { if (state.sub === 'new') return resNewPage(); if (state.sub) return resDetailPage(state.sub); return resListPage(); },
    rooms: roomsPage,
  },
  afterRender(route) {
    if (route === 'reservations') {
      let t; $('#res-q')?.addEventListener('input', (e) => { S.q = e.target.value; clearTimeout(t); t = setTimeout(() => hooks.navigate(), 300); });
      bindQuote();
    }
    if (route === 'rooms') {
      document.querySelectorAll('.rate-add').forEach((f) => f.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await api('/rates', { method: 'POST', body: { room_type_id: f.dataset.type, ...Object.fromEntries(new FormData(f).entries()) } }); toast('Dönem fiyatı eklendi', 'ok'); hooks.navigate(); }
        catch (err) { toast(err.message, 'err'); }
      }));
    }
  },
  actions: {
    'cal-prev': () => { S.month = monthStart(addDays(S.month, -1)); hooks.navigate(); },
    'cal-next': () => { S.month = monthStart(addDays(S.month, 32)); hooks.navigate(); },
    'cal-today': () => { S.month = monthStart(today()); hooks.navigate(); },
    'cal-new': (el) => { location.hash = `#reservations/new?date=${el.dataset.date}&type=${el.dataset.type}`; },
    'res-open': (_el, id) => { location.hash = `#reservations/${id}`; },
    'res-filter': (el) => { S.filter = el.dataset.v; hooks.navigate(); },
    'res-use-quote': (el) => { $('#res-total').value = el.dataset.v; $('#res-form').dispatchEvent(new Event('change')); },
    'res-create': async (el) => {
      const d = resData(); if (!d.name) throw new Error('Misafir adı girin');
      try { const r = await api('/reservations', { method: 'POST', body: { ...d, lead_id: el.dataset.lead || null } }); toast('Rezervasyon kaydedildi', 'ok'); location.hash = `#reservations/${r.id}`; }
      catch (e) {
        if (/yeterli oda yok/.test(e.message) && await confirmModal({ title: 'Müsaitlik uyarısı', text: e.message + '\nYine de kaydedilsin mi?', okText: 'Yine de kaydet', danger: true })) {
          const r = await api('/reservations', { method: 'POST', body: { ...d, lead_id: el.dataset.lead || null, force: true } }); toast('Rezervasyon kaydedildi (kapasite aşıldı)', 'ok'); location.hash = `#reservations/${r.id}`;
        } else throw e;
      }
    },
    'res-save': async (_el, id) => { await api(`/reservations/${id}`, { method: 'PUT', body: resData() }); toast('Kaydedildi', 'ok'); hooks.navigate(); },
    'res-cancel': async (_el, id) => { if (!(await confirmModal({ title: 'Rezervasyonu iptal et', text: 'Oda takvimde tekrar boş görünecek.', okText: 'İptal et', danger: true }))) return; await api(`/reservations/${id}`, { method: 'PUT', body: { status: 'cancelled' } }); toast('İptal edildi'); hooks.navigate(); },
    'res-delete': async (_el, id) => { if (!(await confirmModal({ title: 'Kaydı sil', text: 'Rezervasyon kaydı kalıcı olarak silinecek.', okText: 'Sil', danger: true }))) return; await api(`/reservations/${id}`, { method: 'DELETE' }); location.hash = '#reservations'; },
    'res-welcome': async (el, id) => {
      const root = $('#modal-root');
      root.innerHTML = `<div class="modal-bg"><div class="modal"><h2>Karşılama mesajı</h2><p class="muted small" style="margin-bottom:14px">Misafir, Yeni Misafir ekranındaki gibi kaydedilir ve karşılama mesajları WhatsApp'tan gönderilir.</p>
        <div class="form-grid"><div class="field"><label>Hitap</label><select class="input" id="wl-title"><option>Bey</option><option>Hanım</option><option value="">Hitapsız</option></select></div><div class="field"><label>Oda no</label><input class="input" id="wl-room" placeholder="204"></div></div>
        <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-wa" data-x="1">${I.send} Gönder</button></div></div></div>`;
      root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
        if (b.dataset.x === '1') { try { await api(`/reservations/${id}/welcome`, { method: 'POST', body: { title: $('#wl-title').value, room: $('#wl-room').value } }); root.innerHTML = ''; toast('Karşılama mesajları kuyruğa alındı', 'ok'); hooks.navigate(); } catch (e) { toast(e.message, 'err'); } }
        else root.innerHTML = '';
      });
    },
    'rt-save': async (_el, id) => { const f = $(`.rt-form[data-id="${id}"]`); await api(`/room-types/${id}`, { method: 'PUT', body: Object.fromEntries(new FormData(f).entries()) }); toast('Kaydedildi', 'ok'); },
    'rt-create': async () => { const d = Object.fromEntries(new FormData($('#rt-new')).entries()); if (!d.name) throw new Error('Oda tipi adı girin'); await api('/room-types', { method: 'POST', body: d }); toast('Oda tipi eklendi', 'ok'); hooks.navigate(); },
    'rt-delete': async (_el, id) => { if (!(await confirmModal({ title: 'Oda tipini kaldır', text: 'Rezervasyonu olan tipler arşivlenir, olmayanlar silinir.', okText: 'Kaldır', danger: true }))) return; await api(`/room-types/${id}`, { method: 'DELETE' }); hooks.navigate(); },
    'rt-restore': async (_el, id) => { const f = $(`.rt-form[data-id="${id}"]`); await api(`/room-types/${id}`, { method: 'PUT', body: { ...Object.fromEntries(new FormData(f).entries()), active: 1 } }); hooks.navigate(); },
    'rate-del': async (_el, id) => { await api(`/rates/${id}`, { method: 'DELETE' }); hooks.navigate(); },
  },
});
