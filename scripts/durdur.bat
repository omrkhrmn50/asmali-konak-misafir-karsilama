@echo off
chcp 65001 >nul
title Asmali Konak - Durdur
net session >nul 2>nul
if errorlevel 1 (
  echo  Yonetici yetkisi isteniyor...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
call "%~dp0_durdur-ortak.bat"
echo.
echo  Misafir Karsilama sunucusu durduruldu.
echo  (Windows acilisinda otomatik baslatma kuruluysa, bir sonraki acilista yine calisir.)
pause
