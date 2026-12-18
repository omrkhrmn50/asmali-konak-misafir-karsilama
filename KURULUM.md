# Asmalı Konak Cave Suites · Misafir Karşılama Sistemi

Resepsiyonun kullandığı, otele gelen misafirlere **WhatsApp üzerinden otomatik karşılama mesajı** gönderen ve
eski misafirlere **toplu davet/kampanya mesajı** atabilen panel. Mesajlar, sunucuya bağlanan otelin kendi
WhatsApp numarasından (WhatsApp Web oturumu) gider.

## Otel profilleri (Asmalı Konak / Yunak Evleri)

Aynı kod iki otel için kullanılır. Her sunucu kendi profilini `data\otel.txt` dosyasından okur
(tek satır: `asmali` veya `yunak`). `kurulum.bat` ilk çalıştığında sorar ve bu dosyayı yazar.
Profil; otel adını, panel simgesini, varsayılan karşılama ve kampanya şablonlarını belirler.
Şablon metinleri `server/hotels/asmali.js` ve `server/hotels/yunak.js` dosyalarındadır; profilin `seedVersion`
sayısı artırılınca sunucudaki şablon bir sonraki açılışta güncellenir. Panelden yapılan düzenlemeler bu
güncellemede üzerine yazılır, kalıcı değişiklikler profil dosyasında yapılmalıdır.

Profili elle değiştirmek: `data\otel.txt` içeriğini düzenleyip sistemi yeniden başlatın (mevcut şablon adları
eşleşmiyorsa yeni profilin şablonları eklenir, eskiler silinmez).

## Nasıl çalışır?

1. Resepsiyon panele girer, misafirin **adını, hitabını (Bey/Hanım), telefonunu ve oda numarasını** yazar.
2. "Kaydet ve WhatsApp'tan Gönder" der.
3. Sistem önce **"Hoş geldiniz Ömer Bey 🌿"** mesajını, birkaç saniye sonra konaklama bilgilendirmesini,
   ardından Instagram / Google yorum davetini gönderir.
4. Her gönderim panelde canlı izlenir; hata olursa (numara WhatsApp kullanmıyor vb.) görünür.

## Windows Server kurulumu (tek seferlik)

1. **Node.js LTS** kurun → https://nodejs.org (24 LTS önerilir, en az 22.13; "Windows Installer (.msi)" seçin).
2. Bu klasörü sunucuya kopyalayın, örn. `C:\Asmalı Konak Misafir Karşılama`.
3. `scripts\kurulum.bat` dosyasına çift tıklayın. Bağımlılıklar ve Chrome çekirdeği indirilir (internet gerekir).
4. `scripts\baslat.bat` ile başlatın (yönetici yetkisi ister, Evet deyin). Tarayıcıda `http://localhost:3000` açılır.
5. Varsayılan şifre **1234** ile girin. **Ayarlar → Panel Şifresi** bölümünden hemen değiştirin.
6. **Genel Bakış** sayfasındaki QR kodu, otelin WhatsApp numarasının bulunduğu telefonla okutun:
   WhatsApp → Ayarlar → Bağlı Cihazlar → Cihaz Bağla. Oturum kaydedilir; her açılışta tekrar gerekmez.

### Windows açılışında otomatik başlatma

`scripts\servis-kur.bat` dosyasına sağ tıklayıp **"Yönetici olarak çalıştır"** deyin.
Sistem bundan sonra sunucu her açıldığında arka planda otomatik başlar; log `data\sunucu.log` dosyasına yazılır.
Durdurmak için `scripts\durdur.bat`, kaldırmak için `scripts\servis-kaldir.bat`.

Arka plan görevi kuruluyken `baslat.bat` yalnızca güncelleme sonrası yeniden başlatmak için gerekir;
önce eski kopyayı kendisi durdurur.

### Resepsiyon bilgisayarlarından erişim

Sistem sunucuda çalışır, resepsiyon sadece tarayıcıdan bağlanır. Kurulum gerekmez.

1. **Sunucuda (bir kez):** `scripts\sunucu-ag-izni.bat` dosyasına sağ tıklayıp **Yönetici olarak çalıştır** deyin.
   Güvenlik duvarında 3000 portunu açar ve sunucunun IP adresini ekrana yazar (örn. `192.168.2.50`).
2. **Resepsiyon PC'sinde (bir kez):** `scripts\resepsiyon-kisayol.bat` dosyasını çalıştırın, sunucu IP'sini yazın.
   Masaüstüne **"Misafir Karşılama"** kısayolu oluşur ve panel açılır. Ya da tarayıcıya elle `http://SUNUCU-IP:3000` yazıp yer imlerine ekleyin.
