# Óptica Azul — lanzador con ventana.
# Enciende el servidor de la página en esta computadora, abre un túnel de
# Cloudflare y muestra la dirección pública para entrar desde cualquier
# dispositivo. Al cerrar la ventana (o pulsar «Apagar») se detiene todo.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$Raiz = Split-Path -Parent $PSScriptRoot
$Puerto = 3000
$Cloudflared = Join-Path $Raiz 'herramientas\cloudflared.exe'
$Logs = Join-Path $Raiz 'data\logs'
$LogServidor = Join-Path $Logs 'servidor.log'
$LogTunel = Join-Path $Logs 'tunel.log'
New-Item -ItemType Directory -Force -Path $Logs | Out-Null

function Mensaje($texto, $icono = 'Information') {
  [System.Windows.Forms.MessageBox]::Show($texto, 'Óptica Azul', 'OK', $icono) | Out-Null
}

# ---------- una sola copia abierta ----------
$creado = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\OpticaAzulLanzador', [ref]$creado)
if (-not $creado) { Mensaje 'Óptica Azul ya está encendida en esta computadora.'; exit }

# ---------- requisitos ----------
$Node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $Node) { Mensaje "No se encontró Node.js.`nEjecuta primero «Instalar Optica Azul.bat»." 'Error'; exit }
if (-not (Test-Path $Cloudflared)) { Mensaje "Falta herramientas\cloudflared.exe.`nEjecuta primero «Instalar Optica Azul.bat»." 'Error'; exit }
if (-not (Test-Path (Join-Path $Raiz 'dist\index.html'))) { Mensaje "La página no está compilada.`nEjecuta primero «Instalar Optica Azul.bat»." 'Error'; exit }

$ocupado = Get-NetTCPConnection -LocalPort $Puerto -State Listen -ErrorAction SilentlyContinue
if ($ocupado) { Mensaje "El puerto $Puerto ya está en uso por otro programa.`nCiérralo e inténtalo de nuevo." 'Warning'; exit }

# ---------- que la PC no se suspenda mientras la página esté encendida ----------
Add-Type -Namespace OpticaAzul -Name Energia -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);
'@
$ES_CONTINUOUS = [uint32]'0x80000000'
$ES_SYSTEM_REQUIRED = [uint32]'0x00000001'
[OpticaAzul.Energia]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) | Out-Null

# ---------- procesos ----------
$script:servidor = $null
$script:tunel = $null
$script:url = $null
$script:reinicios = 0

function Iniciar-Proceso($archivo, $argumentos, $log) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $env:ComSpec
  $psi.Arguments = '/d /c ""' + $archivo + '" ' + $argumentos + ' >> "' + $log + '" 2>&1"'
  $psi.WorkingDirectory = $Raiz
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.EnvironmentVariables['PORT'] = "$Puerto"
  $psi.EnvironmentVariables['TRUST_PROXY'] = '1'
  $psi.EnvironmentVariables['COOKIE_SECURE'] = '1'
  return [System.Diagnostics.Process]::Start($psi)
}

function Detener-Proceso($p) {
  if ($p -and -not $p.HasExited) {
    & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null
  }
}

function Iniciar-Servidor {
  Add-Content -Path $LogServidor -Value "`r`n==== $(Get-Date -Format s) Encendiendo servidor ===="
  $script:servidor = Iniciar-Proceso $Node '--disable-warning=ExperimentalWarning server.js' $LogServidor
}

function Iniciar-Tunel {
  $script:url = $null
  Set-Content -Path $LogTunel -Value "==== $(Get-Date -Format s) Abriendo túnel ===="
  $script:tunel = Iniciar-Proceso $Cloudflared "tunnel --no-autoupdate --url http://localhost:$Puerto" $LogTunel
}

function Apagar-Todo {
  Detener-Proceso $script:tunel
  Detener-Proceso $script:servidor
  [OpticaAzul.Energia]::SetThreadExecutionState($ES_CONTINUOUS) | Out-Null
}

# ---------- ventana ----------
$azul = [System.Drawing.Color]::FromArgb(11, 25, 44)
$electrico = [System.Drawing.Color]::FromArgb(37, 99, 235)
$fuente = New-Object System.Drawing.Font('Segoe UI', 10)

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Óptica Azul — Servidor'
$form.Size = New-Object System.Drawing.Size(520, 450)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.BackColor = [System.Drawing.Color]::White
$form.Font = $fuente
$icono = Join-Path $PSScriptRoot 'optica-azul.ico'
if (Test-Path $icono) { $form.Icon = New-Object System.Drawing.Icon($icono) }

