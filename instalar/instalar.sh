#!/bin/bash
# instalar.sh — instala UMA dependência da lista (dependencias.json), no Mac, na pasta do usuário.
# Só usa o que todo Mac já tem: bash, curl, shasum, plutil, stat, uname.
#
# Uso:
#   instalar.sh <id>                         instala (ex.: instalar.sh rust)
#   instalar.sh <id> --so-conferir-soma      baixa e confere a soma; NÃO executa nada
#   instalar.sh <id> --ensaio-soma-errada    ensaio: finge que a soma gravada é outra; o roteiro TEM de parar
#
# Regras que este roteiro impõe (ver INSTALAR.md):
#   - só baixa do endereço gravado na lista, e só por https;
#   - a soma calculada tem de ser igual à publicada pela fonte E à gravada na lista; senão para (saída 3);
#   - nunca pede senha de administrador (não usa sudo);
#   - não mexe em arquivo de perfil do terminal: confere a data de modificação antes e depois (saída 4 se mudou).
#
# Saídas: 0 instalado/conferido; 2 uso errado ou dependência/sistema fora da lista; 3 soma não bate;
#         4 arquivo de perfil mudou; 5 instalou mas a conferência final falhou; 6 falha de download.
set -u

AQUI="$(dirname "$0")"
LISTA="$AQUI/dependencias.json"
ID="${1:-}"
MODO="${2:-instalar}"

if [ -z "$ID" ]; then echo "uso: instalar.sh <id> [--so-conferir-soma|--ensaio-soma-errada]"; exit 2; fi
if [ "$(uname -s)" != "Darwin" ]; then echo "PARADO: este roteiro é do Mac; no Windows use instalar.ps1"; exit 2; fi

case "$(uname -m)" in
  arm64) CHAVE=mac_arm64 ;;
  x86_64) CHAVE=mac_x64 ;;
  *) echo "PARADO: processador $(uname -m) fora da lista"; exit 2 ;;
esac

ler() { plutil -extract "$1" raw -o - "$LISTA" 2>/dev/null; }

# acha o índice da dependência pelo id
I=0; ACHOU=""
while ler "dependencias.$I.id" >/dev/null; do
  if [ "$(ler "dependencias.$I.id")" = "$ID" ]; then ACHOU=$I; break; fi
  I=$((I+1))
done
if [ -z "$ACHOU" ]; then echo "PARADO: '$ID' não está na lista $LISTA"; exit 2; fi
B="dependencias.$ACHOU"
F="$B.fontes.$CHAVE"

if [ "$(ler "$B.instalacao_automatica")" = "false" ]; then
  echo "PARADO: '$ID' não se instala por este roteiro (instalacao_automatica = false)."
  echo "Quem instala é a PESSOA, com o passo da lista:"
  echo "  instalar:  $(ler "$B.fontes.mac.instalar")"
  echo "  conferir:  $(ler "$B.fontes.mac.conferir")"
  exit 2
fi

URL="$(ler "$F.url")"; SOMA_URL="$(ler "$F.soma_url")"; SOMA_LISTA="$(ler "$F.sha256")"
if [ -z "$URL" ] || [ -z "$SOMA_URL" ] || [ -z "$SOMA_LISTA" ]; then echo "PARADO: '$ID' não tem fonte para $CHAVE na lista"; exit 2; fi
case "$URL" in https://*) ;; *) echo "PARADO: endereço sem https: $URL"; exit 2 ;; esac
H1="$(echo "$URL" | cut -d/ -f3)"; H2="$(echo "$SOMA_URL" | cut -d/ -f3)"
if [ "$H1" != "$H2" ]; then echo "PARADO: a soma não vem da mesma fonte do arquivo ($H1 / $H2)"; exit 2; fi

if [ "$MODO" = "--ensaio-soma-errada" ]; then
  SOMA_LISTA="0000000000000000000000000000000000000000000000000000000000000000"
  echo "ENSAIO: a soma gravada foi trocada por zeros; o esperado é o roteiro parar sem executar nada."
fi

PERFIS="$HOME/.zshenv $HOME/.zshrc $HOME/.zprofile $HOME/.profile $HOME/.bash_profile $HOME/.bashrc $HOME/.config/fish/config.fish"
datas_perfis() { for p in $PERFIS; do if [ -e "$p" ]; then echo "$p $(stat -f %m "$p")"; else echo "$p ausente"; fi; done; }
ANTES="$(datas_perfis)"

TMP="$(mktemp -d "${TMPDIR%/}/instalar-$ID.XXXXXX")"
ARQ="$TMP/$(basename "$URL")"
echo "sistema: $CHAVE · dependência: $ID"
echo "baixando: $URL"
if ! curl --proto '=https' --tlsv1.2 -sSf "$URL" -o "$ARQ"; then echo "PARADO: falha ao baixar o arquivo"; exit 6; fi
if ! SOMA_PUB_LINHA="$(curl --proto '=https' --tlsv1.2 -sSf "$SOMA_URL")"; then echo "PARADO: falha ao baixar a soma publicada"; exit 6; fi
SOMA_PUB="$(echo "$SOMA_PUB_LINHA" | awk '{print $1}')"
SOMA_CALC="$(shasum -a 256 "$ARQ" | awk '{print $1}')"
echo "arquivo:        $ARQ ($(stat -f %z "$ARQ") bytes)"
echo "soma calculada: $SOMA_CALC"
echo "soma publicada: $SOMA_PUB  ($SOMA_URL)"
echo "soma na lista:  $SOMA_LISTA"
if [ "$SOMA_CALC" != "$SOMA_PUB" ] || [ "$SOMA_CALC" != "$SOMA_LISTA" ]; then
  echo "PARADO: a soma NÃO bate. Nada foi executado. Não tente de novo por outro endereço; avise a pessoa."
  exit 3
fi
echo "soma: confere (as três iguais)"

if [ "$MODO" = "--so-conferir-soma" ]; then echo "modo só-conferir: nada foi executado."; exit 0; fi

ARGS=(); J=0
while A="$(ler "$B.argumentos_instalar.$J")"; do ARGS+=("$A"); J=$((J+1)); done
chmod +x "$ARQ"
echo "executando: $ARQ ${ARGS[*]}"
"$ARQ" "${ARGS[@]}"
RC=$?
echo "código de saída do instalador: $RC"

DEPOIS="$(datas_perfis)"
if [ "$ANTES" != "$DEPOIS" ]; then
  echo "ALERTA: um arquivo de perfil do terminal mudou durante a instalação:"
  diff <(echo "$ANTES") <(echo "$DEPOIS")
  exit 4
fi
echo "arquivos de perfil do terminal: nenhum mudou (data de modificação igual antes e depois)"

CMD="$(ler "$B.conferir_comando_mac")"; ESPERA="$(ler "$B.conferir_espera")"
CMD="${CMD/#\~/$HOME}"
SAIDA="$($CMD 2>&1)"
echo "conferência: $CMD -> $SAIDA"
case "$SAIDA" in "$ESPERA"*) echo "OK: $ID instalado e conferido"; exit 0 ;; esac
echo "FALHOU: esperava começar com '$ESPERA'"; exit 5
