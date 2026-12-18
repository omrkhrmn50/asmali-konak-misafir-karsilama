# Haftalık rapor maili — Güçlen Bey için yapılacaklar

**Amaç:** Yunak Evleri WhatsApp paneli her Pazartesi 09:00'da haftalık satış raporunu (PDF ekli) satış ekibine e-postayla gönderecek.
- **Gönderen kutu:** `helpdesk@pienti.com`.
- **Gönderim yolu:** Microsoft Graph, sertifikayla oturum açılır (parola ya da SMTP kullanılmaz).
- **Panelin yetkisi:** yalnızca mail **gönderir**, hiçbir posta kutusunu okumaz.

**Sunucu:** Yunak paneli, `http://10.50.20.2:3000`. Panelin kurulu olduğu klasör aşağıda "proje klasörü" diye geçiyor.

> **Gizli değerler:** kiracı kimliği, uygulama kimliği, parmak izi ve anahtar dosyası sohbete, e-postaya ya da ekran görüntüsüne konmasın. Yalnızca sunucudaki `.env` dosyasına yazılsın.

---

## ✅ 0. Sertifika — YAPILDI
Sunucuda `scripts\mail-sertifika.bat` çalıştırılmış. Oluşan dosyalar:
- `data\mail\mail-key.pem` — özel anahtar. **Sunucudan dışarı çıkmaz.**
- `data\mail\mail-cert.cer` — açık sertifika. Azure'a yalnızca bu yüklenecek.
- `.env` içindeki `AZURE_CERT_KEY` ve `AZURE_CERT_THUMBPRINT` satırları dolu.

---

## 1. Azure'da yeni uygulama kaydı
**Önemli:** Helpdesk uygulamasının mevcut kaydını ve sertifikasını **kullanmayın**; bu panel için ayrı bir kayıt açın.

1. Azure portalında **Microsoft Entra ID → Uygulama kayıtları → Yeni kayıt** yolunu izleyin.
   - Ad: `Yunak Misafir Paneli – Mail`
   - Yönlendirme adresi boş kalsın.
2. **API izinleri → İzin ekle → Microsoft Graph → Uygulama izinleri** altından yalnızca **`Mail.Send`** iznini ekleyin.
   - Sonra **"… için yönetici onayı ver"** düğmesine basın.
   - Başka izin eklemeyin.
3. **Sertifikalar ve gizli diziler → Sertifikalar → Sertifika yükle** adımında sunucudaki `data\mail\mail-cert.cer` dosyasını yükleyin.
   - Azure'un gösterdiği parmak izi, `.env` içindeki `AZURE_CERT_THUMBPRINT` ile aynı olmalı.
4. Kaydın **Genel bakış** sayfasından iki değeri not edin (yalnızca 3. adımda `.env` dosyasına yazmak için):
   - **Dizin (kiracı) kimliği**
   - **Uygulama (istemci) kimliği**

## 2. Kaydı yalnızca helpdesk@pienti.com ile sınırla (Exchange Online PowerShell)
`Mail.Send` uygulama izni tek başına kiracıdaki **bütün** kutular adına gönderme hakkı verir. Bu yüzden kaydı tek kutuyla sınırlamak gerekiyor:

```powershell
Connect-ExchangeOnline
New-DistributionGroup -Name "Panel Mail Gonderen" -Type Security -Members helpdesk@pienti.com
New-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -PolicyScopeGroupId "Panel Mail Gonderen" -AccessRight RestrictAccess -Description "Misafir paneli yalnizca helpdesk kutusundan gonderir"

# Kontrol: ilk satır Granted, ikinci satır Denied dönmeli
Test-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -Identity helpdesk@pienti.com
Test-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -Identity baska.kutu@yunak.com
```
Politikanın devreye girmesi 30 dakika ile birkaç saat arası sürebilir.

## 3. Sunucuda `.env` dosyasını doldur
Proje klasöründeki `.env` dosyasını Not Defteri ile açın. Boş duran dört satırı şöyle doldurun:

```
AZURE_TENANT_ID=<Dizin (kiracı) kimliği>
AZURE_CLIENT_ID=<Uygulama (istemci) kimliği>
MAIL_FROM=helpdesk@pienti.com
MAIL_REPLY_TO=helpdesk@pienti.com
```
`AZURE_CERT_KEY` ve `AZURE_CERT_THUMBPRINT` satırlarına dokunmayın.

Dosyayı kaydedin, ardından paneli yeniden başlatın: `scripts\baslat.bat`.

## 4. Deneme maili
Sunucuda, proje klasöründe şunu çalıştırın:
```
scripts\mail-test.bat kendi-adresiniz@yunak.com
```
Komut yalnızca bu adrese kısa bir deneme maili gönderir. Hata alırsanız:

| Hata | Anlamı |
|---|---|
| 403 | Yönetici onayı verilmemiş ya da 2. adımdaki politika henüz devreye girmemiş. |
| 401 / AADSTS700027 | Sertifika Azure'a yüklenmemiş ya da parmak izi tutmuyor. |
| AADSTS700016 / 90002 | `.env` içindeki kiracı ya da uygulama kimliği yanlış. |
| 404 | `MAIL_FROM` kutusu bulunamadı. |

## 5. Paneldeki rapor ayarları
Panele admin hesabıyla girin: `http://10.50.20.2:3000` → **Ayarlar → Haftalık rapor e-postası**.

1. Kartta **"Gönderen: helpdesk@pienti.com · Microsoft 365 (sertifikalı)"** yazısı görünmeli.
2. **Kime:** satış ekibinin adresleri. Birden çok adres virgülle ayrılır.
3. **CC:** Murat Bey, Osman Bey ve Burak Bey'in adresleri.
4. **Gün / Saat:** Pazartesi, 09.
5. **Deneme gönder** düğmesine basıp bir adres girin. Raporun PDF ekiyle geldiğini kontrol edin.
6. **Otomatik gönderim** düğmesini açıp **Kaydet**'e basın.

İlk otomatik gönderim, bir sonraki Pazartesi 09:00'da önceki haftanın (Pazartesi–Pazar) raporuyla yapılır.

---
Ayrıntılı teknik açıklama `KURULUM.md` dosyasının "Mail gönderimi" bölümündedir.
