@echo off
rem The demo CRM: fictional data that stays in your browser. Starts a small server on this PC
rem (Chrome cannot run the demo straight from the file) and opens it. Close the minimized
rem "Estipro CRM demo" window to stop it.
cd /d "%~dp0"
start "Estipro CRM demo" /min node scripts\serve-preview.mjs
timeout /t 2 /nobreak >nul
start "" "http://localhost:4186/#today"
