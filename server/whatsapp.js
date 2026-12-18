import { EventEmitter } from 'node:events';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
import pkg from 'whatsapp-web.js';
import QRCode from 'qrcode';
import { DATA_DIR } from './db.js';

const require = createRequire(import.meta.url);
const { Client, LocalAuth } = pkg;

export const events = new EventEmitter();
events.setMaxListeners(100);

export const state = {
  status: 'starting',   // starting | qr | authenticating | ready | disconnected | error
  qr: null,             // data URL
  me: null,             // { number, name }
  error: null,
  readyAt: null,
  updatedAt: Date.now(),
  browserPath: null,
  startedAt: null,
  attempts: 0,
  counters: { message: 0, lid: 0, cus: 0, other: 0, inbound: 0, unresolved: 0 },
};

let client = null;
let restartTimer = null;

/** Önce CHROME_PATH, sonra puppeteer'ın indirdiği Chrome, sonra sistemde kurulu Chrome/Edge. */
export function findBrowser() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  try {
    const pptrPath = require('puppeteer').executablePath();
    if (pptrPath) candidates.push(pptrPath);
  } catch {}
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  if (process.platform === 'win32') {
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Chromium', 'Application', 'chrome.exe'),
      path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge');
  }
  return candidates.find((p) => { try { return p && fs.existsSync(p); } catch { return false; } }) || null;
}

function setState(patch) {
  Object.assign(state, patch, { updatedAt: Date.now() });
  events.emit('state', { ...state });
}

function markReady(c, why) {
  if (c !== client || state.status === 'ready') return;
  const info = c.info;
  console.log('[whatsapp] hazır (' + why + ')');
  setState({
    status: 'ready',
    readyVia: why,
    qr: null,
    error: null,
    readyAt: Date.now(),
    me: { number: info?.wid?.user || '', name: info?.pushname || '' },
  });
}

/**
 * Bazı WhatsApp Web sürümlerinde "ready" olayı hiç gelmiyor, ama bağlantı kurulmuş ve mesajlar akıyor.
 * Durum "Doğrulanıyor"da kaldıysa WhatsApp'a doğrudan bağlı mı diye sorar; bağlıysa hazır işaretler.
 */
async function checkConnected(why) {
  const c = client;
  if (!c || !['starting', 'authenticating'].includes(state.status)) return false;
  try {
    const st = await Promise.race([c.getState(), new Promise((r) => setTimeout(() => r(null), 10000))]);
    const hasApi = await c.pupPage?.evaluate(() => typeof window.WWebJS !== 'undefined').catch(() => false);
    // c.info, kütüphane mesaj dinleyicilerini kurmaya geçtiğinde atanır; o yoksa hazır deme (mesajlar gelmez), bekçi yeniden başlatsın
    if (st === 'CONNECTED' && hasApi && c.info) { markReady(c, why); return true; }
  } catch {}
  return false;
}

