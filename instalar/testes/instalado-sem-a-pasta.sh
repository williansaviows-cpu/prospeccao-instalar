#!/bin/bash
# instalado-sem-a-pasta.sh — prova a ponte e a extensão em lugar fixo (ordem prospeccao-instalado-sem-a-pasta@1, passos 2 e 6).
# Monta uma «casa de mentira» na pasta de rascunho (o tauri.conf.json, o Cargo.toml e o ícone da casa de verdade, os três arquivos
# da extensão que o Chrome carrega, uma ponte «de hoje» dentro da pasta da casa, e uma cópia do roteiro, às vezes com um defeito
# plantado) e roda o roteiro com os programas já compilados (--binario e --ponte-binario), sem compilar.
# NUNCA escreve em /Applications, na pasta de aplicativos do usuário, no lugar fixo de verdade nem na pasta do Chrome: o destino do
# aplicativo, o lugar fixo e a pasta do Chrome são pastas de rascunho (com espaço no nome, como o de verdade), a pasta «do sistema» é
# outra (INSTALAR_APLICATIVOS_DO_SISTEMA), a lixeira é uma pasta de rascunho (INSTALAR_LIXEIRA_DE_ENSAIO) e a pasta do usuário é uma de
# mentira (HOME). Todo programa aberto leva PROSPECCAO_DADOS numa pasta de rascunho; a ponte «em uso» do ensaio roda de dentro do
# lugar fixo de rascunho e é fechada no fim.
#
# Uso: instalado-sem-a-pasta.sh --programa <aplicativo compilado> --ponte <ponte compilada> --rascunho <pasta que já existe> [--mutante M-FP-NN]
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
    *) echo "uso: instalado-sem-a-pasta.sh --programa <aplicativo compilado> --ponte <ponte compilada> --rascunho <pasta> [--mutante ID]"; exit 2 ;;
  esac
done
[ -x "$PROGRAMA" ] && [ -x "$PONTE" ] && [ -d "$RASC" ] || { echo "uso: instalado-sem-a-pasta.sh --programa <aplicativo compilado> --ponte <ponte compilada> --rascunho <pasta> [--mutante ID]"; exit 2; }

AQUI="$(cd "$(dirname "$0")" >/dev/null 2>&1 && pwd -P)"
CASA_REAL="$(cd "$AQUI/../.." >/dev/null 2>&1 && pwd -P)"
ROTEIRO_REAL="$CASA_REAL/instalar/instalar-aplicativo.sh"
RASC="$(cd "$RASC" >/dev/null 2>&1 && pwd -P)"

