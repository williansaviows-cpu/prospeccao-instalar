#!/bin/bash
# reconhecer-maquina.sh — diz que Mac é este e o que falta da lista (dependencias.json).
# Não depende de nada instalado: só bash, uname, sw_vers, sysctl, df, plutil e xcode-select, que todo Mac tem.
# Não instala nada, não pede senha, não lê arquivo de perfil do terminal.
# Não chama python3 nem git: no Mac sem as ferramentas da Apple, esses abrem a janela de instalação.
# Não RODA o Chrome, o programa do Claude nem o do Codex: só olha se o arquivo existe (e, no Chrome,
# a versão escrita no Info.plist do aplicativo). Não abre a pasta de perfil do Chrome nem lê credencial.
#
# Uso: reconhecer-maquina.sh            -> texto
#      reconhecer-maquina.sh --json     -> formato legível por programa
# Saída: 0 sempre que conseguiu olhar (o que falta vai no texto/JSON); 2 se não é Mac.
set -u
AQUI="$(dirname "$0")"
LISTA="$AQUI/dependencias.json"
ler() { plutil -extract "$1" raw -o - "$LISTA" 2>/dev/null; }

if [ "$(uname -s)" != "Darwin" ]; then echo "este roteiro é do Mac; no Windows use reconhecer-maquina.ps1"; exit 2; fi

SO_NOME="$(sw_vers -productName)"; SO_VERSAO="$(sw_vers -productVersion)"; SO_BUILD="$(sw_vers -buildVersion)"
ARQ="$(uname -m)"
case "$ARQ" in arm64) CHAVE=mac_arm64 ;; x86_64) CHAVE=mac_x64 ;; *) CHAVE=desconhecida ;; esac
CPU="$(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo desconhecido)"
NUCLEOS="$(sysctl -n hw.ncpu 2>/dev/null || echo 0)"
MEM_BYTES="$(sysctl -n hw.memsize 2>/dev/null || echo 0)"
MEM_GB=$(( MEM_BYTES / 1073741824 ))
LIVRE_KB="$(df -k "$HOME" | awk 'NR==2{print $4}')"
LIVRE_GB=$(( LIVRE_KB / 1048576 ))

# macOS mínimo do aplicativo (Tauri: macOS 10.15 ou mais novo)
MAIOR="${SO_VERSAO%%.*}"; RESTO="${SO_VERSAO#*.}"; MENOR="${RESTO%%.*}"
if [ "$MAIOR" -gt 10 ] || { [ "$MAIOR" -eq 10 ] && [ "${MENOR:-0}" -ge 15 ]; }; then SO_OK=true; else SO_OK=false; fi

# Rust
RUST_FIXADA="$(ler dependencias.0.versao_fixada.rust)"
if [ -x "$HOME/.cargo/bin/cargo" ]; then
  RUST_ACHADA="$("$HOME/.cargo/bin/cargo" --version 2>/dev/null | awk '{print $2}')"
else RUST_ACHADA=""; fi
if [ -z "$RUST_ACHADA" ]; then RUST_ESTADO=falta
elif [ "$RUST_ACHADA" = "$RUST_FIXADA" ]; then RUST_ESTADO=ok
else RUST_ESTADO=versao_diferente; fi

# Ferramentas da Apple
if CLT_CAMINHO="$(xcode-select -p 2>/dev/null)"; then CLT_ESTADO=ok; else CLT_ESTADO=falta; CLT_CAMINHO=""; fi

# Espaço: medido em 01/12/2026 neste Mac, em pastas de rascunho e com uma pasta nova de bibliotecas baixadas
# (ordem prospeccao-instalado-sem-a-pasta@1): Rust 0,44 GB + bibliotecas baixadas 0,78 GB + aplicativo compilado
# (pasta target-instalado) 0,92 GB + ponte compilada 0,11 GB = 2,26 GB. Pedimos 3 GB livres para construir: as medidas
# arredondadas para cima, com 0,7 GB de folga para a montagem do aplicativo e o que o sistema grava no meio do caminho.
# As ferramentas de linha de comando da Apple, quando FALTAM, ocupam mais 1,82 GB depois de instaladas (a pasta
# /Library/Developer/CommandLineTools medida): nesse caso pedimos 5 GB (2 GB a mais). A conta de antes (4 GB) não as contava.
ESPACO_BASE_GB=3; ESPACO_FERRAMENTAS_GB=2
ESPACO_PEDIDO_GB=$ESPACO_BASE_GB
[ "$CLT_ESTADO" = ok ] || ESPACO_PEDIDO_GB=$((ESPACO_BASE_GB + ESPACO_FERRAMENTAS_GB))
if [ "$LIVRE_GB" -ge "$ESPACO_PEDIDO_GB" ]; then ESPACO_OK=true; else ESPACO_OK=false; fi

