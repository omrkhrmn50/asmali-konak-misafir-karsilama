/**
 * Haftalık rapor e-postası: her hafta seçilen gün ve saatte (varsayılan Pazartesi 09:00) bir önceki haftanın
 * (Pazartesi–Pazar) Sohbet Raporu'nu PDF eki olarak satış ekibine gönderir.
 *
 * Gönderim: .env'de Microsoft Graph ayarlıysa server/mail.js (önerilen; Microsoft 365'te SMTP kapalı), değilse paneldeki SMTP.
 *
 * Ayarlar (Ayarlar → Haftalık rapor e-postası):
 *   mail_smtp_host / mail_smtp_port / mail_smtp_user / mail_smtp_pass (gizli) / mail_from
 *   weekly_report_enabled, weekly_report_to, weekly_report_cc, weekly_report_day (1=Pzt … 7=Paz), weekly_report_hour
 *   weekly_report_last (son gönderilen haftanın Pazartesi tarihi), weekly_report_last_result
 */
import nodemailer from 'nodemailer';
import { HOTEL, getSetting, setSetting } from './db.js';
import { chatReport } from './chatreport.js';
import { reportHtml } from './reportprint.js';
import { findBrowser } from './whatsapp.js';
import * as mail from './mail.js';

mail.setSettingsReader(getSetting);   // panelden girilen kiracı/uygulama kimliği ve adresler