# a casa de mentira, com o roteiro (mutado, se for o caso)
CASA="$RASC/casa"; mkdir -p "$CASA/instalar" "$CASA/aplicativo/icons" "$CASA/extensao/ligacao/target/release"
cp "$CASA_REAL/aplicativo/tauri.conf.json" "$CASA/aplicativo/tauri.conf.json"
cp "$CASA_REAL/aplicativo/Cargo.toml" "$CASA/aplicativo/Cargo.toml"
cp "$CASA_REAL/aplicativo/icons/icon.png" "$CASA/aplicativo/icons/icon.png"
for f in manifest.json sw.js pagina.js; do cp "$CASA_REAL/extensao/$f" "$CASA/extensao/$f"; done
cp "$PONTE" "$CASA/extensao/ligacao/target/release/prospeccao-ponte"   # a ponte «de hoje»: dentro da pasta da casa
ROTEIRO="$CASA/instalar/instalar-aplicativo.sh"
cp "$ROTEIRO_REAL" "$ROTEIRO"
mutar() { # mutar -e <expressão do sed> [-e …]: aplica ao roteiro de mentira e confere que mudou
  sed "$@" "$ROTEIRO_REAL" > "$ROTEIRO"
  if cmp -s "$ROTEIRO_REAL" "$ROTEIRO"; then echo "ERRO DO TESTE: o defeito $MUT não mudou o roteiro"; exit 2; fi
  if [ ! -s "$ROTEIRO" ] || ! bash -n "$ROTEIRO" 2>/dev/null; then echo "ERRO DO TESTE: o defeito $MUT deixou o roteiro vazio ou com erro de sintaxe"; exit 2; fi
}
case "$MUT" in
  "") ;;
  M-FP-00) printf '#!/bin/bash\nexit 0\n' > "$ROTEIRO" ;;                                  # o estado de antes: nenhum roteiro põe ponte nem extensão
  M-FP-01) mutar -e 's|^"\$PONTE_FIXA" registrar|"$CASA/extensao/ligacao/target/release/$PONTE_NOME" registrar|' ;;     # registra a ponte de dentro da pasta da casa
  M-FP-02) mutar -e 's|^"\$PONTE_FIXA" registrar|"$CASA/extensao/ligacao/target/release/$PONTE_NOME" registrar|' \
                 -e 's|^if \[ -n "\$FALHAS" \]; then echo "PARADO: o aplicativo foi instalado em \$APP e a ponte|if false; then echo "PARADO: o aplicativo foi instalado em $APP e a ponte|' ;; # idem, sem a conferência final do roteiro
  M-FP-03) mutar -e 's|cp "\$CASA/extensao/\$f" "\$MONTAGEM_L/novo/extensao/\$f"|true|' \
                 -e 's|^if \[ -n "\$FALHAS" \]; then echo "PARADO: a ponte e a extensão montadas|if false; then echo "PARADO: a ponte e a extensão montadas|' \
                 -e 's|^if \[ -n "\$FALHAS" \]; then echo "PARADO: o aplicativo foi instalado em \$APP e a ponte|if false; then echo "PARADO: o aplicativo foi instalado em $APP e a ponte|' ;; # a extensão não é copiada
  M-FP-04) mutar -e 's|^  echo "manifest.json"$|  echo "manifest.json"; return 0|' ;;                                      # só o manifest é copiado
  M-FP-05) mutar -e 's|^REG_ANTES="\$(caminho_registrado)"|[ -e "$LUGAR/ponte" ] \&\& { lixeira "$MONTAGEM_L"; echo "Instalado em: $APP"; exit 0; }; REG_ANTES="$(caminho_registrado)"|' ;; # instalar de novo não troca a ponte nem a extensão
  M-FP-06) mutar -e 's|^"\$PONTE_FIXA" registrar|[ -f "$REGISTRO" ] \|\| "$PONTE_FIXA" registrar|' ;;                    # o registro antigo não é trocado
  M-FP-07) mutar -e 's|^  if \[ "\$NOSSO_REGISTRO" = 1 \]; then$|  if false; then|' ;;                                # desfazer deixa o registro
  M-FP-08) mutar -e 's|^    for parte in ponte extensao; do$|    for parte in; do|' ;;                                     # desfazer deixa a ponte e a extensão copiadas
  M-FP-09) mutar -e 's|^  echo "Os dados|  lixeira "$HOME/Library/Application Support/prospeccao"; echo "Os dados|' ;;                  # desfazer leva os dados
  M-FP-10) mutar -e 's|^LUGAR="\${LUGAR:-\$HOME/Library/Application Support/prospeccao-chrome}"|LUGAR="$HOME/Library/Application Support/prospeccao-chrome"|' ;; # o lugar pedido é ignorado
  M-FP-11) mutar -e 's|^PASTA_CHROME="\${PASTA_CHROME:-\$HOME/Library/Application Support/Google/Chrome}"|PASTA_CHROME="$HOME/Library/Application Support/Google/Chrome"|' ;; # a pasta do Chrome pedida é ignorada
  M-FP-12) mutar -e 's|extensao/ligacao/target-instalado|extensao/ligacao/target|g' ;;                                    # a ponte compila na pasta da ponte em uso
  M-FP-13) mutar -e 's|cp "\$CASA/extensao/\$f" "\$MONTAGEM_L/novo/extensao/\$f"|cp "$CASA/extensao/$f" "$MONTAGEM_L/novo/extensao/$f" \&\& { [ "$f" = manifest.json ] \&\& sed -i "" "s/\\"version\\": \\"[^\\"]*\\"/\\"version\\": \\"0.0.1\\"/" "$MONTAGEM_L/novo/extensao/$f"; true; }|' ;; # a versão copiada não é a do manifest
  M-FP-14) mutar -e 's|^  if \[ -n "\$LIXEIRA_DE_ENSAIO" \]; then mkdir.*|  true|' ;;                                  # o que sai do lugar não vai para a lixeira
  M-FP-16) mutar -e 's|^for chave in icons action .*; do$|for chave in; do|' ;;                                          # um manifest que cita outros arquivos se instala pela metade
  M-FP-15) mutar -e 's|^  if \[ -d "\$APP" \]; then$|  if false; then|' ;;                                                    # desfazer só tira o aplicativo
  *) echo "defeito desconhecido: $MUT"; exit 2 ;;
