"""Controle de teste do LinkedIn de mentira (linha de comando). Fala só com a porta de CONTROLE.

  python controle.py [--controle http://127.0.0.1:8771] <comando> [opções]

Comandos:
  estado                                   tudo: pessoas, convites, conversas, registro, avisos, relógio, opções
  criar-pessoa --nome N [--id ID] [--titulo T] [--grau 1|2|3] [--sobre S] [--destaque D]... [--servico S]...
               [--publicacao P]... [--convite-pendente [--hora-convite ISO]]
  historico --pessoa ID --texto T [--de eu|ID] [--hora ISO] [--nao-lida sim|nao]
                                           mensagem de partida na conversa (não entra no registro)
  elenco --arquivo ARQ.json [--manter]     carrega o elenco inteiro (por padrão, limpa antes)
  lote [--prefixo P] [--de 1] [--ate 30] [--grau 2]   «Contato Fictício 01» a «Contato Fictício 30»
  conta [--nome N] [--id ID]               mostra ou troca a conta entrada (a que «envia»)
  conta --sair | --entrar                  tira a conta entrada (sem conta) ou a põe de volta
  aceitar --pessoa ID [--hora ISO]         a pessoa aceita o convite pendente (vira 1º grau)
  responder --pessoa ID --texto T [--hora ISO]   a pessoa escreve (conversa fica não lida)
  criar-patrocinada [--remetente N] [--texto T]  conversa patrocinada, sem caixa de resposta
  limite ligar|desligar [--ate ISO|DURACAO]       aviso de limite de convites (apaga sozinho no prazo)
  verificacao ligar|desligar [--ate ISO|DURACAO]  pedido de verificação (idem)
  relogio [--fixar ISO] [--adiantar DURACAO] [--soltar]   relógio do ensaio (sem opção: mostra)
  registro [--tipo T[,T]] [--dia AAAA-MM-DD] [--desde N] [--para ID]
                                           tudo o que a página recebeu: visita, convite, mensagem,
                                           conversa-aberta, conversa-lida, conversa-nao-lida
  visitas [--dia AAAA-MM-DD] [--para ID]   só as visitas a perfil
  contagem [--dia AAAA-MM-DD]              quantos de cada tipo no registro (no dia do relógio pedido)
  enviados                                 só convites e mensagens (como na versão 1)
  opcoes [--semente S] [--so-com-pagina-a-vista sim|nao]
  reiniciar [--vazio]                      volta ao estado de partida (ou ao elenco vazio); relógio solto

DURACAO: 90m, 5h, 2d, 1d2h ou segundos.

Só biblioteca padrão; Mac e Windows."""

import argparse
import json
import sys
import urllib.error
import urllib.request
from urllib.parse import urlencode


