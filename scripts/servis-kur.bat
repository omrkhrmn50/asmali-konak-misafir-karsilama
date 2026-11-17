@echo off
chcp 65001 >nul
title Asmali Konak - Otomatik Baslatma
cd /d "%~dp0\.."
rem Windows acilisinda (kullanici girisi olmadan) sistemi arka planda baslatan zamanlanmis gorev olusturur.
rem Yonetici olarak calistirin.
set TASK=AsmaliKonakMisafirKarsilama
set SCRIPT=%cd%\scripts\baslat-arkaplan.vbs
schtasks /Delete /TN %TASK% /F >nul 2>nul
schtasks /Create /TN %TASK% /SC ONSTART /RU SYSTEM /RL HIGHEST /TR "wscript.exe \"%SCRIPT%\"" /F
if errorlevel 1 (
  echo  [HATA] Gorev olusturulamadi. Bu dosyayi "Yonetici olarak calistir" ile acin.
  pause & exit /b 1
)
echo.
echo  Gorev olusturuldu: %TASK%
echo  Sistem artik Windows her acildiginda otomatik baslayacak.
echo  Simdi baslatmak icin: schtasks /Run /TN %TASK%
echo.
schtasks /Run /TN %TASK% >nul 2>nul
pause
