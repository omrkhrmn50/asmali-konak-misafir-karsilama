/**
 * Personel sohbetleri: otelin kendi çalışanlarının kişisel numaralarından otel hattına yazdığı sohbetler.
 * Sohbet Raporu'na ve yapay zekâ analizine alınmaz.
 *
 * conversations.staff: 0 = otomatik (kişi adı panel kullanıcılarından birinin ad-soyadıyla eşleşirse personel),
 *                      1 = elle "personel" işaretlendi, -1 = elle "personel değil" işaretlendi.
 */
import { db } from './db.js';

const words = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

/** Sohbet → false | 'auto' | 'manual' döndüren fonksiyon (kullanıcı listesi bir kez okunur). */
export function staffMatcher() {
  const names = db.prepare(`SELECT name FROM users WHERE active = 1`).all().map((u) => words(u.name)).filter((w) => w.length >= 2);
  return (c) => {
    if (Number(c.staff) === 1) return 'manual';
    if (Number(c.staff) === -1) return false;
    const w = new Set(words(c.name));
    return names.some((n) => n.every((x) => w.has(x))) ? 'auto' : false;
  };
}
