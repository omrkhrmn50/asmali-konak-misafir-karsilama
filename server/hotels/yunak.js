/** Yunak Evleri Cappadocia otel profili */
import { replyTemplates, englishAutoReplies } from './yunak-yanitlar.js';

export default {
  id: 'yunak',
  name: 'Yunak Evleri Cappadocia',
  shortName: 'Yunak Evleri',
  emoji: '🏰',
  logo: { mark: '/logos/yunak-mark.png', full: '/logos/yunak.png' },
  seedVersion: 3,
  instagram: 'https://www.instagram.com/yunakevleri/',
  welcomeTemplateName: 'Standart Karşılama',
  campaignTemplateName: 'Yeni Yıl Daveti',
  get welcomeSteps() { return welcomeSteps; },
  get campaignSteps() { return campaignSteps; },
  /** Rezervasyon & Satış Ofisi hızlı yanıtları ve otomatik yanıtlar */
  get replyTemplates() { return replyTemplates; },
  /** Yabancı dilde yazan yeni kişilere İngilizce otomatik yanıt */
  get englishAutoReplies() { return englishAutoReplies; },
  /** Satış hattı: gelen ilk mesaja otomatik yanıt açık (mesai 09–18 karşılama, dışında mesai dışı metni) */
  settingDefaults: { auto_reply: '1', auto_reply_hour_start: '9', auto_reply_hour_end: '18' },
  /** Oda tipleri (ilk kurulumda eklenir; adet ve fiyatlar panelden düzenlenir) */
  roomTypes: [
    { name: 'Classic Room', count: 1, capacity: 2 }, { name: 'Deluxe Room', count: 1, capacity: 2 }, { name: 'Junior Suite', count: 1, capacity: 3 },
    { name: 'King Suite', count: 1, capacity: 3 }, { name: 'Terrace Suite', count: 1, capacity: 3 }, { name: 'Interior Pool Suite', count: 1, capacity: 2 },
  ],
};

export const welcomeSteps = [
  { body: 'Hoş geldiniz {{ad}} {{hitap}} 🌿', delay: 0 },
  {
    body:
`Otelimizi tercih ettiğiniz için çok teşekkür ederiz!
{{otel}}'da bizimle geçireceğiniz zamandan keyif alacağınızı umuyoruz.

Konaklamanız süresince lütfen kendinizi evinizde gibi hissedin; her türlü ihtiyacınız için resepsiyonumuz 7/24 hizmetinizdedir, bu numaradan bize dilediğiniz an yazabilirsiniz.

🏡 Odanız: *{{oda}}*
📅 Konaklama: {{giris}} – {{cikis}}

*Yararlı bilgiler:*
☕ Kahvaltı saatleri: 07:30 – 10:30
🛏️ Oda bakımı her gün 09:00 – 16:00 arasında yapılır. Rahatsız edilmek istemiyorsanız kapınızdaki levhayı asmanız yeterlidir.
🫖 Odanızdaki çay & kahve ikramı ücretsizdir.
📶 WIFI: *YUNAK EVLERI* · Şifre: *resepsiyondan alınız*

Kapadokya'da yapabileceğiniz aktiviteler için bize danışabilirsiniz:
🎈 Gün doğumunda balon turu
🐎 At veya ATV turları
🗺️ Bölge ve Ihlara Vadisi turları
🌀 Semazen gösterisi · 🎶 Türk gecesi

Keyifli bir konaklama dileriz. ✨`,
    delay: 5,
  },
  {
    body:
`Bizi takip etmeyi ve deneyiminizi paylaşmayı unutmayın 🙏

📸 Instagram: https://www.instagram.com/yunakevleri/
⭐ Google'da yorum bırakın: https://www.google.com/maps/search/Yunak+Evleri+Cappadocia

{{otel}} ailesi olarak sizi ağırlamaktan mutluluk duyuyoruz. 🌿`,
    delay: 6,
  },
];

export const campaignSteps = [
  {
    body:
`Sayın {{hitapli}}, 🎄

{{otel}} ailesi olarak sizi yeniden aramızda ağırlamaktan büyük mutluluk duyacağız.

Yeni yıla Kapadokya'nın büyülü atmosferinde, tarihi mağara evlerimizin sıcaklığında girmeye ne dersiniz? ✨

⭐ Tarihi mağara mimarisinde eşsiz konaklama
⭐ Romantik oda seçenekleri
⭐ Sabah balonlar eşliğinde kahvaltı

Eski misafirlerimize özel fiyatlarımız için bu mesaja yanıt vermeniz ya da bizi aramanız yeterli.

Sizi yeniden görmeyi çok isteriz. 🌟
*{{otel}}*

_Bu tür bilgilendirmeleri almak istemiyorsanız İPTAL yazmanız yeterlidir._`,
    delay: 0,
  },
];
