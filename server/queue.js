import { db, getSetting, setSetting } from './db.js';
import { detectLang } from './lang.js';
import * as wa from './whatsapp.js';

const TICK_MS = 1500;
const MAX_ATTEMPTS = 3;
let lastSentAt = 0;
let busy = false;

export function renderTemplate(body, guest) {
  const hotel = getSetting('hotel_name');
  const fmt = (d) => {
    if (!d) return '—';
    const [y, m, day] = d.split('-');
    return y && m && day ? `${day}.${m}.${y}` : d;
  };
  const vars = {
    ad: guest.first_name || '',
    soyad: guest.last_name || '',
    adsoyad: [guest.first_name, guest.last_name].filter(Boolean).join(' '),
    hitap: guest.title || '',
    hitapli: guest.title ? `${guest.first_name} ${guest.title}`.trim() : [guest.first_name, guest.last_name].filter(Boolean).join(' '),
    oda: guest.room || '—',
    otel: hotel,
    giris: fmt(guest.checkin),
    cikis: fmt(guest.checkout),
    tarih: new Date().toLocaleDateString('tr-TR'),
  };
  return body
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`))
    .replace(/[ \t]+([,.!?])/g, '$1')  // "Ad  ," gibi boşlukları temizle
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function enqueueGuest(guest, template) {
  const steps = JSON.parse(template.steps);
  const stepDelay = Number(getSetting('step_delay_sec')) || 0;
  let offset = 0;
  const ins = db.prepare(
    'INSERT INTO messages(guest_id, phone, step_index, body, scheduled_at) VALUES(?, ?, ?, ?, ?)'
  );
  const now = Date.now();
  steps.forEach((s, i) => {
    const d = s.delay != null && s.delay !== '' ? Number(s.delay) : stepDelay;
    if (i > 0) offset += d * 1000;
    const body = renderTemplate(s.body, guest);
    if (body) ins.run(guest.id, guest.phone, i, body, now + offset);
  });
}

export function isBlocked(phone) {
  return !!db.prepare('SELECT 1 FROM blocklist WHERE phone = ?').get(phone);
}

/**
 * Kampanya alıcılarını hız sınırı, saat aralığı ve günlük limite göre zamana yayar.
 * Dönen değer: planlanan son gönderim zamanı (epoch ms).
 */
export function scheduleCampaign(campaign, recipients, template) {
  const steps = JSON.parse(template.steps);
  const gap = Math.max(5, Number(campaign.gap_sec) || Number(getSetting('campaign_gap_sec')) || 45) * 1000;
  const dailyLimit = Math.max(1, Number(getSetting('campaign_daily_limit')) || 150);
  const hStart = Math.min(23, Math.max(0, Number(getSetting('campaign_hour_start')) || 0));
  const hEnd = Math.min(24, Math.max(hStart + 1, Number(getSetting('campaign_hour_end')) || 24));
  const stepDelay = (Number(getSetting('step_delay_sec')) || 0) * 1000;

  const ins = db.prepare(
    `INSERT INTO messages(guest_id, campaign_id, recipient_id, phone, step_index, body, scheduled_at, priority)
     VALUES(NULL, ?, ?, ?, ?, ?, ?, 1)`
  );

  let t = Math.max(Date.now(), Number(campaign.start_at) || Date.now());
  let dayKey = null, dayCount = 0;
  const fitWindow = (ms) => {
    const d = new Date(ms);
    if (d.getHours() < hStart) { d.setHours(hStart, 0, 0, 0); return d.getTime(); }
    if (d.getHours() >= hEnd) { d.setDate(d.getDate() + 1); d.setHours(hStart, 0, 0, 0); return d.getTime(); }
    return ms;
  };
  let last = t;
  for (const r of recipients) {
    t = fitWindow(t);
    const key = new Date(t).toDateString();
    if (key !== dayKey) { dayKey = key; dayCount = 0; }
    if (dayCount >= dailyLimit) {
      const d = new Date(t); d.setDate(d.getDate() + 1); d.setHours(hStart, 0, 0, 0);
      t = d.getTime(); dayKey = new Date(t).toDateString(); dayCount = 0;
    }
    let offset = 0;
    steps.forEach((s, i) => {
      const d = s.delay != null && s.delay !== '' ? Number(s.delay) * 1000 : stepDelay;
      if (i > 0) offset += d;
      const body = renderTemplate(s.body, r);
      if (body) ins.run(campaign.id, r.id, r.phone, i, body, t + offset);
    });
    last = t + offset;
    dayCount++;
    t += gap + offset;
  }
  return last;
}

export function refreshCampaignStatus(campaignId) {
  if (!campaignId) return;
  const c = db.prepare('SELECT status FROM campaigns WHERE id = ?').get(campaignId);
  if (!c || ['cancelled', 'paused'].includes(c.status)) return;
  const open = db.prepare(`SELECT COUNT(*) c FROM messages WHERE campaign_id = ? AND status IN ('pending','sending')`).get(campaignId).c;
  db.prepare('UPDATE campaigns SET status = ? WHERE id = ?').run(open ? 'active' : 'done', campaignId);
}

export function enqueueDirect(phone, body, source = '') {
  db.prepare('INSERT INTO messages(guest_id, phone, step_index, body, scheduled_at, source) VALUES(NULL, ?, 0, ?, ?, ?)')
    .run(phone, body, Date.now(), source);
}

/** Şablonun (kind = reply) adımlarını bir numaraya doğrudan kuyruğa alır. */
export function enqueueReply(phone, template, source = 'reply') {
  const steps = JSON.parse(template.steps);
  const stepDelay = Number(getSetting('step_delay_sec')) || 0;
  const ins = db.prepare('INSERT INTO messages(guest_id, phone, step_index, body, scheduled_at, source) VALUES(NULL, ?, ?, ?, ?, ?)');
  let offset = 0;
  steps.forEach((s, i) => {
    if (i > 0) offset += (s.delay != null && s.delay !== '' ? Number(s.delay) : stepDelay) * 1000;
    const body = renderTemplate(s.body, {});
    if (body) ins.run(phone, i, body, Date.now() + offset, source);
  });
  return steps.length;
}

/**
 * Otomatik yanıt: gelen mesaja mesai saatine göre "karşılama" ya da "mesai dışı" şablonuyla cevap verir.
 * Yalnızca YENİ kişilere gider: bu numarayla daha önce hiç yazışılmışsa (panel kaydı, WhatsApp sohbet geçmişi,
 * misafir kaydı, gönderilmiş karşılama/kampanya) otomatik mesaj gitmez.
 */
async function maybeAutoReply(phone, body, waId = null, msg = null) {
  // Son karar Ayarlar → Otomatik Yanıt kartında gösterilir (neden yanıt verilmediği anlaşılsın diye)
  const note = (decision, reason) => {
    setSetting('auto_reply_last', JSON.stringify({ phone, at: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19), body: String(body || '').slice(0, 60), decision, reason }));
    console.log('[auto-reply]', phone, decision, reason || '');
    return decision === 'sent';
  };
  if (getSetting('auto_reply') !== '1') return note('skipped', 'Otomatik yanıt kapalı');
  if (isBlocked(phone)) return note('skipped', 'Numara engel listesinde');
  const sentBefore = db.prepare(`SELECT source, created_at FROM messages WHERE phone = ? AND status IN ('sent','pending','sending') ORDER BY id DESC LIMIT 1`).get(phone);
  if (sentBefore) return note('skipped', `Daha önce bu numaraya mesaj gönderilmiş (${sentBefore.source || 'karşılama'} · ${sentBefore.created_at})`);
  const ours = db.prepare(`SELECT source, ts FROM chat_messages WHERE phone = ? AND direction = 'out' ORDER BY ts DESC LIMIT 1`).get(phone);
  if (ours) return note('skipped', `Daha önce yazışılmış kişi (${ours.source === 'phone' ? 'telefondan' : 'panelden'} mesaj gönderilmiş)`);
  const earlier = db.prepare(`SELECT 1 FROM chat_messages WHERE phone = ? AND direction = 'in' AND (wa_id IS NULL OR wa_id != ?) LIMIT 1`).get(phone, waId || '');
  if (earlier) return note('skipped', 'Daha önce yazışılmış kişi (önceki mesajı var)');
  try { if (db.prepare(`SELECT 1 FROM guests WHERE phone = ? LIMIT 1`).get(phone)) return note('skipped', 'Kayıtlı misafir'); } catch {}
  // Panel kurulmadan önceki ya da panele düşmemiş yazışmalar: WhatsApp'taki sohbet geçmişine bak
  try {
    const prior = await wa.priorMessages(msg, waId);
    if (prior) return note('skipped', `Daha önce yazışılmış kişi (WhatsApp geçmişinde ${prior} mesaj var)`);
  } catch (e) { console.warn('[auto-reply] WhatsApp geçmişi okunamadı:', e.message); }
  const h = new Date().getHours();
  const start = Number(getSetting('auto_reply_hour_start')) || 0;
  const end = Number(getSetting('auto_reply_hour_end')) || 24;
  const inHours = h >= start && h < end;
  const key = inHours ? 'auto_reply_template_id' : 'auto_reply_afterhours_template_id';
  const getTpl = (k) => { const id = Number(getSetting(k)); return id ? db.prepare(`SELECT * FROM templates WHERE id = ?`).get(id) : null; };
  // Yabancı dilde yazana İngilizce şablon (seçilmemişse Türkçe olana düşer)
  const foreign = detectLang(body) === 'foreign';
  const tpl = (foreign && getTpl(key + '_en')) || getTpl(key);
  if (!tpl) return note('skipped', `${inHours ? 'Mesai içi' : 'Mesai dışı'} yanıt şablonu seçilmemiş`);
  enqueueReply(phone, tpl, 'auto');
  wa.events.emit('message', { status: 'queued', phone, auto: true });
  return note('sent', `${inHours ? 'Mesai içi' : 'Mesai dışı'}${foreign ? ' · yabancı dil' : ''} · "${tpl.name}" kuyruğa alındı`);
}

async function tick() {
  if (busy || !wa.isReady()) return;
  const gap = (Number(getSetting('guest_gap_sec')) || 0) * 1000;
  const now = Date.now();
  const next = db.prepare(
    `SELECT * FROM messages WHERE status = 'pending' AND scheduled_at <= ?
     ORDER BY priority ASC, scheduled_at ASC, id ASC LIMIT 1`
  ).get(now);
  if (!next) return;

  // Engel listesindeki numaraya gönderme
  if (isBlocked(next.phone)) {
    db.prepare(`UPDATE messages SET status='cancelled', error='Alıcı iptal etti (engel listesi)' WHERE id = ?`).run(next.id);
    refreshCampaignStatus(next.campaign_id);
    wa.events.emit('message', { id: next.id, status: 'cancelled', campaign_id: next.campaign_id });
    return;
  }

  // Farklı bir misafire/alıcıya geçerken minimum bekleme uygula (spam görünümünü azaltır)
  const prev = db.prepare(
    `SELECT guest_id, recipient_id FROM messages WHERE status = 'sent' ORDER BY sent_at DESC, id DESC LIMIT 1`
  ).get();
  const sameTarget = prev && (next.guest_id ? prev.guest_id === next.guest_id : prev.recipient_id === next.recipient_id);
  if (prev && !sameTarget && now - lastSentAt < gap) return;

  busy = true;
  db.prepare(`UPDATE messages SET status='sending', attempts = attempts + 1 WHERE id = ?`).run(next.id);
  wa.events.emit('message', { id: next.id, status: 'sending' });
  try {
    const waId = await wa.sendText(next.phone, next.body, { typing: getSetting('typing_simulation') === '1' });
    db.prepare(`UPDATE messages SET status='sent', error=NULL, sent_at=datetime('now','localtime') WHERE id = ?`).run(next.id);
    lastSentAt = Date.now();
    refreshCampaignStatus(next.campaign_id);
    wa.events.emit('message', { id: next.id, status: 'sent', campaign_id: next.campaign_id });
    wa.events.emit('queue:sent', { ...next, waId, source: next.source || (next.campaign_id ? 'campaign' : next.guest_id ? 'welcome' : '') });
  } catch (err) {
    const msg = err?.message || String(err);
    const permanent = /WhatsApp kullanmıyor/i.test(msg) || next.attempts + 1 >= MAX_ATTEMPTS;
    if (permanent) {
      db.prepare(`UPDATE messages SET status='failed', error=? WHERE id = ?`).run(msg, next.id);
      wa.events.emit('queue:failed', { ...next, error: msg });
      // Aynı misafirin/alıcının kalan adımlarını da iptal et
      if (next.guest_id) {
        db.prepare(`UPDATE messages SET status='cancelled', error='Önceki adım başarısız'
                    WHERE guest_id = ? AND status = 'pending'`).run(next.guest_id);
      } else if (next.recipient_id) {
        db.prepare(`UPDATE messages SET status='cancelled', error='Önceki adım başarısız'
                    WHERE recipient_id = ? AND status = 'pending'`).run(next.recipient_id);
      }
      refreshCampaignStatus(next.campaign_id);
      wa.events.emit('message', { id: next.id, status: 'failed', error: msg, campaign_id: next.campaign_id });
    } else {
      db.prepare(`UPDATE messages SET status='pending', error=?, scheduled_at=? WHERE id = ?`)
        .run(msg, Date.now() + 8000, next.id);
      wa.events.emit('message', { id: next.id, status: 'retry', error: msg });
    }
  } finally {
    busy = false;
  }
}

// Türkçe büyük İ/I, JS'in /i bayrağıyla eşleşmez; önce Türkçe kurallarla küçült
const trLower = (t) => String(t || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr');
const OPTOUT = /^\s*(iptal|ıptal|dur|stop|çık|cik|unsubscribe|istemiyorum)\s*[.!]*\s*$/;

export function startWorker() {
  // Sunucu yeniden başladıysa 'sending' takılı kalanları geri al
  db.prepare(`UPDATE messages SET status='pending' WHERE status='sending'`).run();

  // Gelen "İPTAL" yanıtlarını engel listesine al
  wa.events.on('inbound', ({ phone, body, waId, msg }) => {
    if (!OPTOUT.test(trLower(body))) { maybeAutoReply(phone, body, waId, msg).catch((e) => console.error('[auto-reply]', e.message)); return; }
    db.prepare(`INSERT OR IGNORE INTO blocklist(phone, reason) VALUES(?, 'Misafir İPTAL yazdı')`).run(phone);
    const r = db.prepare(`UPDATE messages SET status='cancelled', error='Alıcı iptal etti'
                          WHERE phone = ? AND status = 'pending' AND campaign_id IS NOT NULL`).run(phone);
    for (const c of db.prepare(`SELECT DISTINCT campaign_id FROM messages WHERE phone = ? AND campaign_id IS NOT NULL`).all(phone)) refreshCampaignStatus(c.campaign_id);
    wa.events.emit('message', { status: 'blocked', phone, cancelled: r.changes });
    console.log('[optout]', phone, 'engel listesine alındı');
  });
  setInterval(() => tick().catch((e) => console.error('[queue]', e)), TICK_MS);
}
