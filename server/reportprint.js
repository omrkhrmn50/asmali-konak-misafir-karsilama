/**
 * Yönetici raporu: Sohbet Raporu verisinden yazdırılabilir / PDF'e uygun, sunuma hazır tek sayfa HTML.
 * GET /api/reports/chats/print?from=&to=&user=&outcome=&group=
 */
import { HOTEL, getSetting } from './db.js';
import { chatReport, OUTCOMES } from './chatreport.js';
import { TOPICS } from './ai.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = (n) => String(n).padStart(2, '0');
const dDate = (s) => { const [y, m, d] = String(s).split('-'); return `${d}.${m}.${y}`; };
const dTs = (ms) => { if (!ms) return '—'; const d = new Date(ms); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const dDay = (ms) => { if (!ms) return '—'; const d = new Date(ms); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}`; };
const num = (n) => Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 });
const money = (obj) => Object.entries(obj || {}).filter(([, v]) => v).map(([c, v]) => `${num(v)} ${c}`).join(' + ') || '—';
function dur(min) {
  if (min == null || !isFinite(min)) return '—';
  if (min < 1) return '1 dk altı';
  if (min < 60) return `${Math.round(min)} dk`;
  if (min < 1440) { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} sa ${m} dk` : `${h} sa`; }
  return `${(min / 1440).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} gün`;
}
/** Kişi adı yoksa numaranın ortası gizlenir (rapor dışarı verilebilir) */
function who(r) {
  const n = String(r.name || '').trim();
  if (n && n.replace(/\D/g, '').length < 7 && /\p{L}/u.test(n)) return esc(n);   // adı telefon numarası olanlar da gizlenir
  const p = String(r.phone || '');
  return /^\d{10,13}$/.test(p) ? `+${p.slice(0, 2)} ${p.slice(2, 5)} *** ${p.slice(-2)}` : 'İsimsiz kişi';
}
const COLORS = { sold: '#1f9d55', negotiation: '#2f6fde', open: '#8e8e93', lost: '#d64545', empty: '#e0a100', other: '#7a5af8' };

function bars(items, { max } = {}) {
  const m = max || Math.max(1, ...items.map((i) => i.n));
  return `<table class="bars">${items.map((i) => `<tr><td class="bl">${i.label}</td><td class="bb"><i style="width:${Math.max(i.n ? 2 : 0, Math.round(100 * i.n / m))}%;background:${i.color || '#2f6fde'}"></i></td><td class="bn">${i.text ?? i.n}</td></tr>`).join('')}</table>`;
}