esac
FALHAS=0; TOTAL=0
caso() { TOTAL=$((TOTAL+1)); if [ "$2" -eq 0 ]; then echo "  passou: $1"; else echo "  FALHOU: $1"; FALHAS=$((FALHAS+1)); fi; }

HOME_FALSO="$RASC/home"; LIXEIRA="$RASC/lixeira"; SISTEMA="$RASC/sistema"
L="$RASC/Application Support/prospeccao-chrome"; CR="$RASC/Application Support/Chrome"
REG="$CR/NativeMessagingHosts/com.prospeccao.ponte.json"
mkdir -p "$HOME_FALSO/Library/Application Support/prospeccao" "$LIXEIRA" "$SISTEMA" "$RASC/Application Support"
echo "dado-de-mentira" > "$HOME_FALSO/Library/Application Support/prospeccao/marcador.txt"
SOMA_DADOS="$(shasum -a 256 "$HOME_FALSO/Library/Application Support/prospeccao/marcador.txt" | awk '{print $1}')"
roteiro() { # roteiro <args…>: a saída vai para $SAIDA e o código para $RC
  SAIDA="$(HOME="$HOME_FALSO" INSTALAR_LIXEIRA_DE_ENSAIO="$LIXEIRA" INSTALAR_APLICATIVOS_DO_SISTEMA="$SISTEMA" bash "$ROTEIRO" "$@" --binario "$PROGRAMA" --ponte-binario "$PONTE" --lugar-fixo "$L" --pasta-chrome "$CR" 2>&1)"; RC=$?
}
reg() { plutil -extract path raw -o - "$REG" 2>/dev/null; }
vext() { plutil -extract version raw -o - "$1/manifest.json" 2>/dev/null; }
inode() { stat -f %i "$1" 2>/dev/null; }
esperar_arquivo() { local i=0; while [ $i -lt 100 ]; do [ -f "$1" ] && return 0; sleep 0.1; i=$((i+1)); done; return 1; }
abrir_instalado() { # abrir_instalado <app> <pasta de dados> <saída>: abre o programa de dentro do app (prova de abertura, janela escondida)
  env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin PROSPECCAO_DADOS="$2" PROSPECCAO_PROVA_DE_ABERTURA=1 PROSPECCAO_PROVA_ESPERA_SEGUNDOS=25 \
      "$1/Contents/MacOS/prospeccao-aplicativo" > "$3" 2>&1 &
  echo $!
}
esperar_texto() { local n=$(( $3 * 5 )) i=0; while [ $i -lt $n ]; do grep -qF -- "$2" "$1" 2>/dev/null && return 0; sleep 0.2; i=$((i+1)); done; return 1; }
PONTE_EM_USO=""
fechar_ponte_em_uso() { exec 3>&- 2>/dev/null; if [ -n "$PONTE_EM_USO" ]; then sleep 1; kill -9 "$PONTE_EM_USO" 2>/dev/null; wait "$PONTE_EM_USO" 2>/dev/null; PONTE_EM_USO=""; fi; }
trap fechar_ponte_em_uso EXIT

NOME="$(plutil -extract productName raw -o - "$CASA/aplicativo/tauri.conf.json")"
ID_EXT="gpepjchohkmdfanpigmaoilcgcchhehf"
V1="$(vext "$CASA/extensao")"
D1="$RASC/destino-1"; mkdir -p "$D1"; APP="$D1/$NOME.app"
echo "instalado-sem-a-pasta: roteiro ${MUT:+com o defeito plantado $MUT}${MUT:-de verdade}"

# --- a ponte «de hoje», registrada de dentro da pasta da casa (o estado que a máquina do operador tem)
HOME="$HOME_FALSO" "$CASA/extensao/ligacao/target/release/prospeccao-ponte" registrar --pasta-chrome "$CR" >/dev/null 2>&1
ANTIGO="$(reg)"
[ "$ANTIGO" = "$CASA/extensao/ligacao/target/release/prospeccao-ponte" ]; caso "ponto de partida: o registro de hoje aponta para a ponte de dentro da pasta da casa" $?

