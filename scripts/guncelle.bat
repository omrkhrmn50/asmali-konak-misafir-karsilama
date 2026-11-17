@echo off
chcp 65001 >nul
title Asmali Konak - Guncelleme
cd /d "%~dp0\.."
set PORT=3000
set REPO=github.com/omrkhrmn50/asmali-konak-misafir-karsilama.git

where git >nul 2>nul
if errorlevel 1 (
  if exist "C:\Program Files\Git\cmd\git.exe" (set "PATH=%PATH%;C:\Program Files\Git\cmd") else (
    echo  [HATA] Git kurulu degil: https://git-scm.com/download/win & exit /b 1
  )
)
if not exist ".git" (echo  [HATA] Bu klasor GitHub'dan klonlanmamis. KURULUM.md "GitHub'dan kurulum" bolumune bakin. & exit /b 1)

rem Ozel depo icin erisim anahtari: data\github-token.txt (tek satir)
set TOKEN=
if exist "data\github-token.txt" set /p TOKEN=<"data\github-token.txt"
if defined TOKEN (
  git remote set-url origin "https://x-access-token:%TOKEN%@%REPO%"
) else (
  git remote set-url origin "https://%REPO%"
)

for /f %%h in ('git rev-parse HEAD') do set OLD=%%h
echo  [%date% %time%] GitHub kontrol ediliyor...
git fetch --quiet origin main
if errorlevel 1 (echo  [HATA] GitHub'a ulasilamadi veya anahtar gecersiz. & exit /b 1)
for /f %%h in ('git rev-parse origin/main') do set NEW=%%h

if "%OLD%"=="%NEW%" (
  echo  Guncel. Degisiklik yok.
  exit /b 0
)

echo  Yeni surum bulundu: %OLD:~0,7% -^> %NEW:~0,7%
git diff --quiet %OLD% %NEW% -- package.json package-lock.json
set PKG_CHANGED=%errorlevel%
git reset --hard --quiet origin/main
if errorlevel 1 (echo  [HATA] Dosyalar guncellenemedi. & exit /b 1)

if not "%PKG_CHANGED%"=="0" (
  echo  Paketler guncelleniyor...
  set PUPPETEER_SKIP_DOWNLOAD=1
  call npm install --no-fund --no-audit --omit=dev
)

echo  Sistem yeniden baslatiliyor...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do taskkill /F /PID %%p >nul 2>nul
rem Arka plan gorevi veya baslat.bat dongusu 5 sn icinde yeni surumu baslatir.
echo  Guncelleme tamamlandi: %NEW:~0,7%
exit /b 0
