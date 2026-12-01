#!/bin/bash
# aplicativo-instalado.sh — prova o roteiro instalar-aplicativo.sh (ordem prospeccao-aplicativo-instalado-no-mac@1, passos 2, 3 e 6).
# Monta uma «casa de mentira» na pasta de rascunho (o tauri.conf.json, o Cargo.toml e o ícone da casa de verdade, e uma cópia do
# roteiro, às vezes com um defeito plantado) e roda o roteiro com o programa do aplicativo já compilado (--binario), sem compilar.
# NUNCA escreve em /Applications nem na pasta de aplicativos do usuário: o destino é sempre uma pasta de rascunho, a pasta
# «do sistema» é outra pasta de rascunho (INSTALAR_APLICATIVOS_DO_SISTEMA), a lixeira é uma pasta de rascunho
# (INSTALAR_LIXEIRA_DE_ENSAIO) e a pasta do usuário é uma de mentira (HOME). Todo aplicativo aberto leva PROSPECCAO_DADOS numa
# pasta de rascunho e a prova de abertura (janela escondida, sem ir para a frente de ninguém).
#
# Uso: aplicativo-instalado.sh --programa <aplicativo compilado> --ponte <ponte compilada> --rascunho <pasta que já existe> [--mutante M-AI-NN]
# Saída: 0 todos os casos passaram (ou, com --mutante, o defeito foi pego); 1 algum caso falhou (ou o defeito ficou vivo); 2 uso.
# Não apaga nada: quem passou a pasta de rascunho a apaga.
set -u
PROGRAMA=""; PONTE=""; RASC=""; MUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --programa) PROGRAMA="${2:-}"; shift 2 ;;
    --ponte) PONTE="${2:-}"; shift 2 ;;
    --rascunho) RASC="${2:-}"; shift 2 ;;
    --mutante) MUT="${2:-}"; shift 2 ;;
    *) echo "uso: aplicativo-instalado.sh --programa <aplicativo compilado> --ponte <ponte compilada> --rascunho <pasta> [--mutante ID]"; exit 2 ;;
  esac
done
[ -x "$PROGRAMA" ] && [ -x "$PONTE" ] && [ -d "$RASC" ] || { echo "uso: aplicativo-instalado.sh --programa <aplicativo compilado> --ponte <ponte compilada> --rascunho <pasta> [--mutante ID]"; exit 2; }

AQUI="$(cd "$(dirname "$0")" >/dev/null 2>&1 && pwd -P)"
CASA_REAL="$(cd "$AQUI/../.." >/dev/null 2>&1 && pwd -P)"
ROTEIRO_REAL="$CASA_REAL/instalar/instalar-aplicativo.sh"

# a casa de mentira, com o roteiro (mutado, se for o caso)
CASA="$RASC/casa"; mkdir -p "$CASA/instalar" "$CASA/aplicativo/icons"
cp "$CASA_REAL/aplicativo/tauri.conf.json" "$CASA/aplicativo/tauri.conf.json"
cp "$CASA_REAL/aplicativo/Cargo.toml" "$CASA/aplicativo/Cargo.toml"
cp "$CASA_REAL/aplicativo/icons/icon.png" "$CASA/aplicativo/icons/icon.png"
mkdir -p "$CASA/extensao"; for f in manifest.json sw.js pagina.js; do cp "$CASA_REAL/extensao/$f" "$CASA/extensao/$f"; done
ROTEIRO="$CASA/instalar/instalar-aplicativo.sh"
cp "$ROTEIRO_REAL" "$ROTEIRO"
mutar() { # mutar -e <expressão do sed> [-e …]: aplica ao roteiro de mentira e confere que mudou
  sed "$@" "$ROTEIRO_REAL" > "$ROTEIRO"
  if cmp -s "$ROTEIRO_REAL" "$ROTEIRO"; then echo "ERRO DO TESTE: o defeito $MUT não mudou o roteiro"; exit 2; fi
}
case "$MUT" in
  "") ;;
  M-AI-00) printf '#!/bin/bash\nexit 0\n' > "$ROTEIRO" ;;                                 # o estado de antes: nenhum roteiro faz nada
  M-AI-01) mutar -e 's|PASTA="\$DESTINO"|PASTA="$HOME/Applications"|' ;;                       # o destino pedido é ignorado
  M-AI-02) mutar -e 's|^if \[ -d "\$APP" \]; then$|if false; then|' ;;                         # a versão anterior não é trocada
  M-AI-03) mutar -e 's|^aberto() {|aberto() { return 1;|' ;;                                  # o aplicativo aberto não é reconhecido
  M-AI-04) mutar -e 's|^codesign --force.*|true|' -e 's|^codesign --verify.*|true|' -e 's|^codesign -dv.*|true|' ;; # sem assinatura
  M-AI-05) mutar -e 's|<key>CFBundleIdentifier</key><string>\$(xml "\$ID")|<key>CFBundleIdentifier</key><string>local.outro|' ;; # identificador errado
  M-AI-06) mutar -e 's|CFBundleShortVersionString</key><string>\$(xml "\$VERSAO")|CFBundleShortVersionString</key><string>9.9.9|' ;; # versão fixa
  M-AI-07) mutar -e 's|^    lixeira "\$APP" \|\| {|    lixeira "$HOME/Library/Application Support/prospeccao"; lixeira "$APP" \|\| {|' ;; # desfazer leva os dados
  M-AI-08) mutar -e 's|^  if aberto "\$APP"; then echo "O aplicativo|  if false; then echo "O aplicativo|' ;; # desfazer com o aplicativo aberto
  M-AI-09) mutar -e 's|^elif \[ -w "\$SISTEMA" \]; then|elif false; then|' ;;                 # sem destino: nunca a pasta do sistema
  M-AI-10) mutar -e 's|^elif \[ -w "\$SISTEMA" \]; then|elif true; then|' ;;                  # sem destino: sempre a do sistema
  M-AI-11) mutar -e 's|\$CASA/aplicativo/target-instalado|$CASA/aplicativo/target|g' ;;       # compila na pasta do ensaio da tela
  M-AI-12) mutar -e 's|^  if \[ -n "\$LIXEIRA_DE_ENSAIO" \]; then mkdir.*|  true|' ;;        # o que sai do lugar não vai para a lixeira
  *) echo "defeito desconhecido: $MUT"; exit 2 ;;
