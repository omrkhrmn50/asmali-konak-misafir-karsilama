/**
 * Yunak Evleri Cappadocia – Rezervasyon & Satış Ofisi WhatsApp yanıt şablonları.
 * Kaynak: "Yunak_Evleri_WhatsApp_Yanit_Sablonlari.docx" (Kasım 2026).
 *
 * auto: 'welcome'    → mesai içinde gelen ilk mesaja otomatik yanıt
 *       'afterhours' → mesai dışında gelen ilk mesaja otomatik yanıt
 *       null         → panelden tek tıkla gönderilen hızlı yanıt
 */
const OFIS = 'Yunak Evleri Cappadocia | Rezervasyon & Satış Ofisi';
const OFFICE_EN = 'Yunak Evleri Cappadocia | Reservations & Sales Office';

/** Yabancı dilde yazan yeni kişilere giden İngilizce otomatik yanıtlar (yalnızca yoksa eklenir, panelden düzenlenebilir). */
export const englishAutoReplies = [
  {
    name: '01 EN · Automatic welcome (English)', auto: 'welcome_en',
    body:
`Hello, welcome to Yunak Evleri Cappadocia.

Thank you for your interest in our hotel.

We would be delighted to help you with accommodation, reservations, special events and anything else you would like to know about our hotel.

Our Reservations & Sales Office is available 09:00–18:00 (Türkiye time) and replies to messages during these hours.

Please feel free to share your request with us. Have a lovely day.

_${OFFICE_EN}_`,
  },
  {
    name: '02 EN · After-hours automatic reply (English)', auto: 'afterhours_en',
    body:
`Hello,

Thank you for contacting Yunak Evleri Cappadocia.

Our Reservations & Sales Office is open 09:00–18:00 (Türkiye time). We have received your message and will get back to you as soon as possible during our working hours.

For anything related to your current stay or for urgent requests, our reception team is available 24/7 at the number below.

📞 +90 384 341 69 20

Thank you for your interest and understanding. Have a lovely day.

_${OFFICE_EN}_`,
  },
];