def chamar(base, metodo, caminho, corpo=None):
    dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
    req = urllib.request.Request(base.rstrip("/") + caminho, data=dados, method=metodo,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        with e:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")


def montar_pedido(a):
    c = a.comando
    if c == "estado":
        return "GET", "/estado", None
    if c == "enviados":
        return "GET", "/enviados", None
    if c in ("registro", "visitas", "contagem"):
        q = {k: v for k, v in (("tipo", getattr(a, "tipo", None)), ("dia", a.dia),
                               ("desde", getattr(a, "desde", None)), ("para", getattr(a, "para", None))) if v}
        return "GET", f"/{c}" + ("?" + urlencode(q) if q else ""), None
    if c == "relogio":
        corpo = {}
        if a.soltar:
            corpo["soltar"] = True
        if a.fixar:
            corpo["fixar"] = a.fixar
        if a.adiantar:
            corpo["adiantar"] = a.adiantar
        return ("POST", "/relogio", corpo) if corpo else ("GET", "/relogio", None)
    if c == "lote":
        return "POST", "/lote", {"prefixo": a.prefixo, "de": a.de, "ate": a.ate, "grau": a.grau}
    if c == "conta":
        if a.sair:
            return "POST", "/conta", {"sair": True}
        if a.entrar and not a.nome:
            return "POST", "/conta", {"entrar": True}
        return ("POST", "/conta", {"nome": a.nome, "id": a.id}) if a.nome else ("GET", "/conta", None)
    if c == "historico":
        corpo = {"pessoa": a.pessoa, "texto": a.texto, "de": a.de or "eu", "hora": a.hora}
        if a.nao_lida is not None:
            corpo["nao_lida"] = a.nao_lida == "sim"
        return "POST", "/historico", corpo
    if c == "elenco":
        with open(a.arquivo, encoding="utf-8") as f:
            elenco = json.load(f)
        return "POST", "/elenco", {"elenco": elenco, "limpar": not a.manter}
    if c == "criar-pessoa":
        corpo = {"nome": a.nome, "grau": a.grau}
        if a.id:
            corpo["id"] = a.id
        if a.convite_pendente:
            corpo["convite_pendente"] = True
            if a.hora_convite:
                corpo["hora_convite"] = a.hora_convite
        for k, v in (("titulo", a.titulo), ("sobre", a.sobre), ("destaques", a.destaque),
                     ("servicos", a.servico), ("publicacoes", a.publicacao)):
            if v:
                corpo[k] = v
        return "POST", "/pessoas", corpo
    if c == "aceitar":
        return "POST", "/aceitar", {"pessoa": a.pessoa, "hora": a.hora}
    if c == "responder":
        return "POST", "/responder", {"pessoa": a.pessoa, "texto": a.texto, "hora": a.hora}
    if c == "criar-patrocinada":
        return "POST", "/patrocinada", {"remetente": a.remetente, "texto": a.texto}
    if c in ("limite", "verificacao"):
        corpo = {c: a.estado == "ligar"}
        if a.ate:
            corpo["ate"] = a.ate
        return "POST", "/avisos", corpo
    if c == "opcoes":
        corpo = {}
        if a.semente is not None:
            corpo["semente"] = a.semente
        if a.so_com_pagina_a_vista is not None:
            corpo["so_com_pagina_a_vista"] = a.so_com_pagina_a_vista == "sim"
        return "POST", "/opcoes", corpo
    if c == "reiniciar":
        return "POST", "/reiniciar", {"vazio": a.vazio}
    raise SystemExit(f"comando desconhecido: {c}")


def analisador():
    ap = argparse.ArgumentParser(description="Controle de teste do LinkedIn de mentira.")
    ap.add_argument("--controle", default="http://127.0.0.1:8771")
    sub = ap.add_subparsers(dest="comando", required=True)
    sub.add_parser("estado")
    sub.add_parser("enviados")
    p = sub.add_parser("registro")
    p.add_argument("--tipo")
    p.add_argument("--dia")
    p.add_argument("--desde")
    p.add_argument("--para")
    p = sub.add_parser("visitas")
    p.add_argument("--dia")
    p.add_argument("--para")
    p = sub.add_parser("contagem")
    p.add_argument("--dia")
    p = sub.add_parser("relogio")
    p.add_argument("--fixar")
    p.add_argument("--adiantar")
    p.add_argument("--soltar", action="store_true")
    p = sub.add_parser("historico")
    p.add_argument("--pessoa", required=True)
    p.add_argument("--texto", required=True)
    p.add_argument("--de")
    p.add_argument("--hora")
    p.add_argument("--nao-lida", choices=("sim", "nao"))
    p = sub.add_parser("lote")
    p.add_argument("--prefixo", default="Contato Fictício")
    p.add_argument("--de", type=int, default=1)
    p.add_argument("--ate", type=int, default=30)
    p.add_argument("--grau", type=int, default=2, choices=(1, 2, 3))
    p = sub.add_parser("conta")
    p.add_argument("--nome")
    p.add_argument("--id")
    p.add_argument("--sair", action="store_true", help="tira a conta entrada (controle suposto da trigésima primeira medida)")
    p.add_argument("--entrar", action="store_true", help="põe de volta a conta guardada")
    p = sub.add_parser("elenco")
    p.add_argument("--arquivo", required=True)
    p.add_argument("--manter", action="store_true", help="não limpa antes de carregar")
    p = sub.add_parser("criar-pessoa")
    p.add_argument("--nome", required=True)
    p.add_argument("--id")
    p.add_argument("--convite-pendente", action="store_true")
    p.add_argument("--hora-convite")
    p.add_argument("--titulo")
    p.add_argument("--grau", type=int, default=2, choices=(1, 2, 3))
    p.add_argument("--sobre")
    p.add_argument("--destaque", action="append")
    p.add_argument("--servico", action="append")
    p.add_argument("--publicacao", action="append")
    p = sub.add_parser("aceitar")
    p.add_argument("--pessoa", required=True)
    p.add_argument("--hora")
    p = sub.add_parser("responder")
    p.add_argument("--pessoa", required=True)
    p.add_argument("--texto", required=True)
    p.add_argument("--hora")
    p = sub.add_parser("criar-patrocinada")
    p.add_argument("--remetente")
    p.add_argument("--texto")
    for nome in ("limite", "verificacao"):
        p = sub.add_parser(nome)
        p.add_argument("estado", choices=("ligar", "desligar"))
        p.add_argument("--ate", help="ISO ou duração (5h, 2d): o aviso apaga sozinho quando o relógio chegar lá")
    p = sub.add_parser("opcoes")
    p.add_argument("--semente")
    p.add_argument("--so-com-pagina-a-vista", choices=("sim", "nao"))
    p = sub.add_parser("reiniciar")
    p.add_argument("--vazio", action="store_true")
    return ap


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    a = analisador().parse_args(argv)
    metodo, caminho, corpo = montar_pedido(a)
    status, resposta = chamar(a.controle, metodo, caminho, corpo)
    print(json.dumps(resposta, ensure_ascii=False, indent=1))
    return 0 if status == 200 else 1


if __name__ == "__main__":
    sys.exit(main())
