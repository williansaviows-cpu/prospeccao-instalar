#!/bin/bash
# instalar-aplicativo.sh — instala o sistema no Mac a partir desta pasta e deixa NADA que rode dentro dela: o aplicativo «Prospecção»
# na pasta de aplicativos, e a ponte da extensão e uma cópia da extensão do Chrome num lugar fixo do usuário.
# Só usa o que todo Mac já tem (bash, plutil, sips, iconutil, codesign, ps, lsof, awk, cmp, shasum, base64, trash) e o Rust do guia (passo 4).
#
# Uso:
#   instalar-aplicativo.sh [--destino <pasta>] [--compilacao <pasta>] [--compilacao-ponte <pasta>]
#                          instala (ou troca o que já está lá): aplicativo, ponte e cópia da extensão, com a ponte registrada no Chrome
#   instalar-aplicativo.sh --desfazer [--destino <pasta>]
#                          manda o aplicativo, a ponte e a cópia da extensão para a lixeira e tira o registro da ponte; não toca nos dados
#   instalar-aplicativo.sh ... --lugar-fixo <pasta> --pasta-chrome <pasta>     onde ficam a ponte e a extensão, e a pasta do Chrome do usuário
#   instalar-aplicativo.sh ... --binario <programa> --ponte-binario <programa>  ensaio: usa programas já compilados, sem compilar
#
# Destino do aplicativo: o que vier em --destino; sem ele, /Applications se o usuário consegue escrever lá sem senha, e senão
# ~/Applications (criada se faltar). Lugar fixo da ponte e da extensão: --lugar-fixo; sem ele, ~/Library/Application Support/prospeccao-chrome
# (ponte/prospeccao-ponte e extensao/). Pasta do Chrome: --pasta-chrome; sem ela, ~/Library/Application Support/Google/Chrome (o registro
# da ponte vai para NativeMessagingHosts/com.prospeccao.ponte.json dentro dela).
# Compilação: aplicativo em <casa>/aplicativo/target-instalado (NÃO é a pasta do ensaio da tela, <casa>/aplicativo/target) e ponte em
# <casa>/extensao/ligacao/target-instalado (NÃO é <casa>/extensao/ligacao/target, onde pode morar a ponte que já está em uso). O nome, o
# identificador e a versão do aplicativo vêm de <casa>/aplicativo/tauri.conf.json e o ícone de <casa>/aplicativo/icons/icon.png. A
# extensão copiada leva só o que o Chrome carrega (o manifest.json e os arquivos que ele cita), de <casa>/extensao. A assinatura do
# aplicativo é a local (feita nesta máquina, sem conta de desenvolvedor).
#
# Regras que este roteiro impõe (ver INSTALAR.md): nunca pede senha de administrador (não usa sudo); não mexe em arquivo de
# perfil do terminal; com o aplicativo aberto não troca nem desfaz; o que sai do lugar vai para a lixeira, nunca é apagado;
# a pasta de dados da pessoa nunca é tocada; nada que rode fica registrado dentro da pasta da casa.
#
# Saídas: 0 feito; 2 uso errado ou falta pré-requisito; 5 montou, mas a conferência do aplicativo montado, ou da ponte e da extensão,
#         falhou (nada foi posto no destino, ou, se a falha veio depois de pôr, o texto diz o que ficou); 7 o aplicativo está aberto
#         (nada foi trocado nem desfeito); 8 a compilação falhou; 9 não achei nada instalado (para desfazer).
set -u

AQUI="$(dirname "$0")"
CASA="$(cd "$AQUI/.." >/dev/null 2>&1 && pwd -P)"
CONF="$CASA/aplicativo/tauri.conf.json"
MANIFEST="$CASA/extensao/manifest.json"

DESTINO=""; COMPILACAO=""; BINARIO=""; DESFAZER=0; LUGAR=""; PASTA_CHROME=""; COMPILACAO_PONTE=""; PONTE_BINARIO=""
while [ $# -gt 0 ]; do
  case "$1" in
    --destino) DESTINO="${2:-}"; shift 2 ;;
    --compilacao) COMPILACAO="${2:-}"; shift 2 ;;
    --binario) BINARIO="${2:-}"; shift 2 ;;
    --desfazer) DESFAZER=1; shift ;;
    --lugar-fixo) LUGAR="${2:-}"; shift 2 ;;
    --pasta-chrome) PASTA_CHROME="${2:-}"; shift 2 ;;
    --compilacao-ponte) COMPILACAO_PONTE="${2:-}"; shift 2 ;;
    --ponte-binario) PONTE_BINARIO="${2:-}"; shift 2 ;;
    *) echo "uso: instalar-aplicativo.sh [--desfazer] [--destino <pasta>] [--compilacao <pasta>] [--compilacao-ponte <pasta>] [--lugar-fixo <pasta>] [--pasta-chrome <pasta>]"; exit 2 ;;
  esac
