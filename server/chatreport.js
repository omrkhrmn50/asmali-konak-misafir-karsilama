/**
 * Sohbet performansı raporu: her WhatsApp sohbeti için yanıt süreleri ve sonuç (satış / kayıp / boş …).
 *
 * Yanıt süresi: müşterinin bir "turu" (bizden yanıt almadan art arda yazdığı mesajlar) ilk mesajından,
 * personelin (panel, hızlı yanıt veya telefondan) yazdığı ilk yanıta kadar geçen süre.
 * Otomatik yanıt, karşılama ve toplu gönderimler yanıt sayılmaz.
 *
 * Sonuç: personel sohbette elle seçerse o geçerlidir; seçmezse bağlı rezervasyon, MICE etkinliği ve talep kartından
 * otomatik çıkarılır; hiçbiri yoksa son hareketin üzerinden 7 gün geçmişse "Boş sohbet" sayılır.
 *
 * Yapay zekâ analizi (ai.js) varsa: müşterinin yanıt gerektirmeyen mesajları (teşekkür, "tamam", bilgi verme) yanıt
 * süresine ve "yanıt bekliyor"a girmez; sohbetin bitip bitmediği ve sonucu yapay zekânın değerlendirmesinden alınır.
 */
import { db, getSetting } from './db.js';
import { totals as miceTotals } from './mice.js';
import { aiMap, TOPICS } from './ai.js';
import { staffMatcher } from './staff.js';

export const OUTCOMES = {
  sold: 'Satış yapıldı',
  negotiation: 'Teklif / görüşme sürüyor',
  open: 'Yeni / devam ediyor',
  lost: 'Satış olmadı',
  empty: 'Boş sohbet',
  other: 'Satış dışı (misafir, tedarikçi vb.)',
};
export const MANUAL_OUTCOMES = ['sold', 'negotiation', 'lost', 'empty', 'other'];
const AUTO_SOURCES = new Set(['auto', 'welcome', 'campaign', 'test']);
const STALE_DAYS = 7;
export const BUCKETS = [
  ['5 dk içinde', 5], ['5–15 dk', 15], ['15–60 dk', 60], ['1–4 saat', 240], ['4–24 saat', 1440], ['24 saatten uzun', Infinity],
];

/**
 * Kapanış / teşekkür mesajı mı? ("Tamamdır teşekkürler", "ok 👍", "Thank you!", yalnızca emoji veya çıkartma)
 * Bizim yanıtımızdan sonra gelen böyle bir mesaj yeni bir "yanıt bekleyen tur" başlatmaz.
 */
const ACK_WORD = /^(tesekk\w*|tsk\w*|tşk\w*|sagol\w*|sag|ol|olun|eyvallah|tamam\w*|tmm|tm|ok|okey|okay|oki|okk|peki|anladim|anlasildi|oldu|super|harika|mukemmel|guzel|cok|cokk|gercekten|iyi|gunler|aksamlar|geceler|calismalar|gorusmek|gorusuruz|uzere|rica|ederim|ederiz|kolay|gelsin|hayirli|allah|razi|olsun|selametle|thanks?|thank|you|thx|ty|tq|tnx|great|perfect|nice|good|day|night|have|a|alright|cool|wonderful|awesome|appreciated?|danke|schon|schoen|vielen|dank|merci|beaucoup|gracias|grazie|obrigad\w*|spasibo|спасибо|большое|shukran|xie|xiexie|谢谢|감사합니다)$/;
const fold = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u');
export function isAck(m) {
  if (m.media_type === 'sticker') return true;
  if (m.media_type) return false;
  const text = fold(m.body).replace(/[\p{P}\p{S}\p{Extended_Pictographic}\u200d\ufe0f]/gu, ' ').trim();
  if (!text) return !!String(m.body || '').trim();                 // yalnızca emoji / işaret
  const words = text.split(/\s+/);
  return words.length <= 8 && words.every((w) => ACK_WORD.test(w));
}

/** Para birimi yazımını birleştirir: TL / ₺ / tl → TRY, € → EUR, $ → USD, £ → GBP */
export const normCur = (c) => { const s = String(c || '').trim().toUpperCase(); return { TL: 'TRY', '₺': 'TRY', YTL: 'TRY', '€': 'EUR', EURO: 'EUR', '$': 'USD', '£': 'GBP' }[s] || s; };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const startMs = (d) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day).getTime(); };
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

