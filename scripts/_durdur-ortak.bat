@echo off
rem Ortak durdurma adimlari (yonetici yetkisiyle cagrilir)
set PORT=3000
schtasks /Query /TN AsmaliKonakMisafirKarsilama >nul 2>nul
if not errorlevel 1 (
  echo  - Arka plan gorevi durduruluyor
  schtasks /End /TN AsmaliKonakMisafirKarsilama >nul 2>nul
)
rem Gorevin baslattigi wscript dongusunu de kapat (yoksa node'u tekrar baslatir)
for /f "tokens=2 delims=," %%p in ('tasklist /FI "IMAGENAME eq wscript.exe" /FO CSV /NH 2^>nul ^| findstr /i wscript') do taskkill /F /PID %%~p >nul 2>nul
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do (
  echo  - Port %PORT% uzerindeki surec (PID %%p) durduruluyor
  taskkill /F /PID %%p >nul 2>nul
)
timeout /t 2 >nul
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo  [UYARI] Port %PORT% hala dolu. Tum node surecleri kapatiliyor...
  taskkill /F /IM node.exe >nul 2>nul
  timeout /t 2 >nul
)
