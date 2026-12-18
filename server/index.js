import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import crypto from 'node:crypto';
import { db, ROOT, HOTEL, getSetting, setSetting, getAllSettings } from './db.js';
import * as wa from './whatsapp.js';
import { enqueueGuest, enqueueDirect, enqueueReply, renderTemplate, startWorker, scheduleCampaign, refreshCampaignStatus } from './queue.js';
import { normalizePhone, isValidPhone, COUNTRIES } from './phone.js';
import * as inbox from './inbox.js';
import * as leads from './leads.js';
import * as rooms from './rooms.js';
import * as users from './users.js';
import * as reports from './reports.js';
import * as chatReport from './chatreport.js';
import * as reportPrint from './reportprint.js';
import * as weeklyMail from './weeklymail.js';
import * as ai from './ai.js';
import * as elektraweb from './elektraweb.js';
import * as groups from './groups.js';
import * as mice from './mice.js';
import * as httpsSrv from './https.js';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// ---------- Basit oturum (imzalı çerez) ----------
const COOKIE = 'konak_session';
function sign(value) {
  return crypto.createHmac('sha256', getSetting('session_secret')).update(value).digest('hex');
}
function makeToken(userId) {
  const payload = `${userId}.${Date.now()}.${crypto.randomBytes(8).toString('hex')}`;
  return `${payload}.${sign(payload)}`;
}
/** Geçerliyse kullanıcı kaydını döner (eski, kullanıcı kimliği olmayan çerezler admin sayılır). */
function verifyToken(token) {
  if (!token) return null;
  const i = token.lastIndexOf('.');
  if (i < 0) return null;
  const payload = token.slice(0, i), sig = token.slice(i + 1);
  const expected = sign(payload);
  if (!(sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))) return null;
  const parts = payload.split('.');
  const uid = parts.length === 3 ? Number(parts[0]) : null;
  const u = uid ? users.findUser(uid) : db.prepare(`SELECT id, username, name, role, active FROM users WHERE username = 'admin'`).get();
  return u && u.active ? u : null;
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const [k, ...v] = p.trim().split('=');
    if (k) out[k] = decodeURIComponent(v.join('='));
  });
  return out;
}
function auth(req, res, next) {
  const u = verifyToken(parseCookies(req)[COOKIE]);
  if (!u) return res.status(401).json({ error: 'Oturum gerekli' });
  if (!users.allowed(u, req.method, req.path.startsWith('/api') ? req.path : '/api' + req.path)) return res.status(403).json({ error: 'Bu işlem için yetkiniz yok' });
  req.user = u;
  next();
}

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = typeof password === 'string' ? users.authenticate(username, password) : null;
  if (!u) return res.status(401).json({ error: username ? 'Kullanıcı adı veya şifre hatalı' : 'Şifre hatalı' });
  res.setHeader('Set-Cookie', `${COOKIE}=${makeToken(u.id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`);
  res.json({ ok: true, user: u });
});
app.post('/api/logout', (_req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Max-Age=0`);
  res.json({ ok: true });
});
httpsSrv.registerPublicRoutes(app);
app.get('/api/me', (req, res) => {
  const u = verifyToken(parseCookies(req)[COOKIE]);
  res.json({ authenticated: !!u, user: u ? { id: u.id, username: u.username, name: u.name, role: u.role } : null, hotel_name: getSetting('hotel_name'), hotel_id: HOTEL.id, emoji: HOTEL.emoji, logo: HOTEL.logo || null,
    https: httpsSrv.state.enabled ? { port: httpsSrv.state.port } : null });
});

// Şifresiz sağlık ucu: yalnızca durum ve sürüm (izleme için)
let APP_VERSION = 'dev';
try { APP_VERSION = require('node:child_process').execSync('git rev-parse --short HEAD', { cwd: ROOT, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hotel: HOTEL.id, version: APP_VERSION, whatsapp: wa.state.status, ready: wa.state.status === 'ready',
             uptime_sec: Math.round(process.uptime()), pending: stats().pending, unread: inbox.unreadTotal(),
             // izleme için kişisel veri içermeyen tanılama: son gelen mesaj zamanı ve son otomatik yanıt kararı
             last_inbound_at: db.prepare(`SELECT MAX(created_at) t FROM chat_messages WHERE direction = 'in'`).get().t,
             auto_reply: (() => { try { const l = JSON.parse(getSetting('auto_reply_last') || ''); return { at: l.at, decision: l.decision, reason: l.reason }; } catch { return null; } })(),
             auto_reply_on: getSetting('auto_reply') === '1', wa_events: wa.state.counters, wa_ready_via: wa.state.readyVia || null });
});

app.use('/api', auth);
users.registerRoutes(app);
reports.registerRoutes(app);
reportPrint.registerRoutes(app);
weeklyMail.registerRoutes(app);
chatReport.registerRoutes(app);
ai.registerRoutes(app);
elektraweb.registerRoutes(app);
groups.registerRoutes(app);
mice.registerRoutes(app);
inbox.registerRoutes(app);
leads.registerRoutes(app);
rooms.registerRoutes(app);
rooms.seedRoomTypes();
users.seedAdmin();

// ---------- Yardımcılar ----------
const stats = () => ({
  guests_total: db.prepare('SELECT COUNT(*) c FROM guests').get().c,
  guests_today: db.prepare(`SELECT COUNT(*) c FROM guests WHERE date(created_at) = date('now','localtime')`).get().c,
  sent_today: db.prepare(`SELECT COUNT(*) c FROM messages WHERE status='sent' AND date(sent_at) = date('now','localtime')`).get().c,
  pending: db.prepare(`SELECT COUNT(*) c FROM messages WHERE status IN ('pending','sending')`).get().c,
  campaigns_active: db.prepare(`SELECT COUNT(*) c FROM campaigns WHERE status='active'`).get().c,
  failed: db.prepare(`SELECT COUNT(*) c FROM messages WHERE status='failed'`).get().c,
});

// ---------- Durum & canlı akış ----------
app.get('/api/state', (_req, res) => res.json({ whatsapp: wa.state, stats: stats() }));

app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  send('state', { whatsapp: wa.state, stats: stats() });
  const onState = (s) => send('state', { whatsapp: s, stats: stats() });
  const onMsg = (m) => send('message', { ...m, stats: stats() });
  const onChat = (d) => send('chat', d);
  const onLead = (d) => send('lead', d);
  wa.events.on('state', onState);
  wa.events.on('message', onMsg);
  wa.events.on('chat', onChat);
  wa.events.on('lead', onLead);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => {
    clearInterval(ping);
    wa.events.off('state', onState);
    wa.events.off('message', onMsg);
    wa.events.off('chat', onChat);
    wa.events.off('lead', onLead);
  });
});

app.post('/api/whatsapp/logout', async (_req, res) => { await wa.logout(); res.json({ ok: true }); });
app.post('/api/whatsapp/restart', async (_req, res) => { wa.restart(); res.json({ ok: true }); });
app.get('/api/whatsapp/diagnostics', async (_req, res) => res.json(await wa.diagnostics()));
app.post('/api/whatsapp/screenshot', async (_req, res) => {
  try { res.json(await wa.screenshot()); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get('/api/whatsapp/screenshot.png', (_req, res) => {
  if (!fs.existsSync(wa.SCREENSHOT_PATH)) return res.status(404).end();
  res.setHeader('Cache-Control', 'no-store'); res.sendFile(wa.SCREENSHOT_PATH);
});

// ---------- Şablonlar ----------
const parseTpl = (t) => ({ ...t, steps: JSON.parse(t.steps), is_default: !!t.is_default });
app.get('/api/templates', (req, res) => {
  const kind = String(req.query.kind || '');
  const rows = kind
    ? db.prepare('SELECT * FROM templates WHERE kind = ? ORDER BY is_default DESC, name').all(kind)
    : db.prepare(`SELECT * FROM templates WHERE kind != 'adhoc' ORDER BY CASE kind WHEN 'welcome' THEN 0 WHEN 'campaign' THEN 1 ELSE 2 END, is_default DESC, id`).all();
  res.json(rows.map(parseTpl));
});
const cleanKind = (k) => (['campaign', 'reply'].includes(k) ? k : 'welcome');
function validateSteps(steps) {
  if (!Array.isArray(steps) || steps.length === 0) throw new Error('En az bir mesaj adımı gerekli');
  return steps.map((s) => ({
    body: String(s.body || '').trim(),
    delay: s.delay === '' || s.delay == null ? null : Math.max(0, Number(s.delay) || 0),
  })).filter((s) => s.body);
}
app.post('/api/templates', (req, res) => {
  try {
    const { name, steps, is_default, kind } = req.body;
    if (!name?.trim()) throw new Error('Şablon adı gerekli');
    const clean = validateSteps(steps);
    const k = cleanKind(kind);
    const def = k === 'welcome' && is_default ? 1 : 0;
    if (def) db.prepare('UPDATE templates SET is_default = 0').run();
    const r = db.prepare('INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, ?, ?)')
      .run(name.trim(), JSON.stringify(clean), def, k);
    res.json(parseTpl(db.prepare('SELECT * FROM templates WHERE id = ?').get(r.lastInsertRowid)));
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.put('/api/templates/:id', (req, res) => {
  try {
    const { name, steps, is_default, kind } = req.body;
    if (!name?.trim()) throw new Error('Şablon adı gerekli');
    const clean = validateSteps(steps);
    const k = cleanKind(kind);
    const def = k === 'welcome' && is_default ? 1 : 0;
    if (def) db.prepare('UPDATE templates SET is_default = 0').run();
    db.prepare(`UPDATE templates SET name=?, steps=?, is_default=?, kind=?, updated_at=datetime('now','localtime') WHERE id=?`)
      .run(name.trim(), JSON.stringify(clean), def, k, req.params.id);
    res.json(parseTpl(db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id)));
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete('/api/templates/:id', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) c FROM templates').get().c;
  if (count <= 1) return res.status(400).json({ error: 'Son şablon silinemez' });
  const t = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM templates WHERE id = ?').run(req.params.id);
  if (t?.is_default) db.prepare(`UPDATE templates SET is_default = 1 WHERE id = (SELECT MIN(id) FROM templates WHERE kind='welcome')`).run();
  res.json({ ok: true });
});
app.post('/api/templates/preview', (req, res) => {
  const { steps, guest } = req.body;
  const g = { first_name: 'Ömer', last_name: 'Kahraman', title: 'Bey', room: '204', checkin: '2026-11-16', checkout: '2026-11-19', ...guest };
  res.json({ steps: (steps || []).map((s) => renderTemplate(String(s.body || ''), g)) });
});

// ---------- Misafirler ----------
const guestWithStatus = `
  SELECT g.*,
    (SELECT COUNT(*) FROM messages m WHERE m.guest_id = g.id) AS total_msgs,
    (SELECT COUNT(*) FROM messages m WHERE m.guest_id = g.id AND m.status='sent') AS sent_msgs,
    (SELECT COUNT(*) FROM messages m WHERE m.guest_id = g.id AND m.status='failed') AS failed_msgs,
    (SELECT COUNT(*) FROM messages m WHERE m.guest_id = g.id AND m.status IN ('pending','sending')) AS pending_msgs,
    (SELECT error FROM messages m WHERE m.guest_id = g.id AND m.status='failed' ORDER BY id DESC LIMIT 1) AS last_error,
    t.name AS template_name
  FROM guests g LEFT JOIN templates t ON t.id = g.template_id`;

app.get('/api/guests', (req, res) => {
  const q = String(req.query.q || '').trim();
  const limit = Math.min(500, Number(req.query.limit) || 200);
  const rows = q
    ? db.prepare(`${guestWithStatus} WHERE g.first_name LIKE ? OR g.last_name LIKE ? OR g.phone LIKE ? OR g.room LIKE ?
                  ORDER BY g.id DESC LIMIT ?`).all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, limit)
    : db.prepare(`${guestWithStatus} ORDER BY g.id DESC LIMIT ?`).all(limit);
  res.json(rows);
});

app.post('/api/guests', (req, res) => {
  try {
    const b = req.body || {};
    const first_name = String(b.first_name || '').trim();
    if (!first_name) throw new Error('Misafir adı gerekli');
    const phone = normalizePhone(b.phone, b.country_code);
    if (!isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin');
    const template = b.template_id
      ? db.prepare('SELECT * FROM templates WHERE id = ?').get(b.template_id)
      : db.prepare(`SELECT * FROM templates WHERE kind='welcome' ORDER BY is_default DESC, id LIMIT 1`).get();
    if (!template) throw new Error('Şablon bulunamadı');

    const r = db.prepare(`INSERT INTO guests(first_name, last_name, title, phone, phone_raw, room, checkin, checkout, note, template_id)
                          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(first_name, String(b.last_name || '').trim(), String(b.title ?? 'Bey'), phone, String(b.phone || ''),
           String(b.room || '').trim(), String(b.checkin || ''), String(b.checkout || ''), String(b.note || '').trim(), template.id);
    const guest = db.prepare('SELECT * FROM guests WHERE id = ?').get(r.lastInsertRowid);
    if (b.send !== false) enqueueGuest(guest, template);
    wa.events.emit('message', { guest_id: guest.id, status: 'queued' });
    res.json(db.prepare(`${guestWithStatus} WHERE g.id = ?`).get(guest.id));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/guests/:id/resend', (req, res) => {
  const guest = db.prepare('SELECT * FROM guests WHERE id = ?').get(req.params.id);
  if (!guest) return res.status(404).json({ error: 'Misafir bulunamadı' });
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(guest.template_id)
    || db.prepare('SELECT * FROM templates ORDER BY is_default DESC, id LIMIT 1').get();
  db.prepare(`UPDATE messages SET status='cancelled' WHERE guest_id = ? AND status IN ('pending','failed')`).run(guest.id);
  enqueueGuest(guest, template);
  wa.events.emit('message', { guest_id: guest.id, status: 'queued' });
  res.json(db.prepare(`${guestWithStatus} WHERE g.id = ?`).get(guest.id));
});

