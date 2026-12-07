/**
 * Masaüstü uygulaması (PWA) için HTTPS.
 * Chrome/Edge "Uygulama olarak yükle"yi yalnızca güvenli adreste gösterir. Sunucu ilk açılışta kendi yerel sertifika
 * otoritesini (CA) ve sunucu sertifikasını OpenSSL ile üretir (data/https), 3443 portunda HTTPS dinler.
 * Bilgisayarlar CA'yı bir kez "Güvenilen Kök" deposuna ekler (/kurulum sayfasındaki masaustu-kur.bat).
 * OpenSSL: Windows'ta Git for Windows ile gelir (C:\Program Files\Git\usr\bin\openssl.exe).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { DATA_DIR, HOTEL, getSetting } from './db.js';

const DIR = path.join(DATA_DIR, 'https');
export const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443;
export const state = { enabled: false, port: HTTPS_PORT, error: null, sans: [] };
export const CA_PATH = path.join(DIR, 'ca.crt');

function findOpenssl() {
  const c = [process.env.OPENSSL];
  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    c.push(path.join(pf, 'Git', 'usr', 'bin', 'openssl.exe'), path.join(pf, 'Git', 'mingw64', 'bin', 'openssl.exe'), 'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe');
  }
  c.push('openssl');
  for (const p of c.filter(Boolean)) { try { execFileSync(p, ['version'], { stdio: 'ignore', timeout: 5000 }); return p; } catch {} }
  return null;
}
/** Sunucunun adresleri: localhost, bilgisayar adı ve tüm IPv4 adresleri (yerel ağ + Tailscale) */
export function localNames() {
  const ips = new Set(['127.0.0.1']);
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' || a.family === 4) ips.add(a.address);
  const host = os.hostname().toLowerCase();
  const dns = [...new Set(['localhost', host, host.split('.')[0]])].filter(Boolean);
  return { ips: [...ips].sort(), dns };
}

