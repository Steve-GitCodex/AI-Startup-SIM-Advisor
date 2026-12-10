@echo off
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:47615/api/slots | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0advisor-server.ps1"
powershell -NoProfile -Command "Start-Sleep -Milliseconds 800"
start "" "http://localhost:47615/"