# Google Chrome (a extensão pede o Chrome 120 ou mais novo: minimum_chrome_version do extensao/manifest.json)
indice() { local i=0; while ler "dependencias.$i.id" >/dev/null; do [ "$(ler "dependencias.$i.id")" = "$1" ] && { echo "$i"; return; }; i=$((i+1)); done; }
CHROME_I="$(indice google-chrome)"
CHROME_MIN=""; [ -n "$CHROME_I" ] && CHROME_MIN="$(ler "dependencias.$CHROME_I.versao_minima")"
[ -n "$CHROME_MIN" ] || CHROME_MIN=120
CHROME_APP=""
for c in "/Applications/Google Chrome.app" "$HOME/Applications/Google Chrome.app"; do
  if [ -f "$c/Contents/Info.plist" ]; then CHROME_APP="$c"; break; fi
done
CHROME_VERSAO=""
if [ -n "$CHROME_APP" ]; then CHROME_VERSAO="$(plutil -extract CFBundleShortVersionString raw -o - "$CHROME_APP/Contents/Info.plist" 2>/dev/null)"; fi
if [ -z "$CHROME_APP" ]; then CHROME_ESTADO=falta
elif [ -z "$CHROME_VERSAO" ]; then CHROME_ESTADO=nao_sei
elif [ "${CHROME_VERSAO%%.*}" -ge "$CHROME_MIN" ] 2>/dev/null; then CHROME_ESTADO=ok
else CHROME_ESTADO=versao_antiga; fi
case "$CHROME_APP" in "$HOME"*) CHROME_ONDE="~${CHROME_APP#$HOME}" ;; *) CHROME_ONDE="$CHROME_APP" ;; esac

# Programas de IA (pela assinatura da pessoa; D88). Só se o arquivo existe: NÃO roda o programa.
# As mesmas pastas em que o aplicativo procura (motor/src/formas_de_ia.rs), mais o caminho de busca deste terminal.
achar() {
  local nome="$1" d
  local caminho; caminho="$(command -v "$nome" 2>/dev/null)"
  if [ -n "$caminho" ] && [ -x "$caminho" ]; then echo "$caminho"; return; fi
  for d in "$HOME/.local/bin" "$HOME/.npm-global/bin" "$HOME/.bun/bin" "$HOME/.volta/bin" /opt/homebrew/bin /usr/local/bin; do
    if [ -x "$d/$nome" ]; then echo "$d/$nome"; return; fi
  done
}
curto() { case "$1" in "$HOME"*) echo "~${1#$HOME}" ;; *) echo "$1" ;; esac; }
CLAUDE_CAMINHO="$(achar claude)"; CODEX_CAMINHO="$(achar codex)"
[ -n "$CLAUDE_CAMINHO" ] && CLAUDE_ESTADO=achado || CLAUDE_ESTADO=nao_achado
[ -n "$CODEX_CAMINHO" ] && CODEX_ESTADO=achado || CODEX_ESTADO=nao_achado
CLAUDE_CAMINHO="$(curto "$CLAUDE_CAMINHO")"; CODEX_CAMINHO="$(curto "$CODEX_CAMINHO")"

# A ponte da extensão: no lugar fixo do usuário (onde a instalação a põe)? compilada nesta pasta? registrada no Chrome deste usuário? (só se o arquivo existe)
PONTE_BIN="$AQUI/../extensao/ligacao/target/release/prospeccao-ponte"
[ -x "$PONTE_BIN" ] && PONTE_COMPILADA=true || PONTE_COMPILADA=false
[ -x "$HOME/Library/Application Support/prospeccao-chrome/ponte/prospeccao-ponte" ] && PONTE_NO_LUGAR_FIXO=true || PONTE_NO_LUGAR_FIXO=false
[ -f "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.prospeccao.ponte.json" ] && PONTE_REGISTRADA=true || PONTE_REGISTRADA=false

FALTA_CONSTRUIR=""
[ "$CLT_ESTADO" = ok ] || FALTA_CONSTRUIR="$FALTA_CONSTRUIR xcode-clt"
[ "$RUST_ESTADO" = ok ] || FALTA_CONSTRUIR="$FALTA_CONSTRUIR rust"
[ "$ESPACO_OK" = true ] || FALTA_CONSTRUIR="$FALTA_CONSTRUIR espaco-livre-${ESPACO_PEDIDO_GB}GB"
FALTA_CONSTRUIR="${FALTA_CONSTRUIR# }"

FALTA_USAR=""
[ "$SO_OK" = true ] || FALTA_USAR="$FALTA_USAR macos-10.15"
[ "$CHROME_ESTADO" = ok ] || FALTA_USAR="$FALTA_USAR google-chrome"
FALTA_USAR="${FALTA_USAR# }"

