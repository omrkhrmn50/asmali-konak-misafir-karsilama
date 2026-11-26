/**
 * Elektraweb PMS entegrasyonu (Booking API: https://bookingapi.elektraweb.com).
 * Belgeler: https://agency.docs.bookingapi.elektraweb.com/ (Postman). Kimlik: otelin Elektraweb'den aldığı
 * hotel-id + usercode + password (ya da API anahtarı). JWT günde bir alınır ve önbellekte tutulur.
 *
 * Kullanım: oda tiplerini içe aktar (room_types.ew_room_type_id eşlemesi), müsaitliği canlı oku (takvim),
 * PMS rezervasyonlarını yerel tabloya eşitle (pms_ref = Elektraweb reservation-id). Rezervasyon yazma (createReservation)
 * isteğe bağlıdır; fiyat nesnesi belgelerde tanımlı olmadığından varsayılan kapalıdır.
 */
import { db, getSetting, setSetting } from './db.js';
import * as wa from './whatsapp.js';

const BASE = 'https://bookingapi.elektraweb.com';
let token = { jwt: null, at: 0, hotelIds: [] };

export const enabled = () => getSetting('ew_enabled') === '1' && !!getSetting('ew_hotel_id');
const hotelId = () => Number(getSetting('ew_hotel_id')) || 0;

async function http(method, path, { body, auth = true, timeout = 20000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (auth) headers.Authorization = `Bearer ${await getToken()}`;
    const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctrl.signal });
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    if (!r.ok) throw new Error(`Elektraweb ${r.status}: ${typeof data === 'string' ? data.slice(0, 200) : (data.message || data.error || JSON.stringify(data).slice(0, 200))}`);
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Elektraweb yanıt vermedi (zaman aşımı)');
    throw e;
  } finally { clearTimeout(timer); }
}

export async function login(force = false) {
  if (!force && token.jwt && Date.now() - token.at < 20 * 3600e3) return token;
  const apikey = getSetting('ew_apikey');
  let data;
  if (apikey) {
    const r = await fetch(BASE + '/login', { method: 'POST', headers: { Authorization: `Bearer ${apikey}`, 'Content-Type': 'application/json' }, body: '{}' });
    data = await r.json().catch(() => ({}));
    if (!r.ok || !data.jwt) throw new Error('Elektraweb API anahtarı ile giriş başarısız' + (data.message ? ': ' + data.message : ''));
  } else {
    const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 'hotel-id': hotelId(), usercode: getSetting('ew_usercode'), password: getSetting('ew_password') }) });
    data = await r.json().catch(() => ({}));
    if (!r.ok || !data.jwt) throw new Error('Elektraweb girişi başarısız' + (data.message ? ': ' + data.message : '') + ' (hotel-id / kullanıcı / şifre kontrol edin)');
  }
  token = { jwt: data.jwt, at: Date.now(), hotelIds: data['allowed-hotel-ids'] || [], name: data.name || '' };
  return token;
}
async function getToken() { return (await login()).jwt; }

/** Oda tipleri (hotel-definitions → roomtype) */
export async function roomTypes() {
  const d = await http('GET', `/hotel/${hotelId()}/hotel-definitions?language=TR`);
  return (d.roomtype || []).map((r) => ({ id: r['room-id'], name: r['room-name'], code: r['room-code'], capacity: r['room-rules']?.['max-pax-capacity'] || r['room-rules']?.['max-adult-capacity'] || 2 }));
}

/** Günlük müsaitlik ve fiyat: [{date, room-type-id, room-type, available-room-count, base-price, discounted-price, stopsell}] */
export async function availability(from, to, { adult = 2, currency } = {}) {
  const cur = currency || getSetting('ew_currency') || getSetting('default_currency') || 'EUR';
  const d = await http('GET', `/hotel/${hotelId()}/availability?fromdate=${from}&todate=${to}&currency=${cur}&adult=${adult}`);
  return Array.isArray(d) ? d : [];
}

/** PMS rezervasyon listesi (giriş tarihi aralığı) */
export async function reservations(fromCheckIn, toCheckIn) {
  const d = await http('GET', `/agency/reservation/list?from-check-in=${fromCheckIn}&to-check-in=${toCheckIn}&hotel-id=${hotelId()}`);
  return Array.isArray(d) ? d : (d.reservations || []);
}

