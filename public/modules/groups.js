/* Gruplar: sohbetleri konu/etkinlik bazında toplama, anahtar kelimeyle otomatik ekleme, gruba toplu mesaj */
import { $, esc, api, toast, confirmModal, state, I, fmtPhone, fmtDate, fmtDT, badge, hooks, registerModule } from '../core.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
export const COLORS = { blue: '#0a84ff', green: '#30b158', orange: '#ff9f0a', red: '#ff453a', purple: '#af52de', pink: '#ff375f', teal: '#30b0c7', gray: '#8e8e93' };
const KINDS = { general: 'Genel', event: 'Etkinlik', mice: 'MICE' };
const STAGE = { new: ['Yeni', 'pending'], offered: ['Teklif', 'queued'], awaiting_payment: ['Ödeme bekliyor', 'paused'], confirmed: ['Onaylı', 'sent'], lost: ['Kayıp', 'cancelled'] };
state.groups = [];

export async function loadGroups() { try { state.groups = await api('/groups'); } catch { state.groups = []; } return state.groups; }
export const groupById = (id) => state.groups.find((g) => g.id === Number(id));
export const chip = (g, { remove = null, small = false } = {}) => g ? `<span class="g-chip ${small ? 'sm' : ''}" style="--gc:${COLORS[g.color] || COLORS.blue}"><i></i>${esc(g.name)}${remove ? `<button type="button" data-act="g-unassign" data-id="${g.id}" data-conv="${remove}" title="Gruptan çıkar">×</button>` : ''}</span>` : '';
export const dots = (ids) => String(ids || '').split(',').filter(Boolean).map((id) => groupById(id)).filter(Boolean)
  .map((g) => `<i class="g-dot" style="--gc:${COLORS[g.color]}" title="${esc(g.name)}"></i>`).join('');

/** Bir sohbet için grup seçme penceresi (çoklu seçim + yeni grup) */
export async function pickGroups(conv, onDone) {
  await loadGroups();
  const mine = new Set((conv.groups || []).map((g) => g.id));
  const root = $('#modal-root');
  const draw = () => {
    root.innerHTML = `<div class="modal-bg"><div class="modal"><h2>Gruplar</h2><p class="muted small" style="margin-bottom:12px">${esc(conv.name || fmtPhone(conv.phone))} hangi gruplarda olsun?</p>
      <div class="g-pick">${state.groups.map((g) => `<label class="g-pick-row"><input type="checkbox" value="${g.id}" ${mine.has(g.id) ? 'checked' : ''}>${chip(g)}<span class="small muted">${g.members} kişi${g.event_date ? ' · ' + fmtDate(g.event_date) : ''}</span></label>`).join('') || '<div class="empty small">Henüz grup yok</div>'}</div>
      <div class="actions" style="margin-top:12px"><input class="input" id="g-new-name" placeholder="Yeni grup adı (ör. Yılbaşı 2027)" style="flex:1"><button class="btn btn-sm" data-x="new">${I.plus} Ekle</button></div>
      <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-primary" data-x="1">Kaydet</button></div></div></div>`;
    root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
      try {
        if (b.dataset.x === 'new') {
          const name = $('#g-new-name').value.trim(); if (!name) return;
          root.querySelectorAll('.g-pick input:checked').forEach((i) => mine.add(Number(i.value)));
          const g = await api('/groups', { method: 'POST', body: { name, color: Object.keys(COLORS)[state.groups.length % 8] } });
          mine.add(g.id); await loadGroups(); draw(); return;
        }
        if (b.dataset.x === '1') {
          const want = new Set([...root.querySelectorAll('.g-pick input:checked')].map((i) => Number(i.value)));
          for (const id of want) if (!mine.has(id)) await api(`/groups/${id}/members`, { method: 'POST', body: { conversation_id: conv.id } });
          for (const id of mine) if (!want.has(id)) await api(`/groups/${id}/members/${conv.id}`, { method: 'DELETE' });
          toast('Gruplar güncellendi', 'ok');
        }
        root.innerHTML = ''; onDone?.();
      } catch (e) { toast(e.message, 'err'); }
    });
  };
  draw();
}

