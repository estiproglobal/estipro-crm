@echo off
rem The real CRM app on this PC, connected to the Supabase test project in .env.local.
rem Close the minimized "Estipro CRM server" window to stop it.
cd /d "%~dp0"
if not exist ".next\BUILD_ID" call npm run build
start "Estipro CRM server" /min node node_modules\next\dist\bin\next start --port 3000
timeout /t 4 /nobreak >nul
start "" "http://localhost:3000"
