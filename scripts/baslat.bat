@echo off
chcp 65001 >nul
title Asmali Konak - Misafir Karsilama
cd /d "%~dp0\.."

rem Yonetici degilse kendini yonetici olarak yeniden baslat (eski kopyayi durdurabilmek icin)
net session >nul 2>nul
if errorlevel 1 (
  echo  Yonetici yetkisi isteniyor...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

set PORT=3000
rem Chrome/Edge otomatik bulunur. Gerekirse elle yol verin:
rem set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe

echo.
echo  Calisan eski kopya varsa durduruluyor...
call "%~dp0_durdur-ortak.bat"

echo.
echo  Sistem baslatiliyor... Panel: http://localhost:%PORT%
echo  Bu pencereyi kapatmayin. Durdurmak icin Ctrl+C veya durdur.bat
echo.
start "" http://localhost:%PORT%
:loop
node server\index.js
if errorlevel 1 (
  echo.
  echo  Sunucu hata ile kapandi. Yukaridaki mesaji kontrol edin.
  pause
  exit /b 1
)
echo.
echo  Sunucu durdu, 5 saniye icinde yeniden baslatiliyor...
timeout /t 5 >nul
goto loop
