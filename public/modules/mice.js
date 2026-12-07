/* MICE & Etkinlik: etkinlik panosu, program (BEO), oda bloğu, bütçe/teklif, departman görevleri, salonlar ve salon planı */
import { $, esc, api, toast, confirmModal, state, I, fmtPhone, fmtDate, fmtDT, badge, hooks, registerModule, countrySelect, today } from '../core.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6M9 10h.01M15 10h.01"/></svg>';
const TYPES = { meeting: 'Toplantı', conference: 'Kongre / Konferans', training: 'Eğitim / Seminer', incentive: 'Incentive', launch: 'Lansman', gala: 'Gala / Özel davet', wedding: 'Düğün', engagement: 'Nişan / Kına', birthday: 'Doğum günü / Kutlama', other: 'Diğer' };
const STATUS = [['inquiry', 'Talep', 'pending'], ['proposal', 'Teklif verildi', 'queued'], ['option', 'Opsiyon', 'paused'], ['definite', 'Kesin', 'sent'], ['operated', 'Gerçekleşti', 'done'], ['lost', 'Kaybedildi', 'cancelled'], ['cancelled', 'İptal', 'cancelled']];
const SL = Object.fromEntries(STATUS.map(([k, l, b]) => [k, { label: l, badge: b }]));
const KINDS = { meeting: 'Toplantı', coffee_break: 'Kahve molası', breakfast: 'Kahvaltı', lunch: 'Öğle yemeği', dinner: 'Akşam yemeği', gala: 'Gala yemeği', cocktail: 'Kokteyl', ceremony: 'Tören', activity: 'Aktivite', transfer: 'Transfer', other: 'Diğer' };
const SETUPS = { theatre: 'Tiyatro', classroom: 'Sınıf', ushape: 'U düzen', boardroom: 'Toplantı masası', banquet: 'Banket', cocktail: 'Kokteyl', cabaret: 'Kabare', other: 'Diğer' };
const CAP = { theatre: 'cap_theatre', classroom: 'cap_classroom', ushape: 'cap_ushape', boardroom: 'cap_boardroom', banquet: 'cap_banquet', cocktail: 'cap_cocktail', cabaret: 'cap_banquet' };
const DEPTS = ['Satış', 'Ön Büro', 'Kat Hizmetleri', 'Mutfak', 'Banket / Servis', 'Teknik', 'Muhasebe', 'Güvenlik'];
const CATS = ['Salon', 'Yiyecek-İçecek', 'Teknik', 'Dekor', 'Transfer', 'Aktivite', 'Konaklama', 'Diğer'];
const BOARDS = { RO: 'Sadece oda', BB: 'Oda kahvaltı', HB: 'Yarım pansiyon', FB: 'Tam pansiyon' };
const CUR = ['EUR', 'TRY', 'USD', 'GBP'];
const S = { filter: 'active', q: '', view: localStorage.getItem('mice-view') || 'board', tab: 'general', cur: null, venues: [], roomTypes: [], users: [], month: today().slice(0, 8) + '01' };
const money = (n, c) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${c || ''}`);
const nights = (a, b) => { if (!a || !b) return 0; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n > 0 ? n : 0; };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const range = (e) => (e.start_date ? `${fmtDate(e.start_date)}${e.end_date && e.end_date !== e.start_date ? ' – ' + fmtDate(e.end_date) : ''}` : 'Tarih yok');
const opts = (obj, cur) => Object.entries(obj).map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
const formData = (sel) => Object.fromEntries(new FormData($(sel)).entries());

async function loadRefs() {
  const [v, r] = await Promise.all([api('/venues').catch(() => []), api('/room-types').catch(() => [])]);
  S.venues = v; S.roomTypes = r;
  if (!S.users.length) { try { S.users = await api('/users'); } catch { S.users = state.user ? [state.user] : []; } }
}

// ───────── Liste görünümleri ─────────
const cardHtml = (e) => `<div class="mice-card" draggable="true" data-act="mice-open" data-id="${e.id}" data-mice="${e.id}">
  <div class="lead-top"><b>${esc(e.title)}</b>${e.conv_unread ? `<i class="ib-unread">${e.conv_unread}</i>` : ''}</div>
  <div class="lead-meta">${esc(TYPES[e.type] || '')}${e.client_company ? ' · ' + esc(e.client_company) : ''}</div>
  <div class="lead-meta">📅 ${range(e)}${e.pax ? ` · 👥 ${e.pax}` : ''}</div>
  <div class="lead-foot"><b>${e.total ? money(e.total, e.currency) : ''}</b><span class="small ${e.task_overdue ? 'lead-due' : 'muted'}">${e.task_total ? `✓ ${e.task_done}/${e.task_total}` : ''}${e.status === 'option' && e.option_until ? ` ⏳ ${fmtDate(e.option_until)}` : ''}</span></div></div>`;
const board = (rows) => `<div class="lead-board mice-board">${STATUS.slice(0, 6).map(([k, l]) => { const items = rows.filter((e) => e.status === k);
  return `<div class="lead-col" data-stage="${k}"><div class="lead-col-head"><b>${l}</b><span>${items.length}</span></div><div class="lead-col-body">${items.map(cardHtml).join('') || '<div class="lead-drop muted small">—</div>'}</div></div>`; }).join('')}</div>`;
const table = (rows) => rows.length ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>Etkinlik</th><th>Tarih</th><th>Kişi</th><th>Müşteri</th><th>Tutar</th><th>Durum</th><th>Görev</th></tr></thead><tbody>
  ${rows.map((e) => `<tr class="row-link" data-act="mice-open" data-id="${e.id}"><td class="cell-name"><b>${esc(e.title)}</b><span>${esc(e.code)} · ${esc(TYPES[e.type] || '')}</span></td><td class="small">${range(e)}</td><td>${e.pax || '—'}</td>
    <td class="small">${esc(e.client_company || e.contact_name || '—')}</td><td class="mono">${e.total ? money(e.total, e.currency) : '—'}</td><td>${badge(SL[e.status]?.badge, SL[e.status]?.label)}</td>
    <td class="small ${e.task_overdue ? 'lead-due' : 'muted'}">${e.task_total ? `${e.task_done}/${e.task_total}` : '—'}</td></tr>`).join('')}</tbody></table></div></div>` : '<div class="card empty"><div class="ic">🏛️</div>Etkinlik yok</div>';