app.delete('/api/guests/:id', (req, res) => {
  db.prepare('DELETE FROM guests WHERE id = ?').run(req.params.id);
  wa.events.emit('message', { status: 'deleted' });
  res.json({ ok: true });
});

// ---------- Mesaj geçmişi ----------
app.get('/api/messages', (req, res) => {
  const limit = Math.min(1000, Number(req.query.limit) || 300);
  const status = String(req.query.status || '');
  const base = `SELECT m.*, COALESCE(g.first_name, r.first_name) AS first_name, COALESCE(g.last_name, r.last_name) AS last_name,
                       COALESCE(g.title, r.title) AS title, g.room, c.name AS campaign_name
                FROM messages m LEFT JOIN guests g ON g.id = m.guest_id
                LEFT JOIN campaign_recipients r ON r.id = m.recipient_id
                LEFT JOIN campaigns c ON c.id = m.campaign_id`;
  const rows = status
    ? db.prepare(`${base} WHERE m.status = ? ORDER BY m.id DESC LIMIT ?`).all(status, limit)
    : db.prepare(`${base} ORDER BY m.id DESC LIMIT ?`).all(limit);
  res.json(rows);
});
app.post('/api/messages/test', (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone, req.body.country_code);
    if (!isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin');
    const body = String(req.body.body || '').trim();
    if (!body) throw new Error('Mesaj boş olamaz');
    enqueueDirect(phone, body, 'test');
    wa.events.emit('message', { status: 'queued' });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
// Hızlı yanıt: şablonu bir numaraya doğrudan gönder
app.post('/api/templates/:id/send', (req, res) => {
  try {
    const t = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
    if (!t) throw new Error('Şablon bulunamadı');
    const phone = normalizePhone(req.body.phone, req.body.country_code);
    if (!isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin');
    if (db.prepare('SELECT 1 FROM blocklist WHERE phone = ?').get(phone)) throw new Error('Bu numara engel listesinde');
    const count = enqueueReply(phone, t, 'reply');
    wa.events.emit('message', { status: 'queued' });
    res.json({ ok: true, count, phone });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/messages/:id/cancel', (req, res) => {
  db.prepare(`UPDATE messages SET status='cancelled' WHERE id = ? AND status IN ('pending','paused')`).run(req.params.id);
  wa.events.emit('message', { id: Number(req.params.id), status: 'cancelled' });
  res.json({ ok: true });
});

// ---------- Toplu gönderim (kampanya) ----------
const TITLE_RE = /^(bey|hanım|hanim|bay|bayan|mr|mrs|ms)$/i;
const normTitle = (t) => {
  const x = String(t || '').trim().toLowerCase();
  if (['bey', 'bay', 'mr'].includes(x)) return 'Bey';
  if (['hanım', 'hanim', 'bayan', 'mrs', 'ms'].includes(x)) return 'Hanım';
  return '';
};
const cap = (w) => (w ? w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR') : '');

/** Excel'den yapıştırılmış / CSV satırlarını {ad, soyad, hitap, telefon} yapısına çevirir. */
function parseRecipients(text, defaultTitle = '', defaultCc = '') {
  const rows = [];
  const seen = new Set();
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, idx) => {
    let cells = line.split(/\t|;|,(?=\s*[^\d\s])|,(?=\s*\+?\d)/).map((c) => c.replace(/^"|"$/g, '').trim()).filter(Boolean);
    if (cells.length === 1) {
      // "Ömer Kahraman 0532 123 45 67" gibi tek hücre
      const m = line.match(/(\+?[\d][\d\s().-]{8,}\d)/);
      if (m) cells = [line.replace(m[1], '').trim(), m[1]].filter(Boolean);
    }
    let phoneCell = '', title = '', nameCells = [];
    for (const c of cells) {
      const digits = c.replace(/\D/g, '');
      if (!phoneCell && digits.length >= 10 && digits.length <= 15 && digits.length >= c.replace(/[\s().+-]/g, '').length - 1) phoneCell = c;
      else if (TITLE_RE.test(c)) title = normTitle(c);
      else nameCells.push(c);
    }
    if (!phoneCell) {
      if (idx === 0) return; // büyük ihtimalle başlık satırı
      rows.push({ line, first_name: nameCells.join(' '), last_name: '', title: '', phone: '', valid: false, error: 'Telefon bulunamadı' });
      return;
    }
    const phone = normalizePhone(phoneCell, defaultCc);
    let name = nameCells.join(' ').replace(/\s+/g, ' ').trim();
    // "Kahraman, Ömer" biçimi
    if (/,/.test(name)) name = name.split(',').reverse().map((x) => x.trim()).join(' ');
    const parts = name.split(' ').filter(Boolean).map(cap);
    const first_name = parts.slice(0, -1).join(' ') || parts[0] || '';
    const last_name = parts.length > 1 ? parts[parts.length - 1] : '';
    const row = { line, first_name, last_name, title: title || defaultTitle, phone, valid: true, error: '' };
    if (!isValidPhone(phone)) { row.valid = false; row.error = 'Geçersiz numara'; }
    else if (!first_name) { row.valid = false; row.error = 'İsim bulunamadı'; }
    else if (seen.has(phone)) { row.valid = false; row.error = 'Tekrar eden numara'; }
    else if (db.prepare('SELECT 1 FROM blocklist WHERE phone = ?').get(phone)) { row.valid = false; row.error = 'Engel listesinde (İPTAL demiş)'; }
    seen.add(phone);
    rows.push(row);
  });
  return rows;
}

app.post('/api/campaigns/parse', (req, res) => {
  res.json({ rows: parseRecipients(req.body.text, normTitle(req.body.default_title), req.body.country_code) });
});

const campaignSummary = `
  SELECT c.*, t.name AS template_name,
    (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id) AS total,
    (SELECT COUNT(DISTINCT recipient_id) FROM messages m WHERE m.campaign_id = c.id AND m.status='sent') AS sent,
    (SELECT COUNT(DISTINCT recipient_id) FROM messages m WHERE m.campaign_id = c.id AND m.status='failed') AS failed,
    (SELECT COUNT(DISTINCT recipient_id) FROM messages m WHERE m.campaign_id = c.id AND m.status IN ('pending','sending')) AS pending,
    (SELECT COUNT(DISTINCT recipient_id) FROM messages m WHERE m.campaign_id = c.id AND m.status='cancelled') AS cancelled,
    (SELECT MIN(scheduled_at) FROM messages m WHERE m.campaign_id = c.id AND m.status='pending') AS next_at,
    (SELECT MAX(scheduled_at) FROM messages m WHERE m.campaign_id = c.id AND m.status='pending') AS last_at
  FROM campaigns c LEFT JOIN templates t ON t.id = c.template_id`;

app.get('/api/campaigns', (_req, res) => {
  res.json(db.prepare(`${campaignSummary} ORDER BY c.id DESC`).all());
});

app.post('/api/campaigns', (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) throw new Error('Kampanya adı gerekli');
    const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(b.template_id);
    if (!template) throw new Error('Şablon seçin');
    const recipients = (Array.isArray(b.recipients) ? b.recipients : [])
      .map((r) => ({ first_name: String(r.first_name || '').trim(), last_name: String(r.last_name || '').trim(),
                     title: normTitle(r.title), phone: normalizePhone('+' + String(r.phone || '').replace(/\D/g, '')) }))
      .filter((r) => r.first_name && isValidPhone(r.phone) && !db.prepare('SELECT 1 FROM blocklist WHERE phone = ?').get(r.phone));
    if (!recipients.length) throw new Error('Geçerli alıcı yok');
    const uniq = []; const seen = new Set();
    for (const r of recipients) if (!seen.has(r.phone)) { seen.add(r.phone); uniq.push(r); }

    const start_at = b.start_at ? new Date(b.start_at).getTime() : Date.now();
    if (!start_at) throw new Error('Başlangıç zamanı geçersiz');
    const gap_sec = Math.max(5, Number(b.gap_sec) || Number(getSetting('campaign_gap_sec')) || 45);

    const r = db.prepare('INSERT INTO campaigns(name, template_id, gap_sec, start_at) VALUES(?, ?, ?, ?)')
      .run(name, template.id, gap_sec, start_at);
    const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO campaign_recipients(campaign_id, first_name, last_name, title, phone) VALUES(?, ?, ?, ?, ?)');
    const withIds = uniq.map((x) => ({ ...x, id: ins.run(campaign.id, x.first_name, x.last_name, x.title, x.phone).lastInsertRowid }));
    scheduleCampaign(campaign, withIds, template);
    wa.events.emit('message', { status: 'queued', campaign_id: campaign.id });
    res.json(db.prepare(`${campaignSummary} WHERE c.id = ?`).get(campaign.id));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/campaigns/:id', (req, res) => {
  const c = db.prepare(`${campaignSummary} WHERE c.id = ?`).get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Kampanya bulunamadı' });
  const recipients = db.prepare(`
    SELECT r.*,
      (SELECT status FROM messages m WHERE m.recipient_id = r.id ORDER BY
         CASE status WHEN 'failed' THEN 0 WHEN 'sending' THEN 1 WHEN 'pending' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END LIMIT 1) AS status,
      (SELECT error FROM messages m WHERE m.recipient_id = r.id AND m.error IS NOT NULL ORDER BY id DESC LIMIT 1) AS error,
      (SELECT MIN(scheduled_at) FROM messages m WHERE m.recipient_id = r.id AND m.status='pending') AS scheduled_at,
      (SELECT MAX(sent_at) FROM messages m WHERE m.recipient_id = r.id AND m.status='sent') AS sent_at
    FROM campaign_recipients r WHERE r.campaign_id = ? ORDER BY r.id`).all(c.id);
  res.json({ ...c, recipients });
});

app.post('/api/campaigns/:id/pause', (req, res) => {
  db.prepare(`UPDATE campaigns SET status='paused' WHERE id = ? AND status='active'`).run(req.params.id);
  db.prepare(`UPDATE messages SET status='paused' WHERE campaign_id = ? AND status='pending'`).run(req.params.id);
  wa.events.emit('message', { status: 'paused', campaign_id: Number(req.params.id) });
  res.json({ ok: true });
});
app.post('/api/campaigns/:id/resume', (req, res) => {
  db.prepare(`UPDATE messages SET status='pending' WHERE campaign_id = ? AND status='paused'`).run(req.params.id);
  db.prepare(`UPDATE campaigns SET status='active' WHERE id = ? AND status='paused'`).run(req.params.id);
  refreshCampaignStatus(Number(req.params.id));
  wa.events.emit('message', { status: 'resumed', campaign_id: Number(req.params.id) });
  res.json({ ok: true });
});
app.post('/api/campaigns/:id/cancel', (req, res) => {
  db.prepare(`UPDATE messages SET status='cancelled', error='Kampanya iptal edildi' WHERE campaign_id = ? AND status IN ('pending','paused')`).run(req.params.id);
  db.prepare(`UPDATE campaigns SET status='cancelled' WHERE id = ?`).run(req.params.id);
  wa.events.emit('message', { status: 'cancelled', campaign_id: Number(req.params.id) });
  res.json({ ok: true });
});
app.post('/api/campaigns/:id/retry-failed', (req, res) => {
  const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Kampanya bulunamadı' });
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(c.template_id);
  const failed = db.prepare(`SELECT DISTINCT r.* FROM campaign_recipients r JOIN messages m ON m.recipient_id = r.id
                             WHERE r.campaign_id = ? AND m.status='failed'`).all(c.id);
  db.prepare(`UPDATE messages SET status='cancelled' WHERE campaign_id = ? AND status='failed'`).run(c.id);
  if (failed.length) {
    db.prepare(`UPDATE campaigns SET status='active' WHERE id = ?`).run(c.id);
    scheduleCampaign({ ...c, start_at: Date.now() }, failed, template);
  }
  wa.events.emit('message', { status: 'queued', campaign_id: c.id });
  res.json({ ok: true, count: failed.length });
});
app.delete('/api/campaigns/:id', (req, res) => {
  db.prepare(`UPDATE messages SET status='cancelled' WHERE campaign_id = ? AND status IN ('pending','paused')`).run(req.params.id);
  db.prepare('DELETE FROM campaigns WHERE id = ?').run(req.params.id);
  wa.events.emit('message', { status: 'deleted' });
  res.json({ ok: true });
});

// ---------- Engel listesi ----------
app.get('/api/blocklist', (_req, res) => res.json(db.prepare('SELECT * FROM blocklist ORDER BY created_at DESC').all()));
app.post('/api/blocklist', (req, res) => {
  const phone = normalizePhone(req.body.phone, req.body.country_code);
  if (!isValidPhone(phone)) return res.status(400).json({ error: 'Geçersiz numara' });
  db.prepare(`INSERT OR IGNORE INTO blocklist(phone, reason) VALUES(?, 'Elle eklendi')`).run(phone);
  res.json({ ok: true });
});
app.delete('/api/blocklist/:phone', (req, res) => {
  db.prepare('DELETE FROM blocklist WHERE phone = ?').run(req.params.phone);
  res.json({ ok: true });
});

// ---------- Ayarlar ----------
const PUBLIC_SETTINGS = ['hotel_name', 'country_code', 'step_delay_sec', 'guest_gap_sec', 'typing_simulation',
  'campaign_gap_sec', 'campaign_daily_limit', 'campaign_hour_start', 'campaign_hour_end',
  'auto_reply', 'auto_reply_hour_start', 'auto_reply_hour_end', 'auto_reply_template_id', 'auto_reply_afterhours_template_id', 'auto_reply_template_id_en', 'auto_reply_afterhours_template_id_en', 'auto_reply_cooldown_hours',
  'default_currency', 'inbox_sync_on_start', 'auto_reply_last', 'mice_default_terms', 'mice_vat_note', 'ew_enabled', 'ew_hotel_id', 'ew_usercode', 'ew_password', 'ew_apikey', 'ew_currency', 'ew_auto_sync', 'ew_last_sync', 'ew_last_error', 'ai_enabled', 'ai_provider', 'ai_api_key', 'ai_model', 'ai_last_error',
  'mail_smtp_host', 'mail_smtp_port', 'mail_smtp_user', 'mail_smtp_pass', 'mail_from', 'mail_azure_tenant', 'mail_azure_client', 'mail_graph_from', 'mail_reply_to', 'weekly_report_enabled', 'weekly_report_to', 'weekly_report_cc', 'weekly_report_day', 'weekly_report_hour', 'weekly_report_last', 'weekly_report_last_result'];
const SECRET_SETTINGS = ['ew_password', 'ew_apikey', 'ai_api_key', 'mail_smtp_pass'];
app.get('/api/countries', (_req, res) => res.json(COUNTRIES));
app.get('/api/settings', (_req, res) => {
  const all = getAllSettings();
  const out = Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, all[k]]));
  for (const k of SECRET_SETTINGS) out[k] = all[k] ? '••••••' : '';   // gizli değerler panele gitmez
  res.json(out);
});
app.put('/api/settings', (req, res) => {
  try {
    const b = req.body || {};
    if (b.ai_api_key != null && !/^•+$/.test(String(b.ai_api_key).trim())) b.ai_api_key = ai.cleanKey(b.ai_api_key);   // boşluk/satır sonu temizlenir, "…" gibi karakter varsa hata
    for (const k of PUBLIC_SETTINGS) if (k in b && !(SECRET_SETTINGS.includes(k) && (String(b[k]).trim() === '' || /^•+$/.test(String(b[k]).trim())))) setSetting(k, String(b[k]).trim());
    if (b.new_password) {
      if (String(b.new_password).length < 4) throw new Error('Şifre en az 4 karakter olmalı');
      if (String(b.current_password || '') !== getSetting('admin_password')) throw new Error('Mevcut şifre hatalı');
      setSetting('admin_password', String(b.new_password));
      db.prepare('UPDATE users SET pass_hash = ? WHERE username = ?').run(users.hashPassword(String(b.new_password)), 'admin');
    }
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// ---------- Statik ----------
// PWA: otele göre manifest (uygulama adı, simgeler)
app.get('/manifest.webmanifest', (_req, res) => {
  const icons = HOTEL.id === 'yunak'
    ? [{ src: '/icons/yunak-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/yunak-512.png', sizes: '512x512', type: 'image/png' },
       { src: '/icons/yunak-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }, { src: '/icons/yunak-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
    : [{ src: '/icons/asmali-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/asmali-512.png', sizes: '512x512', type: 'image/png' },
       { src: '/icons/asmali-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' }, { src: '/icons/asmali-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }];
  res.setHeader('Content-Type', 'application/manifest+json');
  res.json({
    name: `${getSetting('hotel_name')} · Panel`, short_name: HOTEL.shortName || getSetting('hotel_name'), description: 'WhatsApp misafir karşılama ve rezervasyon-satış paneli',
    start_url: '/', scope: '/', display: 'standalone', orientation: 'any', background_color: HOTEL.id === 'yunak' ? '#ffffff' : '#1d1d1f', theme_color: HOTEL.id === 'yunak' ? '#ffffff' : '#1d1d1f', lang: 'tr', icons,
  });
});
app.get('/sw.js', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(ROOT, 'public', 'sw.js')); });
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
app.get('*', (_req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));

const server = app.listen(PORT, () => {
  console.log(`\n  ${HOTEL.emoji} ${getSetting('hotel_name')} · Misafir Karşılama`);
  console.log(`  Panel:  http://localhost:${PORT}\n`);
  wa.start();
  startWorker();
  inbox.startInbox();
  ai.startAi();
  weeklyMail.startWeeklyMail();
  elektraweb.startAutoSync();
  httpsSrv.start(app);
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  [HATA] ${PORT} portu zaten kullanımda: sistem muhtemelen başka bir pencerede veya arka planda zaten çalışıyor.`);
    console.error(`  Önce scripts\\durdur.bat çalıştırın ya da açık olan diğer pencereyi kapatın.\n`);
  } else {
    console.error('[HATA] Sunucu başlatılamadı:', err.message);
  }
  process.exit(1);
});
