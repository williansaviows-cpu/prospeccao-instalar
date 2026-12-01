# reconhecer-maquina.ps1 — diz que Windows é este e o que falta da lista (dependencias.json).
# Não depende de nada instalado: só o Windows PowerShell 5.1 que vem no Windows 10 e 11.
# Não RODA o Chrome, o programa do Claude nem o do Codex: só olha se o arquivo existe (e, no Chrome, a versão do arquivo).
# Não instala nada, não pede senha, não pede administrador.
# ESTADO: escrito pela documentação oficial; rodado só na nuvem (Windows Server). Não testado em máquina Windows de verdade.
#
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File reconhecer-maquina.ps1          -> texto
#      powershell -NoProfile -ExecutionPolicy Bypass -File reconhecer-maquina.ps1 -Json    -> formato legível por programa
param([switch]$Json)
$ErrorActionPreference = 'Stop'
$lista = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'dependencias.json') | ConvertFrom-Json

$so = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$arq = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) { $arq = $env:PROCESSOR_ARCHITEW6432 }
switch ($arq) { 'AMD64' { $chave = 'windows_x64' } 'ARM64' { $chave = 'windows_arm64' } default { $chave = 'desconhecida' } }
$memGb = [math]::Floor([double]$so.TotalVisibleMemorySize / 1048576)
$unidade = (Split-Path -Qualifier $env:USERPROFILE)
$disco = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$unidade'"
$livreGb = [math]::Floor([double]$disco.FreeSpace / 1073741824)

# WebView2: valor pv maior que 0.0.0.0 (documentação da Microsoft, «Detect if a WebView2 Runtime is already installed»)
$guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$chavesWv = @(
  "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$guid",
  "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$guid",
  "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$guid"
)
$wvVersao = ''
foreach ($c in $chavesWv) {
  try { $pv = (Get-ItemProperty -Path $c -Name pv -ErrorAction Stop).pv } catch { $pv = $null }
  if ($pv -and $pv -ne '0.0.0.0') { $wvVersao = $pv; break }
}
if ($wvVersao) { $wvEstado = 'ok' } else { $wvEstado = 'falta' }

# Ferramentas de compilação C++ (vswhere vem com o Visual Studio Installer)
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if ($chave -eq 'windows_arm64') { $comp = 'Microsoft.VisualStudio.Component.VC.Tools.ARM64' } else { $comp = 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64' }
$msvcCaminho = ''
if (Test-Path $vswhere) {
  $msvcCaminho = (& $vswhere -products * -requires $comp -property installationPath | Select-Object -First 1)
}
if ($msvcCaminho) { $msvcEstado = 'ok' } else { $msvcEstado = 'falta' }

# Rust
$rustFixada = $lista.dependencias[0].versao_fixada.rust
$cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
$rustAchada = ''
if (Test-Path $cargo) { $rustAchada = ((& $cargo --version) -split ' ')[1] }
if (-not $rustAchada) { $rustEstado = 'falta' } elseif ($rustAchada -eq $rustFixada) { $rustEstado = 'ok' } else { $rustEstado = 'versao_diferente' }

# Google Chrome (a extensão pede o Chrome 120 ou mais novo: minimum_chrome_version do extensao/manifest.json)
$depChrome = $lista.dependencias | Where-Object { $_.id -eq 'google-chrome' } | Select-Object -First 1
$chromeMin = 120; if ($depChrome -and $depChrome.versao_minima) { $chromeMin = [int]$depChrome.versao_minima }
$chromeExe = ''
foreach ($c in @((Join-Path ${env:ProgramFiles} 'Google\Chrome\Application\chrome.exe'), (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'), (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'))) {
  if ($c -and (Test-Path $c)) { $chromeExe = $c; break }
}
$chromeVersao = ''
if ($chromeExe) { $chromeVersao = (Get-Item $chromeExe).VersionInfo.ProductVersion }
if (-not $chromeExe) { $chromeEstado = 'falta' }
elseif (-not $chromeVersao) { $chromeEstado = 'nao_sei' }
elseif ([int]($chromeVersao.Split('.')[0]) -ge $chromeMin) { $chromeEstado = 'ok' }
else { $chromeEstado = 'versao_antiga' }

# Programas de IA (pela assinatura da pessoa; D88). Só se o arquivo existe: NÃO roda o programa.
function Achar($nome) {
  $c = Get-Command $nome -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c -and $c.Source) { return $c.Source }
  foreach ($d in @((Join-Path $env:USERPROFILE '.local\bin'), (Join-Path $env:APPDATA 'npm'))) {
    foreach ($ext in @('.exe', '.cmd', '.bat')) { $f = Join-Path $d ($nome + $ext); if (Test-Path $f) { return $f } }
  }
  return ''
}
$claudeCaminho = Achar 'claude'; $codexCaminho = Achar 'codex'
if ($claudeCaminho) { $claudeEstado = 'achado' } else { $claudeEstado = 'nao_achado' }
if ($codexCaminho) { $codexEstado = 'achado' } else { $codexEstado = 'nao_achado' }