/** İki an arasındaki sürenin yalnızca mesai saatlerine düşen kısmı (ms). */
export function businessMs(a, b, hs, he) {
  if (!(b > a) || !(he > hs)) return Math.max(0, b - a);
  let total = 0;
  const d = new Date(a); d.setHours(0, 0, 0, 0);
  for (let guard = 0; d.getTime() < b && guard < 400; guard++) {
    const s = new Date(d); s.setHours(hs, 0, 0, 0);
    const e = new Date(d); e.setHours(he, 0, 0, 0);
    const lo = Math.max(a, s.getTime()), hi = Math.min(b, e.getTime());
    if (hi > lo) total += hi - lo;
    d.setDate(d.getDate() + 1);
  }
  return total;
}

/** Sohbetin sonucu: elle seçilen ya da bağlı kayıtlardan çıkarılan. */
function outcomeOf(c, ctx) {
  if (c.outcome && OUTCOMES[c.outcome]) {
    return { key: c.outcome, manual: true, reason: c.outcome_reason || '', amount: c.outcome_amount, currency: c.outcome_currency || ctx.currency, via: 'Elle işaretlendi' };
  }
  const resv = ctx.resv.get(c.id) || ctx.resvByPhone.get(c.phone);
  if (resv) return { key: 'sold', reason: '', amount: resv.total, currency: resv.currency, via: `Rezervasyon #${resv.id}` };
  const ev = ctx.mice.get(c.id);
  if (ev) {
    if (['definite', 'operated'].includes(ev.status)) return { key: 'sold', amount: ev.total, currency: ev.currency, via: `${ev.code || 'MICE'} · ${ev.title}`, reason: '' };
    if (['lost', 'cancelled'].includes(ev.status)) return { key: 'lost', reason: ev.lost_reason || '', via: `${ev.code || 'MICE'} · ${ev.title}` };
    return { key: 'negotiation', via: `${ev.code || 'MICE'} · ${ev.title}`, reason: '', amount: ev.total, currency: ev.currency };
  }
  const lead = ctx.leads.get(c.id) || ctx.leadsByPhone.get(c.phone);
  if (lead) {
    if (lead.stage === 'confirmed') return { key: 'sold', amount: lead.offer_amount, currency: lead.currency, via: `Talep #${lead.id}`, reason: '' };
    if (lead.stage === 'lost') return { key: 'lost', reason: lead.lost_reason || '', via: `Talep #${lead.id}` };
  }
  const ai = ctx.ai.get(c.id);
  if (ai && OUTCOMES[ai.outcome]) {
    return { key: ai.outcome, ai: true, reason: ai.outcome_reason || '', amount: ai.amount || null, currency: ai.currency || ctx.currency, via: 'Yapay zekâ değerlendirmesi' };
  }
  if (lead && ['offered', 'awaiting_payment'].includes(lead.stage)) return { key: 'negotiation', amount: lead.offer_amount, currency: lead.currency, via: `Talep #${lead.id}`, reason: '' };
  const stale = ctx.now - (c.last_ts || 0) > STALE_DAYS * 86400e3;
  if (stale) return { key: 'empty', reason: '', via: lead ? `Talep #${lead.id} (yeni, işlem yok)` : `${STALE_DAYS} gündür hareket yok` };
  return { key: lead ? 'negotiation' : 'open', reason: '', via: lead ? `Talep #${lead.id}` : 'Son hareket yakın' };
}

