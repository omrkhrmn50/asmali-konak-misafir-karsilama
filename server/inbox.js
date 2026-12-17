/**
 * Gelen Kutusu: WhatsApp sohbetlerini (gelen + giden) panelde tutar.
 *  - Gelen mesajlar ve telefondan yazılan yanıtlar whatsapp.js olaylarından kaydedilir
 *  - Kuyruktan giden her mesaj (karşılama, kampanya, hızlı/otomatik yanıt, sohbet) sohbete işlenir
 *  - Medya (fotoğraf, belge, ses) data/media altına indirilir
 */
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR, getSetting } from './db.js';
import * as wa from './whatsapp.js';
import { enqueueDirect, isBlocked } from './queue.js';
import { normalizePhone, isValidPhone } from './phone.js';
import { autoAssign } from './groups.js';

const MEDIA_DIR = path.join(DATA_DIR, 'media');
fs.mkdirSync(MEDIA_DIR, { recursive: true });
const MAX_MEDIA = 20 * 1024 * 1024;

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4',
  'audio/ogg; codecs=opus': 'ogg', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' };

const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
const tsLocal = (ms) => new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');

export function getConversation(id) {
  return db.prepare(`SELECT c.*, l.stage AS lead_stage FROM conversations c LEFT JOIN leads l ON l.id = c.lead_id WHERE c.id = ?`).get(id);
}

/** Numara için sohbet kaydı bulur/oluşturur; son mesaj bilgisini günceller. */
export function upsertConversation(phone, { name = '', body = '', dir = '', ts = Date.now(), unreadInc = 0, reopen = false } = {}) {
  let c = db.prepare('SELECT * FROM conversations WHERE phone = ?').get(phone);
  const at = tsLocal(ts);
  if (!c) {
    const guest = db.prepare('SELECT first_name, last_name FROM guests WHERE phone = ? ORDER BY id DESC LIMIT 1').get(phone);
    const gName = guest ? `${guest.first_name} ${guest.last_name}`.trim() : '';
    db.prepare(`INSERT INTO conversations(phone, name, unread, last_at, last_body, last_dir) VALUES(?, ?, ?, ?, ?, ?)`)
      .run(phone, name || gName, unreadInc, at, body.slice(0, 200), dir);
    c = db.prepare('SELECT * FROM conversations WHERE phone = ?').get(phone);
  } else {
    const newer = !c.last_at || at >= c.last_at;
    db.prepare(`UPDATE conversations SET
        name = CASE WHEN name = '' THEN ? ELSE name END,
        unread = unread + ?,
        last_at = CASE WHEN ? THEN ? ELSE last_at END,
        last_body = CASE WHEN ? THEN ? ELSE last_body END,
        last_dir = CASE WHEN ? THEN ? ELSE last_dir END,
        status = CASE WHEN ? THEN 'open' ELSE status END
      WHERE id = ?`)
      .run(name, unreadInc, newer ? 1 : 0, at, newer ? 1 : 0, body.slice(0, 200), newer ? 1 : 0, dir, reopen ? 1 : 0, c.id);
    c = db.prepare('SELECT * FROM conversations WHERE id = ?').get(c.id);
  }
  return c;
}

function emit(conv, extra = {}) {
  wa.events.emit('chat', { conversation_id: conv.id, phone: conv.phone, unread_total: unreadTotal(), ...extra });
}
export function unreadTotal() {
  return db.prepare(`SELECT COALESCE(SUM(unread), 0) n FROM conversations WHERE status = 'open'`).get().n;
}

/** Medyayı indirip dosyaya yazar; { media_file, media_name } döner. */
async function saveMedia(msgRec, waId) {
  if (!msgRec.hasMedia || !msgRec.msg) return { media_file: '', media_name: '' };
  const m = await wa.downloadMedia(msgRec.msg);
  if (!m?.data) return { media_file: '', media_name: '' };
  const buf = Buffer.from(m.data, 'base64');
  if (buf.length > MAX_MEDIA) return { media_file: '', media_name: m.filename || '' };
  const ext = EXT[m.mimetype] || (m.filename && path.extname(m.filename).slice(1)) || (m.mimetype || '').split('/')[1]?.split(';')[0] || 'bin';
  const file = `${String(waId || Date.now()).replace(/[^A-Za-z0-9_.-]/g, '_')}.${ext}`;
  fs.writeFileSync(path.join(MEDIA_DIR, file), buf);
  return { media_file: file, media_name: m.filename || '' };
}