done

if [ "$(uname -s)" != "Darwin" ]; then echo "PARADO: este roteiro é do Mac; no Windows nada mudou (o aplicativo abre pelo cargo run, passo 8 do guia)"; exit 2; fi
for f in plutil sips iconutil codesign ps awk cmp shasum base64; do
  command -v "$f" >/dev/null 2>&1 || { echo "PARADO: falta a ferramenta «${f}», que todo Mac traz"; exit 2; }
done
[ -f "$CONF" ] || { echo "PARADO: não achei $CONF; este roteiro roda de dentro da pasta da casa (instalar/)"; exit 2; }

ler() { plutil -extract "$1" raw -o - "$CONF" 2>/dev/null; }
NOME="$(ler productName)"; ID="$(ler identifier)"; VERSAO="$(ler version)"; ICONE_REL="$(ler bundle.icon.0)"
EXEC="$(sed -n 's/^default-run = "\(.*\)"/\1/p' "$CASA/aplicativo/Cargo.toml" | head -1)"
if [ -z "$NOME" ] || [ -z "$ID" ] || [ -z "$VERSAO" ] || [ -z "$ICONE_REL" ] || [ -z "$EXEC" ]; then
  echo "PARADO: não consegui ler nome, identificador, versão, ícone ou programa em $CONF e aplicativo/Cargo.toml"; exit 2
fi
ICONE="$CASA/aplicativo/$ICONE_REL"

# a pasta de aplicativos do sistema; o ensaio aponta outra para nunca escrever na de verdade
SISTEMA="${INSTALAR_APLICATIVOS_DO_SISTEMA:-/Applications}"
LIXEIRA_DE_ENSAIO="${INSTALAR_LIXEIRA_DE_ENSAIO:-}"

