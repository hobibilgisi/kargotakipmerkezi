@echo off
rem Kargo Takip Merkezi'ni AYRI bir Worker (kargotakipmerkezi) olarak yayinlar. Eski "gonderi-takip" servisine dokunmaz.
cd /d "%~dp0"
set WRANGLER_SEND_METRICS=false
set NODE_USE_SYSTEM_CA=1
findstr /c:"00000000-0000-0000-0000-000000000000" wrangler.jsonc >nul && (
  echo Once bulut veritabanini olustur:  npx wrangler d1 create kargo-merkez
  echo Cikan database_id degerini wrangler.jsonc icine yaz, sonra PIN tanimla:  npx wrangler secret put PANEL_PIN
  pause & exit /b 1
)
if not exist node_modules call npm install
call npx wrangler whoami >nul 2>&1 || call npx wrangler login
call npm run yayinla
start "" https://kargotakipmerkezi.xair.workers.dev/
pause
