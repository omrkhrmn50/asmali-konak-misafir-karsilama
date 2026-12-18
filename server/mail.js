/**
 * E-posta gönderimi — Microsoft Graph, uygulama kimliği + SERTİFİKA ile (istemci parolası ve SMTP kullanılmaz;
 * Microsoft 365'te SMTP kimlik doğrulaması kapalı).
 *
 * Yalnızca GÖNDERİM yapılır; posta kutusu okunmaz. Gönderen kutusu (MAIL_FROM) helpdesk'e bağlı olduğu için
 * her mailde "Yanıtla" adresi (replyTo) MAIL_REPLY_TO'ya ayarlanır; MAIL_REPLY_TO boşsa gönderim yapılmaz.
 *
 * Proje kökündeki .env dosyası (git'e girmez). Kiracı/uygulama kimliği ve adresler .env'de boşsa
 * panelden girilen ayarlar kullanılır (mail_azure_tenant, mail_azure_client, mail_graph_from, mail_reply_to):
 *   AZURE_TENANT_ID        Microsoft 365 kiracı kimliği
 *   AZURE_CLIENT_ID        BU PROJE için açılan uygulama kaydının kimliği (izin: yalnızca Mail.Send, Application)
 *   AZURE_CERT_THUMBPRINT  sertifika parmak izi (SHA-1, 40 karakter; ya da SHA-256, 64 karakter)
 *   AZURE_CERT_KEY         özel anahtar PEM dosyasının yolu (scripts\mail-sertifika.bat üretir: data\mail\mail-key.pem)
 *   MAIL_FROM              gönderen kutusu, ör. helpdesk@…
 *   MAIL_REPLY_TO          "Yanıtla"ya basılınca gidecek adres (otelin resepsiyon adresi)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch {}   // .env yoksa sorun değil

const GRAPH = 'https://graph.microsoft.com/v1.0';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
/** Panelden (Ayarlar → Haftalık rapor e-postası) girilebilen değerler. .env'de doluysa .env önceliklidir. */
export const PANEL_KEYS = { AZURE_TENANT_ID: 'mail_azure_tenant', AZURE_CLIENT_ID: 'mail_azure_client', MAIL_FROM: 'mail_graph_from', MAIL_REPLY_TO: 'mail_reply_to' };
const LABELS = { AZURE_TENANT_ID: 'Kiracı (tenant) kimliği', AZURE_CLIENT_ID: 'Uygulama (client) kimliği', MAIL_FROM: 'Gönderen kutu', MAIL_REPLY_TO: '"Yanıtla" adresi',
  AZURE_CERT_THUMBPRINT: 'Sertifika parmak izi (.env)', AZURE_CERT_KEY: 'Sertifika anahtarı (.env)' };
let readSetting = () => '';
/** Sunucu açılışında db.getSetting verilir; böylece panelden girilen değerler kullanılır. */
export function setSettingsReader(fn) { readSetting = typeof fn === 'function' ? fn : () => ''; }
const env = (k) => {
  const v = String(process.env[k] || '').trim();
  if (v || !PANEL_KEYS[k]) return v;
  try { return String(readSetting(PANEL_KEYS[k]) || '').trim(); } catch { return ''; }
};
/** Değer .env'den mi panelden mi geliyor (panelde alanı kilitlemek için) */
export const fromEnv = () => Object.fromEntries(Object.keys(PANEL_KEYS).map((k) => [PANEL_KEYS[k], !!String(process.env[k] || '').trim()]));
const keyPath = () => { const p = env('AZURE_CERT_KEY'); return p ? path.resolve(ROOT, p) : ''; };

/** Eksik ayarların listesi (boşsa gönderime hazır). Gizli değer içermez. */
export function missing() {
  const m = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CERT_THUMBPRINT', 'AZURE_CERT_KEY', 'MAIL_FROM', 'MAIL_REPLY_TO'].filter((k) => !env(k));
  if (env('AZURE_CERT_KEY') && !fs.existsSync(keyPath())) m.push('AZURE_CERT_KEY (dosya bulunamadı)');
  if (env('AZURE_CLIENT_ID') && !GUID.test(env('AZURE_CLIENT_ID'))) m.push('AZURE_CLIENT_ID (geçersiz)');
  if (env('AZURE_TENANT_ID') && !GUID.test(env('AZURE_TENANT_ID')) && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(env('AZURE_TENANT_ID'))) m.push('AZURE_TENANT_ID (geçersiz)');
  for (const k of ['MAIL_FROM', 'MAIL_REPLY_TO']) if (env(k) && !EMAIL_RE.test(env(k))) m.push(`${k} (geçersiz)`);
  return m;
}
export const isConfigured = () => missing().length === 0;
/** Panelde gösterilecek durum (gizli değer yok) */
export const status = () => {
  const m = missing();
  return { configured: m.length === 0, missing: m, missing_labels: m.map((k) => { const [key, ...rest] = k.split(' '); return (LABELS[key] || key) + (rest.length ? ' ' + rest.join(' ') : ''); }),
    cert_ready: !!env('AZURE_CERT_THUMBPRINT') && !!env('AZURE_CERT_KEY') && fs.existsSync(keyPath()), from: env('MAIL_FROM'), reply_to: env('MAIL_REPLY_TO'), from_env: fromEnv() };
};