# --- 1: instalar: a ponte e a extensão vão para o lugar pedido (com espaço no nome) e o roteiro diz onde
roteiro --destino "$D1"
S=0; [ $RC -eq 0 ] || S=1
[ -x "$L/ponte/prospeccao-ponte" ] || S=1
echo "$SAIDA" | grep -qF "Ponte e extensão em: $L" || S=1
caso "instalar põe a ponte (executável) no lugar fixo pedido e diz onde" $S
S=0
for f in manifest.json sw.js pagina.js; do cmp -s "$CASA/extensao/$f" "$L/extensao/$f" || S=1; done
[ "$(vext "$L/extensao")" = "$V1" ] || S=1
caso "a extensão copiada tem os arquivos que o Chrome carrega (manifest.json, sw.js, pagina.js), iguais aos da pasta de origem, e a versão do manifest" $S
S=0; [ "$(ls "$L/extensao" | wc -l | tr -d ' ')" = "3" ] || S=1
caso "a extensão copiada leva só o que o Chrome carrega (nenhum arquivo a mais)" $S
S=0
echo "$SAIDA" | grep -qF "Carregar sem compactação" || S=1
echo "$SAIDA" | grep -qF "escolha a pasta $L/extensao" || S=1
caso "o roteiro diz à pessoa o que fazer no Chrome e a pasta da extensão" $S
S=0; ls -a "$RASC/Application Support" | grep -q "prospeccao-chrome-montagem" && S=1
caso "nenhuma sobra de montagem ao lado do lugar fixo" $S

# --- 2: o registro
cp "$REG" "$RASC/registro-de-ensaio.json" 2>/dev/null
S=0; CAM="$(reg)"
[ "$CAM" = "$L/ponte/prospeccao-ponte" ] || S=1
[ -x "$CAM" ] || S=1
caso "o registro da ponte aponta para a ponte do lugar fixo, que existe e executa" $S
S=0; case "$CAM" in "$CASA"/*) S=1 ;; esac
caso "o caminho registrado não fica dentro da pasta de origem (o registro antigo, que ficava, foi trocado)" $S
S=0
[ "$("$CAM" onde --pasta-chrome "$CR" 2>/dev/null | plutil -extract extensao raw -o - - 2>/dev/null)" = "$ID_EXT" ] || S=1
[ "$(plutil -extract allowed_origins.0 raw -o - "$REG" 2>/dev/null)" = "chrome-extension://$ID_EXT/" ] || S=1
caso "a ponte registrada responde ao «onde» e o registro aceita o identificador da extensão" $S
S=0
echo "$SAIDA" | grep -qF "O registro antigo da ponte apontava para dentro da pasta da casa" || S=1
ACHOU=0; for x in "$LIXEIRA"/.prospeccao-chrome-montagem.*/registro-anterior.json; do [ -f "$x" ] && grep -qF "$CASA/extensao/ligacao/target/release/prospeccao-ponte" "$x" && ACHOU=1; done
[ $ACHOU -eq 1 ] || S=1
caso "o registro antigo foi trocado e o roteiro diz isso (o antigo ficou guardado na lixeira)" $S
S=0; [ ! -d "$CASA/extensao/ligacao/target-instalado" ] || S=1
caso "(controle) o ensaio não compilou nada na casa de mentira" $S

# --- 3: a pasta de origem muda de lugar, ou vai para a lixeira: a ponte registrada continua existindo e respondendo
mv "$CASA" "$RASC/casa-movida"
S=0; CAM="$(reg)"
[ -x "$CAM" ] || S=1
"$CAM" onde --pasta-chrome "$CR" >/dev/null 2>&1 || S=1
[ -f "$L/extensao/manifest.json" ] && [ -f "$L/extensao/sw.js" ] && [ -f "$L/extensao/pagina.js" ] || S=1
caso "com a pasta de origem movida de lugar, a ponte registrada continua existindo e responde, e a extensão copiada segue inteira" $S
mv "$RASC/casa-movida" "$LIXEIRA/casa-na-lixeira"
S=0; CAM="$(reg)"
[ -x "$CAM" ] || S=1
"$CAM" onde --pasta-chrome "$CR" >/dev/null 2>&1 || S=1
[ -f "$L/extensao/manifest.json" ] || S=1
caso "com a pasta de origem na lixeira, a ponte registrada continua existindo e responde, e a extensão copiada segue lá" $S
mv "$LIXEIRA/casa-na-lixeira" "$CASA"

