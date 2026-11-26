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

async function usersCard() {
  const slot = $('#settings-extra'); if (!slot) return;
  const admin = state.user?.role === 'admin';
  let list = [];
  if (admin) { try { list = await api('/users'); } catch {} }
  slot.innerHTML = `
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
  afterRender(route) { if (route === 'home') homeSales(); if (route === 'settings') usersCard(); },
  actions: {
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
