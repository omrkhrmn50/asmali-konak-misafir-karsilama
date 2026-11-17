@echo off
chcp 65001 >nul
title Asmali Konak - Kurulum
cd /d "%~dp0\.."
echo.
echo  ============================================
echo   Asmali Konak - Misafir Karsilama Kurulumu
echo  ============================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  [HATA] Node.js bulunamadi.
  echo  https://nodejs.org adresinden LTS surumunu kurun ve tekrar deneyin.
  pause & exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do echo  Node.js surumu: %%v
echo.
echo  Bagimliliklar yukleniyor (birkac dakika surebilir)...
call npm install --no-fund --no-audit
if errorlevel 1 (
  echo.
  echo  [HATA] Kurulum basarisiz. Internet baglantisini kontrol edin.
  pause & exit /b 1
)
echo.
echo  Tarayici cekirdegi kontrol ediliyor...
call npx --yes puppeteer browsers install chrome
if errorlevel 1 (
  echo  [UYARI] Chrome indirilemedi. Sistemde kurulu Chrome veya Edge otomatik kullanilacak.
)
echo.
echo  Kurulum tamamlandi. "baslat.bat" ile sistemi calistirabilirsiniz.
echo  Varsayilan panel sifresi: 1234  (Ayarlar'dan degistirin)
echo.
pause
