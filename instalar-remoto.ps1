# Instalador remoto de Óptica Azul
# Descarga desde GitHub, instala Node.js, compila y crea el acceso directo.
# Todo corre en esta sesión de PowerShell para evitar bloqueos de SAC.
# Uso: irm 'https://raw.githubusercontent.com/Josephml23/Proyecto-01/main/instalar-remoto.ps1' | iex
$ErrorActionPreference = "Stop"

$repo = "https://github.com/Josephml23/Proyecto-01/archive/refs/heads/main.zip"
$carpeta = "C:\OpticaAzul"
$zip = Join-Path $env:TEMP "OpticaAzul-github.zip"

Write-Host ""
Write-Host "=== Instalador de Óptica Azul ===" -ForegroundColor Cyan
Write-Host "Se instalará en: $carpeta"
Write-Host ""

function Paso($t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }

# ---------- 1. Descargar y extraer ----------
Paso "1/5 Descargar desde GitHub"
Write-Host "Descargando el proyecto…" -ForegroundColor Yellow
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -UseBasicParsing -Uri $repo -OutFile $zip
$mb = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host "Descargado: $mb MB" -ForegroundColor Green

if (Test-Path $carpeta) {
  $r = Read-Host "Ya existe $carpeta. Reemplazar? (S/N)"
  if ($r -notmatch "^[sS]") { Write-Host "Cancelado."; Remove-Item $zip -Force; Read-Host "Enter para cerrar"; exit }
  Remove-Item $carpeta -Recurse -Force
}
$tmp = Join-Path $env:TEMP "OpticaAzul-tmp"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
Expand-Archive -Path $zip -DestinationPath $tmp -Force
$extraido = Get-ChildItem $tmp | Select-Object -First 1
Move-Item $extraido.FullName $carpeta
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $zip -Force
# Quitar la marca de internet para que Windows no bloquee los archivos
Get-ChildItem $carpeta -Recurse | Unblock-File
Write-Host "Extraido en $carpeta" -ForegroundColor Green

Set-Location $carpeta

# ---------- 2. Node.js ----------
Paso "2/5 Node.js"
function VersionNode {
  try { return [version]((& node --version) -replace "^v", "") } catch { return $null }
}
$v = VersionNode
if (-not $v -or $v -lt [version]"22.5.0") {
  if ($v) { Write-Host "Tienes Node $v; se necesita 22.5 o superior." -ForegroundColor Yellow }
  else { Write-Host "Node.js no esta instalado." -ForegroundColor Yellow }
  $r = Read-Host "Instalar Node.js LTS ahora con winget? (S/N)"
  if ($r -match "^[sS]") {
    winget install -e --id OpenJS.NodeJS.LTS
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    $v = VersionNode
  }
  if (-not $v -or $v -lt [version]"22.5.0") {
    Write-Host "Instala Node.js LTS desde https://nodejs.org y vuelve a ejecutar este comando." -ForegroundColor Red
    Read-Host "Enter para salir"; exit 1
  }
}
Write-Host "Node $v listo." -ForegroundColor Green

# ---------- 3. Dependencias y compilación ----------
Paso "3/5 Dependencias y compilacion"
& npm ci --include=dev --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Write-Host "No se pudieron instalar las dependencias." -ForegroundColor Red; Read-Host "Enter para salir"; exit 1 }
& npm run -s build
if ($LASTEXITCODE -ne 0) { Write-Host "La compilacion fallo." -ForegroundColor Red; Read-Host "Enter para salir"; exit 1 }

# ---------- 4. Cloudflared ----------
Paso "4/5 Tunel de Cloudflare"
$cf = Join-Path $carpeta "herramientas\cloudflared.exe"
if (-not (Test-Path $cf)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $cf) | Out-Null
  Write-Host "Descargando cloudflared…"
  Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile $cf
}
& $cf --version

# ---------- 5. Acceso directo ----------
Paso "5/5 Acceso directo"
$shell = New-Object -ComObject WScript.Shell
$ps1 = Join-Path $carpeta "lanzador\OpticaAzul.ps1"
$icono = Join-Path $carpeta "lanzador\optica-azul.ico"
$escritorio = [Environment]::GetFolderPath("Desktop")

function Crear-Acceso($ruta) {
  $a = $shell.CreateShortcut($ruta)
  $a.TargetPath = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
  $a.Arguments = "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File ""$ps1"""
  $a.WorkingDirectory = $carpeta
  if (Test-Path $icono) { $a.IconLocation = $icono }
  $a.Description = "Encender la pagina de Optica Azul"
  $a.Save()
}

Crear-Acceso (Join-Path $escritorio "Optica Azul.lnk")
Write-Host "Acceso directo creado en el escritorio." -ForegroundColor Green

$r = Read-Host "Encender la pagina automaticamente al prender la PC? (S/N)"
if ($r -match "^[sS]") {
  Crear-Acceso (Join-Path ([Environment]::GetFolderPath("Startup")) "Optica Azul.lnk")
  Write-Host "Se encendera sola al iniciar Windows." -ForegroundColor Green
}

Write-Host ""
Write-Host "Listo. Haz doble clic en Optica Azul del escritorio para encender la pagina." -ForegroundColor Green
Write-Host ""
Write-Host "Para actualizar en el futuro, vuelve a ejecutar este mismo comando." -ForegroundColor DarkGray
Read-Host "Enter para cerrar"
