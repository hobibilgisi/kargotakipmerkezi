@echo off
rem Kargo Takip Merkezi - yerel calistirma (yalnizca bu bilgisayardaki veritabani; buluta dokunmaz)
cd /d "%~dp0"
set WRANGLER_SEND_METRICS=false
set NODE_USE_SYSTEM_CA=1
if not exist node_modules call npm install
rem Gocler + baslangic verisi (tekrar calistirmak guvenli; mevcut kayitlari ezmez)
if not exist araclar\seed.sql python -I araclar\seed_olustur.py
call npm run yerel-db
start "" http://127.0.0.1:8788/
call npm run yerel
pause