$titulo = New-Object System.Windows.Forms.Label
$titulo.Text = 'Óptica Azul'
$titulo.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 18)
$titulo.ForeColor = $azul
$titulo.Location = New-Object System.Drawing.Point(24, 18)
$titulo.AutoSize = $true
$form.Controls.Add($titulo)

$estado = New-Object System.Windows.Forms.Label
$estado.Text = '● Encendiendo…'
$estado.ForeColor = [System.Drawing.Color]::DarkOrange
$estado.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 11)
$estado.Location = New-Object System.Drawing.Point(26, 62)
$estado.AutoSize = $true
$form.Controls.Add($estado)

$etiqueta = New-Object System.Windows.Forms.Label
$etiqueta.Text = 'Dirección para entrar desde cualquier dispositivo:'
$etiqueta.Location = New-Object System.Drawing.Point(26, 98)
$etiqueta.AutoSize = $true
$form.Controls.Add($etiqueta)

$enlace = New-Object System.Windows.Forms.LinkLabel
$enlace.Text = 'Preparando la dirección…'
$enlace.Location = New-Object System.Drawing.Point(26, 124)
$enlace.Size = New-Object System.Drawing.Size(460, 48)
$enlace.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 10.5)
$enlace.LinkColor = $electrico
$enlace.add_LinkClicked({ if ($script:url) { Start-Process $script:url } })
$form.Controls.Add($enlace)

function Boton($texto, $x, $y, $ancho, $principal) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $texto
  $b.Location = New-Object System.Drawing.Point($x, $y)
  $b.Size = New-Object System.Drawing.Size($ancho, 40)
  $b.FlatStyle = 'Flat'
  $b.Cursor = 'Hand'
  if ($principal) { $b.BackColor = $electrico; $b.ForeColor = [System.Drawing.Color]::White; $b.FlatAppearance.BorderSize = 0 }
  else { $b.BackColor = [System.Drawing.Color]::FromArgb(238, 242, 247); $b.ForeColor = $azul; $b.FlatAppearance.BorderSize = 0 }
  $b.Enabled = $false
  $form.Controls.Add($b)
  return $b
}

$btnCopiar = Boton 'Copiar enlace' 26 182 148 $true
$btnAbrir = Boton 'Abrir página' 182 182 148 $false
$btnWhatsapp = Boton 'Enviar por WhatsApp' 338 182 148 $false
$btnPanel = Boton 'Panel de gerencia' 26 230 228 $false
$btnProgramador = Boton 'Panel del programador' 258 230 228 $false
$btnInstalar = Boton 'Instalar en otra PC' 26 278 460 $false

$btnApagar = New-Object System.Windows.Forms.Button
$btnApagar.Text = 'Apagar la página'
$btnApagar.Location = New-Object System.Drawing.Point(26, 330)
$btnApagar.Size = New-Object System.Drawing.Size(460, 40)
$btnApagar.FlatStyle = 'Flat'
$btnApagar.FlatAppearance.BorderSize = 0
$btnApagar.BackColor = $azul
$btnApagar.ForeColor = [System.Drawing.Color]::White
$btnApagar.Cursor = 'Hand'
$form.Controls.Add($btnApagar)

$nota = New-Object System.Windows.Forms.Label
$nota.Text = 'Mientras esta ventana esté abierta la página funciona. No apagues la PC.'
$nota.ForeColor = [System.Drawing.Color]::DimGray
$nota.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
$nota.Location = New-Object System.Drawing.Point(26, 378)
$nota.AutoSize = $true
$form.Controls.Add($nota)

$btnCopiar.add_Click({ if ($script:url) { [System.Windows.Forms.Clipboard]::SetText($script:url); $btnCopiar.Text = '¡Copiado!' } })
$btnAbrir.add_Click({ if ($script:url) { Start-Process $script:url } })
$btnWhatsapp.add_Click({ if ($script:url) { Start-Process ('https://wa.me/?text=' + [uri]::EscapeDataString("Mira la página de Óptica Azul: $($script:url)")) } })
$btnPanel.add_Click({ if ($script:url) { Start-Process "$($script:url)/admin" } })
$btnProgramador.add_Click({ if ($script:url) { Start-Process "$($script:url)/programador" } })
$btnInstalar.add_Click({ if ($script:url) { Start-Process "$($script:url)/instalar" } })

function Mostrar-Url($u) {
  $script:url = $u
  $enlace.Text = $u
  foreach ($b in @($btnCopiar, $btnAbrir, $btnWhatsapp, $btnPanel, $btnProgramador, $btnInstalar)) { $b.Enabled = [bool]$u }
  $btnCopiar.Text = 'Copiar enlace'
  if ($u) {
    $estado.Text = '● Encendida y disponible en internet'
    $estado.ForeColor = [System.Drawing.Color]::ForestGreen
    try { [System.Windows.Forms.Clipboard]::SetText($u) } catch {}
  }
}

