/**
 * Gruplar: satış ekibinin sohbetleri konuya göre toplaması (ör. "Yılbaşı 2027", "Düğün talepleri", bir MICE etkinliği).
 *  - Bir sohbet birden fazla grupta olabilir.
 *  - Anahtar kelimeler: gelen mesaj bu kelimelerden birini içerirse sohbet gruba kendiliğinden eklenir.
 *  - Gruba toplu mesaj: grup üyelerine kampanya altyapısıyla (hız sınırı, saat aralığı, İPTAL) gönderim.
 */
import { db, getSetting } from './db.js';
import * as wa from './whatsapp.js';
import { scheduleCampaign } from './queue.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS chat_groups (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    color       TEXT NOT NULL DEFAULT 'blue',
    description TEXT NOT NULL DEFAULT '',
    keywords    TEXT NOT NULL DEFAULT '',          -- virgülle ayrılmış; gelen mesajda geçerse otomatik ekle
    kind        TEXT NOT NULL DEFAULT 'general',   -- general | event | mice
    event_date  TEXT NOT NULL DEFAULT '',
    mice_id     INTEGER,
    archived    INTEGER NOT NULL DEFAULT 0,
    created_by  INTEGER,
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS conversation_groups (
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    group_id        INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
    note            TEXT NOT NULL DEFAULT '',
    source          TEXT NOT NULL DEFAULT 'manual',   -- manual | keyword | lead | mice
    added_by        INTEGER,
    added_at        TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (conversation_id, group_id)
  );
  CREATE INDEX IF NOT EXISTS idx_cg_group ON conversation_groups(group_id);
