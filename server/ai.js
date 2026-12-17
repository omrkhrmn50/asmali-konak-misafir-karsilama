/**
 * Yapay zekâ ile sohbet analizi (Claude API).
 *
 * Her WhatsApp sohbeti için Claude'a konuşma dökümü gönderilir; dönen yapılandırılmış sonuç saklanır ve
 * Sohbet Raporu'nda kullanılır:
 *  - sohbetin durumu: bitti / bizden yanıt bekleniyor / müşteriden yanıt bekleniyor
 *  - müşterinin hangi mesajları yanıt gerektirmiyordu (teşekkür, "tamam", bilgi verme …)
 *  - sonuç (satış / görüşme / kayıp / boş / satış dışı), tutar, neden
 *  - konu, kısa özet, müşteri memnuniyeti
 *
 * Gizlilik: telefon numarası gönderilmez; yalnızca mesaj metinleri, saatleri ve kimin yazdığı gider.
 * Analiz, sohbet 10 dakika sessiz kaldıktan sonra yapılır; yeni mesaj gelirse sohbet yeniden analiz edilir.
 */
import Anthropic from '@anthropic-ai/sdk';
import { db, getSetting, setSetting } from './db.js';
import { staffMatcher } from './staff.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS conversation_ai (
    conversation_id INTEGER PRIMARY KEY,
    last_msg_id     INTEGER NOT NULL DEFAULT 0,      -- analizin kapsadığı son chat_messages.id
    data            TEXT NOT NULL DEFAULT '{}',      -- { summary, topic, status, outcome, outcome_reason, amount, currency, sentiment, noreply_ids[] }
    model           TEXT NOT NULL DEFAULT '',
    input_tokens    INTEGER NOT NULL DEFAULT 0,
    output_tokens   INTEGER NOT NULL DEFAULT 0,
    error           TEXT,
    analyzed_at     TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS ai_usage (
    month         TEXT PRIMARY KEY,                  -- YYYY-MM
    calls         INTEGER NOT NULL DEFAULT 0,
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd      REAL NOT NULL DEFAULT 0
  );
