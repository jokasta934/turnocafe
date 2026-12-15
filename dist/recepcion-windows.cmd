@echo off
setlocal
rem Turno Cafe: separate Chrome profile; no passwords or tokens in this file.
set "TC_CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%TC_CHROME%" set "TC_CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%TC_CHROME%" set "TC_CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not exist "%TC_CHROME%" (
 echo No se encontro Google Chrome. Instala Chrome desde google.com/chrome.
 pause
 exit /b 1
)
echo TURNO CAFE - RECEPCION
echo Primero prueba la Epson y el ancho del rollo desde Mi negocio.
echo Este acceso usa un perfil exclusivo con impresion automatica.
echo Cierra la ventana de recepcion antes de cambiar de modo.
echo 1. Configuracion y prueba con vista previa (primera vez).
echo 2. Recepcion con impresion automatica (despues de probar).
choice /C 12 /N /M "Elige 1 o 2: "
if errorlevel 2 goto automatic
start "" "%TC_CHROME%" --user-data-dir="%LOCALAPPDATA%\TurnoCafe\ChromeRecepcion" --app="https://turno-cafe-tostaduria.vasquezjokasta11.chatgpt.site/"
goto done
:automatic
start "" "%TC_CHROME%" --user-data-dir="%LOCALAPPDATA%\TurnoCafe\ChromeRecepcion" --kiosk-printing --app="https://turno-cafe-tostaduria.vasquezjokasta11.chatgpt.site/"
:done
endlocal
