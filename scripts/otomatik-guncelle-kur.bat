@echo off
chcp 65001 >nul
title Asmali Konak - Otomatik guncelleme
cd /d "%~dp0\.."
net session >nul 2>nul
if errorlevel 1 (
  echo  Yonetici yetkisi isteniyor...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
set TASK=AsmaliKonakGuncelle
set SCRIPT=%cd%\scripts\guncelle.bat
schtasks /Delete /TN %TASK% /F >nul 2>nul
schtasks /Create /TN %TASK% /SC MINUTE /MO 10 /RU SYSTEM /RL HIGHEST /TR "cmd /c \"\"%SCRIPT%\" >> \"%cd%\data\guncelleme.log\" 2>&1\"" /F
if errorlevel 1 (
  echo  [HATA] Gorev olusturulamadi.
  pause & exit /b 1
)
echo.
echo  Otomatik guncelleme kuruldu: her 10 dakikada GitHub kontrol edilir,
echo  yeni surum varsa indirilir ve sistem yeniden baslatilir.
echo  Kayit: data\guncelleme.log
echo  Kaldirmak icin:  schtasks /Delete /TN %TASK% /F
echo.
echo  Ilk kontrol simdi yapiliyor...
call "%SCRIPT%"
pause