const p2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const tr = (s) => { const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
const money = (o) => Object.entries(o || {}).filter(([, v]) => v).map(([c, v]) => `${num(v)} ${c}`).join(' + ') || '—';
function dur(min) {
  if (min == null || !isFinite(min)) return '—';
  if (min < 1) return '1 dk altı';
  if (min < 60) return `${Math.round(min)} dk`;
  if (min < 1440) { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} sa ${m} dk` : `${h} sa`; }
  return `${(min / 1440).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} gün`;
}
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** "a@x.com; b@y.com, Murat Bey <m@z.com>" → geçerli adres listesi (geçersizler ayrı) */
export function parseList(s) {
  const ok = [], bad = [];
  for (const part of String(s || '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = part.match(/<([^>]+)>/); const addr = (m ? m[1] : part).trim();
    (EMAIL_RE.test(addr) ? ok : bad).push(addr);
  }
  return { ok: [...new Set(ok.map((a) => a.toLowerCase()))], bad };
}

/** Verilen andan önceki tam hafta: Pazartesi–Pazar */
export function lastWeek(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (d.getDay() + 6) % 7;                 // 0 = Pazartesi
  const thisMon = new Date(d); thisMon.setDate(d.getDate() - dow);
  const from = new Date(thisMon); from.setDate(thisMon.getDate() - 7);
  const to = new Date(thisMon); to.setDate(thisMon.getDate() - 1);
  return { from: ymd(from), to: ymd(to), weekKey: ymd(thisMon) };
}

function transport() {
  const host = getSetting('mail_smtp_host'), user = getSetting('mail_smtp_user'), pass = getSetting('mail_smtp_pass');
  if (!host || !user || !pass) throw new Error(`E-posta gönderimi kurulmamış: Microsoft 365 (.env) eksik: ${mail.missing().join(', ')} — ya da SMTP ayarlarını doldurun`);
  const port = Number(getSetting('mail_smtp_port')) || 587;
  return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass }, connectionTimeout: 30000, greetingTimeout: 30000, socketTimeout: 60000 });
}

/** Rapor sayfasını PDF'e çevirir (WhatsApp'ın kullandığı Chrome ile, ayrı bir görünmez pencerede). */
async function toPdf(html) {
  const { default: puppeteer } = await import('puppeteer');
  const exe = findBrowser();
  const browser = await puppeteer.launch({ headless: true, ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox', '--disable-gpu'] });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 60000 });
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } }));
  } finally { await browser.close().catch(() => {}); }
}

function summaryHtml(d, hotel, from, to) {
  const K = d.kpi;
  const waiting = d.rows.filter((r) => r.waiting_since).length;
  const row = (l, v) => `<tr><td style="padding:6px 14px 6px 0;color:#555">${l}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`;
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1d1d1f;line-height:1.5">
    <p>Merhaba,</p>
    <p><b>${esc(hotel)}</b> WhatsApp satış ve müşteri iletişimi raporu (<b>${tr(from)} – ${tr(to)}</b>) ektedir. Haftanın kısa özeti:</p>
    <table style="border-collapse:collapse;margin:8px 0 14px">
      ${row('Sohbet', num(K.conversations))}
      ${row('Satış', `${num(K.sold)} · ${money(K.revenue)}`)}
      ${row('Satışa dönüş oranı', `%${num(K.conversion)}`)}
      ${row('İlk yanıt süresi (medyan)', dur(K.first_rt_median))}
      ${row('15 dakika içinde yanıt', `%${num(K.within_15)}`)}
      ${row('Hâlâ otelden yanıt bekleyen', num(waiting))}
    </table>
    <p>Ayrıntılı rapor (satışlar, açık teklifler, yanıt bekleyen müşteriler, kaybedilen talepler) ekteki PDF dosyasındadır.</p>
    <p style="color:#888;font-size:12px">Bu e-posta ${esc(hotel)} WhatsApp panelinden her hafta otomatik gönderilir. Rapor yalnızca WhatsApp yazışmalarını kapsar.</p>
  </div>`;
}

let sending = false;
/** Raporu gönderir. test=true: yalnızca testTo adresine, "[Deneme]" konusu ile. */
export async function sendWeekly({ now = new Date(), test = false, testTo = '' } = {}) {
  if (sending) throw new Error('Rapor şu an gönderiliyor, lütfen bekleyin');
  sending = true;
  try {
    const { from, to, weekKey } = lastWeek(now);
    const hotel = getSetting('hotel_name') || HOTEL.name || '';
    const toList = test ? parseList(testTo) : parseList(getSetting('weekly_report_to'));
    const ccList = test ? { ok: [], bad: [] } : parseList(getSetting('weekly_report_cc'));
    if (!toList.ok.length) throw new Error(test ? 'Deneme için geçerli bir e-posta adresi yazın' : 'Alıcı (Kime) adresi yok');
    if (toList.bad.length || ccList.bad.length) throw new Error('Geçersiz e-posta adresi: ' + [...toList.bad, ...ccList.bad].join(', '));
    const graph = mail.isConfigured();
    const tp = graph ? null : transport();
    const d = chatReport({ from, to });
    const html = reportHtml({ from, to });
    let attachment;
    try { attachment = { filename: `WhatsApp-Raporu-${from}_${to}.pdf`, content: await toPdf(html), contentType: 'application/pdf' }; }
    catch (e) { console.warn('[weekly-mail] PDF oluşturulamadı, HTML eklenecek:', e.message); attachment = { filename: `WhatsApp-Raporu-${from}_${to}.html`, content: html, contentType: 'text/html' }; }
    const subject = `${test ? '[Deneme] ' : ''}${hotel} · Haftalık WhatsApp Satış Raporu · ${tr(from)} – ${tr(to)}`;
    let info;
    if (graph) info = { messageId: 'graph', ...(await mail.sendMail({ to: toList.ok, cc: ccList.ok, subject, html: summaryHtml(d, hotel, from, to), attachments: [attachment] })) };
    else {
      const fromAddr = getSetting('mail_from') || getSetting('mail_smtp_user');
      info = await tp.sendMail({ from: { name: `${hotel} Satış Raporu`, address: fromAddr }, to: toList.ok, cc: ccList.ok, subject, html: summaryHtml(d, hotel, from, to), attachments: [attachment] });
    }
    const result = { at: new Date().toISOString(), ok: true, test, from, to, recipients: toList.ok.length + ccList.ok.length, attachment: attachment.contentType === 'application/pdf' ? 'PDF' : 'HTML', via: graph ? 'Microsoft 365' : 'SMTP', id: info.messageId };
    if (!test) setSetting('weekly_report_last', weekKey);
    setSetting('weekly_report_last_result', JSON.stringify(result));
    console.log('[weekly-mail] gönderildi', result);
    return result;
  } catch (e) {
    setSetting('weekly_report_last_result', JSON.stringify({ at: new Date().toISOString(), ok: false, test, error: e.message }));
    console.error('[weekly-mail]', e.message);
    throw e;
  } finally { sending = false; }
}

/** Her 10 dakikada bir: gün/saat geldiyse ve bu hafta gönderilmediyse gönderir (sunucu kapalıysa açılınca gönderir). */
let lastFailAt = 0;
async function check() {
  if (getSetting('weekly_report_enabled') !== '1' || sending) return;
  const now = new Date();
  const day = Number(getSetting('weekly_report_day')) || 1, hour = Number(getSetting('weekly_report_hour') || 9);
  const { weekKey } = lastWeek(now);
  if (getSetting('weekly_report_last') === weekKey) return;
  const dow = ((now.getDay() + 6) % 7) + 1;   // 1 = Pazartesi
  if (dow < day || (dow === day && now.getHours() < hour)) return;
  if (Date.now() - lastFailAt < 60 * 60 * 1000) return;   // hata olduysa saatte bir yeniden dene
  try { await sendWeekly({ now }); } catch { lastFailAt = Date.now(); }
}

export function startWeeklyMail() {
  setTimeout(() => check().catch(() => {}), 60 * 1000);
  setInterval(() => check().catch(() => {}), 10 * 60 * 1000);
}

export function registerRoutes(app) {
  app.get('/api/settings/mail-status', (_req, res) => res.json(mail.status()));
  app.post('/api/settings/weekly-mail/test', async (req, res) => {
    try { res.json(await sendWeekly({ test: true, testTo: String(req.body?.to || '') })); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/settings/weekly-mail/send-now', async (_req, res) => {
    try { res.json(await sendWeekly({})); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
}
