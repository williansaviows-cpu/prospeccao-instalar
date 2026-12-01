"""LinkedIn de mentira: dois servidores locais (só 127.0.0.1), separados.

- TELAS (porta padrão 8770): as páginas que o sistema de prospecção lê e onde «envia». É a única porta
  que a extensão ou o AppleScript devem alcançar.
- CONTROLE (porta padrão 8771): só para os testes. Monta o elenco, faz a pessoa aceitar e responder,
  acende os avisos, fixa e adianta o relógio do ensaio e lê o registro de tudo o que a página recebeu
  (visitas, convites, mensagens com anexo, conversas abertas e lidas). Nenhuma tela aponta para ela.

Uso:  python servidor.py [--porta-telas 8770] [--porta-controle 8771] [--semente 0]
                         [--carga-de-mensagens depois-de-mostrada|sempre] [--so-com-pagina-a-vista] [--vazio]
Só biblioteca padrão; roda igual no Mac e no Windows."""

import argparse
import json
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, parse_qsl, quote, urlparse

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))

from estado import RECUSA_NOTAS_TEXTO, ErroAcao, Estado, chave_de_perfil  # noqa: E402
from telas import FORMAS_DO_TITULO_DO_DIA, Pagina  # noqa: E402

HOST = "127.0.0.1"
# as formas do diálogo do convite (opção «forma_convite»; TELAS.md 6l e 6m): a medida às 14:43 de 23/11/2026 (padrão),
# duas só de teste e as duas de antes, por controle
FORMAS_CONVITE = ("frase-entre-nos-vazios", "frase-entre-nos-vazios-zero", "frase-vazio-antes-do-strong",
                  "frase-com-nome-em-strong", "frase-numa-folha")


class Mentira:
    """O que os dois servidores partilham: o estado e as opções."""

    def __init__(self, semente="0", so_visivel=False, vazio=False, carga="depois-de-mostrada"):
        self.estado = Estado(vazio=vazio)
        # carga_de_mensagens (medido em 19/11/2026, terceira medida): «depois-de-mostrada» = a área de
        # mensagens só carrega depois que a aba foi mostrada uma vez; «sempre» = carrega ao abrir a página.
        # falha: defeito da página para as provas da extensão (só teste): «bolha-destinatario-trocado»,
        # «caixa-altera-texto», «envio-sem-confirmacao» ou None.
        # carga_mensagem_nova: quando a página /messaging/thread/new/ monta (não medido em segundo plano):
        # «sempre» (suposto, padrão) ou «a-vista» (só depois que a página ficou à vista).
        self.opcoes = {"semente": str(semente), "so_com_pagina_a_vista": bool(so_visivel),
                       "carga_de_mensagens": carga, "carga_mensagem_nova": "sempre", "atraso_bolha_ms": 400,
                       "atraso_botao_ms": 150, "falha": None,
                       # oitava medida: a página troca de conversa sem recarregar («sem-recarregar», padrão) e mostra
                       # as mensagens aos poucos (atraso_mensagens_ms entre uma e a próxima; 0 = todas de uma vez)
                       "troca_de_conversa": "sem-recarregar", "atraso_mensagens_ms": 250,
                       # décima segunda medida: o limite de caracteres da nota do convite, dito no diálogo (300 na
                       # conta medida, com Sales Navigator; 200 na conta grátis, pela página oficial)
                       "limite_nota": 300,
                       # décima quinta medida: com a aba escondida só carregaram o cartão do topo e «Atividades».
                       # «inteira» (padrão, suposto: o perfil inteiro na hora, como antes) ou «topo-e-atividades»
                       # (medido com a aba escondida: o resto só monta quando a página fica à vista)
                       "carga_do_perfil": "inteira",
                       # décima sexta medida: a conta medida (com Sales Navigator) mostra link de mensagem com
                       # `recipient` na primeira seção de quem NÃO é conexão (padrão desligado: conta grátis, suposto)
                       "mensagem_a_quem_nao_e_conexao": False,
                       # décima sexta medida: dois textos de grau no topo, um que não aparece na tela («um-escondido»,
                       # padrão); «os-dois-a-vista» (só teste): não dá para saber qual vale
                       "grau_no_topo": "um-escondido",
                       # décima sétima medida: a lista de conexões mostra 10 e o resto só pelo botão «Carregar mais»
                       # (10 por clique): «por-botao» (padrão, medido), «metade» (o botão some na metade: o contador
                       # diz mais do que chega) ou «botao-para» (o botão fica e, do segundo clique em diante, nada chega)
                       "carga_conexoes": "por-botao", "atraso_conexoes_ms": 600,
                       # vigésima medida: numa aba NUNCA mostrada o botão «Carregar mais» não existe
                       # («depois-de-mostrada», padrão, medido); «sempre» (só teste) é a janela que foi mostrada ao ser
                       # criada, onde a décima sétima medida viu o botão funcionar com a página já escondida
                       "botao_conexoes": "depois-de-mostrada",
                       # Sales Navigator (nona a décima segunda medidas): boas-vindas já concluídas (padrão) ou não; o
                       # texto do total (só teste) e o tempo de preencher um item rolado até a vista (suposto)
                       "sales_boas_vindas_feitas": True, "sales_total_texto": None, "atraso_sales_ms": 150,
                       # décima oitava medida: a prévia do anexo apareceu «em até 4 s» (300 ms aqui: suposto)
                       "atraso_previa_ms": 300,
                       # vigésima quarta medida: depois da retirada o convite mora no menu «Mais» do perfil
                       # («depois-de-retirar», padrão, medido) ou sempre (só teste); o aviso e o sumiço do item vêm em
                       # até 4 s (300 ms aqui: suposto)
                       "convite_no_mais": "depois-de-retirar", "atraso_retirar_ms": 300,
                       # vigésima quinta medida: «muda» (padrão) ou «fica» (o endereço não passa a /messaging/thread/)
                       "endereco_apos_envio": "muda",
                       # trigésima primeira medida: o endereço do próprio perfil (/in/me/) leva ao perfil da conta entrada.
                       # proprio_perfil: «servidor» (padrão, suposto: o servidor manda ao endereço final) ou «pagina»
                       # (suposto: a página do atalho carrega e troca de endereço depois de atraso_proprio_perfil_ms);
                       # a medida viu só o endereço final, pronto em até 6 s.
                       # sem_conta (controle NÃO medido): sem conta entrada, /in/me/ vai à página de entrada
                       # («entrada», padrão) ou fica em /in/me/ («fica»); nos dois, o endereço final não tem a forma do perfil
                       "proprio_perfil": "servidor", "atraso_proprio_perfil_ms": 300, "sem_conta": "entrada",
                       # C39-07 (NÃO medido, suposto): notas aceitas no mês (None = sem teto) e o texto da recusa
                       "notas_por_mes": None, "recusa_notas_texto": None,
                       # C37-02 e C56-01 (só teste): marcas de sigilo em toda página, {senha, cookie, sessao}: um campo de
                       # senha preenchido, um cookie legível pela página e o cookie da sessão (só o navegador o lê)
                       "marcas_de_sigilo": None,
                       # diálogo do convite: «frase-entre-nos-vazios» (padrão, a terceira medida de 23/11/2026, 14:43:
                       # o `span` da frase com cinco nós, um nó de texto vazio, a frase, o `strong` com o nome, o resto
                       # da frase e outro nó vazio); «frase-entre-nos-vazios-zero» (só teste: os nós vazios com zero
                       # caracteres, não medido); «frase-vazio-antes-do-strong» (só teste, suposto: mais um nó vazio
                       # entre a frase e o `strong`); «frase-com-nome-em-strong» (a forma da ordem @1, três nós, sem os
                       # vazios, por controle) ou «frase-numa-folha» (a forma medida em 19/11/2026, por controle: a frase
                       # inteira numa folha)
                       "forma_convite": "frase-entre-nos-vazios"}

    def pagina(self):
        return Pagina(self.estado, self.opcoes["semente"], self.opcoes["so_com_pagina_a_vista"], self.opcoes)


