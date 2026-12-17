/* Sohbet Raporu: yanıt süreleri ve sohbet sonuçları (satış / kayıp / boş) + gelen kutusunda sonuç işaretleme */
import { $, esc, api, toast, state, fmtPhone, fmtDate, hooks, registerModule, today } from '../core.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 13V10M12 13V7M16 13v-2"/></svg>';
export const OUT = {
  sold: { label: 'Satış yapıldı', short: 'Satış', color: 'var(--green)', cls: 'o-sold' },
  negotiation: { label: 'Teklif / görüşme sürüyor', short: 'Görüşülüyor', color: 'var(--accent)', cls: 'o-neg' },
  open: { label: 'Yeni / devam ediyor', short: 'Devam ediyor', color: '#8e8e93', cls: 'o-open' },
  lost: { label: 'Satış olmadı', short: 'Kayıp', color: 'var(--red)', cls: 'o-lost' },
  empty: { label: 'Boş sohbet', short: 'Boş', color: 'var(--orange)', cls: 'o-empty' },
  other: { label: 'Satış dışı (misafir, tedarikçi vb.)', short: 'Satış dışı', color: '#5e5ce6', cls: 'o-other' },
};
const LOST_REASONS = ['Fiyat yüksek bulundu', 'Müsaitlik yok', 'Başka otel seçti', 'Tarih değişti / iptal', 'Yanıt vermedi', 'Sadece bilgi aldı'];
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const money = (n, c) => `${Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ${c || ''}`.trim();
const S = { from: today().slice(0, 8) + '01', to: today(), user: '', outcome: '', group: '', q: '', sort: 'last_at', dir: -1, data: null };

