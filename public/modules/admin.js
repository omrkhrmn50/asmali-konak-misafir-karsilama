/* Raporlar, Genel Bakış satış özeti ve kullanıcı yönetimi (Ayarlar) */
import { $, esc, api, toast, confirmModal, state, I, fmtDate, fmtDT, badge, hooks, registerModule, today } from '../core.js';

const CHART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-5 4 3 5-7"/></svg>';
const ROLES = { admin: 'Yönetici', sales: 'Satış', reception: 'Resepsiyon' };
const SRC = { whatsapp: 'WhatsApp', phone: 'Telefon', email: 'E-posta', web: 'Web', agency: 'Acente', walkin: 'Otelde' };
const STG = { new: 'Yeni', offered: 'Teklif', awaiting_payment: 'Ödeme bekliyor', confirmed: 'Onaylı', lost: 'Kayıp' };
const addDays = (d, n) => { const [y, m, day] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const money = (n, c) => `${Number(n || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ${c || ''}`;
const S = { from: today().slice(0, 8) + '01', to: today() };

const tile = (label, value, cls = '', sub = '') => `<div class="card stat"><div class="label">${label}</div><div class="value ${cls}">${value}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
function bars(rows, labelOf, valueOf, fmt = (v) => v) {
  const max = Math.max(1, ...rows.map(valueOf));
  return rows.length ? `<div class="bars">${rows.map((r) => `<div class="bar-row"><span>${esc(labelOf(r))}</span><div class="bar"><i style="width:${(100 * valueOf(r) / max).toFixed(1)}%"></i></div><b>${fmt(valueOf(r), r)}</b></div>`).join('')}</div>` : '<div class="empty small">Veri yok</div>';
}

async function reportsPage() {
  const r = await api(`/reports?from=${S.from}&to=${S.to}`);
  const L = r.leads, C = r.chats;
  const presets = [['Bu ay', today().slice(0, 8) + '01', today()], ['Son 30 gün', addDays(today(), -29), today()], ['Son 90 gün', addDays(today(), -89), today()], ['Bu yıl', today().slice(0, 4) + '-01-01', today()]];
  return `
    <div class="page-head"><div><h1>Raporlar</h1><p class="muted">${fmtDate(r.from)} – ${fmtDate(r.to)}</p></div>
      <div class="actions"><div class="segment">${presets.map(([l, f, t]) => `<button data-act="rep-range" data-f="${f}" data-t="${t}" class="${S.from === f && S.to === t ? 'active' : ''}">${l}</button>`).join('')}</div></div></div>
    <div class="actions" style="margin:-10px 0 18px"><span class="small muted">Özel aralık:</span><input class="input" type="date" id="rep-from" value="${S.from}" style="width:160px"><input class="input" type="date" id="rep-to" value="${S.to}" style="width:160px"><button class="btn btn-sm" data-act="rep-apply">Uygula</button></div>
    <div class="grid grid-4">
      ${tile('Yeni talep', L.new, 'accent', `${L.offers} teklif gönderildi`)}
      ${tile('Onaylanan', L.confirmed, 'green', L.conversion != null ? `dönüşüm %${L.conversion}` : '')}
      ${tile('Kaybedilen', L.lost, L.lost ? 'red' : '')}
      ${tile('Onaylı teklif tutarı', money(L.confirmed_amount, state.settings.default_currency), '', 'talep kartlarındaki tutar')}
    </div>
    <div class="grid grid-4" style="margin-top:18px">
      ${tile('Yeni sohbet', C.new, '', `${C.in} gelen · ${C.out} giden mesaj`)}
      ${tile('İlk yanıt süresi', C.first_response_min != null ? (C.first_response_min < 60 ? `${C.first_response_min} dk` : `${(C.first_response_min / 60).toFixed(1)} sa`) : '—', '', `${C.responded} sohbet`)}
      ${tile('Rezervasyon', r.reservations.byCurrency.reduce((a, b) => a + b.n, 0), 'green', r.reservations.byCurrency.map((b) => `${money(b.total, b.currency)}`).join(' · ') || '—')}
      ${tile('30 gün doluluk', r.occupancy.pct != null ? `%${r.occupancy.pct}` : '—', '', r.occupancy.total_rooms ? `${r.occupancy.booked_room_nights} oda-gece / ${r.occupancy.total_rooms} oda` : 'oda tipi tanımlı değil')}
    </div>
    <div class="grid grid-2" style="margin-top:18px">
      <div class="card"><div class="card-head"><h3>Talep kaynağı</h3></div>${bars(L.bySource, (x) => SRC[x.source] || x.source, (x) => x.n)}</div>
      <div class="card"><div class="card-head"><h3>Dönemde açılan taleplerin aşaması</h3></div>${bars(L.byStage, (x) => STG[x.stage] || x.stage, (x) => x.n)}</div>
      <div class="card"><div class="card-head"><h3>Günlük talep</h3></div>${bars(L.byDay, (x) => fmtDate(x.d), (x) => x.n)}</div>
      <div class="card"><div class="card-head"><h3>Rezervasyon · oda tipi</h3></div>${bars(r.reservations.byType, (x) => `${x.name} (${x.n})`, (x) => x.total, (v, x) => money(v, x.currency))}${r.reservations.cancelled ? `<p class="small muted" style="margin-top:8px">${r.reservations.cancelled} iptal</p>` : ''}</div>
      <div class="card"><div class="card-head"><h3>Kaybedilme nedenleri</h3></div>${bars(L.lostReasons, (x) => x.reason, (x) => x.n)}</div>
      <div class="card"><div class="card-head"><h3>Kullanıcı performansı</h3></div>${bars(L.byUser, (x) => x.name, (x) => x.leads, (v, x) => `${v} talep · ${x.confirmed} onay`)}</div>
      <div class="card"><div class="card-head"><h3>Gönderilen mesajlar</h3></div>${bars(r.messaging.sent, (x) => ({ welcome: 'Karşılama', campaign: 'Toplu gönderim', chat: 'Sohbet', auto: 'Otomatik yanıt', reply: 'Hızlı yanıt', test: 'Test', '': 'Karşılama' }[x.source] ?? x.source), (x) => x.n)}<p class="small muted" style="margin-top:8px">${r.messaging.guests} misafir karşılandı</p></div>
    </div>`;
}

async function homeSales() {
  const slot = $('#home-sales'); if (!slot) return;
  try {
    const s = await api('/reports/summary');
    const role = state.user?.role;
    slot.innerHTML = `<div class="grid grid-4" style="margin-top:18px">
      <a class="card stat link" href="#inbox"><div class="label">Okunmamış mesaj</div><div class="value ${s.unread ? 'accent' : ''}">${s.unread}</div><div class="small muted">${s.open_chats} açık sohbet</div></a>
      ${role !== 'reception' ? `<a class="card stat link" href="#leads"><div class="label">Açık talep</div><div class="value ${s.overdue ? 'red' : ''}">${s.open_leads}</div><div class="small muted">${s.overdue ? `<b style="color:var(--red)">${s.overdue} takip gecikti</b>` : `${s.leads_today} bugün`}</div></a>` : ''}
      <a class="card stat link" href="#calendar"><div class="label">Bugün giriş / çıkış</div><div class="value green">${s.arrivals_today} <span class="muted" style="font-size:18px">/ ${s.departures_today}</span></div><div class="small muted">${s.inhouse} oda dolu</div></a>
      ${role !== 'reception' ? `<a class="card stat link" href="#reports"><div class="label">Raporlar</div><div class="value">${CHART}</div><div class="small muted">dönem özeti</div></a>` : ''}
    </div>`;
  } catch { slot.innerHTML = ''; }
}

function ewCard(s) {
  const on = s.ew_enabled === '1';
  return `<form class="card" id="ew-form"><div class="card-head"><h2>Elektraweb PMS</h2>${badge(on ? (s.ew_last_error ? 'failed' : 'sent') : 'cancelled', on ? (s.ew_last_error ? 'Hata' : 'Bağlı') : 'Kapalı')}</div>
    <p class="muted small" style="margin-bottom:12px">Otelin Elektraweb Booking API erişimi (hotel-id, kullanıcı kodu, şifre) Elektraweb destek/bayiden alınır. Bağlanınca: oda tipleri eşlenir, takvimde PMS müsaitliği ve fiyatı görünür, PMS rezervasyonları 30 dakikada bir buraya eşitlenir (pms_ref = Elektraweb rezervasyon no).</p>
    <div class="switch-row" style="padding-top:0"><div><b>Entegrasyonu etkinleştir</b><span>Takvim ve rezervasyon listesi PMS ile beslenir.</span></div><button type="button" class="switch ${on ? 'on' : ''}" id="ew-switch"></button></div>
    <div class="form-grid" style="margin-top:12px">
      <div class="field"><label>Hotel ID</label><input class="input" name="ew_hotel_id" value="${esc(s.ew_hotel_id || '')}" placeholder="24204" inputmode="numeric"></div>
      <div class="field"><label>Para birimi</label><select class="input" name="ew_currency">${['', 'EUR', 'TRY', 'USD', 'GBP'].map((c) => `<option value="${c}" ${(s.ew_currency || '') === c ? 'selected' : ''}>${c || 'Teklif para birimi'}</option>`).join('')}</select></div>
      <div class="field"><label>Kullanıcı kodu</label><input class="input" name="ew_usercode" value="${esc(s.ew_usercode || '')}" autocomplete="off"></div>
      <div class="field"><label>Şifre</label><input class="input" type="password" name="ew_password" value="${esc(s.ew_password || '')}" placeholder="değiştirmek için yazın" autocomplete="new-password"></div>
      <div class="field span-2"><label>API anahtarı <span class="muted">(varsa; kullanıcı/şifre yerine)</span></label><input class="input" type="password" name="ew_apikey" value="${esc(s.ew_apikey || '')}" autocomplete="new-password"></div>
    </div>
    <div class="switch-row"><div><b>Rezervasyonları otomatik eşitle</b><span>30 dakikada bir; son 7 gün + 400 gün ileri.</span></div><button type="button" class="switch ${s.ew_auto_sync !== '0' ? 'on' : ''}" id="ew-auto"></button></div>
    <div class="small muted" style="margin:8px 0">${s.ew_last_sync ? `Son eşitleme: ${fmtDT(s.ew_last_sync.replace('T', ' '))}` : 'Henüz eşitlenmedi'}${s.ew_last_error ? ` · <span style="color:var(--red)">${esc(s.ew_last_error)}</span>` : ''}</div>
    <div class="actions" style="margin-top:10px;flex-wrap:wrap"><button class="btn btn-primary btn-sm" type="submit">Kaydet</button><button type="button" class="btn btn-sm" data-act="ew-test">Bağlantıyı test et</button><button type="button" class="btn btn-sm" data-act="ew-import">Oda tiplerini içe aktar</button><button type="button" class="btn btn-sm" data-act="ew-sync">Rezervasyonları şimdi eşitle</button></div>
    <div id="ew-result" class="small" style="margin-top:10px"></div></form>`;
}
async function aiCard(s) {
  let st = null; try { st = await api('/ai/status'); } catch {}
  const on = s.ai_enabled === '1';
  const models = st?.models || { 'claude-opus-5-5': { label: 'Claude Opus 5.5' } };
  return `<form class="card" id="ai-form"><div class="card-head"><h2>Yapay Zekâ · sohbet analizi${st?.configured ? ` <span class="muted small">· ${esc(st.providers?.[st.provider]?.label || '')}</span>` : ''}</h2>${badge(on && st?.configured ? (st.last_error ? 'failed' : 'sent') : 'cancelled', on && st?.configured ? (st.last_error ? 'Hata' : 'Açık') : 'Kapalı')}</div>
    <p class="muted small" style="margin-bottom:12px">Yapay zekâ her sohbeti okuyup sohbetin bitip bitmediğini, müşterinin hangi mesajlarının gerçekten yanıt beklediğini, sonucu (satış / kayıp / boş), konusunu ve kısa özetini çıkarır; <b>Sohbet Raporu</b> bunu kullanır.
      Sohbet 10 dakika sessiz kalınca otomatik analiz edilir. Yapay zekâ hizmetine yalnızca mesaj metinleri ve saatleri gider, telefon numarası gönderilmez.<br>
      İki hizmet desteklenir; hangisi olduğu anahtardan anlaşılır: <b>Anthropic (Claude)</b> — anahtar <code>sk-ant-…</code>, <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>; <b>EVREN LLM (yurt içi)</b> — anahtar <code>evren_llm_…</code>, EVREN'de kullanım şartlarını bir kez onaylamanız gerekir.</p>
    <div class="switch-row" style="padding-top:0"><div><b>Yapay zekâ analizini aç</b><span>Raporda sohbet sonu, yanıt bekleyenler ve sonuç yapay zekâ ile belirlenir.</span></div><button type="button" class="switch ${on ? 'on' : ''}" id="ai-switch"></button></div>
    <div class="form-grid" style="margin-top:12px">
      <div class="field"><label>Hizmet</label><select class="input" name="ai_provider" id="ai-provider">${[['', 'Anahtardan anla'], ['evren', 'EVREN LLM (yurt içi)'], ['anthropic', 'Anthropic (Claude)']].map(([v, l]) => `<option value="${v}" ${(s.ai_provider || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>API anahtarı</label><input class="input" type="password" name="ai_api_key" value="" placeholder="${s.ai_api_key ? 'Kayıtlı ✓ — değiştirmek için yeni anahtarı yapıştırın' : 'sk-ant-… veya evren_llm_…'}" autocomplete="new-password"></div>
      <div class="field"><label>Model</label><select class="input" name="ai_model">${Object.entries(models).filter(([, m]) => !m.provider || m.provider === (s.ai_provider || (st?.configured ? st.provider : m.provider))).map(([k, m]) => `<option value="${k}" ${(st?.model || s.ai_model || 'claude-opus-5-5') === k ? 'selected' : ''}>${esc(m.label)}${m.in != null ? ` · ${m.provider === 'evren' ? `${m.in}/${m.out} CR` : `$${m.in}/$${m.out}`} (1M token)` : ''}</option>`).join('')}</select></div>
    </div>
    ${st ? `<div class="small muted" style="margin:10px 0">${st.analyzed} sohbet analiz edildi · bu ay ${st.usage.calls} istek, ~${st.unit === 'CR' ? `${Number(st.usage.cost_usd || 0).toFixed(2)} CR` : `$${Number(st.usage.cost_usd || 0).toFixed(2)}`}${st.queue.pending || st.queue.running ? ` · <b>kuyrukta ${st.queue.pending}</b>` : ''}${st.last_error ? ` · <span style="color:var(--red)">${esc(st.last_error)}</span>` : ''}</div>` : ''}
    <div class="actions" style="margin-top:10px;flex-wrap:wrap"><button class="btn btn-primary btn-sm" type="submit">Kaydet</button><button type="button" class="btn btn-sm" data-act="ai-test">Bağlantıyı test et</button><button type="button" class="btn btn-sm" data-act="ai-run">Son 30 günü analiz et</button></div>
    <div id="ai-result" class="small" style="margin-top:10px"></div></form>`;
}
const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
function m365Block(s, ms) {
  const lock = ms?.from_env || {};
  const fld = (name, label, ph, mono) => `<div class="field"><label>${label}</label><input class="input${mono ? ' mono' : ''}" name="${name}" value="${esc(s[name] || '')}" placeholder="${ph}" autocomplete="off" ${lock[name] ? 'disabled title="Sunucudaki .env dosyasından geliyor"' : ''}></div>`;
  const box = ms?.configured
    ? `<span style="color:var(--green)"><b>Hazır</b></span> · Gönderen: ${esc(ms.from)} · “Yanıtla” adresi: ${esc(ms.reply_to)}`
    : `<b>Henüz hazır değil</b>${ms?.missing_labels?.length ? ` — eksik: ${esc(ms.missing_labels.join(', '))}` : ''}`;
  return `<div class="small muted" style="margin:16px 0 6px"><b>Microsoft 365 ile gönderim</b> — Azure'daki uygulama kaydının bilgileri (bilgi işlemden alınır; parola değildir)</div>
    <div class="form-grid">
      ${fld('mail_azure_tenant', 'Dizin (kiracı) kimliği', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', true)}
      ${fld('mail_azure_client', 'Uygulama (istemci) kimliği', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', true)}
      ${fld('mail_graph_from', 'Gönderen kutu', 'helpdesk@pienti.com')}
      ${fld('mail_reply_to', '“Yanıtla” adresi', 'helpdesk@pienti.com')}
    </div>
    <div class="small" style="margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--surface-2)">${box}${ms && !ms.cert_ready ? '<br>Sunucuda sertifika yok: <code>scripts\\mail-sertifika.bat</code> çalıştırılmalı.' : ''}</div>`;
}
function mailCard(s, ms) {
  const on = s.weekly_report_enabled === '1';
  let last = null; try { last = JSON.parse(s.weekly_report_last_result || ''); } catch {}
  const lastTxt = !last ? '' : last.ok
    ? `<span style="color:var(--green)">${last.test ? 'Deneme gönderildi' : 'Gönderildi'}</span> · ${esc(new Date(last.at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }))} · ${last.recipients} alıcı · ${esc(last.from.split('-').reverse().join('.'))} – ${esc(last.to.split('-').reverse().join('.'))} · ek: ${last.attachment}${last.via ? ` · ${esc(last.via)}` : ''}`
    : `<span style="color:var(--red)">Gönderilemedi</span> · ${esc(new Date(last.at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }))} · ${esc(last.error)}`;
  return `<form class="card" id="mail-form"><div class="card-head"><h2>Haftalık rapor e-postası</h2></div>
    <p class="muted small" style="margin-bottom:12px">Her hafta seçilen gün ve saatte bir önceki haftanın (Pazartesi–Pazar) yönetici raporu PDF olarak e-postayla gönderilir. Sunucu o saatte kapalıysa açıldığında gönderilir.</p>
    <div class="switch-row" style="padding-top:0"><div><b>Otomatik gönderim</b><span>${on ? 'Açık' : 'Kapalı'}</span></div><button type="button" class="switch ${on ? 'on' : ''}" id="mail-switch"></button></div>
    <div class="form-grid" style="margin-top:12px">
      <div class="field" style="grid-column:1/-1"><label>Kime (satış ekibi) — virgülle ayırın</label><input class="input" name="weekly_report_to" value="${esc(s.weekly_report_to)}" placeholder="satis@otel.com, ad@otel.com"></div>
      <div class="field" style="grid-column:1/-1"><label>CC (bilgi) — virgülle ayırın</label><input class="input" name="weekly_report_cc" value="${esc(s.weekly_report_cc)}" placeholder="murat@…, osman@…, burak@…"></div>
      <div class="field"><label>Gün</label><select class="input" name="weekly_report_day">${DAYS.map((d, i) => `<option value="${i + 1}" ${Number(s.weekly_report_day || 1) === i + 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
      <div class="field"><label>Saat</label><input class="input" type="number" min="0" max="23" name="weekly_report_hour" value="${esc(s.weekly_report_hour || '9')}"></div>
    </div>
    ${m365Block(s, ms)}
    <div ${ms?.configured ? 'hidden' : ''}>
    <div class="small muted" style="margin:16px 0 6px"><b>Microsoft 365 kullanmıyorsanız: SMTP hesabı</b> — e-posta sağlayıcınızın ayarları</div>
    <div class="form-grid">
      <div class="field"><label>Sunucu</label><input class="input" name="mail_smtp_host" value="${esc(s.mail_smtp_host)}" placeholder="smtp.gmail.com / smtp.office365.com / mail.otel.com"></div>
      <div class="field"><label>Port</label><input class="input" type="number" name="mail_smtp_port" value="${esc(s.mail_smtp_port || '587')}"></div>
      <div class="field"><label>Kullanıcı adı (e-posta)</label><input class="input" name="mail_smtp_user" value="${esc(s.mail_smtp_user)}" autocomplete="off"></div>
      <div class="field"><label>Şifre / uygulama şifresi</label><input class="input" type="password" name="mail_smtp_pass" value="" placeholder="${s.mail_smtp_pass ? 'Kayıtlı ✓ — değiştirmek için yazın' : ''}" autocomplete="new-password"></div>
      <div class="field" style="grid-column:1/-1"><label>Gönderen adresi (boşsa kullanıcı adı)</label><input class="input" name="mail_from" value="${esc(s.mail_from)}"></div>
    </div></div>
    ${lastTxt ? `<div class="small" style="margin-top:12px;padding:10px 12px;border-radius:10px;background:var(--surface-2)"><b>Son gönderim:</b> ${lastTxt}</div>` : ''}
    <div class="actions" style="margin-top:14px;flex-wrap:wrap"><button class="btn btn-primary btn-sm" type="submit">Kaydet</button><button type="button" class="btn btn-sm" data-act="mail-test">Deneme gönder</button><button type="button" class="btn btn-sm" data-act="mail-now">Geçen haftanın raporunu şimdi gönder</button></div>
  </form>`;
}
async function usersCard() {
  const slot = $('#settings-extra'); if (!slot) return;
  const admin = state.user?.role === 'admin';
  let list = [];
  if (admin) { try { list = await api('/users'); } catch {} }
  slot.innerHTML = `${admin ? ewCard(state.settings) + (await aiCard(state.settings)) + mailCard(state.settings, await api('/settings/mail-status').catch(() => null)) : ''}
    ${admin ? `<div class="card"><div class="card-head"><h2>Kullanıcılar</h2><span class="small muted">${list.length} hesap</span></div>
      <p class="muted small" style="margin-bottom:10px">Yönetici: her şey · Satış: gelen kutusu, talepler, rezervasyonlar, mesajlar · Resepsiyon: misafir karşılama, sohbet, takvim görüntüleme.</p>
      <div class="table-wrap"><table><tbody>${list.map((u) => `<tr class="${u.active ? '' : 'muted'}"><td><b>${esc(u.name)}</b><div class="small muted mono">${esc(u.username)}</div></td><td>${badge(u.role === 'admin' ? 'sent' : u.role === 'sales' ? 'queued' : 'pending', ROLES[u.role])}</td>
        <td><div class="actions" style="justify-content:flex-end"><button class="btn btn-sm btn-ghost" data-act="user-pass" data-id="${u.id}">Şifre</button>${u.id !== state.user.id ? (u.active ? `<button class="btn btn-sm btn-ghost btn-danger" data-act="user-off" data-id="${u.id}">Pasif</button>` : `<button class="btn btn-sm btn-ghost" data-act="user-on" data-id="${u.id}">Aktif et</button>`) : ''}</div></td></tr>`).join('')}</tbody></table></div>
      <form class="form-grid" id="user-new" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line-2)">
        <div class="field"><label>Ad</label><input class="input" name="name" placeholder="Dilek Hanım"></div><div class="field"><label>Kullanıcı adı</label><input class="input" name="username" placeholder="dilek" autocomplete="off"></div>
        <div class="field"><label>Rol</label><select class="input" name="role">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === 'sales' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Şifre</label><input class="input" type="password" name="password" autocomplete="new-password"></div>
      </form>
      <div class="actions" style="margin-top:12px"><button class="btn btn-primary btn-sm" data-act="user-add">${I.plus} Kullanıcı ekle</button></div></div>` : ''}`;
}

registerModule({
  routes: [{ route: 'reports', label: 'Raporlar', icon: CHART, group: 'Yönetim', roles: ['admin', 'sales'] }],
  pages: { reports: reportsPage },
  async afterRender(route) {
    if (route === 'home') homeSales();
    if (route === 'settings') {
      await usersCard();
      const af = $('#ai-form');
      if (af) {
        $('#ai-switch').onclick = (e) => e.target.classList.toggle('on');
        $('#ai-provider').onchange = async (e) => { try { await api('/settings', { method: 'PUT', body: { ai_provider: e.target.value } }); state.settings = await api('/settings'); hooks.navigate(); } catch (err) { toast(err.message, 'err'); } };
        af.addEventListener('submit', async (e) => {
          e.preventDefault();
          const body = Object.fromEntries(new FormData(af).entries());
          body.ai_enabled = $('#ai-switch').classList.contains('on') ? '1' : '0';
          try { await api('/settings', { method: 'PUT', body }); state.settings = await api('/settings'); toast('Yapay zekâ ayarları kaydedildi', 'ok'); hooks.navigate(); } catch (err) { toast(err.message, 'err'); }
        });
      }
      const mf = $('#mail-form');
      if (mf) {
        $('#mail-switch').onclick = (e) => e.target.classList.toggle('on');
        const save = async () => { const body = Object.fromEntries(new FormData(mf).entries()); body.weekly_report_enabled = $('#mail-switch').classList.contains('on') ? '1' : '0'; await api('/settings', { method: 'PUT', body }); state.settings = await api('/settings'); };
        mf.addEventListener('submit', async (e) => { e.preventDefault(); try { await save(); toast('E-posta ayarları kaydedildi', 'ok'); hooks.navigate(); } catch (err) { toast(err.message, 'err'); } });
        mf.querySelector('[data-act=mail-test]').onclick = async (e) => {
          const to = prompt('Deneme raporu hangi adrese gönderilsin? (yalnızca bu adrese gider)', state.settings.mail_from || state.settings.mail_smtp_user || ''); if (!to) return;
          e.target.disabled = true; e.target.textContent = 'Gönderiliyor…';
          try { await save(); const r = await api('/settings/weekly-mail/test', { method: 'POST', body: { to } }); toast(`Deneme gönderildi (${r.attachment} eki)`, 'ok'); } catch (err) { toast(err.message, 'err'); }
          state.settings = await api('/settings'); hooks.navigate();
        };
        mf.querySelector('[data-act=mail-now]').onclick = async (e) => {
          if (!(await confirmModal({ title: 'Raporu şimdi gönder', text: 'Geçen haftanın raporu Kime ve CC listesindeki herkese şimdi gönderilsin mi?', okText: 'Gönder' }))) return;
          e.target.disabled = true; e.target.textContent = 'Gönderiliyor…';
          try { await save(); const r = await api('/settings/weekly-mail/send-now', { method: 'POST' }); toast(`Rapor ${r.recipients} alıcıya gönderildi`, 'ok'); } catch (err) { toast(err.message, 'err'); }
          state.settings = await api('/settings'); hooks.navigate();
        };
      }
      const f = $('#ew-form'); if (!f) return;
      $('#ew-switch').onclick = (e) => e.target.classList.toggle('on');
      $('#ew-auto').onclick = (e) => e.target.classList.toggle('on');
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(f).entries());
        body.ew_enabled = $('#ew-switch').classList.contains('on') ? '1' : '0'; body.ew_auto_sync = $('#ew-auto').classList.contains('on') ? '1' : '0';
        try { await api('/settings', { method: 'PUT', body }); state.settings = await api('/settings'); toast('Elektraweb ayarları kaydedildi', 'ok'); } catch (err) { toast(err.message, 'err'); }
      });
    }
  },
  actions: {
    'ai-test': async (el) => {
      const box = $('#ai-result'); box.textContent = 'Örnek sohbet analiz ediliyor…'; el.disabled = true;
      try { const r = await api('/ai/test', { method: 'POST' }); box.innerHTML = `<span style="color:var(--green)">Bağlantı başarılı</span> · ${esc(r.model)} · örnek sonuç: <i>${esc(r.result.summary)}</i> (durum: ${esc(r.result.status)}, sonuç: ${esc(r.result.outcome)})`; }
      catch (e) { box.innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`; } finally { el.disabled = false; }
    },
    'ai-run': async (el) => { el.disabled = true; try { const r = await api('/ai/analyze', { method: 'POST', body: {} }); toast(`${r.queued} sohbet analiz kuyruğuna alındı`, 'ok'); } catch (e) { toast(e.message, 'err'); } finally { el.disabled = false; } },
    'ew-test': async (el) => {
      const box = $('#ew-result'); box.textContent = 'Bağlanılıyor…'; el.disabled = true;
      try { const r = await api('/elektraweb/test', { method: 'POST' }); box.innerHTML = `<span style="color:var(--green)">Giriş başarılı</span> · ${esc(r.name || '')} · izinli otel: ${esc((r.allowed_hotel_ids || []).join(', ') || '—')}<br>Oda tipleri: ${r.room_types.length ? r.room_types.map((t) => `${esc(t.name)} (${t.id})`).join(', ') : esc(r.room_types_error || 'yok')}`; }
      catch (e) { box.innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`; } finally { el.disabled = false; }
    },
    'ew-import': async (el) => { el.disabled = true; try { const r = await api('/elektraweb/import-room-types', { method: 'POST' }); toast(`${r.total} oda tipi: ${r.linked} eşlendi, ${r.created} eklendi`, 'ok'); } catch (e) { toast(e.message, 'err'); } finally { el.disabled = false; } },
    'ew-sync': async (el) => { el.disabled = true; try { const r = await api('/elektraweb/sync', { method: 'POST' }); toast(`PMS: ${r.total} rezervasyon · ${r.added} yeni, ${r.updated} güncellendi`, 'ok'); hooks.navigate(); } catch (e) { toast(e.message, 'err'); } finally { el.disabled = false; } },
    'rep-range': (el) => { S.from = el.dataset.f; S.to = el.dataset.t; hooks.navigate(); },
    'rep-apply': () => { S.from = $('#rep-from').value || S.from; S.to = $('#rep-to').value || S.to; hooks.navigate(); },
    'user-add': async () => { const d = Object.fromEntries(new FormData($('#user-new')).entries()); await api('/users', { method: 'POST', body: d }); toast('Kullanıcı eklendi', 'ok'); usersCard(); },
    'user-off': async (_el, id) => { if (!(await confirmModal({ title: 'Hesabı pasifleştir', text: 'Kullanıcı giriş yapamaz; kayıtları kalır.', okText: 'Pasifleştir', danger: true }))) return; await api(`/users/${id}`, { method: 'PUT', body: { active: 0 } }); usersCard(); },
    'user-on': async (_el, id) => { await api(`/users/${id}`, { method: 'PUT', body: { active: 1 } }); usersCard(); },
    'user-pass': async (_el, id) => {
      const root = $('#modal-root');
      root.innerHTML = `<div class="modal-bg"><div class="modal"><h2>Yeni şifre</h2><div class="form-grid"><div class="field span-2"><label>Şifre (en az 4 karakter)</label><input class="input" type="password" id="np" autocomplete="new-password"></div></div>
        <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-primary" data-x="1">Kaydet</button></div></div></div>`;
      root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
        if (b.dataset.x === '1') { try { await api(`/users/${id}`, { method: 'PUT', body: { password: $('#np').value } }); root.innerHTML = ''; toast('Şifre güncellendi', 'ok'); } catch (e) { toast(e.message, 'err'); } }
        else root.innerHTML = '';
      });
      setTimeout(() => $('#np').focus(), 50);
    },
  },
  onEvent(type) { if ((type === 'chat' || type === 'lead') && state.route === 'home') homeSales(); },
});