`);

/**
 * İki sağlayıcı desteklenir; hangisi olduğu API anahtarının önekinden anlaşılır:
 *  - Anthropic (Claude): sk-ant-…  → api.anthropic.com, yapılandırılmış (JSON şemalı) çıktı
 *  - EVREN LLM (yurt içi, açık modeller): evren_llm_… → evren-llmapi.ssyz.org.tr, Anthropic uyumlu /v1/messages ucu;
 *    şema desteği olmadığından JSON istemle istenir ve yanıttan ayıklanır. Fiyatlar CR (EVREN kredisi), yoğun saatte ×2.
 */
export const PROVIDERS = {
  anthropic: { label: 'Anthropic (Claude)', unit: '$', default: 'claude-opus-5-5' },
  evren: { label: 'EVREN LLM (yurt içi)', unit: 'CR', default: 'glm-5.3', baseURL: 'https://evren-llmapi.ssyz.org.tr' },
};
export const MODELS = {
  'claude-opus-5-5': { provider: 'anthropic', label: 'Claude Opus 5.5 (en isabetli)', in: 4, out: 20 },
  'claude-sonnet-5-5': { provider: 'anthropic', label: 'Claude Sonnet 5.5 (dengeli)', in: 2, out: 10 },
  'claude-haiku-5-5': { provider: 'anthropic', label: 'Claude Haiku 5.5 (en ekonomik)', in: 0.1, out: 0.5 },
  'glm-5.3': { provider: 'evren', label: 'EVREN · GLM 5.3 (en yetenekli)', in: 5.293, out: 16.635 },
  'deepseek-v4.1-flash': { provider: 'evren', label: 'EVREN · DeepSeek V4.1 Flash (ekonomik)', in: 0.567, out: 2.268 },
  'qwen3.8-flash-next': { provider: 'evren', label: 'EVREN · Qwen 3.8 Flash (en ekonomik)', in: 0.567, out: 1.776 },
};
export const DEFAULT_MODEL = 'claude-opus-5-5';
export const providerOf = (key) => (/^\s*evren/i.test(String(key || '')) ? 'evren' : 'anthropic');
export const TOPICS = {
  konaklama: 'Konaklama / rezervasyon', etkinlik: 'Etkinlik / MICE / düğün', restoran: 'Restoran / yemek', transfer_tur: 'Transfer / tur / aktivite',
  mevcut_misafir: 'Mevcut misafir talebi', bilgi: 'Genel bilgi', sikayet: 'Şikâyet', satis_disi: 'İş başvurusu / tedarikçi / diğer', diger: 'Diğer',
};
const QUIET_MS = 10 * 60 * 1000;   // son mesajdan bu kadar sonra analiz et (sohbet otursun)
const MAX_MSGS = 120;

const enabled = () => getSetting('ai_enabled') === '1' && !!getSetting('ai_api_key');
const provider = () => (PROVIDERS[getSetting('ai_provider')] ? getSetting('ai_provider') : providerOf(getSetting('ai_api_key')));   // elle seçilen ya da anahtardan
const modelId = () => { const m = MODELS[getSetting('ai_model')]; return m && m.provider === provider() ? getSetting('ai_model') : PROVIDERS[provider()].default; };
/** Yapıştırılan anahtarı temizler: boşluk ve satır sonları atılır; kalan geçersiz karakter (ör. kısaltma işareti "…") hata verir. */
export function cleanKey(v) {
  const raw = String(v || '');
  // Kutuya sayfanın tamamı / fazladan yazı yapıştırıldıysa içindeki anahtarı bul (evren_llm_… / sk-ant-…)
  const found = raw.match(/evren_llm_[A-Za-z0-9_\-]{8,}/) || raw.match(/sk-ant-[A-Za-z0-9_\-]{8,}/);
  if (found) return found[0];
  if (/evren_plt_/.test(raw)) throw new Error('Bu bir EVREN platform anahtarı (evren_plt_…). Yapay zekâ için "LLM Çıkarım" sınıfında oluşturulan, evren_llm_ ile başlayan anahtar gerekir.');
  const k = raw.replace(/[\s\u200B-\u200D\uFEFF\u2022]+/g, '');   // \u2022: kutudaki gizleme noktaları (••••••)
  const bad = [...k].map((c, i) => [c, i]).filter(([c]) => /[^\x21-\x7E]/.test(c));
  if (bad.length) throw new Error(`API anahtarında geçersiz karakter var: ${bad.slice(0, 3).map(([c, i]) => `"${c}" (U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}, ${i + 1}. karakter)`).join(', ')}; anahtar ${k.length} karakter.`
    + (k.length > 300 ? '  Kutuya anahtar yerine uzun bir metin (sayfa içeriği) yapıştırılmış görünüyor ve içinde evren_llm_ ile başlayan bir anahtar yok. Yalnızca anahtarı kopyalayıp yapıştırın.'
      : '  Anahtar sitede kısaltılmış görünüyorsa o hâli çalışmaz: anahtarın tamamını kopyalayın ya da yeni bir anahtar üretip oluşturulduğu anda kopyalayın.'));
  return k;
}
function makeClient(retries = 2) {
  const key = cleanKey(getSetting('ai_api_key'));
  if (provider() === 'evren') return new Anthropic({ apiKey: null, authToken: key, baseURL: PROVIDERS.evren.baseURL, maxRetries: retries, timeout: 180000 });
  return new Anthropic({ apiKey: key, maxRetries: retries, timeout: 120000 });
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'topic', 'status', 'outcome', 'outcome_reason', 'amount', 'currency', 'sentiment', 'noreply', 'internal'],
  properties: {
    summary: { type: 'string', description: 'Sohbetin Türkçe tek cümlelik özeti (en fazla 25 kelime). Kişisel veri (telefon, e-posta, kart) yazma.' },
    topic: { type: 'string', enum: Object.keys(TOPICS) },
    status: { type: 'string', enum: ['concluded', 'awaiting_hotel', 'awaiting_customer'], description: 'Sohbetin ŞU ANKİ durumu.' },
    outcome: { type: 'string', enum: ['sold', 'negotiation', 'lost', 'empty', 'other', 'open'] },
    outcome_reason: { type: 'string', description: 'Satış olmadıysa nedeni (Türkçe, kısa); diğer durumlarda boş.' },
    amount: { type: 'number', description: 'Satış/teklif tutarı sohbette açıkça geçiyorsa; yoksa 0.' },
    currency: { type: 'string', description: 'EUR, TRY, USD, GBP veya boş.' },
    sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative'] },
    noreply: { type: 'array', items: { type: 'integer' }, description: 'Otelden yanıt GEREKTİRMEYEN müşteri mesajlarının numaraları.' },
    internal: { type: 'boolean', description: 'Yazışan kişi otelin kendi personeli / iç birimi ise true (müşteri değil).' },
  },
};

const SYSTEM = `Sen bir otelin (Kapadokya) WhatsApp satış ve rezervasyon hattındaki yazışmaları değerlendiren kalite analistisin.
Sana bir sohbetin dökümü verilir. Her satır: [numara] tarih saat · YAZAN: mesaj. YAZAN = MÜŞTERİ, OTEL (personel) veya OTEL-OTOMATİK (sistemin otomatik karşılama/toplu mesajı; personel yanıtı sayılmaz).

