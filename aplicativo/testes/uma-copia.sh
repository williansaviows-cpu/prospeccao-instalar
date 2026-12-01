#!/bin/bash
# uma-copia.sh — prova que o aplicativo abre UMA cópia só por pasta de dados (ordem prospeccao-aplicativo-instalado-no-mac@1,
# passo 3). Usa o programa do aplicativo já compilado e a prova de abertura (a janela abre escondida, sem ir para a frente
# de ninguém). Toda cópia de ensaio roda com a pasta de dados dentro da pasta de rascunho que você passa.
#
# Uso: uma-copia.sh <programa do aplicativo> <pasta de rascunho que já existe> [--mutante M-UC-0N]
#   o programa de compilação de DEPURAÇÃO (os defeitos plantados só existem nele); com --mutante, o resultado esperado
#   é que ao menos um caso falhe (o defeito foi pego).
# Saída: 0 todos os casos passaram (ou, com --mutante, o defeito foi pego); 1 algum caso falhou (ou o defeito ficou vivo).
# Não apaga nada: quem passou a pasta de rascunho a apaga.
set -u
BIN="${1:-}"; RASC="${2:-}"; MUT=""
if [ "${3:-}" = "--mutante" ]; then MUT="${4:-}"; fi
if [ ! -x "$BIN" ] || [ ! -d "$RASC" ]; then echo "uso: uma-copia.sh <programa do aplicativo> <pasta de rascunho> [--mutante ID]"; exit 2; fi

FALHAS=0; TOTAL=0
PIDS=""
caso() { # caso <nome> <0 se passou>
  TOTAL=$((TOTAL+1))
  if [ "$2" -eq 0 ]; then echo "  passou: $1"; else echo "  FALHOU: $1"; FALHAS=$((FALHAS+1)); fi
}
abrir() { # abrir <pasta de dados> <arquivo de saída> [espera em segundos]  -> imprime o pid
  local dados="$1" saida="$2" espera="${3:-}"
  env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin PROSPECCAO_DADOS="$dados" PROSPECCAO_PROVA_DE_ABERTURA=1 \
      ${espera:+PROSPECCAO_PROVA_ESPERA_SEGUNDOS=$espera} ${MUT:+PROSPECCAO_MUTANTE_APP=$MUT} "$BIN" > "$saida" 2>&1 &
  local p=$!; PIDS="$PIDS $p"; echo "$p"
}
esperar_texto() { # esperar_texto <arquivo> <texto> <segundos>
  local n=$(( $3 * 5 )) i=0
  while [ $i -lt $n ]; do grep -qF -- "$2" "$1" 2>/dev/null && return 0; sleep 0.2; i=$((i+1)); done
  return 1
}
esperar_fim() { # esperar_fim <pid> <segundos>: 0 se o processo terminou
  local n=$(( $2 * 5 )) i=0
  while [ $i -lt $n ]; do kill -0 "$1" 2>/dev/null || return 0; sleep 0.2; i=$((i+1)); done
  return 1
}

echo "uma-copia: $BIN${MUT:+ (defeito plantado $MUT)}"
D1="$RASC/dados-1"; D2="$RASC/dados-2"; mkdir -p "$D1" "$D2"

# 1) a primeira abre e fica aberta; a segunda, na MESMA pasta, sai sem trabalhar e chama a janela da primeira
P1=$(abrir "$D1" "$RASC/primeira.txt" 12)
esperar_texto "$RASC/primeira.txt" "PROVA:" 15; caso "a primeira cópia abre e a tela é respondida pelo motor" $?
P2=$(abrir "$D1" "$RASC/segunda.txt" 30)
esperar_fim "$P2" 6; FIM=$?
caso "a segunda cópia na mesma pasta de dados sai sozinha (sem ficar aberta)" $FIM
grep -qF "JÁ ABERTO" "$RASC/segunda.txt"; caso "a segunda diz que já está aberto" $?
if grep -qF "PROVA:" "$RASC/segunda.txt"; then caso "a segunda não chega a abrir o motor nem a tela" 1; else caso "a segunda não chega a abrir o motor nem a tela" 0; fi
esperar_texto "$RASC/primeira.txt" "PROVA-FRENTE" 4; caso "a janela da primeira foi chamada para a frente (na prova, só se diz)" $?

# 2) outra pasta de dados abre ao mesmo tempo: a trava é por pasta
P3=$(abrir "$D2" "$RASC/outra-pasta.txt")
esperar_texto "$RASC/outra-pasta.txt" "PROVA:" 8; caso "uma cópia em outra pasta de dados abre ao mesmo tempo" $?
esperar_fim "$P1" 15

# 3) fechada a primeira, uma nova abre na mesma pasta
P4=$(abrir "$D1" "$RASC/depois-de-fechar.txt")
esperar_texto "$RASC/depois-de-fechar.txt" "PROVA:" 8; caso "fechada a primeira, uma nova abre na mesma pasta" $?
esperar_fim "$P4" 8

# 4) a trava solta quando a primeira é encerrada à força (não fica trava velha)
P5=$(abrir "$D1" "$RASC/forcada.txt" 20)
esperar_texto "$RASC/forcada.txt" "PROVA:" 15
kill -9 "$P5" 2>/dev/null; esperar_fim "$P5" 4
P6=$(abrir "$D1" "$RASC/depois-da-forcada.txt")
esperar_texto "$RASC/depois-da-forcada.txt" "PROVA:" 8; caso "encerrada à força a primeira, uma nova abre (a trava não fica velha)" $?
esperar_fim "$P6" 8

for p in $PIDS; do kill -9 "$p" 2>/dev/null; done
echo "uma-copia: $((TOTAL-FALHAS)) de $TOTAL casos passaram"
if [ -n "$MUT" ]; then
  if [ "$FALHAS" -gt 0 ]; then echo "defeito $MUT: PEGO ($FALHAS caso(s) falharam)"; exit 0; fi
  echo "defeito $MUT: VIVO (todos os casos passaram)"; exit 1
fi
[ "$FALHAS" -eq 0 ]