/** Dakikayı okunur süreye çevirir: 45 sn, 12 dk, 2 sa 10 dk, 1,5 gün */
export function dur(min) {
  if (min == null || !isFinite(min)) return '—';
  if (min < 1) return `${Math.max(1, Math.round(min * 60))} sn`;
  if (min < 60) return `${Math.round(min)} dk`;
  if (min < 1440) { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} sa ${m} dk` : `${h} sa`; }
  return `${(min / 1440).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} gün`;
}
const speedCls = (min) => (min == null ? '' : min <= 15 ? 'sp-good' : min <= 60 ? 'sp-mid' : 'sp-bad');
const dt = (ms) => { if (!ms) return '—'; const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} ${p(d.getHours())}:${p(d.getMinutes())}`; };
export const outBadge = (k, manual, ai) => `<span class="o-badge ${OUT[k]?.cls || ''}" title="${manual ? 'Elle işaretlendi' : ai ? 'Yapay zekâ değerlendirmesi' : 'Otomatik belirlendi'}">${esc(OUT[k]?.short || k)}${manual ? '' : ai ? ' <i>YZ</i>' : ' <i>oto</i>'}</span>`;
const SENT = { positive: ['🙂', 'Memnun'], neutral: ['😐', 'Nötr'], negative: ['🙁', 'Memnun değil'] };
const TOPIC = { konaklama: 'Konaklama', etkinlik: 'Etkinlik / MICE', restoran: 'Restoran', transfer_tur: 'Transfer / tur', mevcut_misafir: 'Mevcut misafir', bilgi: 'Bilgi', sikayet: 'Şikâyet', satis_disi: 'Satış dışı', diger: 'Diğer' };
let aiPoll = null;
const kpi = (label, value, sub = '', cls = '') => `<div class="card stat cr-kpi"><div class="label">${label}</div><div class="value ${cls}">${value}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
const qs = () => new URLSearchParams(Object.entries({ from: S.from, to: S.to, user: S.user, outcome: S.outcome, group: S.group }).filter(([, v]) => v)).toString();

function hbars(rows, { label, value, fmt = (v) => v, color = () => 'var(--accent)' }) {
  const max = Math.max(1, ...rows.map(value));
  return rows.length ? `<div class="bars">${rows.map((r) => `<div class="bar-row"><span>${esc(label(r))}</span><div class="bar"><i style="width:${(100 * value(r) / max).toFixed(1)}%;background:${color(r)}"></i></div><b>${fmt(value(r), r)}</b></div>`).join('')}</div>` : '<div class="empty small">Veri yok</div>';
}

function outcomeStrip(by, total) {
  if (!total) return '<div class="empty small">Bu dönemde sohbet yok</div>';
  return `<div class="cr-strip">${by.filter((o) => o.n).map((o) => `<i style="flex:${o.n};background:${OUT[o.key].color}" title="${esc(OUT[o.key].label)}: ${o.n}"></i>`).join('')}</div>
    <div class="cr-legend">${by.map((o) => `<button class="cr-leg ${S.outcome === o.key ? 'on' : ''}" data-act="cr-filter-outcome" data-k="${o.key}"><span style="background:${OUT[o.key].color}"></span>${esc(OUT[o.key].label)}<b>${o.n}</b><em>${total ? Math.round(100 * o.n / total) : 0}%</em></button>`).join('')}</div>`;
}

function hourChart(rows) {
  const max = Math.max(1, ...rows.map((r) => r.turns));
  return `<div class="cr-hours">${rows.map((r) => `<div class="cr-h" title="${String(r.hour).padStart(2, '0')}:00 · ${r.turns} talep${r.avg_min != null ? ' · ort. yanıt ' + dur(r.avg_min) : ''}">
      <div class="cr-hb"><i class="${speedCls(r.avg_min)}" style="height:${(100 * r.turns / max).toFixed(1)}%"></i></div><span>${r.hour % 3 === 0 ? String(r.hour).padStart(2, '0') : ''}</span></div>`).join('')}</div>
    <div class="small muted cr-hint"><span><i class="dotk sp-good"></i> 15 dk içinde</span><span><i class="dotk sp-mid"></i> 15–60 dk</span><span><i class="dotk sp-bad"></i> 1 saatten uzun</span><span>· çubuk yüksekliği = gelen talep sayısı</span></div>`;
}

function sortRows(rows) {
  const k = S.sort, d = S.dir;
  const val = (r) => (k === 'name' ? (r.name || r.phone).toLocaleLowerCase('tr') : k === 'outcome' ? Object.keys(OUT).indexOf(r.outcome) : r[k] ?? (d > 0 ? Infinity : -Infinity));
  return [...rows].sort((a, b) => { const x = val(a), y = val(b); return x < y ? -d : x > y ? d : 0; });
}
function tableHtml() {
  const f = S.q.toLocaleLowerCase('tr');
  const rows = sortRows(S.data.rows.filter((r) => !f || (r.name || '').toLocaleLowerCase('tr').includes(f) || r.phone.includes(f.replace(/\D/g, '') || '§') || (r.owner_name || '').toLocaleLowerCase('tr').includes(f)));
  const th = (k, l, cls = '') => `<th class="sortable ${cls} ${S.sort === k ? 'on' : ''}" data-act="cr-sort" data-k="${k}">${l}${S.sort === k ? (S.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  return `<table class="cr-table"><thead><tr>${th('name', 'Müşteri')}${th('first_at', 'İlk mesaj')}${th('last_at', 'Son hareket')}${th('in', 'Mesaj', 'num')}${th('first_rt_min', 'İlk yanıt', 'num')}${th('avg_rt_min', 'Ort. yanıt', 'num')}${th('owner_name', 'Sorumlu')}${th('outcome', 'Sonuç')}${th('amount', 'Tutar', 'num')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td><a href="#inbox?c=${r.id}"><b>${esc(r.name || fmtPhone(r.phone))}</b></a>${r.ai_sentiment ? ` <span title="${SENT[r.ai_sentiment]?.[1] || ''}">${SENT[r.ai_sentiment]?.[0] || ''}</span>` : ''}<div class="small muted mono">${r.name ? esc(fmtPhone(r.phone)) + ' · ' : ''}${r.initiator === 'customer' ? 'müşteri yazdı' : 'biz yazdık'}${r.ai_topic ? ' · ' + esc(TOPIC[r.ai_topic] || r.ai_topic) : ''}</div>${r.ai_summary ? `<div class="cr-sum">${esc(r.ai_summary)}${r.ai_fresh ? '' : ' <span class="muted">(yeni mesaj var, yeniden analiz edilecek)</span>'}</div>` : ''}</td>
      <td class="small">${dt(r.first_at)}</td><td class="small">${dt(r.last_at)}</td>
      <td class="num small">${r.in} <span class="muted">/ ${r.out}${r.auto ? ` +${r.auto} oto` : ''}</span></td>
      <td class="num"><span class="sp ${speedCls(r.first_rt_min)}">${r.first_rt_min != null ? dur(r.first_rt_min) : r.new_in_period && r.initiator === 'customer' ? '<span class="sp sp-bad">yanıtsız</span>' : '—'}</span>${r.first_rt_biz_min != null && r.first_rt_biz_min !== r.first_rt_min ? `<div class="small muted">mesai: ${dur(r.first_rt_biz_min)}</div>` : ''}</td>
      <td class="num"><span class="sp ${speedCls(r.avg_rt_min)}">${dur(r.avg_rt_min)}</span>${r.waiting_since ? `<div class="small" style="color:var(--red)">bekliyor · ${dt(r.waiting_since)}</div>` : ''}</td>
      <td class="small">${esc(r.owner_name)}</td>
      <td><button class="o-btn" data-act="cr-outcome" data-id="${r.id}" title="${esc(r.outcome_via)}">${outBadge(r.outcome, r.outcome_manual, r.outcome_ai)}</button>${r.outcome_reason ? `<div class="small muted">${esc(r.outcome_reason)}</div>` : ''}</td>
      <td class="num">${r.amount ? money(r.amount, r.currency) : '—'}</td></tr>`).join('') || `<tr><td colspan="9" class="empty small">Kayıt yok</td></tr>`}</tbody></table>`;
}

async function page() {
  const [d, users, groups, ai] = await Promise.all([api(`/reports/chats?${qs()}`), api('/users').catch(() => []), api('/groups').catch(() => []), api('/ai/status').catch(() => null)]);
  S.ai = ai;
  S.data = d;
  const K = d.kpi;
  const presets = [['Bugün', today(), today()], ['Son 7 gün', addDays(today(), -6), today()], ['Bu ay', today().slice(0, 8) + '01', today()], ['Son 30 gün', addDays(today(), -29), today()], ['Son 90 gün', addDays(today(), -89), today()], ['Bu yıl', today().slice(0, 4) + '-01-01', today()]];
  const rev = Object.entries(K.revenue || {}).map(([c, v]) => money(v, c)).join(' · ');
  const staffOpts = [...new Map(d.staff.map((s) => [String(s.key), s.name])).entries()];
  for (const u of users) if (!staffOpts.some(([k]) => k === String(u.id))) staffOpts.push([String(u.id), u.name || u.username]);
  const groupList = (Array.isArray(groups) ? groups : groups.groups || []).filter((g) => !g.archived);
  const filterNote = [S.user && `Sorumlu: ${staffOpts.find(([k]) => k === S.user)?.[1] || S.user}`, S.outcome && `Sonuç: ${OUT[S.outcome]?.label}`, S.group && `Grup: ${groupList.find((g) => String(g.id) === S.group)?.name || ''}`].filter(Boolean).join(' · ');
  return `
  <div class="cr">
    <div class="print-only cr-print-head"><div><h1>${esc(state.settings.hotel_name || '')} · Sohbet Performans Raporu</h1><p>${fmtDate(d.from)} – ${fmtDate(d.to)}${filterNote ? ' · ' + esc(filterNote) : ''}</p></div><p class="small">Oluşturma: ${dt(Date.now())} · Mesai saatleri ${d.hours.start}:00–${d.hours.end}:00</p></div>
    <div class="page-head no-print"><div><h1>Sohbet Raporu</h1><p class="muted">${fmtDate(d.from)} – ${fmtDate(d.to)} · yanıt hızı ve sohbet sonuçları${filterNote ? ' · <b>' + esc(filterNote) + '</b>' : ''}</p></div>
      <div class="actions"><a class="btn btn-sm btn-primary" href="/api/reports/chats/print?${qs()}" target="_blank" rel="noopener" title="Sunuma hazır, PDF olarak kaydedilebilen yönetici raporu">📄 Yönetici raporu</a><button class="btn btn-sm" data-act="cr-print">🖨️ Yazdır / PDF</button><a class="btn btn-sm" href="/api/reports/chats.csv?${qs()}" download>⬇︎ Excel (CSV)</a></div></div>
    <div class="card cr-filters no-print">
      <div class="segment">${presets.map(([l, f, t]) => `<button data-act="cr-range" data-f="${f}" data-t="${t}" class="${S.from === f && S.to === t ? 'active' : ''}">${l}</button>`).join('')}</div>
      <div class="cr-frow">
        <input class="input" type="date" id="cr-from" value="${S.from}"><span class="muted">–</span><input class="input" type="date" id="cr-to" value="${S.to}">
        <select class="input" id="cr-user"><option value="">Tüm personel</option>${staffOpts.map(([k, n]) => `<option value="${esc(k)}" ${S.user === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <select class="input" id="cr-outcome"><option value="">Tüm sonuçlar</option>${Object.entries(OUT).map(([k, o]) => `<option value="${k}" ${S.outcome === k ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
        ${groupList.length ? `<select class="input" id="cr-group"><option value="">Tüm gruplar</option>${groupList.map((g) => `<option value="${g.id}" ${S.group === String(g.id) ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}
        ${S.user || S.outcome || S.group ? '<button class="btn btn-sm btn-ghost" data-act="cr-clear">Filtreleri temizle</button>' : ''}
      </div>
    </div>

    ${aiBanner(d, ai)}
    <h3 class="cr-sec">Yanıt hızı</h3>
    <div class="grid grid-4">
      ${kpi('Sohbet', K.conversations, `${K.customer_started} müşteri başlattı · ${K.we_started} biz başlattık`)}
      ${kpi('Ortalama ilk yanıt', dur(K.first_rt_avg), `medyan ${dur(K.first_rt_median)} · mesai içi ${dur(K.first_rt_biz_avg)}`, speedCls(K.first_rt_avg))}
      ${kpi('15 dk içinde yanıt', K.within_15 != null ? `%${K.within_15}` : '—', K.within_60 != null ? `1 saat içinde %${K.within_60}` : 'ilk yanıtlara göre', K.within_15 >= 80 ? 'green' : K.within_15 >= 50 ? 'orange' : K.within_15 != null ? 'red' : '')}
      ${kpi('Yanıt bekleyen', K.unanswered, `ortalama yanıt (tüm turlar) ${dur(K.rt_avg)}`, K.unanswered ? 'red' : 'green')}
    </div>
    <h3 class="cr-sec">Sonuç</h3>
    <div class="grid grid-4">
      ${kpi('Satış', K.sold, rev || 'tutar girilmemiş', 'green')}
      ${kpi('Dönüşüm oranı', K.conversion != null ? `%${K.conversion}` : '—', 'satış / tüm satış sohbetleri')}
      ${kpi('Kazanma oranı', K.win_rate != null ? `%${K.win_rate}` : '—', 'sonuçlanan sohbetler içinde')}
      ${kpi('Boş sohbet', K.empty_pct != null ? `%${K.empty_pct}` : '—', `${d.byOutcome.find((o) => o.key === 'empty')?.n || 0} sohbet satışa dönmedi`, 'orange')}
    </div>

    <div class="card cr-card"><div class="card-head"><h3>Sohbet sonuçları</h3><span class="small muted no-print">Etikete tıklayın: listeyi o sonuca göre süzer</span></div>${outcomeStrip(d.byOutcome, K.conversations)}</div>

    <div class="grid grid-2 cr-grid">
      <div class="card"><div class="card-head"><h3>İlk yanıt süresi dağılımı</h3></div>
        ${hbars(d.buckets, { label: (b) => b.label, value: (b) => b.n, color: (b) => (/^5 dk|5–15/.test(b.label) ? 'var(--green)' : /15–60/.test(b.label) ? 'var(--orange)' : 'var(--red)') })}</div>
      <div class="card"><div class="card-head"><h3>Saatlere göre gelen talep ve yanıt hızı</h3></div>${hourChart(d.byHour)}</div>
    </div>

    <div class="card cr-card"><div class="card-head"><h3>Personel performansı</h3><span class="small muted">Sorumlu: sohbete atanan kişi, yoksa en çok yanıt veren</span></div>
      <div class="table-wrap"><table class="cr-table"><thead><tr><th>Personel</th><th class="num">Sohbet</th><th class="num">Yanıt</th><th class="num">Ort. ilk yanıt</th><th class="num">Ort. yanıt</th><th class="num">Medyan</th><th class="num">Satış</th><th class="num">Kayıp</th><th class="num">Boş</th><th class="num">Dönüşüm</th><th class="num">Ciro</th></tr></thead>
      <tbody>${d.staff.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td class="num">${s.convs}</td><td class="num">${s.turns}</td><td class="num"><span class="sp ${speedCls(s.avg_first_min)}">${dur(s.avg_first_min)}</span></td><td class="num"><span class="sp ${speedCls(s.avg_rt_min)}">${dur(s.avg_rt_min)}</span></td><td class="num">${dur(s.median_rt_min)}</td>
        <td class="num" style="color:var(--green)"><b>${s.sold}</b></td><td class="num">${s.lost}</td><td class="num">${s.empty}</td><td class="num">${s.conversion != null ? '%' + s.conversion : '—'}</td><td class="num small">${Object.entries(s.revenue).map(([c, v]) => money(v, c)).join('<br>') || '—'}</td></tr>`).join('') || '<tr><td colspan="11" class="empty small">Henüz panelden ya da telefondan yanıt yok</td></tr>'}</tbody></table></div>
      <p class="small muted" style="margin-top:8px">"Telefon (WhatsApp)": yanıt panel yerine doğrudan telefondaki WhatsApp'tan yazılmış. Bu güncellemeden önce panelden yazılan mesajlarda personel bilgisi tutulmadığı için onlar "Panel (eski kayıt)" görünür.</p></div>

    ${d.byTopic?.length ? `<div class="grid grid-2 cr-grid"><div class="card"><div class="card-head"><h3>Konulara göre sohbetler</h3><span class="small muted">yapay zekâ</span></div>
        ${hbars(d.byTopic, { label: (t) => t.label, value: (t) => t.n, fmt: (v, t) => `${v}${t.sold ? ` · <span style="color:var(--green)">${t.sold} satış</span>` : ''}`, color: () => 'var(--accent)' })}</div>
      <div class="card"><div class="card-head"><h3>Müşteri memnuniyeti</h3><span class="small muted">yapay zekâ</span></div>
        ${hbars([['positive', 'var(--green)'], ['neutral', '#8e8e93'], ['negative', 'var(--red)']].map(([k, c]) => ({ k, c, n: d.sentiment[k] })), { label: (x) => `${SENT[x.k][0]} ${SENT[x.k][1]}`, value: (x) => x.n, color: (x) => x.c })}</div></div>` : ''}
    ${d.lostReasons.length ? `<div class="card cr-card"><div class="card-head"><h3>Satış olmama nedenleri</h3></div>${hbars(d.lostReasons, { label: (x) => x.reason, value: (x) => x.n, color: () => 'var(--red)' })}</div>` : ''}

    <div class="card cr-card"><div class="card-head"><h3>Tüm sohbetler <span class="muted small">(${d.rows.length})</span></h3><input class="input no-print" id="cr-q" placeholder="İsim, numara veya personel ara" value="${esc(S.q)}" style="max-width:260px"></div>
      <div class="table-wrap" id="cr-table">${tableHtml()}</div>
      <p class="small muted" style="margin-top:10px">Sonucu değiştirmek için sonuç etiketine tıklayın. <i>YZ</i> yazanlar yapay zekânın sohbeti okuyarak verdiği sonuçtur; <i>oto</i> yazanlar sistemin bağlı rezervasyon, MICE etkinliği ve talep kartından çıkardığı sonuçtur; hiçbir kayıt yoksa ve sohbette 7 gündür hareket yoksa "Boş sohbet" sayılır. Yanıt süresi: müşterinin mesajından personelin ilk yanıtına kadar geçen süre (otomatik yanıt sayılmaz). Yapay zekâ, müşterinin yanıt gerektirmeyen mesajlarını (teşekkür, onay, bilgi verme) ve sohbetin bitip bitmediğini belirler; bu mesajlar yanıt süresine girmez. Yapay zekâ analizi olmayan sohbetlerde "teşekkürler, tamam, 👍" gibi kapanış mesajları ile kapatılan ya da sonucu işaretlenen sohbetler "yanıt bekliyor" sayılmaz. "Mesai içi" süre ${d.hours.start}:00–${d.hours.end}:00 dışındaki beklemeyi saymaz. Bir sohbet personelin kendi numarasından yazılmışsa sonuç etiketine tıklayıp "Personel — rapora alma" seçin.</p>
    </div>
    ${d.staff_excluded?.length ? `<div class="card cr-card no-print"><div class="card-head"><h3>Rapora alınmayan personel sohbetleri <span class="muted small">(${d.staff_excluded.length})</span></h3></div>
      <p class="small muted" style="margin:0 0 8px">Personelin kendi numarasından yazdığı sohbetler yanıt süresine, sonuçlara ve yapay zekâ analizine girmez. Adı bir panel kullanıcısının ad-soyadıyla aynı olan ya da yapay zekânın personel / iç birim yazışması (muhasebe, resepsiyon vb.) olarak belirlediği sohbetler otomatik ayrılır.</p>
      <div class="cr-staff">${d.staff_excluded.map((x) => `<span class="chip">👤 ${esc(x.name || fmtPhone(x.phone))} <span class="muted small">${x.via === 'auto' ? 'ad eşleşmesi' : x.via === 'ai' ? 'yapay zekâ' : 'elle'}</span> <button class="btn btn-sm btn-ghost" data-act="cr-staff-undo" data-id="${x.id}">Rapora geri al</button></span>`).join(' ')}</div></div>` : ''}
  </div>`;
}

/** Sonuç işaretleme penceresi (rapor ve gelen kutusu ortak) */
export async function outcomeModal(convId, onDone) {
  const cur = await api(`/conversations/${convId}/outcome`);
  const root = $('#modal-root');
  const sel = cur.manual ? cur.key : '';
  root.innerHTML = `<div class="modal-bg"><div class="modal" style="width:min(520px,calc(100vw - 32px))"><h2>Sohbet sonucu</h2>
    <p class="small muted" style="margin:4px 0 12px">Şu an: ${outBadge(cur.key, cur.manual)} <span class="muted">· ${esc(cur.via)}</span></p>
    <div class="o-pick">${['', 'sold', 'negotiation', 'lost', 'empty', 'other'].map((k) => `<label class="o-opt ${sel === k ? 'on' : ''}"><input type="radio" name="o" value="${k}" ${sel === k ? 'checked' : ''}><span class="o-dot" style="background:${k ? OUT[k].color : 'transparent'};${k ? '' : 'border:2px dashed var(--line)'}"></span><span><b>${k ? esc(OUT[k].label) : 'Otomatik'}</b><em>${k ? { sold: 'Rezervasyon / satış gerçekleşti', negotiation: 'Teklif verildi, cevap bekleniyor', lost: 'Görüşüldü ama satış olmadı', empty: 'Sadece soru sordu, iletişim sürmedi', other: 'Mevcut misafir, tedarikçi, iş başvurusu… (dönüşüme katılmaz)' }[k] : 'Rezervasyon, talep ve MICE kaydına göre sistem belirlesin'}</em></span></label>`).join('')}</div>
    <div id="o-extra"></div>
    <p class="small muted" style="margin:14px 0 0">${cur.staff ? `👤 Bu sohbet <b>personel</b> sohbeti sayılıyor${cur.staff === 'auto' ? ' (adı bir kullanıcıyla eşleşiyor)' : cur.staff === 'ai' ? ' (yapay zekâ iç yazışma olarak belirledi)' : ''}; rapora ve yapay zekâ analizine alınmıyor. <button type="button" class="btn btn-sm btn-ghost" data-staff="-1">Personel değil</button>` : `Bu kişi otel personeliyse: <button type="button" class="btn btn-sm btn-ghost" data-staff="1">👤 Personel — rapora alma</button>`}</p>
    <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-primary" data-x="1">Kaydet</button></div></div></div>`;
  root.querySelectorAll('[data-staff]').forEach((b) => b.onclick = async () => {
    try { await api(`/conversations/${convId}/staff`, { method: 'PUT', body: { staff: Number(b.dataset.staff) } }); root.innerHTML = ''; toast(b.dataset.staff === '1' ? 'Personel olarak işaretlendi; rapora alınmayacak' : 'Personel işareti kaldırıldı', 'ok'); onDone?.(); }
    catch (e) { toast(e.message, 'err'); }
  });
  const extra = () => {
    const k = root.querySelector('input[name=o]:checked')?.value || '';
    root.querySelectorAll('.o-opt').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    $('#o-extra').innerHTML = k === 'sold' ? `<div class="form-grid" style="margin-top:12px"><div class="field"><label>Satış tutarı</label><input class="input" id="o-amount" inputmode="decimal" value="${cur.manual && cur.amount != null ? cur.amount : ''}" placeholder="ör. 450"></div><div class="field"><label>Para birimi</label><select class="input" id="o-cur">${['EUR', 'TRY', 'USD', 'GBP'].map((c) => `<option ${((cur.manual && cur.currency) || state.settings.default_currency || 'EUR') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>`
      : k === 'lost' || k === 'empty' || k === 'other' ? `<div class="field" style="margin-top:12px"><label>${k === 'lost' ? 'Neden' : 'Not'}</label><input class="input" id="o-reason" list="o-reasons" value="${esc(cur.manual ? cur.reason : '')}" placeholder="${k === 'lost' ? 'Seçin veya yazın' : 'İsteğe bağlı'}">${k === 'lost' ? `<datalist id="o-reasons">${LOST_REASONS.map((r) => `<option value="${esc(r)}">`).join('')}</datalist><div class="o-chips">${LOST_REASONS.map((r) => `<button type="button" class="chip-btn" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}</div>` : '';
    root.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { $('#o-reason').value = b.dataset.r; });
  };
  root.querySelectorAll('input[name=o]').forEach((i) => i.onchange = extra); extra();
  root.querySelector('.modal-bg').onclick = (e) => { if (e.target.classList.contains('modal-bg')) root.innerHTML = ''; };
  root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
    if (b.dataset.x !== '1') { root.innerHTML = ''; return; }
    const k = root.querySelector('input[name=o]:checked')?.value || '';
    try {
      const r = await api(`/conversations/${convId}/outcome`, { method: 'PUT', body: { outcome: k, amount: $('#o-amount')?.value ?? null, currency: $('#o-cur')?.value, reason: $('#o-reason')?.value || '' } });
      root.innerHTML = ''; toast(`Sonuç: ${r.label}`, 'ok'); onDone?.(r);
    } catch (e) { toast(e.message, 'err'); }
  });
}

const reload = () => { if (state.route === 'chatreport') hooks.navigate(); };

function aiBanner(d, ai) {
  const total = d.rows.length;
  if (!ai || !ai.enabled) {
    return `<div class="card cr-ai off no-print"><span class="cr-ai-ic">🤖</span><div><b>Yapay zekâ analizi kapalı.</b> Açıldığında Claude her sohbeti okuyup sohbetin bitip bitmediğini, gerçekten yanıt bekleyen mesajları, sonucu ve konuyu belirler; rapor çok daha isabetli olur.
      ${state.user?.role === 'admin' ? '<a href="#settings">Ayarlar → Yapay Zekâ</a>' : 'Yöneticiniz Ayarlar → Yapay Zekâ bölümünden açabilir.'}</div></div>`;
  }
  const q = ai.queue;
  const busy = q.running || q.pending;
  return `<div class="card cr-ai no-print"><span class="cr-ai-ic">🤖</span><div style="flex:1"><b>Yapay zekâ analizi açık</b> · bu dönemdeki ${total} sohbetin <b>${d.ai.fresh}</b>'i güncel analizli${d.ai.analyzed > d.ai.fresh ? `, ${d.ai.analyzed - d.ai.fresh}'inde yeni mesaj var` : ''}.
      ${busy ? `<div class="cr-prog"><i style="width:${q.total ? Math.round(100 * (q.done + q.failed) / q.total) : 5}%"></i></div><span class="small muted">Analiz ediliyor: ${q.done + q.failed} / ${q.total}${q.failed ? ` · ${q.failed} hata` : ''}</span>` : ''}
      ${ai.last_error ? (/denenecek/.test(ai.last_error) ? `<div class="small" style="color:var(--orange)">ℹ️ ${esc(ai.last_error)}</div>` : `<div class="small" style="color:var(--red)">Son hata: ${esc(ai.last_error)}</div>`) : ''}</div>
    ${busy ? '' : `<button class="btn btn-sm" data-act="cr-ai-run">Bu dönemi analiz et</button>${state.user?.role === 'admin' ? '<button class="btn btn-sm btn-ghost" data-act="cr-ai-run" data-force="1" title="Analizli sohbetleri de baştan değerlendirir">Tümünü yeniden</button>' : ''}`}</div>`;
}
function watchAi() {
  clearInterval(aiPoll);
  const q = S.ai?.queue;
  if (!q || !(q.running || q.pending)) return;
  aiPoll = setInterval(async () => {
    if (state.route !== 'chatreport') { clearInterval(aiPoll); return; }
    const st = await api('/ai/status').catch(() => null);
    if (!st) return;
    S.ai = st;
    const done = !(st.queue.running || st.queue.pending);
    if (done) { clearInterval(aiPoll); toast('Yapay zekâ analizi tamamlandı', 'ok'); reload(); return; }
    const bar = document.querySelector('.cr-prog i'); if (bar && st.queue.total) bar.style.width = `${Math.round(100 * (st.queue.done + st.queue.failed) / st.queue.total)}%`;
    const lbl = document.querySelector('.cr-prog + span'); if (lbl) lbl.textContent = `Analiz ediliyor: ${st.queue.done + st.queue.failed} / ${st.queue.total}`;
  }, 4000);
}

registerModule({
  routes: [{ route: 'chatreport', label: 'Sohbet Raporu', icon: ICON, group: 'Yönetim', roles: ['admin', 'sales'] }],
  pages: { chatreport: page },
  afterRender(route) {
    if (route !== 'chatreport') return;
    watchAi();
    const bind = (id, key) => { const el = $(id); if (el) el.onchange = (e) => { S[key] = e.target.value; reload(); }; };
    bind('#cr-user', 'user'); bind('#cr-outcome', 'outcome'); bind('#cr-group', 'group');
    const dates = () => { const f = $('#cr-from').value, t = $('#cr-to').value; if (f && t && f <= t) { S.from = f; S.to = t; reload(); } };
    $('#cr-from').onchange = dates; $('#cr-to').onchange = dates;
    const q = $('#cr-q'); if (q) q.oninput = (e) => { S.q = e.target.value; $('#cr-table').innerHTML = tableHtml(); };
  },
  actions: {
    'cr-range': (el) => { S.from = el.dataset.f; S.to = el.dataset.t; reload(); },
    'cr-clear': () => { S.user = S.outcome = S.group = ''; reload(); },
    'cr-filter-outcome': (el) => { S.outcome = S.outcome === el.dataset.k ? '' : el.dataset.k; reload(); },
    'cr-sort': (el) => { const k = el.dataset.k; if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = ['name', 'owner_name'].includes(k) ? 1 : -1; } $('#cr-table').innerHTML = tableHtml(); },
    'cr-outcome': (_el, id) => outcomeModal(id, reload),
    'cr-staff-undo': async (_el, id) => { try { await api(`/conversations/${id}/staff`, { method: 'PUT', body: { staff: -1 } }); toast('Sohbet yeniden rapora alındı', 'ok'); reload(); } catch (e) { toast(e.message, 'err'); } },
    'cr-print': () => window.print(),
    'cr-ai-run': async (el) => {
      el.disabled = true;
      try { const r = await api('/ai/analyze', { method: 'POST', body: { from: S.from, to: S.to, force: el.dataset.force === '1' } }); toast(r.queued ? `${r.queued} sohbet analiz ediliyor…` : 'Analiz edilecek yeni sohbet yok (son 10 dakikada yazışılanlar biraz sonra analiz edilir)', 'ok'); reload(); }
      catch (e) { toast(e.message, 'err'); el.disabled = false; }
    },
  },
});