Görevlerin:
1) noreply: Müşterinin, otelden yanıt GEREKTİRMEYEN mesajlarının numaralarını listele. Örnekler: teşekkür, "tamam/tamamdır", onay, selamlaşma kapanışı, emoji/çıkartma, otelin sorusuna verilen ve konuyu kapatan bilgi ("Cuma'ya kadar ödemeyi yaparız, haber veririz"), dekont/belge gönderip "bilginize" demesi.
   Soru soran, talep bildiren, fiyat/müsaitlik/teklif isteyen, şikâyet eden ya da otelin bir sonraki adımı atmasını bekleyen mesajlar yanıt GEREKTİRİR; bunları listeye koyma. Emin değilsen yanıt gerektirir say.
2) status: concluded = konuşma doğal olarak kapanmış, kimse kimseden bir şey beklemiyor; awaiting_hotel = müşterinin yanıt bekleyen bir sorusu/talebi var ve otel henüz cevap vermedi; awaiting_customer = otel cevap vermiş, müşterinin dönüşü bekleniyor (ör. teklif gönderildi).
   ÖNEMLİ — şu durumlar otelden yanıt BEKLEMEZ (awaiting_hotel deme): reklam, hizmet/ürün satışı, iş birliği ya da tanıtım teklifi, tedarikçi/ajans pazarlama mesajı, spam (status=concluded, outcome=other); müşteri yalnızca selam verip (ör. "Merhaba", "Hello good morning") başka bir talep yazmadıysa ve otomatik karşılama gönderildiyse (awaiting_customer); içeriği okunamayan tek mesaj (boş, bozuk veri) (concluded); müşterinin son mesajı yalnızca bilgi veriyor ya da "mail atacağım / sonra döneceğim" diyorsa (awaiting_customer).
3) outcome: sold = rezervasyon/satış kesinleşti (ödeme, dekont, "rezervasyonunuz onaylandı/konfirme" vb.); negotiation = teklif/fiyat verildi, karar bekleniyor; lost = müşteri vazgeçti, başka yeri seçti, fiyat/müsaitlik nedeniyle olmadı; empty = sadece bilgi sordu, iletişim satışa ilerlemeden kesildi; other = satış konusu değil (mevcut misafirin konaklama sırasındaki talepleri, iş başvurusu, tedarikçi, yanlış numara, reklam); open = yeni başladı, henüz değerlendirilemez.
   Mevcut rezervasyonu olan misafirin ek talebi (transfer, tur, restoran) satış olduysa sold, değilse other.
4) amount/currency: yalnızca sohbette açıkça geçen kesinleşmiş satış ya da verilen teklif tutarı; yoksa 0 ve boş.
5) summary: Türkçe, tek cümle, en fazla 25 kelime.
6) internal: Karşıdaki kişi müşteri değil de otelin KENDİ çalışanı ya da iç birimi ise true. İpuçları: kişi adında otelin adı veya "Muhasebe", "Resepsiyon", "Rezervasyon", "Satış", "Yönetim", "Kat Hizmetleri", "Şirket Hattı" gibi bir birim adı geçmesi; yazışmanın vardiya, folyo kontrolü, iç rapor, personel işleri, otel içi görev dağılımı gibi iç işler olması; personelin birbirine hitabı. Acenteler, tur şirketleri, tedarikçiler, misafirler ve iş başvurusu yapanlar personel DEĞİLDİR (false). Emin değilsen false.
Yalnızca istenen JSON'u döndür.`;

