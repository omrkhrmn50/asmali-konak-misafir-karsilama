import { getSetting } from './db.js';

/** Serbest yazılmış numarayı ülke kodlu, yalnızca rakamlardan oluşan hale getirir. */
export function normalizePhone(raw, cc = getSetting('country_code')) {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (String(raw).trim().startsWith('+')) return d;          // uluslararası yazılmış
  if (d.startsWith('00')) return d.slice(2);
  if (cc === '90') {
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1); // 05xx → 5xx
    if (d.length === 10 && d.startsWith('5')) return '90' + d;
    if (d.length === 12 && d.startsWith('90')) return d;
  }
  if (d.startsWith('0')) d = d.slice(1);
  return d.startsWith(cc) && d.length > 10 ? d : cc + d;
}

export function isValidPhone(p) {
  return /^\d{10,15}$/.test(p);
}
