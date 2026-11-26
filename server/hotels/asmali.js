/** Asmalı Konak Cave Suites otel profili */
export default {
  id: 'asmali',
  name: 'Asmalı Konak Cave Suites',
  shortName: 'Asmalı Konak',
  emoji: '🏡',
  logo: null,
  seedVersion: 7,
  instagram: 'https://www.instagram.com/asmalikonakcavesuites/',
  welcomeTemplateName: 'Standart Karşılama',
  campaignTemplateName: 'Yılbaşı Daveti',
  get welcomeSteps() { return welcomeSteps; },
  get campaignSteps() { return campaignSteps; },
  replyTemplates: [],
};

export const welcomeSteps = [
  { body: 'Hoş geldiniz {{ad}} {{hitap}} 🌿', delay: 0 },
  {
    body:
`Otelimizi tercih ettiğiniz için çok teşekkür ederiz!
{{otel}}'te bizimle geçireceğiniz zamandan keyif alacağınızı umuyoruz.

Konaklamanız süresince lütfen kendinizi evinizde gibi hissedin ve her türlü sorununuz için *“0”*ı arayın.

🏡 Odanız: *{{oda}}*

*Aşağıda bazı yararlı bilgiler bulabilirsiniz:*
☕ Kahvaltı saatleri 07:30 – 10:30 arasındadır.
🏊 Havuz kullanım saatlerimiz 08:00 – 22:00 arasındadır. Havuz bölümündeki değişim odalarımızda havlu, bornoz, terlik vs. bulunmaktadır. Odadan herhangi bir eşya getirmenize gerek yoktur. Bu sebeple otel içerisinde terlik ve bornoz ile gezmemenizi sizlerden rica etmekteyiz.
🛏️ “Rahatsız etmeyin” levhasını kapıya asmadığınız takdirde housekeeping ekibimiz her gün odanızın bakımını 08:00 – 15:30 arasında yapacaktır. Havlularınızı değiştirmek istediğinizde yere bırakabilir, istemez iseniz asabilirsiniz.
🫖 Odanızda Çay & Kahve set-up'ı ücretsizdir.
🛎️ Oda servisi içecek siparişinizi vermek için *100*'ü arayarak restoranımıza ulaşabilirsiniz.
📶 WIFI: *ASMALI KONAK*
🔑 WIFI Şifresi: *asmali5050*

Kapadokya'da yapabileceğiniz birçok aktivite olduğunu lütfen unutmayın. Aşağıdakiler hakkında daha ayrıntılı bilgi almak için lütfen bizimle iletişime geçmekten çekinmeyin:
🏍️ Ekip bisikleti (ATV)
🐎 Gün batımında / doğumunda ata veya deveye binme
🎈 Muhteşem Kapadokya manzarası üzerinde Balon Turu
🗺️ Bölge veya Ihlara Vadisi turları
🌀 Dervişler Gösterisi
🎶 Türk Gecesi
💆 Spa Masajı
🚙 Jeep Safari

Asmalı Konak Cave'in tadını çıkarın! ✨`,
    delay: 5,
  },
  {
    body:
`Bizi takip etmeyi ve deneyiminizi paylaşmayı unutmayın 🙏

📸 Instagram'da takip edin:
https://www.instagram.com/asmalikonakcavesuites/

⭐ Google'da yorum bırakın:
https://www.google.com.tr/travel/hotels/entity/CgsIr-mrhtHmuIycARAB?utm_campaign=sharing&utm_medium=link&utm_source=htls

Keyifli bir konaklama dileriz. 🌿`,
    delay: 6,
  },
];

export const campaignSteps = [
  {
    body:
`Sayın {{hitapli}}, 🎄

*ASMALI KONAK CAVE SUITES'DE*
*YIL SONUNA ÖZEL %10 İNDİRİM FIRSATI!*

Kapadokya'nın büyülü atmosferinde, tarihin ve romantizmin buluştuğu Asmalı Konak Cave Suites'te unutulmaz bir konaklama deneyimi sizi bekliyor!

Yıl bitmeden kendinize ve sevdiklerinize özel bir kaçamak yapın, masalsı anılar biriktirin.

🎁 *Tüm konaklamalarda %10 indirim fırsatı!*

Tarihi taş mimarisi, eşsiz atmosferi, jakuzili ve özel havuzlu oda seçenekleriyle Asmalı Konak'ta ayrıcalıklı bir tatil deneyimi yaşayın.

⭐ Tarihi taş mimaride eşsiz konaklama
⭐ Romantik oda seçenekleri
⭐ Jakuzili ve özel havuzlu oda ayrıcalığı
⭐ Kapadokya'nın büyüleyici atmosferi

Kampanyamız yıl sonuna özel ve sınırlı süreyle geçerlidir.
Rezervasyon ve detaylı bilgi için bu mesaja yanıt vermeniz ya da bizi aramanız yeterli.

*Asmalı Konak Cave Suites*
_Bir konaklamadan çok daha fazlası…_

_Bu tür bilgilendirmeleri almak istemiyorsanız İPTAL yazmanız yeterlidir._`,
    delay: 0,
  },
];