function transcript(msgs) {
  const p = (n) => String(n).padStart(2, '0');
  return msgs.map((m, i) => {
    const d = new Date(m.ts);
    const who = m.direction === 'in' ? 'MÜŞTERİ' : ['auto', 'welcome', 'campaign', 'test'].includes(m.source) ? 'OTEL-OTOMATİK' : 'OTEL';
    const media = m.media_type ? `[${{ image: 'fotoğraf', video: 'video', audio: 'ses kaydı', document: 'belge', sticker: 'çıkartma' }[m.media_type] || m.media_type}${m.media_name ? ': ' + m.media_name : ''}] ` : '';
    let body = String(m.body || '').replace(/\s+/g, ' ').slice(0, 1500);
    if (/^[A-Za-z0-9+/=]{200,}$/.test(body.slice(0, 400))) body = '[okunamayan veri / fotoğraf]';   // gövdeye düşmüş base64 görsel
    if (!body && !media) body = '[içeriksiz mesaj]';
    return `[${i + 1}] ${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())} · ${who}: ${media}${body}`;
  }).join('\n');
}

function recordUsage(model, usage) {
  const m = MODELS[model] || MODELS[DEFAULT_MODEL];
  const inTok = (usage?.input_tokens || 0) + (usage?.cache_creation_input_tokens || 0) + (usage?.cache_read_input_tokens || 0);
  const outTok = usage?.output_tokens || 0;
  const cost = (inTok * m.in + outTok * m.out) / 1e6;
  const month = new Date().toISOString().slice(0, 7);
  db.prepare(`INSERT INTO ai_usage(month, calls, input_tokens, output_tokens, cost_usd) VALUES(?, 1, ?, ?, ?)
              ON CONFLICT(month) DO UPDATE SET calls = calls + 1, input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens, cost_usd = cost_usd + excluded.cost_usd`)
    .run(month, inTok, outTok, cost);
  return { inTok, outTok };
}

/**
 * Claude'a tek istek: yapılandırılmış (JSON şemalı) çıktı, düşük effort.
 * Güvenlik sınıflandırıcısı reddederse sunucu tarafı yedek model devreye girer (fallbacks: 'default');
 * hesap/bölge bu beta özelliği kabul etmezse yedeksiz tekrar denenir.
 */
const JSON_RULES = `

ÇIKTI BİÇİMİ: Yalnızca tek bir JSON nesnesi yaz; öncesinde ya da sonrasında açıklama, markdown veya kod bloğu olmasın. Alanlar:
{"summary": string, "topic": ${Object.keys(TOPICS).map((k) => `"${k}"`).join('|')}, "status": "concluded"|"awaiting_hotel"|"awaiting_customer",
 "outcome": "sold"|"negotiation"|"lost"|"empty"|"other"|"open", "outcome_reason": string, "amount": number, "currency": string,
 "sentiment": "positive"|"neutral"|"negative", "noreply": [yanıt gerektirmeyen müşteri mesajlarının numaraları], "internal": true|false}`;

/** Modelin metin yanıtından JSON nesnesini ayıklar ve alanları doğrular. */
function parseResult(text) {
  let t = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Model geçerli bir sonuç döndürmedi');
  const o = JSON.parse(t.slice(a, b + 1));
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  return {
    summary: String(o.summary || '').slice(0, 300),
    topic: pick(o.topic, Object.keys(TOPICS), 'diger'),
    status: pick(o.status, ['concluded', 'awaiting_hotel', 'awaiting_customer'], 'awaiting_hotel'),
    outcome: pick(o.outcome, ['sold', 'negotiation', 'lost', 'empty', 'other', 'open'], 'open'),
    outcome_reason: String(o.outcome_reason || '').slice(0, 200),
    amount: Number(o.amount) || 0, currency: String(o.currency || '').slice(0, 5),
    sentiment: pick(o.sentiment, ['positive', 'neutral', 'negative'], 'neutral'),
    noreply: Array.isArray(o.noreply) ? o.noreply.map(Number).filter(Number.isInteger) : [],
    internal: o.internal === true || o.internal === 'true',
  };
}
const responseText = (res) => res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');