function ensureCerts() {
  const ossl = findOpenssl();
  if (!ossl) throw new Error('OpenSSL bulunamadı (Git for Windows kurulu olmalı)');
  fs.mkdirSync(DIR, { recursive: true });
  const run = (args) => execFileSync(ossl, args, { cwd: DIR, stdio: 'pipe', timeout: 60000 });
  const hotel = String(getSetting('hotel_name') || HOTEL.name).replace(/[^\w .-]/g, '').slice(0, 40) || 'Otel';
  if (!fs.existsSync(path.join(DIR, 'ca.key')) || !fs.existsSync(CA_PATH)) {
    run(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '3650', '-keyout', 'ca.key', '-out', 'ca.crt',
      '-subj', `/O=${hotel}/CN=${hotel} Panel Yerel Sertifika`, '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
    try { fs.unlinkSync(path.join(DIR, 'server.crt')); } catch {}
  }
  const { ips, dns } = localNames();
  const sanLine = [...dns.map((d) => `DNS:${d}`), ...ips.map((i) => `IP:${i}`)].join(',');
  state.sans = [...dns, ...ips];
  const sanFile = path.join(DIR, 'san.txt');
  const current = fs.existsSync(sanFile) ? fs.readFileSync(sanFile, 'utf8') : '';
  const certFile = path.join(DIR, 'server.crt');
  const old = fs.existsSync(certFile) && Date.now() - fs.statSync(certFile).mtimeMs > 700 * 864e5;   // ~2 yılda bir yenile
  if (current !== sanLine || !fs.existsSync(certFile) || old) {
    fs.writeFileSync(path.join(DIR, 'ext.cnf'), `basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=${sanLine}\n`);
    run(['req', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-keyout', 'server.key', '-out', 'server.csr', '-subj', `/O=${hotel}/CN=${dns[1] || 'localhost'}`]);
    run(['x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'server.crt', '-days', '825', '-sha256', '-extfile', 'ext.cnf']);
    fs.writeFileSync(sanFile, sanLine);
    console.log('[https] Sunucu sertifikası üretildi:', state.sans.join(', '));
  }
  return { key: fs.readFileSync(path.join(DIR, 'server.key')), cert: fs.readFileSync(certFile) };
}

function openFirewall() {
  if (process.platform !== 'win32') return;
  const name = 'Misafir Karsilama HTTPS';
  try { execFileSync('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${name}`], { stdio: 'ignore' }); return; } catch {}
  try { execFileSync('netsh', ['advfirewall', 'firewall', 'add', 'rule', `name=${name}`, 'dir=in', 'action=allow', 'protocol=TCP', `localport=${HTTPS_PORT}`, 'profile=any'], { stdio: 'ignore' }); console.log('[https] Güvenlik duvarında', HTTPS_PORT, 'portu açıldı'); }
  catch { console.warn('[https] Güvenlik duvarı kuralı eklenemedi; scripts\\sunucu-ag-izni.bat çalıştırın'); }
}

export function start(app) {
  if (process.env.HTTPS === '0' || getSetting('https_enabled') === '0') return;
  try {
    const creds = ensureCerts();
    const srv = https.createServer(creds, app);
    srv.on('error', (e) => { state.enabled = false; state.error = e.code === 'EADDRINUSE' ? `${HTTPS_PORT} portu kullanımda` : e.message; console.warn('[https]', state.error); });
    srv.listen(HTTPS_PORT, () => { state.enabled = true; console.log(`  Masaüstü (HTTPS): https://localhost:${HTTPS_PORT}`); });
    openFirewall();
  } catch (e) { state.error = e.message; console.warn('[https] başlatılamadı:', e.message); }
}

// ---------- Kurulum sayfası (şifresiz: yalnızca kamuya açık CA sertifikası ve yönergeler) ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function installBat(host) {
  const url = `https://${host}:${HTTPS_PORT}/`;
  const certUrl = `http://${host}:${process.env.PORT || 3000}/kurulum/sertifika.crt`;
  return [
    '@echo off', 'chcp 65001 >nul', 'title Panel masaustu kurulumu',
    'net session >nul 2>&1', 'if %errorlevel% neq 0 (',
    '  powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"', '  exit /b', ')',
    'echo.', `echo  ${esc(getSetting('hotel_name'))} panel - masaustu uygulamasi kurulumu`, 'echo.',
    'set "CRT=%TEMP%\\panel-yerel-ca.crt"',
    `powershell -NoProfile -Command "Invoke-WebRequest -UseBasicParsing -Uri '${certUrl}' -OutFile '%CRT%'"`,
    'if not exist "%CRT%" ( echo Sertifika indirilemedi. Sunucuya erisimi kontrol edin. & pause & exit /b 1 )',
    'certutil -addstore -f Root "%CRT%" >nul', 'if %errorlevel% neq 0 ( echo Sertifika eklenemedi. & pause & exit /b 1 )',
    'echo  [OK] Guvenlik sertifikasi eklendi.', 'echo.',
    'echo  Simdi tarayici acilacak. Adres cubugunun sagindaki "Uygulamayi yukle" simgesine tiklayin',
    'echo  (veya menu ... ^> Uygulamalar ^> Bu siteyi uygulama olarak yukle).', 'echo.',
    `if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" ( start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" "${url}" ) else ( start "" "${url}" )`,
    'timeout /t 8 >nul', '',
  ].join('\r\n');
}
function page(req) {
  const host = req.hostname;
  const httpsUrl = `https://${host}:${HTTPS_PORT}/`;
  const hotel = esc(getSetting('hotel_name'));
  const logo = HOTEL.logo?.full ? `<img src="${HOTEL.logo.full}" style="height:48px">` : `<div style="font-size:40px">${HOTEL.emoji || '🏨'}</div>`;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Masaüstü uygulaması · ${hotel}</title>
  <style>body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f5f5f7;color:#1d1d1f;margin:0;padding:32px 16px}main{max-width:720px;margin:auto;background:#fff;border-radius:22px;padding:32px;box-shadow:0 12px 40px rgba(0,0,0,.08)}
  h1{font-size:24px;margin:16px 0 6px}h2{font-size:17px;margin:26px 0 8px}p,li{line-height:1.55}.muted{color:#6e6e73}.btn{display:inline-block;padding:11px 18px;border-radius:12px;background:#0071e3;color:#fff;text-decoration:none;font-weight:600;margin:6px 8px 6px 0}.btn.alt{background:#e8e8ed;color:#1d1d1f}
  ol{padding-left:20px}code{background:#f2f2f5;padding:2px 6px;border-radius:6px}.ok{background:#e9f7ef;border-radius:12px;padding:12px 14px}.warn{background:#fff4e5;border-radius:12px;padding:12px 14px}</style></head>
  <body><main>${logo}<h1>Paneli masaüstü uygulaması olarak kurun</h1><p class="muted">${hotel} paneli bilgisayarınızda kendi simgesiyle, ayrı bir pencerede açılır; tarayıcı sekmeleri arasında kaybolmaz.</p>
  ${state.enabled ? '' : `<p class="warn">Sunucuda güvenli bağlantı (HTTPS) şu an çalışmıyor${state.error ? ': ' + esc(state.error) : ''}. Bilgi işlem sorumlusuna iletin.</p>`}
  <h2>Windows (Edge / Chrome) — önerilen</h2><ol>
    <li><a class="btn" href="/kurulum/masaustu-kur.bat" download>⬇︎ masaustu-kur.bat dosyasını indir</a><br><span class="muted">İndirilen dosyaya çift tıklayın, “Evet” deyin (yönetici izni bir kez istenir). Sunucunun güvenlik sertifikasını bilgisayara ekler ve paneli güvenli adreste açar.</span></li>
    <li>Açılan pencerede adres çubuğunun sağındaki <b>“Uygulamayı yükle”</b> simgesine tıklayın (Edge: ⋯ → Uygulamalar → <i>Bu siteyi uygulama olarak yükle</i>; Chrome: ⋮ → <i>Kaydet ve paylaş → Sayfayı uygulama olarak yükle</i>).</li>
    <li>Masaüstünde ve Başlat menüsünde panel simgesi oluşur. Bundan sonra oradan açın.</li></ol>
  <p class="muted">Güvenli adres: <code>${esc(httpsUrl)}</code></p>
  <h2>Elle kurulum</h2><ol><li><a class="btn alt" href="/kurulum/sertifika.crt" download>Sertifikayı indir</a> → çift tıklayın → <b>Sertifika Yükle</b> → <i>Yerel Makine</i> → <i>Tüm sertifikaları aşağıdaki depolamada sakla</i> → <b>Güvenilen Kök Sertifika Yetkilileri</b>.</li>
    <li>Tarayıcıyı kapatıp açın ve <a href="${esc(httpsUrl)}">${esc(httpsUrl)}</a> adresine gidin, ardından yukarıdaki 2. adım.</li></ol>
  <h2>Mac</h2><p>Sertifikayı indirip çift tıklayın, Anahtar Zinciri'nde “Her zaman güven” seçin; sonra Chrome/Edge ile güvenli adresi açıp uygulama olarak yükleyin.</p>
  <h2>Telefon</h2><p>Android Chrome: ⋮ → <b>Ana ekrana ekle</b>. iPhone Safari: Paylaş → <b>Ana Ekrana Ekle</b>. Telefonlarda sertifika gerekmez.</p>
  <p class="ok">Sertifika yalnızca bu otel sunucusu için geçerlidir ve otel ağı içinde kullanılır; internet bağlantınızı etkilemez.</p></main></body></html>`;
}

export function registerPublicRoutes(app) {
  app.get('/kurulum', (req, res) => res.type('html').send(page(req)));
  app.get('/kurulum/sertifika.crt', (_req, res) => {
    if (!fs.existsSync(CA_PATH)) return res.status(404).send('Sertifika henüz yok');
    res.setHeader('Content-Type', 'application/x-x509-ca-cert');
    res.setHeader('Content-Disposition', 'attachment; filename="panel-yerel-ca.crt"');
    res.send(fs.readFileSync(CA_PATH));
  });
  app.get('/kurulum/masaustu-kur.bat', (req, res) => {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="masaustu-kur.bat"');
    res.send(installBat(req.hostname));
  });
}
