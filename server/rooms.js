/**
 * Oda tipleri, dönemsel fiyatlar, müsaitlik takvimi ve rezervasyonlar.
 * PMS'in yerine geçmez: satış ekibinin müsaitliği/fiyatı hızlı görmesi ve onaylanan talepleri kaydetmesi için.
 */
import { db, HOTEL, getSetting } from './db.js';
import * as wa from './whatsapp.js';
import { enqueueGuest } from './queue.js';
import { normalizePhone, isValidPhone } from './phone.js';
import { upsertConversation } from './inbox.js';
import * as ew from './elektraweb.js';

const ACTIVE = `status IN ('option','confirmed','checked_in')`;
export const nights = (a, b) => { if (!a || !b) return 0; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n > 0 ? n : 0; };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export function seedRoomTypes() {
  if (db.prepare('SELECT COUNT(*) n FROM room_types').get().n) return;
  const list = HOTEL.roomTypes || [];
  const ins = db.prepare(`INSERT INTO room_types(name, count, capacity, base_price, currency, description, sort) VALUES(?, ?, ?, ?, ?, ?, ?)`);
  list.forEach((r, i) => ins.run(r.name, r.count ?? 1, r.capacity ?? 2, r.basePrice ?? null, r.currency || getSetting('default_currency') || 'EUR', r.description || '', i));
}

/** Belirli gün için oda tipi fiyatı: dönem fiyatı varsa o, yoksa taban fiyat. */
export function priceFor(roomTypeId, date) {
  const r = db.prepare(`SELECT price FROM rates WHERE room_type_id = ? AND start_date <= ? AND end_date >= ? ORDER BY id DESC LIMIT 1`).get(roomTypeId, date, date);
  if (r) return r.price;
  return db.prepare(`SELECT base_price FROM room_types WHERE id = ?`).get(roomTypeId)?.base_price ?? null;
}
/** Konaklama toplamı: gece gece fiyat × oda sayısı. */
export function quote(roomTypeId, checkin, checkout, rooms = 1) {
  const n = nights(checkin, checkout);
  if (!n || !roomTypeId) return null;
  let total = 0; const perNight = [];
  for (let i = 0; i < n; i++) {
    const d = addDays(checkin, i);
    const p = priceFor(roomTypeId, d);
    if (p == null) return null;
    perNight.push({ date: d, price: p }); total += p;
  }
  return { nights: n, rooms, perNight, total: total * rooms, avg: total / n, currency: db.prepare('SELECT currency FROM room_types WHERE id = ?').get(roomTypeId)?.currency };
}
/** Gün için dolu oda sayısı (giriş ≤ gün < çıkış). */
/** MICE oda blokları (Opsiyon/Kesin) — tablo mice.js tarafından oluşturulur */
function miceBlocked(roomTypeId, date) {
  try {
    return db.prepare(`SELECT COALESCE(SUM(r.rooms), 0) n FROM mice_rooms r JOIN mice_events e ON e.id = r.event_id
      WHERE e.status IN ('option','definite') AND r.room_type_id = ? AND r.date_from <= ? AND r.date_to > ?`).get(roomTypeId, date, date).n;
  } catch { return 0; }
}
export function bookedOn(roomTypeId, date, excludeId = null) {
  return db.prepare(`SELECT COALESCE(SUM(rooms), 0) n FROM reservations WHERE room_type_id = ? AND ${ACTIVE} AND checkin <= ? AND checkout > ? ${excludeId ? 'AND id != ?' : ''}`)
    .get(...(excludeId ? [roomTypeId, date, date, excludeId] : [roomTypeId, date, date])).n + miceBlocked(roomTypeId, date);
}
export function availability(from, to) {
  const types = db.prepare(`SELECT * FROM room_types WHERE active = 1 ORDER BY sort, id`).all();
  const days = []; for (let d = from; d < to && days.length < 400; d = addDays(d, 1)) days.push(d);
  const res = db.prepare(`SELECT id, room_type_id, rooms, checkin, checkout, name, status FROM reservations WHERE ${ACTIVE} AND checkin < ? AND checkout > ?`).all(to, from);
  return {
    days,
    types: types.map((t) => ({
      ...t,
      cells: days.map((d) => {
        const blocked = miceBlocked(t.id, d);
        const booked = res.filter((r) => r.room_type_id === t.id && r.checkin <= d && r.checkout > d).reduce((a, r) => a + r.rooms, 0) + blocked;
        return { date: d, booked, blocked, free: Math.max(0, t.count - booked), price: priceFor(t.id, d) };
      }),
    })),
    reservations: res,
  };
}

const RSEL = `SELECT r.*, t.name AS type_name, l.stage AS lead_stage FROM reservations r LEFT JOIN room_types t ON t.id = r.room_type_id LEFT JOIN leads l ON l.id = r.lead_id`;
export function getReservation(id) { return db.prepare(`${RSEL} WHERE r.id = ?`).get(id); }