let fallbackOk = true;
const busyUntil = {};
async function ask(client, model, content) {
  if (MODELS[model]?.provider === 'evren') {
    // EVREN: Anthropic biçimli /v1/messages; şema ve beta özellikleri yok, düşünen modeller için geniş token bütçesi
    // Seçilen model doluysa (503/529) sıradaki EVREN modeline geçilir; kullanılan model res._model'de döner
    // Yanıt vermeyen/dolu model 10 dk boyunca atlanır; böylece kuyruktaki her sohbet aynı modeli beklemez
    const all = [model, ...Object.keys(MODELS).filter((k) => MODELS[k].provider === 'evren' && k !== model)];
    const live = all.filter((m) => !(busyUntil[m] > Date.now()));
    const order = live.length ? live : all;
    let last;
    for (const m of order) {
      try {
        const res = await client.messages.create({ model: m, max_tokens: 8192, system: SYSTEM + JSON_RULES, messages: [{ role: 'user', content }] }, { maxRetries: 0, timeout: Number(process.env.AI_TIMEOUT_MS) || 90000 });
        res._model = m;
        delete busyUntil[m];
        return res;
      } catch (e) {
        last = e;
        const transient = e instanceof Anthropic.APIConnectionError   // zaman aşımı dahil
          || (e instanceof Anthropic.APIError && (e.status >= 500 || e.status === 429));
        if (!transient) throw e;
        busyUntil[m] = Date.now() + 10 * 60e3;
      }
    }
    throw last;
  }
  const params = { model, max_tokens: 4000, system: SYSTEM, output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } }, messages: [{ role: 'user', content }] };
  if (fallbackOk) {
    try { return await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }); }
    catch (e) { if (!(e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message || ''))) throw e; fallbackOk = false; }
  }
  return client.messages.create(params);
}

function friendlyError(e, msg) {
  const raw = `${e?.message || ''} ${JSON.stringify(e?.error || '')}`;
  if (/terms_not_accepted/.test(raw)) return 'EVREN kullanım şartları henüz onaylanmamış: EVREN sitesinde Test Alanı\'ndan anahtarınızla şartları bir kez onaylayın';
  if (e instanceof Anthropic.AuthenticationError) return provider() === 'evren' ? 'EVREN API anahtarı geçersiz: EVREN\'de API Anahtarları sayfasından evren_llm_ ile başlayan bir anahtar üretin (evren_plt_ anahtarları çalışmaz)' : 'API anahtarı geçersiz';
  if (e instanceof Anthropic.PermissionDeniedError) return provider() === 'evren' ? `EVREN erişim izni yok: ${e.message}` : 'API anahtarının bu modele yetkisi yok';
  if (e instanceof Anthropic.RateLimitError) return 'Hız sınırı aşıldı, biraz sonra tekrar denenecek';
  if (e instanceof Anthropic.BadRequestError && /credit|kredi|bakiye/i.test(raw)) return 'Hesapta kredi yok';
  // Geçici: zaman aşımı, bağlantı kopması, servis yoğunluğu → sohbet kuyrukta kalır, 5 dk içinde yeniden denenir
  if (e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.APIError && e.status >= 500)) return `Yapay zekâ servisi${provider() === 'evren' ? ' (EVREN)' : ''} şu an yavaş yanıt veriyor; bazı sohbetler birkaç dakika içinde otomatik olarak yeniden denenecek`;
  if (e instanceof Anthropic.APIError) return `API hatası ${e.status || ''}: ${e.message}`.trim();
  return msg;
}