`);

export const COLORS = ['blue', 'green', 'orange', 'red', 'purple', 'pink', 'teal', 'gray'];
const trLower = (t) => String(t || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr');
const fold = (t) => trLower(t).replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c]));

export function addToGroup(conversationId, groupId, { source = 'manual', userId = null, note = '' } = {}) {
  const r = db.prepare(`INSERT OR IGNORE INTO conversation_groups(conversation_id, group_id, source, added_by, note) VALUES(?, ?, ?, ?, ?)`)
    .run(conversationId, groupId, source, userId, note);
  if (r.changes) wa.events.emit('chat', { conversation_id: Number(conversationId), group_id: Number(groupId), grouped: true });
  return r.changes > 0;
}
export function removeFromGroup(conversationId, groupId) {
  db.prepare(`DELETE FROM conversation_groups WHERE conversation_id = ? AND group_id = ?`).run(conversationId, groupId);
  wa.events.emit('chat', { conversation_id: Number(conversationId), group_id: Number(groupId), grouped: false });
}

/** Gelen mesajı aktif grupların anahtar kelimeleriyle karşılaştırır (Türkçe karakter duyarsız). */
export function autoAssign(conversationId, body) {
  const text = fold(body);
  if (!text.trim()) return [];
  const added = [];
  for (const g of db.prepare(`SELECT id, name, keywords FROM chat_groups WHERE archived = 0 AND keywords != ''`).all()) {
    const words = g.keywords.split(',').map((w) => fold(w).trim()).filter((w) => w.length >= 3);
    if (words.some((w) => text.includes(w)) && addToGroup(conversationId, g.id, { source: 'keyword' })) added.push(g.name);
  }
  return added;
}

const SUMMARY = `
  SELECT g.*,
    (SELECT COUNT(*) FROM conversation_groups cg WHERE cg.group_id = g.id) AS members,
    (SELECT COALESCE(SUM(c.unread), 0) FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id WHERE cg.group_id = g.id) AS unread,
    (SELECT COUNT(*) FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id JOIN leads l ON l.id = c.lead_id WHERE cg.group_id = g.id AND l.stage = 'confirmed') AS confirmed,
    (SELECT COUNT(*) FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id JOIN leads l ON l.id = c.lead_id WHERE cg.group_id = g.id AND l.stage NOT IN ('confirmed','lost')) AS open_leads,
    (SELECT COALESCE(SUM(l.adults + l.children), 0) FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id JOIN leads l ON l.id = c.lead_id WHERE cg.group_id = g.id AND l.stage = 'confirmed') AS confirmed_pax,
    (SELECT MAX(c.last_at) FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id WHERE cg.group_id = g.id) AS last_at
  FROM chat_groups g`;
export const getGroup = (id) => db.prepare(`${SUMMARY} WHERE g.id = ?`).get(id);

function cleanGroup(b) {
  const out = {};
  if ('name' in b) { out.name = String(b.name || '').trim(); if (!out.name) throw new Error('Grup adı gerekli'); }
  if ('color' in b) out.color = COLORS.includes(b.color) ? b.color : 'blue';
  if ('description' in b) out.description = String(b.description || '').trim();
  if ('keywords' in b) out.keywords = String(b.keywords || '').split(',').map((w) => w.trim()).filter(Boolean).join(', ');
  if ('kind' in b) out.kind = ['general', 'event', 'mice'].includes(b.kind) ? b.kind : 'general';
  if ('event_date' in b) out.event_date = /^\d{4}-\d{2}-\d{2}$/.test(b.event_date || '') ? b.event_date : '';
  if ('archived' in b) out.archived = b.archived ? 1 : 0;
  return out;
}
export function createGroup(b, userId = null) {
  const f = cleanGroup({ color: 'blue', ...b });
  if (!f.name) throw new Error('Grup adı gerekli');
  const cols = Object.keys(f);
  const r = db.prepare(`INSERT INTO chat_groups(${cols.join(', ')}, created_by, mice_id) VALUES(${cols.map(() => '?').join(', ')}, ?, ?)`).run(...cols.map((k) => f[k]), userId, b.mice_id || null);
  return getGroup(r.lastInsertRowid);
}

export function registerRoutes(app) {
  app.get('/api/groups', (req, res) => {
    const archived = req.query.archived === '1' ? 1 : 0;
    res.json(db.prepare(`${SUMMARY} WHERE g.archived = ? ORDER BY CASE WHEN g.event_date != '' AND g.event_date >= date('now','localtime') THEN 0 ELSE 1 END, g.event_date, g.name`).all(archived));
  });
  app.post('/api/groups', (req, res) => {
    try { res.json(createGroup(req.body || {}, req.user?.id)); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.get('/api/groups/:id', (req, res) => {
    const g = getGroup(req.params.id);
    if (!g) return res.status(404).json({ error: 'Grup bulunamadı' });
    const members = db.prepare(`
      SELECT c.id, c.phone, c.name, c.unread, c.last_at, c.last_body, c.last_dir, c.status, cg.note, cg.source, cg.added_at,
             l.id AS lead_id, l.stage AS lead_stage, l.checkin, l.checkout, l.adults, l.children, l.rooms, l.room_type, l.offer_amount, l.currency
      FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id LEFT JOIN leads l ON l.id = c.lead_id
      WHERE cg.group_id = ? ORDER BY c.unread DESC, c.last_at DESC`).all(g.id);
    const blocked = new Set(db.prepare(`SELECT phone FROM blocklist`).all().map((r) => r.phone));
    res.json({ ...g, members: members.map((m) => ({ ...m, blocked: blocked.has(m.phone) })) });
  });
  app.put('/api/groups/:id', (req, res) => {
    try {
      const f = cleanGroup(req.body || {});
      const cols = Object.keys(f);
      if (cols.length) db.prepare(`UPDATE chat_groups SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((k) => f[k]), req.params.id);
      wa.events.emit('chat', { group_id: Number(req.params.id), grouped: true });
      res.json(getGroup(req.params.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.delete('/api/groups/:id', (req, res) => {
    db.prepare(`DELETE FROM chat_groups WHERE id = ?`).run(req.params.id);
    wa.events.emit('chat', { group_id: Number(req.params.id), grouped: false });
    res.json({ ok: true });
  });
  // Üyelik
  app.post('/api/groups/:id/members', (req, res) => {
    const ids = (Array.isArray(req.body?.conversation_ids) ? req.body.conversation_ids : [req.body?.conversation_id]).map(Number).filter(Boolean);
    let added = 0;
    for (const cid of ids) if (addToGroup(cid, req.params.id, { userId: req.user?.id, note: String(req.body?.note || '') })) added++;
    res.json({ ok: true, added });
  });
  app.put('/api/groups/:id/members/:cid', (req, res) => {
    db.prepare(`UPDATE conversation_groups SET note = ? WHERE group_id = ? AND conversation_id = ?`).run(String(req.body?.note || ''), req.params.id, req.params.cid);
    res.json({ ok: true });
  });
  app.delete('/api/groups/:id/members/:cid', (req, res) => { removeFromGroup(req.params.cid, req.params.id); res.json({ ok: true }); });
  // Anahtar kelimeleri mevcut sohbetlere uygula (geriye dönük)
  app.post('/api/groups/:id/apply-keywords', (req, res) => {
    const g = db.prepare(`SELECT * FROM chat_groups WHERE id = ?`).get(req.params.id);
    if (!g || !g.keywords) return res.status(400).json({ error: 'Bu grupta anahtar kelime yok' });
    const words = g.keywords.split(',').map((w) => fold(w).trim()).filter((w) => w.length >= 3);
    let added = 0;
    for (const c of db.prepare(`SELECT conversation_id, GROUP_CONCAT(body, ' ') text FROM chat_messages WHERE direction = 'in' AND ts > ? GROUP BY conversation_id`).all(Date.now() - 180 * 864e5)) {
      const t = fold(c.text);
      if (words.some((w) => t.includes(w)) && addToGroup(c.conversation_id, g.id, { source: 'keyword' })) added++;
    }
    res.json({ ok: true, added });
  });
  // Gruba toplu mesaj (kampanya altyapısı: hız sınırı, gönderim saatleri, İPTAL)
  app.post('/api/groups/:id/broadcast', (req, res) => {
    try {
      const g = getGroup(req.params.id); if (!g) throw new Error('Grup bulunamadı');
      const b = req.body || {};
      let template = b.template_id ? db.prepare('SELECT * FROM templates WHERE id = ?').get(b.template_id) : null;
      if (!template) {
        const text = String(b.body || '').trim(); if (!text) throw new Error('Mesaj metni veya şablon gerekli');
        const r = db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'adhoc')`).run(`[Grup] ${g.name}`, JSON.stringify([{ body: text, delay: 0 }]));
        template = db.prepare('SELECT * FROM templates WHERE id = ?').get(r.lastInsertRowid);
      }
      const only = Array.isArray(b.conversation_ids) && b.conversation_ids.length ? new Set(b.conversation_ids.map(Number)) : null;
      const members = db.prepare(`SELECT c.id, c.phone, c.name FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id WHERE cg.group_id = ?`).all(g.id)
        .filter((m) => (!only || only.has(m.id)) && !db.prepare('SELECT 1 FROM blocklist WHERE phone = ?').get(m.phone));
      if (!members.length) throw new Error('Gönderilecek üye yok');
      const gap = Math.max(5, Number(b.gap_sec) || Number(getSetting('campaign_gap_sec')) || 45);
      const name = String(b.name || '').trim() || `${g.name} · ${new Date().toLocaleDateString('tr-TR')}`;
      const c = db.prepare('INSERT INTO campaigns(name, template_id, gap_sec, start_at) VALUES(?, ?, ?, ?)').run(name, template.id, gap, Date.now());
      const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(c.lastInsertRowid);
      const ins = db.prepare('INSERT INTO campaign_recipients(campaign_id, first_name, last_name, title, phone) VALUES(?, ?, ?, ?, ?)');
      const recipients = members.map((m) => {
        const parts = (m.name || '').trim().split(/\s+/).filter(Boolean);
        const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] || 'Misafirimiz');
        const last = parts.length > 1 ? parts[parts.length - 1] : '';
        return { first_name: first, last_name: last, title: '', phone: m.phone, id: ins.run(campaign.id, first, last, '', m.phone).lastInsertRowid };
      });
      scheduleCampaign(campaign, recipients, template);
      wa.events.emit('message', { status: 'queued', campaign_id: campaign.id });
      res.json({ ok: true, campaign_id: campaign.id, count: recipients.length });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  // CSV dışa aktarma
  app.get('/api/groups/:id/export.csv', (req, res) => {
    const g = getGroup(req.params.id); if (!g) return res.status(404).end();
    const rows = db.prepare(`SELECT c.name, c.phone, cg.note, l.stage, l.checkin, l.checkout, l.adults, l.children, l.rooms, l.room_type, l.offer_amount, l.currency
      FROM conversation_groups cg JOIN conversations c ON c.id = cg.conversation_id LEFT JOIN leads l ON l.id = c.lead_id WHERE cg.group_id = ? ORDER BY c.name`).all(g.id);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['Ad;Telefon;Not;Aşama;Giriş;Çıkış;Yetişkin;Çocuk;Oda;Oda tipi;Teklif;Para birimi', ...rows.map((r) => [r.name, '+' + r.phone, r.note, r.stage, r.checkin, r.checkout, r.adults, r.children, r.rooms, r.room_type, r.offer_amount, r.currency].map(q).join(';'))].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="grup-${g.id}.csv"`);
    res.send('﻿' + csv);
  });
}