esac
FALHAS=0; TOTAL=0
caso() { TOTAL=$((TOTAL+1)); if [ "$2" -eq 0 ]; then echo "  passou: $1"; else echo "  FALHOU: $1"; FALHAS=$((FALHAS+1)); fi; }

HOME_FALSO="$RASC/home"; LIXEIRA="$RASC/lixeira"; SISTEMA="$RASC/sistema"
mkdir -p "$HOME_FALSO/Library/Application Support/prospeccao" "$LIXEIRA" "$SISTEMA"
echo "dado-de-mentira" > "$HOME_FALSO/Library/Application Support/prospeccao/marcador.txt"
SOMA_DADOS="$(shasum -a 256 "$HOME_FALSO/Library/Application Support/prospeccao/marcador.txt" | awk '{print $1}')"
roteiro() { # roteiro <args…>: a saída vai para $SAIDA e o código para $RC (a ponte e a extensão vão para pastas de rascunho)
  SAIDA="$(HOME="$HOME_FALSO" INSTALAR_LIXEIRA_DE_ENSAIO="$LIXEIRA" INSTALAR_APLICATIVOS_DO_SISTEMA="$SISTEMA" bash "$ROTEIRO" "$@" --binario "$PROGRAMA" --ponte-binario "$PONTE" --lugar-fixo "$RASC/lugar-fixo" --pasta-chrome "$RASC/chrome" 2>&1)"; RC=$?
}
ver() { plutil -extract CFBundleShortVersionString raw -o - "$1/Contents/Info.plist" 2>/dev/null; }
abrir_instalado() { # abrir_instalado <app> <pasta de dados> <saída>: abre o programa de dentro do app (prova de abertura, janela escondida)
  env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin PROSPECCAO_DADOS="$2" PROSPECCAO_PROVA_DE_ABERTURA=1 PROSPECCAO_PROVA_ESPERA_SEGUNDOS=25 \
      "$1/Contents/MacOS/prospeccao-aplicativo" > "$3" 2>&1 &
  echo $!
}
esperar_texto() { local n=$(( $3 * 5 )) i=0; while [ $i -lt $n ]; do grep -qF -- "$2" "$1" 2>/dev/null && return 0; sleep 0.2; i=$((i+1)); done; return 1; }

NOME="$(plutil -extract productName raw -o - "$CASA/aplicativo/tauri.conf.json")"
ID="$(plutil -extract identifier raw -o - "$CASA/aplicativo/tauri.conf.json")"
V1="$(plutil -extract version raw -o - "$CASA/aplicativo/tauri.conf.json")"
echo "aplicativo-instalado: roteiro ${MUT:+com o defeito plantado $MUT}${MUT:-de verdade}"

