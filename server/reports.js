/** Raporlar: dönem bazlı satış, iletişim ve doluluk özetleri */
import { db } from './db.js';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

export function summary() {
  const t = localToday();
  return {
    unread: db.prepare(`SELECT COALESCE(SUM(unread),0) n FROM conversations WHERE status='open'`).get().n,
    open_chats: db.prepare(`SELECT COUNT(*) n FROM conversations WHERE status='open'`).get().n,
    open_leads: db.prepare(`SELECT COUNT(*) n FROM leads WHERE stage NOT IN ('confirmed','lost')`).get().n,
    overdue: db.prepare(`SELECT COUNT(*) n FROM leads WHERE follow_up_at IS NOT NULL AND follow_up_at <= datetime('now','localtime') AND stage NOT IN ('confirmed','lost')`).get().n,
    arrivals_today: db.prepare(`SELECT COUNT(*) n FROM reservations WHERE checkin = ? AND status IN ('confirmed','checked_in','option')`).get(t).n,
    departures_today: db.prepare(`SELECT COUNT(*) n FROM reservations WHERE checkout = ? AND status IN ('confirmed','checked_in')`).get(t).n,
    inhouse: db.prepare(`SELECT COALESCE(SUM(rooms),0) n FROM reservations WHERE checkin <= ? AND checkout > ? AND status IN ('confirmed','checked_in')`).get(t, t).n,
    leads_today: db.prepare(`SELECT COUNT(*) n FROM leads WHERE date(created_at) = ?`).get(t).n,
  };
}

export function report(from, to) {
  const toX = addDays(to, 1); // dahil
  const inRange = (col) => `${col} >= '${from} 00:00:00' AND ${col} < '${toX} 00:00:00'`;
  const leadsNew = db.prepare(`SELECT COUNT(*) n FROM leads WHERE ${inRange('created_at')}`).get().n;
  const offers = db.prepare(`SELECT COUNT(*) n FROM lead_events WHERE type='offer_sent' AND ${inRange('created_at')}`).get().n;
  const confirmed = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(offer_amount),0) amount FROM leads WHERE stage='confirmed' AND ${inRange('updated_at')}`).get();
  const lost = db.prepare(`SELECT COUNT(*) n FROM leads WHERE stage='lost' AND ${inRange('updated_at')}`).get().n;
  const bySource = db.prepare(`SELECT source, COUNT(*) n FROM leads WHERE ${inRange('created_at')} GROUP BY source ORDER BY n DESC`).all();
  const byStage = db.prepare(`SELECT stage, COUNT(*) n FROM leads WHERE ${inRange('created_at')} GROUP BY stage`).all();
  const lostReasons = db.prepare(`SELECT lost_reason reason, COUNT(*) n FROM leads WHERE stage='lost' AND lost_reason != '' AND ${inRange('updated_at')} GROUP BY lost_reason ORDER BY n DESC LIMIT 8`).all();
  const resv = db.prepare(`SELECT currency, COUNT(*) n, COALESCE(SUM(total),0) total, COALESCE(SUM(paid),0) paid, COALESCE(SUM(rooms * (julianday(checkout) - julianday(checkin))),0) room_nights
                           FROM reservations WHERE status != 'cancelled' AND ${inRange('created_at')} GROUP BY currency`).all();
  const resvByType = db.prepare(`SELECT COALESCE(NULLIF(room_type,''),'(tip yok)') name, currency, COUNT(*) n, COALESCE(SUM(total),0) total FROM reservations WHERE status != 'cancelled' AND ${inRange('created_at')} GROUP BY name, currency ORDER BY total DESC`).all();
  const cancelled = db.prepare(`SELECT COUNT(*) n FROM reservations WHERE status = 'cancelled' AND ${inRange('updated_at')}`).get().n;
  const msgs = db.prepare(`SELECT direction, COUNT(*) n FROM chat_messages WHERE ${inRange('created_at')} GROUP BY direction`).all();
  const newChats = db.prepare(`SELECT COUNT(*) n FROM conversations WHERE ${inRange('created_at')}`).get().n;
  // İlk yanıt süresi: sohbetin ilk gelen mesajından sonraki ilk giden mesaja kadar (dakika)
  const rt = db.prepare(`
    SELECT AVG(mins) avg_min, COUNT(*) n FROM (
      SELECT (MIN(o.ts) - i.first_ts) / 60000.0 mins
      FROM (SELECT conversation_id, MIN(ts) first_ts FROM chat_messages WHERE direction='in' AND ${inRange('created_at')} GROUP BY conversation_id) i
      JOIN chat_messages o ON o.conversation_id = i.conversation_id AND o.direction='out' AND o.ts > i.first_ts
      GROUP BY i.conversation_id)`).get();
  const sent = db.prepare(`SELECT source, COUNT(*) n FROM messages WHERE status='sent' AND ${inRange('sent_at')} GROUP BY source`).all();
  const guests = db.prepare(`SELECT COUNT(*) n FROM guests WHERE ${inRange('created_at')}`).get().n;
  const byDay = db.prepare(`SELECT date(created_at) d, COUNT(*) n FROM leads WHERE ${inRange('created_at')} GROUP BY d ORDER BY d`).all();
  const byUser = db.prepare(`SELECT COALESCE(u.name, '—') name, COUNT(DISTINCT l.id) leads, SUM(CASE WHEN l.stage='confirmed' THEN 1 ELSE 0 END) confirmed
                             FROM leads l LEFT JOIN users u ON u.id = l.created_by WHERE ${inRange('l.created_at')} GROUP BY u.id ORDER BY leads DESC`).all();
  // Doluluk: önümüzdeki 30 gün
  const types = db.prepare(`SELECT id, name, count FROM room_types WHERE active=1`).all();
  const t0 = localToday(); const t30 = addDays(t0, 30);
  const booked = db.prepare(`SELECT room_type_id, SUM(rooms * (julianday(MIN(checkout, ?)) - julianday(MAX(checkin, ?)))) rn FROM reservations WHERE status IN ('confirmed','checked_in','option') AND checkin < ? AND checkout > ? GROUP BY room_type_id`).all(t30, t0, t30, t0);
  const totalRooms = types.reduce((a, t) => a + t.count, 0);
  const bookedRN = booked.reduce((a, b) => a + (b.rn || 0), 0);
  return {
    from, to, leads: { new: leadsNew, offers, confirmed: confirmed.n, confirmed_amount: confirmed.amount, lost, conversion: leadsNew ? Math.round(100 * confirmed.n / leadsNew) : null, bySource, byStage, lostReasons, byDay, byUser },
    reservations: { byCurrency: resv, byType: resvByType, cancelled },
    chats: { new: newChats, in: msgs.find((m) => m.direction === 'in')?.n || 0, out: msgs.find((m) => m.direction === 'out')?.n || 0, first_response_min: rt.avg_min != null ? Math.round(rt.avg_min) : null, responded: rt.n },
    messaging: { sent, guests },
    occupancy: { days: 30, total_rooms: totalRooms, booked_room_nights: Math.round(bookedRN), pct: totalRooms ? Math.round(100 * bookedRN / (totalRooms * 30)) : null },
  };
}

export function registerRoutes(app) {
  app.get('/api/reports/summary', (_req, res) => res.json(summary()));
  app.get('/api/reports', (req, res) => {
    const to = isDate(req.query.to) ? req.query.to : localToday();
    const from = isDate(req.query.from) ? req.query.from : addDays(to, -29);
    res.json(report(from, to));
  });
}
