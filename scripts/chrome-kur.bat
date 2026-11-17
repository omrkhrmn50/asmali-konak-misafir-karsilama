@echo off
chcp 65001 >nul
title Asmali Konak - Chrome cekirdegi indir
cd /d "%~dp0\.."
echo  Bozuk onbellek temizleniyor...
rmdir /s /q "%USERPROFILE%\.cache\puppeteer" >nul 2>nul
echo  Chrome cekirdegi indiriliyor (internet gerekir)...
call npx --yes puppeteer browsers install chrome
if errorlevel 1 (
  echo  [HATA] Indirilemedi. Sistemde kurulu Chrome/Edge zaten otomatik kullanilir;
  echo  gerekirse baslat.bat icindeki CHROME_PATH satirini duzenleyin.
) else (
  echo  Tamamlandi. baslat.bat ile sistemi yeniden baslatin.
)
pause
