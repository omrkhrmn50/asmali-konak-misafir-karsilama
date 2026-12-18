@echo off
rem Deneme maili: scripts\mail-test.bat adres@ornek.com
cd /d "%~dp0.."
node scripts\mail-test.mjs %*
pause