/** Tek sohbeti analiz eder ve kaydeder. */
export async function analyzeConversation(conversationId) {
  const apiKey = getSetting('ai_api_key');
  if (!apiKey) throw new Error('Yapay zekâ API anahtarı girilmemiş');
  const msgs = db.prepare(`SELECT * FROM (SELECT id, direction, source, body, media_type, media_name, ts FROM chat_messages
                           WHERE conversation_id = ? AND status != 'failed' ORDER BY ts DESC, id DESC LIMIT ?) ORDER BY ts, id`).all(conversationId, MAX_MSGS);
  if (!msgs.length) return null;
  const lastId = Math.max(...msgs.map((m) => m.id));
  const conv = db.prepare(`SELECT name FROM conversations WHERE id = ?`).get(conversationId) || {};
  const model = modelId();
  const client = makeClient(2);
  try {
    const hotel = getSetting('hotel_name') || '';
    const res = await ask(client, model, `${hotel ? `Otel: ${hotel}\n` : ''}Karşıdaki kişinin WhatsApp adı: ${conv.name || '(isimsiz)'}\n\nSohbet dökümü (${msgs.length} mesaj${msgs.length === MAX_MSGS ? ', yalnızca son mesajlar' : ''}):\n\n${transcript(msgs)}`);
    const { inTok, outTok } = recordUsage(res._model || model, res.usage);
    if (res.stop_reason === 'refusal') throw new Error('Model bu sohbeti değerlendirmeyi reddetti');
    if (res.stop_reason === 'max_tokens') throw new Error('Yanıt yarıda kesildi');
    const out = parseResult(responseText(res));
    const noreplyIds = (out.noreply || []).map((n) => msgs[n - 1]).filter((m) => m && m.direction === 'in').map((m) => m.id);
    const data = { summary: out.summary, topic: out.topic, status: out.status, outcome: out.outcome, outcome_reason: out.outcome_reason || '',
      amount: Number(out.amount) || 0, currency: out.currency || '', sentiment: out.sentiment, noreply_ids: noreplyIds, internal: !!out.internal };
    db.prepare(`INSERT INTO conversation_ai(conversation_id, last_msg_id, data, model, input_tokens, output_tokens, error, analyzed_at)
                VALUES(?, ?, ?, ?, ?, ?, NULL, datetime('now','localtime'))
                ON CONFLICT(conversation_id) DO UPDATE SET last_msg_id = excluded.last_msg_id, data = excluded.data, model = excluded.model,
                  input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens, error = NULL, analyzed_at = excluded.analyzed_at`)
      .run(conversationId, lastId, JSON.stringify(data), res._model || res.model || model, inTok, outTok);
    setSetting('ai_last_error', '');
    return data;
  } catch (e) {
    let msg = e?.message || String(e);
    msg = friendlyError(e, msg);
    db.prepare(`INSERT INTO conversation_ai(conversation_id, error) VALUES(?, ?) ON CONFLICT(conversation_id) DO UPDATE SET error = excluded.error`).run(conversationId, msg.slice(0, 300));
    setSetting('ai_last_error', msg.slice(0, 300));
    throw new Error(msg);
  }
}

/** Raporda kullanılacak analizler: conversation_id → { ...data, last_msg_id, fresh } */
export function aiMap() {
  const map = new Map();
  let rows = [];
  try { rows = db.prepare(`SELECT conversation_id, last_msg_id, data FROM conversation_ai WHERE last_msg_id > 0`).all(); } catch { return map; }
  for (const r of rows) { try { map.set(r.conversation_id, { ...JSON.parse(r.data), last_msg_id: r.last_msg_id }); } catch {} }
  return map;
}

// ───────── Arka plan kuyruğu ─────────
const queue = [];
const queued = new Set();
const job = { running: false, done: 0, failed: 0, total: 0, current: null };

function enqueue(ids) {
  let n = 0;
  for (const id of ids) if (!queued.has(id)) { queued.add(id); queue.push(id); n++; }
  job.total += n;
  run();
  return n;
}
const WORKERS = 3;   // aynı anda analiz edilen sohbet sayısı (EVREN yanıtı yavaş; sıra beklememek için)
async function worker() {
  while (queue.length && enabled()) {
    const id = queue.shift();
    job.current = id;
    try { await analyzeConversation(id); job.done++; }
    catch (e) {
      job.failed++;
      if (/anahtar|yetki|kredi|şartları|erişim izni/i.test(e.message)) { queue.length = 0; queued.clear(); break; }   // kalıcı hata: kuyruğu boşalt
      if (/Hız sınırı/.test(e.message)) await new Promise((r) => setTimeout(r, 20000));
    }
    queued.delete(id);
  }
}
async function run() {
  if (job.running) return;
  job.running = true;
  try {
    await Promise.all(Array.from({ length: WORKERS }, () => worker()));
  } finally {
    job.running = false; job.current = null;
    if (!queue.length) { job.total = 0; job.done = 0; job.failed = 0; }
  }
}