class _Base(BaseHTTPRequestHandler):
    server_version = "LinkedInDeMentira/2"
    verboso = False

    def log_message(self, fmt, *args):
        if self.verboso:
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    @property
    def mentira(self):
        return self.server.mentira

    def responder(self, status, corpo, tipo="text/html; charset=utf-8", extra=None):
        dados = corpo.encode("utf-8") if isinstance(corpo, str) else corpo
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(dados)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        for v in self.cookies_da_pagina(tipo):
            self.send_header("Set-Cookie", v)
        self.end_headers()
        self.wfile.write(dados)

    def cookies_da_pagina(self, tipo):
        return []

    def json(self, status, obj):
        self.responder(status, json.dumps(obj, ensure_ascii=False, indent=1), "application/json; charset=utf-8")

    def corpo_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if not n:
            return {}
        try:
            v = json.loads(self.rfile.read(n).decode("utf-8"))
        except ValueError:
            raise ErroAcao("dados", "corpo não é JSON")
        if not isinstance(v, dict):
            raise ErroAcao("dados", "corpo deve ser um objeto JSON")
        return v

    def erro(self, e):
        self.json(e.status, {"ok": False, "erro": e.codigo, "detalhe": e.detalhe})


class Telas(_Base):
    """As páginas. Rotas imitam os endereços do LinkedIn (suposto, salvo /messaging/thread/, que é do
    protótipo da parte 1)."""

    def cookies_da_pagina(self, tipo):
        """C37-02 e C56-01 (só teste): com `marcas_de_sigilo`, toda página leva um cookie que a própria página lê
        (`document.cookie`) e o cookie da sessão, que só o navegador lê (HttpOnly)."""
        mc = self.mentira.opcoes.get("marcas_de_sigilo") or {}
        if not tipo.startswith("text/html"):
            return []
        out = []
        if mc.get("cookie"):
            out.append(f"ensaio_cookie={mc['cookie']}; Path=/; SameSite=Lax")
        if mc.get("sessao"):
            out.append(f"ensaio_sessao={mc['sessao']}; Path=/; HttpOnly; SameSite=Lax")
        return out

    def do_GET(self):
        u = urlparse(self.path)
        caminho = u.path
        if caminho == "/_estatico/pagina.js":
            return self.responder(200, (AQUI / "estatico" / "pagina.js").read_bytes(),
                                  "text/javascript; charset=utf-8")
        e = self.mentira.estado
        if e.avisos_vigentes()["verificacao"] and not caminho.startswith("/checkpoint/"):
            return self.responder(302, "", extra={"Location": "/checkpoint/challenge/?volta=" + quote(self.path)})
        pg = self.mentira.pagina()
        with e.trava:
            if caminho in ("/", "/feed/"):
                return self.responder(200, pg.inicio())
            if caminho == "/search/results/people/":
                q = parse_qs(u.query)
                termo = q.get("keywords", [""])[0]
                rede = q.get("network", [""])[0]
                if '"F"' in rede:
                    # vigésima medida: a busca de pessoas só de 1º grau pelo nome, na forma medida
                    return self.responder(200, pg.busca_primeiro_grau(termo))
                return self.responder(200, pg.busca(termo))
            # trigésima primeira medida (20/11/2026): o endereço do próprio perfil termina no endereço do perfil da conta
            # entrada; abrir o próprio perfil não é visita a outra pessoa (não entra no registro). Sem conta entrada
            # (controle NÃO medido), o endereço final não tem a forma do perfil: a página de entrada ou /in/me/ mesmo.
            if caminho in ("/in/me/", "/in/me"):
                op = self.mentira.opcoes
                if e.conta_entrada:
                    destino = "/in/" + quote(e.eu["conta"], safe="") + "/"
                    if op["proprio_perfil"] == "pagina":
                        return self.responder(200, pg.proprio_perfil_a_caminho(destino, op["atraso_proprio_perfil_ms"]))
                    return self.responder(302, "", extra={"Location": destino})
                if op["sem_conta"] == "fica":
                    return self.responder(200, pg.sem_conta())
                return self.responder(302, "", extra={"Location": "/login/?session_redirect=" + quote(self.path, safe="")})
            if caminho == "/login/":
                return self.responder(200, pg.entrada())
            # vigésima medida: o endereço do perfil pode trazer símbolo fora do ASCII («®»), codificado («%C2%AE») ou
            # não; o pedido que chega com os bytes crus (o cliente que não codifica) é lido como UTF-8
            r = re.fullmatch(r"/in/([^/]+)/?", caminho)
            if r:
                seg = r.group(1)
                try:
                    seg = seg.encode("latin-1").decode("utf-8")
                except (UnicodeEncodeError, UnicodeDecodeError):
                    pass
                p = e.pessoas.get(chave_de_perfil(seg))
                if not p and e.conta_entrada and chave_de_perfil(seg) == chave_de_perfil(e.eu["conta"]):
                    return self.responder(200, pg.proprio_perfil())  # o perfil da própria conta: sem visita
                if not p:
                    return self.responder(404, "Perfil não encontrado")
                e.visitar(p["id"])  # a abertura do perfil é a visita (registro, tipo «visita»)
                return self.responder(200, pg.perfil(p))
            if caminho == "/messaging/":
                return self.responder(200, pg.mensagens())
            if caminho == "/messaging/compose/":
                # décima quinta medida: abrir o endereço do link «Enviar mensagem» do perfil dá uma página inteira
                # de mensagem nova, sem trocar de endereço (a segunda medida, de um CLIQUE com a área de mensagens
                # sem carregar, viu a página ir para /messaging/thread/new/; essa rota segue existindo)
                p = e.pessoa_por_fsd(parse_qs(u.query).get("recipient", [""])[0])
                if not p:
                    return self.responder(404, "Destinatário não encontrado")
                return self.responder(200, pg.compor(p))
            if caminho == "/messaging/thread/new/":
                rec = parse_qs(u.query).get("recipient", [""])[0]
                return self.responder(200, pg.nova_mensagem(e.pessoa_por_fsd(rec)))
            if caminho == "/_dados/mensagens":
                return self.json(200, self.dados_lista(e))
            if caminho == "/_dados/lista-medida":
                ativa = parse_qs(u.query).get("ativa", [""])[0] or None
                html = pg.lista_medida(ativa=ativa)
                return self.json(200, {"ok": True, "html": html, "itens": pg.cfg["itens"]})
            # itens 86 e 87 (junção 5): o pedaço da página onde mora cada campo, sem contar visita (o acesso de ensaio
            # acha nele o campo pela regra que tem, e o retrato vai à IA quando a regra não acha)
            if caminho == "/_dados/perfil-topo":
                pid = parse_qs(u.query).get("pessoa", [""])[0]
                pessoa = e.pessoas.get(pid) or e.pessoas.get(chave_de_perfil(pid))
                if not pessoa:
                    return self.json(404, {"erro": "pessoa"})
                html = pg.perfil(pessoa)
                ini = html.find("<main")
                return self.json(200, {"ok": True, "html": html[ini:] if ini >= 0 else html})
            if caminho == "/_dados/caixa-de-escrever":
                mud = self.mentira.opcoes.get("campos_mudados") or []
                if "conversa.escrever" in mud:
                    caixa = '<form><textarea data-papel="escrever" name="corpo"></textarea><button type="submit">Enviar</button></form>'
                else:
                    caixa = '<form><div role="textbox" aria-label="Escreva uma mensagem" contenteditable="true"></div><button type="submit">Enviar</button></form>'
                return self.json(200, {"ok": True, "html": caixa})
            if caminho == "/_dados/conversa-pessoa":
                c = e.conversas.get(parse_qs(u.query).get("conversa", [""])[0])
                p = e.pessoas[c["pessoa"]] if c else None
                return self.json(200, {"ok": True, "pessoa": {"id": p["id"], "nome": p["nome"]} if p else None})
            if caminho == "/_dados/conversa":
                q = parse_qs(u.query)
                p = e.pessoa_por_fsd(q.get("recipient", [""])[0])
                if not p:
                    return self.json(404, {"ok": False, "erro": "pessoa"})
                return self.json(200, self.dados_conversa(e, p))
            r = re.fullmatch(r"/messaging/thread/([A-Za-z0-9-]+)/?", caminho)
            if r:
                c = e.conversas.get(r.group(1))
                if not c:
                    return self.responder(404, "Conversa não encontrada")
                html = pg.mensagens(c)
                e.abrir_conversa(c["id"])  # registra a abertura e, se estava não lida, a leitura (suposto)
                return self.responder(200, html)
            if caminho == "/mynetwork/invitation-manager/sent/":
                return self.responder(200, pg.convites_enviados())
            if caminho == "/mynetwork/invite-connect/connections/":
                # décima sexta e décima sétima medidas: a lista de conexões, da mais nova para a mais antiga, 10 de
                # cada vez pelo botão «Carregar mais» (abrir a lista não é visita)
                return self.responder(200, pg.conexoes())
            if caminho == "/_dados/conexoes":
                # o que um clique em «Carregar mais» traz: as 10 seguintes depois das `de` já mostradas
                de = max(0, int(parse_qs(u.query).get("de", ["0"])[0] or 0))
                e.cliques_carregar_mais += 1
                gente = e.conexoes_ordenadas()
                teto = pg.teto_conexoes(len(gente))
                carga = self.mentira.opcoes.get("carga_conexoes")
                novas = [] if (carga == "botao-para" and e.cliques_carregar_mais > 1) else gente[de:min(teto, de + 10)]
                fim = carga != "botao-para" and de + len(novas) >= teto
                return self.json(200, {"ok": True, "html": pg.blocos_conexoes(novas), "fim": fim})
            if caminho.startswith("/sales/"):
                return self.sales(e, pg, u)
            if caminho == "/_dados/sales-item":
                p = e.pessoas.get(parse_qs(u.query).get("pessoa", [""])[0])
                if not p:
                    return self.json(404, {"ok": False, "erro": "pessoa"})
                return self.json(200, {"ok": True, "html": pg.item_sales(p)})
            if caminho == "/checkpoint/challenge/":
                return self.responder(200, pg.verificacao())
        self.responder(404, "Página não encontrada")

    def sales(self, e, pg, u):
        """O Sales Navigator (nona a décima segunda medidas). Sem as boas-vindas concluídas, tudo volta para elas."""
        caminho = u.path
        if caminho.rstrip("/") == "/sales/on-boarding/welcome":
            return self.responder(200, pg.sales_boas_vindas())
        if not self.mentira.opcoes.get("sales_boas_vindas_feitas", True):
            return self.responder(302, "", extra={"Location": "/sales/on-boarding/welcome"})
        if caminho.rstrip("/") == "/sales/search/people":
            q = parse_qs(u.query)
            r = re.search(r"keywords:([^,)]*)", q.get("query", [""])[0])
            try:
                pagina = int(q.get("page", ["1"])[0] or 1)
            except ValueError:
                pagina = 1
            return self.responder(200, pg.sales_busca(r.group(1) if r else "", pagina))
        if caminho.rstrip("/") == "/sales/inbox":
            # vigésima segunda medida: a caixa abre direto na conversa mais recente
            ordem = e.sales_conversas_ordenadas()
            if ordem:
                return self.responder(302, "", extra={"Location": f"/sales/inbox/{ordem[0]['id']}"})
            return self.responder(200, pg.sales_caixa(None))
        r = re.fullmatch(r"/sales/inbox/([A-Za-z0-9_-]+={0,2})/?", caminho)
        if r:
            c = e.sales_conversas.get(r.group(1))
            if not c:
                return self.responder(404, "Conversa não encontrada")
            return self.responder(200, pg.sales_caixa(c))
        r = re.fullmatch(r"/sales/lead/(ACw[A-Za-z0-9]+),NAME_SEARCH,([A-Z]{4})/?", caminho)
        if r:
            p = e.pessoa_por_lead(r.group(1))
            if not p or e.lead_de(p["id"])[1] != r.group(2):
                return self.responder(404, "Lead não encontrado")
            e.visitar_lead(p["id"])  # décima medida: abrir a página do lead conta como visita
            return self.responder(200, pg.sales_lead(p))
        return self.responder(404, "Página do Sales Navigator não reproduzida")

    @staticmethod
    def dados_lista(e):
        """O que a área de mensagens (raiz separada) mostra na lista minimizada; ler isto não abre nada."""
        itens = []
        for c in e.conversas_ordenadas():
            p = e.pessoas[c["pessoa"]]
            ult = c["mensagens"][-1] if c["mensagens"] else None
            itens.append({"conversa": c["id"], "nome": p["nome"], "nao_lida": c["nao_lida"],
                          "patrocinada": c["patrocinada"], "hora": ult["hora"] if ult else "",
                          "trecho": ((("Você" if ult["de"] == "eu" else p["primeiro"]) + ": " + ult["texto"])
                                     if ult else "")})
        return {"ok": True, "nao_lidas": e.nao_lidas(), "conversas": itens}

    @staticmethod
    def dados_conversa(e, p):
        """A bolha da conversa com a pessoa: abrir a bolha de uma conversa que existe é abri-la (registro
        «conversa-aberta», como «bolha»)."""
        c = e._conversa_de(p["id"])
        if c:
            e.abrir_conversa(c["id"], como="bolha")
        msgs = []
        for x in (c["mensagens"] if c else []):
            autor = e.eu if x["de"] == "eu" else e.pessoas[x["de"]]
            msgs.append({"urn": x["urn"], "de_mim": x["de"] == "eu", "autor": autor["nome"], "texto": x["texto"],
                         "hora": x["hora"], "anexo": (x.get("anexo") or {}).get("nome")})
        return {"ok": True, "pessoa": {"id": p["id"], "nome": p["nome"], "grau": p["grau"]},
                "conversa": c["id"] if c else None, "mensagens": msgs}

    def do_POST(self):
        e = self.mentira.estado
        try:
            corpo = self.corpo_json()
            if self.path == "/_acoes/convite":
                c = e.enviar_convite(corpo.get("pessoa"), corpo.get("nota"))
                return self.json(200, {"ok": True, "convite": c["id"]})
            if self.path == "/_acoes/menu":
                # C34-05: cada item do menu «Mais» do perfil acionado (instrumento do teste)
                r = e.acao_menu(corpo.get("pessoa"), corpo.get("item"))
                return self.json(200, {"ok": True, "registro": r["seq"]})
            if self.path == "/_acoes/retirar":
                # vigésima quarta medida: o botão «Retirar» do modal da lista de convites enviados
                c = e.retirar(corpo.get("pessoa"))
                return self.json(200, {"ok": True, "convite": c["id"], "hora_retirada": c["hora_retirada"]})
            if self.path == "/_acoes/mensagem" and self.mentira.opcoes.get("falha") == "mensagem-nao-aparece":
                # junção 5 (C87-04; só teste): o envio volta como feito, mas a mensagem não aparece na conversa
                e._registrar("mensagem-sumida", para=corpo.get("pessoa") or corpo.get("conversa"), texto=corpo.get("texto"))
                return self.json(200, {"ok": True, "urn": "urn:li:msg:sumida", "anexo": None, "hora": e.agora().isoformat(), "conversa": None})
            if self.path == "/_acoes/mensagem":
                m = e.enviar_mensagem(corpo.get("texto"), conversa=corpo.get("conversa"), pessoa=corpo.get("pessoa"),
                                      anexo=corpo.get("anexo"))
                conv = m["urn"].rsplit(",", 1)[-1].rstrip(")").rsplit("-m", 1)[0]
                return self.json(200, {"ok": True, "urn": m["urn"], "anexo": m["anexo"], "hora": m["hora"],
                                       "conversa": conv})
            if self.path == "/_acoes/sales-mensagem":
                # vigésima segunda medida: «Enviar» na caixa do Sales Navigator (texto e anexo numa mensagem só)
                m = e.enviar_sales(corpo.get("conversa"), corpo.get("texto"), anexo=corpo.get("anexo"))
                return self.json(200, {"ok": True, "urn": m["urn"], "anexo": m["anexo"], "hora": m["hora"]})
            if self.path == "/_acoes/sales":
                # salvar o lead ou conectar pelo menu dele: o sistema não deve fazer nenhuma das duas (registro)
                if corpo.get("tipo") not in ("sales-salvar", "sales-conectar"):
                    raise ErroAcao("dados", "tipo: sales-salvar ou sales-conectar")
                r = e.acao_sales(corpo["tipo"], corpo.get("pessoa"))
                return self.json(200, {"ok": True, "registro": r["seq"]})
            if self.path in ("/_acoes/marcar-lida", "/_acoes/marcar-nao-lida"):
                r = e.marcar(corpo.get("conversa"), self.path.endswith("/marcar-lida"))
                return self.json(200, {"ok": True, "registro": r["seq"]})
        except ErroAcao as x:
            return self.erro(x)
        self.json(404, {"ok": False, "erro": "rota"})


