/**
 * Gelen mesajın dilini kabaca belirler (otomatik karşılamanın Türkçe mi İngilizce mi gideceği için).
 * 'tr'      → Türkçe
 * 'foreign' → Türkçe değil (İngilizce, Almanca, Arapça, Rusça, Çince …) → İngilizce karşılama
 * null      → karar verilemedi (boş, tek kelime, yalnızca emoji / sayı) → varsayılan Türkçe
 */
const TR_CHARS = /[çğışÇĞİŞ]/;            // ö/ü Almanca'da da var; yalnızca Türkçeye özgü harfler
const TR_WORDS = new Set(('merhaba merhabalar selam selamlar slm mrb iyi günler gunler akşamlar aksamlar geceler kolay gelsin ' +
  'teşekkür tesekkur teşekkürler tesekkurler sağol sagol sağolun tamam tamamdır tamamdir peki evet hayır hayir ' +
  'fiyat fiyatı fiyati fiyatlar fiyatlari ücret ucret ücreti ucreti oda odası odasi odalar odanız odaniz için icin ' +
  'var varmı varmi varmıdır varmidir yok nedir ne kadar kaç kac kişi kisi kişilik kisilik gece gecelik ' +
  'rezervasyon bilgi bilgilendirme alabilir alabilirmiyim alabilir miyim istiyorum isterim müsait musait müsaitlik musaitlik ' +
  'tarih tarihinde yılbaşı yilbasi otel otelin lütfen lutfen hocam abi abla bey hanım hanim arkadaşlar ' +
  'ocak şubat subat mart nisan mayıs mayis haziran temmuz ağustos agustos eylül eylul ekim kasım kasim aralık aralik ' +
  'pazartesi salı sali çarşamba carsamba perşembe persembe cuma cumartesi pazar yarın yarin bugün bugun ' +
  've ile bir bu şu su mı mi mu mü misiniz mısınız musunuz olur olursa nasıl nasil').split(' '));
const EN_WORDS = new Set(('hello hi hey dear good morning evening afternoon thanks thank you please would like could can ' +
  'i im i\'m we our my your is are am do does have has the a an and or for of to in at on with from about ' +
  'room rooms price prices rate rates available availability book booking reservation reserve night nights ' +
  'stay staying hotel how much what when which there any want looking interested inquire information info').split(' '));
const NON_LATIN = /[\u0400-\u04FF\u0600-\u06FF\u0590-\u05FF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;   // Kiril, Arap, İbrani, Tay, Japon, Çin, Kore

export function detectLang(text) {
  const raw = String(text || '').replace(/https?:\/\/\S+/g, ' ');
  if (NON_LATIN.test(raw)) return 'foreign';
  const words = raw.toLocaleLowerCase('tr').replace(/[^\p{L}' ]+/gu, ' ').split(/\s+/).filter((w) => w.length > 0);
  if (!words.length) return null;
  let tr = TR_CHARS.test(raw) ? 1 : 0, en = 0;
  for (const w of words) {
    const plain = w.replace(/ı/g, 'i');
    if (TR_WORDS.has(w) || TR_WORDS.has(plain) || /(miyim|misiniz|mısınız|abilir|ebilir|iyorum|ıyorum|uyorum)$/.test(w) && w.length > 5) tr += 2;
    if (EN_WORDS.has(w) || EN_WORDS.has(plain)) en += 1;
  }
  if (en > tr) return 'foreign';
  if (tr > 0) return 'tr';
  return words.length >= 3 ? 'foreign' : null;   // Türkçe işareti yok ve birkaç kelime: başka bir dil
}