# --- 4: instalar de novo troca a ponte e a extensão (com a ponte rodando) e diz para recarregar
sed -i '' "s/\"version\": \"$V1\"/\"version\": \"0.99.0\"/" "$CASA/extensao/manifest.json"
mkdir -p "$RASC/dados-ponte"; mkfifo "$RASC/fifo"
env HOME="$HOME_FALSO" PROSPECCAO_DADOS="$RASC/dados-ponte" "$L/ponte/prospeccao-ponte" chrome-extension://teste/ < "$RASC/fifo" > /dev/null 2>&1 &
PONTE_EM_USO=$!
exec 3> "$RASC/fifo"
esperar_arquivo "$RASC/dados-ponte/ponte-extensao.json"; caso "(controle) a ponte do lugar fixo, aberta como o Chrome a abre, escuta e deixa o arquivo da porta" $?
INODE_ANTES="$(inode "$L/ponte/prospeccao-ponte")"
roteiro --destino "$D1"
S=0; [ $RC -eq 0 ] || S=1
[ "$(vext "$L/extensao")" = "0.99.0" ] || S=1
echo "$SAIDA" | grep -qF "Recarregar" || S=1
echo "$SAIDA" | grep -qF "$V1 → 0.99.0" || S=1
caso "rodado de novo troca a extensão pela da pasta de origem (versão nova) e diz para tocar em «Recarregar»" $S
S=0; [ "$(inode "$L/ponte/prospeccao-ponte")" != "$INODE_ANTES" ] || S=1
[ "$(ls "$L/ponte" | wc -l | tr -d ' ')" = "1" ] && [ "$(ls "$L" | wc -l | tr -d ' ')" = "2" ] || S=1
caso "rodado de novo troca a ponte (outro arquivo no mesmo lugar, sem sobra ao lado)" $S
S=0; kill -0 "$PONTE_EM_USO" 2>/dev/null || S=1
caso "a ponte que estava rodando não foi derrubada pela troca" $S
S=0
ACHOU=0; for x in "$LIXEIRA"/.prospeccao-chrome-montagem.*/anterior-ponte/prospeccao-ponte; do [ -f "$x" ] && [ "$(inode "$x")" = "$INODE_ANTES" ] && ACHOU=1; done
[ $ACHOU -eq 1 ] || S=1
ACHOU=0; for x in "$LIXEIRA"/.prospeccao-chrome-montagem.*/anterior-extensao/manifest.json; do [ -f "$x" ] && [ "$(vext "$(dirname "$x")")" = "$V1" ] && ACHOU=1; done
[ $ACHOU -eq 1 ] || S=1
caso "a ponte e a extensão anteriores foram para a lixeira (a ponte é o mesmo arquivo que rodava)" $S
S=0; [ "$(reg)" = "$L/ponte/prospeccao-ponte" ] || S=1
caso "depois de instalar de novo o registro segue apontando para a ponte do lugar fixo" $S
fechar_ponte_em_uso
S=0; [ ! -f "$RASC/dados-ponte/ponte-extensao.json" ] || S=1
caso "(controle) fechada a conexão, a ponte de ensaio saiu e apagou o arquivo da porta" $S

# --- 5: com o aplicativo aberto, não troca nada (nem a ponte nem a extensão) e diz isso
sed -i '' "s/\"version\": \"0.99.0\"/\"version\": \"1.0.0\"/" "$CASA/extensao/manifest.json"
mkdir -p "$RASC/dados-aberto"
P=$(abrir_instalado "$APP" "$RASC/dados-aberto" "$RASC/aberto.txt")
esperar_texto "$RASC/aberto.txt" "PROVA:" 15 || echo "  (aviso: o aplicativo de ensaio não respondeu a tempo)"
SOMA_PONTE="$(shasum -a 256 "$L/ponte/prospeccao-ponte" | awk '{print $1}')"; INODE_ANTES="$(inode "$L/ponte/prospeccao-ponte")"
roteiro --destino "$D1"
S=0; [ $RC -eq 7 ] || S=1
[ "$(vext "$L/extensao")" = "0.99.0" ] || S=1
[ "$(inode "$L/ponte/prospeccao-ponte")" = "$INODE_ANTES" ] || S=1
caso "com o aplicativo aberto o roteiro sai com 7 e não troca a ponte nem a extensão" $S
roteiro --desfazer --destino "$D1"
S=0; [ $RC -eq 7 ] || S=1; [ -d "$APP" ] || S=1; [ -x "$L/ponte/prospeccao-ponte" ] || S=1; [ -f "$REG" ] || S=1
caso "desfazer com o aplicativo aberto sai com 7 e não tira nada (nem a ponte, nem a extensão, nem o registro)" $S
kill -9 "$P" 2>/dev/null; sleep 1