let app = null, appKey = '';
async function token() {
  const { ConfidentialClientApplication } = await import('@azure/msal-node');
  const thumb = env('AZURE_CERT_THUMBPRINT').replace(/[^0-9a-f]/gi, '');
  const sig = `${env('AZURE_TENANT_ID')}|${env('AZURE_CLIENT_ID')}|${thumb}|${keyPath()}`;
  if (!app || appKey !== sig) {
    app = new ConfidentialClientApplication({
      auth: {
        clientId: env('AZURE_CLIENT_ID'),
        authority: `https://login.microsoftonline.com/${env('AZURE_TENANT_ID')}`,
        clientCertificate: { ...(thumb.length === 64 ? { thumbprintSha256: thumb } : { thumbprint: thumb }), privateKey: fs.readFileSync(keyPath(), 'utf8') },
      },
    });
    appKey = sig;
  }
  let r;
  try { r = await app.acquireTokenByClientCredential({ scopes: ['https://graph.microsoft.com/.default'] }); }
  catch (e) {
    const msg = String(e?.errorMessage || e?.message || e);
    const code = (msg.match(/AADSTS(\d+)/) || [])[1];
    const tr = { '90002': 'Kiracı (tenant) kimliği bulunamadı — panelde yanlış girilmiş olabilir',
      '900023': 'Kiracı (tenant) kimliği geçersiz', '700016': 'Uygulama (istemci) kimliği bu kiracıda bulunamadı',
      '700038': 'Uygulama (istemci) kimliği geçersiz', '700027': 'Sertifika Azure\'daki uygulama kaydına yüklenmemiş ya da parmak izi tutmuyor',
      '7000222': 'Sertifikanın süresi dolmuş', '7000215': 'Sertifika reddedildi' }[code];
    throw new Error(tr ? `${tr} (AADSTS${code})` : `Microsoft oturumu açılamadı: ${msg.split(' Trace ID')[0].slice(0, 300)}`);
  }   // MSAL jetonu kendisi önbellekler
  if (!r?.accessToken) throw new Error('Microsoft oturum anahtarı (token) alınamadı');
  return r.accessToken;
}

const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,;\n]+/)).map((s) => String(s).trim()).filter(Boolean);
const recips = (v) => list(v).map((a) => { if (!EMAIL_RE.test(a)) throw new Error(`Geçersiz e-posta adresi: ${a}`); return { emailAddress: { address: a } }; });

/**
 * Mail gönderir. attachments: [{ filename, content: Buffer|string, contentType }] (toplam ~3 MB altı).
 * Hata durumunda anlaşılır Türkçe mesajla Error fırlatır.
 */
export async function sendMail({ to, cc = [], bcc = [], subject, html, text, attachments = [] }) {
  const miss = missing();
  if (miss.length) throw new Error(`E-posta gönderimi kurulmamış; eksik: ${status().missing_labels.join(', ')}`);
  const replyTo = recips(env('MAIL_REPLY_TO'));
  if (!replyTo.length) throw new Error('MAIL_REPLY_TO boş: "Yanıtla" adresi olmadan mail gönderilmez');
  const toR = recips(to);
  if (!toR.length) throw new Error('Alıcı adresi yok');
  const message = {
    subject: String(subject || ''),
    body: html != null ? { contentType: 'HTML', content: String(html) } : { contentType: 'Text', content: String(text || '') },
    toRecipients: toR, ccRecipients: recips(cc), bccRecipients: recips(bcc),
    replyTo,
    attachments: attachments.map((a) => ({
      '@odata.type': '#microsoft.graph.fileAttachment', name: a.filename, contentType: a.contentType || 'application/octet-stream',
      contentBytes: Buffer.isBuffer(a.content) ? a.content.toString('base64') : Buffer.from(String(a.content), 'utf8').toString('base64'),
    })),
  };
  const res = await fetch(`${GRAPH}/users/${encodeURIComponent(env('MAIL_FROM'))}/sendMail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, saveToSentItems: true }),
    signal: AbortSignal.timeout(60000),
  });
  if (res.status === 202) return { ok: true, from: env('MAIL_FROM'), recipients: toR.length + message.ccRecipients.length + message.bccRecipients.length };
  let detail = ''; try { const j = await res.json(); detail = j?.error?.message || j?.error?.code || ''; } catch {}
  const hint = res.status === 403 ? ' (uygulamanın Mail.Send izni yönetici onayı almamış ya da Exchange erişim politikası bu kutuya izin vermiyor)'
    : res.status === 404 ? ' (MAIL_FROM kutusu bulunamadı)' : res.status === 401 ? ' (sertifika / kimlik bilgileri reddedildi)' : '';
  throw new Error(`Mail gönderilemedi: HTTP ${res.status}${detail ? ' · ' + detail : ''}${hint}`);
}
