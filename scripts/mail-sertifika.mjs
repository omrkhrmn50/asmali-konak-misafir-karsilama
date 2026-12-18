/**
 * Mail gönderimi (Microsoft Graph) için sertifika üretir. Ek program gerekmez (yalnızca Node.js).
 *
 *   data\mail\mail-key.pem   ÖZEL ANAHTAR — bu makineden çıkmaz, kimseyle paylaşılmaz, git'e girmez
 *   data\mail\mail-cert.cer  AÇIK sertifika — Azure'daki uygulama kaydına yüklenen dosya
 *
 * .env içinde AZURE_CERT_KEY ve AZURE_CERT_THUMBPRINT yoksa ekler (başka satıra dokunmaz).
 * Var olan anahtarın üzerine yazmaz; yenilemek için: node scripts/mail-sertifika.mjs --yenile
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data', 'mail');
const KEY = path.join(DIR, 'mail-key.pem'), CER = path.join(DIR, 'mail-cert.cer');
const YEARS = 2;

// ── Basit DER kodlayıcı ──
const len = (n) => n < 0x80 ? Buffer.from([n]) : (() => { const b = []; while (n) { b.unshift(n & 0xff); n >>= 8; } return Buffer.from([0x80 | b.length, ...b]); })();
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const oid = (s) => { const a = s.split('.').map(Number); const out = [40 * a[0] + a[1]]; for (const v of a.slice(2)) { const b = [v & 0x7f]; let x = v >> 7; while (x) { b.unshift((x & 0x7f) | 0x80); x >>= 7; } out.push(...b); } return tlv(0x06, Buffer.from(out)); };
const int = (buf) => tlv(0x02, buf[0] & 0x80 ? Buffer.concat([Buffer.from([0]), buf]) : buf);
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
const utc = (d) => tlv(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const NULL = Buffer.from([0x05, 0x00]);

function selfSigned(cn, privateKey, publicKey) {
  const name = seq(set(seq(oid('2.5.4.3'), utf8(cn))));
  const alg = seq(oid('1.2.840.113549.1.1.11'), NULL);              // sha256WithRSAEncryption
  const serial = crypto.randomBytes(16); serial[0] &= 0x7f;
  const now = new Date(Date.now() - 5 * 60 * 1000), end = new Date(now); end.setFullYear(end.getFullYear() + YEARS);
  const tbs = seq(
    tlv(0xa0, int(Buffer.from([2]))),                                 // v3
    int(serial), alg, name, seq(utc(now), utc(end)), name,
    publicKey.export({ type: 'spki', format: 'der' }),
  );
  const sig = crypto.sign('sha256', tbs, privateKey);
  return { der: seq(tbs, alg, tlv(0x03, Buffer.from([0]), sig)), end };
}

function setEnv(lines, key, value) {
  if (lines.some((l) => l.trim().startsWith(key + '='))) return false;
  lines.push(`${key}=${value}`); return true;
}

const renew = process.argv.includes('--yenile');
fs.mkdirSync(DIR, { recursive: true });
if (fs.existsSync(KEY) && !renew) {
  console.log('Bu makinede zaten bir mail sertifikası var:\n  ' + CER + '\nYenisini üretmek için: node scripts\\mail-sertifika.mjs --yenile');
  const der = fs.readFileSync(CER);
  console.log('\nParmak izi (SHA-1, Azure\'da görünen): ' + crypto.createHash('sha1').update(der).digest('hex').toUpperCase());
  process.exit(0);
}

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const cn = `misafir-paneli-mail-${(process.env.COMPUTERNAME || 'sunucu').toLowerCase()}`;
const { der, end } = selfSigned(cn, privateKey, publicKey);
if (!new crypto.X509Certificate(der).verify(publicKey)) throw new Error('Sertifika doğrulanamadı');

fs.writeFileSync(KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
fs.writeFileSync(CER, der);
const sha1 = crypto.createHash('sha1').update(der).digest('hex').toUpperCase();

const envFile = path.join(ROOT, '.env');
const lines = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').split(/\r?\n/).filter((l, i, a) => l || i < a.length - 1) : [];
let changed = setEnv(lines, 'AZURE_CERT_KEY', 'data/mail/mail-key.pem');
if (renew) { const i = lines.findIndex((l) => l.trim().startsWith('AZURE_CERT_THUMBPRINT=')); if (i >= 0) { lines[i] = `AZURE_CERT_THUMBPRINT=${sha1}`; changed = true; } }
changed = setEnv(lines, 'AZURE_CERT_THUMBPRINT', sha1) || changed;
for (const k of ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'MAIL_FROM', 'MAIL_REPLY_TO']) changed = setEnv(lines, k, '') || changed;
if (changed) fs.writeFileSync(envFile, lines.join('\r\n') + '\r\n');

console.log(`
Sertifika üretildi (geçerlilik: ${end.toLocaleDateString('tr-TR')} tarihine kadar).

  Azure'a yüklenecek dosya : ${CER}
  Parmak izi (SHA-1)       : ${sha1}
  Özel anahtar             : ${KEY}
                             (bu dosya bu makinede kalır; kopyalamayın, kimseye göndermeyin)

Sonraki adımlar:
  1) Azure portal > Uygulama kayıtları > (bu proje için açılan kayıt) > Sertifikalar ve gizli diziler
     > Sertifikalar > Sertifika yükle: yukarıdaki .cer dosyasını seçin.
     Azure'da görünen parmak izi yukarıdakiyle aynı olmalı.
  2) ${envFile} dosyasında AZURE_TENANT_ID, AZURE_CLIENT_ID, MAIL_FROM ve MAIL_REPLY_TO değerlerini doldurun.
  3) Deneme: scripts\\mail-test.bat adres@ornek.com
`);