export function reportHtml(q) {
  const d = chatReport(q);
  const K = d.kpi, rows = d.rows;
  const hotel = getSetting('hotel_name') || HOTEL.name || '';
  const total = rows.length;
  const pct = (n, t = total) => (t ? Math.round(100 * n / t) : 0);
  const by = Object.fromEntries(d.byOutcome.map((o) => [o.key, o.n]));
  const sales = rows.filter((r) => r.outcome === 'sold').sort((a, b) => (b.last_at || 0) - (a.last_at || 0));
  const opps = rows.filter((r) => r.outcome === 'negotiation').sort((a, b) => (b.last_at || 0) - (a.last_at || 0));
  const oppValue = {}; for (const r of opps) if (r.amount) oppValue[r.currency] = (oppValue[r.currency] || 0) + Number(r.amount);
  const waiting = rows.filter((r) => r.waiting_since).sort((a, b) => a.waiting_since - b.waiting_since);
  const lost = rows.filter((r) => r.outcome === 'lost');
  const sentTotal = (d.sentiment.positive || 0) + (d.sentiment.neutral || 0) + (d.sentiment.negative || 0);
  const busiest = [...d.byHour].filter((h) => h.turns).sort((a, b) => b.turns - a.turns).slice(0, 3).sort((a, b) => a.hour - b.hour);
  const now = Date.now();

  // ── Yönetici özeti (veriden kurulan cümleler) ──
  const summary = [
    `Dönem içinde <b>${num(K.conversations)}</b> WhatsApp sohbeti yürütüldü: <b>${num(K.customer_started)}</b> sohbeti müşteri, <b>${num(K.we_started)}</b> sohbeti otel başlattı.`,
    K.first_rt_median != null ? `Müşterilere ilk yanıt tipik olarak <b>${dur(K.first_rt_median)}</b> içinde verildi (medyan). Sohbetlerin yüzde <b>${K.within_15 ?? 0}</b> kadarına 15 dakika, yüzde <b>${K.within_60 ?? 0}</b> kadarına 1 saat içinde dönüldü.` : '',
    `<b>${num(K.sold)}</b> sohbet satışla sonuçlandı${Object.keys(K.revenue || {}).length ? `; kayda geçen satış tutarı <b>${money(K.revenue)}</b>` : ''}. Dönüşüm oranı <b>%${K.conversion ?? 0}</b>; sonuçlanan sohbetlerde kazanma oranı <b>%${K.win_rate ?? 0}</b>.`,
    opps.length ? `<b>${opps.length}</b> sohbette teklif / fiyat verildi ve müşterinin kararı bekleniyor${Object.keys(oppValue).length ? ` (açık teklif tutarı en az <b>${money(oppValue)}</b>)` : ''}.` : '',
    waiting.length ? `Rapor tarihinde <b>${waiting.length}</b> müşteri otelden yanıt bekliyor; listesi raporun sonundadır.` : 'Rapor tarihinde otelden yanıt bekleyen müşteri yok.',
    d.byTopic.length ? `En çok talep gelen konular: ${d.byTopic.slice(0, 3).map((t) => `${esc(t.label)} (${t.n})`).join(', ')}.` : '',
    sentTotal ? `Müşteri memnuniyeti: olumlu ton <b>%${pct(d.sentiment.positive, sentTotal)}</b>, nötr %${pct(d.sentiment.neutral, sentTotal)}, olumsuz %${pct(d.sentiment.negative, sentTotal)}.` : '',
    d.lostReasons.length ? `Satışa dönmeyen görüşmelerde öne çıkan neden: ${esc(d.lostReasons[0].reason)}.` : '',
  ].filter(Boolean);

  const kpi = (label, value, sub = '') => `<div class="kpi"><div class="kl">${label}</div><div class="kv">${value}</div>${sub ? `<div class="ks">${sub}</div>` : ''}</div>`;
  const filt = [d.filters.user && 'personel süzgeci', d.filters.outcome && `yalnızca "${OUTCOMES[d.filters.outcome]}"`, d.filters.group && 'grup süzgeci'].filter(Boolean);

  const body = `
  <section class="cover">
    <div class="eyebrow">Yönetici Raporu</div>
    <h1>WhatsApp Satış ve Müşteri İletişimi</h1>
    <div class="period">${dDate(d.from)} – ${dDate(d.to)}${filt.length ? ` · <span class="muted">${filt.join(', ')}</span>` : ''}</div>
  </section>

  <div class="summary"><h2>Yönetici özeti</h2><ul>${summary.map((s) => `<li>${s}</li>`).join('')}</ul></div>

  <div class="kpis">
    ${kpi('Sohbet', num(K.conversations), `${num(K.customer_started)} müşteri · ${num(K.we_started)} otel başlattı`)}
    ${kpi('İlk yanıt (medyan)', dur(K.first_rt_median), `15 dk içinde %${K.within_15 ?? 0} · 1 saatte %${K.within_60 ?? 0}`)}
    ${kpi('Satış', num(K.sold), money(K.revenue))}
    ${kpi('Dönüşüm', `%${K.conversion ?? 0}`, `kazanma oranı %${K.win_rate ?? 0}`)}
    ${kpi('Açık teklif', num(opps.length), Object.keys(oppValue).length ? money(oppValue) : 'karar bekleniyor')}
    ${kpi('Yanıt bekleyen', num(waiting.length), 'rapor tarihinde')}
    ${kpi('Mesai içi ilk yanıt', dur(K.first_rt_biz_avg), `${d.hours.start}:00–${d.hours.end}:00 ortalaması`)}
    ${kpi('Memnuniyet', sentTotal ? `%${pct(d.sentiment.positive, sentTotal)}` : '—', sentTotal ? `olumlu · olumsuz %${pct(d.sentiment.negative, sentTotal)}` : 'yapay zekâ analizi yok')}
  </div>

  <div class="two">
    <div><h2>Sohbet sonuçları</h2>${bars(d.byOutcome.map((o) => ({ label: esc(o.label), n: o.n, text: `${o.n} <span class="muted">%${pct(o.n)}</span>`, color: COLORS[o.key] })))}</div>
    <div><h2>İlk yanıt süresi</h2>${bars(d.buckets.map((b) => ({ label: esc(b.label), n: b.n, color: /^5 dk|5–15/.test(b.label) ? '#1f9d55' : /15–60/.test(b.label) ? '#e0a100' : '#d64545' })))}
      ${busiest.length ? `<p class="note">En yoğun saatler: ${busiest.map((h) => `${p2(h.hour)}:00 (${h.turns} talep, ort. ${dur(h.avg_min)})`).join(' · ')}</p>` : ''}</div>
  </div>

  ${d.byTopic.length ? `<div class="two">
    <div><h2>Talep konuları</h2>${bars(d.byTopic.map((t) => ({ label: esc(t.label), n: t.n, text: `${t.n}${t.sold ? ` <span class="ok">· ${t.sold} satış</span>` : ''}` })))}</div>
    <div><h2>Müşteri memnuniyeti</h2>${bars([['positive', 'Olumlu', '#1f9d55'], ['neutral', 'Nötr', '#8e8e93'], ['negative', 'Olumsuz', '#d64545']].map(([k, l, c]) => ({ label: l, n: d.sentiment[k] || 0, color: c, text: `${d.sentiment[k] || 0} <span class="muted">%${pct(d.sentiment[k] || 0, sentTotal)}</span>` })))}
      ${d.lostReasons.length ? `<h3>Satışa dönmeme nedenleri</h3>${bars(d.lostReasons.slice(0, 5).map((x) => ({ label: esc(x.reason), n: x.n, color: '#d64545' })))}` : ''}</div>
  </div>` : ''}

  <h2>Personel / kanal performansı</h2>
  <table><thead><tr><th>Yanıtlayan</th><th class="r">Sohbet</th><th class="r">Yanıt</th><th class="r">Ort. ilk yanıt</th><th class="r">Medyan yanıt</th><th class="r">Satış</th><th class="r">Dönüşüm</th><th class="r">Satış tutarı</th></tr></thead>
  <tbody>${d.staff.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${s.convs}</td><td class="r">${s.turns}</td><td class="r">${dur(s.avg_first_min)}</td><td class="r">${dur(s.median_rt_min)}</td><td class="r">${s.sold}</td><td class="r">${s.conversion != null ? '%' + s.conversion : '—'}</td><td class="r">${money(s.revenue)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Kayıt yok</td></tr>'}</tbody></table>
  <p class="note">"Telefon (WhatsApp)": yanıt panel yerine doğrudan otel telefonundaki WhatsApp'tan yazılmıştır; bu yanıtlarda personel ayrımı yapılamaz.</p>

  <h2 class="pb">Satışlar <span class="muted">(${sales.length})</span></h2>
  ${sales.length ? `<table><thead><tr><th>Tarih</th><th>Müşteri</th><th>Konu</th><th class="r">Tutar</th><th>Özet</th></tr></thead><tbody>
    ${sales.map((r) => `<tr><td class="nw">${dDay(r.last_at)}</td><td>${who(r)}</td><td>${esc(TOPICS[r.ai_topic] || '')}</td><td class="r nw">${r.amount ? `${num(r.amount)} ${esc(r.currency)}` : '—'}</td><td class="sm">${esc(r.ai_summary || r.outcome_via)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Bu dönemde satış kaydı yok.</p>'}

  <h2>Açık teklifler — takip edilmesi gerekenler <span class="muted">(${opps.length})</span></h2>
  ${opps.length ? `<table><thead><tr><th>Son temas</th><th>Müşteri</th><th>Konu</th><th class="r">Teklif</th><th>Durum</th></tr></thead><tbody>
    ${opps.slice(0, 40).map((r) => `<tr><td class="nw">${dDay(r.last_at)}</td><td>${who(r)}</td><td>${esc(TOPICS[r.ai_topic] || '')}</td><td class="r nw">${r.amount ? `${num(r.amount)} ${esc(r.currency)}` : '—'}</td><td class="sm">${esc(r.ai_summary || '')}</td></tr>`).join('')}</tbody></table>
    ${opps.length > 40 ? `<p class="note">İlk 40 teklif gösterildi; tamamı paneldeki Sohbet Raporu'nda.</p>` : ''}` : '<p class="muted">Açık teklif yok.</p>'}

  <h2>Otelden yanıt bekleyen müşteriler <span class="muted">(${waiting.length})</span></h2>
  ${waiting.length ? `<table><thead><tr><th>Bekliyor</th><th>Müşteri</th><th>Talep</th></tr></thead><tbody>
    ${waiting.map((r) => `<tr><td class="nw"><b>${dur((now - r.waiting_since) / 60000)}</b><div class="muted sm">${dTs(r.waiting_since)}</div></td><td>${who(r)}</td><td class="sm">${esc(r.ai_summary || 'Henüz yapay zekâ özeti yok')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Yanıt bekleyen müşteri yok.</p>'}

  ${lost.length ? `<h2>Satışa dönmeyen görüşmeler <span class="muted">(${lost.length})</span></h2><table><thead><tr><th>Tarih</th><th>Müşteri</th><th>Neden</th><th>Özet</th></tr></thead><tbody>
    ${lost.map((r) => `<tr><td class="nw">${dDay(r.last_at)}</td><td>${who(r)}</td><td>${esc(r.outcome_reason || '—')}</td><td class="sm">${esc(r.ai_summary || '')}</td></tr>`).join('')}</tbody></table>` : ''}

  <div class="method"><h3>Yöntem</h3>
    <p>Veriler otelin WhatsApp hattındaki yazışmalardan otomatik derlenmiştir. <b>Yanıt süresi</b>, müşterinin mesajından personelin ilk cevabına kadar geçen süredir; otomatik karşılama ve toplu mesajlar yanıt sayılmaz. "Mesai içi" süre ${d.hours.start}:00–${d.hours.end}:00 dışındaki beklemeyi saymaz.
    <b>Sonuç</b> sırasıyla personelin elle işaretlemesinden, bağlı rezervasyon / MICE / talep kayıtlarından ve yapay zekânın sohbeti okuyarak yaptığı değerlendirmeden alınır. Yapay zekâ ayrıca teşekkür, onay gibi yanıt gerektirmeyen mesajları ve bitmiş sohbetleri ayırır; bu sohbetler "yanıt bekleyen" sayılmaz.
    ${d.ai.analyzed ? `Dönemdeki ${total} sohbetten ${d.ai.fresh} tanesi yapay zekâyla analiz edilmiştir.` : ''}
    ${d.staff_excluded?.length ? `Personelin kendi numarasından yazdığı ${d.staff_excluded.length} sohbet rapora dahil edilmemiştir.` : ''}
    Satış tutarları yalnızca sohbette veya kayıtlarda açıkça geçen tutarlardır.</p>
  </div>`;

  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(hotel)} · WhatsApp Raporu ${dDate(d.from)}–${dDate(d.to)}</title><style>
    *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f;margin:28px auto;max-width:900px;padding:0 28px;font-size:12.5px;line-height:1.45;background:#fff}
    header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #d2d2d7;padding-bottom:12px}
    .cover{padding:26px 0 18px}.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-size:11px;color:#8a6d3b;font-weight:600}
    h1{font-size:26px;margin:6px 0 4px;letter-spacing:-.01em}.period{font-size:14px;color:#424245}
    h2{font-size:15px;margin:26px 0 10px;padding-bottom:5px;border-bottom:2px solid #1d1d1f}h3{font-size:13px;margin:16px 0 6px}
    .muted{color:#86868b;font-weight:400}.ok{color:#1f9d55}.sm{font-size:11.5px}.nw{white-space:nowrap}
    .summary{background:#f5f5f7;border-radius:12px;padding:6px 20px 12px;border-left:4px solid #8a6d3b}.summary h2{border:0;margin-top:14px}
    .summary ul{margin:0;padding-left:18px}.summary li{margin:5px 0}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0 4px}
    .kpi{border:1px solid #e5e5ea;border-radius:10px;padding:10px 12px}.kl{font-size:11px;color:#6e6e73;text-transform:uppercase;letter-spacing:.04em}
    .kv{font-size:22px;font-weight:700;margin:2px 0}.ks{font-size:11px;color:#6e6e73}
    .two{display:grid;grid-template-columns:1fr 1fr;gap:28px}
    table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #ececf0;vertical-align:top}
    th{background:#f5f5f7;font-size:11px;text-transform:uppercase;letter-spacing:.03em;color:#515154}td.r,th.r{text-align:right}
    table.bars td{border:0;padding:3px 4px}.bl{width:42%;font-size:12px}.bb{width:42%}.bb i{display:block;height:10px;border-radius:5px;min-width:0}.bn{text-align:right;white-space:nowrap;font-size:12px}
    .note{font-size:11px;color:#6e6e73;margin:6px 0 0}
    .method{margin-top:28px;padding-top:10px;border-top:1px solid #d2d2d7;font-size:10.5px;color:#6e6e73}.method h3{color:#1d1d1f;margin:0 0 4px}
    footer{margin-top:16px;font-size:10px;color:#a1a1a6;display:flex;justify-content:space-between}
    .btn{position:fixed;bottom:18px;right:18px;padding:9px 16px;border-radius:8px;border:0;background:#0071e3;color:#fff;cursor:pointer;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,.15)}
    tr,.kpi,.summary{break-inside:avoid}h2{break-after:avoid}
    @media print{.btn{display:none}body{margin:0;max-width:none;padding:0}.pb{break-before:page}}
    @page{size:A4;margin:14mm 12mm}
  </style></head><body><button class="btn" onclick="print()">Yazdır / PDF olarak kaydet</button>
  <header><div>${HOTEL.logo?.full ? `<img src="${HOTEL.logo.full}" style="height:44px">` : `<b style="font-size:18px">${esc(hotel)}</b>`}</div><div class="muted" style="text-align:right;font-size:11px">${esc(hotel)}<br>Hazırlanma: ${dTs(now)}</div></header>
  ${body}
  <footer><span>${esc(hotel)} · WhatsApp Satış ve Müşteri İletişimi Raporu</span><span>${dDate(d.from)} – ${dDate(d.to)}</span></footer>
  </body></html>`;
}

export function registerRoutes(app) {
  app.get('/api/reports/chats/print', (req, res) => {
    try { res.type('html').send(reportHtml(req.query)); } catch (e) { res.status(500).type('text').send('Rapor oluşturulamadı: ' + e.message); }
  });
}