# o lugar fixo da ponte e da extensão, e o registro da ponte no Chrome (o ensaio aponta pastas de rascunho)
PONTE_NOME="prospeccao-ponte"
LUGAR_PEDIDO="$LUGAR"; CHROME_PEDIDO="$PASTA_CHROME"   # o que veio por parâmetro (para repetir na frase de como desfazer)
LUGAR="${LUGAR:-$HOME/Library/Application Support/prospeccao-chrome}"
case "$LUGAR" in /*) ;; *) LUGAR="$PWD/$LUGAR" ;; esac   # o registro da ponte guarda o caminho como foi chamado: tem de ser inteiro
PASTA_CHROME="${PASTA_CHROME:-$HOME/Library/Application Support/Google/Chrome}"
REGISTRO="$PASTA_CHROME/NativeMessagingHosts/com.prospeccao.ponte.json"
PONTE_FIXA="$LUGAR/ponte/$PONTE_NOME"
EXT_FIXA="$LUGAR/extensao"

# manda para a lixeira (o que sai do lugar nunca é apagado)
lixeira() {
  if [ -n "$LIXEIRA_DE_ENSAIO" ]; then mkdir -p "$LIXEIRA_DE_ENSAIO" && mv "$1" "$LIXEIRA_DE_ENSAIO/$(basename "$1")-$$"; else /usr/bin/trash "$1"; fi
}

# o aplicativo em $1 (a pasta .app) está aberto? Acha os programas que rodam com o nome do aplicativo e confere, pelo número
# do arquivo (inode), se o que roda é o programa de dentro deste .app. Não compara o texto do caminho: o sistema abre o
# aplicativo com o nome «Prospecção» escrito de outro jeito (letras e acentos separados), e o `ps` ainda troca os acentos por códigos.
aberto() {
  local alvo pid
  [ -x "$1/Contents/MacOS/$EXEC" ] || return 1
  alvo="$(stat -f %i "$1/Contents/MacOS/$EXEC")"
  for pid in $(ps -axww -o pid=,command= | awk -v pat="/Contents/MacOS/$EXEC" 'index($0, pat) { print $1 }'); do
    if /usr/sbin/lsof -p "$pid" -a -d txt -Fi 2>/dev/null | awk -v a="$alvo" '/^i/ { if (substr($0, 2) == a) f = 1 } END { exit !f }'; then return 0; fi
  done
  return 1
}

versao_de() { plutil -extract CFBundleShortVersionString raw -o - "$1/Contents/Info.plist" 2>/dev/null; }

# o caminho com os links resolvidos (a pasta de cima precisa existir); falha se não existe
caminho_real() {
  local d
  [ -n "$1" ] || return 1
  d="$(cd "$(dirname "$1")" >/dev/null 2>&1 && pwd -P)" || return 1
  printf '%s/%s' "$d" "$(basename "$1")"
}
# o caminho $1 fica dentro da pasta da casa?
dentro_da_casa() {
  local r; r="$(caminho_real "$1")" || return 1
  case "$r" in "$CASA"/*) return 0 ;; esac
  return 1
}
# o caminho que o registro da ponte guarda (vazio se não há registro)
caminho_registrado() { plutil -extract path raw -o - "$REGISTRO" 2>/dev/null; }
# o registro aponta para a ponte do lugar fixo?
registro_e_do_lugar_fixo() {
  local cam real_cam fixa real_fixa
  cam="$(caminho_registrado)"; [ -n "$cam" ] || return 1
  real_cam="$(caminho_real "$cam" 2>/dev/null)"; fixa="$PONTE_FIXA"; real_fixa="$(caminho_real "$PONTE_FIXA" 2>/dev/null)"
  [ "$cam" = "$fixa" ] || { [ -n "$real_fixa" ] && [ "$cam" = "$real_fixa" ]; } || { [ -n "$real_cam" ] && { [ "$real_cam" = "$fixa" ] || { [ -n "$real_fixa" ] && [ "$real_cam" = "$real_fixa" ]; }; }; }
}
# os arquivos da extensão que o Chrome carrega, um por linha, lidos do manifest: ele mesmo, o service worker e os scripts de página
arquivos_da_extensao() {
  local i=0 j f sw
  echo "manifest.json"
  sw="$(plutil -extract background.service_worker raw -o - "$MANIFEST" 2>/dev/null)"; [ -n "$sw" ] && echo "$sw"
  while plutil -extract "content_scripts.$i" raw -o - "$MANIFEST" >/dev/null 2>&1; do
    j=0
    while f="$(plutil -extract "content_scripts.$i.js.$j" raw -o - "$MANIFEST" 2>/dev/null)"; do echo "$f"; j=$((j+1)); done
    i=$((i+1))
  done
}
# o identificador que o Chrome dá à extensão com a chave do manifest (16 primeiros bytes da soma da chave, letras de a a p)
id_da_extensao() {
  local chave; chave="$(plutil -extract key raw -o - "$MANIFEST" 2>/dev/null)"; [ -n "$chave" ] || return 1
  printf '%s' "$chave" | base64 -D 2>/dev/null | shasum -a 256 | cut -c1-32 | tr '0-9a-f' 'a-p'
}
# a ponte em $1 responde ao «onde» e diz a extensão que aceita; imprime o identificador
ponte_responde() { "$1" onde --pasta-chrome "$PASTA_CHROME" 2>/dev/null | plutil -extract extensao raw -o - - 2>/dev/null; }

# ---------------------------------------------------------------- onde fica
if [ -n "$DESTINO" ]; then
  PASTA="$DESTINO"
elif [ -w "$SISTEMA" ]; then
  PASTA="$SISTEMA"
else
  PASTA="$HOME/Applications"
fi
APP="$PASTA/$NOME.app"

# ---------------------------------------------------------------- desfazer
if [ "$DESFAZER" = 1 ]; then
  if [ -z "$DESTINO" ]; then
    # sem destino: onde estiver instalado (a pasta do sistema primeiro, depois a do usuário)
    for p in "$SISTEMA" "$HOME/Applications"; do
      if [ -d "$p/$NOME.app" ]; then APP="$p/$NOME.app"; break; fi
    done
  fi
  TEM_LUGAR=0; { [ -e "$LUGAR/ponte" ] || [ -e "$LUGAR/extensao" ]; } && TEM_LUGAR=1
  NOSSO_REGISTRO=0; registro_e_do_lugar_fixo && NOSSO_REGISTRO=1
  if [ ! -d "$APP" ] && [ "$TEM_LUGAR" = 0 ] && [ "$NOSSO_REGISTRO" = 0 ]; then
    echo "Não achei «${NOME}» instalado em $APP, nem a ponte e a extensão em $LUGAR; nada a desfazer."; exit 9
  fi
  if aberto "$APP"; then echo "O aplicativo «${NOME}» está aberto; feche-o e rode de novo. Nada foi desfeito."; exit 7; fi
  if [ -d "$APP" ]; then
    lixeira "$APP" || { echo "PARADO: não consegui mandar $APP para a lixeira"; exit 5; }
    echo "«${NOME}» foi para a lixeira: $APP"
  fi
  if [ "$NOSSO_REGISTRO" = 1 ]; then
    lixeira "$REGISTRO" || { echo "PARADO: não consegui tirar o registro da ponte ($REGISTRO)"; exit 5; }
    echo "O registro da ponte no Chrome foi tirado (está na lixeira): $REGISTRO"
  elif [ -f "$REGISTRO" ]; then
    echo "O registro da ponte no Chrome aponta para outro lugar ($(caminho_registrado)); não é o desta instalação e ficou como está."
  fi
  if [ "$TEM_LUGAR" = 1 ]; then
    for parte in ponte extensao; do
      if [ -e "$LUGAR/$parte" ]; then lixeira "$LUGAR/$parte" || { echo "PARADO: não consegui mandar $LUGAR/$parte para a lixeira"; exit 5; }; fi
    done
    rmdir "$LUGAR" 2>/dev/null
    echo "A ponte e a cópia da extensão ($LUGAR) foram para a lixeira. No Chrome, em chrome://extensions, toque em «Remover» no cartão da extensão."
  fi
  echo "Os dados (contatos, campanhas, conversas) não foram tocados; ficam na pasta de dados do usuário (~/Library/Application Support/prospeccao)."
  echo "As pastas de compilação (${COMPILACAO:-$CASA/aplicativo/target-instalado} e $CASA/extensao/ligacao/target-instalado) também não foram tocadas; elas só ocupam espaço (cerca de 1 GB e 0,1 GB) e podem ir para a lixeira."
  exit 0
fi

# ---------------------------------------------------------------- instalar
if aberto "$APP"; then echo "O aplicativo «${NOME}» está aberto em $APP; feche-o e rode de novo. Nada foi trocado."; exit 7; fi

[ -f "$MANIFEST" ] || { echo "PARADO: não achei $MANIFEST; este roteiro roda de dentro da pasta da casa (instalar/)"; exit 2; }
EXT_ARQUIVOS=(); while IFS= read -r f; do EXT_ARQUIVOS+=("$f"); done < <(arquivos_da_extensao)
for f in "${EXT_ARQUIVOS[@]}"; do
  [ -f "$CASA/extensao/$f" ] || { echo "PARADO: o manifest cita «${f}», mas não achei $CASA/extensao/$f"; exit 2; }
done
# o roteiro leva só o manifest, o service worker e os scripts de página; um manifest que cita outros arquivos (ícones, página de opções…) não se instala pela metade
for chave in icons action browser_action page_action options_page options_ui side_panel web_accessible_resources default_locale chrome_url_overrides devtools_page; do
  if plutil -extract "$chave" raw -o - "$MANIFEST" >/dev/null 2>&1; then
    echo "PARADO: o manifest da extensão tem «${chave}», que cita arquivos que este roteiro não copia (ele leva só o manifest.json, o service worker e os scripts de página); ajuste o roteiro antes de instalar"; exit 2
  fi
done
VERSAO_EXT="$(plutil -extract version raw -o - "$MANIFEST" 2>/dev/null)"; NOME_EXT="$(plutil -extract name raw -o - "$MANIFEST" 2>/dev/null)"
ID_EXT="$(id_da_extensao)"
if [ -z "$VERSAO_EXT" ] || [ -z "$NOME_EXT" ] || [ -z "$ID_EXT" ]; then echo "PARADO: não consegui ler nome, versão e chave da extensão em $MANIFEST"; exit 2; fi

CARGO="$HOME/.cargo/bin/cargo"; [ -x "$CARGO" ] || CARGO="$(command -v cargo || true)"
if [ -n "$BINARIO" ]; then
  [ -x "$BINARIO" ] || { echo "PARADO: $BINARIO não é um programa executável"; exit 2; }
  EXE="$BINARIO"; echo "ENSAIO: sem compilar; o programa é $EXE"
else
  [ -n "$CARGO" ] || { echo "PARADO: o Rust não está instalado; faça o passo 4 do guia (instalar/INSTALAR.md) e rode de novo"; exit 2; }
  COMPILACAO="${COMPILACAO:-$CASA/aplicativo/target-instalado}"
  echo "compilando o aplicativo em $COMPILACAO (a primeira vez leva alguns minutos)…"
  T0=$SECONDS
  if ! "$CARGO" build --release --locked --manifest-path "$CASA/aplicativo/Cargo.toml" --target-dir "$COMPILACAO" --bin "$EXEC" --features custom-protocol; then
    echo "PARADO: a compilação falhou (as últimas linhas acima dizem por quê). Nada foi posto no destino."; exit 8
  fi
  EXE="$COMPILACAO/release/$EXEC"
  echo "compilado em $((SECONDS - T0)) segundos"
  [ -x "$EXE" ] || { echo "PARADO: a compilação terminou, mas não achei $EXE"; exit 8; }
fi

if [ -n "$PONTE_BINARIO" ]; then
  [ -x "$PONTE_BINARIO" ] || { echo "PARADO: $PONTE_BINARIO não é um programa executável"; exit 2; }
  PONTE_EXE="$PONTE_BINARIO"; echo "ENSAIO: sem compilar a ponte; o programa é $PONTE_EXE"
else
  [ -n "$CARGO" ] || { echo "PARADO: o Rust não está instalado; faça o passo 4 do guia (instalar/INSTALAR.md) e rode de novo"; exit 2; }
  COMPILACAO_PONTE="${COMPILACAO_PONTE:-$CASA/extensao/ligacao/target-instalado}"
  echo "compilando a ponte da extensão em ${COMPILACAO_PONTE}…"
  T0=$SECONDS
  if ! "$CARGO" build --release --locked --manifest-path "$CASA/extensao/ligacao/Cargo.toml" --target-dir "$COMPILACAO_PONTE" --bin "$PONTE_NOME"; then
    echo "PARADO: a compilação da ponte falhou (as últimas linhas acima dizem por quê). Nada foi posto no destino."; exit 8
  fi
  PONTE_EXE="$COMPILACAO_PONTE/release/$PONTE_NOME"
  echo "ponte compilada em $((SECONDS - T0)) segundos"
  [ -x "$PONTE_EXE" ] || { echo "PARADO: a compilação da ponte terminou, mas não achei $PONTE_EXE"; exit 8; }
fi

mkdir -p "$PASTA" 2>/dev/null
[ -d "$PASTA" ] && [ -w "$PASTA" ] || { echo "PARADO: não consigo escrever em $PASTA; escolha outra com --destino"; exit 2; }
mkdir -p "$(dirname "$LUGAR")" 2>/dev/null
[ -d "$(dirname "$LUGAR")" ] && [ -w "$(dirname "$LUGAR")" ] || { echo "PARADO: não consigo escrever em $(dirname "$LUGAR"); escolha outro lugar com --lugar-fixo"; exit 2; }

# montagem numa pasta escondida do próprio destino (mesmo disco: a troca final é um mv)
MONTAGEM="$(mktemp -d "$PASTA/.prospeccao-montagem.XXXXXX")" || { echo "PARADO: não consegui criar a pasta de montagem em $PASTA"; exit 2; }
NOVO="$MONTAGEM/$NOME.app"
mkdir -p "$NOVO/Contents/MacOS" "$NOVO/Contents/Resources" "$MONTAGEM/icone.iconset"
cp "$EXE" "$NOVO/Contents/MacOS/$EXEC" && chmod 755 "$NOVO/Contents/MacOS/$EXEC"

# o ícone: tirado do arquivo do projeto, nos tamanhos que ele comporta (sem ampliar além do que ele tem)
LADO="$(sips -g pixelWidth "$ICONE" 2>/dev/null | awk '/pixelWidth/ {print $2}')"
[ -n "$LADO" ] || { echo "PARADO: não consegui ler o ícone $ICONE"; exit 5; }
for par in "16 icon_16x16" "32 icon_16x16@2x" "32 icon_32x32" "64 icon_32x32@2x" "128 icon_128x128" "256 icon_128x128@2x" "256 icon_256x256" "512 icon_256x256@2x" "512 icon_512x512"; do
  px="${par%% *}"; nome="${par#* }"
  [ "$px" -le "$LADO" ] && sips -z "$px" "$px" "$ICONE" --out "$MONTAGEM/icone.iconset/$nome.png" >/dev/null 2>&1
done
iconutil -c icns "$MONTAGEM/icone.iconset" -o "$NOVO/Contents/Resources/icone.icns" 2>/dev/null || { echo "PARADO: o macOS não montou o ícone"; exit 5; }

xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }
cat > "$NOVO/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$(xml "$NOME")</string>
  <key>CFBundleDisplayName</key><string>$(xml "$NOME")</string>
  <key>CFBundleExecutable</key><string>$(xml "$EXEC")</string>
  <key>CFBundleIdentifier</key><string>$(xml "$ID")</string>
  <key>CFBundleShortVersionString</key><string>$(xml "$VERSAO")</string>
  <key>CFBundleVersion</key><string>$(xml "$VERSAO")</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleIconFile</key><string>icone</string>
  <key>LSMinimumSystemVersion</key><string>10.15</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.business</string>
</dict>
</plist>
PLIST

# a assinatura local (feita aqui, sem conta de desenvolvedor)
codesign --force --sign - --identifier "$ID" "$NOVO" >/dev/null 2>&1 || { echo "PARADO: o macOS não assinou o aplicativo montado"; lixeira "$MONTAGEM"; exit 5; }

# conferência do que foi montado, antes de pôr no destino
FALHAS=""
plutil -lint "$NOVO/Contents/Info.plist" >/dev/null 2>&1 || FALHAS="$FALHAS Info.plist inválido;"
[ "$(plutil -extract CFBundleIdentifier raw -o - "$NOVO/Contents/Info.plist" 2>/dev/null)" = "$ID" ] || FALHAS="$FALHAS identificador diferente do tauri.conf.json;"
[ "$(versao_de "$NOVO")" = "$VERSAO" ] || FALHAS="$FALHAS versão diferente do tauri.conf.json;"
[ -s "$NOVO/Contents/Resources/icone.icns" ] || FALHAS="$FALHAS ícone ausente;"
codesign --verify --deep --strict "$NOVO" >/dev/null 2>&1 || FALHAS="$FALHAS assinatura inválida;"
codesign -dv "$NOVO" 2>&1 | grep -q "Identifier=$ID\$" || FALHAS="$FALHAS a assinatura não leva o identificador;"
if [ -n "$FALHAS" ]; then echo "PARADO: o aplicativo montado não passou na conferência:$FALHAS nada foi posto no destino."; lixeira "$MONTAGEM"; exit 5; fi

# a ponte e a cópia da extensão, montadas e conferidas antes de pôr no lugar fixo (numa pasta escondida ao lado dele)
MONTAGEM_L="$(mktemp -d "$(dirname "$LUGAR")/.prospeccao-chrome-montagem.XXXXXX")" || { echo "PARADO: não consegui criar a pasta de montagem em $(dirname "$LUGAR")"; lixeira "$MONTAGEM"; exit 2; }
mkdir -p "$MONTAGEM_L/novo/ponte" "$MONTAGEM_L/novo/extensao"
cp "$PONTE_EXE" "$MONTAGEM_L/novo/ponte/$PONTE_NOME" && chmod 755 "$MONTAGEM_L/novo/ponte/$PONTE_NOME"
for f in "${EXT_ARQUIVOS[@]}"; do
  mkdir -p "$(dirname "$MONTAGEM_L/novo/extensao/$f")" && cp "$CASA/extensao/$f" "$MONTAGEM_L/novo/extensao/$f"
done
FALHAS=""
for f in "${EXT_ARQUIVOS[@]}"; do cmp -s "$CASA/extensao/$f" "$MONTAGEM_L/novo/extensao/$f" || FALHAS="$FALHAS «${f}» da extensão não saiu igual;"; done
[ "$(plutil -extract version raw -o - "$MONTAGEM_L/novo/extensao/manifest.json" 2>/dev/null)" = "$VERSAO_EXT" ] || FALHAS="$FALHAS a versão da extensão copiada não é a do manifest;"
[ "$(ponte_responde "$MONTAGEM_L/novo/ponte/$PONTE_NOME")" = "$ID_EXT" ] || FALHAS="$FALHAS a ponte não respondeu ao «onde» com o identificador da extensão ($ID_EXT);"
if [ -n "$FALHAS" ]; then echo "PARADO: a ponte e a extensão montadas não passaram na conferência:$FALHAS nada foi posto no destino."; lixeira "$MONTAGEM"; lixeira "$MONTAGEM_L"; exit 5; fi

# a troca: a versão anterior, se houver, sai pela lixeira (nunca apagada); o aplicativo pode ter sido aberto nesse meio-tempo
TROCOU=""
if [ -d "$APP" ]; then
  if aberto "$APP"; then echo "O aplicativo «${NOME}» foi aberto durante a montagem; feche-o e rode de novo. Nada foi trocado."; lixeira "$MONTAGEM"; lixeira "$MONTAGEM_L"; exit 7; fi
  ANTES="$(versao_de "$APP")"
  mv "$APP" "$MONTAGEM/$NOME (anterior).app" || { echo "PARADO: não consegui tirar a versão anterior do lugar"; lixeira "$MONTAGEM"; lixeira "$MONTAGEM_L"; exit 5; }
  TROCOU="$ANTES"
fi
if ! mv "$NOVO" "$APP"; then
  [ -n "$TROCOU" ] && mv "$MONTAGEM/$NOME (anterior).app" "$APP"
  lixeira "$MONTAGEM_L"
  echo "PARADO: não consegui pôr o aplicativo novo em $APP; a versão anterior ficou onde estava"; exit 5
fi
lixeira "$MONTAGEM"

# a ponte e a extensão no lugar fixo: o que havia sai pela lixeira (a ponte pode estar rodando; trocar o arquivo de lugar não a derruba)
REG_ANTES="$(caminho_registrado)"
[ -f "$REGISTRO" ] && cp "$REGISTRO" "$MONTAGEM_L/registro-anterior.json"
EXT_ANTES=""; [ -f "$EXT_FIXA/manifest.json" ] && EXT_ANTES="$(plutil -extract version raw -o - "$EXT_FIXA/manifest.json" 2>/dev/null)"
mkdir -p "$LUGAR" || { echo "PARADO: o aplicativo foi instalado em $APP, mas não consegui criar $LUGAR; a ponte e a extensão não foram postas"; exit 5; }
for parte in ponte extensao; do
  if [ -e "$LUGAR/$parte" ]; then
    mv "$LUGAR/$parte" "$MONTAGEM_L/anterior-$parte" || { echo "PARADO: o aplicativo foi instalado em $APP, mas não consegui tirar $LUGAR/$parte do lugar; a ponte e a extensão não foram trocadas (a montagem nova está em $MONTAGEM_L)"; exit 5; }
  fi
  mv "$MONTAGEM_L/novo/$parte" "$LUGAR/$parte" || { echo "PARADO: o aplicativo foi instalado em $APP, mas não consegui pôr $LUGAR/$parte (a montagem nova está em $MONTAGEM_L)"; exit 5; }
done
# o registro da ponte, sempre apontando para a ponte do lugar fixo (o que havia antes, dentro da pasta da casa ou onde fosse, é trocado)
"$PONTE_FIXA" registrar --pasta-chrome "$PASTA_CHROME" >/dev/null || { echo "PARADO: o aplicativo foi instalado em $APP e a ponte e a extensão estão em $LUGAR, mas a ponte não conseguiu se registrar em $PASTA_CHROME"; exit 5; }

# conferência final, do que ficou de verdade
FALHAS=""
REG_CAM="$(caminho_registrado)"
[ -f "$REGISTRO" ] || FALHAS="$FALHAS não há registro da ponte em $REGISTRO;"
{ [ -n "$REG_CAM" ] && [ -x "$REG_CAM" ]; } || FALHAS="$FALHAS o caminho registrado não existe ou não executa ($REG_CAM);"
registro_e_do_lugar_fixo || FALHAS="$FALHAS o caminho registrado não é o da ponte do lugar fixo;"
dentro_da_casa "$REG_CAM" && FALHAS="$FALHAS o caminho registrado fica dentro da pasta da casa;"
[ "$(ponte_responde "$REG_CAM")" = "$ID_EXT" ] || FALHAS="$FALHAS a ponte registrada não respondeu ao «onde» com o identificador da extensão;"
[ "$(plutil -extract allowed_origins.0 raw -o - "$REGISTRO" 2>/dev/null)" = "chrome-extension://$ID_EXT/" ] || FALHAS="$FALHAS o registro não aceita a extensão do manifest;"
[ "$(plutil -extract version raw -o - "$EXT_FIXA/manifest.json" 2>/dev/null)" = "$VERSAO_EXT" ] || FALHAS="$FALHAS a versão da extensão copiada não é a do manifest;"
for f in "${EXT_ARQUIVOS[@]}"; do cmp -s "$CASA/extensao/$f" "$EXT_FIXA/$f" || FALHAS="$FALHAS «${f}» da extensão copiada difere do da pasta da casa;"; done
if [ -n "$FALHAS" ]; then echo "PARADO: o aplicativo foi instalado em $APP e a ponte e a extensão estão em $LUGAR, mas a conferência final falhou:$FALHAS"; exit 5; fi
lixeira "$MONTAGEM_L"

TAMANHO="$(du -sh "$APP" | awk '{print $1}')"
echo "Aplicativo montado: $NOME $VERSAO ($ID), assinatura local, $TAMANHO."
[ -n "$TROCOU" ] && echo "A versão anterior ($TROCOU) foi trocada no mesmo lugar; ela está na lixeira."
echo "Instalado em: $APP"
echo "Para abrir: dois cliques em «${NOME}» na pasta de aplicativos${DESTINO:+ ($PASTA)}, ou: open \"$APP\""
echo "Ponte e extensão em: $LUGAR"
echo "  A ponte (registrada no Chrome, conferida): $PONTE_FIXA"
echo "  A extensão «${NOME_EXT}», versão $VERSAO_EXT (identificador $ID_EXT): $EXT_FIXA"
if [ -n "$REG_ANTES" ] && [ "$REG_ANTES" != "$REG_CAM" ]; then
  if dentro_da_casa "$REG_ANTES" || case "$REG_ANTES" in "$CASA"/*) true ;; *) false ;; esac; then
    echo "O registro antigo da ponte apontava para dentro da pasta da casa ($REG_ANTES); foi trocado pelo do lugar fixo (o registro antigo está guardado na lixeira)."
  else
    echo "O registro antigo da ponte apontava para outro lugar ($REG_ANTES); foi trocado pelo do lugar fixo (o registro antigo está guardado na lixeira)."
  fi
fi
if [ -n "$EXT_ANTES" ]; then
  if [ "$EXT_ANTES" = "$VERSAO_EXT" ]; then VERSOES="a extensão segue na versão $VERSAO_EXT"; else VERSOES="extensão: $EXT_ANTES → $VERSAO_EXT"; fi
  echo "A ponte e a extensão foram trocadas pelas desta pasta ($VERSOES). No Chrome, em chrome://extensions, toque em «Recarregar» (a seta circular) no cartão «${NOME_EXT}»."
else
  echo "No Chrome (uma vez só): abra chrome://extensions, ligue «Modo do desenvolvedor» (chave no canto superior direito), toque em «Carregar sem compactação» e escolha a pasta $EXT_FIXA (na janela de escolher pasta, aperte Cmd+Shift+G, cole esse caminho e confirme)."
  echo "Se a extensão já estava carregada de outra pasta (por exemplo, da pasta da casa), toque em «Remover» no cartão antigo antes: o mesmo identificador não pode estar carregado duas vezes."
fi
echo "A pasta da casa ($CASA) pode ir para a lixeira depois disto, se você não for instalar de novo a partir dela: nada do que roda mora nela."
echo "Para desfazer: bash \"$CASA/instalar/instalar-aplicativo.sh\" --desfazer${DESTINO:+ --destino \"$DESTINO\"}${LUGAR_PEDIDO:+ --lugar-fixo \"$LUGAR_PEDIDO\"}${CHROME_PEDIDO:+ --pasta-chrome \"$CHROME_PEDIDO\"}"