function groupForm(g = {}) {
  return `<form id="g-form" class="form-grid">
    <div class="field span-2"><label>Grup adı *</label><input class="input" name="name" value="${esc(g.name || '')}" placeholder="Yılbaşı 2027"></div>
    <div class="field"><label>Tür</label><select class="input" name="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${(g.kind || 'general') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>Etkinlik tarihi <span class="muted">(varsa)</span></label><input class="input" type="date" name="event_date" value="${esc(g.event_date || '')}"></div>
    <div class="field span-2"><label>Renk</label><div class="g-colors">${Object.entries(COLORS).map(([k, v]) => `<label><input type="radio" name="color" value="${k}" ${(g.color || 'blue') === k ? 'checked' : ''}><i style="background:${v}"></i></label>`).join('')}</div></div>
    <div class="field span-2"><label>Anahtar kelimeler <span class="muted">(virgülle; gelen mesajda geçerse sohbet otomatik eklenir)</span></label><input class="input" name="keywords" value="${esc(g.keywords || '')}" placeholder="yılbaşı, yeni yıl, 31 aralık, new year, gala"></div>
    <div class="field span-2"><label>Açıklama</label><textarea class="input" name="description" rows="2">${esc(g.description || '')}</textarea></div>
  </form>`;
}
function openForm(g, onSaved) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-bg"><div class="modal" style="width:min(560px,calc(100vw - 32px))"><h2>${g?.id ? 'Grubu düzenle' : 'Yeni grup'}</h2>${groupForm(g || {})}
    <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-primary" data-x="1">Kaydet</button></div></div></div>`;
  root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
    if (b.dataset.x === '1') {
      try {
        const d = Object.fromEntries(new FormData($('#g-form')).entries());
        const saved = g?.id ? await api(`/groups/${g.id}`, { method: 'PUT', body: d }) : await api('/groups', { method: 'POST', body: d });
        root.innerHTML = ''; toast('Grup kaydedildi', 'ok'); await loadGroups(); onSaved?.(saved);
      } catch (e) { toast(e.message, 'err'); }
    } else root.innerHTML = '';
  });
  setTimeout(() => $('#g-form [name=name]').focus(), 50);
}

const card = (g) => `<a class="card g-card" href="#groups/${g.id}" style="--gc:${COLORS[g.color] || COLORS.blue}">
  <div class="g-card-top"><b>${esc(g.name)}</b>${g.unread ? `<i class="ib-unread">${g.unread}</i>` : ''}</div>
  <div class="small muted">${KINDS[g.kind] || ''}${g.event_date ? ' · ' + fmtDate(g.event_date) : ''}${g.keywords ? ' · 🔑 ' + esc(g.keywords.split(',').slice(0, 3).join(',')) : ''}</div>
  <div class="g-stats"><span><b>${g.members}</b> kişi</span><span><b>${g.open_leads}</b> açık talep</span><span><b>${g.confirmed}</b> onaylı${g.confirmed_pax ? ` · ${g.confirmed_pax} pax` : ''}</span></div>
</a>`;

async function listPage() {
  const archived = state.query?.arsiv === '1';
  const list = archived ? await api('/groups?archived=1') : await loadGroups();
  return `
    <div class="page-head"><div><h1>Gruplar</h1><p class="muted">Sohbetleri konuya göre toplayın: Yılbaşı, düğün, MICE etkinliği… Anahtar kelimeyle gelen mesajlar kendiliğinden eklenir.</p></div>
      <div class="actions"><a class="btn btn-sm btn-ghost" href="#groups${archived ? '' : '?arsiv=1'}">${archived ? 'Aktif gruplar' : 'Arşiv'}</a><button class="btn btn-primary" data-act="g-new">${I.plus} Yeni grup</button></div></div>
    ${list.length ? `<div class="grid grid-3">${list.map(card).join('')}</div>` : `<div class="card empty"><div class="ic">🗂️</div>${archived ? 'Arşivde grup yok' : 'Henüz grup yok. “Yeni grup” ile başlayın; Gelen Kutusu\'nda her sohbeti gruplara ekleyebilirsiniz.'}</div>`}`;
}