function buildClient() {
  const puppeteer = {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-zygote',
    ],
  };
  const browser = findBrowser();
  state.browserPath = browser;
  if (browser) {
    puppeteer.executablePath = browser;
    console.log('[whatsapp] Tarayıcı:', browser);
  } else {
    console.warn('[whatsapp] Kurulu Chrome/Edge bulunamadı; puppeteer varsayılanı denenecek.');
  }
  puppeteer.protocolTimeout = 180000;

  const c = new Client({
    authStrategy: new LocalAuth({ clientId: 'resepsiyon', dataPath: path.join(DATA_DIR, 'session') }),
    puppeteer,
    authTimeoutMs: 120000,
    qrMaxRetries: 0,
    webVersionCache: { type: 'none' },
  });

  c.on('qr', async (qr) => {
    const dataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 320, color: { dark: '#1d1d1f', light: '#ffffff' } });
    setState({ status: 'qr', qr: dataUrl, me: null, error: null });
  });
  c.on('loading_screen', () => setState({ status: 'authenticating', qr: null }));
  c.on('authenticated', () => setState({ status: 'authenticating', qr: null, error: null }));
  c.on('auth_failure', (msg) => {
    setState({ status: 'error', error: 'Kimlik doğrulama başarısız: ' + msg });
    scheduleRestart(5000);
  });
  c.on('ready', () => markReady(c, 'ready olayı'));
  c.on('message', async (msg) => {
    try {
      state.counters.message++;
      if (state.status !== 'ready') checkConnected('mesaj geldi');
      if (msg.fromMe || !msg.from) return;
      if (!isRealMessage(msg)) { state.counters.ignored = (state.counters.ignored || 0) + 1; return; } // isim değişikliği vb. bildirim
      const kind = msg.from.endsWith('@c.us') ? 'cus' : msg.from.endsWith('@lid') ? 'lid' : 'other';
      state.counters[kind]++;
      if (kind === 'other') return;                       // grup, yayın, durum vb.
      const phone = await resolvePhone(msg.from);
      if (!phone) { state.counters.unresolved++; console.warn('[whatsapp] numara çözülemedi:', msg.from); return; }
      state.counters.inbound++;
      events.emit('inbound', describeMessage(msg, phone));
    } catch (e) { console.warn('[whatsapp] gelen mesaj işlenemedi:', e.message); }
  });
  // Telefondan / WhatsApp Web'den elle yazılan yanıtlar da gelen kutusunda görünsün
  c.on('message_create', async (msg) => {
    try {
      if (!msg.fromMe || !msg.to || !/@(c\.us|lid)$/.test(msg.to)) return;
      if (!isRealMessage(msg)) return;
      const phone = await resolvePhone(msg.to);
      if (phone) events.emit('outbound', describeMessage(msg, phone));
    } catch {}
  });
  c.on('disconnected', (reason) => {
    setState({ status: 'disconnected', qr: null, me: null, error: 'Bağlantı kesildi: ' + reason });
    scheduleRestart(3000);
  });
  return c;
}

/**
 * WhatsApp 2025'ten beri birçok sohbeti telefon numarası (…@c.us) yerine LID kimliğiyle (…@lid) gönderiyor.
 * LID'i telefon numarasına çevirir; sonuç önbelleğe alınır.
 */
const lidCache = new Map();
export async function resolvePhone(wid) {
  wid = String(wid || '');
  if (wid.endsWith('@c.us')) return wid.replace('@c.us', '');
  if (!wid.endsWith('@lid')) return null;
  if (lidCache.has(wid)) return lidCache.get(wid);
  let phone = null;
  try {
    const r = await client.getContactLidAndPhone([wid]);
    const pn = r?.[0]?.pn;
    if (pn) phone = String(pn).replace('@c.us', '').replace(/\D/g, '') || null;
  } catch (e) { console.warn('[whatsapp] LID çözümleme hatası:', e.message); }
  if (!phone) {
    try { const c = await client.getContactById(wid); if (c?.number) phone = String(c.number).replace(/\D/g, ''); } catch {}
  }
  if (phone) lidCache.set(wid, phone);
  return phone;
}

/**
 * Gerçek kullanıcı mesajı türleri. İsim/profil fotoğrafı değişikliği, güvenlik kodu değişti,
 * arama kaydı, silinen mesaj gibi sistem bildirimleri (notification, notification_template,
 * e2e_notification, gp2, call_log, protocol, revoked …) bu listede olmadığı için yok sayılır.
 */
const REAL_TYPES = new Set(['chat', 'image', 'video', 'audio', 'ptt', 'document', 'sticker', 'location', 'vcard', 'multi_vcard',
  'buttons_response', 'list_response', 'template_button_reply', 'interactive', 'poll_creation', 'product', 'order']);
export function isRealMessage(msg) {
  if (!msg || !REAL_TYPES.has(msg.type || 'chat')) return false;
  if ((msg.type || 'chat') === 'chat' && !String(msg.body || '').trim()) return false;
  return true;
}

