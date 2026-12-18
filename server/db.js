import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadHotel } from './hotels/index.js';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const HOTEL = loadHotel(DATA_DIR);
console.log(`[otel] Profil: ${HOTEL.name} (${HOTEL.id})`);

export const db = new DatabaseSync(path.join(DATA_DIR, 'konak.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS templates (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    steps      TEXT NOT NULL,           -- JSON: [{ body, delay }]
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS guests (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name  TEXT NOT NULL,
    last_name   TEXT NOT NULL DEFAULT '',
    title       TEXT NOT NULL DEFAULT 'Bey',     -- Bey | Hanım | ''
    phone       TEXT NOT NULL,                   -- sadece rakam, ülke kodu ile
    phone_raw   TEXT NOT NULL DEFAULT '',
    room        TEXT NOT NULL DEFAULT '',
    checkin     TEXT NOT NULL DEFAULT '',
    checkout    TEXT NOT NULL DEFAULT '',
    note        TEXT NOT NULL DEFAULT '',
    template_id INTEGER,
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guest_id     INTEGER REFERENCES guests(id) ON DELETE CASCADE,
    phone        TEXT NOT NULL,
    step_index   INTEGER NOT NULL DEFAULT 0,
    body         TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'pending',  -- pending | sending | sent | failed | cancelled
    error        TEXT,
    attempts     INTEGER NOT NULL DEFAULT 0,
    scheduled_at INTEGER NOT NULL,                 -- epoch ms
    sent_at      TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status, scheduled_at);
  CREATE INDEX IF NOT EXISTS idx_messages_guest  ON messages(guest_id);

  CREATE TABLE IF NOT EXISTS campaigns (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL,
    template_id  INTEGER,
    status       TEXT NOT NULL DEFAULT 'active',   -- active | paused | done | cancelled
    gap_sec      INTEGER NOT NULL DEFAULT 45,
    start_at     INTEGER NOT NULL,                 -- epoch ms
    created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS campaign_recipients (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id  INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    first_name   TEXT NOT NULL,
    last_name    TEXT NOT NULL DEFAULT '',
    title        TEXT NOT NULL DEFAULT '',
    phone        TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_recipients_campaign ON campaign_recipients(campaign_id);

  CREATE TABLE IF NOT EXISTS blocklist (
    phone      TEXT PRIMARY KEY,
    reason     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// Eski kurulumlar için sütun eklemeleri
for (const sql of [
  `ALTER TABLE templates ADD COLUMN kind TEXT NOT NULL DEFAULT 'welcome'`,     // welcome | campaign
  `ALTER TABLE messages ADD COLUMN campaign_id INTEGER`,
  `ALTER TABLE messages ADD COLUMN recipient_id INTEGER`,
  `ALTER TABLE messages ADD COLUMN priority INTEGER NOT NULL DEFAULT 0`,     // 0 = karşılama (öncelikli), 1 = kampanya
  `ALTER TABLE messages ADD COLUMN source TEXT NOT NULL DEFAULT ''`,         // '' | test | reply (hızlı yanıt) | auto (otomatik yanıt)
  `ALTER TABLE room_types ADD COLUMN ew_room_type_id INTEGER`,                // Elektraweb oda tipi eşlemesi
]) { try { db.exec(sql); } catch {} }
db.exec(`CREATE INDEX IF NOT EXISTS idx_messages_campaign ON messages(campaign_id)`);


// ---------- Rezervasyon & Satış modülü ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS conversations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    phone       TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'open',      -- open | closed
    unread      INTEGER NOT NULL DEFAULT 0,
    last_at     TEXT,
    last_body   TEXT NOT NULL DEFAULT '',
    last_dir    TEXT NOT NULL DEFAULT '',          -- in | out
    assigned_to INTEGER,
    lead_id     INTEGER,
    note        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS chat_messages (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    phone           TEXT NOT NULL,
    direction       TEXT NOT NULL,                 -- in | out
    body            TEXT NOT NULL DEFAULT '',
    media_type      TEXT NOT NULL DEFAULT '',      -- image | video | audio | document | sticker | ''
    media_file      TEXT NOT NULL DEFAULT '',
    media_name      TEXT NOT NULL DEFAULT '',
    wa_id           TEXT UNIQUE,
    queue_id        INTEGER,
    source          TEXT NOT NULL DEFAULT '',      -- chat | auto | reply | welcome | campaign | phone (telefondan yazıldı)
    status          TEXT NOT NULL DEFAULT 'sent',  -- received | pending | sent | failed
    error           TEXT,
    ts              INTEGER NOT NULL,              -- epoch ms
    created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_chat_conv ON chat_messages(conversation_id, ts);
  CREATE INDEX IF NOT EXISTS idx_conv_status ON conversations(status, last_at);

  CREATE TABLE IF NOT EXISTS leads (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER,
    phone           TEXT NOT NULL DEFAULT '',
    name            TEXT NOT NULL DEFAULT '',
    email           TEXT NOT NULL DEFAULT '',
    checkin         TEXT NOT NULL DEFAULT '',
    checkout        TEXT NOT NULL DEFAULT '',
    adults          INTEGER NOT NULL DEFAULT 2,
    children        INTEGER NOT NULL DEFAULT 0,
    children_ages   TEXT NOT NULL DEFAULT '',
    rooms           INTEGER NOT NULL DEFAULT 1,
    room_type_id    INTEGER,
    room_type       TEXT NOT NULL DEFAULT '',
    source          TEXT NOT NULL DEFAULT 'whatsapp',   -- whatsapp | phone | email | web | agency | walkin
    stage           TEXT NOT NULL DEFAULT 'new',        -- new | offered | awaiting_payment | confirmed | lost
    offer_amount    REAL,
    currency        TEXT NOT NULL DEFAULT 'EUR',
    offer_text      TEXT NOT NULL DEFAULT '',
    note            TEXT NOT NULL DEFAULT '',
    lost_reason     TEXT NOT NULL DEFAULT '',
    assigned_to     INTEGER,
    follow_up_at    TEXT,
    reservation_id  INTEGER,
    created_by      INTEGER,
    created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage, updated_at);
  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    username   TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL DEFAULT '',
    role       TEXT NOT NULL DEFAULT 'sales',       -- admin | sales | reception
    pass_hash  TEXT NOT NULL DEFAULT '',
    active     INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS room_types (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    count       INTEGER NOT NULL DEFAULT 1,
    capacity    INTEGER NOT NULL DEFAULT 2,
    base_price  REAL,
    currency    TEXT NOT NULL DEFAULT 'EUR',
    description TEXT NOT NULL DEFAULT '',
    sort        INTEGER NOT NULL DEFAULT 0,
    active      INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS rates (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    room_type_id INTEGER NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    start_date   TEXT NOT NULL,
    end_date     TEXT NOT NULL,
    price        REAL NOT NULL,
    note         TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS reservations (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id       INTEGER,
    conversation_id INTEGER,
    name          TEXT NOT NULL,
    phone         TEXT NOT NULL DEFAULT '',
    email         TEXT NOT NULL DEFAULT '',
    room_type_id  INTEGER,
    room_type     TEXT NOT NULL DEFAULT '',
    rooms         INTEGER NOT NULL DEFAULT 1,
    adults        INTEGER NOT NULL DEFAULT 2,
    children      INTEGER NOT NULL DEFAULT 0,
    checkin       TEXT NOT NULL,
    checkout      TEXT NOT NULL,
    total         REAL,
    currency      TEXT NOT NULL DEFAULT 'EUR',
    paid          REAL NOT NULL DEFAULT 0,
    status        TEXT NOT NULL DEFAULT 'confirmed', -- option | confirmed | checked_in | checked_out | cancelled
    source        TEXT NOT NULL DEFAULT 'whatsapp',
    pms_ref       TEXT NOT NULL DEFAULT '',
    note          TEXT NOT NULL DEFAULT '',
    created_by    INTEGER,
    created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_res_dates ON reservations(checkin, checkout, status);
  CREATE TABLE IF NOT EXISTS lead_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id    INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    type       TEXT NOT NULL DEFAULT 'note',          -- created | stage | note | offer_sent | follow_up
    text       TEXT NOT NULL DEFAULT '',
    user_id    INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);
// Sohbet sonucu (Satış raporu) ve yanıtı yazan kullanıcı
for (const sql of [
  `ALTER TABLE conversations ADD COLUMN outcome TEXT NOT NULL DEFAULT ''`,        // '' (otomatik) | sold | lost | negotiation | empty | other
  `ALTER TABLE conversations ADD COLUMN outcome_reason TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE conversations ADD COLUMN outcome_amount REAL`,
  `ALTER TABLE conversations ADD COLUMN outcome_currency TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE conversations ADD COLUMN outcome_at TEXT`,
  `ALTER TABLE conversations ADD COLUMN outcome_by INTEGER`,
  `ALTER TABLE chat_messages ADD COLUMN user_id INTEGER`,
  `ALTER TABLE conversations ADD COLUMN staff INTEGER NOT NULL DEFAULT 0`,   // personel sohbeti: 0 otomatik (ad eşleşmesi), 1 evet, -1 hayır (staff.js)
]) { try { db.exec(sql); } catch {} }
db.exec(`CREATE INDEX IF NOT EXISTS idx_chat_ts ON chat_messages(ts)`);

// ---------- Settings ----------
const DEFAULT_SETTINGS = {
  hotel_name: HOTEL.name,
  admin_password: '1234',
  country_code: '90',
  step_delay_sec: '4',        // adımlar arası bekleme
  guest_gap_sec: '6',         // iki misafir arası minimum bekleme
  typing_simulation: '1',     // yazıyor... görünümü
  campaign_gap_sec: '45',     // kampanyada iki alıcı arası bekleme
  campaign_daily_limit: '150',// kampanyada günlük en fazla mesaj
  campaign_hour_start: '10',  // kampanya gönderim saat aralığı
  campaign_hour_end: '20',
  auto_reply: '0',                   // gelen ilk mesaja otomatik yanıt (varsayılan kapalı)
  auto_reply_hour_start: '9',        // mesai saatleri: bu aralıkta "karşılama", dışında "mesai dışı" yanıtı
  auto_reply_hour_end: '18',
  auto_reply_template_id: '',        // mesai içi yanıt şablonu (kind = reply)
  auto_reply_afterhours_template_id: '',
  auto_reply_cooldown_hours: '24',   // aynı numaraya en fazla bu sıklıkta otomatik yanıt
  default_currency: 'EUR',           // teklif / rezervasyon para birimi
  inbox_sync_on_start: '1',          // bağlanınca son sohbetleri gelen kutusuna al
  ew_enabled: '0',                   // Elektraweb PMS entegrasyonu
  ew_hotel_id: '', ew_usercode: '', ew_password: '', ew_apikey: '',
  ew_currency: '',                   // boşsa default_currency
  ew_auto_sync: '1',
  ai_enabled: '0',                   // yapay zekâ ile sohbet analizi (Claude API)
  ai_api_key: '', ai_model: 'claude-opus-5-5', ai_last_error: '',                 // 30 dk'da bir PMS rezervasyonlarını eşitle
  ew_last_sync: '', ew_last_error: '',
  session_secret: crypto.randomBytes(32).toString('hex'),
  seed_version: '0',
};

export function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : DEFAULT_SETTINGS[key];
}
export function setSetting(key, value) {
  db.prepare(`INSERT INTO settings(key, value) VALUES(?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, String(value));
}
export function getAllSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  if (!db.prepare('SELECT 1 FROM settings WHERE key = ?').get(k)) setSetting(k, v);
}

// ---------- Varsayılan şablonlar (otel profilinden) ----------
export const DEFAULT_TEMPLATE_STEPS = HOTEL.welcomeSteps;
export const NEWYEAR_TEMPLATE_STEPS = HOTEL.campaignSteps;
const SEED_KEY = `${HOTEL.id}:${HOTEL.seedVersion}`;

if (db.prepare('SELECT COUNT(*) AS c FROM templates').get().c === 0) {
  db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 1, 'welcome')`)
    .run(HOTEL.welcomeTemplateName, JSON.stringify(HOTEL.welcomeSteps));
  db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'campaign')`)
    .run(HOTEL.campaignTemplateName, JSON.stringify(HOTEL.campaignSteps));
  seedReplyTemplates();
  applyHotelDefaults();
  setSetting('seed_version', SEED_KEY);
} else if (getSetting('seed_version') !== SEED_KEY) {
  // Profil şablonları güncellendi: aynı adlı şablonları yeni içerikle değiştir, eksikse ekle
  const upd = db.prepare(`UPDATE templates SET steps = ?, updated_at = datetime('now','localtime') WHERE name = ?`);
  if (upd.run(JSON.stringify(HOTEL.welcomeSteps), HOTEL.welcomeTemplateName).changes === 0 &&
      !db.prepare(`SELECT 1 FROM templates WHERE kind = 'welcome'`).get()) {
    db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 1, 'welcome')`)
      .run(HOTEL.welcomeTemplateName, JSON.stringify(HOTEL.welcomeSteps));
  }
  if (upd.run(JSON.stringify(HOTEL.campaignSteps), HOTEL.campaignTemplateName).changes === 0 &&
      !db.prepare(`SELECT 1 FROM templates WHERE kind = 'campaign'`).get()) {
    db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'campaign')`)
      .run(HOTEL.campaignTemplateName, JSON.stringify(HOTEL.campaignSteps));
  }
  if (HOTEL.id === 'asmali' && getSetting('hotel_name') === 'Asmalı Konak') setSetting('hotel_name', HOTEL.name);
  seedReplyTemplates();
  applyHotelDefaults();
  setSetting('seed_version', SEED_KEY);
}

/**
 * Otel profilindeki hızlı yanıt / otomatik yanıt şablonlarını (kind = 'reply') ekler, varsa adına göre günceller.
 * Otomatik yanıt şablon ayarları boşsa profildeki auto: 'welcome' / 'afterhours' şablonlarına bağlanır.
 */
/** Profilin tek seferlik ayar varsayılanları (ör. Yunak'ta otomatik yanıt açık); kullanıcı sonradan panelden değiştirebilir. */
function applyHotelDefaults() {
  for (const [k, v] of Object.entries(HOTEL.settingDefaults || {})) {
    const marker = `default_applied_${k}`;
    if (getSetting(marker) === '1') continue;
    setSetting(k, v); setSetting(marker, '1');
  }
}
/** İngilizce otomatik yanıt şablonları: yoksa eklenir (panelde düzenlenen metin korunur), ayar boşsa bağlanır. */
function ensureEnglishAutoReplies() {
  const list = HOTEL.englishAutoReplies || [];
  for (const t of list) {
    const key = t.auto === 'welcome_en' ? 'auto_reply_template_id_en' : 'auto_reply_afterhours_template_id_en';
    let row = db.prepare(`SELECT id FROM templates WHERE name = ? AND kind = 'reply'`).get(t.name);
    if (!row) {
      if (getSetting(`seeded_${key}`) === '1') continue;   // kullanıcı silmişse yeniden ekleme
      row = { id: Number(db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'reply')`).run(t.name, JSON.stringify([{ body: t.body, delay: 0 }])).lastInsertRowid) };
    }
    if (getSetting(`seeded_${key}`) !== '1') { if (!getSetting(key)) setSetting(key, String(row.id)); setSetting(`seeded_${key}`, '1'); }
  }
}
ensureEnglishAutoReplies();

function seedReplyTemplates() {
  const list = HOTEL.replyTemplates || [];
  if (!list.length) return;
  const find = db.prepare(`SELECT id FROM templates WHERE name = ? AND kind = 'reply'`);
  const ins = db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'reply')`);
  const upd = db.prepare(`UPDATE templates SET steps = ?, updated_at = datetime('now','localtime') WHERE id = ?`);
  const ids = {};
  for (const t of list) {
    const steps = JSON.stringify([{ body: t.body, delay: 0 }]);
    const row = find.get(t.name);
    const id = row ? (upd.run(steps, row.id), row.id) : Number(ins.run(t.name, steps).lastInsertRowid);
    if (t.auto) ids[t.auto] = id;
  }
  if (ids.welcome && !getSetting('auto_reply_template_id')) setSetting('auto_reply_template_id', ids.welcome);
  if (ids.afterhours && !getSetting('auto_reply_afterhours_template_id')) setSetting('auto_reply_afterhours_template_id', ids.afterhours);
}
