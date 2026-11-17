@echo off
chcp 65001 >nul
title Asmali Konak - Ag izni (sunucuda calistirin)
rem Resepsiyon bilgisayarlarinin panele erisebilmesi icin 3000 portunu acar. YONETICI olarak calistirin.
netsh advfirewall firewall delete rule name="Asmali Konak Panel" >nul 2>nul
netsh advfirewall firewall add rule name="Asmali Konak Panel" dir=in action=allow protocol=TCP localport=3000 remoteip=any profile=any
if errorlevel 1 (
  echo  [HATA] Kural eklenemedi. Bu dosyaya sag tiklayip "Yonetici olarak calistir" secin.
  pause & exit /b 1
)
netsh advfirewall firewall delete rule name="Asmali Konak Ping" >nul 2>nul
netsh advfirewall firewall add rule name="Asmali Konak Ping" dir=in action=allow protocol=icmpv4 remoteip=any profile=any >nul
echo.
echo  Guvenlik duvari izni verildi. Bu sunucunun IP adresleri:
echo.
ipconfig | findstr /i "IPv4"
echo.
echo  Resepsiyon bilgisayarlarinda tarayiciya su adresi yazin:  http://SUNUCU-IP:3000
echo  (Yukaridaki IPv4 adresini SUNUCU-IP yerine koyun, ornek: http://192.168.2.50:3000)
echo.
pause