const MEDIA_TYPES = { image: 'image', video: 'video', audio: 'audio', ptt: 'audio', document: 'document', sticker: 'sticker' };
/** Gelen/giden WhatsApp mesajını sade bir kayda çevirir. */
export function describeMessage(msg, phone) {
  const other = msg.fromMe ? msg.to : msg.from;
  return {
    phone: phone || String(other || '').replace('@c.us', ''),
    body: msg.body || '',
    name: msg._data?.notifyName || '',
    waId: msg.id?._serialized || null,
    ts: (msg.timestamp || Math.floor(Date.now() / 1000)) * 1000,
    type: msg.type || 'chat',
    mediaType: MEDIA_TYPES[msg.type] || '',
    hasMedia: !!msg.hasMedia,
    fromMe: !!msg.fromMe,
    msg,
  };
}

/** Bir numaranın son mesajlarını WhatsApp'tan çeker (gelen kutusu geçmişi). */
export async function fetchHistory(phoneDigits, limit = 50) {
  const chatId = await resolveChatId(phoneDigits);
  const chat = await client.getChatById(chatId);
  const msgs = await chat.fetchMessages({ limit });
  return msgs.filter(isRealMessage).map((m) => describeMessage(m, phoneDigits));
}

/** Gelen mesajın sohbetinde, bu mesaj dışında daha önceki gerçek mesaj sayısı (0 = ilk kez yazıyor). */
export async function priorMessages(msg, waId) {
  if (!msg?.getChat) return 0;
  const chat = await Promise.race([msg.getChat(), new Promise((_, rej) => setTimeout(() => rej(new Error('zaman aşımı')), 15000))]);
  const list = await Promise.race([chat.fetchMessages({ limit: 20 }), new Promise((_, rej) => setTimeout(() => rej(new Error('zaman aşımı')), 15000))]);
  return list.filter((m) => isRealMessage(m) && m.id?._serialized !== waId && (m.timestamp || 0) <= (msg.timestamp || Infinity)).length;
}

/** Son sohbetler (grup hariç) – gelen kutusunu ilk kez doldurmak için. */
export async function recentChats(limit = 40) {
  if (!isReady()) throw new Error('WhatsApp bağlı değil');
  const chats = await client.getChats();
  const picked = chats
    .filter((c) => !c.isGroup && ['c.us', 'lid'].includes(c.id?.server))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, limit);
  const out = [];
  for (const c of picked) {
    const phone = await resolvePhone(c.id._serialized);
    if (!phone) continue;
    if (c.lastMessage && !isRealMessage(c.lastMessage)) continue;   // son hareket yalnızca bildirimse (isim değişikliği vb.) alma
    out.push({
      phone, name: c.name || '', unread: c.unreadCount || 0,
      lastBody: c.lastMessage?.body || '', lastTs: (c.timestamp || 0) * 1000, lastFromMe: !!c.lastMessage?.fromMe,
      lastWaId: c.lastMessage?.id?._serialized || null, lastType: c.lastMessage?.type || 'chat',
    });
  }
  return out;
}

/** Medyayı indirir: { mimetype, data(base64), filename } veya null. */
export async function downloadMedia(msg) {
  try { return await msg.downloadMedia(); } catch { return null; }
}

function scheduleRestart(ms) {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => start(true), ms);
}

export async function start(force = false) {
  if (client && !force) return;
  if (client) {
    try { await client.destroy(); } catch {}
    client = null;
  }
  setState({ status: 'starting', qr: null, me: null, error: null, startedAt: Date.now(), attempts: state.attempts + 1 });
  client = buildClient();
  try {
    await client.initialize();
  } catch (err) {
    const msg = err?.message || String(err);
    console.error('[whatsapp] başlatılamadı:', msg);
    setState({ status: 'error', error: 'WhatsApp başlatılamadı: ' + msg });
    scheduleRestart(15000);
  }
}