export const replyTemplates = [
  {
    name: '01 · Otomatik karşılama mesajı', slug: 'karşılama', auto: 'welcome',
    body:
`Merhaba, Yunak Evleri Cappadocia'ya hoş geldiniz.

Otelimize göstermiş olduğunuz ilgi için teşekkür ederiz.

Konaklama, rezervasyon, özel organizasyon ve otelimiz hakkında merak ettiğiniz tüm konularda sizlere yardımcı olmaktan mutluluk duyarız.

Rezervasyon & Satış Ofisimiz 09.00–18.00 saatleri arasında hizmet vermekte olup mesajlarınıza çalışma saatlerimiz içerisinde dönüş sağlanmaktadır.

Talebinizi bizimle paylaşabilirsiniz. Güzel bir gün dileriz.

_${OFIS}_`,
  },
  {
    name: '02 · Mesai dışı otomatik yanıt', slug: 'mesai', auto: 'afterhours',
    body:
`Merhaba,

Yunak Evleri Cappadocia'ya ulaştığınız için teşekkür ederiz.

Rezervasyon & Satış Ofisimizin çalışma saatleri 09.00–18.00 arasındadır. Mesajınız tarafımıza ulaşmış olup çalışma saatlerimiz içerisinde en kısa sürede sizlere dönüş sağlayacağız.

Mevcut konaklamanıza ilişkin ihtiyaçlarınız veya acil talepleriniz için 7/24 hizmet veren resepsiyon ekibimizle aşağıdaki telefon numarası üzerinden iletişime geçebilirsiniz.

📞 +90 384 341 69 20

İlginiz ve anlayışınız için teşekkür eder, güzel bir gün dileriz.

_${OFIS}_`,
  },
  {
    name: '03 · Konaklama, müsaitlik ve fiyat talebi', slug: 'konaklama', auto: null,
    body:
`Merhaba,

Kapadokya konaklamanız için Yunak Evleri'ni tercih ettiğiniz için teşekkür ederiz.

Sizlere beklentilerinize uygun konaklama alternatiflerimizi ve fiyat tekliflerimizi sunabilmemiz adına aşağıdaki bilgileri bizimle paylaşmanızı rica ederiz.

• Giriş ve çıkış tarihleriniz
• Konaklayacak yetişkin sayısı
• Varsa çocuk sayısı ve yaşları
• Talep ettiğiniz oda sayısı
• Varsa oda kategorisi tercihiniz
• Özel oda beklentileriniz (balkon, teras, manzara, ayrı yatak vb.)

Otelimizin tarihi dokusu ve özgün mağara mimarisi nedeniyle her bir odamız kendine özgü özelliklere sahiptir. Bu doğrultuda özel tercihlerinizi de bizimle paylaşmanız, sizlere en uygun konaklama alternatiflerini sunabilmemiz açısından önem taşımaktadır.

Paylaşacağınız bilgiler doğrultusunda müsaitlik durumumuzu ve konaklama tekliflerimizi memnuniyetle ileteceğiz.`,
  },
  {
    name: '04 · Otel tanıtımı, oda kategorileri ve fotoğraflar', slug: 'otelbilgisi', auto: null,
    body:
`Kapadokya'nın tarihi dokusunu, özgün mağara mimarisini ve geleneksel misafirperverliğini bir araya getiren Yunak Evleri Cappadocia'da, her biri kendine özgü tasarıma sahip farklı konaklama alternatiflerimiz bulunmaktadır.

*Oda Kategorilerimiz*
• Classic Room
• Deluxe Room
• Junior Suite
• King Suite
• Terrace Suite
• Interior Pool Suite

Otelimizde sezonluk açık yüzme havuzları, ısıtmalı kapalı yüzme havuzu, Türk hamamı, sauna, SPA ve masaj hizmetlerinin yanı sıra Caverna Restaurant & Lounge bulunmaktadır.

Oda fotoğraflarımızı, konaklama alanlarımızı ve otelimizin sunduğu hizmetleri aşağıdaki bağlantılar üzerinden detaylı olarak inceleyebilirsiniz.

🌐 Resmi Web Sitemiz: https://www.yunak.com
📖 Otel Tanıtım Kataloğumuz: https://publuu.com/flip-book/877949/2499947

Otelimizin özgün mimarisi nedeniyle aynı kategoride yer alan odalarımız dahi tasarım, dekorasyon, yerleşim ve manzara açısından farklılık gösterebilmektedir.

Konaklama beklentilerinize en uygun oda kategorisini belirlemeniz konusunda sizlere yardımcı olmaktan mutluluk duyarız.`,
  },
  {
    name: '05 · Konaklama teklifi', slug: 'teklif', auto: null,
    body:
`Yunak Evleri Cappadocia'ya göstermiş olduğunuz ilgi için teşekkür ederiz.

Talebiniz doğrultusunda konaklama teklifimizi aşağıda memnuniyetle bilgilerinize sunarız.

*Konaklama Detayları*
• Giriş tarihi:
• Çıkış tarihi:
• Gece sayısı:
• Kişi sayısı:
• Oda sayısı:
• Oda kategorisi:
• Gecelik oda fiyatı:
• Toplam konaklama bedeli:

Fiyatlarımıza açık büfe kahvaltı ve KDV dahildir.

Paylaşılan teklifimiz anlık müsaitlik durumuna bağlı olup rezervasyon kesinleşene kadar fiyat ve müsaitlik değişiklik gösterebilir.

Teklifimizi değerlendirmenizin ardından rezervasyon işlemleriniz ve özel talepleriniz konusunda sizlere memnuniyetle yardımcı olabiliriz.

Sizleri Yunak Evleri'nde ağırlamaktan mutluluk duyarız.`,
  },
  {
    name: '06 · Rezervasyon ve ödeme işlemleri', slug: 'rezervasyon', auto: null,
    body:
`Konaklamanız için Yunak Evleri Cappadocia'yı tercih ettiğiniz için teşekkür ederiz.

Rezervasyon işlemlerinizi gerçekleştirebilmemiz adına aşağıdaki bilgileri bizimle paylaşmanızı rica ederiz.

• Konaklayacak misafirlerimizin ad ve soyadları
• İletişim numaranız
• E-posta adresiniz
• Tercih ettiğiniz oda kategorisi
• Varsa özel konaklama talepleriniz

Ödeme işlemlerinizi banka havalesi veya tarafınıza iletilecek güvenli online ödeme bağlantısı üzerinden gerçekleştirebilirsiniz.

Rezervasyonunuza ilişkin ödeme ve iptal koşulları, tercih ettiğiniz konaklama teklifi doğrultusunda ayrıca tarafınıza iletilecektir.

Ödeme işlemlerinin tamamlanması ve gerekli kontrollerin ardından rezervasyon onay belgeniz sizlerle paylaşılacaktır.

Rezervasyon süreciniz ve konaklamanız öncesindeki tüm talepleriniz için sizlere yardımcı olmaktan mutluluk duyarız.`,
  },
  {
    name: '07 · Yılbaşı programı ve konaklama paketleri', slug: 'yılbaşı', auto: null,
    body:
`Merhaba,

Yılbaşı organizasyonumuza göstermiş olduğunuz ilgi için teşekkür ederiz.

Yeni yılı Kapadokya'nın büyüleyici atmosferinde, Yunak Evleri'nin tarihi dokusu ve Caverna Lounge'un zarif ambiyansında unutulmaz bir kutlamayla karşılamaya davet ediyoruz. 🎄

31 Aralık 2026 gecesine özel hazırladığımız yılbaşı gala programımızın yanı sıra, yeni yıl deneyiminizi keyifli bir Kapadokya tatiliyle birleştirebileceğiniz konaklama paketlerimiz de bulunmaktadır.

*Yılbaşı Paket Alternatiflerimiz*
• Yılbaşı Gala Programı
• 1 Gecelik Konaklamalı Yılbaşı Paketi
• 2 Gecelik Konaklamalı Yılbaşı Paketi

Program detaylarımızı, paket içeriklerimizi, masa kategorilerimizi ve güncel erken rezervasyon avantajlarımızı aşağıdaki bağlantı üzerinden inceleyebilirsiniz.

🎉 2027 Yılbaşı Programı & Konaklama Paketleri
https://publuu.com/flip-book/877949/2713095

Rezervasyon talebiniz için kişi sayınızı, tercih ettiğiniz paket alternatifini ve varsa masa kategorisi tercihinizi bizimle paylaşmanızı rica ederiz.

2027 yılının ilk anlarını sizlerle paylaşmaktan büyük mutluluk duyarız. ✨`,
  },
  {
    name: '08 · Caverna Restaurant & Lounge', slug: 'restoran', auto: null,
    body:
`Merhaba,

Caverna Restaurant & Lounge'a göstermiş olduğunuz ilgi için teşekkür ederiz.

Kapadokya'nın tarihi dokusu ve eşsiz atmosferinde, özenle hazırlanan lezzetlerimizle sizlere keyifli bir gastronomi deneyimi sunmaktan mutluluk duyarız.

Restoran rezervasyonları, güncel menü ve fiyat bilgileri, özel gün kutlamaları, romantik akşam yemekleri ve yemek organizasyonlarına ilişkin talepleriniz için restoran ekibimizle doğrudan iletişime geçebilirsiniz.

*Caverna Restaurant & Lounge*
📞 Telefon: +90 546 589 69 01
💬 WhatsApp: https://wa.me/905465896901

Restoran ekibimiz, rezervasyon işlemleriniz ve özel talepleriniz konusunda sizlere memnuniyetle yardımcı olacaktır.

Sizleri Caverna Restaurant & Lounge'da ağırlamaktan mutluluk duyarız.`,
  },
  {
    name: '09 · Konum ve ulaşım bilgileri', slug: 'konum', auto: null,
    body:
`Yunak Evleri Cappadocia, Kapadokya'nın tarihi dokusu ve doğal güzellikleriyle öne çıkan Ürgüp bölgesinde yer almaktadır.

Otelimize kolaylıkla ulaşabilmeniz için konum bilgilerimizi aşağıda sizlerle paylaşıyoruz.

📍 Yunak Evleri Cappadocia – Ürgüp, Nevşehir
https://www.google.com/maps/search/?api=1&query=Yunak+Evleri+Cappadocia

Özel aracınızla seyahat etmeniz halinde otelimizin ücretsiz otopark hizmetinden yararlanabilirsiniz.

Nevşehir Kapadokya ve Kayseri Erkilet havalimanlarından ulaşım sağlayacak misafirlerimiz için ücretli özel transfer ve paylaşımlı shuttle hizmetlerimiz bulunmaktadır.

Keyifli bir yolculuk diler, sizleri Yunak Evleri'nde ağırlamaktan mutluluk duyarız.`,
  },
  {
    name: '10 · Transfer, balon ve Kapadokya deneyimleri', slug: 'aktiviteler', auto: null,
    body:
`Kapadokya konaklamanızı bölgenin eşsiz deneyimleriyle zenginleştirmeniz için sizlere yardımcı olmaktan mutluluk duyarız.

Konaklamanız öncesinde veya konaklamanız süresince aşağıdaki hizmetlere ilişkin taleplerinizi bizimle paylaşabilirsiniz.

🚐 Havalimanı transferleri
🎈 Sıcak hava balonu uçuşları
🗺️ Kapadokya bölge turları
🧭 Özel rehberli turlar
🏍️ ATV ve Jeep Safari
🐎 At binme deneyimleri
🚁 Gyrocopter uçuşları

Transfer talepleriniz için uçuş tarihinizi, havalimanı ve uçuş bilgilerinizi, diğer aktivite talepleriniz için ise tercih ettiğiniz tarihi ve kişi sayınızı paylaşmanızı rica ederiz.

Ekibimiz, talepleriniz doğrultusunda güncel müsaitlik ve fiyat bilgileri konusunda sizlere yardımcı olacaktır.

Kapadokya'da unutulmaz deneyimler yaşamanızı dileriz.`,
  },
  {
    name: '11 · Seyahat acenteleri ve iş birliği talepleri', slug: 'acente', auto: null,
    body:
`Merhaba,

Yunak Evleri Cappadocia'ya göstermiş olduğunuz ilgi ve iş birliği talebiniz için teşekkür ederiz.

Seyahat acentelerine yönelik münferit rezervasyonlar, grup ve seri konaklama talepleri, fiyat anlaşmaları ve diğer iş birliği fırsatlarına ilişkin taleplerinizi doğrudan Rezervasyon & Satış Ofisimize iletebilirsiniz.

✉️ yunak@yunak.com

Acente bilgilerinizle birlikte konaklama tarihlerini, oda sayısını, pansiyon tercihinizi ve varsa özel taleplerinizi e-posta üzerinden paylaşmanızı rica ederiz.

Ekibimiz, talebinizi değerlendirerek müsaitlik durumumuz ve acentenize özel fiyat alternatiflerimiz hakkında en kısa sürede dönüş sağlayacaktır.

Başarılı ve sürdürülebilir iş birlikleri geliştirmek dileğiyle, iyi çalışmalar dileriz.`,
  },
  {
    name: '12 · Kurumsal toplantılar, düğün ve özel organizasyonlar', slug: 'organizasyon', auto: null,
    body:
`Merhaba,

Planladığınız organizasyon için Yunak Evleri Cappadocia'yı değerlendirdiğiniz için teşekkür ederiz.

Kapadokya'nın eşsiz atmosferinde, otelimizin tarihi mimarisi ve özgün etkinlik alanlarıyla organizasyonunuza ev sahipliği yapmaktan mutluluk duyarız.

Kurumsal toplantılar, incentive programları, gala yemekleri, düğünler, nişanlar, özel davetler ve kutlamalar için taleplerinize özel konaklama ve organizasyon alternatifleri sunabilmekteyiz.

Sizlere özel bir teklif hazırlayabilmemiz adına aşağıdaki bilgileri paylaşmanızı rica ederiz.

• Organizasyon türü
• Planlanan tarih veya tarih aralığı
• Tahmini katılımcı sayısı
• Konaklama ve oda ihtiyacı
• Toplantı veya yemek organizasyonu detayları
• Varsa özel konsept ve hizmet beklentileriniz

Taleplerinizi aşağıdaki e-posta adresimiz üzerinden satış ekibimize iletebilirsiniz.

✉️ yunak@yunak.com

Organizasyonunuzun tüm detaylarını birlikte planlamaktan ve özel anlarınıza ev sahipliği yapmaktan mutluluk duyarız.`,
  },
  {
    name: '13 · Resepsiyon ve mevcut konaklama talepleri', slug: 'resepsiyon', auto: null,
    body:
`Merhaba,

İletişime geçtiğiniz bu WhatsApp hattı, Yunak Evleri Cappadocia Rezervasyon & Satış Ofisi'ne aittir.

Otele giriş ve çıkış işlemleriniz, devam eden konaklamanıza ilişkin ihtiyaçlarınız, oda hizmetleri, otel içi hizmetler ve acil talepleriniz için 7/24 hizmet veren resepsiyon ekibimizle doğrudan iletişime geçebilirsiniz.

*Yunak Evleri Cappadocia – Resepsiyon*
📞 +90 384 341 69 20

Resepsiyon ekibimiz, talepleriniz doğrultusunda sizlere memnuniyetle yardımcı olacaktır.

Keyifli bir konaklama dileriz.`,
  },
  {
    name: '14 · Rezervasyon değişikliği ve iptal talepleri', slug: 'değişiklik', auto: null,
    body:
`Merhaba,

Mevcut rezervasyonunuza ilişkin değişiklik veya iptal talebinizi değerlendirebilmemiz adına aşağıdaki bilgileri bizimle paylaşmanızı rica ederiz.

• Rezervasyon sahibinin ad ve soyadı
• Rezervasyon numarası
• Mevcut konaklama tarihleri
• Değişiklik veya iptal talebinizin detayları

Talebiniz, rezervasyonunuza ait fiyat, ödeme ve iptal koşulları doğrultusunda değerlendirilerek tarafınıza bilgi verilecektir.

Rezervasyonunuzu bir seyahat acentesi veya online rezervasyon platformu aracılığıyla gerçekleştirdiyseniz değişiklik ve iptal işlemleriniz için rezervasyon yaptığınız kanal ile iletişime geçmeniz gerekebilir.

Ekibimiz, süreçle ilgili sizlere yardımcı olmaktan memnuniyet duyacaktır.`,
  },
  {
    name: '15 · Müsaitlik bulunmaması', slug: 'doluluk', auto: null,
    body:
`Yunak Evleri Cappadocia'ya göstermiş olduğunuz ilgi için teşekkür ederiz.

Ne yazık ki talep etmiş olduğunuz tarihlerde otelimizde müsaitlik bulunmamaktadır.

Seyahat tarihlerinizde esneklik olması halinde alternatif tarihler için müsaitlik durumumuzu ve konaklama seçeneklerimizi memnuniyetle değerlendirebiliriz.

Sizleri farklı bir tarihte Yunak Evleri'nde ağırlamayı çok isteriz.

İlginiz ve anlayışınız için teşekkür eder, güzel bir gün dileriz.`,
  },

  // ── Günlük iletişim için kısa yanıtlar ──
  {
    name: 'Kısa · Talebin değerlendirilmesi', slug: 'kontrol', auto: null,
    body: 'Talebiniz için teşekkür ederiz. İlgili detayları kontrol ederek en kısa sürede sizlere bilgi vereceğiz.',
  },
  {
    name: 'Kısa · Ödeme dekontunun alınması', slug: 'dekont', auto: null,
    body: 'Ödeme dekontunuz tarafımıza ulaşmıştır, teşekkür ederiz. Gerekli kontrollerin ardından rezervasyonunuza ilişkin bilgilendirme sizlerle paylaşılacaktır.',
  },
  {
    name: 'Kısa · Rezervasyon onayı', slug: 'onay', auto: null,
    body: 'Rezervasyonunuz onaylanmıştır. Konaklamanız öncesindeki tüm sorularınız ve özel talepleriniz için bizimle iletişime geçebilirsiniz. Sizleri Yunak Evleri\'nde ağırlamaktan mutluluk duyar, şimdiden keyifli bir Kapadokya seyahati dileriz.',
  },
  {
    name: 'Kısa · Teklif sonrası takip', slug: 'takip', auto: null,
    body: 'Sizlerle paylaşmış olduğumuz konaklama teklifimize ilişkin herhangi bir sorunuz veya ilave talebiniz olup olmadığını öğrenmek isteriz. Rezervasyon sürecinizde sizlere yardımcı olmaktan mutluluk duyarız.',
  },
  {
    name: 'Kısa · Görüşmenin sonlandırılması', slug: 'teşekkür', auto: null,
    body: 'Yunak Evleri Cappadocia\'ya göstermiş olduğunuz ilgi için teşekkür ederiz. Herhangi bir sorunuz veya ilave talebiniz olması halinde sizlere memnuniyetle yardımcı olabiliriz. Güzel bir gün dileriz.',
  },
];