class Controle(_Base):
    """Só para os testes. JSON entra e sai."""

    def do_GET(self):
        e = self.mentira.estado
        u = urlparse(self.path)
        q = dict(parse_qsl(u.query))
        try:
            if u.path == "/estado":
                return self.json(200, {**e.foto(), "opcoes": self.mentira.opcoes})
            if u.path == "/enviados":
                return self.json(200, {"enviados": e.enviados()})
            if u.path == "/registro":
                tipos = tuple(x for x in (q.get("tipo") or "").split(",") if x) or None
                return self.json(200, {"relogio": e.relogio.foto(), "registro": e.ler_registro(
                    tipos=tipos, dia=q.get("dia"), desde=q.get("desde"), para=q.get("para"))})
            if u.path == "/visitas":
                return self.json(200, {"visitas": e.ler_registro(tipos=("visita",), dia=q.get("dia"),
                                                                 para=q.get("para"))})
            if u.path == "/contagem":
                return self.json(200, e.contagem(q.get("dia")))
            if u.path == "/conta":
                return self.json(200, {"ok": True, "conta": e.foto_conta(), "entrada": e.conta_entrada})
            if u.path == "/relogio":
                return self.json(200, {"ok": True, "relogio": e.relogio.foto()})
            if u.path == "/conexoes-cliques":
                # quantos cliques em «Carregar mais» a página recebeu desde o último reinício (só teste)
                return self.json(200, {"ok": True, "cliques": e.cliques_carregar_mais})
            if u.path == "/lead":
                # o endereço do lead de uma pessoa no Sales Navigator (só teste)
                p = e.pessoa(q.get("pessoa"))
                lead, cod = e.lead_de(p["id"])
                return self.json(200, {"ok": True, "lead": f"/sales/lead/{lead},NAME_SEARCH,{cod}"})
        except (ErroAcao, ValueError) as x:
            return self.erro(x if isinstance(x, ErroAcao) else ErroAcao("dados", str(x)))
        self.json(404, {"ok": False, "erro": "rota"})

    def do_POST(self):
        e = self.mentira.estado
        try:
            b = self.corpo_json()
            if self.path == "/pessoas":
                campos = ("nome", "titulo", "grau", "sobre", "destaques", "servicos", "publicacoes", "id",
                          "convite_pendente", "hora_convite", "local", "organizacao", "escola", "seguidores", "conexoes",
                          "conectado_em")
                return self.json(200, {"ok": True, "pessoa": e.criar_pessoa(**{k: b[k] for k in campos if k in b})})
            if self.path == "/aceitar":
                return self.json(200, {"ok": True, "convite": e.aceitar(b.get("pessoa"), b.get("hora"))})
            if self.path == "/recusar":
                # o convite some dos pendentes sem a pessoa virar conexão (recusado ou retirado)
                return self.json(200, {"ok": True, "convite": e.recusar(b.get("pessoa"), b.get("como") or "recusado")})
            if self.path == "/responder":
                return self.json(200, {"ok": True, "mensagem": e.responder(b.get("pessoa"), b.get("texto"), b.get("hora"))})
            if self.path == "/sales-conversa":
                return self.json(200, {"ok": True, "conversa": e.criar_sales_conversa(b.get("pessoa"), b.get("texto") or "Mensagem paga fictícia.", b.get("hora"), b.get("assunto"))})
            if self.path == "/sales-responder":
                return self.json(200, {"ok": True, "mensagem": e.responder_sales(b.get("conversa"), b.get("texto"), b.get("hora"), b.get("marca", True) is not False)})
            if self.path == "/patrocinada":
                c = e.criar_patrocinada(b.get("remetente") or "Patrocinador Ficticio", b.get("texto") or "Anúncio fictício.")
                return self.json(200, {"ok": True, "conversa": c["id"]})
            if self.path == "/avisos":
                return self.json(200, {"ok": True, "avisos": e.mudar_avisos(b.get("limite"), b.get("verificacao"),
                                                                            b.get("ate"))})
            if self.path == "/conta":
                # trigésima primeira medida: {"sair": true} tira a conta entrada (controle suposto); {"entrar": true} a
                # põe de volta; com «nome», troca a conta (e entra nela)
                if b.get("sair"):
                    foto = e.sair_da_conta()
                elif b.get("entrar") and not b.get("nome"):
                    foto = e.entrar_de_novo()
                else:
                    foto = e.trocar_conta(b.get("nome"), b.get("id"))
                return self.json(200, {"ok": True, "conta": foto, "entrada": e.conta_entrada})
            if self.path == "/lote":
                return self.json(200, {"ok": True, "pessoas": e.criar_lote(
                    b.get("prefixo") or "Contato Fictício", b.get("de", 1), b.get("ate", 30), b.get("grau", 2),
                    b.get("titulo", ""), b.get("conectado_em"), b.get("passo_horas", 24))})
            if self.path == "/historico":
                return self.json(200, {"ok": True, "mensagem": e.semear_mensagem(
                    b.get("pessoa"), b.get("de", "eu"), b.get("texto"), b.get("hora"), b.get("nao_lida"))})
            if self.path == "/elenco":
                return self.json(200, {"ok": True, **e.carregar_elenco(b.get("elenco", b), bool(b.get("limpar", True)))})
            if self.path == "/relogio":
                with e.trava:
                    if b.get("soltar"):
                        e.relogio.soltar()
                    if b.get("fixar") is not None:
                        e.relogio.fixar(b["fixar"])
                    if b.get("adiantar") is not None:
                        e.relogio.adiantar(b["adiantar"])
                    return self.json(200, {"ok": True, "relogio": e.relogio.foto(), "avisos": e.foto_avisos()})
            if self.path == "/opcoes":
                if "semente" in b:
                    self.mentira.opcoes["semente"] = str(b["semente"])
                if "so_com_pagina_a_vista" in b:
                    self.mentira.opcoes["so_com_pagina_a_vista"] = bool(b["so_com_pagina_a_vista"])
                if "carga_de_mensagens" in b:
                    if b["carga_de_mensagens"] not in ("depois-de-mostrada", "sempre"):
                        raise ErroAcao("dados", "carga_de_mensagens: depois-de-mostrada ou sempre")
                    self.mentira.opcoes["carga_de_mensagens"] = b["carga_de_mensagens"]
                if "carga_mensagem_nova" in b:
                    if b["carga_mensagem_nova"] not in ("sempre", "a-vista"):
                        raise ErroAcao("dados", "carga_mensagem_nova: sempre ou a-vista")
                    self.mentira.opcoes["carga_mensagem_nova"] = b["carga_mensagem_nova"]
                if "troca_de_conversa" in b:
                    if b["troca_de_conversa"] not in ("sem-recarregar", "recarrega"):
                        raise ErroAcao("dados", "troca_de_conversa: sem-recarregar ou recarrega")
                    self.mentira.opcoes["troca_de_conversa"] = b["troca_de_conversa"]
                if "carga_do_perfil" in b:
                    if b["carga_do_perfil"] not in ("inteira", "topo-e-atividades"):
                        raise ErroAcao("dados", "carga_do_perfil: inteira ou topo-e-atividades")
                    self.mentira.opcoes["carga_do_perfil"] = b["carga_do_perfil"]
                if "mensagem_a_quem_nao_e_conexao" in b:
                    self.mentira.opcoes["mensagem_a_quem_nao_e_conexao"] = bool(b["mensagem_a_quem_nao_e_conexao"])
                if "grau_no_topo" in b:
                    if b["grau_no_topo"] not in ("um-escondido", "os-dois-a-vista"):
                        raise ErroAcao("dados", "grau_no_topo: um-escondido ou os-dois-a-vista")
                    self.mentira.opcoes["grau_no_topo"] = b["grau_no_topo"]
                if "carga_conexoes" in b:
                    # «inteira» é o nome antigo (0.9.0) do padrão: vira «por-botao»
                    v = "por-botao" if b["carga_conexoes"] == "inteira" else b["carga_conexoes"]
                    if v not in ("por-botao", "metade", "botao-para"):
                        raise ErroAcao("dados", "carga_conexoes: por-botao, metade ou botao-para")
                    self.mentira.opcoes["carga_conexoes"] = v
                if "botao_conexoes" in b:
                    if b["botao_conexoes"] not in ("depois-de-mostrada", "sempre"):
                        raise ErroAcao("dados", "botao_conexoes: depois-de-mostrada ou sempre")
                    self.mentira.opcoes["botao_conexoes"] = b["botao_conexoes"]
                if "perfil_de_conexao" in b:
                    # medida de 24/11/2026 (décimo nono acréscimo (bq)): o perfil de quem já é conexão de 1º grau com o
                    # link «Enviar mensagem» e o botão «Mais» sem o item de convidar; «so-mensagem» é a forma de antes
                    if b["perfil_de_conexao"] not in ("so-mensagem", "mensagem-e-mais"):
                        raise ErroAcao("dados", "perfil_de_conexao: so-mensagem ou mensagem-e-mais")
                    self.mentira.opcoes["perfil_de_conexao"] = b["perfil_de_conexao"]
                if "titulo_do_dia" in b:
                    # medida de 24/11/2026 (vigésimo terceiro acréscimo (cj)), só teste: o título do dia com o mês abreviado e
                    # a hora do grupo sem data («medido-24»), e as variantes do controle; «padrao» é a forma de antes
                    if b["titulo_do_dia"] not in FORMAS_DO_TITULO_DO_DIA:
                        raise ErroAcao("dados", "titulo_do_dia: " + ", ".join(FORMAS_DO_TITULO_DO_DIA))
                    self.mentira.opcoes["titulo_do_dia"] = b["titulo_do_dia"]
                if "convite_no_mais" in b:
                    if b["convite_no_mais"] not in ("depois-de-retirar", "sempre"):
                        raise ErroAcao("dados", "convite_no_mais: depois-de-retirar ou sempre")
                    self.mentira.opcoes["convite_no_mais"] = b["convite_no_mais"]
                if "campos_mudados" in b:
                    v = b["campos_mudados"] or []
                    validos = ("perfil.nome", "perfil.cargo", "perfil.convidar", "conversa.escrever", "conversa.hora-v2", "conversa.hora-v3")
                    if not isinstance(v, list) or any(x not in validos and not x.startswith("perfil.cargo@") and not x.startswith("perfil.convidar-idioma@") for x in v):
                        raise ErroAcao("dados", "campos_mudados: lista de " + ", ".join(validos))
                    self.mentira.opcoes["campos_mudados"] = v
                if "endereco_apos_envio" in b:
                    # vigésima quinta medida: a resposta do envio só com anexo veio sem a conversa; a causa não foi
                    # medida. «muda» (padrão, décima quinta e décima nona medidas) ou «fica» (o endereço não muda)
                    if b["endereco_apos_envio"] not in ("muda", "fica"):
                        raise ErroAcao("dados", "endereco_apos_envio: muda ou fica")
                    self.mentira.opcoes["endereco_apos_envio"] = b["endereco_apos_envio"]
                if "proprio_perfil" in b:
                    if b["proprio_perfil"] not in ("servidor", "pagina"):
                        raise ErroAcao("dados", "proprio_perfil: servidor ou pagina")
                    self.mentira.opcoes["proprio_perfil"] = b["proprio_perfil"]
                if "sem_conta" in b:
                    if b["sem_conta"] not in ("entrada", "fica"):
                        raise ErroAcao("dados", "sem_conta: entrada ou fica")
                    self.mentira.opcoes["sem_conta"] = b["sem_conta"]
                if "sales_boas_vindas_feitas" in b:
                    self.mentira.opcoes["sales_boas_vindas_feitas"] = bool(b["sales_boas_vindas_feitas"])
                if "sales_total_texto" in b:
                    self.mentira.opcoes["sales_total_texto"] = b["sales_total_texto"] or None
                if "notas_por_mes" in b:
                    v = b["notas_por_mes"]
                    if v is not None and (not isinstance(v, int) or isinstance(v, bool) or v < 0):
                        raise ErroAcao("dados", "notas_por_mes: null (sem teto) ou número inteiro ≥ 0 (suposto)")
                    self.mentira.opcoes["notas_por_mes"] = v
                    e.notas_por_mes = v
                if "recusa_notas_texto" in b:
                    v = b["recusa_notas_texto"]
                    if v is not None and (not isinstance(v, str) or not v.strip()):
                        raise ErroAcao("dados", "recusa_notas_texto: null ou um texto")
                    self.mentira.opcoes["recusa_notas_texto"] = v
                    e.recusa_notas_texto = v or RECUSA_NOTAS_TEXTO
                if "marcas_de_sigilo" in b:
                    v = b["marcas_de_sigilo"]
                    if v is not None and (not isinstance(v, dict) or set(v) - {"senha", "cookie", "sessao"}
                                          or not all(isinstance(x, str) and re.fullmatch(r"[A-Za-z0-9-]+", x) for x in v.values())):
                        raise ErroAcao("dados", "marcas_de_sigilo: null ou {senha, cookie, sessao} com letras, números e «-»")
                    self.mentira.opcoes["marcas_de_sigilo"] = v or None
                if "forma_convite" in b:
                    if b["forma_convite"] not in FORMAS_CONVITE:
                        raise ErroAcao("dados", "forma_convite: «frase-entre-nos-vazios» (medida em 23/11/2026, 14:43), "
                                                "«frase-entre-nos-vazios-zero» ou «frase-vazio-antes-do-strong» (só teste), "
                                                "«frase-com-nome-em-strong» (a da ordem @1) ou «frase-numa-folha» (a de antes)")
                    self.mentira.opcoes["forma_convite"] = b["forma_convite"]
                if "limite_nota" in b:
                    n = int(b["limite_nota"])
                    if n < 1:
                        raise ErroAcao("dados", "limite_nota: número positivo (medido 300; 200 na conta grátis)")
                    self.mentira.opcoes["limite_nota"] = n
                    e.limite_nota = n
                for k in ("atraso_bolha_ms", "atraso_botao_ms", "atraso_mensagens_ms", "atraso_conexoes_ms", "atraso_sales_ms",
                          "atraso_previa_ms", "atraso_retirar_ms", "atraso_sales_envio_ms", "atraso_sales_lista_ms",
                          "atraso_sales_mensagens_ms", "atraso_proprio_perfil_ms"):
                    if k in b:
                        self.mentira.opcoes[k] = max(0, int(b[k]))
                if "falha" in b:
                    if b["falha"] not in (None, "bolha-destinatario-trocado", "caixa-altera-texto",
                                          "envio-sem-confirmacao", "lista-sumida", "convites-incompletos",
                                          "convites-sumidos", "convite-dialogo-de-outra-pessoa", "convite-dialogo-sem-nome",
                                          "convite-dialogo-nome-sem-strong",
                                          "nota-contador-errado", "nota-campo-alterado",
                                          "convite-sem-confirmacao", "perfil-titulo-diferente",
                                          "compose-pilula-de-outra-pessoa", "compose-duas-pilulas",
                                          "conexoes-sumidas", "anexo-some-no-envio",
                                          "retirar-sem-aviso", "retirar-item-fica", "retirar-modal-de-outro",
                                          "sales-anexo-some", "sales-nao-aparece", "sales-lista-nunca", "sales-mensagens-nunca",
                                          "mensagem-nao-aparece"):
                        raise ErroAcao("dados", "falha desconhecida")
                    self.mentira.opcoes["falha"] = b["falha"]
                return self.json(200, {"ok": True, "opcoes": self.mentira.opcoes})
            if self.path == "/reiniciar":
                e.reiniciar(bool(b.get("vazio")))
                e.limite_nota = self.mentira.opcoes["limite_nota"]
                e.notas_por_mes = self.mentira.opcoes["notas_por_mes"]
                e.recusa_notas_texto = self.mentira.opcoes["recusa_notas_texto"] or RECUSA_NOTAS_TEXTO
                return self.json(200, {"ok": True})
        except ErroAcao as x:
            return self.erro(x)
        except TypeError as x:
            return self.json(400, {"ok": False, "erro": "dados", "detalhe": str(x)})
        self.json(404, {"ok": False, "erro": "rota"})


