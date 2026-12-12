# Asmalı Konak Cave Suites · Misafir Karşılama Sistemi — Proje Geçmişi

Son güncelleme: 21 Kasım 2026

## 1. Ne yapıldı? (özet)

Otele gelen misafirlere **WhatsApp üzerinden otomatik karşılama mesajı** gönderen, eski misafirlere **toplu kampanya mesajı**
atabilen, resepsiyonun tarayıcıdan kullandığı bir panel. Otelin Windows Server'ında çalışır; mesajlar otelin kendi
WhatsApp numarasından gider. Kaynak kod özel bir GitHub deposunda; sunucu 10 dakikada bir kendini günceller.

- GitHub: https://github.com/omrkhrmn50/asmali-konak-misafir-karsilama (özel)
- Sunucu: 192.168.2.50, klasör `C:\AsmaliKonak`, panel `http://192.168.2.50:3000`
- Panel şifresi: başlangıçta 1234 (Ayarlar'dan değiştirilmeli)

## 2. Sistem nasıl çalışır?

1. Resepsiyon panele misafirin adını, hitabını (Bey/Hanım), telefonunu ve oda numarasını girer.
2. "Kaydet ve WhatsApp'tan Gönder" der.
3. Sırayla üç mesaj gider:
   - "Hoş geldiniz Ömer Bey 🌿" (hemen)
   - Konaklama bilgilendirmesi: kahvaltı/havuz saatleri, oda bakımı, oda servisi, Wi-Fi, Kapadokya aktiviteleri (5 sn sonra)
   - Instagram takip + Google yorum daveti (6 sn sonra)
4. Her gönderim panelde canlı izlenir; hatalı numaralar görünür, tek tıkla yeniden gönderilir.

## 3. Teknik yapı

- Node.js 22+ · Express · yerleşik SQLite (`node:sqlite`) · whatsapp-web.js (Puppeteer/Chrome)
- `server/`: `index.js` (API), `db.js` (şema, ayarlar, şablonlar, göç), `queue.js` (gönderim kuyruğu), `whatsapp.js` (WhatsApp motoru), `phone.js`
- `public/`: tek sayfalık panel (vanilla JS, Apple tarzı arayüz, açık/koyu tema)
- `scripts/`: Windows kurulum/çalıştırma/güncelleme bat dosyaları
- `data/`: veritabanı (`konak.db`), WhatsApp oturumu (`session/`), GitHub anahtarı, loglar — git dışında, güncellemeden etkilenmez

### Panel sayfaları
| Sayfa | İşlev |
|---|---|
| Genel Bakış | WhatsApp durumu / QR, günlük sayılar, son misafirler |
| Yeni Misafir | Form + canlı iPhone görünümlü önizleme + gönder |
| Misafirler | Arama, yeniden gönder, sil |
| Toplu Gönderim | Kampanya: liste yapıştır, çözümle, zamanla, ilerleme |
| Mesaj Şablonları | Adım adım mesajlar, değişkenler, test gönderimi, karşılama/kampanya türü |
| Gönderim Geçmişi | Tüm mesajlar ve durumları |
| Ayarlar | Otel adı, bekleme süreleri, kampanya limitleri, engel listesi, şifre, WhatsApp hesabını ayır |

### Şablon değişkenleri
`{{ad}}` `{{soyad}}` `{{adsoyad}}` `{{hitap}}` `{{hitapli}}` `{{oda}}` `{{otel}}` `{{giris}}` `{{cikis}}` `{{tarih}}`

## 4. Kronoloji

### 16 Kasım — Kurulum günü
- Proje sıfırdan yazıldı: backend, kuyruk, WhatsApp motoru, panel, Windows scriptleri, KURULUM.md.
- Sunucuda **"Could not find Chrome"** hatası → sistem kurulu Chrome/Edge'i otomatik bulacak hale getirildi.
- Karşılama metni otelin verdiği metinle değiştirildi; Instagram ve Google yorum bağlantıları 3. mesaj olarak eklendi; otel adı "Asmalı Konak Cave Suites" yapıldı.
- Oda bakımı satırında süpürge simgesi kaldırıldı, yerine yatak simgesi (🛏️) kondu.
- **Port 3000 dolu (EADDRINUSE)** hatası → `baslat.bat` artık yönetici yetkisi isteyip eski kopyayı ve arka plan görevini kendisi durduruyor; `durdur.bat` eklendi; sunucu port doluysa Türkçe uyarı veriyor.
- Resepsiyon erişimi: `sunucu-ag-izni.bat` (güvenlik duvarı) ve `resepsiyon-kisayol.bat` (masaüstü kısayolu) eklendi.
- Ağ sorunu çözüldü: resepsiyon 192.168.1.x, sunucu 192.168.2.x. MikroTik zaten izin veriyordu; asıl sebep sunucudaki **Tailscale**'in 192.168.1.0/24 rotasını VPN'e yönlendirmesiydi. Sunucuya iki dar kalıcı rota eklendi:
  `route -p add 192.168.1.0 mask 255.255.255.128 192.168.2.1` ve `route -p add 192.168.1.128 mask 255.255.255.128 192.168.2.1`.
  Ayrıca 3000 portu ve ping için `profile=any remoteip=any` güvenlik duvarı kuralları eklendi.
- Yönetime (Osman Bey) bilgilendirme maili ve kısa WhatsApp mesajı hazırlandı.

### 17 Kasım — Toplu gönderim ve GitHub
- **Toplu Gönderim modülü**: Excel'den yapıştırılan isim/telefon listesini çözümleme, geçersiz/tekrar/engelli numaraları ayıklama, hız sınırlı zamanlama (varsayılan 45 sn aralık, günde 150, 10:00–20:00), duraklat/devam/iptal/hatalıları yeniden dene, ilerleme çubuğu.
- Karşılama mesajları kampanyadan her zaman öncelikli.
- Misafir **"İPTAL"** yazarsa numara otomatik engel listesine alınır, bekleyen kampanya mesajları iptal edilir.
- Şablonlara tür eklendi (karşılama / toplu gönderim); `{{hitapli}}` değişkeni eklendi.
- Mac'teki proje klasörünün ilk güne döndüğü fark edildi; tüm değişiklikler yeniden yazıldı.
- Proje **git**'e alındı ve **özel GitHub deposuna** yedeklendi.
- **GitHub'dan kurulum ve otomatik güncelleme**: `guncelle.bat` (çek → gerekirse npm install → yeniden başlat), `otomatik-guncelle-kur.bat` (10 dakikada bir zamanlanmış görev), salt okunur GitHub anahtarı `data\github-token.txt`.
- Sunucu `C:\AsmaliKonak` klasörüne GitHub'dan yeniden kuruldu; eski `data` (veritabanı + WhatsApp oturumu) taşındı. Kurulum sırasında: Git PATH sorunu, kilitli oturum dosyaları (eski baslat.bat penceresi), puppeteer Chrome indirme hatası (artık atlanıyor), görev komutunda tırnak hatası (sarmalayıcı script ile çözüldü) giderildi.
- İlk oluşturulan GitHub anahtarı yanlışlıkla sohbete yapıştırıldığı için iptal edilip yenisi üretildi.
- Kampanya şablonu otelin **"Yıl sonuna özel %10 indirim"** metniyle değiştirildi ve GitHub'a gönderildi (otomatik güncellemenin ilk gerçek testi).

### 21–25 Kasım — Yunak Evleri ve QR düzeltmesi
- Proje ikinci otel için **otel profilleri** yapısına geçirildi (`server/hotels/asmali.js`, `yunak.js`; seçim `data\otel.txt`).
- Yunak Evleri sunucusuna (10.50.20.2) GitHub'dan kurulum; Yunak logosu giriş ekranı, menü ve sekme simgesine eklendi.
- "QR çıkmıyor" sorunu: WhatsApp 23 Kasım'da oturumsuz tarayıcıları yeni `/login/` sayfasına yönlendirmeye başladı; whatsapp-web.js
  düzeltme commit'ine (38eb45b) sabitlendi. Panele **Tanılama** (tarayıcı sürümü, WhatsApp Web erişimi, ekran görüntüsü),
  3 dakikada takılırsa yeniden başlatan bekçi ve şifresiz `/api/health` ucu eklendi.

### 26 Kasım — Yunak hızlı yanıtlar ve otomatik yanıt
- Yunak Rezervasyon & Satış Ofisi'nin Word belgesindeki **15 yanıt şablonu + 5 kısa yanıt** sisteme ayrı ayrı eklendi
  (`server/hotels/yunak-yanitlar.js`, şablon türü "Hızlı yanıt").
- Yeni **Hızlı Yanıtlar** sayfası: ara, önizle, metni kopyala veya numaraya tek tıkla gönder.
- **Otomatik yanıt** (Ayarlar, varsayılan kapalı): mesai içi/dışı şablonu, saat aralığı, aynı numaraya 24 saatte bir.
- Gönderim geçmişinde kaynak etiketi (Hızlı yanıt / Otomatik yanıt / Test).
- Hata düzeltmesi: "İPTAL" (Türkçe büyük İ) yanıtı önceden tanınmıyordu, artık engel listesine alınıyor.

- **Yabancı misafir desteği:** telefon alanında ülke seçimi (60+ ülke), `+49…` / `0049…` biçimleri, toplu gönderim ve
  engel listesinde varsayılan ülke kodu seçimi; geçmişte numaralar ülke koduyla biçimlenir.

### 26 Kasım (devam) — Rezervasyon & Satış modülü
- Kapsam kararı: WhatsApp gelen kutusu + talep/teklif takibi + oda/takvim/rezervasyon + raporlar/ekip; PMS otelde kalır (adı sonra bildirilecek).
- Panel çekirdeği modüllere ayrıldı (`public/core.js`, `public/modules/*`, `server/{inbox,leads,rooms,users,reports}.js`); menü gruplandı.
- **Gelen Kutusu**: gelen/giden mesajlar, telefondan yazılanlar, medya indirme, panelden yanıt, "/" hazır yanıt, geçmiş ve sohbet eşitleme, canlı güncelleme.
- **Talepler**: pano/liste, sürükle-bırak aşama, teklif metni otomatik doldurma ve gönderme, takip hatırlatması, zaman çizelgesi.
- **Odalar & Fiyatlar / Takvim / Rezervasyonlar**: adet, taban ve dönem fiyatı, müsaitlik ızgarası, kapasite kontrolü, talepten rezervasyon, giriş günü karşılama.
- **Kullanıcılar**: admin / satış / resepsiyon rolleri, kullanıcı adı ile giriş (boş = admin), sunucu tarafında yetki kontrolü.
- **Raporlar**: dönem özeti, ilk yanıt süresi, dönüşüm, doluluk, kaynak ve kullanıcı dağılımı; Genel Bakış'ta satış özeti.
- Düzeltmeler: tarih ilerletmede UTC kayması (sonsuz döngü), yabancı numara ülke kodu, "İPTAL" Türkçe İ.

- PMS: **Elektraweb**. Booking API belgeleri incelendi (login/JWT, hotel-definitions, availability, reservation list, createReservation);
  `server/elektraweb.js` ile oda tipi eşleme, canlı müsaitlik/fiyat (takvim), PMS rezervasyonlarını 30 dk'da bir eşitleme ve Ayarlar kartı eklendi.
  API erişim bilgileri (hotel-id, kullanıcı, şifre) otel tarafından Elektraweb'den alınacak; canlı test o zaman yapılacak.

### 3 Aralık — LID düzeltmesi, otomatik yanıt canlı, PWA
- Yunak'ta otomatik yanıt çalışmıyor ve "WhatsApp'tan eşitle" sohbet getirmiyordu: WhatsApp sohbetleri artık `…@lid` kimliğiyle
  iletiyor, sistem yalnızca `…@c.us` kabul ediyordu. LID → telefon çözümü eklendi; canlı testte 4/4 mesaj alındı, otomatik yanıt gitti.
- Otomatik yanıt Yunak profilinde varsayılan açık; son gelen mesaj ve karar nedeni Ayarlar'da ve `/api/health`te (numarasız) görünür.
- Panel PWA oldu: otele göre manifest ve simgeler, service worker (yalnızca HTTPS/localhost), "Uygulama olarak yükle" düğmesi.

### 7 Aralık — Gruplar, MICE, masaüstü uygulaması
- Otomatik yanıt yalnızca müşteri konuşmayı başlattığında gidiyor (telefondan/panelden bizim yazdıklarımıza ve süren sohbetlere gitmez).
- **Gruplar**: sohbetleri konuya göre toplama, anahtar kelimeyle otomatik ekleme, gruba toplu mesaj, CSV.
- **MICE & Etkinlik**: etkinlik dosyası, program/BEO, salonlar ve çakışma kontrolü, oda bloğu (müsaitliğe yansır), bütçe/teklif, departman görevleri, yazdırılabilir teklif ve BEO.
- **Masaüstü PWA**: sunucu kendi HTTPS sertifikasını üretir (3443), bilgisayarlar `masaustu-kur.bat` ile bir kez güvenir ve paneli uygulama olarak kurar.
- Not: Mac'teki ana klasörde 5 Aralık tarihli, GitHub'a gönderilmemiş görev/işlem kaydı çalışması duruyor; yeni stil dosyası paneli bozduğu için yayına alınmadı.

### 10–12 Aralık — Bildirim filtresi, WhatsApp hazır düzeltmesi, Sohbet Raporu
- İsim/profil değişikliği, güvenlik kodu, arama kaydı gibi WhatsApp bildirimleri artık mesaj sayılmıyor, otomatik yanıt tetiklemiyor.
- WhatsApp Web "ready" olayını vermediğinde panel "Doğrulanıyor"da takılıp kuyruğu göndermiyordu; bağlantı doğrudan sorgulanıp hazır işaretleniyor.
- **Sohbet Raporu**: sohbet bazında ilk/ortalama yanıt süresi (mesai içi dahil), sohbet sonucu (satış / görüşme / kayıp / boş / satış dışı; otomatik + elle),
  personel performansı, saatlik yoğunluk, yazdırma (PDF) ve CSV. Panelden gönderilen mesajlarda gönderen kullanıcı kaydediliyor.
- Klasörler taşındı: çalışma kopyaları artık `/Volumes/Adsız/01 Proje Arşivi/misafir-karsilama(-satis)`.

## 5. Sunucuda işletim

- Sistem Windows açılışında arka planda başlar (`servis-kur.bat` ile kurulu).
- Güncelleme otomatik: her 10 dk GitHub kontrolü, kayıt `data\guncelleme.log`.
- Elle güncelleme/yeniden başlatma: `scripts\guncelle.bat`, `scripts\baslat.bat`; durdurma: `scripts\durdur.bat`.
- **Sunucudaki dosyalar elle düzenlenmez** (güncellemede üzerine yazılır). Değişiklik Mac'te yapılır, GitHub'a gönderilir.
- Yedek: `data\konak.db` dosyasını kopyalamak yeterli.
- GitHub anahtarı 15 Şubat 2027'de dolar; yenisi `data\github-token.txt` içine yazılacak.

## 6. Açık / yapılacak maddeler

- Yıl sonu kampanyasının sunucuya otomatik indiği panelden doğrulanacak (Mesaj Şablonları → Yılbaşı Daveti).
- Gerçek kampanya öncesi kendi numaranıza 1 kişilik test kampanyası.
- Panel şifresini 1234'ten değiştirin.
- Wi-Fi şifresi değişirse karşılama şablonunu panelden güncelleyin.
- Eski `C:\Asmalı Konak Misafir Karşılama` klasörü birkaç gün sonra silinebilir.
