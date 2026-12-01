"""Roda os exemplos da versão 2 pela linha de comando do controle e grava a saída inteira em
provas/exemplos-v2.txt. Sobe o LinkedIn de mentira em portas livres (escolhidas pelo sistema, nunca 8770
ou 8771) e o para no fim. As ações «da página» (abrir perfil, enviar mensagem com anexo, abrir conversa)
são feitas por HTTP na porta das telas, como a extensão faria.

  python provas/rodar-exemplos-v2.py"""

import base64
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

from servidor import iniciar, parar  # noqa: E402

SAIDA = RAIZ / "provas" / "exemplos-v2.txt"


def main():
    _, st, sc = iniciar(0, 0, "0", vazio=True)
    telas = f"http://127.0.0.1:{st.server_address[1]}"
    ctrl = f"http://127.0.0.1:{sc.server_address[1]}"
    linhas = [f"# Exemplos da versão 2 (portas livres; telas e controle sobem e param neste roteiro)", ""]

    def cmd(*args):
        r = subprocess.run([sys.executable, str(RAIZ / "controle.py"), "--controle", ctrl, *args],
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        vis = [x.replace(str(RAIZ), ".").replace("\\", "/") for x in args]  # sem caminho da máquina
        linhas.append("$ python controle.py " + " ".join(f'"{x}"' if " " in x else x for x in vis))
        linhas.append(r.stdout.rstrip())
        linhas.append(f"[saída {r.returncode}]")
        linhas.append("")

    def pagina(metodo, caminho, corpo=None, mostrar=None):
        dados = json.dumps(corpo).encode() if corpo is not None else None
        req = urllib.request.Request(telas + caminho, data=dados, method=metodo,
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            texto = r.read().decode("utf-8")
            linhas.append(f"> página: {metodo} {caminho}" + (f" {json.dumps(mostrar or corpo, ensure_ascii=False)}"
                                                           if corpo is not None else "") + f" → {r.status}")
            if r.headers.get("Content-Type", "").startswith("application/json"):
                linhas.append(texto.rstrip())
            linhas.append("")

    try:
        linhas.append("## O1 e passo 5: elenco vazio, montado só pelo controle")
        cmd("reiniciar", "--vazio")
        cmd("elenco", "--arquivo", str(RAIZ / "exemplos" / "elenco-casos.json"))
        cmd("lote", "--prefixo", "Contato Fictício", "--de", "1", "--ate", "3")
        cmd("conta")
        linhas.append("## O5: relógio do ensaio")
        cmd("relogio", "--fixar", "2026-11-20T09:00:00-03:00")
        linhas.append("## O1, passo 4: visita a perfil")
        pagina("GET", "/in/ana-ficticia/")
        cmd("visitas")
        linhas.append("## O1, passo 1: mensagem com anexo")
        dados = b"%PDF-1.4\n% catalogo ficticio\n" * 20
        anexo = {"nome": "catalogo-ficticio.pdf", "tipo": "application/pdf",
                 "conteudo_base64": base64.b64encode(dados).decode()}
        pagina("POST", "/_acoes/mensagem", {"pessoa": "carla-modelo", "texto": "Segue o catálogo.", "anexo": anexo},
               mostrar={"pessoa": "carla-modelo", "texto": "Segue o catálogo.",
                        "anexo": {"nome": anexo["nome"], "tipo": anexo["tipo"],
                                  "conteudo_base64": f"<{len(anexo['conteudo_base64'])} caracteres>"}})
        linhas.append("## O1: convite com nota")
        pagina("POST", "/_acoes/convite", {"pessoa": "bruno-exemplo", "nota": "Olá, Bruno. Nota fictícia."})
        linhas.append("## O1: conversa aberta e conversa marcada como lida")
        est = json.loads(urllib.request.urlopen(ctrl + "/estado", timeout=10).read())
        cid = next(c["id"] for c in est["conversas"] if c["pessoa"] == "fabio-avulso")
        pagina("GET", f"/messaging/thread/{cid}/")
        pagina("POST", "/_acoes/marcar-nao-lida", {"conversa": cid})
        linhas.append("## O5: relógio adiantado; aviso de limite com prazo (D32, período de volta)")
        cmd("limite", "ligar", "--ate", "5h")
        cmd("relogio", "--adiantar", "1d")
        pagina("GET", "/in/davi-teste/")
        cmd("contagem", "--dia", "2026-11-20")
        cmd("contagem", "--dia", "2026-11-21")
        linhas.append("## O1: o registro inteiro")
        cmd("registro")
        cmd("registro", "--tipo", "mensagem")
        cmd("enviados")
        cmd("relogio", "--soltar")
    finally:
        parar(st, sc)
    SAIDA.write_text("\n".join(linhas) + "\n", encoding="utf-8")
    print(f"gravado {SAIDA} ({len(linhas)} linhas)")


if __name__ == "__main__":
    main()