# --- 6: desfazer fechado: tira o registro, manda a ponte e a extensão copiadas e o aplicativo para a lixeira, e não toca nos dados
roteiro --desfazer --destino "$D1"
S=0; [ $RC -eq 0 ] || S=1
[ ! -e "$REG" ] || S=1
caso "desfazer tira o registro da ponte do Chrome" $S
S=0; [ ! -e "$L/ponte" ] && [ ! -e "$L/extensao" ] || S=1
ACHOU=0; for x in "$LIXEIRA"/ponte-*/prospeccao-ponte; do [ -f "$x" ] && ACHOU=1; done; [ $ACHOU -eq 1 ] || S=1
ACHOU=0; for x in "$LIXEIRA"/extensao-*/manifest.json; do [ -f "$x" ] && ACHOU=1; done; [ $ACHOU -eq 1 ] || S=1
caso "desfazer manda a ponte e a extensão copiadas para a lixeira" $S
S=0; [ ! -e "$APP" ] || S=1
caso "desfazer manda também o aplicativo para a lixeira" $S
S=0
[ "$(shasum -a 256 "$HOME_FALSO/Library/Application Support/prospeccao/marcador.txt" 2>/dev/null | awk '{print $1}')" = "$SOMA_DADOS" ] || S=1
echo "$SAIDA" | grep -qF "não foram tocados" || S=1
echo "$SAIDA" | grep -qF "Remover" || S=1
caso "desfazer não toca na pasta de dados (o arquivo de dados de mentira segue igual) e diz para remover o cartão da extensão" $S
roteiro --desfazer --destino "$D1"
[ $RC -eq 9 ]; caso "desfazer sem nada instalado diz que não achou (sai com 9)" $?

# --- 7: desfazer não tira um registro que aponta para outro lugar (não é o desta instalação)
roteiro --destino "$D1"
mkdir -p "$RASC/outra-ponte"; cp "$PONTE" "$RASC/outra-ponte/prospeccao-ponte"
HOME="$HOME_FALSO" "$RASC/outra-ponte/prospeccao-ponte" registrar --pasta-chrome "$CR" >/dev/null 2>&1
roteiro --desfazer --destino "$D1"
S=0; [ $RC -eq 0 ] || S=1
[ -f "$REG" ] && [ "$(reg)" = "$RASC/outra-ponte/prospeccao-ponte" ] || S=1
[ ! -e "$L/ponte" ] || S=1
echo "$SAIDA" | grep -qF "aponta para outro lugar" || S=1
caso "desfazer deixa como está um registro que aponta para outro lugar, e diz isso, e tira a ponte e a extensão copiadas" $S

# --- 8: um manifest que cita arquivos que o roteiro não copia (ícones, página de opções…) não se instala pela metade
cp "$CASA/extensao/manifest.json" "$RASC/manifest-guardado.json"
sed -i '' 's|"manifest_version": 3,|"manifest_version": 3, "icons": {"16": "icone.png"},|' "$CASA/extensao/manifest.json"
roteiro --destino "$D1"
S=0; [ $RC -eq 2 ] || S=1
echo "$SAIDA" | grep -qF "tem «icons»" || S=1
[ ! -e "$APP" ] && [ ! -e "$L/ponte" ] && [ ! -e "$L/extensao" ] && [ "$(reg)" = "$RASC/outra-ponte/prospeccao-ponte" ] || S=1
caso "um manifest que cita arquivos que o roteiro não copia (icons) é recusado com 2, antes de pôr qualquer coisa" $S
cp "$RASC/manifest-guardado.json" "$CASA/extensao/manifest.json"

# --- 9: a compilação da ponte vai para a pasta própria, nunca para a da ponte em uso
S=0
grep -q 'COMPILACAO_PONTE="${COMPILACAO_PONTE:-$CASA/extensao/ligacao/target-instalado}"' "$ROTEIRO" || S=1
grep -q -- '--target-dir "$COMPILACAO_PONTE"' "$ROTEIRO" || S=1
grep -v '^ *#' "$ROTEIRO" | grep -qE 'ligacao/target([^-]|")' && S=1
caso "a ponte compila na pasta própria (ligacao/target-instalado), nunca na da ponte em uso (ligacao/target)" $S

echo "instalado-sem-a-pasta: $((TOTAL-FALHAS)) de $TOTAL casos passaram"
if [ -n "$MUT" ]; then
  if [ "$FALHAS" -gt 0 ]; then echo "defeito $MUT: PEGO ($FALHAS caso(s) falharam)"; exit 0; fi
  echo "defeito $MUT: VIVO (todos os casos passaram)"; exit 1
fi
[ "$FALHAS" -eq 0 ]