async function detailPage(id) {
  const g = await api(`/groups/${id}`);
  S.cur = g;
  const pax = (m) => [m.adults ? `${m.adults}Y` : '', m.children ? `${m.children}Ç` : ''].filter(Boolean).join('+');
  return `
    <div class="page-head"><div><a class="small" href="#groups">← Gruplar</a><h1 style="display:flex;align-items:center;gap:10px"><i class="g-dot" style="--gc:${COLORS[g.color]};width:14px;height:14px"></i>${esc(g.name)}</h1>
        <p class="muted">${KINDS[g.kind] || ''}${g.event_date ? ' · ' + fmtDate(g.event_date) : ''} · ${g.members.length} kişi · ${g.open_leads} açık talep · ${g.confirmed} onaylı${g.confirmed_pax ? ` (${g.confirmed_pax} kişi)` : ''}${g.description ? ' · ' + esc(g.description) : ''}</p>
        ${g.keywords ? `<p class="small muted">🔑 Otomatik ekleme: ${esc(g.keywords)}</p>` : ''}</div>
      <div class="actions" style="flex-wrap:wrap;justify-content:flex-end">
        <button class="btn btn-wa" data-act="g-broadcast" data-id="${g.id}" ${g.members.length ? '' : 'disabled'}>${I.send} Gruba mesaj</button>
        <button class="btn" data-act="g-add" data-id="${g.id}">${I.plus} Sohbet ekle</button>
        <a class="btn btn-ghost" href="#inbox?g=${g.id}">💬 Gelen Kutusu'nda aç</a>
        <a class="btn btn-ghost" href="/api/groups/${g.id}/export.csv">CSV</a>
        ${g.keywords ? `<button class="btn btn-ghost" data-act="g-apply" data-id="${g.id}" title="Son 6 ayın mesajlarına uygula">🔑 Geçmişe uygula</button>` : ''}
        <button class="btn btn-ghost" data-act="g-edit" data-id="${g.id}">Düzenle</button>
        <button class="btn btn-ghost" data-act="g-archive" data-id="${g.id}" data-v="${g.archived ? 0 : 1}">${g.archived ? 'Arşivden çıkar' : 'Arşivle'}</button>
      </div></div>
    <div class="card">${g.members.length ? `<div class="table-wrap"><table><thead><tr><th>Kişi</th><th>Talep</th><th>Tarihler</th><th>Kişi / Oda</th><th>Teklif</th><th>Not</th><th>Son mesaj</th><th></th></tr></thead><tbody>
      ${g.members.map((m) => `<tr>
        <td class="cell-name"><a href="#inbox?c=${m.id}"><b>${esc(m.name || fmtPhone(m.phone))}</b></a><span class="mono">${esc(fmtPhone(m.phone))}${m.blocked ? ' · <b style="color:var(--red)">İPTAL</b>' : ''}${m.source === 'keyword' ? ' · 🔑' : ''}</span></td>
        <td>${m.lead_id ? `<a href="#leads/${m.lead_id}">${badge(STAGE[m.lead_stage]?.[1], STAGE[m.lead_stage]?.[0])}</a>` : `<a class="small" href="#leads/new?conv=${m.id}">+ talep</a>`}</td>
        <td class="small">${m.checkin ? `${fmtDate(m.checkin)} – ${fmtDate(m.checkout)}` : '—'}</td>
        <td class="small">${[pax(m), m.rooms ? m.rooms + ' oda' : '', m.room_type].filter(Boolean).map(esc).join(' · ') || '—'}</td>
        <td class="mono small">${m.offer_amount != null ? `${Number(m.offer_amount).toLocaleString('tr-TR')} ${m.currency}` : '—'}</td>
        <td><input class="input g-note" data-conv="${m.id}" value="${esc(m.note)}" placeholder="not…"></td>
        <td class="small muted" style="max-width:220px"><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m.unread ? `<i class="ib-unread inline">${m.unread}</i> ` : ''}${esc(m.last_body || '')}</div>${fmtDT(m.last_at)}</td>
        <td><button class="btn btn-sm btn-ghost btn-danger" data-act="g-remove" data-id="${g.id}" data-conv="${m.id}" title="Gruptan çıkar">×</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty"><div class="ic">🗂️</div>Bu grupta henüz sohbet yok. “Sohbet ekle” ya da Gelen Kutusu\'ndan ekleyin.</div>'}</div>`;
}
const S = { cur: null };

function broadcastModal(g) {
  const tpls = state.templates.filter((t) => ['campaign', 'reply'].includes(t.kind));
  const reach = g.members.filter((m) => !m.blocked).length;
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-bg"><div class="modal" style="width:min(600px,calc(100vw - 32px))"><h2>Gruba mesaj · ${esc(g.name)}</h2>
    <p class="muted small" style="margin-bottom:12px"><b>${reach}</b> kişiye gönderilecek${g.members.length > reach ? ` (${g.members.length - reach} kişi İPTAL dediği için atlanır)` : ''}. Mesajlar Toplu Gönderim limitleriyle (aralık, saat, günlük sınır) sırayla gider; ilerlemeyi Toplu Gönderim sayfasında izleyebilirsiniz.</p>
    <div class="form-grid"><div class="field span-2"><label>Şablon <span class="muted">(veya aşağıya serbest metin)</span></label><select class="input" id="gb-tpl"><option value="">— Serbest metin —</option>${tpls.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div>
    <div class="field span-2"><label>Mesaj</label><textarea class="input" id="gb-body" rows="7" placeholder="Merhaba {{ad}}, …"></textarea><span class="small muted">{{ad}}, {{adsoyad}}, {{otel}} kullanılabilir. Sona “İPTAL yazarak çıkabilirsiniz” notu eklemeniz önerilir.</span></div></div>
    <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-wa" data-x="1">${I.send} Gönderimi başlat</button></div></div></div>`;
  $('#gb-tpl').onchange = (e) => { const t = tpls.find((x) => x.id === Number(e.target.value)); $('#gb-body').value = t ? t.steps.map((s) => s.body).join('\n\n') : ''; $('#gb-body').disabled = !!t; };
  root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
    if (b.dataset.x !== '1') { root.innerHTML = ''; return; }
    try {
      const r = await api(`/groups/${g.id}/broadcast`, { method: 'POST', body: { template_id: $('#gb-tpl').value || null, body: $('#gb-body').value } });
      root.innerHTML = ''; toast(`${r.count} kişiye gönderim kuyruğa alındı`, 'ok'); location.hash = '#campaigns';
    } catch (e) { toast(e.message, 'err'); }
  });
}

async function addMembersModal(g) {
  const all = (await api('/conversations?status=all')).rows;
  const inGroup = new Set(g.members.map((m) => m.id));
  const root = $('#modal-root');
  const draw = (q = '') => {
    const f = q.toLocaleLowerCase('tr');
    const rows = all.filter((c) => !inGroup.has(c.id) && (!f || (c.name || '').toLocaleLowerCase('tr').includes(f) || c.phone.includes(f.replace(/\D/g, '') || '§') || (c.last_body || '').toLocaleLowerCase('tr').includes(f))).slice(0, 80);
    $('#gm-list').innerHTML = rows.map((c) => `<label class="g-pick-row"><input type="checkbox" value="${c.id}"><b>${esc(c.name || fmtPhone(c.phone))}</b><span class="small muted" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.last_body || '')}</span></label>`).join('') || '<div class="empty small">Eşleşen sohbet yok</div>';
  };
  root.innerHTML = `<div class="modal-bg"><div class="modal" style="width:min(620px,calc(100vw - 32px))"><h2>Gruba sohbet ekle</h2>
    <input class="input" id="gm-q" placeholder="İsim, numara veya mesajda ara (ör. yılbaşı)" style="margin:10px 0">
    <div class="g-pick" id="gm-list" style="max-height:50vh;overflow:auto"></div>
    <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-primary" data-x="1">Seçilenleri ekle</button></div></div></div>`;
  draw(); $('#gm-q').oninput = (e) => draw(e.target.value); $('#gm-q').focus();
  root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
    if (b.dataset.x === '1') {
      const ids = [...root.querySelectorAll('#gm-list input:checked')].map((i) => Number(i.value));
      if (ids.length) { const r = await api(`/groups/${g.id}/members`, { method: 'POST', body: { conversation_ids: ids } }); toast(`${r.added} sohbet eklendi`, 'ok'); }
      root.innerHTML = ''; hooks.navigate();
    } else root.innerHTML = '';
  });
}