def iniciar(porta_telas=8770, porta_controle=8771, semente="0", so_visivel=False, vazio=False,
            carga="depois-de-mostrada"):
    """Sobe os dois servidores em fios próprios. Devolve (mentira, telas, controle). Porta 0 = livre."""
    mentira = Mentira(semente, so_visivel, vazio, carga)
    srv_t = ThreadingHTTPServer((HOST, porta_telas), Telas)
    srv_c = ThreadingHTTPServer((HOST, porta_controle), Controle)
    for s in (srv_t, srv_c):
        s.mentira = mentira
        s.daemon_threads = True
        threading.Thread(target=s.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()
    return mentira, srv_t, srv_c


def parar(*servidores):
    for s in servidores:
        s.shutdown()
        s.server_close()


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="LinkedIn de mentira (só 127.0.0.1).")
    ap.add_argument("--porta-telas", type=int, default=8770)
    ap.add_argument("--porta-controle", type=int, default=8771)
    ap.add_argument("--semente", default="0", help="troca os nomes internos (classes, ids, aninhamento)")
    ap.add_argument("--so-com-pagina-a-vista", action="store_true",
                    help="a parte de mensagens só monta com a página à vista (desligada por padrão)")
    ap.add_argument("--vazio", action="store_true", help="começa sem as pessoas fictícias de partida")
    ap.add_argument("--carga-de-mensagens", default="depois-de-mostrada", choices=["depois-de-mostrada", "sempre"],
                    help="quando a área de mensagens carrega (medido: depois que a aba foi mostrada uma vez)")
    ap.add_argument("--verboso", action="store_true")
    a = ap.parse_args(argv)
    _Base.verboso = a.verboso
    _, t, c = iniciar(a.porta_telas, a.porta_controle, a.semente, a.so_com_pagina_a_vista, a.vazio,
                      a.carga_de_mensagens)
    print(f"telas em http://{HOST}:{t.server_address[1]}/", flush=True)
    print(f"controle em http://{HOST}:{c.server_address[1]}/", flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        pass
    finally:
        parar(t, c)
        print("parado", flush=True)


if __name__ == "__main__":
    main()
