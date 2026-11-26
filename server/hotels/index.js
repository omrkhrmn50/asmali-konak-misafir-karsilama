import fs from 'node:fs';
import path from 'node:path';
import asmali from './asmali.js';
import yunak from './yunak.js';

export const HOTELS = { asmali, yunak };

/**
 * Aktif otel profili. Öncelik: HOTEL ortam değişkeni → data/otel.txt → asmali.
 * data/otel.txt tek satır: "asmali" veya "yunak".
 */
export function loadHotel(dataDir) {
  let id = (process.env.HOTEL || '').trim().toLowerCase();
  if (!id) {
    try { id = fs.readFileSync(path.join(dataDir, 'otel.txt'), 'utf8').trim().toLowerCase(); } catch {}
  }
  if (!HOTELS[id]) {
    if (id) console.warn(`[otel] Bilinmeyen profil "${id}", asmali kullanılıyor. Geçerli: ${Object.keys(HOTELS).join(', ')}`);
    id = 'asmali';
  }
  return HOTELS[id];
}
