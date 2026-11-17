import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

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
]) { try { db.exec(sql); } catch {} }
db.exec(`CREATE INDEX IF NOT EXISTS idx_messages_campaign ON messages(campaign_id)`);

// ---------- Settings ----------
const DEFAULT_SETTINGS = {
  hotel_name: 'Asmalı Konak Cave Suites',
  admin_password: '1234',
  country_code: '90',
  step_delay_sec: '4',        // adımlar arası bekleme
  guest_gap_sec: '6',         // iki misafir arası minimum bekleme
  typing_simulation: '1',     // yazıyor... görünümü
  campaign_gap_sec: '45',     // kampanyada iki alıcı arası bekleme
  campaign_daily_limit: '150',// kampanyada günlük en fazla mesaj
  campaign_hour_start: '10',  // kampanya gönderim saat aralığı
  campaign_hour_end: '20',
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

// ---------- Default templates ----------
export const DEFAULT_TEMPLATE_STEPS = [
  { body: 'Hoş geldiniz {{ad}} {{hitap}} 🌿', delay: 0 },
  {
    body:
`Otelimizi tercih ettiğiniz için çok teşekkür ederiz!
{{otel}}'te bizimle geçireceğiniz zamandan keyif alacağınızı umuyoruz.

Konaklamanız süresince lütfen kendinizi evinizde gibi hissedin ve her türlü sorununuz için *“0”*ı arayın.

🏡 Odanız: *{{oda}}*

*Aşağıda bazı yararlı bilgiler bulabilirsiniz:*
☕ Kahvaltı saatleri 07:30 – 10:30 arasındadır.
🏊 Havuz kullanım saatlerimiz 08:00 – 22:00 arasındadır. Havuz bölümündeki değişim odalarımızda havlu, bornoz, terlik vs. bulunmaktadır. Odadan herhangi bir eşya getirmenize gerek yoktur. Bu sebeple otel içerisinde terlik ve bornoz ile gezmemenizi sizlerden rica etmekteyiz.
🛏️ “Rahatsız etmeyin” levhasını kapıya asmadığınız takdirde housekeeping ekibimiz her gün odanızın bakımını 08:00 – 15:30 arasında yapacaktır. Havlularınızı değiştirmek istediğinizde yere bırakabilir, istemez iseniz asabilirsiniz.
🫖 Odanızda Çay & Kahve set-up'ı ücretsizdir.
🛎️ Oda servisi içecek siparişinizi vermek için *100*'ü arayarak restoranımıza ulaşabilirsiniz.
📶 WIFI: *ASMALI KONAK*
🔑 WIFI Şifresi: *asmali5050*

Kapadokya'da yapabileceğiniz birçok aktivite olduğunu lütfen unutmayın. Aşağıdakiler hakkında daha ayrıntılı bilgi almak için lütfen bizimle iletişime geçmekten çekinmeyin:
🏍️ Ekip bisikleti (ATV)
🐎 Gün batımında / doğumunda ata veya deveye binme
🎈 Muhteşem Kapadokya manzarası üzerinde Balon Turu
🗺️ Bölge veya Ihlara Vadisi turları
🌀 Dervişler Gösterisi
🎶 Türk Gecesi
💆 Spa Masajı
🚙 Jeep Safari

Asmalı Konak Cave'in tadını çıkarın! ✨`,
    delay: 5,
  },
  {
    body:
`Bizi takip etmeyi ve deneyiminizi paylaşmayı unutmayın 🙏

📸 Instagram'da takip edin:
https://www.instagram.com/asmalikonakcavesuites/

⭐ Google'da yorum bırakın:
https://www.google.com.tr/travel/hotels/entity/CgsIr-mrhtHmuIycARAB?utm_campaign=sharing&utm_medium=link&utm_source=htls

Keyifli bir konaklama dileriz. 🌿`,
    delay: 6,
  },
];

export const NEWYEAR_TEMPLATE_STEPS = [
  {
    body:
`Sayın {{hitapli}}, 🎄

*ASMALI KONAK CAVE SUITES'DE*
*YIL SONUNA ÖZEL %10 İNDİRİM FIRSATI!*

Kapadokya'nın büyülü atmosferinde, tarihin ve romantizmin buluştuğu Asmalı Konak Cave Suites'te unutulmaz bir konaklama deneyimi sizi bekliyor!

Yıl bitmeden kendinize ve sevdiklerinize özel bir kaçamak yapın, masalsı anılar biriktirin.

🎁 *Tüm konaklamalarda %10 indirim fırsatı!*

Tarihi taş mimarisi, eşsiz atmosferi, jakuzili ve özel havuzlu oda seçenekleriyle Asmalı Konak'ta ayrıcalıklı bir tatil deneyimi yaşayın.

⭐ Tarihi taş mimaride eşsiz konaklama
⭐ Romantik oda seçenekleri
⭐ Jakuzili ve özel havuzlu oda ayrıcalığı
⭐ Kapadokya'nın büyüleyici atmosferi

Kampanyamız yıl sonuna özel ve sınırlı süreyle geçerlidir.
Rezervasyon ve detaylı bilgi için bu mesaja yanıt vermeniz ya da bizi aramanız yeterli.

*Asmalı Konak Cave Suites*
_Bir konaklamadan çok daha fazlası…_

_Bu tür bilgilendirmeleri almak istemiyorsanız İPTAL yazmanız yeterlidir._`,
    delay: 0,
  },
];
const SEED_VERSION = '6';

if (db.prepare('SELECT COUNT(*) AS c FROM templates').get().c === 0) {
  db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 1, 'welcome')`)
    .run('Standart Karşılama', JSON.stringify(DEFAULT_TEMPLATE_STEPS));
  db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'campaign')`)
    .run('Yılbaşı Daveti', JSON.stringify(NEWYEAR_TEMPLATE_STEPS));
  setSetting('seed_version', SEED_VERSION);
} else if (getSetting('seed_version') !== SEED_VERSION) {
  // Eski kurulumlar: "Standart Karşılama" şablonunu ve otel adını güncelle, yılbaşı şablonunu ekle
  db.prepare(`UPDATE templates SET steps = ?, updated_at = datetime('now','localtime') WHERE name = 'Standart Karşılama'`)
    .run(JSON.stringify(DEFAULT_TEMPLATE_STEPS));
  if (getSetting('hotel_name') === 'Asmalı Konak') setSetting('hotel_name', 'Asmalı Konak Cave Suites');
  db.prepare(`UPDATE templates SET steps = ?, updated_at = datetime('now','localtime') WHERE name = 'Yılbaşı Daveti'`)
    .run(JSON.stringify(NEWYEAR_TEMPLATE_STEPS));
  if (!db.prepare(`SELECT 1 FROM templates WHERE kind = 'campaign'`).get()) {
    db.prepare(`INSERT INTO templates(name, steps, is_default, kind) VALUES(?, ?, 0, 'campaign')`)
      .run('Yılbaşı Daveti', JSON.stringify(NEWYEAR_TEMPLATE_STEPS));
  }
  setSetting('seed_version', SEED_VERSION);
}