# A ponte da extensão: compilada nesta pasta? registrada no Chrome deste usuário? (só se existe)
$ponteCompilada = Test-Path (Join-Path $PSScriptRoot '..\extensao\ligacao\target\release\prospeccao-ponte.exe')
$ponteRegistrada = Test-Path 'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.prospeccao.ponte'

# Espaço: medido no Mac em 20/11/2026 (Rust ~0,5 GB, aplicativo compilado ~1,0 GB, ponte ~0,1 GB, bibliotecas ~0,8 GB)
$espacoOk = $livreGb -ge 4
$falta = @()
if ($msvcEstado -ne 'ok') { $falta += 'msvc-build-tools' }
if ($wvEstado -ne 'ok') { $falta += 'webview2' }
if ($rustEstado -ne 'ok') { $falta += 'rust' }
if (-not $espacoOk) { $falta += 'espaco-livre-4GB' }
$faltaUsar = @()
if ($wvEstado -ne 'ok') { $faltaUsar += 'webview2' }
if ($chromeEstado -ne 'ok') { $faltaUsar += 'google-chrome' }
$avisos = @()
if ($claudeEstado -ne 'achado' -and $codexEstado -ne 'achado') { $avisos += 'sem-programa-de-ia' }

$r = [ordered]@{
  formato = 2
  sistema = [ordered]@{ familia = 'windows'; nome = $so.Caption; versao = $so.Version; build = $so.BuildNumber }
  processador = [ordered]@{ arquitetura = $arq; chave_da_lista = $chave; modelo = $cpu.Name.Trim(); nucleos = $cpu.NumberOfLogicalProcessors }
  memoria_gb = $memGb
  espaco_livre_gb = $livreGb
  instalado = [ordered]@{
    rust = [ordered]@{ estado = $rustEstado; achada = $rustAchada; fixada = $rustFixada; caminho = '%USERPROFILE%\.cargo\bin\cargo.exe' }
    'msvc-build-tools' = [ordered]@{ estado = $msvcEstado; componente = $comp }
    webview2 = [ordered]@{ estado = $wvEstado; versao = $wvVersao }
    'google-chrome' = [ordered]@{ estado = $chromeEstado; versao = $chromeVersao; minima = "$chromeMin" }
    'programa-claude' = [ordered]@{ estado = $claudeEstado; caminho = $claudeCaminho; nota = 'só se o arquivo existe; a conta quem confere é o aplicativo' }
    'programa-codex' = [ordered]@{ estado = $codexEstado; caminho = $codexCaminho; nota = 'só se o arquivo existe; a conta quem confere é o aplicativo' }
    'ponte-da-extensao' = [ordered]@{ compilada = $ponteCompilada; registrada_no_chrome = $ponteRegistrada }
  }
  falta_para_construir = $falta
  falta_para_usar = $faltaUsar
  avisos = $avisos
  para_usar = [ordered]@{ estado = 'sem pacote pronto'; nota = 'o pacote pronto (.exe) ainda não existe; hoje o aplicativo se usa construído a partir da pasta (INSTALAR.md)'; webview2 = $wvEstado }
  aviso = 'não testado em máquina Windows de verdade'
}

if ($Json) { $r | ConvertTo-Json -Depth 5; exit 0 }

"Máquina: $($so.Caption) $($so.Version) (build $($so.BuildNumber))"
"Processador: $arq ($($cpu.Name.Trim())), $($cpu.NumberOfLogicalProcessors) núcleos  -> chave na lista: $chave"
"Memória: $memGb GB"
"Espaço livre na unidade do usuário ($unidade): $livreGb GB"
"Rust: $rustEstado (achada: $rustAchada; fixada na lista: $rustFixada)"
"Ferramentas C++ da Microsoft (msvc-build-tools): $msvcEstado"
"WebView2: $wvEstado $wvVersao"
if ($falta.Count -eq 0) { 'Para construir: nada falta.' } else { "Para construir, falta: $($falta -join ' ')" }
"Google Chrome: $chromeEstado (versão: $chromeVersao; mínima: $chromeMin)"
"Programa do Claude: $claudeEstado $claudeCaminho"
"Programa do Codex: $codexEstado $codexCaminho"
"Ponte da extensão: compilada=$ponteCompilada, registrada no Chrome=$ponteRegistrada"
if ($faltaUsar.Count -eq 0) { 'Para usar: nada falta.' } else { "Para usar, falta: $($faltaUsar -join ' ')" }
if ($avisos.Count -gt 0) { 'Aviso: nenhum programa de IA achado (o do Claude ou o do Codex). Sem um deles, a IA do sistema fica desligada; o resto funciona.' }
'Pacote pronto do aplicativo: ainda não existe (o aplicativo se usa construído a partir da pasta).'
'Aviso: não testado em máquina Windows de verdade.'
exit 0
