/**
 * Talep & Teklif takibi (satış hattı): her talep bir sohbete bağlanabilir,
 * aşamalar: new → offered → awaiting_payment → confirmed | lost.
 */
import { db, getSetting } from './db.js';
import * as wa from './whatsapp.js';
import { normalizePhone, isValidPhone } from './phone.js';
import { getConversation, upsertConversation, sendFromPanel } from './inbox.js';
import { quote } from './rooms.js';

export const STAGES = ['new', 'offered', 'awaiting_payment', 'confirmed', 'lost'];
const STAGE_LABEL = { new: 'Yeni talep', offered: 'Teklif verildi', awaiting_payment: 'Ödeme bekleniyor', confirmed: 'Onaylandı', lost: 'Kaybedildi' };

const fmtD = (d) => { if (!d) return ''; const [y, m, day] = String(d).split('-'); return day ? `${day}.${m}.${y}` : d; };
export const nights = (a, b) => { if (!a || !b) return 0; const n = Math.round((new Date(b) - new Date(a)) / 864e5); return n > 0 ? n : 0; };
const money = (n, cur) => n == null || n === '' ? '' : `${Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${cur || ''}`.trim();

const SELECT = `SELECT l.*, c.name AS conv_name, c.unread AS conv_unread, c.last_at AS conv_last_at,
  (SELECT COUNT(*) FROM lead_events e WHERE e.lead_id = l.id) AS event_count
  FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id`;

export function getLead(id) { return db.prepare(`${SELECT} WHERE l.id = ?`).get(id); }

export function addEvent(leadId, type, text, userId = null) {
  db.prepare(`INSERT INTO lead_events(lead_id, type, text, user_id) VALUES(?, ?, ?, ?)`).run(leadId, type, text, userId);
  db.prepare(`UPDATE leads SET updated_at = datetime('now','localtime') WHERE id = ?`).run(leadId);
}
function emit(lead, extra = {}) { wa.events.emit('lead', { lead_id: lead.id, stage: lead.stage, ...extra }); }

const FIELDS = ['name', 'email', 'checkin', 'checkout', 'adults', 'children', 'children_ages', 'rooms', 'room_type_id', 'room_type', 'source', 'offer_amount', 'currency', 'offer_text', 'note', 'lost_reason', 'assigned_to', 'follow_up_at'];
function clean(b, cur = {}) {
  const out = {};
  for (const k of FIELDS) {
    if (!(k in b)) continue;
    let v = b[k];
    if (['adults', 'children', 'rooms'].includes(k)) v = Math.max(0, parseInt(v, 10) || 0);
    else if (k === 'offer_amount') v = v === '' || v == null ? null : Number(String(v).replace(',', '.')) || 0;
    else if (['room_type_id', 'assigned_to'].includes(k)) v = v ? Number(v) : null;
    else if (k === 'follow_up_at') v = v ? String(v).replace('T', ' ').slice(0, 16) : null;
    else v = String(v ?? '').trim();
    out[k] = v;
  }
  if (out.checkin && out.checkout && out.checkout <= out.checkin) throw new Error('Çıkış tarihi girişten sonra olmalı');
  return out;
}

/** Teklif metni: otelin "teklif" hızlı yanıtındaki "• Alan:" satırlarını doldurur; yoksa genel metin üretir. */
export function buildOfferText(lead, { nightly = null } = {}) {
  const n = nights(lead.checkin, lead.checkout);
  const total = lead.offer_amount != null ? lead.offer_amount : (nightly != null ? nightly * n * (lead.rooms || 1) : null);
  const perNight = nightly != null ? nightly : (total != null && n && lead.rooms ? total / n / lead.rooms : null);
  const values = {
    'giriş tarihi': fmtD(lead.checkin), 'çıkış tarihi': fmtD(lead.checkout), 'gece sayısı': n ? `${n} gece` : '',
    'kişi sayısı': [lead.adults ? `${lead.adults} yetişkin` : '', lead.children ? `${lead.children} çocuk${lead.children_ages ? ' (' + lead.children_ages + ')' : ''}` : ''].filter(Boolean).join(', '),
    'oda sayısı': lead.rooms ? `${lead.rooms} oda` : '', 'oda kategorisi': lead.room_type || '',
    'gecelik oda fiyatı': perNight != null ? money(perNight, lead.currency) : '', 'toplam konaklama bedeli': total != null ? money(total, lead.currency) : '',
  };
  const tpl = db.prepare(`SELECT steps FROM templates WHERE kind = 'reply' AND lower(name) LIKE '%teklif%' AND lower(name) NOT LIKE '%takip%' ORDER BY id LIMIT 1`).get();
  if (tpl) {
    const text = JSON.parse(tpl.steps).map((s) => s.body).join('\n\n');
    return text.replace(/^(\s*[•\-*]\s*)([^:\n]+):\s*(.*)$/gm, (line, pre, label, rest) => {
      const key = label.trim().toLocaleLowerCase('tr');
      return key in values ? `${pre}${label.trim()}: ${values[key] || rest || ''}`.trimEnd() : line;
    }).replace(/\{\{\s*otel\s*\}\}/g, getSetting('hotel_name'));
  }
  const hotel = getSetting('hotel_name');
  return `Sayın ${lead.name || 'Misafirimiz'},

${hotel}'a göstermiş olduğunuz ilgi için teşekkür ederiz. Talebiniz doğrultusunda konaklama teklifimiz:

• Giriş tarihi: ${values['giriş tarihi']}
• Çıkış tarihi: ${values['çıkış tarihi']}
• Gece sayısı: ${values['gece sayısı']}
• Kişi sayısı: ${values['kişi sayısı']}
• Oda sayısı: ${values['oda sayısı']}
• Oda kategorisi: ${values['oda kategorisi']}
• Gecelik oda fiyatı: ${values['gecelik oda fiyatı']}
• Toplam konaklama bedeli: ${values['toplam konaklama bedeli']}

Fiyatlarımıza açık büfe kahvaltı ve KDV dahildir. Teklifimiz anlık müsaitliğe bağlı olup rezervasyon kesinleşene kadar değişiklik gösterebilir.

Sizi ${hotel}'da ağırlamaktan mutluluk duyarız.`;
}