registerModule({
  routes: [{ route: 'groups', label: 'Gruplar', icon: ICON, group: 'Satış', roles: ['admin', 'sales'] }],
  pages: { async groups() { if (!state.templates.length) state.templates = await api('/templates'); return state.sub ? detailPage(state.sub) : listPage(); } },
  afterRender(route) {
    if (route !== 'groups' || !state.sub) return;
    document.querySelectorAll('.g-note').forEach((i) => i.addEventListener('change', async (e) => { await api(`/groups/${state.sub}/members/${e.target.dataset.conv}`, { method: 'PUT', body: { note: e.target.value } }); toast('Not kaydedildi', 'ok'); }));
  },
  actions: {
    'g-new': () => openForm(null, (g) => { location.hash = `#groups/${g.id}`; }),
    'g-edit': () => openForm(S.cur, () => hooks.navigate()),
    'g-archive': async (el, id) => { await api(`/groups/${id}`, { method: 'PUT', body: { archived: el.dataset.v === '1' } }); toast(el.dataset.v === '1' ? 'Arşivlendi' : 'Arşivden çıkarıldı'); await loadGroups(); location.hash = '#groups'; },
    'g-remove': async (el, id) => { await api(`/groups/${id}/members/${el.dataset.conv}`, { method: 'DELETE' }); hooks.navigate(); },
    'g-unassign': async (el, id) => { await api(`/groups/${id}/members/${el.dataset.conv}`, { method: 'DELETE' }); toast('Gruptan çıkarıldı'); },
    'g-add': () => addMembersModal(S.cur),
    'g-broadcast': () => broadcastModal(S.cur),
    'g-apply': async (_el, id) => { const r = await api(`/groups/${id}/apply-keywords`, { method: 'POST' }); toast(`${r.added} sohbet eklendi`, 'ok'); hooks.navigate(); },
  },
  onEvent(type, d) { if (type === 'chat' && d.group_id != null && state.route === 'groups') { loadGroups(); if (!state.sub || Number(state.sub) === d.group_id) hooks.navigate(); } },
});