// Bekçi: 3 dakikadan uzun süre "starting/authenticating" durumunda kalırsa yeniden başlat
setInterval(async () => {
  if (['starting', 'authenticating'].includes(state.status) && state.startedAt && Date.now() - state.startedAt > 45000) {
    if (await checkConnected('bekçi kontrolü')) return;
  }
  if (['starting', 'authenticating'].includes(state.status) && state.startedAt && Date.now() - state.startedAt > 180000) {
    console.warn('[whatsapp] bekçi: takıldı, yeniden başlatılıyor');
    setState({ status: 'error', error: 'WhatsApp Web 3 dakikada yüklenemedi; yeniden deneniyor' });
    start(true);
  }
}, 30000);

/** Chrome/Edge sürümünü kurulum klasöründeki sürüm dizininden okur (Windows) veya --version ile (diğer). */
function browserVersion(p) {
  if (!p) return null;
  try {
    const dir = path.dirname(p);
    const v = fs.readdirSync(dir).filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d)).sort((a, b) => Number(b.split('.')[0]) - Number(a.split('.')[0]))[0];
    if (v) return v;
  } catch {}
  try { return require('node:child_process').execFileSync(p, ['--version'], { timeout: 5000 }).toString().trim(); } catch {}
  return null;
}

export const SCREENSHOT_PATH = path.join(DATA_DIR, 'son-ekran.png');
/** Tarayıcının o an gösterdiği sayfanın görüntüsünü data/son-ekran.png'ye kaydeder. */
export async function screenshot() {
  const page = client?.pupPage;
  if (!page) throw new Error('Tarayıcı sayfası henüz yok');
  await page.screenshot({ path: SCREENSHOT_PATH, fullPage: false });
  let title = '', url = '';
  try { title = await page.title(); url = page.url(); } catch {}
  return { path: SCREENSHOT_PATH, title, url };
}

/** Sunucudan WhatsApp Web'e erişim ve tarayıcı kontrolü (panelde tanılama için). */
export async function diagnostics() {
  const out = {
    browserPath: state.browserPath,
    browserExists: !!(state.browserPath && fs.existsSync(state.browserPath)),
    browserVersion: browserVersion(state.browserPath),
    status: state.status,
    error: state.error,
    attempts: state.attempts,
    counters: state.counters,
    startedAgoSec: state.startedAt ? Math.round((Date.now() - state.startedAt) / 1000) : null,
    node: process.version,
    platform: `${process.platform} ${os.release()}`,
    web: null,
  };
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const r = await fetch('https://web.whatsapp.com/', { method: 'HEAD', redirect: 'manual', signal: ctrl.signal });
    clearTimeout(timer);
    out.web = { ok: true, status: r.status, ms: Date.now() - t0 };
  } catch (e) {
    out.web = { ok: false, error: e?.cause?.code || e?.message || String(e), ms: Date.now() - t0 };
  }
  return out;
}

export function isReady() {
  return state.status === 'ready' && client;
}

export async function resolveChatId(phoneDigits) {
  if (!isReady()) throw new Error('WhatsApp bağlı değil');
  const id = await client.getNumberId(phoneDigits);
  if (!id) throw new Error('Bu numara WhatsApp kullanmıyor');
  return id._serialized;
}

export async function sendText(phoneDigits, text, { typing = false } = {}) {
  const chatId = await resolveChatId(phoneDigits);
  if (typing) {
    try {
      const chat = await client.getChatById(chatId);
      await chat.sendStateTyping();
      await new Promise((r) => setTimeout(r, Math.min(4000, 800 + text.length * 25)));
      await chat.clearState();
    } catch {}
  }
  const sent = await client.sendMessage(chatId, text);
  return sent?.id?._serialized || null;
}

export async function logout() {
  if (!client) return;
  try { await client.logout(); } catch {}
  try { await client.destroy(); } catch {}
  client = null;
  setState({ status: 'disconnected', qr: null, me: null, error: null });
  scheduleRestart(1500);
}

export async function restart() {
  await start(true);
}
