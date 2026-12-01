#!/bin/bash
# espaco.sh — prova a conferência de espaço de reconhecer-maquina.sh (ordem prospeccao-instalado-sem-a-pasta@1, passos 4 e 6).
# O roteiro pede um espaço livre para construir; quando as ferramentas de linha de comando da Apple FALTAM, pede mais (elas ocupam
# 1,82 GB depois de instaladas). O teste roda uma cópia do roteiro (às vezes com um defeito plantado) com um `df` e um `xcode-select`
# de mentira, postos à frente no caminho de busca: o espaço livre e a presença das ferramentas são os que o teste manda.
# Nada é instalado, nada é escrito fora da pasta de rascunho; o roteiro não roda o Chrome nem os programas de IA.
#
# Uso: espaco.sh --rascunho <pasta que já existe> [--mutante M-ES-NN]
# Saída: 0 todos os casos passaram (ou, com --mutante, o defeito foi pego); 1 algum caso falhou (ou o defeito ficou vivo); 2 uso.
# Não apaga nada: quem passou a pasta de rascunho a apaga.
set -u
RASC=""; MUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --rascunho) RASC="${2:-}"; shift 2 ;;
    --mutante) MUT="${2:-}"; shift 2 ;;
    *) echo "uso: espaco.sh --rascunho <pasta> [--mutante ID]"; exit 2 ;;
  esac
done
[ -d "$RASC" ] || { echo "uso: espaco.sh --rascunho <pasta> [--mutante ID]"; exit 2; }
AQUI="$(cd "$(dirname "$0")" >/dev/null 2>&1 && pwd -P)"
REAL="${ESPACO_ROTEIRO:-$AQUI/../reconhecer-maquina.sh}"   # o roteiro provado (só o teste de «falha antes» aponta outro)

PASTA="$RASC/instalar"; mkdir -p "$PASTA" "$RASC/shim" "$RASC/home"
cp "$AQUI/../dependencias.json" "$PASTA/dependencias.json"
SCRIPT="$PASTA/reconhecer-maquina.sh"
mutar() { sed "$@" "$REAL" > "$SCRIPT"; if cmp -s "$REAL" "$SCRIPT"; then echo "ERRO DO TESTE: o defeito $MUT não mudou o roteiro"; exit 2; fi; if [ ! -s "$SCRIPT" ] || ! bash -n "$SCRIPT" 2>/dev/null; then echo "ERRO DO TESTE: o defeito $MUT deixou o roteiro vazio ou com erro de sintaxe"; exit 2; fi; }
cp "$REAL" "$SCRIPT"
case "$MUT" in
  "") ;;
  M-ES-00) sed -e 's|^\[ "\$CLT_ESTADO" = ok \] .. ESPACO_PEDIDO_GB=.*||' -e 's|^ESPACO_BASE_GB=3; ESPACO_FERRAMENTAS_GB=2|ESPACO_BASE_GB=4; ESPACO_FERRAMENTAS_GB=0|' "$REAL" > "$SCRIPT" ;; # o estado de antes: 4 GB, sem contar as ferramentas
  M-ES-01) mutar -e 's|^\[ "\$CLT_ESTADO" = ok \] .. ESPACO_PEDIDO_GB=.*|true|' ;;                             # nunca conta as ferramentas da Apple
  M-ES-02) mutar -e 's|^ESPACO_BASE_GB=3;|ESPACO_BASE_GB=4;|' ;;                                                 # o pedido volta a 4 GB
  M-ES-03) mutar -e 's|espaco-livre-\${ESPACO_PEDIDO_GB}GB|espaco-livre-4GB|' ;;                                 # a lista diz um número que não é o pedido
  M-ES-04) mutar -e 's|-ge "\$ESPACO_PEDIDO_GB"|-gt "$ESPACO_PEDIDO_GB"|' ;;                                    # exatamente o pedido não basta
  M-ES-05) mutar -e 's|^ESPACO_BASE_GB=3; ESPACO_FERRAMENTAS_GB=2|ESPACO_BASE_GB=3; ESPACO_FERRAMENTAS_GB=1|' ;; # conta as ferramentas pela metade
  *) echo "defeito desconhecido: $MUT"; exit 2 ;;
esac

FALHAS=0; TOTAL=0
caso() { TOTAL=$((TOTAL+1)); if [ "$2" -eq 0 ]; then echo "  passou: $1"; else echo "  FALHOU: $1"; FALHAS=$((FALHAS+1)); fi; }

