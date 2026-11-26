@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title Misafir Karsilama - Kurulum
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
if not exist data mkdir data
if not exist "data\otel.txt" (
  echo  Bu sunucu hangi otel icin kuruluyor?
  echo    1^) Asmali Konak Cave Suites
  echo    2^) Yunak Evleri Cappadocia
  set /p OTEL=  Secim [1/2]: 
  if "!OTEL!"=="2" (echo yunak> "data\otel.txt") else (echo asmali> "data\otel.txt")
)
for /f "usebackq delims=" %%o in ("data\otel.txt") do echo  Otel profili: %%o
echo.
echo  Bagimliliklar yukleniyor (birkac dakika surebilir)...
rem Chrome indirmesi atlanir; sistem kurulu Chrome/Edge'i kullanir (istenirse chrome-kur.bat).
set PUPPETEER_SKIP_DOWNLOAD=1
call npm install --no-fund --no-audit --omit=dev
if errorlevel 1 (
  echo.
  echo  [HATA] Kurulum basarisiz. Internet baglantisini kontrol edin.
  pause & exit /b 1
)
echo.
echo  Tarayici: sistemde kurulu Google Chrome veya Microsoft Edge otomatik kullanilir.
echo  (Ayri bir Chrome cekirdegi istenirse: scripts\chrome-kur.bat)
echo.
echo  Kurulum tamamlandi. "baslat.bat" ile sistemi calistirabilirsiniz.
echo  Varsayilan panel sifresi: 1234  (Ayarlar'dan degistirin)
echo.
pause