# --- 1 e 2: o destino pedido é o usado; a estrutura do aplicativo montado
D1="$RASC/destino-1"; mkdir -p "$D1"; APP="$D1/$NOME.app"
roteiro --destino "$D1"
[ $RC -eq 0 ] && [ -d "$APP" ] && echo "$SAIDA" | grep -qF "Instalado em: $APP"; caso "o destino pedido é o usado (o aplicativo está nele, e o roteiro diz onde pôs)" $?
S=0
[ -x "$APP/Contents/MacOS/prospeccao-aplicativo" ] || S=1
plutil -lint "$APP/Contents/Info.plist" >/dev/null 2>&1 || S=1
[ "$(plutil -extract CFBundleIdentifier raw -o - "$APP/Contents/Info.plist" 2>/dev/null)" = "$ID" ] || S=1
[ "$(ver "$APP")" = "$V1" ] || S=1
[ "$(plutil -extract CFBundleName raw -o - "$APP/Contents/Info.plist" 2>/dev/null)" = "$NOME" ] || S=1
[ "$(plutil -extract CFBundlePackageType raw -o - "$APP/Contents/Info.plist" 2>/dev/null)" = "APPL" ] || S=1
file "$APP/Contents/Resources/icone.icns" 2>/dev/null | grep -q "Mac OS X icon" || S=1
caso "a estrutura: programa, Info.plist válido, nome, identificador e versão do tauri.conf.json, pacote de aplicativo e ícone" $S
S=0
codesign --verify --deep --strict "$APP" >/dev/null 2>&1 || S=1
codesign -dv "$APP" 2>&1 | grep -q "Identifier=$ID\$" || S=1
codesign -dv "$APP" 2>&1 | grep -q "Signature=adhoc" || S=1
caso "a assinatura é válida pelo codesign, é a local (adhoc) e leva o identificador" $S
S=0; ls -a "$D1" | grep -q "prospeccao-montagem" && S=1
caso "nenhuma sobra de montagem no destino" $S

# --- 3: a pasta de compilação própria (não a do ensaio da tela)
S=0
grep -q 'COMPILACAO="${COMPILACAO:-$CASA/aplicativo/target-instalado}"' "$ROTEIRO" || S=1
grep -q -- '--target-dir "$COMPILACAO"' "$ROTEIRO" || S=1
grep -v '^ *#' "$ROTEIRO" | grep -qE 'aplicativo/target([^-]|")' && S=1
caso "a compilação vai para a pasta própria (target-instalado), nunca para a do ensaio da tela (target)" $S

# --- 4: rodado de novo, troca a versão anterior no mesmo lugar (a anterior vai para a lixeira)
sed -i '' "s/\"version\": \"$V1\"/\"version\": \"0.2.0\"/" "$CASA/aplicativo/tauri.conf.json"
roteiro --destino "$D1"
S=0
[ $RC -eq 0 ] || S=1
[ "$(ver "$APP")" = "0.2.0" ] || S=1
[ "$(ls "$D1" | wc -l | tr -d ' ')" = "1" ] || S=1
ls -a "$D1" | grep -q "prospeccao-montagem" && S=1
echo "$SAIDA" | grep -qF "A versão anterior ($V1) foi trocada" || S=1
ACHOU=0; for x in "$LIXEIRA"/.prospeccao-montagem.*/"$NOME (anterior).app"; do [ -d "$x" ] && [ "$(ver "$x")" = "$V1" ] && ACHOU=1; done
[ $ACHOU -eq 1 ] || S=1
caso "rodado de novo troca a versão anterior no mesmo lugar (um só aplicativo, versão nova, a anterior na lixeira, sem sobra)" $S

# --- 5: com o aplicativo aberto, não troca e diz isso
sed -i '' "s/\"version\": \"0.2.0\"/\"version\": \"0.3.0\"/" "$CASA/aplicativo/tauri.conf.json"
mkdir -p "$RASC/dados-aberto"
P=$(abrir_instalado "$APP" "$RASC/dados-aberto" "$RASC/aberto.txt")
esperar_texto "$RASC/aberto.txt" "PROVA:" 15 || echo "  (aviso: o aplicativo de ensaio não respondeu a tempo)"
SOMA_ANTES="$(shasum -a 256 "$APP/Contents/Info.plist" | awk '{print $1}')"
roteiro --destino "$D1"
S=0
[ $RC -eq 7 ] || S=1
echo "$SAIDA" | grep -qF "está aberto" || S=1
[ "$(ver "$APP")" = "0.2.0" ] || S=1
[ "$(shasum -a 256 "$APP/Contents/Info.plist" | awk '{print $1}')" = "$SOMA_ANTES" ] || S=1
caso "com o aplicativo aberto o roteiro não troca, sai com 7 e diz que está aberto" $S
# 6: desfazer com o aplicativo aberto também não mexe
roteiro --desfazer --destino "$D1"
S=0; [ $RC -eq 7 ] || S=1; [ -d "$APP" ] || S=1
caso "desfazer com o aplicativo aberto não tira nada do lugar (sai com 7)" $S
kill -9 "$P" 2>/dev/null; sleep 1

