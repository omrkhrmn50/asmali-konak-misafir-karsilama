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
};

let client = null;
let restartTimer = null;

/** Önce CHROME_PATH, sonra puppeteer'ın indirdiği Chrome, sonra sistemde kurulu Chrome/Edge. */
function findBrowser() {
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
  if (browser) {
    puppeteer.executablePath = browser;
    console.log('[whatsapp] Tarayıcı:', browser);
  } else {
    console.warn('[whatsapp] Kurulu Chrome/Edge bulunamadı; puppeteer varsayılanı denenecek.');
  }

  const c = new Client({
    authStrategy: new LocalAuth({ clientId: 'resepsiyon', dataPath: path.join(DATA_DIR, 'session') }),
    puppeteer,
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
  c.on('ready', () => {
    const info = c.info;
    setState({
      status: 'ready',
      qr: null,
      error: null,
      readyAt: Date.now(),
      me: { number: info?.wid?.user || '', name: info?.pushname || '' },
    });
  });
  c.on('message', (msg) => {
    try {
      if (msg.fromMe || !msg.from || !msg.from.endsWith('@c.us')) return;
      events.emit('inbound', { phone: msg.from.replace('@c.us', ''), body: msg.body || '' });
    } catch {}
  });
  c.on('disconnected', (reason) => {
    setState({ status: 'disconnected', qr: null, me: null, error: 'Bağlantı kesildi: ' + reason });
    scheduleRestart(3000);
  });
  return c;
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
  setState({ status: 'starting', qr: null, me: null, error: null });
  client = buildClient();
  try {
    await client.initialize();
  } catch (err) {
    setState({ status: 'error', error: 'WhatsApp başlatılamadı: ' + (err?.message || err) });
    scheduleRestart(10000);
  }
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
  await client.sendMessage(chatId, text);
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
