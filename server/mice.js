/**
 * MICE & Etkinlik koordinasyonu (toplantı, kongre, incentive, düğün, gala…).
 *  - Etkinlik kartı: müşteri, tarihler, kişi sayısı, durum (Talep → Teklif → Opsiyon → Kesin → Gerçekleşti / Kayıp / İptal)
 *  - Program / BEO: gün-saat bazında oturumlar, salon, oturma düzeni, menü, teknik ihtiyaç; salon çakışma kontrolü
 *  - Oda bloğu: oda tipi × tarih × adet × fiyat; Opsiyon/Kesin bloklar takvimde müsaitlikten düşülür
 *  - Bütçe & teklif: kalemler + oda bloğu → toplam; yazdırılabilir teklif ve BEO (departman föyü), WhatsApp'tan özet
 *  - Görevler: departman bazlı kontrol listesi (standart görev şablonu), zaman çizelgesi
 *  - Her etkinliğin bir sohbet grubu vardır (Gruplar modülü)
 */
import { db, HOTEL, getSetting } from './db.js';
import * as wa from './whatsapp.js';
import { normalizePhone, isValidPhone } from './phone.js';
import { upsertConversation, getConversation, sendFromPanel } from './inbox.js';
import { createGroup, addToGroup } from './groups.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS venues (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, area_m2 REAL,
    cap_theatre INTEGER, cap_classroom INTEGER, cap_ushape INTEGER, cap_banquet INTEGER, cap_cocktail INTEGER, cap_boardroom INTEGER,
    notes TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS mice_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'meeting',
    status TEXT NOT NULL DEFAULT 'inquiry', client_company TEXT NOT NULL DEFAULT '', contact_name TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '', contact_email TEXT NOT NULL DEFAULT '', conversation_id INTEGER, group_id INTEGER, lead_id INTEGER,
    start_date TEXT NOT NULL DEFAULT '', end_date TEXT NOT NULL DEFAULT '', pax INTEGER NOT NULL DEFAULT 0,
    budget REAL, currency TEXT NOT NULL DEFAULT 'EUR', deposit_amount REAL, deposit_paid REAL NOT NULL DEFAULT 0,
    option_until TEXT NOT NULL DEFAULT '', assigned_to INTEGER, notes TEXT NOT NULL DEFAULT '', terms TEXT NOT NULL DEFAULT '',
    lost_reason TEXT NOT NULL DEFAULT '', created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_mice_dates ON mice_events(start_date, status);
  CREATE TABLE IF NOT EXISTS mice_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES mice_events(id) ON DELETE CASCADE,
    date TEXT NOT NULL, start_time TEXT NOT NULL DEFAULT '', end_time TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'meeting', venue_id INTEGER, setup TEXT NOT NULL DEFAULT '', pax INTEGER, menu TEXT NOT NULL DEFAULT '',
    av TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_ms_date ON mice_sessions(date, venue_id);
  CREATE TABLE IF NOT EXISTS mice_rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES mice_events(id) ON DELETE CASCADE,
    room_type_id INTEGER, room_type TEXT NOT NULL DEFAULT '', date_from TEXT NOT NULL, date_to TEXT NOT NULL,
    rooms INTEGER NOT NULL DEFAULT 1, rate REAL, board TEXT NOT NULL DEFAULT 'BB', pickup INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS mice_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES mice_events(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'Diğer', description TEXT NOT NULL DEFAULT '', qty REAL NOT NULL DEFAULT 1, unit TEXT NOT NULL DEFAULT 'adet',
    unit_price REAL NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS mice_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES mice_events(id) ON DELETE CASCADE,
    title TEXT NOT NULL, dept TEXT NOT NULL DEFAULT 'Satış', due_date TEXT NOT NULL DEFAULT '', assigned_to INTEGER,
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, done_by INTEGER, sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS mice_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES mice_events(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'note', text TEXT NOT NULL DEFAULT '', user_id INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

export const TYPES = { meeting: 'Toplantı', conference: 'Kongre / Konferans', training: 'Eğitim / Seminer', incentive: 'Incentive', launch: 'Lansman', gala: 'Gala / Özel davet', wedding: 'Düğün', engagement: 'Nişan / Kına', birthday: 'Doğum günü / Kutlama', other: 'Diğer' };
export const STATUS = { inquiry: 'Talep', proposal: 'Teklif verildi', option: 'Opsiyon', definite: 'Kesin', operated: 'Gerçekleşti', lost: 'Kaybedildi', cancelled: 'İptal' };
export const KINDS = { meeting: 'Toplantı', coffee_break: 'Kahve molası', breakfast: 'Kahvaltı', lunch: 'Öğle yemeği', dinner: 'Akşam yemeği', gala: 'Gala yemeği', cocktail: 'Kokteyl', ceremony: 'Tören', activity: 'Aktivite', transfer: 'Transfer', other: 'Diğer' };
export const SETUPS = { theatre: 'Tiyatro', classroom: 'Sınıf', ushape: 'U düzen', boardroom: 'Toplantı masası', banquet: 'Banket (yuvarlak masa)', cocktail: 'Kokteyl (ayakta)', cabaret: 'Kabare', other: 'Diğer' };
export const DEPTS = ['Satış', 'Ön Büro', 'Kat Hizmetleri', 'Mutfak', 'Banket / Servis', 'Teknik', 'Muhasebe', 'Güvenlik'];
const ACTIVE = `('option','definite')`;     // takvimden düşen bloklar / çakışma kontrolü

const nights = (a, b) => { if (!a || !b) return 0; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n > 0 ? n : 0; };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isTime = (s) => /^\d{2}:\d{2}$/.test(String(s || ''));
const num = (v, d = null) => (v === '' || v == null ? d : (Number(String(v).replace(',', '.')) || 0));
const fmtD = (d) => (d ? d.split('-').reverse().join('.') : '');
const money = (n, c) => `${Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${c || ''}`.trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function log(eventId, type, text, userId = null) {
  db.prepare(`INSERT INTO mice_log(event_id, type, text, user_id) VALUES(?, ?, ?, ?)`).run(eventId, type, text, userId);
  db.prepare(`UPDATE mice_events SET updated_at = datetime('now','localtime') WHERE id = ?`).run(eventId);
}
const emit = (id, extra = {}) => wa.events.emit('lead', { mice_id: Number(id), ...extra });

/** Bir günde oda tipi için MICE blokları (Opsiyon/Kesin) — rooms.js müsaitlikte kullanır */
export function blockedOn(roomTypeId, date) {
  return db.prepare(`SELECT COALESCE(SUM(r.rooms), 0) n FROM mice_rooms r JOIN mice_events e ON e.id = r.event_id
    WHERE e.status IN ${ACTIVE} AND r.room_type_id = ? AND r.date_from <= ? AND r.date_to > ?`).get(roomTypeId, date, date).n;
}
export function blocksBetween(from, to) {
  return db.prepare(`SELECT r.room_type_id, r.rooms, r.date_from, r.date_to, e.title FROM mice_rooms r JOIN mice_events e ON e.id = r.event_id
    WHERE e.status IN ${ACTIVE} AND r.date_from < ? AND r.date_to > ?`).all(to, from);
}

/** Toplamlar: kalemler + oda bloğu (gece × oda × fiyat) */
export function totals(eventId) {
  const items = db.prepare(`SELECT * FROM mice_items WHERE event_id = ? ORDER BY sort, id`).all(eventId);
  const rooms = db.prepare(`SELECT * FROM mice_rooms WHERE event_id = ? ORDER BY date_from, id`).all(eventId);
  const byCat = {};
  let total = 0;
  for (const i of items) { const t = i.qty * i.unit_price; byCat[i.category] = (byCat[i.category] || 0) + t; total += t; }
  let roomNights = 0, roomTotal = 0;
  for (const r of rooms) { const n = nights(r.date_from, r.date_to) * r.rooms; roomNights += n; roomTotal += n * (r.rate || 0); }
  if (roomTotal) byCat['Konaklama'] = (byCat['Konaklama'] || 0) + roomTotal;
  total += roomTotal;
  return { items, rooms, byCat, roomNights, roomTotal, total };
}

/** Salon çakışmaları: aynı salon, aynı gün, saatleri kesişen diğer etkinlik oturumları (Teklif/Opsiyon/Kesin) */
export function conflicts(eventId) {
  return db.prepare(`
    SELECT a.id AS session_id, a.date, a.start_time, a.end_time, v.name AS venue, b.event_id AS other_event, e2.title AS other_title, e2.status AS other_status, b.start_time AS o_start, b.end_time AS o_end
    FROM mice_sessions a JOIN mice_sessions b ON b.venue_id = a.venue_id AND b.date = a.date AND b.event_id != a.event_id
    JOIN mice_events e2 ON e2.id = b.event_id AND e2.status IN ('proposal','option','definite')
    LEFT JOIN venues v ON v.id = a.venue_id
    WHERE a.event_id = ? AND a.venue_id IS NOT NULL AND a.start_time != '' AND b.start_time != ''
      AND a.start_time < COALESCE(NULLIF(b.end_time,''),'23:59') AND b.start_time < COALESCE(NULLIF(a.end_time,''),'23:59')`).all(eventId);
}

const SEL = `SELECT e.*, u.name AS assigned_name, c.unread AS conv_unread,
  (SELECT COUNT(*) FROM mice_tasks t WHERE t.event_id = e.id) AS task_total,
  (SELECT COUNT(*) FROM mice_tasks t WHERE t.event_id = e.id AND t.done = 1) AS task_done,
  (SELECT COUNT(*) FROM mice_tasks t WHERE t.event_id = e.id AND t.done = 0 AND t.due_date != '' AND t.due_date < date('now','localtime')) AS task_overdue
  FROM mice_events e LEFT JOIN users u ON u.id = e.assigned_to LEFT JOIN conversations c ON c.id = e.conversation_id`;
export const getEvent = (id) => db.prepare(`${SEL} WHERE e.id = ?`).get(id);

const EF = ['title', 'type', 'status', 'client_company', 'contact_name', 'contact_email', 'start_date', 'end_date', 'pax', 'budget', 'currency', 'deposit_amount', 'deposit_paid', 'option_until', 'assigned_to', 'notes', 'terms', 'lost_reason'];
function cleanEvent(b) {
  const o = {};
  for (const k of EF) {
    if (!(k in b)) continue;
    let v = b[k];
    if (k === 'pax') v = Math.max(0, parseInt(v, 10) || 0);
    else if (['budget', 'deposit_amount'].includes(k)) v = num(v);
    else if (k === 'deposit_paid') v = num(v, 0);
    else if (k === 'assigned_to') v = v ? Number(v) : null;
    else if (['start_date', 'end_date', 'option_until'].includes(k)) v = isDate(v) ? v : '';
    else if (k === 'type') v = TYPES[v] ? v : 'other';
    else if (k === 'status') v = STATUS[v] ? v : 'inquiry';
    else if (k === 'currency') v = String(v || 'EUR').toUpperCase().slice(0, 3);
    else v = String(v ?? '').trim();
    o[k] = v;
  }
  if (o.start_date && o.end_date && o.end_date < o.start_date) throw new Error('Bitiş tarihi başlangıçtan önce olamaz');
  return o;
}

function defaultTasks(e) {
  const s = e.start_date || addDays(new Date().toISOString().slice(0, 10), 30);
  const end = e.end_date || s;
  return [
    ['Sözleşme / teklif onayı ve kapora', 'Satış', -30], ['Oda bloğunu PMS\'e işle (rooming list)', 'Ön Büro', -21], ['Kapora tahsilatı kontrolü', 'Muhasebe', -21],
    ['Menü seçimi ve alerjen bilgisi', 'Mutfak', -14], ['Teknik ihtiyaç listesi (projeksiyon, ses, mikrofon)', 'Teknik', -10], ['BEO (etkinlik föyü) departmanlara dağıt', 'Satış', -7],
    ['Final katılımcı sayısı (garanti)', 'Satış', -3], ['Salon kurulumu ve dekor', 'Banket / Servis', -1], ['Karşılama ve isim kartları', 'Ön Büro', 0],
    ['Teşekkür mesajı, memnuniyet ve fatura', 'Satış', nights(s, end) + 1],
  ].map(([title, dept, off], i) => ({ title, dept, due_date: addDays(s, off), sort: i }));
}

function cleanSession(b) {
  const o = {
    date: isDate(b.date) ? b.date : '', start_time: isTime(b.start_time) ? b.start_time : '', end_time: isTime(b.end_time) ? b.end_time : '',
    title: String(b.title || '').trim(), kind: KINDS[b.kind] ? b.kind : 'other', venue_id: b.venue_id ? Number(b.venue_id) : null,
    setup: SETUPS[b.setup] ? b.setup : '', pax: b.pax === '' || b.pax == null ? null : Math.max(0, parseInt(b.pax, 10) || 0),
    menu: String(b.menu || '').trim(), av: String(b.av || '').trim(), notes: String(b.notes || '').trim(),
  };
  if (!o.date) throw new Error('Oturum tarihi gerekli');
  if (o.start_time && o.end_time && o.end_time <= o.start_time) throw new Error('Bitiş saati başlangıçtan sonra olmalı');
  return o;
}

// ---------- Yazdırılabilir belgeler ----------
function docShell(title, body) {
  const hotel = getSetting('hotel_name');
  const logo = HOTEL.logo?.full ? `<img src="${HOTEL.logo.full}" style="height:46px">` : `<b style="font-size:20px">${esc(hotel)}</b>`;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f;margin:32px auto;max-width:860px;padding:0 24px;font-size:13px;line-height:1.45}
    header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1d1d1f;padding-bottom:12px;margin-bottom:18px}
    h1{font-size:22px;margin:0 0 4px} h2{font-size:15px;margin:22px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px} .muted{color:#6e6e73}
    table{width:100%;border-collapse:collapse;margin:6px 0} th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top} th{background:#f5f5f7;font-weight:600;font-size:12px}
    td.r,th.r{text-align:right} .tot td{font-weight:700;border-top:2px solid #1d1d1f} .grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px}
    .day{background:#1d1d1f;color:#fff;padding:5px 10px;font-weight:600;margin-top:14px} .box{border:1px solid #ddd;border-radius:8px;padding:10px 12px;margin:8px 0}
    .btn{position:fixed;top:14px;right:14px;padding:8px 14px;border-radius:8px;border:0;background:#0071e3;color:#fff;cursor:pointer;font-size:13px}
    @media print{.btn{display:none} body{margin:0}} @page{margin:14mm}
  </style></head><body><button class="btn" onclick="print()">Yazdır / PDF</button><header><div>${logo}</div><div class="muted" style="text-align:right">${esc(hotel)}<br>${new Date().toLocaleDateString('tr-TR')}</div></header>${body}</body></html>`;
}
function offerHtml(e) {
  const t = totals(e.id);
  const sessions = db.prepare(`SELECT s.*, v.name AS venue FROM mice_sessions s LEFT JOIN venues v ON v.id = s.venue_id WHERE s.event_id = ? ORDER BY s.date, s.start_time, s.sort`).all(e.id);
  const rows = [
    ...t.rooms.map((r) => [`Konaklama · ${esc(r.room_type || 'Oda')} (${fmtD(r.date_from)} – ${fmtD(r.date_to)}, ${esc(r.board)})`, `${r.rooms} oda × ${nights(r.date_from, r.date_to)} gece`, money(r.rate, e.currency), money(nights(r.date_from, r.date_to) * r.rooms * (r.rate || 0), e.currency)]),
    ...t.items.map((i) => [`${esc(i.category)} · ${esc(i.description)}`, `${i.qty} ${esc(i.unit)}`, money(i.unit_price, e.currency), money(i.qty * i.unit_price, e.currency)]),
  ];
  return docShell(`Teklif · ${e.title}`, `
    <h1>Etkinlik Teklifi</h1><div class="muted">${esc(e.code)} · ${esc(TYPES[e.type])}</div>
    <div class="grid box"><div><b>Müşteri:</b> ${esc(e.client_company || e.contact_name)}</div><div><b>Yetkili:</b> ${esc(e.contact_name)}</div>
      <div><b>Etkinlik:</b> ${esc(e.title)}</div><div><b>Tarih:</b> ${fmtD(e.start_date)}${e.end_date && e.end_date !== e.start_date ? ' – ' + fmtD(e.end_date) : ''}</div>
      <div><b>Katılımcı:</b> ${e.pax || '—'} kişi</div>${e.option_until ? `<div><b>Opsiyon tarihi:</b> ${fmtD(e.option_until)}</div>` : ''}</div>
    ${sessions.length ? `<h2>Program</h2><table><tr><th>Tarih</th><th>Saat</th><th>Program</th><th>Salon / Düzen</th><th class="r">Kişi</th></tr>${sessions.map((s) => `<tr><td>${fmtD(s.date)}</td><td>${esc(s.start_time)}${s.end_time ? '–' + esc(s.end_time) : ''}</td><td>${esc(s.title || KINDS[s.kind])}${s.menu ? `<div class="muted">${esc(s.menu)}</div>` : ''}</td><td>${esc(s.venue || '')}${s.setup ? ' · ' + esc(SETUPS[s.setup]) : ''}</td><td class="r">${s.pax ?? ''}</td></tr>`).join('')}</table>` : ''}
    <h2>Fiyatlandırma</h2><table><tr><th>Kalem</th><th>Miktar</th><th class="r">Birim fiyat</th><th class="r">Tutar</th></tr>
      ${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="r">${r[2]}</td><td class="r">${r[3]}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Kalem eklenmedi</td></tr>'}
      <tr class="tot"><td colspan="3">Toplam${getSetting('mice_vat_note') ? ` (${esc(getSetting('mice_vat_note'))})` : ''}</td><td class="r">${money(t.total, e.currency)}</td></tr></table>
    ${e.deposit_amount ? `<p><b>Kapora:</b> ${money(e.deposit_amount, e.currency)}</p>` : ''}
    <h2>Koşullar</h2><div style="white-space:pre-wrap">${esc(e.terms || getSetting('mice_default_terms') || 'Fiyatlara KDV dahildir. Teklif opsiyon tarihine kadar geçerlidir; kesinleşme kapora ödemesi ile olur.')}</div>`);
}
function beoHtml(e) {
  const t = totals(e.id);
  const sessions = db.prepare(`SELECT s.*, v.name AS venue FROM mice_sessions s LEFT JOIN venues v ON v.id = s.venue_id WHERE s.event_id = ? ORDER BY s.date, s.start_time, s.sort`).all(e.id);
  const tasks = db.prepare(`SELECT * FROM mice_tasks WHERE event_id = ? ORDER BY dept, due_date, sort`).all(e.id);
  let day = '', prog = '';
  for (const s of sessions) {
    if (s.date !== day) { day = s.date; prog += `<div class="day">${new Date(s.date + 'T00:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>`; }
    prog += `<table><tr><td style="width:110px"><b>${esc(s.start_time)}${s.end_time ? '–' + esc(s.end_time) : ''}</b></td><td><b>${esc(s.title || KINDS[s.kind])}</b> <span class="muted">${esc(KINDS[s.kind])}</span>
      <div>${esc(s.venue || 'Salon belirtilmedi')}${s.setup ? ' · ' + esc(SETUPS[s.setup]) : ''}${s.pax != null ? ' · ' + s.pax + ' kişi' : ''}</div>
      ${s.menu ? `<div><b>Menü / İkram:</b> ${esc(s.menu)}</div>` : ''}${s.av ? `<div><b>Teknik:</b> ${esc(s.av)}</div>` : ''}${s.notes ? `<div><b>Not:</b> ${esc(s.notes)}</div>` : ''}</td></tr></table>`;
  }
  return docShell(`BEO · ${e.title}`, `
    <h1>Etkinlik Föyü (BEO)</h1><div class="muted">${esc(e.code)} · ${esc(STATUS[e.status])} · güncelleme ${esc(e.updated_at)}</div>
    <div class="grid box"><div><b>Etkinlik:</b> ${esc(e.title)} (${esc(TYPES[e.type])})</div><div><b>Tarih:</b> ${fmtD(e.start_date)}${e.end_date && e.end_date !== e.start_date ? ' – ' + fmtD(e.end_date) : ''}</div>
      <div><b>Müşteri:</b> ${esc(e.client_company || '—')}</div><div><b>Yetkili:</b> ${esc(e.contact_name)} ${e.contact_phone ? '· +' + esc(e.contact_phone) : ''}</div>
      <div><b>Katılımcı (garanti):</b> ${e.pax || '—'}</div><div><b>Sorumlu:</b> ${esc(e.assigned_name || '—')}</div></div>
    ${e.notes ? `<div class="box"><b>Genel notlar:</b><div style="white-space:pre-wrap">${esc(e.notes)}</div></div>` : ''}
    <h2>Program</h2>${prog || '<p class="muted">Program eklenmedi</p>'}
    ${t.rooms.length ? `<h2>Konaklama (oda bloğu)</h2><table><tr><th>Oda tipi</th><th>Giriş</th><th>Çıkış</th><th class="r">Oda</th><th>Pansiyon</th><th class="r">Gerçekleşen</th></tr>${t.rooms.map((r) => `<tr><td>${esc(r.room_type)}</td><td>${fmtD(r.date_from)}</td><td>${fmtD(r.date_to)}</td><td class="r">${r.rooms}</td><td>${esc(r.board)}</td><td class="r">${r.pickup || ''}</td></tr>`).join('')}</table>` : ''}
    ${tasks.length ? `<h2>Departman görevleri</h2><table><tr><th>Departman</th><th>Görev</th><th>Tarih</th><th>Durum</th></tr>${tasks.map((k) => `<tr><td>${esc(k.dept)}</td><td>${esc(k.title)}</td><td>${fmtD(k.due_date)}</td><td>${k.done ? '✓' : '☐'}</td></tr>`).join('')}</table>` : ''}`);
}

export function registerRoutes(app) {
  // ---- Salonlar ----
  app.get('/api/venues', (req, res) => res.json(db.prepare(`SELECT * FROM venues ${req.query.all === '1' ? '' : 'WHERE active = 1'} ORDER BY sort, id`).all()));
  const cleanVenue = (b) => ({ name: String(b.name || '').trim(), area_m2: num(b.area_m2), cap_theatre: num(b.cap_theatre), cap_classroom: num(b.cap_classroom), cap_ushape: num(b.cap_ushape),
    cap_banquet: num(b.cap_banquet), cap_cocktail: num(b.cap_cocktail), cap_boardroom: num(b.cap_boardroom), notes: String(b.notes || '').trim() });
  app.post('/api/venues', (req, res) => {
    try { const v = cleanVenue(req.body || {}); if (!v.name) throw new Error('Salon adı gerekli');
      const sort = db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM venues').get().s;
      const r = db.prepare(`INSERT INTO venues(name, area_m2, cap_theatre, cap_classroom, cap_ushape, cap_banquet, cap_cocktail, cap_boardroom, notes, sort) VALUES(?,?,?,?,?,?,?,?,?,?)`)
        .run(v.name, v.area_m2, v.cap_theatre, v.cap_classroom, v.cap_ushape, v.cap_banquet, v.cap_cocktail, v.cap_boardroom, v.notes, sort);
      res.json(db.prepare('SELECT * FROM venues WHERE id = ?').get(r.lastInsertRowid)); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.put('/api/venues/:id', (req, res) => {
    try { const v = cleanVenue(req.body || {}); if (!v.name) throw new Error('Salon adı gerekli');
      db.prepare(`UPDATE venues SET name=?, area_m2=?, cap_theatre=?, cap_classroom=?, cap_ushape=?, cap_banquet=?, cap_cocktail=?, cap_boardroom=?, notes=?, active=? WHERE id=?`)
        .run(v.name, v.area_m2, v.cap_theatre, v.cap_classroom, v.cap_ushape, v.cap_banquet, v.cap_cocktail, v.cap_boardroom, v.notes, req.body.active === 0 ? 0 : 1, req.params.id);
      res.json(db.prepare('SELECT * FROM venues WHERE id = ?').get(req.params.id)); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.delete('/api/venues/:id', (req, res) => {
    const used = db.prepare('SELECT COUNT(*) n FROM mice_sessions WHERE venue_id = ?').get(req.params.id).n;
    if (used) db.prepare('UPDATE venues SET active = 0 WHERE id = ?').run(req.params.id); else db.prepare('DELETE FROM venues WHERE id = ?').run(req.params.id);
    res.json({ ok: true, archived: !!used });
  });
  // Salon planı: tarih aralığındaki tüm oturumlar
  app.get('/api/venues/schedule', (req, res) => {
    const from = isDate(req.query.from) ? req.query.from : new Date().toISOString().slice(0, 10);
    const to = isDate(req.query.to) ? req.query.to : addDays(from, 14);
    res.json(db.prepare(`SELECT s.*, v.name AS venue, e.title AS event_title, e.status, e.id AS event_id, e.code FROM mice_sessions s JOIN mice_events e ON e.id = s.event_id
      LEFT JOIN venues v ON v.id = s.venue_id WHERE s.date >= ? AND s.date <= ? AND e.status NOT IN ('lost','cancelled') ORDER BY s.date, v.sort, s.start_time`).all(from, to));
  });

  // ---- Etkinlikler ----
  app.get('/api/mice', (req, res) => {
    const q = String(req.query.q || '').trim(); const f = String(req.query.filter || 'active');
    const where = [], args = [];
    if (f === 'active') where.push(`(e.status NOT IN ('lost','cancelled','operated') OR e.end_date >= date('now','localtime','-7 days'))`);
    else if (STATUS[f]) { where.push('e.status = ?'); args.push(f); }
    if (q) { where.push('(e.title LIKE ? OR e.client_company LIKE ? OR e.contact_name LIKE ? OR e.code LIKE ?)'); args.push(...Array(4).fill(`%${q}%`)); }
    const rows = db.prepare(`${SEL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN e.start_date = '' THEN 1 ELSE 0 END, e.start_date, e.id LIMIT 500`).all(...args)
      .map((e) => ({ ...e, total: totals(e.id).total }));
    const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, 0]));
    for (const r of db.prepare(`SELECT status, COUNT(*) n FROM mice_events GROUP BY status`).all()) counts[r.status] = r.n;
    res.json({ rows, counts });
  });
  app.post('/api/mice', (req, res) => {
    try {
      const b = req.body || {};
      const f = cleanEvent(b);
      if (!f.title) throw new Error('Etkinlik adı gerekli');
      let conv = b.conversation_id ? getConversation(b.conversation_id) : null;
      let phone = conv?.phone || '';
      if (!conv && b.contact_phone) { phone = normalizePhone(b.contact_phone, b.country_code); if (!isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin'); conv = upsertConversation(phone, { name: f.contact_name || f.client_company }); }
      if (!f.contact_name && conv?.name) f.contact_name = conv.name;
      if (!f.currency) f.currency = getSetting('default_currency') || 'EUR';
      const cols = Object.keys(f);
      const r = db.prepare(`INSERT INTO mice_events(${cols.join(', ')}, contact_phone, conversation_id, created_by, lead_id) VALUES(${cols.map(() => '?').join(', ')}, ?, ?, ?, ?)`)
        .run(...cols.map((k) => f[k]), phone, conv?.id || null, req.user?.id || null, b.lead_id || null);
      const id = Number(r.lastInsertRowid);
      const year = (f.start_date || new Date().toISOString()).slice(0, 4);
      db.prepare(`UPDATE mice_events SET code = ? WHERE id = ?`).run(`MICE-${year}-${String(id).padStart(3, '0')}`, id);
      const g = createGroup({ name: `MICE · ${f.title}`, kind: 'mice', color: 'purple', event_date: f.start_date || '', mice_id: id }, req.user?.id);
      db.prepare(`UPDATE mice_events SET group_id = ? WHERE id = ?`).run(g.id, id);
      if (conv) addToGroup(conv.id, g.id, { source: 'mice', userId: req.user?.id });
      log(id, 'created', `Etkinlik oluşturuldu (${TYPES[f.type || 'meeting']})`, req.user?.id);
      emit(id, { created: true });
      res.json(getEvent(id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.get('/api/mice/:id', (req, res) => {
    const e = getEvent(req.params.id); if (!e) return res.status(404).json({ error: 'Etkinlik bulunamadı' });
    const t = totals(e.id);
    res.json({ ...e, ...t, nights: nights(e.start_date, e.end_date),
      sessions: db.prepare(`SELECT s.*, v.name AS venue FROM mice_sessions s LEFT JOIN venues v ON v.id = s.venue_id WHERE s.event_id = ? ORDER BY s.date, s.start_time, s.sort, s.id`).all(e.id),
      tasks: db.prepare(`SELECT t.*, u.name AS assigned_name FROM mice_tasks t LEFT JOIN users u ON u.id = t.assigned_to WHERE t.event_id = ? ORDER BY t.done, t.due_date, t.sort, t.id`).all(e.id),
      log: db.prepare(`SELECT l.*, u.name AS user_name FROM mice_log l LEFT JOIN users u ON u.id = l.user_id WHERE l.event_id = ? ORDER BY l.id DESC LIMIT 100`).all(e.id),
      conflicts: conflicts(e.id),
      group: e.group_id ? db.prepare(`SELECT g.id, g.name, (SELECT COUNT(*) FROM conversation_groups WHERE group_id = g.id) members FROM chat_groups g WHERE g.id = ?`).get(e.group_id) : null });
  });
  app.put('/api/mice/:id', (req, res) => {
    try {
      const e = getEvent(req.params.id); if (!e) throw new Error('Etkinlik bulunamadı');
      const f = cleanEvent(req.body || {});
      if (f.status && f.status !== e.status) {
        log(e.id, 'status', `${STATUS[e.status]} → ${STATUS[f.status]}${f.status === 'lost' && f.lost_reason ? ' · ' + f.lost_reason : ''}`, req.user?.id);
        if (f.status === 'definite' && !db.prepare('SELECT 1 FROM mice_tasks WHERE event_id = ?').get(e.id)) {
          const ins = db.prepare(`INSERT INTO mice_tasks(event_id, title, dept, due_date, sort) VALUES(?, ?, ?, ?, ?)`);
          for (const t of defaultTasks({ ...e, ...f })) ins.run(e.id, t.title, t.dept, t.due_date, t.sort);
          log(e.id, 'tasks', 'Kesinleşti: standart departman görevleri eklendi', req.user?.id);
        }
      }
      const cols = Object.keys(f);
      if (cols.length) db.prepare(`UPDATE mice_events SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`).run(...cols.map((k) => f[k]), e.id);
      if (f.title && e.group_id) db.prepare(`UPDATE chat_groups SET name = ? WHERE id = ?`).run(`MICE · ${f.title}`, e.group_id);
      if (f.start_date !== undefined && e.group_id) db.prepare(`UPDATE chat_groups SET event_date = ? WHERE id = ?`).run(f.start_date, e.group_id);
      emit(e.id);
      res.json(getEvent(e.id));
    } catch (err) { res.status(400).json({ error: err.message }); }
  });
  app.delete('/api/mice/:id', (req, res) => {
    const e = getEvent(req.params.id);
    if (e?.group_id) db.prepare(`UPDATE chat_groups SET archived = 1 WHERE id = ?`).run(e.group_id);
    db.prepare('DELETE FROM mice_events WHERE id = ?').run(req.params.id);
    emit(req.params.id, { deleted: true });
    res.json({ ok: true });
  });
  app.post('/api/mice/:id/note', (req, res) => {
    const t = String(req.body?.text || '').trim(); if (!t) return res.status(400).json({ error: 'Not boş olamaz' });
    log(req.params.id, 'note', t, req.user?.id); res.json({ ok: true });
  });
  app.post('/api/mice/:id/duplicate', (req, res) => {
    const e = db.prepare('SELECT * FROM mice_events WHERE id = ?').get(req.params.id); if (!e) return res.status(404).json({ error: 'Etkinlik bulunamadı' });
    const r = db.prepare(`INSERT INTO mice_events(title, type, status, client_company, contact_name, contact_phone, contact_email, conversation_id, pax, currency, notes, terms, created_by)
      VALUES(?, ?, 'inquiry', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(e.title + ' (kopya)', e.type, e.client_company, e.contact_name, e.contact_phone, e.contact_email, e.conversation_id, e.pax, e.currency, e.notes, e.terms, req.user?.id || null);
    const id = Number(r.lastInsertRowid);
    db.prepare(`UPDATE mice_events SET code = ? WHERE id = ?`).run(`MICE-${new Date().getFullYear()}-${String(id).padStart(3, '0')}`, id);
    db.prepare(`INSERT INTO mice_items(event_id, category, description, qty, unit, unit_price, sort) SELECT ?, category, description, qty, unit, unit_price, sort FROM mice_items WHERE event_id = ?`).run(id, e.id);
    const g = createGroup({ name: `MICE · ${e.title} (kopya)`, kind: 'mice', color: 'purple', mice_id: id }, req.user?.id);
    db.prepare(`UPDATE mice_events SET group_id = ? WHERE id = ?`).run(g.id, id);
    if (e.conversation_id) addToGroup(e.conversation_id, g.id, { source: 'mice' });
    log(id, 'created', `Kopyalandı: ${e.code}`, req.user?.id);
    res.json(getEvent(id));
  });

  // ---- Alt kayıtlar: oturum, oda bloğu, kalem, görev ----
  const child = (table, clean, label) => {
    app.post(`/api/mice/:id/${table}`, (req, res) => {
      try { const o = clean(req.body || {}); const cols = Object.keys(o);
        const r = db.prepare(`INSERT INTO mice_${table}(event_id, ${cols.join(', ')}) VALUES(?, ${cols.map(() => '?').join(', ')})`).run(req.params.id, ...cols.map((k) => o[k]));
        log(req.params.id, table, `${label} eklendi`, req.user?.id); emit(req.params.id);
        res.json(db.prepare(`SELECT * FROM mice_${table} WHERE id = ?`).get(r.lastInsertRowid)); } catch (e) { res.status(400).json({ error: e.message }); }
    });
    app.put(`/api/mice/:id/${table}/:cid`, (req, res) => {
      try { const o = clean(req.body || {}, true); const cols = Object.keys(o);
        if (cols.length) db.prepare(`UPDATE mice_${table} SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ? AND event_id = ?`).run(...cols.map((k) => o[k]), req.params.cid, req.params.id);
        db.prepare(`UPDATE mice_events SET updated_at = datetime('now','localtime') WHERE id = ?`).run(req.params.id); emit(req.params.id);
        res.json(db.prepare(`SELECT * FROM mice_${table} WHERE id = ?`).get(req.params.cid)); } catch (e) { res.status(400).json({ error: e.message }); }
    });
    app.delete(`/api/mice/:id/${table}/:cid`, (req, res) => {
      db.prepare(`DELETE FROM mice_${table} WHERE id = ? AND event_id = ?`).run(req.params.cid, req.params.id); emit(req.params.id); res.json({ ok: true });
    });
  };
  child('sessions', cleanSession, 'Program oturumu');
  child('rooms', (b) => {
    const o = { room_type_id: b.room_type_id ? Number(b.room_type_id) : null, date_from: b.date_from, date_to: b.date_to, rooms: Math.max(1, parseInt(b.rooms, 10) || 1), rate: num(b.rate), board: String(b.board || 'BB').slice(0, 10), pickup: Math.max(0, parseInt(b.pickup, 10) || 0) };
    if (!isDate(o.date_from) || !isDate(o.date_to) || o.date_to <= o.date_from) throw new Error('Oda bloğu tarihlerini kontrol edin');
    o.room_type = o.room_type_id ? (db.prepare('SELECT name FROM room_types WHERE id = ?').get(o.room_type_id)?.name || '') : String(b.room_type || '').trim();
    return o;
  }, 'Oda bloğu');
  child('items', (b) => ({ category: String(b.category || 'Diğer').trim(), description: String(b.description || '').trim(), qty: num(b.qty, 1), unit: String(b.unit || 'adet').trim(), unit_price: num(b.unit_price, 0) }), 'Bütçe kalemi');
  child('tasks', (b, isUpdate) => {
    const o = {};
    if (!isUpdate || 'title' in b) { o.title = String(b.title || '').trim(); if (!o.title) throw new Error('Görev başlığı gerekli'); }
    if ('dept' in b) o.dept = DEPTS.includes(b.dept) ? b.dept : 'Satış';
    if ('due_date' in b) o.due_date = isDate(b.due_date) ? b.due_date : '';
    if ('assigned_to' in b) o.assigned_to = b.assigned_to ? Number(b.assigned_to) : null;
    if ('done' in b) { o.done = b.done ? 1 : 0; o.done_at = b.done ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null; }
    return o;
  }, 'Görev');
  app.post('/api/mice/:id/default-tasks', (req, res) => {
    const e = getEvent(req.params.id); if (!e) return res.status(404).json({ error: 'Etkinlik bulunamadı' });
    const ins = db.prepare(`INSERT INTO mice_tasks(event_id, title, dept, due_date, sort) VALUES(?, ?, ?, ?, ?)`);
    const list = defaultTasks(e); for (const t of list) ins.run(e.id, t.title, t.dept, t.due_date, t.sort);
    log(e.id, 'tasks', `${list.length} standart görev eklendi`, req.user?.id); emit(e.id); res.json({ ok: true, count: list.length });
  });

  // ---- Belgeler ve WhatsApp ----
  app.get('/api/mice/:id/offer.html', (req, res) => { const e = getEvent(req.params.id); if (!e) return res.status(404).end(); res.type('html').send(offerHtml(e)); });
  app.get('/api/mice/:id/beo.html', (req, res) => { const e = getEvent(req.params.id); if (!e) return res.status(404).end(); res.type('html').send(beoHtml(e)); });
  app.post('/api/mice/:id/send-offer', (req, res) => {
    try {
      const e = getEvent(req.params.id); if (!e) throw new Error('Etkinlik bulunamadı');
      const conv = e.conversation_id ? getConversation(e.conversation_id) : null;
      if (!conv) throw new Error('Bu etkinliğe bağlı WhatsApp sohbeti yok (yetkili telefonu girin)');
      const t = totals(e.id);
      const text = String(req.body?.text || '').trim() || [
        `Sayın ${e.contact_name || 'Yetkili'},`, '',
        `${getSetting('hotel_name')} olarak "${e.title}" etkinliğiniz için teklifimizi bilgilerinize sunarız.`, '',
        `• Tarih: ${fmtD(e.start_date)}${e.end_date && e.end_date !== e.start_date ? ' – ' + fmtD(e.end_date) : ''}`, `• Katılımcı: ${e.pax || '—'} kişi`,
        ...(t.roomNights ? [`• Konaklama: ${t.roomNights} oda-gece`] : []),
        ...Object.entries(t.byCat).map(([k, v]) => `• ${k}: ${money(v, e.currency)}`),
        `• *Toplam: ${money(t.total, e.currency)}*`, ...(e.option_until ? [`• Opsiyon tarihi: ${fmtD(e.option_until)}`] : []), '',
        'Detaylı teklif dosyamızı e-posta ile de iletebiliriz. Sorularınız için bu hattan bize ulaşabilirsiniz.',
      ].join('\n');
      sendFromPanel(conv, text, 'chat', req.user?.id);
      if (e.status === 'inquiry') db.prepare(`UPDATE mice_events SET status = 'proposal' WHERE id = ?`).run(e.id);
      log(e.id, 'offer_sent', `Teklif özeti WhatsApp'tan gönderildi · ${money(t.total, e.currency)}`, req.user?.id); emit(e.id);
      res.json({ ok: true, text });
    } catch (err) { res.status(400).json({ error: err.message }); }
  });

  // Genel Bakış / takvim için özet
  app.get('/api/mice-summary', (_req, res) => {
    res.json({
      upcoming: db.prepare(`SELECT id, code, title, start_date, end_date, pax, status FROM mice_events WHERE status IN ('option','definite') AND end_date >= date('now','localtime') ORDER BY start_date LIMIT 8`).all(),
      options_expiring: db.prepare(`SELECT id, title, option_until FROM mice_events WHERE status = 'option' AND option_until != '' AND option_until <= date('now','localtime','+3 days') ORDER BY option_until`).all(),
      tasks_overdue: db.prepare(`SELECT COUNT(*) n FROM mice_tasks t JOIN mice_events e ON e.id = t.event_id WHERE t.done = 0 AND t.due_date != '' AND t.due_date < date('now','localtime') AND e.status IN ('option','definite')`).get().n,
    });
  });
}
