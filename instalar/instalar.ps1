# instalar.ps1 — instala UMA dependência da lista (dependencias.json), no Windows, na pasta do usuário.
# Só usa o Windows PowerShell 5.1 que vem no Windows 10 e 11.
# ESTADO: escrito pela documentação oficial; rodado só na nuvem (Windows Server), só a conferência da soma.
#         Não testado em máquina Windows de verdade.
#
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File instalar.ps1 -Id rust
#      ... -Id rust -SoConferirSoma       baixa e confere a soma; NÃO executa nada
#      ... -Id rust -EnsaioSomaErrada     ensaio: finge que a soma gravada é outra; o roteiro TEM de parar
#
# Saídas: 0 instalado/conferido; 2 uso errado, fora da lista ou falta pré-requisito; 3 soma não bate;
#         4 o PATH do usuário ou um perfil do PowerShell mudou; 5 conferência final falhou; 6 falha de download.
param([Parameter(Mandatory = $true)][string]$Id, [switch]$SoConferirSoma, [switch]$EnsaioSomaErrada)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$lista = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'dependencias.json') | ConvertFrom-Json

$arq = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) { $arq = $env:PROCESSOR_ARCHITEW6432 }
switch ($arq) { 'AMD64' { $chave = 'windows_x64' } 'ARM64' { $chave = 'windows_arm64' } default { "PARADO: processador $arq fora da lista"; exit 2 } }

$dep = $lista.dependencias | Where-Object { $_.id -eq $Id } | Select-Object -First 1
if (-not $dep) { "PARADO: '$Id' não está na lista"; exit 2 }
if ($dep.instalacao_automatica -eq $false) {
  "PARADO: '$Id' não se instala por este roteiro (instalacao_automatica = false)."
  "Quem instala é a PESSOA, com o passo da lista:"
  "  baixar de:  $($dep.fontes.windows.url)"
  "  conferir o arquivo: $($dep.fontes.windows.conferencia)"
  "  instalar:   $($dep.fontes.windows.instalar)"
  "  conferir:   $($dep.fontes.windows.conferir)"
  exit 2
}
$f = $dep.fontes.$chave
if (-not $f -or -not $f.url -or -not $f.soma_url -or -not $f.sha256) { "PARADO: '$Id' não tem fonte para $chave na lista"; exit 2 }
if (-not $f.url.StartsWith('https://')) { "PARADO: endereço sem https"; exit 2 }
if (([Uri]$f.url).Host -ne ([Uri]$f.soma_url).Host) { "PARADO: a soma não vem da mesma fonte do arquivo"; exit 2 }

$somaLista = $f.sha256.ToLower()
if ($EnsaioSomaErrada) { $somaLista = '0' * 64; 'ENSAIO: a soma gravada foi trocada por zeros; o esperado é o roteiro parar sem executar nada.' }

$tmp = Join-Path $env:TEMP ("instalar-$Id-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
$arquivo = Join-Path $tmp ([IO.Path]::GetFileName(([Uri]$f.url).AbsolutePath))
"sistema: $chave · dependência: $Id"
"baixando: $($f.url)"
try {
  Invoke-WebRequest -UseBasicParsing -Uri $f.url -OutFile $arquivo
  $somaPubTexto = (Invoke-WebRequest -UseBasicParsing -Uri $f.soma_url).Content
} catch { "PARADO: falha de download: $($_.Exception.Message)"; exit 6 }
if ($somaPubTexto -is [byte[]]) { $somaPubTexto = [Text.Encoding]::ASCII.GetString($somaPubTexto) }
$somaPub = ($somaPubTexto.Trim() -split '\s+')[0].ToLower()
$somaCalc = (Get-FileHash -Algorithm SHA256 -Path $arquivo).Hash.ToLower()
"arquivo:        $arquivo ($((Get-Item $arquivo).Length) bytes)"
"soma calculada: $somaCalc"
"soma publicada: $somaPub  ($($f.soma_url))"
"soma na lista:  $somaLista"
if ($somaCalc -ne $somaPub -or $somaCalc -ne $somaLista) {
  'PARADO: a soma NÃO bate. Nada foi executado. Não tente de novo por outro endereço; avise a pessoa.'
  exit 3
}
'soma: confere (as três iguais)'
if ($SoConferirSoma) { 'modo só-conferir: nada foi executado.'; exit 0 }

# pré-requisitos
foreach ($req in @($f.requer_antes)) {
  if (-not $req) { continue }
  $estado = (& (Join-Path $PSScriptRoot 'reconhecer-maquina.ps1') -Json | ConvertFrom-Json).instalado.$req.estado
  if ($estado -ne 'ok') { "PARADO: falta '$req' antes de '$Id'. Veja INSTALAR.md (é a PESSOA quem instala)."; exit 2 }
}

function Retrato {
  $p = [Environment]::GetEnvironmentVariable('Path', 'User')
  $perfis = @($PROFILE.CurrentUserAllHosts, $PROFILE.CurrentUserCurrentHost) | ForEach-Object { if (Test-Path $_) { "$_ $((Get-Item $_).LastWriteTimeUtc.Ticks)" } else { "$_ ausente" } }
  return "PATH=$p`n" + ($perfis -join "`n")
}
$antes = Retrato
"executando: $arquivo $($dep.argumentos_instalar -join ' ')"
& $arquivo @($dep.argumentos_instalar)
"código de saída do instalador: $LASTEXITCODE"
$depois = Retrato
if ($antes -ne $depois) { 'ALERTA: o PATH do usuário ou um perfil do PowerShell mudou durante a instalação.'; exit 4 }
'PATH do usuário e perfis do PowerShell: nada mudou.'

$cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
$saida = (& $cargo --version) 2>&1
"conferência: $cargo --version -> $saida"
if ("$saida".StartsWith($dep.conferir_espera)) { "OK: $Id instalado e conferido"; exit 0 }
"FALHOU: esperava começar com '$($dep.conferir_espera)'"; exit 5
