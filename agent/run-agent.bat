@echo off
setlocal
cd /d "%~dp0"
if not exist "logs" mkdir "logs"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" whatsapp_agent.py %* >> "logs\agent.log" 2>&1
) else (
  python whatsapp_agent.py %* >> "logs\agent.log" 2>&1
)
endlocal