const RF = ['name', 'email', 'room_type_id', 'rooms', 'adults', 'children', 'checkin', 'checkout', 'total', 'currency', 'paid', 'status', 'source', 'pms_ref', 'note'];
function cleanRes(b) {
  const out = {};
  for (const k of RF) {
    if (!(k in b)) continue;
    let v = b[k];
    if (['rooms', 'adults', 'children'].includes(k)) v = Math.max(k === 'rooms' ? 1 : 0, parseInt(v, 10) || 0);
    else if (['total', 'paid'].includes(k)) v = v === '' || v == null ? (k === 'paid' ? 0 : null) : Number(String(v).replace(',', '.')) || 0;
    else if (k === 'room_type_id') v = v ? Number(v) : null;
    else v = String(v ?? '').trim();
    out[k] = v;
  }
  if (out.checkin && !isDate(out.checkin)) throw new Error('Giriş tarihi geçersiz');
  if (out.checkout && !isDate(out.checkout)) throw new Error('Çıkış tarihi geçersiz');
  if (out.room_type_id) out.room_type = db.prepare('SELECT name FROM room_types WHERE id = ?').get(out.room_type_id)?.name || '';
  if (out.status && !['option', 'confirmed', 'checked_in', 'checked_out', 'cancelled'].includes(out.status)) delete out.status;
  return out;
}
function checkCapacity(r, excludeId = null) {
  if (!r.room_type_id) return;
  const t = db.prepare('SELECT * FROM room_types WHERE id = ?').get(r.room_type_id);
  if (!t) return;
  for (let d = r.checkin, i = 0; d < r.checkout && i < 400; d = addDays(d, 1), i++) {
    const booked = bookedOn(t.id, d, excludeId);
    if (booked + (r.rooms || 1) > t.count) throw new Error(`${t.name} için ${d.split('-').reverse().join('.')} tarihinde yeterli oda yok (${t.count - booked} boş)`);
  }
}