/** Analizi eksik ya da eskimiş (yeni mesaj gelmiş) sohbetler. */
function staleConversations({ fromMs = Date.now() - 90 * 86400e3, toMs = Date.now() + 86400e3, force = false, limit = 500 } = {}) {
  const isStaff = staffMatcher();   // personel sohbetleri analiz edilmez
  return db.prepare(`
    SELECT c.id, c.name, c.staff FROM conversations c
    JOIN (SELECT conversation_id, MAX(id) mid, MAX(ts) mts FROM chat_messages GROUP BY conversation_id) m ON m.conversation_id = c.id
    LEFT JOIN conversation_ai a ON a.conversation_id = c.id
    WHERE m.mts >= ? AND m.mts < ? AND m.mts < ? AND (? = 1 OR a.conversation_id IS NULL OR a.last_msg_id < m.mid)
    ORDER BY m.mts DESC LIMIT ?`).all(fromMs, toMs, Date.now() - QUIET_MS, force ? 1 : 0, limit).filter((r) => !isStaff(r)).map((r) => r.id);
}

export function startAi() {
  // 5 dakikada bir: yeni mesaj almış ve 10 dakikadır sessiz sohbetleri analiz et
  setInterval(() => { if (enabled() && !job.running) enqueue(staleConversations({ fromMs: Date.now() - 30 * 86400e3, limit: 20 })); }, 5 * 60 * 1000);
}

const localMs = (d) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day).getTime(); };

export function registerRoutes(app) {
  app.get('/api/ai/status', (_req, res) => {
    const month = new Date().toISOString().slice(0, 7);
    const u = db.prepare(`SELECT * FROM ai_usage WHERE month = ?`).get(month) || { calls: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0 };
    const analyzed = db.prepare(`SELECT COUNT(*) n FROM conversation_ai WHERE last_msg_id > 0`).get().n;
    res.json({ enabled: enabled(), configured: !!getSetting('ai_api_key'), model: modelId(), models: MODELS, provider: provider(), providers: PROVIDERS, unit: PROVIDERS[provider()].unit, last_error: getSetting('ai_last_error') || '',
      queue: { running: job.running, pending: queue.length, done: job.done, failed: job.failed, total: job.total }, analyzed, usage: { month, ...u } });
  });
  // Seçili dönemdeki sohbetleri analiz kuyruğuna al (force: zaten analiz edilmişleri de yeniden)
  app.post('/api/ai/analyze', (req, res) => {
    if (!enabled()) return res.status(400).json({ error: 'Yapay zekâ kapalı ya da API anahtarı girilmemiş (Ayarlar → Yapay Zekâ)' });
    const b = req.body || {};
    const isD = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
    const fromMs = isD(b.from) ? localMs(b.from) : Date.now() - 30 * 86400e3;
    const toMs = isD(b.to) ? localMs(b.to) + 86400e3 : Date.now() + 86400e3;
    const ids = b.conversation_id ? [Number(b.conversation_id)] : staleConversations({ fromMs, toMs, force: !!b.force, limit: 1000 });
    res.json({ queued: enqueue(ids) });
  });
  // Bağlantı testi: küçük bir örnek sohbeti analiz ettirir (kayıt tutmaz)
  app.post('/api/ai/test', async (_req, res) => {
    const apiKey = getSetting('ai_api_key');
    if (!apiKey) return res.status(400).json({ error: 'API anahtarı girilmemiş' });
    try {
      const client = makeClient(1);
      const r = await ask(client, modelId(), 'Sohbet dökümü (3 mesaj):\n\n[1] 10.12.2026 10:00 · MÜŞTERİ: Merhaba, 20-22 Aralık 2 kişi oda var mı?\n[2] 10.12.2026 10:05 · OTEL: Merhaba, müsaitliğimiz var; gecelik 150 EUR.\n[3] 10.12.2026 10:07 · MÜŞTERİ: Tamamdır teşekkürler');
      recordUsage(r._model || modelId(), r.usage);
      const out = parseResult(responseText(r));
      setSetting('ai_last_error', '');
      res.json({ ok: true, model: r._model || r.model, result: out });
    } catch (e) {
      const msg = friendlyError(e, e?.message || String(e));
      setSetting('ai_last_error', msg.slice(0, 300));
      res.status(400).json({ error: msg });
    }
  });
}
