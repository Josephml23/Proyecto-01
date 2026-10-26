@echo off
rem Guarda una copia de los modelos, fotos y contrasenas en la carpeta respaldos.
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning scriptsespaldo.js crear
pause
