/**
 * E-posta gönderimi — Microsoft Graph, uygulama kimliği + SERTİFİKA ile (istemci parolası ve SMTP kullanılmaz;
 * Microsoft 365'te SMTP kimlik doğrulaması kapalı).
 *
 * Yalnızca GÖNDERİM yapılır; posta kutusu okunmaz. Gönderen kutusu (MAIL_FROM) helpdesk'e bağlı olduğu için
 * her mailde "Yanıtla" adresi (replyTo) MAIL_REPLY_TO'ya ayarlanır; MAIL_REPLY_TO boşsa gönderim yapılmaz.
 *
 * Proje kökündeki .env dosyası (git'e girmez):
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
const env = (k) => String(process.env[k] || '').trim();
const keyPath = () => { const p = env('AZURE_CERT_KEY'); return p ? path.resolve(ROOT, p) : ''; };

/** Eksik ayarların listesi (boşsa gönderime hazır). Gizli değer içermez. */
export function missing() {
  const m = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CERT_THUMBPRINT', 'AZURE_CERT_KEY', 'MAIL_FROM', 'MAIL_REPLY_TO'].filter((k) => !env(k));
  if (env('AZURE_CERT_KEY') && !fs.existsSync(keyPath())) m.push('AZURE_CERT_KEY (dosya bulunamadı)');
  return m;
}
export const isConfigured = () => missing().length === 0;
/** Panelde gösterilecek durum (gizli değer yok) */
export const status = () => ({ configured: isConfigured(), missing: missing(), from: env('MAIL_FROM'), reply_to: env('MAIL_REPLY_TO') });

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
  const r = await app.acquireTokenByClientCredential({ scopes: ['https://graph.microsoft.com/.default'] });   // MSAL jetonu kendisi önbellekler
  if (!r?.accessToken) throw new Error('Microsoft oturum anahtarı (token) alınamadı');
  return r.accessToken;
}

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,;\n]+/)).map((s) => String(s).trim()).filter(Boolean);
const recips = (v) => list(v).map((a) => { if (!EMAIL_RE.test(a)) throw new Error(`Geçersiz e-posta adresi: ${a}`); return { emailAddress: { address: a } }; });

/**
 * Mail gönderir. attachments: [{ filename, content: Buffer|string, contentType }] (toplam ~3 MB altı).
 * Hata durumunda anlaşılır Türkçe mesajla Error fırlatır.
 */
export async function sendMail({ to, cc = [], bcc = [], subject, html, text, attachments = [] }) {
  const miss = missing();
  if (miss.length) throw new Error(`E-posta gönderimi kurulmamış; .env dosyasında eksik: ${miss.join(', ')}`);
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