function mediaLabel(rec) {
  return { image: '📷 Fotoğraf', video: '🎥 Video', audio: '🎤 Sesli mesaj', document: '📎 Belge', sticker: '🙂 Çıkartma' }[rec.mediaType] || '';
}

/** Gelen mesaj (müşteriden) */
export async function recordInbound(rec) {
  if (!rec.phone) return;
  if (rec.waId && db.prepare('SELECT 1 FROM chat_messages WHERE wa_id = ?').get(rec.waId)) return;
  const media = await saveMedia(rec, rec.waId);
  const body = rec.body || mediaLabel(rec) || (rec.type !== 'chat' ? `[${rec.type}]` : '');
  const conv = upsertConversation(rec.phone, { name: rec.name, body, dir: 'in', ts: rec.ts, unreadInc: 1, reopen: true });
  db.prepare(`INSERT OR IGNORE INTO chat_messages(conversation_id, phone, direction, body, media_type, media_file, media_name, wa_id, source, status, ts)
              VALUES(?, ?, 'in', ?, ?, ?, ?, ?, '', 'received', ?)`)
    .run(conv.id, rec.phone, rec.body || '', rec.mediaType || '', media.media_file, media.media_name, rec.waId, rec.ts);
  try { autoAssign(conv.id, rec.body || ''); } catch (e) { console.warn('[groups]', e.message); }
  emit(conv, { direction: 'in', body, name: conv.name });
}

/** Telefondan / WhatsApp Web'den elle gönderilen mesaj (message_create, fromMe) */
export async function recordOutboundFromPhone(rec) {
  if (!rec.phone) return;
  if (rec.waId && db.prepare('SELECT 1 FROM chat_messages WHERE wa_id = ?').get(rec.waId)) return;
  // Panelden kuyruğa alınmış ve henüz wa_id'si yazılmamış aynı metin varsa onunla eşleştir
  const pending = db.prepare(`SELECT id FROM chat_messages WHERE phone = ? AND direction = 'out' AND wa_id IS NULL AND body = ? AND ts > ? ORDER BY id DESC LIMIT 1`)
    .get(rec.phone, rec.body || '', Date.now() - 10 * 60 * 1000);
  if (pending) { db.prepare(`UPDATE chat_messages SET wa_id = ?, status = 'sent' WHERE id = ?`).run(rec.waId, pending.id); return; }
  const media = await saveMedia(rec, rec.waId);
  const body = rec.body || mediaLabel(rec);
  const conv = upsertConversation(rec.phone, { body, dir: 'out', ts: rec.ts });
  db.prepare(`INSERT OR IGNORE INTO chat_messages(conversation_id, phone, direction, body, media_type, media_file, media_name, wa_id, source, status, ts)
              VALUES(?, ?, 'out', ?, ?, ?, ?, ?, 'phone', 'sent', ?)`)
    .run(conv.id, rec.phone, rec.body || '', rec.mediaType || '', media.media_file, media.media_name, rec.waId, rec.ts);
  emit(conv, { direction: 'out' });
}

