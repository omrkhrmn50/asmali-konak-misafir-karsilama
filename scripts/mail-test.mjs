/**
 * Mail gönderimini dener: node scripts/mail-test.mjs adres@ornek.com
 * Yalnızca verilen adrese kısa bir deneme maili gönderir.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sendMail, status, setSettingsReader, ROOT } from '../server/mail.js';

// Panelden girilen ayarları (kiracı/uygulama kimliği, adresler) yalnızca okuyarak kullan
const dbFile = path.join(process.env.DATA_DIR || path.join(ROOT, 'data'), 'konak.db');
if (fs.existsSync(dbFile)) {
  try { const db = new DatabaseSync(dbFile, { readOnly: true }); const q = db.prepare('SELECT value FROM settings WHERE key = ?'); setSettingsReader((k) => q.get(k)?.value || ''); } catch {}
}

const to = process.argv[2];
if (!to) { console.log('Kullanım: scripts\\mail-test.bat adres@ornek.com'); process.exit(1); }
const s = status();
if (!s.configured) { console.error('Mail gönderimi kurulmamış. Eksik: ' + s.missing_labels.join(', ')); process.exit(1); }
console.log(`Gönderen: ${s.from} · Yanıtla adresi: ${s.reply_to} · Alıcı: ${to}`);
try {
  await sendMail({
    to, subject: 'Misafir paneli · deneme maili',
    html: `<p>Bu bir deneme mailidir. Misafir panelinin Microsoft Graph ile mail gönderimi çalışıyor.</p><p style="color:#888">Gönderim: ${new Date().toLocaleString('tr-TR')}</p>`,
  });
  console.log('Gönderildi. Gelen kutusunu (ve gereksiz klasörünü) kontrol edin; "Yanıtla"ya basınca ' + s.reply_to + ' görünmeli.');
  process.exit(0);
} catch (e) { console.error(e.message); process.exit(1); }