# o espaço livre e as ferramentas da Apple de mentira
cat > "$RASC/shim/df" <<'S'
#!/bin/bash
echo "Filesystem 1024-blocks Used Available Capacity Mounted on"
echo "/dev/falso 999999999 1 ${FALSO_LIVRE_KB} 1% /"
S
cat > "$RASC/shim/xcode-select" <<'S'
#!/bin/bash
if [ "${FALSO_FERRAMENTAS:-ok}" = ok ]; then echo "/Library/Developer/CommandLineTools"; exit 0; fi
echo "xcode-select: error: unable to get active developer directory" >&2; exit 2
S
chmod 755 "$RASC/shim/df" "$RASC/shim/xcode-select"
gb() { echo $(( $1 * 1048576 )); }                       # GB para KB
# rodar <GB livres> <ok|falta> <--json|texto>: a saída vai para $SAIDA
rodar() {
  local arg=""; [ "$3" = "--json" ] && arg="--json"
  SAIDA="$(HOME="$RASC/home" PATH="$RASC/shim:$PATH" FALSO_LIVRE_KB="$(gb "$1")" FALSO_FERRAMENTAS="$2" bash "$SCRIPT" $arg 2>&1)"; RC=$?
}
json() { printf '%s' "$SAIDA" | python3 -I -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null; }
echo "espaco: roteiro ${MUT:+com o defeito plantado $MUT}${MUT:-de verdade}"

# 1: com as ferramentas da Apple, 3 GB bastam e 2 GB não
rodar 3 ok --json
S=0; [ "$(json "d['espaco_pedido_gb']")" = "3" ] || S=1; json "' '.join(d['falta_para_construir'])" | grep -q "espaco" && S=1
caso "com as ferramentas da Apple instaladas e 3 GB livres, o espaço basta (pedido: 3 GB)" $S
rodar 2 ok --json
S=0; [ "$(json "d['espaco_pedido_gb']")" = "3" ] || S=1; json "' '.join(d['falta_para_construir'])" | grep -qw "espaco-livre-3GB" || S=1
caso "com as ferramentas da Apple instaladas e 2 GB livres, falta espaço e a lista diz espaco-livre-3GB" $S

# 2: sem as ferramentas da Apple, pede mais (5 GB), e conta que elas faltam
rodar 4 falta --json
S=0; [ "$(json "d['espaco_pedido_gb']")" = "5" ] || S=1
json "' '.join(d['falta_para_construir'])" | grep -q "espaco-livre-5GB" || S=1
json "' '.join(d['falta_para_construir'])" | grep -q "xcode-clt" || S=1
caso "sem as ferramentas da Apple e 4 GB livres (o que antes bastava), falta espaço: o pedido sobe para 5 GB" $S
rodar 5 falta --json
S=0; json "' '.join(d['falta_para_construir'])" | grep -q "espaco" && S=1
json "' '.join(d['falta_para_construir'])" | grep -q "xcode-clt" || S=1
caso "sem as ferramentas da Apple e 5 GB livres, o espaço basta (e a falta das ferramentas segue dita)" $S
rodar 4 ok --json
S=0; json "' '.join(d['falta_para_construir'])" | grep -q "espaco" && S=1
caso "com as ferramentas e 4 GB livres, o espaço basta (a mesma quantia que falta sem as ferramentas)" $S

# 3: o texto diz o pedido e por quê
rodar 4 falta texto
S=0; echo "$SAIDA" | grep -qF "pedido para construir: 5 GB, contando também as ferramentas da Apple, que faltam" || S=1
caso "o texto diz o pedido de 5 GB e que conta as ferramentas da Apple que faltam" $S
rodar 4 ok texto
S=0; echo "$SAIDA" | grep -qF "pedido para construir: 3 GB, contando só o Rust, as bibliotecas e as compilações" || S=1
caso "o texto diz o pedido de 3 GB quando as ferramentas já estão" $S

echo "espaco: $((TOTAL-FALHAS)) de $TOTAL casos passaram"
if [ -n "$MUT" ]; then
  if [ "$FALHAS" -gt 0 ]; then echo "defeito $MUT: PEGO ($FALHAS caso(s) falharam)"; exit 0; fi
  echo "defeito $MUT: VIVO (todos os casos passaram)"; exit 1
fi
[ "$FALHAS" -eq 0 ]