AVISOS=""
if [ "$CLAUDE_ESTADO" != achado ] && [ "$CODEX_ESTADO" != achado ]; then AVISOS="$AVISOS sem-programa-de-ia"; fi
AVISOS="${AVISOS# }"

if [ "${1:-}" = "--json" ]; then
  lista_json() { local s=""; for x in $1; do s="$s\"$x\","; done; echo "[${s%,}]"; }
  cat <<EOF
{
  "formato": 2,
  "sistema": {"familia": "mac", "nome": "$SO_NOME", "versao": "$SO_VERSAO", "build": "$SO_BUILD", "atende_minimo_do_aplicativo": $SO_OK},
  "processador": {"arquitetura": "$ARQ", "chave_da_lista": "$CHAVE", "modelo": "$CPU", "nucleos": $NUCLEOS},
  "memoria_gb": $MEM_GB,
  "espaco_livre_gb": $LIVRE_GB,
  "espaco_pedido_gb": $ESPACO_PEDIDO_GB,
  "instalado": {
    "rust": {"estado": "$RUST_ESTADO", "achada": "$RUST_ACHADA", "fixada": "$RUST_FIXADA", "caminho": "~/.cargo/bin/cargo"},
    "xcode-clt": {"estado": "$CLT_ESTADO", "caminho": "$CLT_CAMINHO"},
    "google-chrome": {"estado": "$CHROME_ESTADO", "versao": "$CHROME_VERSAO", "minima": "$CHROME_MIN", "caminho": "$CHROME_ONDE"},
    "programa-claude": {"estado": "$CLAUDE_ESTADO", "caminho": "$CLAUDE_CAMINHO", "nota": "só se o arquivo existe; a conta (pela assinatura ou não) quem confere é o aplicativo"},
    "programa-codex": {"estado": "$CODEX_ESTADO", "caminho": "$CODEX_CAMINHO", "nota": "só se o arquivo existe; a conta (pela assinatura ou não) quem confere é o aplicativo"},
    "ponte-da-extensao": {"no_lugar_fixo": $PONTE_NO_LUGAR_FIXO, "compilada": $PONTE_COMPILADA, "registrada_no_chrome": $PONTE_REGISTRADA}
  },
  "falta_para_construir": $(lista_json "$FALTA_CONSTRUIR"),
  "falta_para_usar": $(lista_json "$FALTA_USAR"),
  "avisos": $(lista_json "$AVISOS"),
  "para_usar": {"estado": "sem pacote pronto", "nota": "o pacote pronto (.dmg) ainda não existe; hoje o aplicativo se usa construído a partir da pasta (INSTALAR.md)", "sistema_atende": $SO_OK}
}
EOF
  exit 0
fi

echo "Máquina: $SO_NOME $SO_VERSAO ($SO_BUILD)"
echo "Processador: $ARQ ($CPU), $NUCLEOS núcleos  -> chave na lista: $CHAVE"
echo "Memória: $MEM_GB GB"
if [ "$CLT_ESTADO" = ok ]; then PEDIDO_NOTA="contando só o Rust, as bibliotecas e as compilações"; else PEDIDO_NOTA="contando também as ferramentas da Apple, que faltam"; fi
echo "Espaço livre na pasta do usuário: $LIVRE_GB GB (pedido para construir: $ESPACO_PEDIDO_GB GB, $PEDIDO_NOTA)"
echo "Sistema atende o mínimo do aplicativo (macOS 10.15+): $SO_OK"
echo "Rust: $RUST_ESTADO (achada: ${RUST_ACHADA:-nenhuma}; fixada na lista: $RUST_FIXADA)"
echo "Ferramentas da Apple (xcode-clt): $CLT_ESTADO ${CLT_CAMINHO}"
echo "Google Chrome: $CHROME_ESTADO (versão: ${CHROME_VERSAO:-nenhuma}; mínima: $CHROME_MIN)"
echo "Programa do Claude: $CLAUDE_ESTADO ${CLAUDE_CAMINHO}"
echo "Programa do Codex: $CODEX_ESTADO ${CODEX_CAMINHO}"
echo "Ponte da extensão: no lugar fixo=$PONTE_NO_LUGAR_FIXO, compilada nesta pasta=$PONTE_COMPILADA, registrada no Chrome=$PONTE_REGISTRADA"
if [ -z "$FALTA_CONSTRUIR" ]; then echo "Para construir: nada falta."
else echo "Para construir, falta: $FALTA_CONSTRUIR"; fi
if [ -z "$FALTA_USAR" ]; then echo "Para usar: nada falta."
else echo "Para usar, falta: $FALTA_USAR"; fi
if [ -n "$AVISOS" ]; then echo "Aviso: nenhum programa de IA achado (o do Claude ou o do Codex). Sem um deles, a IA do sistema fica desligada; o resto funciona."; fi
echo "Pacote pronto do aplicativo: ainda não existe (o aplicativo se usa construído a partir da pasta)."
exit 0