# ---------- vigilancia: reinicia lo que se caiga y detecta la dirección ----------
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1500
$timer.add_Tick({
  if ($script:servidor.HasExited) {
    $script:reinicios++
    $estado.Text = '● Reiniciando el servidor…'
    $estado.ForeColor = [System.Drawing.Color]::DarkOrange
    Iniciar-Servidor
  }
  if ($script:tunel.HasExited) {
    $estado.Text = '● Reconectando con internet…'
    $estado.ForeColor = [System.Drawing.Color]::DarkOrange
    Mostrar-Url $null
    $enlace.Text = 'Preparando una dirección nueva…'
    Iniciar-Tunel
    return
  }
  if (-not $script:url -and (Test-Path $LogTunel)) {
    $texto = Get-Content -Path $LogTunel -Raw -ErrorAction SilentlyContinue
    if ($texto -match 'Registered tunnel connection') {
      $m = [regex]::Match($texto, 'https://[a-z0-9-]+\.trycloudflare\.com')
      if ($m.Success) { Mostrar-Url $m.Value }
    }
  }
})

$btnApagar.add_Click({ $form.Close() })
$form.add_FormClosing({
  param($s, $e)
  $r = [System.Windows.Forms.MessageBox]::Show('¿Apagar la página? Nadie podrá entrar hasta que la vuelvas a encender.', 'Óptica Azul', 'YesNo', 'Question')
  if ($r -ne 'Yes') { $e.Cancel = $true; return }
  $timer.Stop()
  $estado.Text = '● Apagando…'
  Apagar-Todo
})

# ---------- actualización automática desde GitHub ----------
$RepoZip = 'https://github.com/Josephml23/Proyecto-01/archive/refs/heads/main.zip'
$Preservar = @('data', 'herramientas', 'node_modules', 'respaldos', '.git', 'dist')

function Actualizar-Proyecto {
  $estado.Text = '● Buscando actualizaciones…'
  $estado.ForeColor = [System.Drawing.Color]::DarkOrange
  $form.Show()
  [System.Windows.Forms.Application]::DoEvents()

  try {
    $zip = Join-Path $env:TEMP 'OpticaAzul-update.zip'
    $tmp = Join-Path $env:TEMP 'OpticaAzul-update'

    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri $RepoZip -OutFile $zip -TimeoutSec 30

    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $origen = (Get-ChildItem $tmp | Select-Object -First 1).FullName

    # Comparar package-lock.json para saber si hay que reinstalar dependencias
    $lockActual = Join-Path $Raiz 'package-lock.json'
    $lockNuevo = Join-Path $origen 'package-lock.json'
    $necesitaNpm = $false
    if ((Test-Path $lockActual) -and (Test-Path $lockNuevo)) {
      $necesitaNpm = (Get-FileHash $lockActual -Algorithm MD5).Hash -ne (Get-FileHash $lockNuevo -Algorithm MD5).Hash
    } elseif (Test-Path $lockNuevo) {
      $necesitaNpm = $true
    }

    # Copiar archivos nuevos sin tocar datos, herramientas ni node_modules
    $estado.Text = '● Aplicando actualizaciones…'
    [System.Windows.Forms.Application]::DoEvents()
    $archivos = Get-ChildItem $origen -Recurse -File
    foreach ($f in $archivos) {
      $relativo = $f.FullName.Substring($origen.Length + 1)
      $carpetaRaiz = $relativo.Split('\')[0]
      if ($Preservar -contains $carpetaRaiz) { continue }
      $destino = Join-Path $Raiz $relativo
      $dir = Split-Path $destino
      if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
      Copy-Item $f.FullName $destino -Force
    }

    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue

    if ($necesitaNpm) {
      $estado.Text = '● Instalando dependencias nuevas…'
      [System.Windows.Forms.Application]::DoEvents()
      & npm ci --include=dev --no-audit --no-fund 2>&1 | Out-Null
    }

    $estado.Text = '● Compilando la página…'
    [System.Windows.Forms.Application]::DoEvents()
    & npm run -s build 2>&1 | Out-Null

  } catch {
    # Sin internet o error: continuar con la versión actual
  }
}

# ---------- arranque ----------
Actualizar-Proyecto

$estado.Text = '● Encendiendo…'
$estado.ForeColor = [System.Drawing.Color]::DarkOrange
[System.Windows.Forms.Application]::DoEvents()

Iniciar-Servidor
Start-Sleep -Milliseconds 800
Iniciar-Tunel
$timer.Start()
try {
  [System.Windows.Forms.Application]::Run($form)
} finally {
  Apagar-Todo
  $mutex.ReleaseMutex()
}