function loadContext() {
  const ctx = { now: Date.now(), currency: getSetting('default_currency') || 'EUR', resv: new Map(), resvByPhone: new Map(), leads: new Map(), leadsByPhone: new Map(), mice: new Map(), ai: aiMap() };
  const resv = db.prepare(`SELECT r.id, r.total, r.currency, r.phone, COALESCE(r.conversation_id, l.conversation_id) cid
                           FROM reservations r LEFT JOIN leads l ON l.id = r.lead_id WHERE r.status != 'cancelled' ORDER BY r.id`).all();
  for (const r of resv) { if (r.cid) ctx.resv.set(r.cid, r); if (r.phone) ctx.resvByPhone.set(r.phone, r); }
  // Aynı sohbette birden çok talep varsa en ileri aşamadaki geçerli
  const rank = { confirmed: 5, awaiting_payment: 4, offered: 3, lost: 2, new: 1 };
  const put = (m, k, l) => { const o = m.get(k); if (!o || (rank[l.stage] || 0) >= (rank[o.stage] || 0)) m.set(k, l); };
  for (const l of db.prepare(`SELECT id, conversation_id, phone, stage, offer_amount, currency, lost_reason FROM leads ORDER BY id`).all()) {
    if (l.conversation_id) put(ctx.leads, l.conversation_id, l);
    if (l.phone) put(ctx.leadsByPhone, l.phone, l);
  }
  try {
    for (const e of db.prepare(`SELECT id, code, title, status, currency, lost_reason, conversation_id FROM mice_events WHERE conversation_id IS NOT NULL ORDER BY id`).all()) {
      let total = null; try { total = miceTotals(e.id).total; } catch {}
      ctx.mice.set(e.conversation_id, { ...e, total });
    }
  } catch {}
  return ctx;
}

/**
 * @param {object} q from, to (YYYY-MM-DD), user (kullanıcı id | 'phone'), outcome, group (grup id)
 */
