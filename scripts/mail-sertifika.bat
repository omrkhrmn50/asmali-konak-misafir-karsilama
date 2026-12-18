@echo off
rem Mail gonderimi icin sertifika uretir (ozel anahtar bu makinede kalir).
cd /d "%~dp0.."
node scripts\mail-sertifika.mjs %*
pause