export function registerRoutes(app) {
  app.get('/api/leads', (req, res) => {
    const stage = String(req.query.stage || '');
    const q = String(req.query.q || '').trim();
    const where = [], args = [];
    if (stage && stage !== 'all') { where.push('l.stage = ?'); args.push(stage); }
    else if (!stage) { where.push(`(l.stage NOT IN ('confirmed','lost') OR l.updated_at > datetime('now','localtime','-30 days'))`); }
    if (q) { where.push('(l.name LIKE ? OR l.phone LIKE ? OR l.note LIKE ? OR l.room_type LIKE ?)'); args.push(`%${q}%`, `%${q.replace(/\D/g, '') || q}%`, `%${q}%`, `%${q}%`); }
    const rows = db.prepare(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN l.follow_up_at IS NOT NULL AND l.follow_up_at <= datetime('now','localtime') THEN 0 ELSE 1 END, l.updated_at DESC LIMIT 500`).all(...args);
    const counts = Object.fromEntries(STAGES.map((s) => [s, 0]));
    for (const r of db.prepare(`SELECT stage, COUNT(*) n FROM leads GROUP BY stage`).all()) counts[r.stage] = r.n;
    const overdue = db.prepare(`SELECT COUNT(*) n FROM leads WHERE follow_up_at IS NOT NULL AND follow_up_at <= datetime('now','localtime') AND stage NOT IN ('confirmed','lost')`).get().n;
    res.json({ rows, counts, overdue });
  });

  app.get('/api/leads/:id', (req, res) => {
    const lead = getLead(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Talep bulunamadı' });
    const events = db.prepare(`SELECT e.*, u.name AS user_name FROM lead_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.lead_id = ? ORDER BY e.id DESC`).all(lead.id);
    const lastMsgs = lead.conversation_id ? db.prepare(`SELECT direction, body, ts FROM chat_messages WHERE conversation_id = ? ORDER BY ts DESC LIMIT 6`).all(lead.conversation_id).reverse() : [];
    const reservation = lead.reservation_id ? db.prepare(`SELECT * FROM reservations WHERE id = ?`).get(lead.reservation_id) : null;
    res.json({ ...lead, events, lastMsgs, reservation, nights: nights(lead.checkin, lead.checkout) });
  });

  app.post('/api/leads', (req, res) => {
    try {
      const b = req.body || {};
      const f = clean(b);
      let conv = b.conversation_id ? getConversation(b.conversation_id) : null;
      let phone = conv ? conv.phone : normalizePhone(b.phone, b.country_code);
      if (phone && !isValidPhone(phone)) throw new Error('Geçerli bir telefon numarası girin');
      if (!conv && phone && b.open_chat !== false) conv = upsertConversation(phone, { name: f.name || '' });
      if (!f.name && conv?.name) f.name = conv.name;
      if (!f.name && !phone) throw new Error('İsim veya telefon gerekli');
      if (!f.currency) f.currency = getSetting('default_currency') || 'EUR';
      if (!f.source) f.source = conv ? 'whatsapp' : 'phone';
      const cols = Object.keys(f);
      const r = db.prepare(`INSERT INTO leads(conversation_id, phone, created_by, ${cols.join(', ')}) VALUES(?, ?, ?, ${cols.map(() => '?').join(', ')})`)
        .run(conv?.id || null, phone || '', req.user?.id || null, ...cols.map((k) => f[k]));
      const lead = getLead(r.lastInsertRowid);
      if (conv) db.prepare(`UPDATE conversations SET lead_id = ?, name = CASE WHEN name = '' THEN ? ELSE name END WHERE id = ?`).run(lead.id, f.name || '', conv.id);
      addEvent(lead.id, 'created', `Talep oluşturuldu${lead.checkin ? ` · ${fmtD(lead.checkin)} – ${fmtD(lead.checkout)}` : ''}`, req.user?.id);
      emit(lead, { created: true });
      res.json(getLead(lead.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.put('/api/leads/:id', (req, res) => {
    try {
      const lead = getLead(req.params.id);
      if (!lead) throw new Error('Talep bulunamadı');
      const b = req.body || {};
      const f = clean(b, lead);
      if (b.stage && STAGES.includes(b.stage) && b.stage !== lead.stage) {
        f.stage = b.stage;
        addEvent(lead.id, 'stage', `${STAGE_LABEL[lead.stage]} → ${STAGE_LABEL[b.stage]}${b.stage === 'lost' && f.lost_reason ? ` · ${f.lost_reason}` : ''}`, req.user?.id);
      }
      if (f.follow_up_at !== undefined && f.follow_up_at !== lead.follow_up_at && f.follow_up_at) addEvent(lead.id, 'follow_up', `Takip: ${f.follow_up_at.replace('T', ' ')}`, req.user?.id);
      const cols = Object.keys(f);
      if (cols.length) db.prepare(`UPDATE leads SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`).run(...cols.map((k) => f[k]), lead.id);
      const out = getLead(lead.id);
      emit(out);
      res.json(out);
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.post('/api/leads/:id/note', (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Not boş olamaz' });
    addEvent(req.params.id, 'note', text, req.user?.id);
    res.json({ ok: true });
  });

  // Teklif: önizleme (send=false) veya WhatsApp'tan gönder (send=true)
  app.post('/api/leads/:id/offer', (req, res) => {
    try {
      const lead = getLead(req.params.id);
      if (!lead) throw new Error('Talep bulunamadı');
      const b = req.body || {};
      const f = clean(b, lead);
      const cols = Object.keys(f);
      if (cols.length) db.prepare(`UPDATE leads SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((k) => f[k]), lead.id);
      let fresh = getLead(lead.id);
      const nightly = b.nightly != null && b.nightly !== '' ? Number(String(b.nightly).replace(',', '.')) : null;
      if (nightly == null && fresh.offer_amount == null && fresh.room_type_id) {
        const q = quote(fresh.room_type_id, fresh.checkin, fresh.checkout, fresh.rooms || 1);
        if (q) { db.prepare(`UPDATE leads SET offer_amount = ?, currency = COALESCE(?, currency) WHERE id = ?`).run(q.total, q.currency, fresh.id); fresh = getLead(fresh.id); }
      }
      if (nightly != null && fresh.offer_amount == null && nights(fresh.checkin, fresh.checkout)) {
        db.prepare(`UPDATE leads SET offer_amount = ? WHERE id = ?`).run(nightly * nights(fresh.checkin, fresh.checkout) * (fresh.rooms || 1), fresh.id);
        fresh = getLead(fresh.id);
      }
      const text = String(b.text || '').trim() || buildOfferText(fresh, { nightly });
      if (!b.send) return res.json({ text });
      const conv = fresh.conversation_id ? getConversation(fresh.conversation_id) : (fresh.phone ? upsertConversation(fresh.phone, { name: fresh.name }) : null);
      if (!conv) throw new Error('Teklif göndermek için telefon numarası gerekli');
      if (!fresh.conversation_id) db.prepare(`UPDATE leads SET conversation_id = ? WHERE id = ?`).run(conv.id, fresh.id);
      db.prepare(`UPDATE conversations SET lead_id = COALESCE(lead_id, ?) WHERE id = ?`).run(fresh.id, conv.id);
      sendFromPanel(conv, text, 'chat', req.user?.id);
      db.prepare(`UPDATE leads SET offer_text = ?, stage = CASE WHEN stage = 'new' THEN 'offered' ELSE stage END, updated_at = datetime('now','localtime') WHERE id = ?`).run(text, fresh.id);
      addEvent(fresh.id, 'offer_sent', `Teklif WhatsApp'tan gönderildi${fresh.offer_amount != null ? ` · ${money(fresh.offer_amount, fresh.currency)}` : ''}`, req.user?.id);
      const out = getLead(fresh.id); emit(out, { offer_sent: true });
      res.json({ ok: true, text, lead: out });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  app.delete('/api/leads/:id', (req, res) => {
    const lead = getLead(req.params.id);
    if (lead?.conversation_id) db.prepare(`UPDATE conversations SET lead_id = NULL WHERE id = ? AND lead_id = ?`).run(lead.conversation_id, lead.id);
    db.prepare(`DELETE FROM leads WHERE id = ?`).run(req.params.id);
    wa.events.emit('lead', { lead_id: Number(req.params.id), deleted: true });
    res.json({ ok: true });
  });
}