function calendar(rows) {
  const start = S.month, d0 = new Date(start + 'T00:00:00'), first = (d0.getDay() + 6) % 7;
  const days = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<div class="mc-cell empty"></div>');
  for (let d = 1; d <= days; d++) {
    const date = start.slice(0, 8) + String(d).padStart(2, '0');
    const ev = rows.filter((e) => e.start_date && e.start_date <= date && (e.end_date || e.start_date) >= date && !['lost', 'cancelled'].includes(e.status));
    cells.push(`<div class="mc-cell ${date === today() ? 'today' : ''}"><span class="mc-day">${d}</span>${ev.map((e) => `<a class="mc-ev st-${e.status}" href="#mice/${e.id}" title="${esc(e.title)}">${esc(e.title)}</a>`).join('')}</div>`);
  }
  const label = d0.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  return `<div class="actions" style="margin-bottom:10px"><button class="btn btn-icon" data-act="mice-month" data-v="-1">‹</button><b style="min-width:150px;text-align:center">${label}</b><button class="btn btn-icon" data-act="mice-month" data-v="1">›</button></div>
    <div class="mc-grid">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => `<div class="mc-head">${d}</div>`).join('')}${cells.join('')}</div>`;
}
async function schedule() {
  const from = S.schedFrom || today(), to = addDays(from, 13);
  const list = await api(`/venues/schedule?from=${from}&to=${to}`);
  const byDate = {};
  for (const s of list) (byDate[s.date] ||= []).push(s);
  const conflict = (a, b) => a.venue_id && a.venue_id === b.venue_id && a.event_id !== b.event_id && a.start_time && b.start_time && a.start_time < (b.end_time || '23:59') && b.start_time < (a.end_time || '23:59');
  return `<div class="actions" style="margin-bottom:10px"><span class="small muted">Başlangıç</span><input class="input" type="date" id="sched-from" value="${from}" style="width:170px"><span class="small muted">14 günlük salon kullanımı · çakışmalar kırmızı</span></div>
    ${Object.keys(byDate).length ? Object.entries(byDate).map(([d, items]) => `<div class="card" style="padding:14px 18px"><div class="card-head" style="margin-bottom:8px"><h3>${new Date(d + 'T00:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</h3></div>
      <table><tbody>${items.map((s) => `<tr class="${items.some((o) => o !== s && conflict(s, o)) ? 'row-bad' : ''}"><td style="width:110px" class="mono">${esc(s.start_time)}${s.end_time ? '–' + esc(s.end_time) : ''}</td><td style="width:160px"><b>${esc(s.venue || '—')}</b></td>
        <td><a href="#mice/${s.event_id}">${esc(s.event_title)}</a> · ${esc(s.title || KINDS[s.kind])}${s.setup ? ` · ${esc(SETUPS[s.setup])}` : ''}${s.pax ? ` · ${s.pax} kişi` : ''}</td><td>${badge(SL[s.status]?.badge, SL[s.status]?.label)}</td></tr>`).join('')}</tbody></table></div>`).join('') : '<div class="card empty"><div class="ic">🗓️</div>Bu aralıkta salon kullanımı yok</div>'}`;
}
async function venuesView() {
  const list = await api('/venues?all=1');
  const n = (v) => (v == null ? '' : v);
  return `<div class="card"><div class="card-head"><h3>Salonlar ve kapasiteler</h3><span class="small muted">Program oturumlarında seçilir; kapasite aşımı ve çakışma uyarısı verir</span></div>
    <div class="table-wrap"><table><thead><tr><th>Salon</th><th>m²</th><th>Tiyatro</th><th>Sınıf</th><th>U</th><th>Toplantı</th><th>Banket</th><th>Kokteyl</th><th>Not</th><th></th></tr></thead><tbody>
    ${list.map((v) => `<tr class="${v.active ? '' : 'muted'}"><td><input class="input vn" data-id="${v.id}" name="name" value="${esc(v.name)}"></td>${['area_m2', 'cap_theatre', 'cap_classroom', 'cap_ushape', 'cap_boardroom', 'cap_banquet', 'cap_cocktail'].map((k) => `<td><input class="input vn num" data-id="${v.id}" name="${k}" type="number" value="${n(v[k])}"></td>`).join('')}
      <td><input class="input vn" data-id="${v.id}" name="notes" value="${esc(v.notes)}"></td><td><div class="actions" style="flex-wrap:nowrap"><button class="btn btn-sm" data-act="venue-save" data-id="${v.id}">Kaydet</button><button class="btn btn-sm btn-ghost btn-danger" data-act="venue-del" data-id="${v.id}">×</button></div></td></tr>`).join('')}
    <tr><td><input class="input vnew" name="name" placeholder="Yeni salon"></td>${['area_m2', 'cap_theatre', 'cap_classroom', 'cap_ushape', 'cap_boardroom', 'cap_banquet', 'cap_cocktail'].map((k) => `<td><input class="input vnew num" name="${k}" type="number"></td>`).join('')}<td><input class="input vnew" name="notes"></td><td><button class="btn btn-sm btn-primary" data-act="venue-add">${I.plus} Ekle</button></td></tr>
    </tbody></table></div></div>`;
}

async function listPage() {
  const [r, sum] = await Promise.all([api(`/mice?filter=${S.view === 'board' || S.view === 'calendar' ? 'active' : S.filter}&q=${encodeURIComponent(S.q)}`), api('/mice-summary').catch(() => ({}))]);
  const V = [['board', 'Pano'], ['list', 'Liste'], ['calendar', 'Takvim'], ['schedule', 'Salon planı'], ['venues', 'Salonlar']];
  let body = '';
  if (S.view === 'board') body = board(r.rows);
  else if (S.view === 'list') body = `<div class="segment" style="margin-bottom:12px">${[['active', 'Aktif'], ...STATUS.map(([k, l]) => [k, l]), ['all', 'Tümü']].map(([k, l]) => `<button data-act="mice-filter" data-v="${k}" class="${S.filter === k ? 'active' : ''}">${l}</button>`).join('')}</div>${table(r.rows)}`;
  else if (S.view === 'calendar') body = calendar((await api('/mice?filter=all')).rows);
  else if (S.view === 'schedule') body = await schedule();
  else body = await venuesView();
  const alerts = [
    ...(sum.options_expiring || []).map((o) => `<a href="#mice/${o.id}">⏳ <b>${esc(o.title)}</b> opsiyonu ${fmtDate(o.option_until)} tarihinde doluyor</a>`),
    ...(sum.tasks_overdue ? [`<span>⚠️ <b>${sum.tasks_overdue}</b> etkinlik görevi gecikmiş</span>`] : []),
  ];
  return `
    <div class="page-head"><div><h1>MICE &amp; Etkinlik</h1><p class="muted">Toplantı, kongre, incentive, düğün ve özel davetlerin teklif → kesinleşme → operasyon koordinasyonu</p></div>
      <div class="actions"><input class="input" id="mice-q" placeholder="Etkinlik, firma, kod…" value="${esc(S.q)}" style="width:200px">
        <div class="segment">${V.map(([k, l]) => `<button data-act="mice-view" data-v="${k}" class="${S.view === k ? 'active' : ''}">${l}</button>`).join('')}</div>
        <a class="btn btn-primary" href="#mice/new">${I.plus} Yeni etkinlik</a></div></div>
    ${alerts.length ? `<div class="card mice-alerts">${alerts.join('')}</div>` : ''}
    <div id="mice-body">${body}</div>`;
}

// ───────── Form ─────────
function eventForm(e = {}, { isNew = false, conv = null } = {}) {
  return `<form id="mice-form" class="form-grid" autocomplete="off">
    <div class="field span-2"><label>Etkinlik adı *</label><input class="input" name="title" value="${esc(e.title || '')}" placeholder="ABC İlaç Bayi Toplantısı"></div>
    <div class="field"><label>Tür</label><select class="input" name="type">${opts(TYPES, e.type || 'meeting')}</select></div>
    <div class="field"><label>Katılımcı (kişi)</label><input class="input" type="number" min="0" name="pax" value="${e.pax || ''}"></div>
    <div class="field"><label>Başlangıç</label><input class="input" type="date" name="start_date" value="${esc(e.start_date || '')}"></div>
    <div class="field"><label>Bitiş</label><input class="input" type="date" name="end_date" value="${esc(e.end_date || '')}"></div>
    <div class="field"><label>Firma / Müşteri</label><input class="input" name="client_company" value="${esc(e.client_company || '')}"></div>
    <div class="field"><label>Yetkili</label><input class="input" name="contact_name" value="${esc(e.contact_name || conv?.name || '')}"></div>
    ${isNew && !conv ? `<div class="field"><label>Yetkili telefon (WhatsApp)</label><div class="phone-row">${countrySelect('name="country_code"')}<input class="input" name="contact_phone" inputmode="tel" placeholder="532 123 45 67"></div></div>`
      : `<div class="field"><label>Telefon</label><input class="input" value="${esc(fmtPhone(e.contact_phone || conv?.phone || ''))}" disabled></div>`}
    <div class="field"><label>E-posta</label><input class="input" type="email" name="contact_email" value="${esc(e.contact_email || '')}"></div>
    <div class="field"><label>Bütçe</label><div class="phone-row"><input class="input" type="number" step="0.01" name="budget" value="${e.budget ?? ''}"><select class="input" name="currency" style="width:90px;flex:none">${CUR.map((c) => `<option ${(e.currency || state.settings.default_currency || 'EUR') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
    <div class="field"><label>Opsiyon tarihi</label><input class="input" type="date" name="option_until" value="${esc(e.option_until || '')}"></div>
    <div class="field"><label>Kapora (tutar / ödenen)</label><div class="phone-row"><input class="input" type="number" step="0.01" name="deposit_amount" value="${e.deposit_amount ?? ''}" placeholder="istenen"><input class="input" type="number" step="0.01" name="deposit_paid" value="${e.deposit_paid || ''}" placeholder="ödenen"></div></div>
    <div class="field"><label>Sorumlu</label><select class="input" name="assigned_to"><option value="">—</option>${S.users.map((u) => `<option value="${u.id}" ${Number(e.assigned_to) === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
    <div class="field span-2"><label>Notlar (departmanlar BEO'da görür)</label><textarea class="input" name="notes" rows="3" placeholder="VIP katılımcılar, özel istekler, dekor…">${esc(e.notes || '')}</textarea></div>
    ${!isNew ? `<div class="field span-2"><label>Teklif koşulları</label><textarea class="input" name="terms" rows="3" placeholder="Boş bırakılırsa standart koşullar yazılır">${esc(e.terms || '')}</textarea></div>` : ''}
    ${e.status === 'lost' ? `<div class="field span-2"><label>Kaybedilme nedeni</label><input class="input" name="lost_reason" value="${esc(e.lost_reason || '')}"></div>` : ''}
  </form>`;
}
async function newPage() {
  await loadRefs();
  const convId = Number(state.query?.conv) || null;
  const conv = convId ? await api(`/conversations/${convId}`).catch(() => null) : null;
  return `<div class="page-head"><div><a class="small" href="#mice">← MICE</a><h1>Yeni Etkinlik</h1><p class="muted">${conv ? `Sohbet: ${esc(conv.name || fmtPhone(conv.phone))}` : 'Etkinlik için otomatik bir sohbet grubu da oluşturulur'}</p></div>
    <div class="actions"><a class="btn" href="#mice">Vazgeç</a><button class="btn btn-primary" data-act="mice-create" data-conv="${convId || ''}">Kaydet</button></div></div>
    <div class="card">${eventForm({}, { isNew: true, conv })}</div>`;
}

// ───────── Detay ─────────
const TABS = [['general', 'Genel'], ['program', 'Program / BEO'], ['rooms', 'Konaklama'], ['budget', 'Bütçe & Teklif'], ['tasks', 'Görevler'], ['log', 'Notlar & Kayıt']];
function programTab(e) {
  const venueOpt = (id) => `<option value="">—</option>${S.venues.map((v) => `<option value="${v.id}" ${Number(id) === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}`;
  const capWarn = (s) => { const v = S.venues.find((x) => x.id === s.venue_id); const c = v && s.setup && CAP[s.setup] ? v[CAP[s.setup]] : null; return c && s.pax > c ? `<div class="small" style="color:var(--red)">Kapasite aşımı: ${esc(v.name)} ${SETUPS[s.setup]} düzende ${c} kişi</div>` : ''; };
  let day = '';
  const rows = e.sessions.map((s) => {
    const head = s.date !== day ? `<tr class="ms-day"><td colspan="7">${new Date(s.date + 'T00:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</td></tr>` : '';
    day = s.date;
    const conf = e.conflicts.filter((c) => c.session_id === s.id);
    return head + `<tr class="${conf.length ? 'row-bad' : ''}"><td class="mono">${esc(s.start_time)}${s.end_time ? '–' + esc(s.end_time) : ''}</td><td><b>${esc(s.title || KINDS[s.kind])}</b><div class="small muted">${esc(KINDS[s.kind])}</div></td>
      <td>${esc(s.venue || '—')}${s.setup ? `<div class="small muted">${esc(SETUPS[s.setup])}</div>` : ''}${capWarn(s)}${conf.map((c) => `<div class="small" style="color:var(--red)">Çakışma: ${esc(c.other_title)} (${esc(c.o_start)}${c.o_end ? '–' + esc(c.o_end) : ''})</div>`).join('')}</td>
      <td>${s.pax ?? ''}</td><td class="small">${esc(s.menu)}</td><td class="small">${esc(s.av)}${s.notes ? `<div class="muted">${esc(s.notes)}</div>` : ''}</td>
      <td><div class="actions" style="flex-wrap:nowrap"><button class="btn btn-sm btn-ghost" data-act="ms-edit" data-id="${s.id}">Düzenle</button><button class="btn btn-sm btn-ghost btn-danger" data-act="ms-del" data-id="${s.id}">×</button></div></td></tr>`;
  }).join('');
  const s = S.editSession || { date: e.start_date || today(), pax: e.pax || '' };
  return `<div class="card">${e.sessions.length ? `<div class="table-wrap"><table><thead><tr><th>Saat</th><th>Program</th><th>Salon / Düzen</th><th>Kişi</th><th>Menü / İkram</th><th>Teknik / Not</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty small">Program henüz yok. Aşağıdan oturum ekleyin (toplantı, kahve molası, yemek, gala…).</div>'}</div>
    <div class="card"><div class="card-head"><h3>${S.editSession?.id ? 'Oturumu düzenle' : 'Oturum ekle'}</h3>${S.editSession?.id ? '<button class="btn btn-sm btn-ghost" data-act="ms-cancel">Vazgeç</button>' : ''}</div>
      <form id="ms-form" class="form-grid ms-grid">
        <div class="field"><label>Tarih</label><input class="input" type="date" name="date" value="${esc(s.date || '')}"></div>
        <div class="field"><label>Başlangıç</label><input class="input" type="time" name="start_time" value="${esc(s.start_time || '')}"></div>
        <div class="field"><label>Bitiş</label><input class="input" type="time" name="end_time" value="${esc(s.end_time || '')}"></div>
        <div class="field"><label>Tür</label><select class="input" name="kind">${opts(KINDS, s.kind || 'meeting')}</select></div>
        <div class="field span-2"><label>Başlık</label><input class="input" name="title" value="${esc(s.title || '')}" placeholder="Açılış konuşması, gala yemeği…"></div>
        <div class="field"><label>Salon</label><select class="input" name="venue_id">${venueOpt(s.venue_id)}</select></div>
        <div class="field"><label>Oturma düzeni</label><select class="input" name="setup"><option value="">—</option>${opts(SETUPS, s.setup)}</select></div>
        <div class="field"><label>Kişi</label><input class="input" type="number" min="0" name="pax" value="${s.pax ?? ''}"></div>
        <div class="field span-2"><label>Menü / İkram</label><input class="input" name="menu" value="${esc(s.menu || '')}" placeholder="Açık büfe, set menü, kahve + kurabiye…"></div>
        <div class="field span-2"><label>Teknik ihtiyaç</label><input class="input" name="av" value="${esc(s.av || '')}" placeholder="Projeksiyon, perde, 2 telsiz mikrofon, kürsü…"></div>
        <div class="field span-2"><label>Not</label><input class="input" name="notes" value="${esc(s.notes || '')}"></div>
      </form>
      <div class="actions" style="margin-top:10px"><button class="btn btn-primary btn-sm" data-act="ms-save" data-id="${S.editSession?.id || ''}">${S.editSession?.id ? 'Kaydet' : I.plus + ' Ekle'}</button>${!S.venues.length ? '<span class="small muted">Salon listesi boş: MICE → Salonlar\'dan ekleyin.</span>' : ''}</div></div>`;
}
function roomsTab(e) {
  return `<div class="card">${e.rooms.length ? `<div class="table-wrap"><table><thead><tr><th>Oda tipi</th><th>Giriş</th><th>Çıkış</th><th>Gece</th><th>Oda</th><th>Pansiyon</th><th>Gecelik</th><th>Tutar</th><th>Gerçekleşen</th><th></th></tr></thead><tbody>
    ${e.rooms.map((r) => `<tr><td><b>${esc(r.room_type || '—')}</b></td><td>${fmtDate(r.date_from)}</td><td>${fmtDate(r.date_to)}</td><td>${nights(r.date_from, r.date_to)}</td><td>${r.rooms}</td><td>${esc(BOARDS[r.board] || r.board)}</td>
      <td class="mono">${money(r.rate, e.currency)}</td><td class="mono">${money(nights(r.date_from, r.date_to) * r.rooms * (r.rate || 0), e.currency)}</td>
      <td><input class="input mr-pick num" data-id="${r.id}" type="number" min="0" value="${r.pickup || 0}" title="Rooming list'e göre gerçekleşen oda"></td><td><button class="btn btn-sm btn-ghost btn-danger" data-act="mr-del" data-id="${r.id}">×</button></td></tr>`).join('')}
    <tr class="tot"><td colspan="4"><b>Toplam</b></td><td><b>${e.rooms.reduce((a, r) => a + r.rooms, 0)}</b></td><td></td><td></td><td class="mono"><b>${money(e.roomTotal, e.currency)}</b></td><td colspan="2" class="small muted">${e.roomNights} oda-gece</td></tr></tbody></table></div>` : '<div class="empty small">Oda bloğu yok.</div>'}
    <p class="small muted" style="margin-top:8px">Durum <b>Opsiyon</b> veya <b>Kesin</b> iken bloklar Takvim'deki müsaitlikten düşülür.</p></div>
    <div class="card"><div class="card-head"><h3>Oda bloğu ekle</h3></div><form id="mr-form" class="form-grid ms-grid">
      <div class="field"><label>Oda tipi</label><select class="input" name="room_type_id"><option value="">—</option>${S.roomTypes.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Giriş</label><input class="input" type="date" name="date_from" value="${esc(e.start_date || '')}"></div>
      <div class="field"><label>Çıkış</label><input class="input" type="date" name="date_to" value="${esc(e.end_date && e.end_date !== e.start_date ? e.end_date : (e.start_date ? addDays(e.start_date, 1) : ''))}"></div>
      <div class="field"><label>Oda sayısı</label><input class="input" type="number" min="1" name="rooms" value="1"></div>
      <div class="field"><label>Gecelik fiyat</label><input class="input" type="number" step="0.01" name="rate"></div>
      <div class="field"><label>Pansiyon</label><select class="input" name="board">${opts(BOARDS, 'BB')}</select></div>
    </form><div class="actions" style="margin-top:10px"><button class="btn btn-primary btn-sm" data-act="mr-add">${I.plus} Ekle</button></div></div>`;
}
function budgetTab(e) {
  const cats = Object.entries(e.byCat || {});
  return `<div class="grid grid-split"><div><div class="card">${e.items.length ? `<div class="table-wrap"><table><thead><tr><th>Kategori</th><th>Açıklama</th><th>Miktar</th><th>Birim fiyat</th><th>Tutar</th><th></th></tr></thead><tbody>
      ${e.items.map((i) => `<tr><td>${esc(i.category)}</td><td>${esc(i.description)}</td><td>${i.qty} ${esc(i.unit)}</td><td class="mono">${money(i.unit_price, e.currency)}</td><td class="mono">${money(i.qty * i.unit_price, e.currency)}</td><td><button class="btn btn-sm btn-ghost btn-danger" data-act="mi-del" data-id="${i.id}">×</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty small">Kalem yok. Salon, yiyecek-içecek, teknik, dekor, transfer…</div>'}</div>
    <div class="card"><div class="card-head"><h3>Kalem ekle</h3></div><form id="mi-form" class="form-grid ms-grid">
      <div class="field"><label>Kategori</label><select class="input" name="category">${CATS.map((c) => `<option>${c}</option>`).join('')}</select></div>
      <div class="field span-2"><label>Açıklama</label><input class="input" name="description" placeholder="Kahve molası (40 kişi × 2)"></div>
      <div class="field"><label>Miktar</label><input class="input" type="number" step="0.01" name="qty" value="1"></div>
      <div class="field"><label>Birim</label><input class="input" name="unit" value="adet"></div>
      <div class="field"><label>Birim fiyat</label><input class="input" type="number" step="0.01" name="unit_price"></div>
    </form><div class="actions" style="margin-top:10px"><button class="btn btn-primary btn-sm" data-act="mi-add">${I.plus} Ekle</button></div></div></div>
    <div class="card"><div class="card-head"><h3>Özet</h3></div>
      ${cats.map(([k, v]) => `<div class="bar-row" style="grid-template-columns:1fr auto"><span>${esc(k)}</span><b class="mono">${money(v, e.currency)}</b></div>`).join('') || '<div class="empty small">—</div>'}
      <div class="mice-total"><span>Toplam</span><b>${money(e.total, e.currency)}</b></div>
      ${e.budget ? `<div class="small ${e.total > e.budget ? 'lead-due' : 'muted'}">Müşteri bütçesi: ${money(e.budget, e.currency)}${e.pax ? ` · kişi başı ${money(e.total / e.pax, e.currency)}` : ''}</div>` : (e.pax ? `<div class="small muted">Kişi başı ${money(e.total / e.pax, e.currency)}</div>` : '')}
      <div class="actions" style="margin-top:14px;flex-wrap:wrap"><a class="btn" href="/api/mice/${e.id}/offer.html" target="_blank">📄 Teklif (yazdır / PDF)</a><button class="btn btn-wa" data-act="mice-send-offer" data-id="${e.id}" ${e.conversation_id ? '' : 'disabled title="Bağlı sohbet yok"'}>${I.send} WhatsApp'tan özet</button></div></div></div>`;
}
function tasksTab(e) {
  const by = {}; for (const t of e.tasks) (by[t.dept] ||= []).push(t);
  return `${e.tasks.length ? Object.entries(by).map(([d, list]) => `<div class="card" style="padding:14px 18px"><div class="card-head" style="margin-bottom:6px"><h3>${esc(d)}</h3><span class="small muted">${list.filter((t) => t.done).length}/${list.length}</span></div>
      ${list.map((t) => `<label class="mt-row ${t.done ? 'done' : ''} ${!t.done && t.due_date && t.due_date < today() ? 'late' : ''}"><input type="checkbox" data-act="mt-toggle" data-id="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.title)}</span><span class="small muted">${t.due_date ? fmtDate(t.due_date) : ''}${t.assigned_name ? ' · ' + esc(t.assigned_name) : ''}</span><button type="button" class="btn btn-sm btn-ghost btn-danger" data-act="mt-del" data-id="${t.id}">×</button></label>`).join('')}</div>`).join('')
    : `<div class="card empty"><div class="ic">✅</div>Görev yok. Etkinlik <b>Kesin</b> olunca standart departman görevleri kendiliğinden eklenir.<div style="margin-top:10px"><button class="btn btn-sm" data-act="mt-defaults" data-id="${e.id}">Standart görevleri şimdi ekle</button></div></div>`}
    <div class="card"><div class="card-head"><h3>Görev ekle</h3></div><form id="mt-form" class="form-grid ms-grid">
      <div class="field span-2"><label>Görev</label><input class="input" name="title" placeholder="VIP oda süslemesi"></div>
      <div class="field"><label>Departman</label><select class="input" name="dept">${DEPTS.map((d) => `<option>${d}</option>`).join('')}</select></div>
      <div class="field"><label>Tarih</label><input class="input" type="date" name="due_date"></div>
      <div class="field"><label>Sorumlu</label><select class="input" name="assigned_to"><option value="">—</option>${S.users.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
    </form><div class="actions" style="margin-top:10px"><button class="btn btn-primary btn-sm" data-act="mt-add">${I.plus} Ekle</button></div></div>`;
}
function logTab(e) {
  const EV = { created: '✨', status: '➡️', note: '📝', offer_sent: '📤', tasks: '✅', sessions: '🗓️', rooms: '🛏️', items: '💶' };
  return `<div class="grid grid-split"><div class="card"><div class="card-head"><h3>Zaman çizelgesi</h3></div>
    <div class="actions" style="margin-bottom:12px"><input class="input" id="mice-note" placeholder="Not ekle (görüşme, müşteri isteği…)" style="flex:1"><button class="btn btn-sm" data-act="mice-note" data-id="${e.id}">Ekle</button></div>
    <div class="timeline">${e.log.map((l) => `<div class="tl-item"><i>${EV[l.type] || '•'}</i><div><div>${esc(l.text)}</div><span class="small muted">${fmtDT(l.created_at)}${l.user_name ? ' · ' + esc(l.user_name) : ''}</span></div></div>`).join('')}</div></div>
    <div class="card"><div class="card-head"><h3>Sohbet grubu</h3></div>${e.group ? `<p>${esc(e.group.name)} · <b>${e.group.members}</b> sohbet</p><div class="actions" style="margin-top:10px"><a class="btn btn-sm" href="#groups/${e.group.id}">Grubu aç</a><a class="btn btn-sm" href="#inbox?g=${e.group.id}">Gelen Kutusu</a>${e.conversation_id ? `<a class="btn btn-sm" href="#inbox?c=${e.conversation_id}">💬 Yetkiliyle sohbet</a>` : ''}</div>
      <p class="small muted" style="margin-top:10px">Etkinlikle ilgili tüm WhatsApp yazışmalarını (yetkili, ajans, katılımcılar) bu gruba ekleyin; grup sayfasından toplu bilgilendirme gönderebilirsiniz.</p>` : '<div class="empty small">Grup yok</div>'}</div></div>`;
}
async function detailPage(id) {
  await loadRefs();
  const e = await api(`/mice/${id}`);
  S.cur = e;
  if (S.curId !== e.id) { S.curId = e.id; S.tab = state.query?.tab || 'general'; S.editSession = null; }
  const dep = e.deposit_amount ? `${money(e.deposit_paid || 0, e.currency)} / ${money(e.deposit_amount, e.currency)}` : '';
  const tabBody = { general: () => `<div class="card"><div class="card-head"><h3>Etkinlik bilgileri</h3><button class="btn btn-primary btn-sm" data-act="mice-save" data-id="${e.id}">Kaydet</button></div>${eventForm(e)}</div>`,
    program: () => programTab(e), rooms: () => roomsTab(e), budget: () => budgetTab(e), tasks: () => tasksTab(e), log: () => logTab(e) }[S.tab] || (() => '');
  return `
    <div class="page-head"><div><a class="small" href="#mice">← MICE</a><h1>${esc(e.title)}</h1>
      <p class="muted">${esc(e.code)} · ${esc(TYPES[e.type])} · ${range(e)}${e.pax ? ` · ${e.pax} kişi` : ''}${e.client_company ? ' · ' + esc(e.client_company) : ''}${e.contact_name ? ' · ' + esc(e.contact_name) : ''}</p></div>
      <div class="actions"><a class="btn" href="/api/mice/${e.id}/beo.html" target="_blank">🧾 BEO föyü</a><a class="btn" href="/api/mice/${e.id}/offer.html" target="_blank">📄 Teklif</a>
        ${e.conversation_id ? `<a class="btn" href="#inbox?c=${e.conversation_id}">💬 Sohbet${e.conv_unread ? ` <i class="ib-unread inline">${e.conv_unread}</i>` : ''}</a>` : ''}
        <button class="btn btn-ghost" data-act="mice-dup" data-id="${e.id}" title="Aynı müşteri için yeni etkinlik">Kopyala</button><button class="btn btn-ghost btn-danger" data-act="mice-del" data-id="${e.id}">Sil</button></div></div>
    <div class="segment lead-stages">${STATUS.map(([k, l]) => `<button data-act="mice-status" data-id="${e.id}" data-v="${k}" class="${e.status === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    <div class="grid grid-4 mice-kpis"><div class="card stat"><div class="label">Toplam teklif</div><div class="value">${money(e.total, e.currency)}</div></div>
      <div class="card stat"><div class="label">Oda bloğu</div><div class="value">${e.roomNights}<span class="muted" style="font-size:15px"> oda-gece</span></div></div>
      <div class="card stat"><div class="label">Kapora</div><div class="value" style="font-size:20px">${dep || '—'}</div></div>
      <div class="card stat"><div class="label">Görevler</div><div class="value ${e.task_overdue ? 'red' : ''}">${e.task_done}/${e.task_total}</div>${e.task_overdue ? `<div class="small lead-due">${e.task_overdue} gecikmiş</div>` : ''}</div></div>
    ${e.conflicts.length ? `<div class="card mice-alerts"><span>⚠️ Salon çakışması: ${e.conflicts.map((c) => `${esc(c.venue)} ${fmtDate(c.date)} ${esc(c.start_time)} · ${esc(c.other_title)}`).join(' · ')}</span></div>` : ''}
    <div class="mice-tabs">${TABS.map(([k, l]) => `<button data-act="mice-tab" data-v="${k}" class="${S.tab === k ? 'active' : ''}">${l}${k === 'program' && e.sessions.length ? ` <b>${e.sessions.length}</b>` : ''}${k === 'tasks' && e.task_total ? ` <b>${e.task_total - e.task_done}</b>` : ''}</button>`).join('')}</div>
    <div id="mice-tab">${tabBody()}</div>`;
}

const sub = (path, method, body) => api(`/mice/${S.cur.id}/${path}`, { method, body });
registerModule({
  routes: [{ route: 'mice', label: 'MICE & Etkinlik', icon: ICON, group: 'Satış', roles: ['admin', 'sales'] }],
  pages: { async mice() { if (state.sub === 'new') return newPage(); if (state.sub) return detailPage(state.sub); return listPage(); } },
  afterRender(route) {
    if (route !== 'mice') return;
    let t; $('#mice-q')?.addEventListener('input', (e) => { S.q = e.target.value; clearTimeout(t); t = setTimeout(() => hooks.navigate(), 300); });
    $('#sched-from')?.addEventListener('change', (e) => { S.schedFrom = e.target.value; hooks.navigate(); });
    document.querySelectorAll('.mr-pick').forEach((i) => i.addEventListener('change', async (e) => { await sub(`rooms/${e.target.dataset.id}`, 'PUT', { ...S.cur.rooms.find((r) => r.id === Number(e.target.dataset.id)), pickup: e.target.value }); toast('Kaydedildi', 'ok'); }));
    const b = $('.mice-board'); if (!b) return;
    b.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-mice]'); if (c) e.dataTransfer.setData('text/plain', c.dataset.mice); });
    b.querySelectorAll('.lead-col').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', async (e) => { e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain');
        if (id) { await api(`/mice/${id}`, { method: 'PUT', body: { status: col.dataset.stage } }); hooks.navigate(); } });
    });
  },
  actions: {
    'mice-open': (_el, id) => { location.hash = `#mice/${id}`; },
    'mice-view': (el) => { S.view = el.dataset.v; localStorage.setItem('mice-view', S.view); hooks.navigate(); },
    'mice-filter': (el) => { S.filter = el.dataset.v; hooks.navigate(); },
    'mice-month': (el) => { const d = new Date(S.month + 'T00:00:00'); d.setMonth(d.getMonth() + Number(el.dataset.v)); S.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; hooks.navigate(); },
    'mice-tab': (el) => { S.tab = el.dataset.v; S.editSession = null; hooks.navigate(); },
    'mice-create': async (el) => { const d = formData('#mice-form'); if (!d.title) throw new Error('Etkinlik adı girin'); const e = await api('/mice', { method: 'POST', body: { ...d, conversation_id: el.dataset.conv || null } }); toast('Etkinlik oluşturuldu', 'ok'); location.hash = `#mice/${e.id}`; },
    'mice-save': async (_el, id) => { await api(`/mice/${id}`, { method: 'PUT', body: formData('#mice-form') }); toast('Kaydedildi', 'ok'); hooks.navigate(); },
    'mice-status': async (el, id) => {
      const v = el.dataset.v;
      if (['lost', 'cancelled'].includes(v) && !(await confirmModal({ title: SL[v].label, text: 'Etkinlik kapanacak; oda blokları takvimden düşer.', okText: SL[v].label, danger: true }))) return;
      if (v === 'definite' && !S.cur.task_total) toast('Kesinleşti: standart departman görevleri eklendi', 'ok');
      await api(`/mice/${id}`, { method: 'PUT', body: { status: v } }); hooks.navigate();
    },
    'mice-del': async (_el, id) => { if (!(await confirmModal({ title: 'Etkinliği sil', text: 'Program, oda bloğu, bütçe ve görevler silinir; sohbet grubu arşivlenir.', okText: 'Sil', danger: true }))) return; await api(`/mice/${id}`, { method: 'DELETE' }); location.hash = '#mice'; },
    'mice-dup': async (_el, id) => { const e = await api(`/mice/${id}/duplicate`, { method: 'POST' }); toast('Kopya oluşturuldu', 'ok'); location.hash = `#mice/${e.id}`; },
    'mice-note': async (_el, id) => { const t = $('#mice-note').value.trim(); if (!t) return; await api(`/mice/${id}/note`, { method: 'POST', body: { text: t } }); hooks.navigate(); },
    'mice-send-offer': async (_el, id) => { if (!(await confirmModal({ title: 'Teklif özetini gönder', text: `Teklif özeti ${fmtPhone(S.cur.contact_phone)} numarasına WhatsApp'tan gönderilecek.`, okText: 'Gönder' }))) return; await api(`/mice/${id}/send-offer`, { method: 'POST' }); toast('Teklif özeti kuyruğa alındı', 'ok'); hooks.navigate(); },
    'ms-save': async (el) => { const d = formData('#ms-form'); if (el.dataset.id) await sub(`sessions/${el.dataset.id}`, 'PUT', d); else await sub('sessions', 'POST', d); S.editSession = null; toast('Program kaydedildi', 'ok'); hooks.navigate(); },
    'ms-edit': (_el, id) => { S.editSession = S.cur.sessions.find((s) => s.id === Number(id)); hooks.navigate(); },
    'ms-cancel': () => { S.editSession = null; hooks.navigate(); },
    'ms-del': async (_el, id) => { await sub(`sessions/${id}`, 'DELETE'); hooks.navigate(); },
    'mr-add': async () => { await sub('rooms', 'POST', formData('#mr-form')); toast('Oda bloğu eklendi', 'ok'); hooks.navigate(); },
    'mr-del': async (_el, id) => { await sub(`rooms/${id}`, 'DELETE'); hooks.navigate(); },
    'mi-add': async () => { const d = formData('#mi-form'); if (!d.description) throw new Error('Açıklama girin'); await sub('items', 'POST', d); hooks.navigate(); },
    'mi-del': async (_el, id) => { await sub(`items/${id}`, 'DELETE'); hooks.navigate(); },
    'mt-add': async () => { const d = formData('#mt-form'); if (!d.title) throw new Error('Görev girin'); await sub('tasks', 'POST', d); hooks.navigate(); },
    'mt-toggle': async (el, id) => { await sub(`tasks/${id}`, 'PUT', { done: el.checked }); hooks.navigate(); },
    'mt-del': async (_el, id) => { await sub(`tasks/${id}`, 'DELETE'); hooks.navigate(); },
    'mt-defaults': async (_el, id) => { const r = await api(`/mice/${id}/default-tasks`, { method: 'POST' }); toast(`${r.count} görev eklendi`, 'ok'); hooks.navigate(); },
    'venue-add': async () => { const d = Object.fromEntries([...document.querySelectorAll('.vnew')].map((i) => [i.name, i.value])); if (!d.name) throw new Error('Salon adı girin'); await api('/venues', { method: 'POST', body: d }); toast('Salon eklendi', 'ok'); hooks.navigate(); },
    'venue-save': async (_el, id) => { const d = Object.fromEntries([...document.querySelectorAll(`.vn[data-id="${id}"]`)].map((i) => [i.name, i.value])); await api(`/venues/${id}`, { method: 'PUT', body: d }); toast('Kaydedildi', 'ok'); },
    'venue-del': async (_el, id) => { if (!(await confirmModal({ title: 'Salonu kaldır', text: 'Kullanılmış salonlar arşivlenir.', okText: 'Kaldır', danger: true }))) return; await api(`/venues/${id}`, { method: 'DELETE' }); hooks.navigate(); },
  },
  onEvent(type, d) { if (type === 'lead' && d.mice_id && state.route === 'mice' && !document.querySelector('#mice-tab form:focus-within, #mice-form:focus-within')) { if (!state.sub || Number(state.sub) === d.mice_id) hooks.navigate(); } },
});