const STATUS = { Reservation: 'confirmed', InHouse: 'checked_in', CheckOut: 'checked_out', Cancelled: 'cancelled', Cancel: 'cancelled' };
/** PMS rezervasyonlarını yerel tabloya işler (pms_ref = reservation-id). Yerelde elle açılmış kayıtlara dokunmaz. */
export async function syncReservations({ pastDays = 7, futureDays = 400 } = {}) {
  const t = localToday();
  const list = await reservations(addDays(t, -pastDays), addDays(t, futureDays));
  const findType = db.prepare(`SELECT id, name FROM room_types WHERE ew_room_type_id = ? OR lower(name) = lower(?) LIMIT 1`);
  const byRef = db.prepare(`SELECT id FROM reservations WHERE pms_ref = ?`);
  const ins = db.prepare(`INSERT INTO reservations(name, phone, email, room_type_id, room_type, rooms, adults, children, checkin, checkout, total, currency, status, source, pms_ref, note)
                          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pms', ?, ?)`);
  const upd = db.prepare(`UPDATE reservations SET name=?, phone=?, email=?, room_type_id=?, room_type=?, rooms=?, adults=?, children=?, checkin=?, checkout=?, total=?, currency=?, status=?, updated_at=datetime('now','localtime') WHERE id=?`);
  let added = 0, updated = 0;
  for (const r of list) {
    const ref = String(r['reservation-id'] || ''); if (!ref || ref === '0') continue;
    const type = findType.get(r['room-type-id'] ?? -1, r['room-type'] || '');
    const guests = r['guest-info-list'] || [];
    const name = (r['contact-name'] || `${guests[0]?.name || ''} ${guests[0]?.surname || ''}`).trim() || 'PMS misafiri';
    const phone = String(r['contact-phone'] || '').replace(/\D/g, '').replace(/^0(5\d{9})$/, '90$1');
    const adults = guests.filter((g) => !['2', '3', 2, 3].includes(g.title)).length || 2;
    const children = guests.length - adults;
    const status = STATUS[r['reservation-status']] || 'confirmed';
    const args = [name, phone, r['contact-email'] || '', type?.id || null, r['room-type'] || type?.name || '', r['reservation-room-count'] || 1, adults, Math.max(0, children),
      r['check-in-date'], r['check-out-date'], r['reservation-total-price'] ?? null, r['reservation-currency'] || getSetting('default_currency') || 'EUR', status];
    const ex = byRef.get(ref);
    if (ex) { upd.run(...args, ex.id); updated++; }
    else { ins.run(...args, ref, `Elektraweb · ${r['board-type'] || ''} ${r['rate-type'] || ''}`.trim()); added++; }
  }
  setSetting('ew_last_sync', new Date().toISOString());
  setSetting('ew_last_error', '');
  wa.events.emit('lead', { pms_sync: true });
  return { total: list.length, added, updated };
}

/** Oda tiplerini içe aktar: aynı adlı yerel tip varsa bağlar, yoksa oluşturur. */
export async function importRoomTypes() {
  const list = await roomTypes();
  let linked = 0, created = 0;
  for (const r of list) {
    const ex = db.prepare(`SELECT id FROM room_types WHERE ew_room_type_id = ? OR lower(name) = lower(?)`).get(r.id, r.name);
    if (ex) { db.prepare(`UPDATE room_types SET ew_room_type_id = ?, capacity = COALESCE(NULLIF(?, 0), capacity) WHERE id = ?`).run(r.id, r.capacity, ex.id); linked++; }
    else {
      const sort = db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM room_types').get().s;
      db.prepare(`INSERT INTO room_types(name, count, capacity, currency, sort, ew_room_type_id) VALUES(?, 1, ?, ?, ?, ?)`).run(r.name, r.capacity, getSetting('default_currency') || 'EUR', sort, r.id);
      created++;
    }
  }
  return { total: list.length, linked, created };
}

/** Takvim için: yerel oda tiplerine PMS müsaitliğini ve fiyatını ekler. */
export async function availabilityMap(from, to) {
  const rows = await availability(from, to);
  const map = {};
  for (const r of rows) {
    const key = `${r['room-type-id']}|${r.date}`;
    map[key] = { free: r['available-room-count'], price: r['discounted-price'] ?? r['base-price'] ?? null, stopsell: !!r.stopsell, currency: r.currency, name: r['room-type'] };
  }
  return map;
}

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };

let timer = null;
export function startAutoSync() {
  clearInterval(timer);
  timer = setInterval(() => {
    if (!enabled() || getSetting('ew_auto_sync') !== '1') return;
    syncReservations().then((r) => r.added + r.updated && console.log('[elektraweb] eşitleme:', r)).catch((e) => { setSetting('ew_last_error', e.message); console.warn('[elektraweb]', e.message); });
  }, 30 * 60 * 1000);
}

export function registerRoutes(app) {
  app.post('/api/elektraweb/test', async (_req, res) => {
    try {
      const t = await login(true);
      const types = await roomTypes().catch((e) => ({ error: e.message }));
      res.json({ ok: true, name: t.name, allowed_hotel_ids: t.hotelIds, room_types: Array.isArray(types) ? types : [], room_types_error: types.error || null });
    } catch (e) { setSetting('ew_last_error', e.message); res.status(400).json({ error: e.message }); }
  });
  app.post('/api/elektraweb/import-room-types', async (_req, res) => {
    try { res.json(await importRoomTypes()); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/elektraweb/sync', async (_req, res) => {
    try { res.json(await syncReservations()); } catch (e) { setSetting('ew_last_error', e.message); res.status(400).json({ error: e.message }); }
  });
  app.get('/api/elektraweb/availability', async (req, res) => {
    try { res.json(await availabilityMap(String(req.query.from), String(req.query.to))); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.get('/api/elektraweb/status', (_req, res) => res.json({ enabled: enabled(), hotel_id: getSetting('ew_hotel_id'), last_sync: getSetting('ew_last_sync'), last_error: getSetting('ew_last_error'), auto_sync: getSetting('ew_auto_sync') === '1' }));
}