3. Panel şifresiyle giriş yapın. Oturum 30 gün hatırlanır.

Birden fazla resepsiyon bilgisayarı aynı anda bağlanabilir; hepsi aynı listeyi ve WhatsApp bağlantısını görür.
Sunucunun IP adresinin değişmemesi için ağ yöneticisinden sunucuya **sabit IP** tanımlatın.

**Resepsiyon farklı bir alt ağdaysa** (örn. resepsiyon 192.168.1.x, sunucu 192.168.2.x): router'da iki ağ arası
izin verilmiş olmalı. Sunucuda Tailscale gibi bir VPN varsa ve aynı adres aralığını kullanıyorsa, sunucuda
yönetici cmd'de yerel ağa dar rota ekleyin (bu kurulumda uygulandı):

```
route -p add 192.168.1.0 mask 255.255.255.128 192.168.2.1
route -p add 192.168.1.128 mask 255.255.255.128 192.168.2.1
```

## Günlük kullanım

| Sayfa | Ne yapar |
|---|---|
| Genel Bakış | WhatsApp bağlantı durumu, QR, günlük sayılar, son misafirler |
| Yeni Misafir | Misafir bilgisi + canlı mesaj önizlemesi + gönder |
| Misafirler | Tüm kayıtlar, arama, yeniden gönder, sil |
| Toplu Gönderim | Eski misafirlere davet/kampanya mesajı: liste yapıştır, zamanla, ilerlemeyi izle |
| Mesaj Şablonları | Adım adım mesajlar, değişkenler, test gönderimi |
| Gönderim Geçmişi | Tüm mesajların durumu ve hataları |
| Ayarlar | Otel adı, bekleme süreleri, toplu gönderim limitleri, engel listesi, şifre, WhatsApp hesabını ayırma |

### Toplu gönderim (yılbaşı daveti vb.)

1. **Mesaj Şablonları** sayfasında "Toplu gönderim" türünde bir şablon hazırlayın (hazır "Yılbaşı Daveti" şablonu gelir, metnini düzenleyin).
2. **Toplu Gönderim → Yeni Kampanya**: Excel'de isim ve telefon sütunlarını seçip kopyalayın, alıcı listesi kutusuna yapıştırın.
   Satır biçimi serbesttir: `Ömer Kahraman  0532 123 45 67  Bey`. Sistem telefonu ve hitabı kendisi bulur.
3. **Listeyi Çözümle** ile kontrol edin: geçersiz numaralar, tekrarlar ve "İPTAL" demiş numaralar atlanır.
4. **Kampanyayı başlat**. Mesajlar Ayarlar'daki limitlere göre dağıtılır (varsayılan: 45 sn aralık, günde 150, 10:00–20:00).
   Yeni misafir karşılama mesajları her zaman kampanyadan önceliklidir.
5. Kampanya istenildiği an duraklatılır, devam ettirilir veya iptal edilir.

**Neden yavaş gönderiyor?** WhatsApp, kısa sürede çok sayıda kişiye mesaj atan numaraları spam sayıp **kalıcı olarak kapatabilir**.
300 kişilik bir liste 2 günde biter; bu kasıtlıdır. Mesajlara "İPTAL yazarak çıkabilirsiniz" notu eklemek ve
yalnızca daha önce otelde konaklamış, numarası bilinen kişilere göndermek şikâyet riskini azaltır.
"İPTAL" yazan misafir otomatik olarak engel listesine alınır ve bir daha kampanya mesajı almaz.

### Hızlı yanıtlar ve otomatik yanıt (Rezervasyon & Satış hattı)

**Hızlı Yanıtlar** sayfasında otelin hazır yanıt şablonları listelenir (Yunak Evleri'nde 15 konu + 5 kısa yanıt:
konaklama/fiyat talebi, otel tanıtımı, teklif, rezervasyon ve ödeme, yılbaşı programı, Caverna Restaurant, konum,
transfer/balon, acente, organizasyon, resepsiyon yönlendirme, değişiklik/iptal, doluluk; dekont alındı, onay, takip, teşekkür…).

- Soldan konuyu seçin, sağda WhatsApp görünümünde önizleyin.
- **Metni kopyala** → WhatsApp'ta yapıştırın, ya da numarayı yazıp **WhatsApp'tan gönder** → panel sizin yerinize gönderir.
- Metinleri **Mesaj Şablonları** sayfasından ("Hızlı yanıt" türü) düzenleyebilir, yenilerini ekleyebilirsiniz.

