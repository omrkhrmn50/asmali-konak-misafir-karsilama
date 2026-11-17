@echo off
chcp 65001 >nul
net session >nul 2>nul
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
call "%~dp0_durdur-ortak.bat"
schtasks /Delete /TN AsmaliKonakMisafirKarsilama /F >nul 2>nul
echo  Otomatik baslatma kaldirildi ve sistem durduruldu.
pause
