@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0snapshot-save.ps1" -Out "%~dp0save-data.js"
start "" "%~dp0index.html"
