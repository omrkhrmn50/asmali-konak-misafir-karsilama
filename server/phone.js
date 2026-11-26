import { getSetting } from './db.js';

/**
 * Yaygın ülke kodları (panelde seçim listesi ve görüntüleme için).
 * Sıra: Türkiye önce, sonra otele sık gelen ülkeler.
 */
export const COUNTRIES = [
  ['90', 'TR', 'Türkiye'], ['49', 'DE', 'Almanya'], ['44', 'GB', 'Birleşik Krallık'], ['1', 'US', 'ABD / Kanada'],
  ['33', 'FR', 'Fransa'], ['31', 'NL', 'Hollanda'], ['39', 'IT', 'İtalya'], ['34', 'ES', 'İspanya'],
  ['7', 'RU', 'Rusya / Kazakistan'], ['380', 'UA', 'Ukrayna'], ['48', 'PL', 'Polonya'], ['43', 'AT', 'Avusturya'],
  ['41', 'CH', 'İsviçre'], ['32', 'BE', 'Belçika'], ['46', 'SE', 'İsveç'], ['45', 'DK', 'Danimarka'], ['47', 'NO', 'Norveç'],
  ['358', 'FI', 'Finlandiya'], ['30', 'GR', 'Yunanistan'], ['40', 'RO', 'Romanya'], ['359', 'BG', 'Bulgaristan'],
  ['36', 'HU', 'Macaristan'], ['420', 'CZ', 'Çekya'], ['351', 'PT', 'Portekiz'], ['353', 'IE', 'İrlanda'],
  ['971', 'AE', 'BAE'], ['966', 'SA', 'Suudi Arabistan'], ['974', 'QA', 'Katar'], ['965', 'KW', 'Kuveyt'],
  ['973', 'BH', 'Bahreyn'], ['968', 'OM', 'Umman'], ['962', 'JO', 'Ürdün'], ['961', 'LB', 'Lübnan'], ['972', 'IL', 'İsrail'],
  ['98', 'IR', 'İran'], ['964', 'IQ', 'Irak'], ['20', 'EG', 'Mısır'], ['212', 'MA', 'Fas'], ['216', 'TN', 'Tunus'],
  ['994', 'AZ', 'Azerbaycan'], ['995', 'GE', 'Gürcistan'], ['998', 'UZ', 'Özbekistan'], ['996', 'KG', 'Kırgızistan'],
  ['91', 'IN', 'Hindistan'], ['92', 'PK', 'Pakistan'], ['86', 'CN', 'Çin'], ['81', 'JP', 'Japonya'], ['82', 'KR', 'Güney Kore'],
  ['886', 'TW', 'Tayvan'], ['852', 'HK', 'Hong Kong'], ['65', 'SG', 'Singapur'], ['60', 'MY', 'Malezya'], ['62', 'ID', 'Endonezya'],
  ['66', 'TH', 'Tayland'], ['63', 'PH', 'Filipinler'], ['84', 'VN', 'Vietnam'], ['61', 'AU', 'Avustralya'], ['64', 'NZ', 'Yeni Zelanda'],
  ['55', 'BR', 'Brezilya'], ['54', 'AR', 'Arjantin'], ['52', 'MX', 'Meksika'], ['56', 'CL', 'Şili'], ['57', 'CO', 'Kolombiya'],
  ['27', 'ZA', 'Güney Afrika'], ['234', 'NG', 'Nijerya'], ['254', 'KE', 'Kenya'],
];
const CODES = COUNTRIES.map((c) => c[0]);

/** Rakam dizisinin başındaki ülke kodunu bulur (uzun kod önce). */
export function splitCountry(digits) {
  for (const len of [3, 2, 1]) {
    const cc = digits.slice(0, len);
    if (CODES.includes(cc)) return { cc, rest: digits.slice(len) };
  }
  return { cc: '', rest: digits };
}

/**
 * Serbest yazılmış numarayı ülke kodlu, yalnızca rakamlardan oluşan hale getirir.
 *  - "+49 151 …" veya "0049 151 …"  → uluslararası yazılmış, olduğu gibi
 *  - cc verilmişse (formdaki ülke seçimi) → baştaki 0'lar atılır, cc eklenir
 *  - cc yoksa otelin varsayılan ülke kodu (Ayarlar) kullanılır; Türkiye için 05xx / 5xx / 905xx biçimleri tanınır
 */
export function normalizePhone(raw, cc) {
  const text = String(raw || '').trim();
  let d = text.replace(/\D/g, '');
  if (!d) return '';
  if (text.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  cc = String(cc || '').replace(/\D/g, '') || getSetting('country_code');
  if (cc === '90') {
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1); // 05xx → 5xx
    if (d.length === 10 && d.startsWith('5')) return '90' + d;
    if (d.length === 12 && d.startsWith('90')) return d;
  }
  d = d.replace(/^0+/, '');                                  // ulusal önek (0, 00)
  if (d.startsWith(cc) && d.length - cc.length >= 8 && d.length >= 11) return d; // kod zaten yazılmış
  return cc + d;
}

export function isValidPhone(p) {
  return /^\d{10,15}$/.test(p);
}