export function chatReport(q = {}) {
  const to = isDate(q.to) ? q.to : localToday();
  const from = isDate(q.from) ? q.from : addDays(to, -29);
  const fromMs = startMs(from), toMs = startMs(addDays(to, 1));
  const hs = Number(getSetting('auto_reply_hour_start') || 9), he = Number(getSetting('auto_reply_hour_end') || 18);
  const users = new Map(db.prepare(`SELECT id, name, username FROM users`).all().map((u) => [u.id, u.name || u.username]));
  const ctx = loadContext();

  let convSql = `SELECT c.*, (SELECT MAX(ts) FROM chat_messages m WHERE m.conversation_id = c.id) last_ts FROM conversations c
                 WHERE EXISTS (SELECT 1 FROM chat_messages m WHERE m.conversation_id = c.id AND m.ts >= ? AND m.ts < ?)`;
  const args = [fromMs, toMs];
  if (q.group) { convSql += ` AND c.id IN (SELECT conversation_id FROM conversation_groups WHERE group_id = ?)`; args.push(Number(q.group)); }
  const convs = db.prepare(convSql).all(...args);
  const msgStmt = db.prepare(`SELECT id, direction, source, ts, user_id, body, media_type FROM chat_messages WHERE conversation_id = ? AND status != 'failed' ORDER BY ts, id`);

  const rows = [], staffExcluded = [];
  const isStaff = staffMatcher(ctx.ai);
  for (const c of convs) {
    // Personelin kendi numarasından yazdığı sohbetler rapora alınmaz
    const st = isStaff(c);
    if (st) { staffExcluded.push({ id: c.id, name: c.name || '', phone: c.phone, via: st }); continue; }
    const msgs = msgStmt.all(c.id);
    if (!msgs.length) continue;
    const initiator = msgs[0].direction === 'in' ? 'customer' : 'us';
    let waiting = null, firstRt = null, firstRtBiz = null, firstResponder = null;
    const rts = [], rtsBiz = [], turns = [];
    let inCount = 0, outCount = 0, autoCount = 0, unanswered = null, firstInTs = null, hadOut = false;
    const responders = new Map();
    const ai = ctx.ai.get(c.id);
    const noreply = new Set(ai?.noreply_ids || []);
    const lastMsgId = Math.max(...msgs.map((m) => m.id));
    const aiFresh = !!ai && ai.last_msg_id >= lastMsgId;
    for (const m of msgs) {
      const inPeriod = m.ts >= fromMs && m.ts < toMs;
      if (m.direction === 'in') {
        if (inPeriod) inCount++;
        if (firstInTs == null) firstInTs = m.ts;
        // Yanıt gerektirmeyen mesaj (yapay zekâ ya da "teşekkürler/tamam" kuralı) yeni tur açmaz
        const noNeed = ai && m.id <= ai.last_msg_id ? noreply.has(m.id) : hadOut && isAck(m);
        if (waiting == null && !noNeed) waiting = m.ts;
        continue;
      }
      if (AUTO_SOURCES.has(m.source)) { if (inPeriod) autoCount++; continue; }
      hadOut = true;
      if (inPeriod) outCount++;
      const who = m.source === 'phone' ? 'phone' : (m.user_id || 'panel');
      if (waiting != null) {
        if (waiting >= fromMs && waiting < toMs) {
          const ms = m.ts - waiting, biz = businessMs(waiting, m.ts, hs, he);
          rts.push(ms); rtsBiz.push(biz);
          turns.push({ at: waiting, ms, biz, who, hour: new Date(waiting).getHours() });
          if (firstRt == null) { firstRt = ms; firstRtBiz = biz; firstResponder = who; }   // ilk yanıtlanan tur (ilk mesaj teşekkür vb. ise sonraki talep)
          responders.set(who, (responders.get(who) || 0) + 1);
        }
        waiting = null;
      }
    }
    // Kapatılmış ya da sonucu elle işaretlenmiş sohbet "yanıt bekliyor" sayılmaz
    // Yapay zekâ son mesaja kadar incelediyse: yalnızca "bizden yanıt bekleniyor" dediği sohbetler bekliyor sayılır
    if (waiting != null && waiting >= fromMs && waiting < toMs && c.status !== 'closed' && !c.outcome && (!aiFresh || ai.status === 'awaiting_hotel')) unanswered = waiting;
    if (inCount === 0 && outCount === 0 && autoCount === 0) continue;

    const out = outcomeOf(c, ctx);
    const topResponder = [...responders.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const owner = c.assigned_to || (typeof topResponder === 'number' ? topResponder : null);
    const ownerKey = c.assigned_to || topResponder || null;
    rows.push({
      id: c.id, name: c.name || '', phone: c.phone, initiator,
      first_at: msgs[0].ts, last_at: c.last_ts, in: inCount, out: outCount, auto: autoCount,
      first_rt_min: firstRt != null ? r1(firstRt / 60000) : null,
      first_rt_biz_min: firstRtBiz != null ? r1(firstRtBiz / 60000) : null,
      avg_rt_min: rts.length ? r1(avg(rts) / 60000) : null,
      avg_rt_biz_min: rtsBiz.length ? r1(avg(rtsBiz) / 60000) : null,
      turns: turns.length, waiting_since: unanswered, new_in_period: firstInTs != null && firstInTs >= fromMs && firstInTs < toMs,
      first_responder: firstResponder, owner, owner_key: ownerKey,
      owner_name: ownerKey === 'phone' ? 'Telefon (WhatsApp)' : ownerKey === 'panel' ? 'Panel' : users.get(ownerKey) || '—',
      outcome: out.key, outcome_manual: !!out.manual, outcome_reason: out.reason || '', outcome_via: out.via || '',
      amount: out.amount ?? null, currency: normCur(out.currency || ctx.currency), outcome_ai: !!out.ai,
      ai_summary: ai?.summary || '', ai_topic: ai?.topic || '', ai_status: ai?.status || '', ai_sentiment: ai?.sentiment || '', ai_fresh: aiFresh,
      _turns: turns,
    });
  }

  // Filtreler (KPI'lar da filtreli veriden hesaplanır)
  let list = rows;
  if (q.user) list = list.filter((r) => String(r.owner_key) === String(q.user));
  if (q.outcome) list = list.filter((r) => r.outcome === q.outcome);

  const allTurns = list.flatMap((r) => r._turns);
  const firsts = list.filter((r) => r.first_rt_min != null);
  const firstMins = firsts.map((r) => r.first_rt_min);
  const firstBiz = firsts.map((r) => r.first_rt_biz_min);
  const turnMins = allTurns.map((t) => t.ms / 60000);
  const turnBiz = allTurns.map((t) => t.biz / 60000);

  const byOutcome = Object.keys(OUTCOMES).map((k) => ({ key: k, label: OUTCOMES[k], n: list.filter((r) => r.outcome === k).length }));
  const salesRows = list.filter((r) => r.outcome === 'sold');
  const revenue = {};
  for (const r of salesRows) if (r.amount) revenue[r.currency] = (revenue[r.currency] || 0) + Number(r.amount);
  const eligible = list.filter((r) => r.outcome !== 'other');
  const decided = eligible.filter((r) => ['sold', 'lost', 'empty'].includes(r.outcome));

  const buckets = BUCKETS.map(([label, max], i) => ({ label, n: firstMins.filter((m) => m <= max && (i === 0 || m > BUCKETS[i - 1][1])).length }));
  buckets.push({ label: 'Yanıt verilmedi', n: list.filter((r) => r.first_rt_min == null && r.waiting_since).length });   // hiç yanıt almamış ve hâlâ yanıt bekleyen

  const byHour = Array.from({ length: 24 }, (_, h) => {
    const t = allTurns.filter((x) => x.hour === h);
    return { hour: h, turns: t.length, avg_min: t.length ? r1(avg(t.map((x) => x.ms / 60000))) : null };
  });
  const byTopic = Object.keys(TOPICS).map((k) => ({ key: k, label: TOPICS[k], n: list.filter((r) => r.ai_topic === k).length, sold: list.filter((r) => r.ai_topic === k && r.outcome === 'sold').length })).filter((t) => t.n).sort((a, b) => b.n - a.n);
  const sentiment = { positive: 0, neutral: 0, negative: 0 };
  for (const r of list) if (sentiment[r.ai_sentiment] != null) sentiment[r.ai_sentiment]++;
  const lostReasons = {};
  for (const r of list.filter((x) => x.outcome === 'lost')) { const k = r.outcome_reason || 'Neden belirtilmedi'; lostReasons[k] = (lostReasons[k] || 0) + 1; }

  // Personel performansı
  const staff = new Map();
  const S = (k) => { if (!staff.has(k)) staff.set(k, { key: k, name: k === 'phone' ? 'Telefon (WhatsApp)' : k === 'panel' ? 'Panel (eski kayıt)' : users.get(k) || '—', convs: 0, turns: 0, ms: [], first: [], sold: 0, lost: 0, empty: 0, revenue: {} }); return staff.get(k); };
  for (const r of list) {
    for (const t of r._turns) { const s = S(t.who); s.turns++; s.ms.push(t.ms / 60000); }
    if (r.first_responder != null) S(r.first_responder).first.push(r.first_rt_min);
    if (r.owner_key != null) {
      const s = S(r.owner_key); s.convs++;
      if (r.outcome === 'sold') { s.sold++; if (r.amount) s.revenue[r.currency] = (s.revenue[r.currency] || 0) + Number(r.amount); }
      if (r.outcome === 'lost') s.lost++;
      if (r.outcome === 'empty') s.empty++;
    }
  }
  const staffList = [...staff.values()].map((s) => ({
    key: s.key, name: s.name, convs: s.convs, turns: s.turns, sold: s.sold, lost: s.lost, empty: s.empty, revenue: s.revenue,
    avg_rt_min: r1(avg(s.ms)), median_rt_min: r1(median(s.ms)), avg_first_min: r1(avg(s.first)),
    conversion: s.convs ? Math.round(100 * s.sold / s.convs) : null,
  })).sort((a, b) => b.convs - a.convs || b.turns - a.turns);

  const pct = (n, d) => (d ? Math.round(100 * n / d) : null);
  return {
    from, to, hours: { start: hs, end: he }, generated_at: new Date().toISOString(),
    filters: { user: q.user || '', outcome: q.outcome || '', group: q.group || '' },
    kpi: {
      conversations: list.length,
      customer_started: list.filter((r) => r.initiator === 'customer').length,
      we_started: list.filter((r) => r.initiator === 'us').length,
      messages_in: list.reduce((a, r) => a + r.in, 0), messages_out: list.reduce((a, r) => a + r.out, 0), messages_auto: list.reduce((a, r) => a + r.auto, 0),
      first_rt_avg: r1(avg(firstMins)), first_rt_median: r1(median(firstMins)), first_rt_biz_avg: r1(avg(firstBiz)),
      rt_avg: r1(avg(turnMins)), rt_median: r1(median(turnMins)), rt_biz_avg: r1(avg(turnBiz)),
      within_15: pct(firstMins.filter((m) => m <= 15).length, firstMins.length),
      within_60: pct(firstMins.filter((m) => m <= 60).length, firstMins.length),
      unanswered: list.filter((r) => r.waiting_since).length,
      sold: salesRows.length, revenue,
      conversion: pct(salesRows.length, eligible.length),
      win_rate: pct(salesRows.length, decided.length),
      empty_pct: pct(list.filter((r) => r.outcome === 'empty').length, eligible.length),
    },
    byOutcome, buckets, byHour, staff: staffList, byTopic, sentiment,
    ai: { analyzed: list.filter((r) => r.ai_summary).length, fresh: list.filter((r) => r.ai_fresh).length },
    lostReasons: Object.entries(lostReasons).map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    staff_excluded: staffExcluded,
    rows: list.map(({ _turns, ...r }) => r).sort((a, b) => (b.last_at || 0) - (a.last_at || 0)),
    outcomes: OUTCOMES,
  };
}

const csvCell = (v) => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const fmtTs = (ms) => { if (!ms) return ''; const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };

export function registerRoutes(app) {
  app.get('/api/reports/chats', (req, res) => {
    try { res.json(chatReport(req.query)); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.get('/api/reports/chats.csv', (req, res) => {
    const r = chatReport(req.query);
    const head = ['Müşteri', 'Telefon', 'Başlatan', 'İlk mesaj', 'Son hareket', 'Gelen', 'Giden', 'Otomatik', 'İlk yanıt (dk)', 'İlk yanıt mesai içi (dk)', 'Ort. yanıt (dk)', 'Yanıt bekliyor', 'Sorumlu', 'Sonuç', 'Sonuç kaynağı', 'Neden', 'Tutar', 'Para birimi', 'Konu', 'Özet (yapay zekâ)'];
    const lines = [head.join(';')];
    for (const x of r.rows) {
      lines.push([x.name, '+' + x.phone, x.initiator === 'customer' ? 'Müşteri' : 'Biz', fmtTs(x.first_at), fmtTs(x.last_at), x.in, x.out, x.auto,
        x.first_rt_min ?? '', x.first_rt_biz_min ?? '', x.avg_rt_min ?? '', x.waiting_since ? fmtTs(x.waiting_since) : '', x.owner_name,
        OUTCOMES[x.outcome], x.outcome_via, x.outcome_reason, x.amount ?? '', x.amount != null ? x.currency : '', TOPICS[x.ai_topic] || '', x.ai_summary].map(csvCell).join(';'));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sohbet-raporu-${r.from}_${r.to}.csv"`);
    res.send('﻿' + lines.join('\r\n'));
  });
  // Sohbetin sonucunu elle işaretle (boş bırakılırsa otomatiğe döner)
  app.put('/api/conversations/:id/outcome', (req, res) => {
    const b = req.body || {};
    const key = String(b.outcome || '');
    if (key && !MANUAL_OUTCOMES.includes(key)) return res.status(400).json({ error: 'Geçersiz sonuç' });
    const amount = b.amount === '' || b.amount == null ? null : Number(String(b.amount).replace(',', '.'));
    db.prepare(`UPDATE conversations SET outcome = ?, outcome_reason = ?, outcome_amount = ?, outcome_currency = ?, outcome_at = CASE WHEN ? = '' THEN NULL ELSE datetime('now','localtime') END, outcome_by = ? WHERE id = ?`)
      .run(key, key ? String(b.reason || '').trim() : '', key && Number.isFinite(amount) ? amount : null, key ? String(b.currency || getSetting('default_currency') || 'EUR') : '', key, key ? (req.user?.id || null) : null, req.params.id);
    res.json(conversationOutcome(Number(req.params.id)));
  });
  app.get('/api/conversations/:id/outcome', (req, res) => res.json(conversationOutcome(Number(req.params.id))));
  // Personel sohbeti işareti: 1 = personel (rapora alma), -1 = personel değil, 0 = otomatik (ad eşleşmesi)
  app.put('/api/conversations/:id/staff', (req, res) => {
    const v = Number(req.body?.staff);
    if (![1, 0, -1].includes(v)) return res.status(400).json({ error: 'Geçersiz değer' });
    db.prepare(`UPDATE conversations SET staff = ? WHERE id = ?`).run(v, req.params.id);
    res.json({ ok: true, staff: v });
  });
}

/** Tek sohbet için sonuç (gelen kutusu başlığında gösterilir). */
export function conversationOutcome(id) {
  const c = db.prepare(`SELECT c.*, (SELECT MAX(ts) FROM chat_messages m WHERE m.conversation_id = c.id) last_ts FROM conversations c WHERE c.id = ?`).get(id);
  if (!c) return null;
  const o = outcomeOf(c, loadContext());
  return { key: o.key, label: OUTCOMES[o.key], manual: !!o.manual, reason: o.reason || '', amount: o.amount ?? null, currency: o.currency, via: o.via || '', staff: staffMatcher(aiMap())(c) || false };
}