**Otomatik yanıt** (Ayarlar → Otomatik Yanıt, varsayılan **kapalı**): açıldığında bu hatta yazan yeni kişilere ilk mesajlarında
mesai içinde (09–18) "Otomatik karşılama mesajı", mesai dışında "Mesai dışı otomatik yanıt" şablonu gönderilir.
Yalnızca bize **ilk kez yazan** kişilere gider: daha önce yazıştığımız (panelden, telefondan, karşılama veya kampanya;
WhatsApp'taki eski sohbet geçmişi dahil) ve kayıtlı misafirlere hiçbir zaman otomatik yanıt gitmez; "İPTAL" yazanlar yine engel listesine alınır.
Açmadan önce şablonlardaki resepsiyon numarasının doğru olduğunu teyit edin.

### Yabancı misafirler (ülke kodları)

Telefon alanının yanında **ülke seçimi** vardır (varsayılan Türkiye). Yabancı misafir için ülkeyi seçip yerel numarayı
yazın (örn. Almanya + `0151 2345678` → +49 151 2345678; baştaki 0 otomatik atılır) ya da ülke seçmeden numarayı
`+49 151 2345678` / `0049 151…` biçiminde yazın. Aynı seçim toplu gönderimde ("ülke kodu yazılmamış numaralar için"),
hızlı yanıt gönderiminde ve engel listesinde de vardır; listede `+` ile yazılmış numaralar kendi ülke koduyla alınır.

### Şablon değişkenleri

`{{ad}}` `{{soyad}}` `{{adsoyad}}` `{{hitap}}` `{{hitapli}}` `{{oda}}` `{{otel}}` `{{giris}}` `{{cikis}}` `{{tarih}}`

`{{hitapli}}`: hitap varsa "Ömer Bey", yoksa "Ömer Kahraman" (toplu gönderimde hitabı bilinmeyen kişiler için).
Örnek: `Hoş geldiniz {{ad}} {{hitap}} 🌿` → *Hoş geldiniz Ömer Bey 🌿*

## Rezervasyon & Satış modülü

Panel, resepsiyon karşılamasının yanında satış ofisinin WhatsApp üzerinden yürüttüğü tüm süreci kapsar. Menü gruplara ayrıldı:
**Satış** (Gelen Kutusu, Talepler, Takvim, Rezervasyonlar), **Misafir Karşılama**, **Mesajlar**, **Yönetim** (Ayarlar, Odalar & Fiyatlar, Raporlar).

### Kullanıcılar ve yetkiler
- İlk girişte kullanıcı adı boş bırakılırsa **admin** sayılır; şifre eski panel şifresidir. Ayarlar → Kullanıcılar'dan ekip hesapları açın.
- **Yönetici**: her şey. **Satış**: gelen kutusu, talepler, rezervasyonlar, takvim, mesajlar; ayar ve kullanıcı yönetemez.
  **Resepsiyon**: misafir karşılama, sohbet yanıtlama, takvim/rezervasyon görüntüleme; talep, teklif, kampanya ve oda düzenleyemez.
- Herkes kendi şifresini Ayarlar → Şifrem'den değiştirir. Talep/rezervasyon kayıtlarında kimin açtığı tutulur (raporlarda kullanıcı performansı).

### Gelen Kutusu
- Hatta yazan herkes solda listelenir (okunmamış sayısı, son mesaj). Telefondan yazılan yanıtlar da "Telefondan" etiketiyle görünür.
- Sağda sohbet: mesaj yazın, **Enter** gönderir. **/** yazınca hazır yanıtlar filtrelenir (ör. `/teklif`), ⚡ düğmesi de listeyi açar.
- Fotoğraf, belge ve sesli mesajlar indirilir ve sohbette açılır (`data\media`).
- **Geçmiş**: WhatsApp'tan son 60 mesajı çeker. **WhatsApp'tan eşitle**: son sohbetleri listeye alır (bağlanınca ilk kez otomatik yapılır).
- **Talep oluştur**: sohbetten tek tıkla talep kartı açar. **Kapat**: sohbeti listeden kaldırır; misafir tekrar yazarsa yeniden açılır.

### Talepler (satış hattı)
- Aşamalar: **Yeni talep → Teklif verildi → Ödeme bekleniyor → Onaylandı / Kaybedildi**. Pano görünümünde kartı sürükleyerek aşama değiştirin.
- Talep kartı: tarihler, kişi/çocuk, oda sayısı, oda kategorisi, kaynak, teklif tutarı, takip hatırlatması, not. Gecikmiş takipler kırmızı görünür ve menüde sayılır.
- **Teklif**: otelin "teklif" hızlı yanıtındaki `• Giriş tarihi:` gibi satırlar talep bilgileriyle doldurulur. Oda tipi + tarih seçiliyse tutar fiyat listesinden,
  gecelik fiyat yazarsanız ondan hesaplanır. Metni düzenleyip **WhatsApp'tan gönder** deyince sohbete gider ve aşama "Teklif verildi" olur.
- **Onaylandı** aşamasında **Rezervasyona çevir** ile kayıt açılır; PMS onay numarasını da yazabilirsiniz.

### Odalar & Fiyatlar, Takvim, Rezervasyonlar
- Odalar & Fiyatlar: oda tipi, **adet**, kapasite, **taban gecelik fiyat** ve dönem fiyatları (yılbaşı, yaz…). Yunak'ta 6 oda tipi hazır gelir; adetleri ve fiyatları girin.
- Takvim: ay bazında her oda tipi için boş oda ve gecelik fiyat; dolu günler kırmızı. Hücreye tıklayınca o tarih/oda tipiyle rezervasyon formu açılır.
  Altta bugünün giriş/çıkış listesi; girişlerde **Karşılama** düğmesi misafiri kaydedip karşılama mesajlarını gönderir.
- Rezervasyonlar: yaklaşan / oteldekiler / geçmiş / iptal; kapasite aşılırsa uyarır (isterseniz yine de kaydedersiniz).
- PMS otelde kalır: bu panel satış/iletişim tarafını yönetir; onaylananlar PMS'e elle işlenir, PMS numarası panele yazılır.

### Elektraweb PMS entegrasyonu
Ayarlar → **Elektraweb PMS** kartı (yalnızca yönetici). Gerekli bilgiler: Elektraweb **Booking API** için *hotel-id*, *kullanıcı kodu* ve *şifre*
(ya da API anahtarı); bunları Elektraweb destek hattından veya bayinizden "Booking API / B2B erişimi" diyerek isteyin.
1. Bilgileri girip **Kaydet**, sonra **Bağlantıyı test et** (giriş ve oda tipleri listelenir).
2. **Oda tiplerini içe aktar**: PMS'teki oda tipleri yerel tiplerle ad üzerinden eşlenir, olmayanlar eklenir (adet 1 gelir; Odalar & Fiyatlar'dan düzeltin).
3. **Entegrasyonu etkinleştir**: takvimde eşlenmiş oda tipleri için boş oda ve gecelik fiyat canlı olarak PMS'ten gelir (mavi nokta), satışa kapalı günler ✕.
4. **Rezervasyonları eşitle**: PMS'teki rezervasyonlar (son 7 gün + 400 gün ileri) Rezervasyonlar listesine "pms" kaynaklı olarak işlenir; otomatik eşitleme 30 dakikada birdir.
   Böylece giriş günü listesi ve "Karşılama" düğmesi PMS rezervasyonları için de çalışır.
Panelden PMS'e rezervasyon **yazılmaz**: onaylanan talep PMS'e elle girilir, PMS rezervasyon numarası eşitlemeyle panele gelir.
Teknik: `server/elektraweb.js`, belge https://agency.docs.bookingapi.elektraweb.com/ (login → JWT günde bir; hotel-definitions, availability, agency/reservation/list).

### Gruplar (Yılbaşı, düğün, etkinlik…)
- **Gruplar** sayfasından grup açın: ad, renk, tür, etkinlik tarihi ve **anahtar kelimeler** (ör. `yılbaşı, yeni yıl, 31 aralık, new year`).
- Gelen mesaj anahtar kelimelerden birini içerirse sohbet gruba **kendiliğinden** eklenir (Türkçe karakter ve büyük/küçük harf fark etmez);
  "Geçmişe uygula" son 6 ayın mesajlarını tarar.
- Gelen Kutusu'nda üstteki grup çubuğuyla filtreleyin; sohbet başlığındaki **+ Grup** ile elle ekleyin, etiketteki × ile çıkarın.
- Grup sayfası: üyeler, talep aşaması, tarihler, kişi sayısı, not; **Gruba mesaj** (Toplu Gönderim limitleriyle, İPTAL diyenler atlanır), CSV.

### MICE & Etkinlik
- **MICE & Etkinlik** sayfası: pano (sürükle-bırak), liste, aylık takvim, 14 günlük **salon planı**, **Salonlar** (kapasiteler).
- Etkinlik dosyası: müşteri, yetkili (WhatsApp sohbeti bağlanır), tarih, kişi, bütçe, kapora, opsiyon tarihi, sorumlu. Her etkinliğe otomatik sohbet grubu açılır.
  Gelen Kutusu'nda bir sohbetten **🏛️ Etkinlik** ile doğrudan dosya açılır.
- **Program / BEO**: gün-saat oturumları (toplantı, kahve molası, yemek, gala…), salon, oturma düzeni, menü, teknik ihtiyaç.
  Salon kapasitesi aşılırsa ve başka etkinlikle aynı salonda saat çakışırsa uyarır.
- **Konaklama**: oda bloğu (oda tipi, tarih, adet, fiyat, pansiyon). Opsiyon/Kesin bloklar Takvim'deki boş odalardan düşülür.
- **Bütçe & Teklif**: kalemler + konaklama, kişi başı maliyet; **📄 Teklif** ve **🧾 BEO föyü** yazdırılır / PDF kaydedilir; teklif özeti WhatsApp'tan gönderilir.
- **Görevler**: etkinlik **Kesin** olunca Satış, Ön Büro, Mutfak, Banket, Teknik, Muhasebe için standart görevler tarihleriyle eklenir; gecikenler kırmızı.

### Raporlar
Dönem seçin (bu ay, son 30/90 gün, yıl, özel): yeni talep, teklif, onay, kayıp, dönüşüm, onaylı tutar; yeni sohbet, gelen/giden mesaj,
**ilk yanıt süresi**; rezervasyon sayısı/tutarı, oda tipine göre dağılım, 30 günlük doluluk; talep kaynağı, kaybedilme nedenleri, kullanıcı performansı.

### Sohbet Raporu (yanıt süresi ve sohbet sonucu)
Yönetim → **Sohbet Raporu**. Dönem, personel, sonuç ve grup filtresi; **🖨️ Yazdır / PDF** (A4 yatay) ve **Excel (CSV)** çıktısı.

**Yapay zekâ analizi (önerilir):** Ayarlar → **Yapay Zekâ** kartında API anahtarını girip anahtarı açın. İki hizmet desteklenir, anahtardan otomatik anlaşılır: Anthropic Claude (`sk-ant-…`, platform.claude.com) veya EVREN LLM yurt içi (`evren_llm_…`; EVREN sitesinde kullanım şartları bir kez onaylanmalı, varsayılan model GLM 5.3). Claude her sohbeti okuyup sohbetin bitip bitmediğini, müşterinin hangi mesajlarının gerçekten yanıt beklediğini ("tamamdır", teşekkür, bilgi verme yanıt beklemez), sonucu, konuyu, memnuniyeti ve kısa özeti çıkarır. Sohbet 10 dk sessiz kalınca otomatik analiz edilir; raporda **Bu dönemi analiz et** düğmesi geçmiş sohbetleri işler. Raporda *YZ* etiketli sonuçlar yapay zekâdan gelir; elle seçilen sonuç ve bağlı rezervasyon/MICE her zaman önceliklidir. Telefon numarası Anthropic'e gönderilmez.
- **Yanıt hızı**: ortalama ve medyan ilk yanıt, mesai içi ilk yanıt (mesai dışı bekleme sayılmaz), 15 dk / 1 saat içinde yanıt oranı,
  yanıt bekleyen sohbetler, ilk yanıt süresi dağılımı, saatlere göre gelen talep ve yanıt hızı. Otomatik yanıt, karşılama ve toplu mesaj yanıt sayılmaz.
- **Sonuç**: her sohbet *Satış yapıldı · Teklif/görüşme sürüyor · Yeni/devam ediyor · Satış olmadı · Boş sohbet · Satış dışı* olarak sınıflanır;
  satış sayısı ve cirosu, dönüşüm oranı, kazanma oranı, boş sohbet oranı, satış olmama nedenleri.
- Sonuç **otomatik** belirlenir (bağlı rezervasyon → satış; MICE Kesin/Gerçekleşti → satış; talep Onaylı/Kayıp/Teklif; hiçbiri yoksa ve 7 gündür hareket yoksa → boş sohbet).
  Personel isterse Gelen Kutusu'nda sohbet başlığındaki sonuç etiketine ya da rapordaki etikete tıklayıp **elle** seçer (satışta tutar, kayıpta neden girilir).
- **Personel performansı**: sohbet, yanıt sayısı, ortalama/medyan yanıt, satış/kayıp/boş, dönüşüm, ciro. Panelden yazılan her mesajın kimin yazdığı bu sürümden itibaren kaydedilir;
  telefondaki WhatsApp'tan yazılanlar "Telefon (WhatsApp)" olarak görünür.

## Paneli masaüstü uygulaması olarak kurma (PWA)

Sunucu ilk açılışta kendi güvenlik sertifikasını üretir (`data\https`, OpenSSL: Git for Windows ile gelir) ve **3443** portunda
güvenli adres (HTTPS) açar; güvenlik duvarı kuralını da kendisi ekler. Panel `http://…:3000` adresinden açıldığında sol menünün
altında **"💻 Masaüstü uygulaması"** düğmesi görünür.

Her bilgisayarda bir kez:
1. Panelde **💻 Masaüstü uygulaması** → **masaustu-kur.bat** indir → çift tıkla → "Evet" (yönetici izni). Sertifika bilgisayara eklenir,
   panel güvenli adreste (`https://<sunucu-ip>:3443`) açılır.
2. Edge: adres çubuğundaki **Uygulamayı yükle** simgesi ya da ⋯ → Uygulamalar → *Bu siteyi uygulama olarak yükle*.
   Chrome: ⋮ → *Kaydet ve paylaş* → *Sayfayı uygulama olarak yükle*.
3. Masaüstünde ve Başlat menüsünde otel logolu panel simgesi oluşur; ayrı pencerede açılır.

Telefon: Android Chrome ⋮ → *Ana ekrana ekle*; iPhone Safari Paylaş → *Ana Ekrana Ekle* (sertifika gerekmez).
Kurulum sayfası doğrudan da açılabilir: `http://<sunucu-ip>:3000/kurulum`. HTTPS'i kapatmak için ortam değişkeni `HTTPS=0`.

## GitHub'dan kurulum ve otomatik güncelleme (önerilen)

Proje özel bir GitHub deposunda tutulur: `github.com/omrkhrmn50/asmali-konak-misafir-karsilama`.
Sunucu bu depodan kurulur ve her 10 dakikada bir yeni sürüm var mı diye bakar; varsa kendiliğinden indirip yeniden başlar.

### 1. GitHub erişim anahtarı (bir kez)

Depo özel olduğu için sunucuya salt okunur bir anahtar gerekir:

1. GitHub → sağ üst profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. Token name: `asmali-sunucu` · Expiration: 1 yıl · Repository access: **Only select repositories** → `asmali-konak-misafir-karsilama`
3. Permissions → Repository permissions → **Contents: Read-only** · Generate token
4. Görünen `github_pat_...` değerini kopyalayın; sayfadan çıkınca bir daha gösterilmez.

### 2. Sunucuda ilk kurulum (bir kez)

1. **Git for Windows** kurun → https://git-scm.com/download/win (varsayılan ayarlar).
2. Eski kurulum çalışıyorsa durdurun: eski klasördeki `scripts\durdur.bat`.
3. PowerShell'i **yönetici olarak** açıp aşağıdaki satırları **tek tek** yapıştırın. Anahtarı sorar, projeyi `C:\AsmaliKonak`
   içine indirir (Yunak Evleri sunucusunda klasör adını `C:\YunakEvleri` yapabilirsiniz, scriptler klasör adından bağımsızdır).
   Eski PowerShell çok satırlı yapıştırmayı ters sıraya sokabilir, bu yüzden satır satır girin:

```powershell
$t = Read-Host "GitHub anahtari (github_pat_...)"
git clone "https://x-access-token:$t@github.com/omrkhrmn50/asmali-konak-misafir-karsilama.git" C:\AsmaliKonak
New-Item -ItemType Directory -Force C:\AsmaliKonak\data | Out-Null
Set-Content -Path C:\AsmaliKonak\data\github-token.txt -Value $t -NoNewline
```

4. Eski kurulumun `data` klasörünü (veritabanı + WhatsApp oturumu) yeni klasöre taşıyın:
   eski `...\data\konak.db` ve `...\data\session` → `C:\AsmaliKonak\data\` (token dosyasını silmeyin).
5. `C:\AsmaliKonak\scripts\kurulum.bat` → otel profilini sorar (1 Asmalı Konak / 2 Yunak Evleri), paketler kurulur.
6. `scripts\servis-kur.bat` (yönetici) → Windows açılışında otomatik başlar.
7. `scripts\otomatik-guncelle-kur.bat` (yönetici) → 10 dakikada bir GitHub kontrolü.
8. `scripts\sunucu-ag-izni.bat` (yönetici) → resepsiyon erişimi. Resepsiyon kısayolu değişmez.

Eski klasörü birkaç gün saklayıp sonra silebilirsiniz.

### Otel profilleri (Asmalı Konak / Yunak Evleri)

Aynı kod iki otel için kullanılır. Her sunucu kendi profilini `data\otel.txt` dosyasından okur
(tek satır: `asmali` veya `yunak`). `kurulum.bat` ilk çalıştığında sorar ve bu dosyayı yazar.
Profil; otel adını, panel simgesini, varsayılan karşılama ve kampanya şablonlarını belirler.
Şablon metinleri `server/hotels/asmali.js` ve `server/hotels/yunak.js` dosyalarındadır; profilin `seedVersion`
sayısı artırılınca sunucudaki şablon bir sonraki açılışta güncellenir. Panelden yapılan düzenlemeler bu
güncellemede üzerine yazılır, kalıcı değişiklikler profil dosyasında yapılmalıdır.

Profili elle değiştirmek: `data\otel.txt` içeriğini düzenleyip sistemi yeniden başlatın (mevcut şablon adları
eşleşmiyorsa yeni profilin şablonları eklenir, eskiler silinmez).

## Nasıl çalışır?

- `scripts\guncelle.bat`: GitHub'daki son sürümü kontrol eder, fark varsa indirir, paket listesi değiştiyse `npm install`
  çalıştırır ve sunucuyu yeniden başlatır (arka plan görevi 5 saniye içinde yeni sürümle açar). Elle de çalıştırılabilir.
- Kayıtlar `data\guncelleme.log` dosyasında.
- `data` klasörü güncellemeden etkilenmez. Sunucuda dosyaları elle düzenlemeyin; bir sonraki güncellemede üzerine yazılır.
  Değişiklikler her zaman Mac'te yapılıp GitHub'a gönderilir.
- Otomatik güncellemeyi kapatmak için `scripts\otomatik-guncelle-kaldir.bat`.

## Elle güncelleme (GitHub kullanılmıyorsa)

`server`, `public` ve `scripts` klasörlerini sunucuya üzerine yazarak kopyalayın, `data`
klasörüne dokunmayın. Sonra `scripts\baslat.bat` çalıştırın. Şablon ve ayar güncellemeleri ilk açılışta otomatik uygulanır.

## Mail gönderimi (Microsoft 365 / Graph)

Panel yalnızca **mail gönderir** (haftalık satış raporu vb.); posta kutusunu okumaz. Microsoft 365'te SMTP ile oturum açma kapalı olduğu için gönderim **Microsoft Graph** üzerinden, bu projeye ait bir uygulama kaydı ve **sertifika** ile yapılır (parola kullanılmaz).

**Gönderen kutusu:** `.env` dosyasındaki `MAIL_FROM` (ör. `helpdesk@pienti.com`). Her mailde "Yanıtla" adresi `MAIL_REPLY_TO` olur; bu boşsa panel mail göndermez.

### 1) Sertifikayı üret (panelin çalıştığı sunucuda)
`scripts\mail-sertifika.bat` dosyasını çalıştırın. Betik:
- `data\mail\mail-key.pem` — **özel anahtar**. Bu makinede kalır; kopyalanmaz, kimseye gönderilmez, git'e girmez.
- `data\mail\mail-cert.cer` — **açık sertifika**. Azure'a yalnızca bu dosya yüklenir.
- Ekranda **parmak izini** (thumbprint) gösterir ve `.env` dosyasına `AZURE_CERT_KEY` ile `AZURE_CERT_THUMBPRINT` satırlarını ekler.

Sertifika 2 yıl geçerlidir. Yenilemek için: `node scripts\mail-sertifika.mjs --yenile` (sonra yeni .cer dosyasını Azure'a yükleyin).

### 2) Azure'da uygulama kaydı (yönetici yapar)
**Helpdesk'in uygulama kaydını ve sertifikasını kullanmayın;** bu panel için ayrı bir kayıt açın.
1. Azure portal → **Microsoft Entra ID → Uygulama kayıtları → Yeni kayıt** (ad: ör. "Yunak Misafir Paneli – Mail"). Yönlendirme adresi gerekmez.
2. **API izinleri → İzin ekle → Microsoft Graph → Uygulama izinleri → `Mail.Send`**. Başka izin eklemeyin. Ardından **"… için yönetici onayı ver"**.
3. **Sertifikalar ve gizli diziler → Sertifikalar → Sertifika yükle** → `data\mail\mail-cert.cer`. Görünen parmak izi betiğin verdiğiyle aynı olmalı.
4. Genel bakış sayfasından **Dizin (kiracı) kimliği** ve **Uygulama (istemci) kimliği** değerlerini alın.

### 3) Kaydı tek posta kutusuyla sınırla (Exchange Online PowerShell)
`Mail.Send` uygulama izni tek başına kiracıdaki tüm kutular adına göndermeye izin verir; bunu yalnızca gönderen kutuyla sınırlayın:
```powershell
Connect-ExchangeOnline
# Gönderen kutuyu içeren posta etkin güvenlik grubu (yoksa oluşturun)
New-DistributionGroup -Name "Panel Mail Gonderen" -Type Security -Members helpdesk@pienti.com
New-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -PolicyScopeGroupId "Panel Mail Gonderen" -AccessRight RestrictAccess -Description "Misafir paneli yalnizca bu kutudan gonderir"
# Doğrulama: ilki Granted, başka bir kutu Denied olmalı
Test-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -Identity helpdesk@pienti.com
Test-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -Identity baska.kutu@yunak.com
```
Politikanın etkinleşmesi 30 dakika–birkaç saat sürebilir.

### 4) Kimlikleri panele gir
Panele admin olarak girin: **Ayarlar → Haftalık rapor e-postası → Microsoft 365 ile gönderim**. Şu dört alanı doldurup **Kaydet**'e basın:
- **Dizin (kiracı) kimliği**
- **Uygulama (istemci) kimliği**
- **Gönderen kutu:** `helpdesk@pienti.com`
- **"Yanıtla" adresi:** `helpdesk@pienti.com`

Bu dört alan parola değildir. Sertifikanın parmak izi ve anahtar yolu `.env` dosyasında kalır; bunları 1. adımdaki betik yazar.

İsterseniz aynı değerleri `.env` dosyasına `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `MAIL_FROM` ve `MAIL_REPLY_TO` adıyla da yazabilirsiniz. `.env` dosyasındaki değer, paneldekinin önüne geçer; o durumda paneldeki alan kilitli görünür.

### 5) Deneme
`scripts\mail-test.bat adres@ornek.com` — yalnızca bu adrese kısa bir deneme maili gönderir. Hata mesajları:
- **403**: yönetici onayı verilmemiş ya da Exchange erişim politikası bu kutuya izin vermiyor.
- **401 / AADSTS700027**: sertifika Azure'a yüklenmemiş ya da parmak izi uyuşmuyor.
- **404**: `MAIL_FROM` kutusu bulunamadı.

Kurulum tamamlanınca kartta **"Hazır · Gönderen: …"** yazar, SMTP alanları gizlenir. Panelde **Deneme gönder** düğmesi de aynı denemeyi yapar.

## Sorun giderme

- **"3000 portu zaten kullanımda" / EADDRINUSE**: Sistem zaten başka bir pencerede ya da arka plan görevinde çalışıyor.
  `scripts\durdur.bat` ile durdurup tekrar başlatın. Yeni `baslat.bat` bunu kendiliğinden yapar.
- **"Could not find Chrome" / "WhatsApp başlatılamadı"**: Sistem sırasıyla şunları dener: `CHROME_PATH`,
  puppeteer'ın indirdiği Chrome, sunucuda kurulu Google Chrome, Microsoft Edge. Windows Server'da Edge her zaman
  kurulu olduğundan normalde kendiliğinden çalışır. Yine de hata alırsanız `scripts\chrome-kur.bat` ile Chrome
  çekirdeğini indirin ya da `scripts\baslat.bat` içindeki `CHROME_PATH` satırının başındaki `rem`'i kaldırıp
  tarayıcı yolunu elle verin. Hangi tarayıcının kullanıldığı başlangıçta konsola yazılır.
- **"Bu numara WhatsApp kullanmıyor"**: Numara yanlış yazılmış veya WhatsApp'ı yok. Düzeltip yeniden gönderin.
- **Bağlantı kesildi**: Telefonun internete bağlı olduğundan ve WhatsApp'ta "Bağlı Cihazlar" altında sunucunun
  hâlâ göründüğünden emin olun. Sistem kendiliğinden yeniden bağlanır.
- **Sıfırdan bağlamak**: Ayarlar → "Hesabı ayır", ardından yeni QR'ı okutun.
- Veriler `data\konak.db` dosyasındadır; yedek için bu dosyayı kopyalamanız yeterlidir.

## Teknik

Node.js 22+, Express, yerleşik SQLite (`node:sqlite`), whatsapp-web.js (Puppeteer/Chrome).
Port: `PORT` ortam değişkeni (varsayılan 3000).