# --- 7: desfazer fechado: o aplicativo vai para a lixeira e os dados não são tocados
roteiro --desfazer --destino "$D1"
S=0
[ $RC -eq 0 ] || S=1
[ ! -e "$APP" ] || S=1
ACHOU=0; for x in "$LIXEIRA"/"$NOME.app"-*; do [ -d "$x" ] && ACHOU=1; done
[ $ACHOU -eq 1 ] || S=1
caso "desfazer manda o aplicativo para a lixeira" $S
S=0
[ "$(shasum -a 256 "$HOME_FALSO/Library/Application Support/prospeccao/marcador.txt" 2>/dev/null | awk '{print $1}')" = "$SOMA_DADOS" ] || S=1
echo "$SAIDA" | grep -qF "não foram tocados" || S=1
caso "desfazer não toca na pasta de dados (o arquivo de dados de mentira segue igual) e diz isso" $S
roteiro --desfazer --destino "$D1"
[ $RC -eq 9 ]; caso "desfazer sem nada instalado diz que não achou (sai com 9)" $?

# --- 8: sem --destino: a pasta do sistema quando se escreve nela sem senha; senão a do usuário
sed -i '' "s/\"version\": \"0.3.0\"/\"version\": \"$V1\"/" "$CASA/aplicativo/tauri.conf.json"
roteiro
S=0; [ $RC -eq 0 ] && [ -d "$SISTEMA/$NOME.app" ] || S=1; [ ! -d "$HOME_FALSO/Applications/$NOME.app" ] || S=1
caso "sem destino e com escrita na pasta de aplicativos do sistema, usa a do sistema" $S
roteiro --desfazer
S=0; [ $RC -eq 0 ] && [ ! -d "$SISTEMA/$NOME.app" ] || S=1
caso "desfazer sem destino acha o aplicativo onde ele está" $S
chmod 555 "$SISTEMA"
roteiro
S=0; [ $RC -eq 0 ] && [ -d "$HOME_FALSO/Applications/$NOME.app" ] || S=1; [ ! -d "$SISTEMA/$NOME.app" ] || S=1
caso "sem destino e sem escrita na pasta do sistema, usa ~/Applications (criada) sem pedir senha" $S
chmod 755 "$SISTEMA"

# --- 9: o aplicativo montado, aberto como o sistema abre (open), com a pasta de dados de rascunho, responde; a segunda cópia sai
APP2="$HOME_FALSO/Applications/$NOME.app"
if [ -d "$APP2" ]; then
  mkdir -p "$RASC/dados-open"
  OPEN=(env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin /usr/bin/open -n -g --env "PROSPECCAO_DADOS=$RASC/dados-open" --env PROSPECCAO_PROVA_DE_ABERTURA=1)
  "${OPEN[@]}" --env PROSPECCAO_PROVA_ESPERA_SEGUNDOS=12 --stdout "$RASC/open-1.txt" --stderr "$RASC/open-1.err" "$APP2"
  esperar_texto "$RASC/open-1.txt" "PROVA:" 20; caso "o aplicativo montado, aberto pelo sistema (open) com a pasta de dados de rascunho, responde" $?
  "${OPEN[@]}" --stdout "$RASC/open-2.txt" --stderr "$RASC/open-2.err" "$APP2"
  esperar_texto "$RASC/open-2.txt" "JÁ ABERTO" 10; caso "uma segunda cópia aberta na mesma pasta de dados diz que já está aberto e sai (aberta pelo sistema)" $?
  S=0; grep -qF "PROVA:" "$RASC/open-2.txt" && S=1; caso "a segunda cópia não chega a abrir o motor" $S
  esperar_texto "$RASC/open-1.txt" "PROVA-FRENTE" 5; caso "a primeira recebe o pedido de janela da segunda" $?
fi

echo "aplicativo-instalado: $((TOTAL-FALHAS)) de $TOTAL casos passaram"
if [ -n "$MUT" ]; then
  if [ "$FALHAS" -gt 0 ]; then echo "defeito $MUT: PEGO ($FALHAS caso(s) falharam)"; exit 0; fi
  echo "defeito $MUT: VIVO (todos os casos passaram)"; exit 1
fi
[ "$FALHAS" -eq 0 ]
