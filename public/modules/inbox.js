/* Gelen Kutusu: WhatsApp sohbetleri, panelden yanıt, hızlı yanıt ekleme */
import { $, esc, api, toast, state, I, fmtPhone, fmtDate, badge, hooks, registerModule, countrySelect } from '../core.js';
import { loadGroups, groupById, chip, dots, pickGroups, COLORS } from './groups.js';

const S = { rows: [], filter: 'open', q: '', cur: null, conv: null, open: 0, group: 0 };
state.inboxUnread = 0;

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12H7l-3 3z"/><path d="M8 9h8M8 12h5"/></svg>';
const initials = (c) => (c.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '#';
const timeShort = (s) => {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (now - d < 6 * 864e5) return d.toLocaleDateString('tr-TR', { weekday: 'short' });
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
};
const tsTime = (ms) => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const dayLabel = (ms) => {
  const d = new Date(ms), now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Bugün';
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Dün';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
};
const SOURCE = { welcome: 'Karşılama', campaign: 'Toplu gönderim', auto: 'Otomatik yanıt', reply: 'Hızlı yanıt', phone: 'Telefondan', test: 'Test', chat: '' };
export const STAGE = { new: ['Yeni talep', 'pending'], offered: ['Teklif verildi', 'queued'], awaiting_payment: ['Ödeme bekleniyor', 'paused'], confirmed: ['Onaylandı', 'sent'], lost: ['Kaybedildi', 'cancelled'] };

async function loadList() {
  const r = await api(`/conversations?status=${S.filter}&q=${encodeURIComponent(S.q)}${S.group ? '&group_id=' + S.group : ''}`);
  S.rows = r.rows; S.open = r.open; state.inboxUnread = r.unread_total;
  document.title = document.title.replace(/^\(\d+\) /, '');
  if (r.unread_total) document.title = `(${r.unread_total}) ` + document.title;
}

function listHtml() {
  if (!S.rows.length) return `<div class="empty small" style="padding:30px 10px">${S.q ? 'Eşleşen sohbet yok' : S.filter === 'open' ? 'Açık sohbet yok. WhatsApp\'a yazan herkes burada görünür.' : 'Sohbet yok'}</div>`;
  return S.rows.map((c) => `
    <div class="ib-item ${c.id === S.cur ? 'active' : ''} ${c.unread ? 'unread' : ''}" data-act="ib-open" data-id="${c.id}" draggable="true" data-conv="${c.id}" data-name="${esc(c.name || fmtPhone(c.phone))}">
      <div class="ib-av">${esc(initials(c))}</div>
      <div class="ib-body">
        <div class="ib-top"><b>${dots(c.group_ids)}${esc(c.name || fmtPhone(c.phone))}</b><span>${timeShort(c.last_at)}</span></div>
        <div class="ib-sub"><span>${c.last_dir === 'out' ? '<i class="ib-tick">✓</i>' : ''}${esc(c.last_body || '')}</span>${c.unread ? `<i class="ib-unread">${c.unread}</i>` : ''}</div>
        ${c.lead_stage ? `<div class="ib-chip chip-${c.lead_stage}">${esc(STAGE[c.lead_stage]?.[0] || c.lead_stage)}${c.lead_checkin ? ' · ' + fmtDate(c.lead_checkin) : ''}</div>` : ''}
      </div>
    </div>`).join('');
}

function msgHtml(m) {
  let media = '';
  if (m.media_file) {
    const url = `/api/media/${encodeURIComponent(m.media_file)}`;
    if (m.media_type === 'image' || m.media_type === 'sticker') media = `<a href="${url}" target="_blank"><img class="ib-img" src="${url}" alt=""></a>`;
    else if (m.media_type === 'audio') media = `<audio controls preload="none" src="${url}"></audio>`;
    else if (m.media_type === 'video') media = `<video controls preload="metadata" src="${url}" class="ib-img"></video>`;
    else media = `<a class="ib-doc" href="${url}" target="_blank">📎 ${esc(m.media_name || 'Belge')}</a>`;
  } else if (m.media_type) {
    media = `<span class="muted small">${esc({ image: '📷 Fotoğraf', video: '🎥 Video', audio: '🎤 Sesli mesaj', document: '📎 Belge', sticker: '🙂 Çıkartma' }[m.media_type] || '')}${m.media_name ? ' · ' + esc(m.media_name) : ''} <i class="muted">(indirilemedi)</i></span>`;
  }
  const tick = m.direction !== 'out' ? '' : m.status === 'pending' ? '<i title="Gönderiliyor">🕓</i>' : m.status === 'failed' ? `<i class="ib-fail" title="${esc(m.error || '')}">!</i>` : '<i>✓✓</i>';
  const src = SOURCE[m.source] ? `<em class="ib-src">${SOURCE[m.source]}</em>` : '';
  return `<div class="ib-msg ${m.direction}" data-id="${m.id}">${media}${m.body ? `<div class="ib-text">${esc(m.body)}</div>` : ''}<div class="ib-meta">${src}${tsTime(m.ts)} ${tick}</div>${m.status === 'failed' ? `<div class="ib-err">${esc(m.error || 'Gönderilemedi')}</div>` : ''}</div>`;
}

function threadHtml() {
  const c = S.conv;
  if (!c) return `<div class="ib-empty"><div class="ic">💬</div><b>Bir sohbet seçin</b><p class="muted small">Gelen mesajlar anında burada görünür; panelden yanıt yazabilir, hazır yanıt ekleyebilir ve talep açabilirsiniz.</p></div>`;
  let lastDay = '', out = '';
  for (const m of c.messages) {
    const dl = dayLabel(m.ts);
    if (dl !== lastDay) { out += `<div class="ib-day"><span>${dl}</span></div>`; lastDay = dl; }
    out += msgHtml(m);
  }
  const replies = state.templates.filter((t) => t.kind === 'reply');
  return `
    <div class="ib-head">
      <div class="ib-av lg">${esc(initials(c))}</div>
      <div class="ib-who">
        <input class="ib-name" id="ib-name" value="${esc(c.name)}" placeholder="İsim ekle…" title="İsmi düzenlemek için tıklayın">
        <span class="small muted mono">${esc(fmtPhone(c.phone))}${c.guest ? ` · 🏨 Misafir${c.guest.room ? ' · Oda ' + esc(c.guest.room) : ''}` : ''}${c.blocked ? ' · <b style="color:var(--red)">Engelli</b>' : ''}</span>
        <div class="ib-groups">${(c.groups || []).map((g) => chip(g, { remove: c.id, small: true })).join('')}${state.user?.role !== 'reception' ? `<button class="g-add-btn" data-act="ib-groups" data-id="${c.id}" title="Gruplara ekle">+ Grup</button>` : ''}</div>
      </div>
      <div class="actions">
        ${c.lead_id ? `<a class="btn btn-sm" href="#leads/${c.lead_id}">${badge(STAGE[c.lead_stage]?.[1] || 'pending', STAGE[c.lead_stage]?.[0] || 'Talep')}</a>` : `<button class="btn btn-sm btn-primary" data-act="ib-lead" data-id="${c.id}">${I.plus} Talep oluştur</button>`}
        ${S.outcome ? `<button class="o-btn" data-act="ib-outcome" data-id="${c.id}" title="Sohbet sonucu · ${esc(S.outcome.via)} — değiştirmek için tıklayın"><span class="o-badge o-${{ sold: 'sold', negotiation: 'neg', open: 'open', lost: 'lost', empty: 'empty', other: 'other' }[S.outcome.key]}">${esc({ sold: 'Satış', negotiation: 'Görüşülüyor', open: 'Sonuç: —', lost: 'Kayıp', empty: 'Boş', other: 'Satış dışı' }[S.outcome.key] || '')}${S.outcome.manual ? '' : ' <i>oto</i>'}</span></button>` : ''}
        ${state.user?.role !== 'reception' ? `<a class="btn btn-sm btn-ghost" href="#mice/new?conv=${c.id}" title="Bu sohbetten MICE / etkinlik dosyası aç">🏛️ Etkinlik</a>` : ''}
        <button class="btn btn-sm btn-ghost" data-act="ib-history" data-id="${c.id}" title="Son 60 mesajı WhatsApp'tan çek">${I.refresh} Geçmiş</button>
        ${c.status === 'open' ? `<button class="btn btn-sm btn-ghost" data-act="ib-close" data-id="${c.id}">Kapat</button>` : `<button class="btn btn-sm" data-act="ib-reopen" data-id="${c.id}">Yeniden aç</button>`}
      </div>
    </div>
    <div class="ib-msgs" id="ib-msgs">${out || '<div class="empty small">Henüz mesaj yok. "Geçmiş" ile WhatsApp\'tan son mesajları çekebilirsiniz.</div>'}</div>
    <div class="ib-compose">
      <div class="ib-qr hidden" id="ib-qr"></div>
      <div class="ib-row">
        <button class="btn btn-icon btn-ghost" data-act="ib-qr-toggle" title="Hazır yanıt ekle (veya / yazın)">⚡</button>
        <textarea class="input" id="ib-text" rows="1" placeholder="Mesaj yazın… (Enter gönderir, Shift+Enter satır)"></textarea>
        <button class="btn btn-wa" data-act="ib-send" data-id="${c.id}" ${c.blocked ? 'disabled' : ''}>${I.send}</button>
      </div>
      ${state.wa.status !== 'ready' ? '<div class="small muted" style="padding:6px 4px 0">WhatsApp bağlı değil; mesaj bağlantı kurulunca gönderilir.</div>' : ''}
      ${!replies.length ? '<div class="small muted" style="padding:6px 4px 0">Hazır yanıt için Mesaj Şablonları\'nda "Hızlı yanıt" türünde şablon ekleyin.</div>' : ''}
    </div>`;
}

function qrHtml(filter = '') {
  const f = filter.toLocaleLowerCase('tr');
  const list = state.templates.filter((t) => t.kind === 'reply').sort((a, b) => a.id - b.id)
    .filter((t) => !f || t.name.toLocaleLowerCase('tr').includes(f) || t.steps[0]?.body.toLocaleLowerCase('tr').includes(f));
  if (!list.length) return '<div class="empty small">Eşleşen hazır yanıt yok</div>';
  return list.map((t) => `<div class="ib-qr-item" data-act="ib-qr-pick" data-id="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.steps.map((s) => s.body).join(' ').replace(/\s+/g, ' ').slice(0, 90))}</span></div>`).join('');
}

/** Outlook gibi: sohbeti sürükleyip gruba bırak (Tüm sohbetler'e bırakmak = mevcut gruptan çıkar, + Yeni grup = yeni grup aç) */
function bindDrag() {
  const list = $('#ib-items'), bar = $('#ib-gfilter'); if (!list || !bar) return;
  let dragId = null, dragName = '';
  list.addEventListener('dragstart', (e) => {
    const it = e.target.closest('.ib-item'); if (!it) return;
    dragId = Number(it.dataset.conv); dragName = it.dataset.name || '';
    e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', String(dragId));
    const ghost = document.createElement('div'); ghost.className = 'ib-ghost'; ghost.textContent = '💬 ' + dragName; document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 12, 12); setTimeout(() => ghost.remove(), 0);
    it.classList.add('dragging'); document.body.classList.add('ib-dragging');
  });
  list.addEventListener('dragend', (e) => { e.target.closest?.('.ib-item')?.classList.remove('dragging'); document.body.classList.remove('ib-dragging'); bar.querySelectorAll('.over').forEach((b) => b.classList.remove('over')); dragId = null; });
  bar.querySelectorAll('[data-drop]').forEach((b) => {
    b.addEventListener('dragover', (e) => { if (dragId == null) return; if (b.dataset.drop === '0' && !S.group) return; e.preventDefault(); b.classList.add('over'); });
    b.addEventListener('dragleave', () => b.classList.remove('over'));
    b.addEventListener('drop', async (e) => {
      e.preventDefault(); b.classList.remove('over');
      const id = Number(e.dataTransfer.getData('text/plain')) || dragId; if (!id) return;
      try {
        if (b.dataset.drop === '0') {
          if (!S.group) return;
          await api(`/groups/${S.group}/members/${id}`, { method: 'DELETE' });
          toast(`${dragName} “${groupById(S.group)?.name || 'gruptan'}” grubundan çıkarıldı`);
        } else if (b.dataset.drop === 'new') {
          const name = prompt('Yeni grup adı (ör. Yılbaşı 2027):'); if (!name?.trim()) return;
          const g = await api('/groups', { method: 'POST', body: { name: name.trim(), color: Object.keys(COLORS)[state.groups.length % 8] } });
          await api(`/groups/${g.id}/members`, { method: 'POST', body: { conversation_id: id } });
          toast(`“${g.name}” grubu oluşturuldu, ${dragName} eklendi`, 'ok');
          await loadGroups(); hooks.navigate(); return;
        } else {
          const gid = Number(b.dataset.drop);
          const r = await api(`/groups/${gid}/members`, { method: 'POST', body: { conversation_id: id } });
          toast(r.added ? `${dragName} → “${groupById(gid)?.name}”` : `${dragName} zaten “${groupById(gid)?.name}” grubunda`, r.added ? 'ok' : '');
        }
        await loadGroups(); await refreshList(); if (id === S.cur) await openConv(S.cur);
        bar.querySelectorAll('[data-drop]').forEach((x) => { const g = groupById(x.dataset.drop); const em = x.querySelector('em'); if (g && em) em.textContent = g.members; });
      } catch (err) { toast(err.message, 'err'); }
    });
  });
}

