@echo off
setlocal

rem Lab-only settings. JAVA_HOME must be the JDK root containing bin\java.exe.
rem Change these defaults to match the lab computer, or set ADAPTI_* before launch.
if not defined ADAPTI_JAVA_HOME set "ADAPTI_JAVA_HOME=C:\Users\VIP444\tools\jdk-21.0.13.1+2"
if not defined ADAPTI_OLLAMA_EXE set "ADAPTI_OLLAMA_EXE=%USERPROFILE%\Downloads\ollama-windows-amd64\ollama.exe"
if not defined ADAPTI_OLLAMA_MODELS set "ADAPTI_OLLAMA_MODELS=%USERPROFILE%\adapti-ollama-test-models"

set "JAVA_HOME=%ADAPTI_JAVA_HOME%"
set "PATH=%JAVA_HOME%\bin;%PATH%"
set "OLLAMA_HOST=127.0.0.1:11436"
set "OLLAMA_MODELS=%ADAPTI_OLLAMA_MODELS%"
set "ADAPTI_LAUNCHER_LOG_DIR=%LOCALAPPDATA%\ADAPTI\logs"

if not exist "%JAVA_HOME%\bin\java.exe" (
    echo ERROR: Java was not found: "%JAVA_HOME%\bin\java.exe"
    echo Edit ADAPTI_JAVA_HOME at the top of this file.
    goto failed
)
if not exist "%ADAPTI_OLLAMA_EXE%" (
    echo ERROR: Ollama was not found: "%ADAPTI_OLLAMA_EXE%"
    echo Edit ADAPTI_OLLAMA_EXE at the top of this file.
    goto failed
)

echo Checking Ollama 0.11.10 on port 11436...
rem Keep this PowerShell invocation on ONE physical line: cmd quoting must not span lines.
powershell.exe -NoProfile -Command "$ErrorActionPreference = 'Stop'; $uri = 'http://127.0.0.1:11436/api/version'; $running = $null; try { $running = Invoke-RestMethod $uri -TimeoutSec 2 } catch {}; if ($null -ne $running) { if ($running.version -eq '0.11.10') { Write-Host 'Reusing running Ollama.'; exit 0 }; Write-Host ('ERROR: Unexpected Ollama version: ' + $running.version); exit 1 }; try { New-Item -ItemType Directory -Path $env:ADAPTI_LAUNCHER_LOG_DIR -Force | Out-Null; $proc = Start-Process -FilePath $env:ADAPTI_OLLAMA_EXE -ArgumentList 'serve' -WorkingDirectory (Split-Path -Parent $env:ADAPTI_OLLAMA_EXE) -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $env:ADAPTI_LAUNCHER_LOG_DIR 'ollama-out.log') -RedirectStandardError (Join-Path $env:ADAPTI_LAUNCHER_LOG_DIR 'ollama-error.log'); $deadline = (Get-Date).AddSeconds(30); while ((Get-Date) -lt $deadline) { if ($proc.HasExited) { throw 'Ollama exited. Check ollama-error.log.' }; $ready = $null; try { $ready = Invoke-RestMethod $uri -TimeoutSec 2 } catch {}; if ($null -ne $ready) { if ($ready.version -ne '0.11.10') { throw 'Unexpected Ollama version on port 11436.' }; Write-Host 'Ollama API is ready.'; exit 0 }; Start-Sleep -Milliseconds 500 }; throw 'Ollama startup timed out. Check the logs.' } catch { Write-Host ('ERROR: ' + $_.Exception.Message); exit 1 }"

if errorlevel 1 goto failed

cd /d "%~dp0"
echo Starting ADAPTI backend with:
"%JAVA_HOME%\bin\java.exe" -version
rem AI request code is not implemented yet; this launcher starts both services only.
call gradlew.bat bootRun
if errorlevel 1 goto failed
echo Backend has stopped.
pause
exit /b 0

:failed
echo.
echo Startup stopped. Ollama logs: "%ADAPTI_LAUNCHER_LOG_DIR%"
pause
exit /b 1
