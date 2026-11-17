@echo off
chcp 65001 >nul
title Asmali Konak - Resepsiyon kisayolu
rem Bu dosyayi RESEPSIYON bilgisayarinda calistirin. Masaustune panel kisayolu olusturur.
echo.
set /p IP=Sunucunun IP adresini yazin (ornek 192.168.2.50): 
if "%IP%"=="" ( echo  IP girilmedi. & pause & exit /b 1 )
set URL=http://%IP%:3000
set LNK=%USERPROFILE%\Desktop\Misafir Karsilama.url
(
  echo [InternetShortcut]
  echo URL=%URL%
  echo IconIndex=0
) > "%LNK%"
echo.
echo  Masaustune "Misafir Karsilama" kisayolu olusturuldu:  %URL%
echo  Simdi aciliyor...
start "" "%URL%"
pause