async function openConv(id) {
  S.cur = Number(id);
  [S.conv, S.outcome] = await Promise.all([api(`/conversations/${id}`), api(`/conversations/${id}/outcome`).catch(() => null)]);
  const t = $('#ib-thread'); if (!t) return;
  const prevText = $('#ib-text')?.value || '';
  t.innerHTML = threadHtml();
  if (prevText) $('#ib-text').value = prevText;
  scrollBottom();
  bindThread();
  document.querySelectorAll('.ib-item').forEach((el) => el.classList.toggle('active', Number(el.dataset.id) === S.cur));
  if (S.conv.unread) { await api(`/conversations/${id}/read`, { method: 'POST' }); S.conv.unread = 0; await refreshList(); }
}
function scrollBottom() { const m = $('#ib-msgs'); if (m) m.scrollTop = m.scrollHeight; }
async function refreshList() { await loadList(); const el = $('#ib-items'); if (el) el.innerHTML = listHtml(); renderNavBadge(); }
function renderNavBadge() { const a = $(`#nav a[data-route="inbox"]`); if (!a) return; a.querySelector('.nav-badge')?.remove(); if (state.inboxUnread) a.insertAdjacentHTML('beforeend', `<i class="nav-badge">${state.inboxUnread}</i>`); }

async function send(id) {
  const ta = $('#ib-text'); const text = ta.value.trim(); if (!text) return;
  ta.value = ''; autoGrow(ta);
  const m = await api(`/conversations/${id}/send`, { method: 'POST', body: { body: text } });
  S.conv.messages.push(m);
  $('#ib-msgs')?.insertAdjacentHTML('beforeend', msgHtml(m)); scrollBottom();
}
function autoGrow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }

function bindThread() {
  const ta = $('#ib-text'); if (!ta) return;
  ta.addEventListener('input', () => {
    autoGrow(ta);
    const qr = $('#ib-qr');
    if (ta.value.startsWith('/')) { qr.classList.remove('hidden'); qr.innerHTML = qrHtml(ta.value.slice(1)); }
    else if (!qr.dataset.manual) qr.classList.add('hidden');
  });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(S.cur).catch((err) => toast(err.message, 'err')); }
    if (e.key === 'Escape') { $('#ib-qr').classList.add('hidden'); delete $('#ib-qr').dataset.manual; }
  });
  ta.focus();
  $('#ib-name').addEventListener('change', async (e) => { await api(`/conversations/${S.cur}`, { method: 'PUT', body: { name: e.target.value } }); S.conv.name = e.target.value; refreshList(); });
}

registerModule({
  routes: [{ route: 'inbox', label: 'Gelen Kutusu', icon: ICON, group: 'Satış', badge: () => state.inboxUnread }],
  pages: {
    async inbox() {
      if (state.query?.g) S.group = Number(state.query.g);
      await loadGroups();
      await loadList();
      return `
        <div class="inbox">
          <aside class="ib-list">
            <div class="ib-tools">
              <input class="input" id="ib-q" placeholder="Ara…" value="${esc(S.q)}">
              <button class="btn btn-icon" data-act="ib-new" title="Yeni sohbet başlat">${I.plus}</button>
            </div>
            <div class="ib-gfilter" id="ib-gfilter"><button class="g-filter ${!S.group ? 'active' : ''}" data-act="ib-group" data-v="0" data-drop="0" title="${S.group ? 'Buraya bırakılan sohbet bu gruptan çıkarılır' : ''}">Tüm sohbetler</button>${state.groups.map((g) => `<button class="g-filter ${S.group === g.id ? 'active' : ''}" data-act="ib-group" data-v="${g.id}" data-drop="${g.id}" style="--gc:${COLORS[g.color]}" title="Sohbeti sürükleyip bu gruba bırakın"><i></i>${esc(g.name)}${g.members ? ` <em>${g.members}</em>` : ''}${g.unread ? ` <b>${g.unread}</b>` : ''}</button>`).join('')}${state.user?.role !== 'reception' ? `<button class="g-filter g-new" data-act="ib-gnew" data-drop="new" title="Yeni grup oluştur (sohbeti buraya bırakırsanız yeni gruba eklenir)">+ Yeni grup</button>` : ''}</div>
            <div class="ib-drag-hint small muted" id="ib-drag-hint">Sohbeti tutup yukarıdaki bir gruba bırakın</div>
            <div class="segment ib-seg ${S.group ? 'hidden' : ''}">${[['open', `Açık${S.open ? ' · ' + S.open : ''}`], ['closed', 'Kapalı'], ['all', 'Tümü']].map(([v, l]) => `<button data-act="ib-filter" data-v="${v}" class="${S.filter === v ? 'active' : ''}">${l}</button>`).join('')}</div>
            <div class="ib-items" id="ib-items">${listHtml()}</div>
            <div class="ib-foot"><button class="btn btn-sm btn-ghost" data-act="ib-sync" title="Son sohbetleri WhatsApp'tan al">${I.refresh} WhatsApp'tan eşitle</button></div>
          </aside>
          <section class="ib-thread" id="ib-thread">${threadHtml()}</section>
        </div>`;
    },
  },
  afterRender(route) {
    if (route !== 'inbox') return;
    bindDrag();
    let t;
    $('#ib-q').addEventListener('input', (e) => { S.q = e.target.value; clearTimeout(t); t = setTimeout(refreshList, 250); });
    const want = Number(state.query?.c) || S.cur;
    if (want) openConv(want).catch(() => { S.cur = null; S.conv = null; });
    else bindThread();
  },
  actions: {
    'ib-open': (_el, id) => openConv(id),
    'ib-filter': async (el) => { S.filter = el.dataset.v; $('#ib-items').innerHTML = '<div class="empty small">…</div>'; await refreshList(); document.querySelectorAll('.ib-seg button').forEach((b) => b.classList.toggle('active', b.dataset.v === S.filter)); },
    'ib-send': (_el, id) => send(id),
    'ib-close': async (_el, id) => { await api(`/conversations/${id}/close`, { method: 'POST' }); toast('Sohbet kapatıldı'); S.cur = null; S.conv = null; hooks.navigate(); },
    'ib-reopen': async (_el, id) => { await api(`/conversations/${id}/reopen`, { method: 'POST' }); await openConv(id); refreshList(); },
    'ib-history': async (el, id) => { el.disabled = true; try { const r = await api(`/conversations/${id}/history`, { method: 'POST', body: { limit: 60 } }); toast(r.added ? `${r.added} mesaj eklendi` : 'Yeni mesaj yok', 'ok'); await openConv(id); } finally { el.disabled = false; } },
    'ib-sync': async (el) => { el.disabled = true; try { const r = await api('/conversations/sync', { method: 'POST', body: { limit: 60 } }); toast(r.added ? `${r.added} sohbet eklendi` : 'Yeni sohbet yok', 'ok'); await refreshList(); } finally { el.disabled = false; } },
    'ib-qr-toggle': () => { const qr = $('#ib-qr'); const show = qr.classList.contains('hidden'); qr.classList.toggle('hidden', !show); if (show) { qr.dataset.manual = '1'; qr.innerHTML = qrHtml(); } else delete qr.dataset.manual; },
    'ib-qr-pick': (_el, id) => {
      const t = state.templates.find((x) => x.id === Number(id)); const ta = $('#ib-text');
      const text = t.steps.map((s) => s.body).join('\n\n').replace(/\{\{\s*otel\s*\}\}/g, state.settings.hotel_name);
      ta.value = ta.value.startsWith('/') ? text : (ta.value ? ta.value + '\n' : '') + text;
      $('#ib-qr').classList.add('hidden'); delete $('#ib-qr').dataset.manual; autoGrow(ta); ta.focus();
    },
    'ib-new': async () => {
      const root = $('#modal-root');
      root.innerHTML = `<div class="modal-bg"><div class="modal"><h2>Yeni sohbet</h2><p class="muted small" style="margin-bottom:14px">Numara WhatsApp kullanıyorsa sohbet açılır; ilk mesajı siz yazarsınız.</p>
        <div class="form-grid"><div class="field span-2"><label>İsim</label><input class="input" id="nc-name" placeholder="Misafir adı"></div>
        <div class="field span-2"><label>Telefon</label><div class="phone-row">${countrySelect('id="nc-cc"')}<input class="input" id="nc-phone" placeholder="532 123 45 67" inputmode="tel"></div></div></div>
        <div class="actions"><button class="btn" data-x="0">Vazgeç</button><button class="btn btn-primary" data-x="1">Sohbeti aç</button></div></div></div>`;
      root.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
        if (b.dataset.x === '1') {
          try { const c = await api('/conversations/start', { method: 'POST', body: { name: $('#nc-name').value, phone: $('#nc-phone').value, country_code: $('#nc-cc').value } }); root.innerHTML = ''; S.filter = 'open'; await refreshList(); await openConv(c.id); }
          catch (e) { toast(e.message, 'err'); }
        } else root.innerHTML = '';
      });
      setTimeout(() => $('#nc-name').focus(), 50);
    },
    'ib-lead': (_el, id) => { location.hash = `#leads/new?conv=${id}`; },
    'ib-gnew': async () => {
      const name = prompt('Yeni grup adı (ör. Yılbaşı 2027):'); if (!name?.trim()) return;
      await api('/groups', { method: 'POST', body: { name: name.trim(), color: Object.keys(COLORS)[state.groups.length % 8] } });
      toast('Grup oluşturuldu; sohbetleri sürükleyip bırakın', 'ok'); await loadGroups(); hooks.navigate();
    },
    'ib-group': async (el) => { S.group = Number(el.dataset.v) || 0; history.replaceState(null, '', '#inbox' + (S.group ? '?g=' + S.group : '')); hooks.navigate(); },
    'ib-outcome': async (_el, id) => { const m = await import('./chatreport.js'); m.outcomeModal(id, () => openConv(id)); },
    'ib-groups': (_el) => pickGroups(S.conv, async () => { await loadGroups(); await openConv(S.cur); await refreshList(); }),
  },
  onEvent(type, d) {
    if (type !== 'chat') return;
    if (typeof d.unread_total === 'number') { state.inboxUnread = d.unread_total; renderNavBadge(); }
    if (state.route !== 'inbox') { if (d.direction === 'in' && d.body) toast(`💬 ${d.name || fmtPhone(d.phone)}: ${d.body.slice(0, 60)}`); return; }
    if (d.group_id != null) loadGroups();
    refreshList();
    if (d.conversation_id && d.conversation_id === S.cur && !d.read) openConv(S.cur);
  },
});
