@echo off
rem Crea entrega\OpticaAzul-para-otra-PC.zip con todo lo necesario para otra computadora.
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning scriptsmpaquetar.js
pause