/** Kuyruktan başarıyla gönderilen mesaj */
export function recordQueueSent(m) {
  const conv = upsertConversation(m.phone, { body: m.body, dir: 'out', ts: Date.now() });
  const own = db.prepare(`SELECT id FROM chat_messages WHERE queue_id = ?`).get(m.id);
  if (own) {
    db.prepare(`UPDATE chat_messages SET status = 'sent', wa_id = COALESCE(?, wa_id), error = NULL, ts = ? WHERE id = ?`).run(m.waId, Date.now(), own.id);
  } else if (m.waId && db.prepare('SELECT 1 FROM chat_messages WHERE wa_id = ?').get(m.waId)) {
    db.prepare(`UPDATE chat_messages SET queue_id = ?, source = ?, status = 'sent' WHERE wa_id = ?`).run(m.id, m.source || '', m.waId);
  } else {
    db.prepare(`INSERT OR IGNORE INTO chat_messages(conversation_id, phone, direction, body, wa_id, queue_id, source, status, ts)
                VALUES(?, ?, 'out', ?, ?, ?, ?, 'sent', ?)`).run(conv.id, m.phone, m.body, m.waId, m.id, m.source || '', Date.now());
  }
  emit(conv, { direction: 'out', queue_id: m.id, status: 'sent' });
}
export function recordQueueFailed(m) {
  const own = db.prepare(`SELECT id, conversation_id FROM chat_messages WHERE queue_id = ?`).get(m.id);
  if (!own) return;
  db.prepare(`UPDATE chat_messages SET status = 'failed', error = ? WHERE id = ?`).run(m.error || 'Gönderilemedi', own.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(own.conversation_id);
  if (conv) emit(conv, { direction: 'out', queue_id: m.id, status: 'failed', error: m.error });
}

/** Panelden yazılan mesaj: kuyruğa (öncelikli) alınır, sohbette "bekliyor" görünür. */
export function sendFromPanel(conv, body, source = 'chat', userId = null) {
  const text = String(body || '').trim();
  if (!text) throw new Error('Mesaj boş olamaz');
  if (isBlocked(conv.phone)) throw new Error('Bu numara engel listesinde');
  const r = db.prepare('INSERT INTO messages(guest_id, phone, step_index, body, scheduled_at, source) VALUES(NULL, ?, 0, ?, ?, ?)')
    .run(conv.phone, text, Date.now(), source);
  const ts = Date.now();
  db.prepare(`INSERT INTO chat_messages(conversation_id, phone, direction, body, queue_id, source, status, ts, user_id) VALUES(?, ?, 'out', ?, ?, ?, 'pending', ?, ?)`)
    .run(conv.id, conv.phone, text, r.lastInsertRowid, source, ts, userId || null);
  upsertConversation(conv.phone, { body: text, dir: 'out', ts });
  wa.events.emit('message', { status: 'queued' });
  emit(conv, { direction: 'out', status: 'pending' });
  return db.prepare('SELECT * FROM chat_messages WHERE queue_id = ?').get(r.lastInsertRowid);
}

/** WhatsApp'tan geçmişi çekip eksik mesajları ekler. */
export async function importHistory(conv, limit = 60) {
  const list = await wa.fetchHistory(conv.phone, limit);
  let added = 0;
  const ins = db.prepare(`INSERT OR IGNORE INTO chat_messages(conversation_id, phone, direction, body, media_type, wa_id, source, status, ts)
                          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const m of list) {
    if (!m.waId) continue;
    const r = ins.run(conv.id, conv.phone, m.fromMe ? 'out' : 'in', m.body || mediaLabel(m), m.mediaType || '', m.waId, m.fromMe ? 'phone' : '', m.fromMe ? 'sent' : 'received', m.ts);
    added += r.changes;
    if (!conv.name && m.name && !m.fromMe) db.prepare(`UPDATE conversations SET name = ? WHERE id = ? AND name = ''`).run(m.name, conv.id);
  }
  const last = db.prepare(`SELECT body, direction, ts FROM chat_messages WHERE conversation_id = ? ORDER BY ts DESC, id DESC LIMIT 1`).get(conv.id);
  if (last) db.prepare(`UPDATE conversations SET last_at = ?, last_body = ?, last_dir = ? WHERE id = ?`).run(tsLocal(last.ts), last.body.slice(0, 200), last.direction, conv.id);
  return added;
}

/** Son sohbetleri WhatsApp'tan alıp gelen kutusuna ekler (ilk kurulum / eşitle). */
export async function syncRecentChats(limit = 40) {
  const chats = await wa.recentChats(limit);
  let added = 0;
  for (const c of chats) {
    const exists = db.prepare('SELECT id FROM conversations WHERE phone = ?').get(c.phone);
    if (!exists) {
      upsertConversation(c.phone, { name: c.name, body: c.lastBody || (c.lastType !== 'chat' ? `[${c.lastType}]` : ''), dir: c.lastFromMe ? 'out' : 'in', ts: c.lastTs || Date.now(), unreadInc: c.unread });
      added++;
    }
  }
  if (added) wa.events.emit('chat', { synced: added, unread_total: unreadTotal() });
  return added;
}

/**
 * Panel kapalıyken ya da WhatsApp bağlantısı koptuğunda telefondan yazılan / gelen mesajlar kaçabilir.
 * Son günlerde hareketi olan sohbetlerin geçmişi WhatsApp'tan çekilip eksikler eklenir (rapor ve yanıt süreleri doğru kalsın).
 */
let backfilling = false;
export async function backfillRecent(days = 14, limit = 60) {
  if (backfilling || !wa.isReady()) return 0;
  backfilling = true;
  let added = 0;
  try {
    const since = Date.now() - days * 86400e3;
    const convs = db.prepare(`SELECT c.* FROM conversations c WHERE EXISTS (SELECT 1 FROM chat_messages m WHERE m.conversation_id = c.id AND m.ts >= ?) ORDER BY c.last_at DESC`).all(since);
    for (const c of convs) {
      if (!wa.isReady()) break;
      try { added += await importHistory(c, limit); } catch {}
      await new Promise((r) => setTimeout(r, 300));
    }
    if (added) { console.log('[inbox] geçmiş eşitleme:', added, 'eksik mesaj eklendi'); wa.events.emit('chat', { history: added, unread_total: unreadTotal() }); }
  } finally { backfilling = false; }
  return added;
}

let synced = false;
export function startInbox() {
  // Her yeniden bağlanmada ve 30 dakikada bir eksik mesajları tamamla
  wa.events.on('state', (s) => { if (s.status === 'ready') setTimeout(() => backfillRecent(14).catch((e) => console.warn('[inbox] geçmiş eşitleme:', e.message)), 30000); });
  setInterval(() => backfillRecent(3).catch(() => {}), 30 * 60 * 1000);
  wa.events.on('inbound', (rec) => recordInbound(rec).catch((e) => console.error('[inbox] gelen', e.message)));
  wa.events.on('outbound', (rec) => recordOutboundFromPhone(rec).catch((e) => console.error('[inbox] giden', e.message)));
  wa.events.on('queue:sent', (m) => { try { recordQueueSent(m); } catch (e) { console.error('[inbox] kuyruk', e.message); } });
  wa.events.on('queue:failed', (m) => { try { recordQueueFailed(m); } catch {} });
  wa.events.on('state', (s) => {
    if (s.status === 'ready' && !synced && getSetting('inbox_sync_on_start') !== '0') {
      synced = true;
      setTimeout(() => syncRecentChats(40).then((n) => n && console.log('[inbox]', n, 'sohbet eşitlendi')).catch((e) => console.warn('[inbox] eşitleme:', e.message)), 8000);
    }
  });
}

// ---------- API ----------
export function registerRoutes(app) {
  const listSql = `SELECT c.*, l.stage AS lead_stage, l.checkin AS lead_checkin, l.checkout AS lead_checkout,
    (SELECT GROUP_CONCAT(group_id) FROM conversation_groups cg WHERE cg.conversation_id = c.id) AS group_ids FROM conversations c LEFT JOIN leads l ON l.id = c.lead_id`;
  app.get('/api/conversations', (req, res) => {
    const status = String(req.query.status || 'open');
    const q = String(req.query.q || '').trim();
    const groupId = Number(req.query.group_id) || 0;
    const where = [];
    const args = [];
    if (status !== 'all' && !groupId) { where.push('c.status = ?'); args.push(status); }
    if (groupId) { where.push('c.id IN (SELECT conversation_id FROM conversation_groups WHERE group_id = ?)'); args.push(groupId); }
    if (q) { where.push('(c.name LIKE ? OR c.phone LIKE ? OR c.last_body LIKE ?)'); args.push(`%${q}%`, `%${q.replace(/\D/g, '') || q}%`, `%${q}%`); }
    const rows = db.prepare(`${listSql} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.unread DESC, c.last_at DESC LIMIT 300`).all(...args);
    res.json({ rows, unread_total: unreadTotal(), open: db.prepare(`SELECT COUNT(*) n FROM conversations WHERE status='open'`).get().n });
  });

  app.post('/api/conversations/start', (req, res) => {
    try {
      const phone = normalizePhone(req.body.phone, req.body.country_code);
      if (!isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin');
      const conv = upsertConversation(phone, { name: String(req.body.name || '').trim(), reopen: true });
      res.json(getConversation(conv.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.get('/api/conversations/:id', (req, res) => {
    const conv = getConversation(req.params.id);
    if (!conv) return res.status(404).json({ error: 'Sohbet bulunamadı' });
    const messages = db.prepare(`SELECT * FROM chat_messages WHERE conversation_id = ? ORDER BY ts ASC, id ASC LIMIT 500`).all(conv.id);
    const guest = db.prepare(`SELECT id, first_name, last_name, room, checkin, checkout FROM guests WHERE phone = ? ORDER BY id DESC LIMIT 1`).get(conv.phone);
    const blocked = isBlocked(conv.phone);
    const groups = db.prepare(`SELECT g.id, g.name, g.color, cg.source FROM conversation_groups cg JOIN chat_groups g ON g.id = cg.group_id WHERE cg.conversation_id = ? ORDER BY g.name`).all(conv.id);
    res.json({ ...conv, messages, guest: guest || null, blocked, groups });
  });

  app.post('/api/conversations/:id/read', (req, res) => {
    db.prepare(`UPDATE conversations SET unread = 0 WHERE id = ?`).run(req.params.id);
    wa.events.emit('chat', { conversation_id: Number(req.params.id), read: true, unread_total: unreadTotal() });
    res.json({ ok: true });
  });

  app.post('/api/conversations/:id/send', (req, res) => {
    try {
      const conv = getConversation(req.params.id);
      if (!conv) throw new Error('Sohbet bulunamadı');
      let body = String(req.body.body || '');
      if (req.body.template_id) {
        const t = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.body.template_id);
        if (!t) throw new Error('Şablon bulunamadı');
        body = JSON.parse(t.steps).map((s) => s.body).join('\n\n');
      }
      body = body.replace(/\{\{\s*otel\s*\}\}/g, getSetting('hotel_name'));
      res.json(sendFromPanel(conv, body, 'chat', req.user?.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.put('/api/conversations/:id', (req, res) => {
    const b = req.body || {};
    db.prepare(`UPDATE conversations SET name = COALESCE(?, name), note = COALESCE(?, note), assigned_to = COALESCE(?, assigned_to) WHERE id = ?`)
      .run(b.name != null ? String(b.name).trim() : null, b.note != null ? String(b.note) : null, b.assigned_to !== undefined ? (b.assigned_to || null) : null, req.params.id);
    res.json(getConversation(req.params.id));
  });

  app.post('/api/conversations/:id/close', (req, res) => {
    db.prepare(`UPDATE conversations SET status = 'closed', unread = 0 WHERE id = ?`).run(req.params.id);
    wa.events.emit('chat', { conversation_id: Number(req.params.id), unread_total: unreadTotal() });
    res.json({ ok: true });
  });
  app.post('/api/conversations/:id/reopen', (req, res) => {
    db.prepare(`UPDATE conversations SET status = 'open' WHERE id = ?`).run(req.params.id);
    res.json({ ok: true });
  });
  app.delete('/api/conversations/:id', (req, res) => {
    db.prepare(`DELETE FROM conversations WHERE id = ?`).run(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/conversations/:id/history', async (req, res) => {
    try {
      const conv = getConversation(req.params.id);
      if (!conv) throw new Error('Sohbet bulunamadı');
      const added = await importHistory(conv, Math.min(200, Number(req.body?.limit) || 60));
      wa.events.emit('chat', { conversation_id: conv.id, history: added, unread_total: unreadTotal() });
      res.json({ ok: true, added });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/conversations/sync', async (req, res) => {
    try { res.json({ ok: true, added: await syncRecentChats(Math.min(200, Number(req.body?.limit) || 60)) }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.get('/api/media/:file', (req, res) => {
    const file = path.basename(String(req.params.file));
    const p = path.join(MEDIA_DIR, file);
    if (!fs.existsSync(p)) return res.status(404).end();
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(p);
  });
}
