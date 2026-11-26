/**
 * Kullanıcılar ve yetkiler.
 *  admin     : her şey (ayarlar, kullanıcılar, odalar, raporlar)
 *  sales     : satış modülü + mesajlar; ayar/kullanıcı yönetemez
 *  reception : karşılama (misafir), gelen kutusu, takvim/rezervasyon görüntüleme; teklif/talep/oda/kampanya yazamaz
 * İlk kurulumda "admin" kullanıcısı panel şifresiyle (Ayarlar → admin_password) oluşturulur.
 */
import crypto from 'node:crypto';
import { db, getSetting, setSetting } from './db.js';

export const ROLES = { admin: 'Yönetici', sales: 'Satış', reception: 'Resepsiyon' };

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(String(pw), salt, 32).toString('hex')}`;
}
export function checkPassword(pw, hash) {
  if (!hash || !hash.includes(':')) return false;
  const [salt, h] = hash.split(':');
  const calc = crypto.scryptSync(String(pw), salt, 32);
  const stored = Buffer.from(h, 'hex');
  return calc.length === stored.length && crypto.timingSafeEqual(calc, stored);
}

export function seedAdmin() {
  if (db.prepare('SELECT COUNT(*) n FROM users').get().n) return;
  db.prepare(`INSERT INTO users(username, name, role, pass_hash) VALUES('admin', 'Yönetici', 'admin', ?)`).run(hashPassword(getSetting('admin_password')));
}

export function findUser(id) { return db.prepare('SELECT id, username, name, role, active, created_at FROM users WHERE id = ?').get(id); }

/** Giriş: kullanıcı adı boşsa "admin" denenir; eski kurulumlar için admin şifresi ayarı da kabul edilir. */
export function authenticate(username, password) {
  const u = String(username || 'admin').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE lower(username) = ? AND active = 1').get(u);
  if (row && checkPassword(password, row.pass_hash)) return findUser(row.id);
  if (u === 'admin' && password === getSetting('admin_password')) {
    // Ayarlardaki şifre değişmiş ama admin kaydı eski kalmışsa eşitle
    if (row) db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(password), row.id);
    return row ? findUser(row.id) : null;
  }
  return null;
}

const WRITE = ['POST', 'PUT', 'DELETE', 'PATCH'];
/** Rol bazlı izin: yalnızca yazma istekleri kısıtlanır; okuma herkese açık. */
export function allowed(user, method, path) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!WRITE.includes(method)) return !path.startsWith('/api/users');   // kullanıcı listesi yalnızca yönetici
  if (path === '/api/me/password' || path === '/api/logout') return true;
  if (path.startsWith('/api/users') || path.startsWith('/api/settings')) return false;
  if (user.role === 'sales') return true;
  // reception
  const ok = [/^\/api\/guests/, /^\/api\/messages\/test$/, /^\/api\/messages\/\d+\/cancel$/, /^\/api\/conversations/, /^\/api\/reservations\/\d+\/welcome$/, /^\/api\/whatsapp\//, /^\/api\/templates\/\d+\/send$/, /^\/api\/templates\/preview$/];
  return ok.some((r) => r.test(path));
}

export function registerRoutes(app) {
  app.get('/api/users', (_req, res) => res.json(db.prepare('SELECT id, username, name, role, active, created_at FROM users ORDER BY active DESC, id').all()));
  app.post('/api/users', (req, res) => {
    try {
      const b = req.body || {};
      const username = String(b.username || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,32}$/.test(username)) throw new Error('Kullanıcı adı: 2-32 karakter, harf/rakam/nokta');
      if (!ROLES[b.role]) throw new Error('Rol seçin');
      if (String(b.password || '').length < 4) throw new Error('Şifre en az 4 karakter');
      if (db.prepare('SELECT 1 FROM users WHERE lower(username) = ?').get(username)) throw new Error('Bu kullanıcı adı kullanımda');
      const r = db.prepare('INSERT INTO users(username, name, role, pass_hash) VALUES(?, ?, ?, ?)').run(username, String(b.name || username).trim(), b.role, hashPassword(b.password));
      res.json(findUser(r.lastInsertRowid));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.put('/api/users/:id', (req, res) => {
    try {
      const u = findUser(req.params.id); if (!u) throw new Error('Kullanıcı bulunamadı');
      const b = req.body || {};
      if (b.role && !ROLES[b.role]) throw new Error('Rol geçersiz');
      if (u.id === req.user.id && (b.active === 0 || (b.role && b.role !== 'admin'))) throw new Error('Kendi hesabınızı pasifleştiremez veya yetkinizi düşüremezsiniz');
      db.prepare(`UPDATE users SET name = COALESCE(?, name), role = COALESCE(?, role), active = COALESCE(?, active) WHERE id = ?`)
        .run(b.name != null ? String(b.name).trim() : null, b.role || null, b.active === undefined ? null : (b.active ? 1 : 0), u.id);
      if (b.password) { if (String(b.password).length < 4) throw new Error('Şifre en az 4 karakter'); db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(b.password), u.id); if (u.username === 'admin') setSetting('admin_password', String(b.password)); }
      res.json(findUser(u.id));
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/me/password', (req, res) => {
    try {
      const b = req.body || {};
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (!checkPassword(b.current_password, row.pass_hash) && !(row.username === 'admin' && b.current_password === getSetting('admin_password'))) throw new Error('Mevcut şifre hatalı');
      if (String(b.new_password || '').length < 4) throw new Error('Yeni şifre en az 4 karakter olmalı');
      db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(hashPassword(b.new_password), row.id);
      if (row.username === 'admin') setSetting('admin_password', String(b.new_password));
      res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
}
