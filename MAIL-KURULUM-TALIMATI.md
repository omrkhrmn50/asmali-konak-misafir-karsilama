# Haftalık rapor maili — Azure tarafı (Güçlen Bey)

**Amaç:** Yunak Evleri WhatsApp paneli, her Pazartesi haftalık satış raporunu e-postayla gönderecek.
- **Gönderen kutu:** `helpdesk@pienti.com`.
- **Gönderim yolu:** Microsoft Graph. Oturum sertifikayla açılır; parola ya da SMTP kullanılmaz.
- **Panelin yetkisi:** yalnızca mail **gönderir**, hiçbir posta kutusunu okumaz.

Sunucu tarafı (sertifika, `.env`, panel ayarları) sizde değil. Sizden istenen yalnızca aşağıdaki iki adım.

**Size iletilecek dosya:** `mail-cert.cer`, yani panelin **açık** sertifikası.
- Bu dosya gizli değildir; özel anahtar sunucuda kalır.
- Dosya Yunak sunucusunda, panel klasörünün içinde `data\mail\mail-cert.cer` yolundadır.

---

## 1. Azure'da yeni uygulama kaydı
**Önemli:** Helpdesk uygulamasının mevcut kaydını ve sertifikasını **kullanmayın**. Bu panel için ayrı bir kayıt açın.

1. Azure portalında **Microsoft Entra ID → Uygulama kayıtları → Yeni kayıt** yolunu izleyin.
   - Ad: `Yunak Misafir Paneli – Mail`
   - Yönlendirme adresi boş kalsın.
2. **API izinleri → İzin ekle → Microsoft Graph → Uygulama izinleri** bölümünden yalnızca **`Mail.Send`** iznini ekleyin.
   - Ardından **"… için yönetici onayı ver"** düğmesine basın.
   - Başka izin eklemeyin.
3. **Sertifikalar ve gizli diziler → Sertifikalar → Sertifika yükle** bölümünden size iletilen `mail-cert.cer` dosyasını yükleyin.
   - İstemci gizli anahtarı (client secret) **oluşturmayın**.

## 2. Kaydı yalnızca helpdesk@pienti.com ile sınırlayın (Exchange Online PowerShell)
`Mail.Send` uygulama izni tek başına kiracıdaki **bütün** kutular adına gönderme hakkı verir. Kaydı tek kutuyla sınırlayın:

```powershell
Connect-ExchangeOnline
New-DistributionGroup -Name "Panel Mail Gonderen" -Type Security -Members helpdesk@pienti.com
New-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -PolicyScopeGroupId "Panel Mail Gonderen" -AccessRight RestrictAccess -Description "Misafir paneli yalnizca helpdesk kutusundan gonderir"

# Kontrol: ilki Granted, ikincisi Denied donmeli
Test-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -Identity helpdesk@pienti.com
Test-ApplicationAccessPolicy -AppId <Uygulama-kimligi> -Identity baska.kutu@yunak.com
```
Politikanın devreye girmesi 30 dakika ile birkaç saat arası sürebilir.

## 3. Ömer Bey'e iletilecekler
Kaydın **Genel bakış** sayfasındaki iki kimliği Ömer Bey'e iletin. Bunlar parola değil, yalnızca tanımlayıcıdır:
- **Dizin (kiracı) kimliği**
- **Uygulama (istemci) kimliği**

Bunlar dışında hiçbir şey (sertifika, gizli anahtar, parola) gerekmez. Sunucu tarafındaki ayarlar ve deneme gönderimi Ömer Bey tarafından yapılacak.