export function registerRoutes(app) {
  // ---- Oda tipleri ----
  app.get('/api/room-types', (req, res) => {
    const all = req.query.all === '1';
    res.json(db.prepare(`SELECT * FROM room_types ${all ? '' : 'WHERE active = 1'} ORDER BY sort, id`).all());
  });
  const cleanType = (b) => ({
    name: String(b.name || '').trim(), count: Math.max(0, parseInt(b.count, 10) || 0), capacity: Math.max(1, parseInt(b.capacity, 10) || 2),
    base_price: b.base_price === '' || b.base_price == null ? null : Number(String(b.base_price).replace(',', '.')) || 0,
    currency: String(b.currency || getSetting('default_currency') || 'EUR').trim().toUpperCase().slice(0, 3), description: String(b.description || '').trim(),
  });
  app.post('/api/room-types', (req, res) => {
    try {
      const t = cleanType(req.body || {}); if (!t.name) throw new Error('Oda tipi adı gerekli');
      const sort = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 s FROM room_types').get().s;
      const r = db.prepare(`INSERT INTO room_types(name, count, capacity, base_price, currency, description, sort) VALUES(?, ?, ?, ?, ?, ?, ?)`).run(t.name, t.count, t.capacity, t.base_price, t.currency, t.description, sort);
      res.json(db.prepare('SELECT * FROM room_types WHERE id = ?').get(r.lastInsertRowid));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.put('/api/room-types/:id', (req, res) => {
    try {
      const t = cleanType(req.body || {}); if (!t.name) throw new Error('Oda tipi adı gerekli');
      db.prepare(`UPDATE room_types SET name=?, count=?, capacity=?, base_price=?, currency=?, description=?, active=? WHERE id=?`)
        .run(t.name, t.count, t.capacity, t.base_price, t.currency, t.description, req.body.active === 0 || req.body.active === false ? 0 : 1, req.params.id);
      db.prepare(`UPDATE reservations SET room_type = ? WHERE room_type_id = ?`).run(t.name, req.params.id);
      res.json(db.prepare('SELECT * FROM room_types WHERE id = ?').get(req.params.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.delete('/api/room-types/:id', (req, res) => {
    const used = db.prepare(`SELECT COUNT(*) n FROM reservations WHERE room_type_id = ?`).get(req.params.id).n;
    if (used) db.prepare(`UPDATE room_types SET active = 0 WHERE id = ?`).run(req.params.id);
    else db.prepare(`DELETE FROM room_types WHERE id = ?`).run(req.params.id);
    res.json({ ok: true, archived: !!used });
  });

  // ---- Dönem fiyatları ----
  app.get('/api/rates', (req, res) => {
    const id = Number(req.query.room_type_id);
    res.json(db.prepare(`SELECT * FROM rates ${id ? 'WHERE room_type_id = ?' : ''} ORDER BY start_date`).all(...(id ? [id] : [])));
  });
  app.post('/api/rates', (req, res) => {
    try {
      const b = req.body || {};
      if (!isDate(b.start_date) || !isDate(b.end_date) || b.end_date < b.start_date) throw new Error('Tarih aralığı geçersiz');
      const price = Number(String(b.price ?? '').replace(',', '.'));
      if (!(price >= 0)) throw new Error('Fiyat gerekli');
      const r = db.prepare(`INSERT INTO rates(room_type_id, start_date, end_date, price, note) VALUES(?, ?, ?, ?, ?)`).run(Number(b.room_type_id), b.start_date, b.end_date, price, String(b.note || '').trim());
      res.json(db.prepare('SELECT * FROM rates WHERE id = ?').get(r.lastInsertRowid));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.delete('/api/rates/:id', (req, res) => { db.prepare('DELETE FROM rates WHERE id = ?').run(req.params.id); res.json({ ok: true }); });

  // ---- Fiyat sorgusu & müsaitlik ----
  app.post('/api/quote', (req, res) => {
    const b = req.body || {};
    const q = quote(Number(b.room_type_id), b.checkin, b.checkout, Math.max(1, parseInt(b.rooms, 10) || 1));
    if (!q) return res.json({ ok: false });
    let minFree = Infinity;
    for (const p of q.perNight) minFree = Math.min(minFree, (db.prepare('SELECT count FROM room_types WHERE id = ?').get(Number(b.room_type_id))?.count || 0) - bookedOn(Number(b.room_type_id), p.date));
    res.json({ ok: true, ...q, free: minFree === Infinity ? null : minFree });
  });
  app.get('/api/availability', async (req, res) => {
    const from = isDate(req.query.from) ? req.query.from : localToday();
    const to = isDate(req.query.to) ? req.query.to : addDays(from, 31);
    if (nights(from, to) > 120) return res.status(400).json({ error: 'En fazla 120 gün' });
    const out = availability(from, to);
    if (ew.enabled()) {
      try {
        const map = await ew.availabilityMap(from, to);
        for (const t of out.types) {
          if (!t.ew_room_type_id) continue;
          for (const c of t.cells) { const m = map[`${t.ew_room_type_id}|${c.date}`]; if (m) { c.pms_free = m.free; c.pms_price = m.price; c.stopsell = m.stopsell; } }
        }
        out.pms = 'elektraweb';
      } catch (e) { out.pms_error = e.message; }
    }
    res.json(out);
  });

  // ---- Rezervasyonlar ----
  app.get('/api/reservations', (req, res) => {
    const f = String(req.query.filter || 'upcoming'); const q = String(req.query.q || '').trim();
    const where = [], args = [];
    if (f === 'upcoming') where.push(`r.checkout >= date('now','localtime') AND r.status != 'cancelled'`);
    else if (f === 'inhouse') where.push(`r.checkin <= date('now','localtime') AND r.checkout > date('now','localtime') AND r.status IN ('confirmed','checked_in')`);
    else if (f === 'past') where.push(`r.checkout < date('now','localtime')`);
    else if (f === 'cancelled') where.push(`r.status = 'cancelled'`);
    if (q) { where.push('(r.name LIKE ? OR r.phone LIKE ? OR r.pms_ref LIKE ?)'); args.push(`%${q}%`, `%${q.replace(/\D/g, '') || q}%`, `%${q}%`); }
    const rows = db.prepare(`${RSEL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.checkin ${f === 'past' ? 'DESC' : 'ASC'}, r.id LIMIT 500`).all(...args);
    res.json(rows);
  });
  app.get('/api/reservations/arrivals', (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localToday();
    const arrivals = db.prepare(`${RSEL} WHERE r.checkin = ? AND r.status IN ('confirmed','checked_in','option') ORDER BY r.name`).all(date)
      .map((r) => ({ ...r, welcomed: !!db.prepare(`SELECT 1 FROM guests WHERE phone = ? AND checkin = ?`).get(r.phone, r.checkin) }));
    const departures = db.prepare(`${RSEL} WHERE r.checkout = ? AND r.status IN ('confirmed','checked_in') ORDER BY r.name`).all(date);
    res.json({ date, arrivals, departures });
  });
  app.get('/api/reservations/:id', (req, res) => {
    const r = getReservation(req.params.id);
    if (!r) return res.status(404).json({ error: 'Rezervasyon bulunamadı' });
    res.json({ ...r, nights: nights(r.checkin, r.checkout), guest: db.prepare(`SELECT id, created_at FROM guests WHERE phone = ? AND checkin = ? ORDER BY id DESC LIMIT 1`).get(r.phone, r.checkin) || null });
  });
  app.post('/api/reservations', (req, res) => {
    try {
      const b = req.body || {};
      const lead = b.lead_id ? db.prepare('SELECT * FROM leads WHERE id = ?').get(b.lead_id) : null;
      const f = cleanRes({ ...(lead ? { name: lead.name, email: lead.email, room_type_id: lead.room_type_id, rooms: lead.rooms, adults: lead.adults, children: lead.children, checkin: lead.checkin, checkout: lead.checkout, total: lead.offer_amount, currency: lead.currency, source: lead.source } : {}), ...b });
      if (!f.name) throw new Error('Misafir adı gerekli');
      if (!isDate(f.checkin) || !isDate(f.checkout) || f.checkout <= f.checkin) throw new Error('Giriş / çıkış tarihlerini kontrol edin');
      let phone = lead?.phone || '';
      if (b.phone) { phone = normalizePhone(b.phone, b.country_code); if (!isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin'); }
      if (!f.room_type && lead?.room_type) f.room_type = lead.room_type;
      if (!f.currency) f.currency = getSetting('default_currency') || 'EUR';
      if (!f.status) f.status = 'confirmed';
      if (f.status !== 'cancelled' && b.force !== true) checkCapacity(f);
      const cols = Object.keys(f);
      const r = db.prepare(`INSERT INTO reservations(lead_id, conversation_id, phone, created_by, ${cols.join(', ')}) VALUES(?, ?, ?, ?, ${cols.map(() => '?').join(', ')})`)
        .run(lead?.id || null, lead?.conversation_id || null, phone, req.user?.id || null, ...cols.map((k) => f[k]));
      const id = r.lastInsertRowid;
      if (lead) {
        db.prepare(`UPDATE leads SET reservation_id = ?, stage = 'confirmed', updated_at = datetime('now','localtime') WHERE id = ?`).run(id, lead.id);
        db.prepare(`INSERT INTO lead_events(lead_id, type, text, user_id) VALUES(?, 'stage', ?, ?)`).run(lead.id, `Rezervasyon #${id} oluşturuldu · ${f.checkin.split('-').reverse().join('.')} – ${f.checkout.split('-').reverse().join('.')}`, req.user?.id || null);
        wa.events.emit('lead', { lead_id: lead.id, stage: 'confirmed' });
      }
      res.json(getReservation(id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.put('/api/reservations/:id', (req, res) => {
    try {
      const cur = getReservation(req.params.id); if (!cur) throw new Error('Rezervasyon bulunamadı');
      const f = cleanRes(req.body || {});
      const merged = { ...cur, ...f };
      if (merged.checkout <= merged.checkin) throw new Error('Çıkış tarihi girişten sonra olmalı');
      if (req.body.phone) { const p = normalizePhone(req.body.phone, req.body.country_code); if (!isValidPhone(p)) throw new Error('Geçerli bir telefon numarası girin'); f.phone = p; }
      if (merged.status !== 'cancelled' && req.body.force !== true) checkCapacity(merged, cur.id);
      const cols = Object.keys(f);
      if (cols.length) db.prepare(`UPDATE reservations SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`).run(...cols.map((k) => f[k]), cur.id);
      res.json(getReservation(cur.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.delete('/api/reservations/:id', (req, res) => {
    db.prepare(`UPDATE leads SET reservation_id = NULL WHERE reservation_id = ?`).run(req.params.id);
    db.prepare('DELETE FROM reservations WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });
  // Giriş günü: resepsiyon karşılama mesajını tek tıkla başlat
  app.post('/api/reservations/:id/welcome', (req, res) => {
    try {
      const r = getReservation(req.params.id); if (!r) throw new Error('Rezervasyon bulunamadı');
      if (!r.phone) throw new Error('Telefon numarası yok');
      const template = db.prepare(`SELECT * FROM templates WHERE kind='welcome' ORDER BY is_default DESC, id LIMIT 1`).get();
      if (!template) throw new Error('Karşılama şablonu yok');
      const parts = r.name.trim().split(/\s+/);
      const title = String(req.body?.title ?? 'Bey');
      const g = db.prepare(`INSERT INTO guests(first_name, last_name, title, phone, phone_raw, room, checkin, checkout, note, template_id) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(parts.slice(0, -1).join(' ') || parts[0], parts.length > 1 ? parts[parts.length - 1] : '', title, r.phone, r.phone, String(req.body?.room || '').trim(), r.checkin, r.checkout, `Rezervasyon #${r.id}`, template.id);
      const guest = db.prepare('SELECT * FROM guests WHERE id = ?').get(g.lastInsertRowid);
      enqueueGuest(guest, template);
      upsertConversation(r.phone, { name: r.name });
      wa.events.emit('message', { guest_id: guest.id, status: 'queued' });
      res.json({ ok: true, guest_id: guest.id });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
}
