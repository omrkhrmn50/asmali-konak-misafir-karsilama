@echo off
rem Zamanlanmis gorev tarafindan cagrilir: guncelle.bat ciktisini data\guncelleme.log dosyasina yazar.
cd /d "%~dp0\.."
if not exist data mkdir data
call "%~dp0guncelle.bat" >> "data\guncelleme.log" 2>&1
