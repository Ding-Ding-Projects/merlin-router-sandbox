@echo off
setlocal
set "POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%POWERSHELL%" (
    echo Windows PowerShell was not found at "%POWERSHELL%".
    exit /b 1
)
if not exist "%~dp0scripts\download-dependencies.ps1" (
    echo scripts\download-dependencies.ps1 was not found next to this file.
    exit /b 1
)
"%POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\download-dependencies.ps1" %*
exit /b %ERRORLEVEL%
