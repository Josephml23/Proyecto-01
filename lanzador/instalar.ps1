# Óptica Azul — instalador para esta computadora.
# 1) Revisa o instala Node.js  2) Instala dependencias y compila la página
# 3) Descarga cloudflared  4) Restaura un respaldo de datos si lo hay
# 5) Crea el acceso directo «Óptica Azul» en el escritorio

$ErrorActionPreference = 'Stop'
$Raiz = Split-Path -Parent $PSScriptRoot
Set-Location $Raiz

function Paso($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Pregunta($t) { $r = Read-Host "$t (S/N)"; return $r -match '^[sS]' }

Write-Host 'Instalando Óptica Azul en esta computadora' -ForegroundColor White
Write-Host "Carpeta: $Raiz"

# Quitar la marca de internet para que Windows no bloquee los archivos
Get-ChildItem $Raiz -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

# ---------- 1. Node.js ----------
Paso '1/5 Node.js'
function VersionNode {
  try { return [version]((& node --version) -replace '^v', '') } catch { return $null }
}
$v = VersionNode
if (-not $v -or $v -lt [version]'22.5.0') {
  if ($v) { Write-Host "Tienes Node $v; se necesita 22.5 o superior." -ForegroundColor Yellow }
  else { Write-Host 'Node.js no está instalado.' -ForegroundColor Yellow }
  if (Pregunta '¿Instalar Node.js LTS ahora con winget (programa oficial de Windows)?') {
    winget install -e --id OpenJS.NodeJS.LTS
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    $v = VersionNode
  }
  if (-not $v -or $v -lt [version]'22.5.0') {
    Write-Host 'Instala Node.js LTS desde https://nodejs.org y vuelve a ejecutar este instalador.' -ForegroundColor Red
    Read-Host 'Presiona Enter para salir'; exit 1
  }
}
Write-Host "Node $v listo." -ForegroundColor Green

# ---------- 2. dependencias y compilación ----------
Paso '2/5 Dependencias y compilación de la página'
& npm ci --include=dev --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudieron instalar las dependencias. Revisa tu conexión a internet.' -ForegroundColor Red; Read-Host 'Enter para salir'; exit 1 }
& npm run -s build
if ($LASTEXITCODE -ne 0) { Write-Host 'La compilación falló.' -ForegroundColor Red; Read-Host 'Enter para salir'; exit 1 }

# ---------- 3. cloudflared ----------
Paso '3/5 Túnel de Cloudflare'
$cf = Join-Path $Raiz 'herramientas\cloudflared.exe'
if (-not (Test-Path $cf)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $cf) | Out-Null
  Write-Host 'Descargando cloudflared desde el GitHub oficial de Cloudflare…'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cf
}
& $cf --version

# ---------- 4. datos ----------
Paso '4/5 Datos (modelos, fotos y contraseñas)'
$db = Join-Path $Raiz 'data\optica.db'
$respaldo = Get-ChildItem -Path (Join-Path $Raiz 'respaldos'), $Raiz -Filter 'respaldo-optica-azul-*.zip' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($respaldo) {
  $restaurar = $true
  if (Test-Path $db) { $restaurar = Pregunta "Ya hay datos en esta PC. ¿Reemplazarlos con el respaldo $($respaldo.Name)?" }
  if ($restaurar) {
    & node --disable-warning=ExperimentalWarning scripts/respaldo.js restaurar "$($respaldo.FullName)"
    if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudo restaurar el respaldo.' -ForegroundColor Red }
  }
} elseif (-not (Test-Path $db)) {
  Write-Host 'No hay respaldo: la página empieza con los modelos de ejemplo.'
  Write-Host 'Las contraseñas iniciales quedarán en data\clave-inicial.txt al encenderla por primera vez.'
}

# ---------- 5. accesos directos ----------
Paso '5/5 Acceso directo'
$shell = New-Object -ComObject WScript.Shell
$ps1 = Join-Path $PSScriptRoot 'OpticaAzul.ps1'
$icono = Join-Path $PSScriptRoot 'optica-azul.ico'
function Crear-Acceso($ruta) {
  $a = $shell.CreateShortcut($ruta)
  $a.TargetPath = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
  $a.Arguments = '-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "' + $ps1 + '"'
  $a.WorkingDirectory = $Raiz
  if (Test-Path $icono) { $a.IconLocation = $icono }
  $a.Description = 'Encender la página de Óptica Azul'
  $a.Save()
}
$escritorio = [Environment]::GetFolderPath('Desktop')
Crear-Acceso (Join-Path $escritorio 'Óptica Azul.lnk')
Write-Host 'Acceso directo «Óptica Azul» creado en el escritorio.' -ForegroundColor Green

if (Pregunta '¿Encender la página automáticamente cada vez que se prenda la computadora?') {
  Crear-Acceso (Join-Path ([Environment]::GetFolderPath('Startup')) 'Óptica Azul.lnk')
  Write-Host 'Se encenderá sola al iniciar Windows.' -ForegroundColor Green
}

Write-Host ''
Write-Host 'Listo. Haz doble clic en «Óptica Azul» del escritorio para encender la página.' -ForegroundColor Green
Read-Host 'Presiona Enter para cerrar'
