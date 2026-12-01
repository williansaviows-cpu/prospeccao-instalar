"""Testes do próprio LinkedIn de mentira. Só biblioteca padrão:  python -m unittest discover -s testes -v
(rodar de dentro de linkedin-de-mentira/ ou com o caminho inteiro em -s)."""

import base64
import json
import re
import subprocess
import sys
import unittest
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

from estado import agora_real as agora  # noqa: E402
from nomes import CLASSES_ESTAVEIS, IDS_ESTAVEIS  # noqa: E402
from servidor import iniciar, parar  # noqa: E402

ESTAVEIS = ("role", "aria-label", "aria-modal", "aria-multiline", "aria-hidden", "data-event-urn", "href",
            "type", "name", "contenteditable", "datetime", "maxlength", "action", "method", "hidden", "disabled")


class Arvore(HTMLParser):
    """Lê o HTML como o navegador o veria: o conteúdo de <template> fica à parte (não está no documento)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.elementos, self.no_modelo, self.pilha, self.textos = [], [], [], []
        self._modelo = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "template":
            self._modelo += 1
        info = {"tag": tag, "attrs": a, "caminho": "/".join(x["tag"] for x in self.pilha) + "/" + tag}
        (self.no_modelo if self._modelo else self.elementos).append(info)
        if tag not in ("input", "br", "meta", "img"):
            self.pilha.append(info)

    def handle_endtag(self, tag):
        if tag == "template":
            self._modelo -= 1
        if self.pilha and self.pilha[-1]["tag"] == tag:
            self.pilha.pop()

    def handle_data(self, data):
        if data.strip() and not self._modelo and not (self.pilha and self.pilha[-1]["tag"] in ("script", "style")):
            self.textos.append(data.strip())


def ler(html):
    a = Arvore()
    a.feed(html)
    return a


def classes_internas(arv):
    return {c for e in arv.elementos + arv.no_modelo for c in e["attrs"].get("class", "").split()
            if c not in CLASSES_ESTAVEIS}


def ids_internos(arv):
    return {e["attrs"]["id"] for e in arv.elementos + arv.no_modelo
            if "id" in e["attrs"] and e["attrs"]["id"] not in IDS_ESTAVEIS}


def assinatura_estavel(arv):
    """O que a página de verdade mantém estável: papel, rótulos, identificadores, endereços, a classe e o id
    medidos, e o texto. Multiconjunto (a ordem de blocos pode mudar com a semente)."""
    itens = []
    for e in arv.elementos + arv.no_modelo:
        sig = tuple(sorted((k, v) for k, v in e["attrs"].items() if k in ESTAVEIS))
        est = tuple(c for c in e["attrs"].get("class", "").split() if c in CLASSES_ESTAVEIS)
        idf = e["attrs"].get("id") if e["attrs"].get("id") in IDS_ESTAVEIS else None
        if e["tag"] == "div" and not (sig or est or idf):
            continue  # camada de embrulho: é aninhamento, que a semente troca de propósito
        itens.append((e["tag"], sig, est, idf))
    return Counter(itens), Counter(arv.textos)


class Base(unittest.TestCase):
    def setUp(self):
        # A estrutura das telas se confere com a área de mensagens já carregada («sempre»); a carga medida
        # (só depois que a aba foi mostrada) tem os testes dela em TestCargaDeMensagens e na extensão.
        self.mentira, self.st, self.sc = iniciar(0, 0, "0", carga="sempre")
        self.telas = f"http://127.0.0.1:{self.st.server_address[1]}"
        self.ctrl = f"http://127.0.0.1:{self.sc.server_address[1]}"

    def tearDown(self):
        parar(self.st, self.sc)

    def pedir(self, base, caminho, corpo=None, metodo=None):
        dados = json.dumps(corpo).encode() if corpo is not None else None
        req = urllib.request.Request(base + caminho, data=dados, method=metodo or ("POST" if dados else "GET"),
                                     headers={"Content-Type": "application/json"})

        class SemSeguir(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        abrir = urllib.request.build_opener(SemSeguir).open
        try:
            with abrir(req, timeout=10) as r:
                return r.status, r.read().decode("utf-8"), dict(r.headers)
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read().decode("utf-8"), dict(e.headers)

    def get(self, caminho):
        s, corpo, _ = self.pedir(self.telas, caminho)
        self.assertEqual(s, 200, caminho)
        return corpo

    def ctl(self, caminho, corpo=None):
        s, txt, _ = self.pedir(self.ctrl, caminho, corpo)
        return s, json.loads(txt)

    def acao(self, caminho, corpo):
        s, txt, _ = self.pedir(self.telas, caminho, corpo)
        return s, json.loads(txt)

    def conversa_de(self, pid):
        _, est = self.ctl("/estado")
        return next(c for c in est["conversas"] if c["pessoa"] == pid and not c["patrocinada"])


TELAS = ["/feed/", "/search/results/people/?keywords=", "/in/ana-exemplo/", "/in/carla-inventada/",
         "/messaging/", "/mynetwork/invitation-manager/sent/", "/checkpoint/challenge/"]


class TestTelas(Base):
    def test_busca_com_grau(self):
        a = ler(self.get("/search/results/people/?keywords="))
        self.assertIn("• 1º", a.textos)
        self.assertIn("Conexão de 2º grau", a.textos)
        self.assertIn("Conexão de 3º+ grau", a.textos)
        rot = [e["attrs"].get("aria-label") for e in a.elementos if e["tag"] in ("button", "a")]
        self.assertIn("Convidar Carla Inventada para se conectar", rot)
        self.assertIn("Convite pendente para Elisa Hipotese", rot)
        self.assertIn("Enviar mensagem para Ana Exemplo", rot)
        filtrada = ler(self.get("/search/results/people/?keywords=carla"))
        self.assertEqual([e["attrs"]["href"] for e in filtrada.elementos if e["attrs"].get("href", "").startswith("/in/")],
                         ["/in/carla-inventada/"])

    def test_perfil_secoes(self):
        a = ler(self.get("/in/ana-exemplo/"))
        h2 = [e for e in a.elementos if e["tag"] == "h2"]
        for titulo in ("Destaques", "Sobre", "Serviços", "Atividades"):  # «Atividades»: décima quinta medida
            self.assertIn(titulo, a.textos)
        self.assertGreaterEqual(len(h2), 4)
        self.assertIn("Publicação fictícia de Ana.", a.textos)
        # medido em 19/11/2026: o perfil tem atributos data-testid (lazy-column, expandable-text-box) e o
        # campo de busca typeahead-input
        testids = {e["attrs"].get("data-testid") for e in a.elementos}
        self.assertTrue({"lazy-column", "expandable-text-box", "typeahead-input"} <= testids, testids)

    def test_lista_de_conversas(self):
        a = ler(self.get("/messaging/"))
        self.assertIn("Você: Olá, Ana. Obrigado pelo retorno.", a.textos)
        self.assertIn("Bruno: Podemos falar amanhã?", a.textos)
        self.assertEqual(a.textos.count("Não lida"), 2)  # Bruno e a patrocinada
        self.assertIn("Patrocinado", a.textos)
        links = [e["attrs"]["href"] for e in a.elementos if e["attrs"].get("href", "").startswith("/messaging/thread/")]
        self.assertEqual(len(links), 3)

    def test_conversa(self):
        c = self.conversa_de("bruno-ficticio")
        a = ler(self.get(f"/messaging/thread/{c['id']}/"))
        caixas = [e for e in a.elementos if e["attrs"].get("role") == "textbox"]
        self.assertEqual(len(caixas), 1)
        self.assertEqual(caixas[0]["attrs"]["aria-label"], "Escreva uma mensagem")  # medido (quinta medida)
        self.assertEqual(caixas[0]["attrs"]["contenteditable"], "true")
        msgs = [e for e in a.elementos if "data-event-urn" in e["attrs"]]
        self.assertEqual(len(msgs), 4)
        self.assertEqual(len({m["attrs"]["data-event-urn"] for m in msgs}), 4)
        do_outro = [m for m in msgs if "msg-s-event-listitem--other" in m["attrs"]["class"].split()]
        self.assertEqual(len(do_outro), 2)
        # cabeçalhos de data: dia de 3 dias atrás e «Hoje»
        self.assertIn("Hoje", a.textos)
        # grupos: Bruno (3 dias), Conta Ficticia com 2 mensagens seguidas, Bruno (hoje)
        nomes_grupo = [x for x in a.textos if x in ("Bruno Ficticio", "Conta Ficticia")]
        self.assertEqual(nomes_grupo.count("Conta Ficticia"), 1)
        self.assertGreaterEqual(nomes_grupo.count("Bruno Ficticio"), 2)
        horas = [e for e in a.elementos if e["tag"] == "time" and "T" in e["attrs"].get("datetime", "")]
        self.assertGreaterEqual(len(horas), 3)

    def test_abrir_marca_lida(self):
        c = self.conversa_de("bruno-ficticio")
        self.get(f"/messaging/thread/{c['id']}/")
        self.assertFalse(self.conversa_de("bruno-ficticio")["nao_lida"])

    def test_patrocinada_sem_caixa(self):
        _, est = self.ctl("/estado")
        c = next(c for c in est["conversas"] if c["patrocinada"])
        a = ler(self.get(f"/messaging/thread/{c['id']}/"))
        self.assertEqual([e for e in a.elementos if e["attrs"].get("role") == "textbox"], [])
        self.assertIn("Patrocinado", a.textos)
        s, r = self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "oi"})
        self.assertEqual((s, r["erro"]), (400, "patrocinada"))

    def test_convite_dialogo_com_e_sem_nota(self):
        # o diálogo antigo, no documento, ficou só na página de BUSCA (forma suposta da versão 1); o do perfil é o
        # da décima segunda medida, na raiz separada (TestMedidas12e13)
        a = ler(self.get("/search/results/people/?keywords=Carla"))
        dialogo = [e for e in a.no_modelo + a.elementos if e["attrs"].get("role") == "dialog"]
        self.assertEqual(len(dialogo), 1)
        rot = {e["attrs"].get("aria-label") for e in a.elementos}
        for r in ("Adicionar uma nota", "Enviar sem nota", "Enviar convite", "Nota do convite"):
            self.assertIn(r, rot)
        self.assertIn("alertdialog", {e["attrs"].get("role") for e in a.elementos})

    def test_flutuante_em_interop_outlet(self):
        html = self.get("/in/ana-exemplo/")
        a = ler(html)
        self.assertEqual([e for e in a.elementos if e["attrs"].get("id") == "interop-outlet"][0]["tag"], "div")
        js = (RAIZ / "estatico" / "pagina.js").read_text(encoding="utf-8")
        self.assertIn("attachShadow({ mode: 'open' })", js)
        for medido in ("msg-overlay-conversation-bubble", "artdeco-pill__text", "msg-form__contenteditable",
                       "msg-form__send-button", "msg-form__attachment-upload-input", "msg-s-message-list",
                       "msg-s-event-listitem__body", "msg-s-event-with-indicator__sending-indicator--sent",
                       "msg-s-message-group__timestamp", "Feche sua conversa com", "Escreva uma mensagem"):
            self.assertIn(medido, js)
        # medido: o botão «Enviar mensagem» do perfil é um link para /messaging/compose/; o primeiro dentro
        # de main com esse texto é o do perfil; há outro fora de main (o do topo)
        hrefs = [e["attrs"]["href"] for e in a.elementos if "/messaging/compose/" in e["attrs"].get("href", "")]
        self.assertGreaterEqual(len(hrefs), 2)
        dentro = [e for e in a.elementos if "/messaging/compose/" in e["attrs"].get("href", "")
                  and "/main/" in e["caminho"] + "/"]
        self.assertIn("recipient=FICT0001", dentro[0]["attrs"]["href"])
        self.assertIn("screenContext=NON_SELF_PROFILE", dentro[0]["attrs"]["href"])
        self.assertIn("profileUrn=urn%3Ali%3Afsd_profile%3AFICT0001", dentro[0]["attrs"]["href"])
        self.assertTrue(any("/messaging/compose/" in e["attrs"].get("href", "") and "/main/" not in e["caminho"] + "/"
                            for e in a.elementos))

    def test_todas_as_telas_respondem(self):
        for t in TELAS:
            self.get(t)
        s, _, _ = self.pedir(self.telas, "/in/nao-existe/")
        self.assertEqual(s, 404)
        self.assertIn("visibilityState", self.get("/_estatico/pagina.js"))


class TestAcoesEControle(Base):
    def test_convite_sem_nota_e_com_nota_registrados_com_hora(self):
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": None})[0], 200)
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "daniel-modelo", "nota": "Olá, Daniel."})[0], 200)
        _, env = self.ctl("/enviados")
        e = env["enviados"]
        self.assertEqual([(x["tipo"], x["para"], x["nota"]) for x in e],
                         [("convite", "carla-inventada", None), ("convite", "daniel-modelo", "Olá, Daniel.")])
        for x in e:
            self.assertTrue(x["hora"][:4].isdigit() and "T" in x["hora"])
        a = ler(self.get("/mynetwork/invitation-manager/sent/"))
        self.assertIn("Carla Inventada", a.textos)
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})[1]["erro"], "pendente")
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "daniel-modelo", "nota": "x" * 301})[1]["erro"],
                         "pendente")

    def test_nota_longa_recusada(self):
        s, r = self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": "x" * 301})
        self.assertEqual((s, r["erro"]), (400, "nota-longa"))
        self.assertEqual(self.ctl("/enviados")[1]["enviados"], [])

    def test_aceitar_e_mensagem_depois_do_aceite(self):
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})
        s, r = self.acao("/_acoes/mensagem", {"pessoa": "carla-inventada", "texto": "Oi"})
        self.assertEqual((s, r["erro"]), (400, "sem-conexao"))
        s, r = self.ctl("/aceitar", {"pessoa": "carla-inventada"})
        self.assertEqual(s, 200)
        self.assertEqual(r["convite"]["status"], "aceito")
        a = ler(self.get("/in/carla-inventada/"))
        self.assertIn("· 1º", a.textos)  # perfil novo (décima quinta medida): «· 1º»
        s, r = self.acao("/_acoes/mensagem", {"pessoa": "carla-inventada", "texto": "Obrigado por aceitar."})
        self.assertEqual(s, 200)
        env = self.ctl("/enviados")[1]["enviados"]
        self.assertEqual(env[-1]["tipo"], "mensagem")
        self.assertEqual(env[-1]["texto"], "Obrigado por aceitar.")
        self.assertEqual(env[-1]["urn"], r["urn"])
        c = self.conversa_de("carla-inventada")
        a = ler(self.get(f"/messaging/thread/{c['id']}/"))
        self.assertIn("Obrigado por aceitar.", a.textos)
        self.assertEqual(self.ctl("/aceitar", {"pessoa": "carla-inventada"})[1]["erro"], "sem-convite")

    def test_responder_vira_nao_lida_e_ultimo_autor(self):
        c = self.conversa_de("ana-exemplo")
        self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "Pode ser amanhã?"})
        self.assertIn("Você: Pode ser amanhã?", ler(self.get("/messaging/")).textos)
        s, r = self.ctl("/responder", {"pessoa": "ana-exemplo", "texto": "Pode, sim."})
        self.assertEqual(s, 200)
        a = ler(self.get("/messaging/"))
        self.assertIn("Ana: Pode, sim.", a.textos)
        self.assertTrue(self.conversa_de("ana-exemplo")["nao_lida"])
        nova = [e for e in ler(self.get(f"/messaging/thread/{c['id']}/")).elementos
                if e["attrs"].get("data-event-urn") == r["mensagem"]["urn"]]
        self.assertIn("msg-s-event-listitem--other", nova[0]["attrs"]["class"].split())

    def test_responder_com_hora_de_ontem_gera_cabecalho(self):
        ontem = (agora() - timedelta(days=1)).replace(hour=10, minute=0).isoformat()
        self.ctl("/pessoas", {"nome": "Fabio Teste", "grau": 1})
        self.ctl("/responder", {"pessoa": "fabio-teste", "texto": "Mensagem de ontem.", "hora": ontem})
        self.ctl("/responder", {"pessoa": "fabio-teste", "texto": "Mensagem de hoje."})
        c = self.conversa_de("fabio-teste")
        t = ler(self.get(f"/messaging/thread/{c['id']}/")).textos
        self.assertLess(t.index("Ontem"), t.index("Mensagem de ontem."))
        self.assertLess(t.index("Hoje"), t.index("Mensagem de hoje."))

    def test_limite_bloqueia_convite(self):
        self.assertEqual(self.ctl("/avisos", {"limite": True})[1]["avisos"]["limite"], True)
        s, r = self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})
        self.assertEqual((s, r["erro"]), (429, "limite"))
        self.assertEqual(self.ctl("/enviados")[1]["enviados"], [])
        self.ctl("/avisos", {"limite": False})
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})[0], 200)

    def test_verificacao_bloqueia_tudo(self):
        self.ctl("/avisos", {"verificacao": True})
        s, _, cab = self.pedir(self.telas, "/messaging/")
        self.assertEqual(s, 302)
        self.assertTrue(cab["Location"].startswith("/checkpoint/challenge/"))
        self.assertIn("Verificação necessária", ler(self.get("/checkpoint/challenge/")).textos)
        c = self.conversa_de("ana-exemplo")
        self.assertEqual(self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "x"})[0], 403)
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})[0], 403)
        self.assertEqual(self.ctl("/enviados")[1]["enviados"], [])
        self.ctl("/avisos", {"verificacao": False})
        self.get("/messaging/")

    def test_criar_pessoa_e_patrocinada_e_reiniciar(self):
        s, r = self.ctl("/pessoas", {"nome": "Gina Ficcao", "titulo": "Fictícia", "grau": 2, "sobre": "S",
                                     "destaques": ["D"], "servicos": ["X"], "publicacoes": ["P"]})
        self.assertEqual(r["pessoa"]["id"], "gina-ficcao")
        a = ler(self.get("/in/gina-ficcao/"))
        for x in ("D", "S", "X", "P"):
            self.assertIn(x, a.textos)
        self.assertEqual(self.ctl("/pessoas", {"nome": "Gina Ficcao"})[1]["pessoa"]["id"], "gina-ficcao-2")
        self.assertEqual(self.ctl("/pessoas", {"nome": "Z", "grau": 9})[0], 400)
        self.assertEqual(self.ctl("/patrocinada", {"remetente": "Outra Marca", "texto": "Promo"})[0], 200)
        self.ctl("/reiniciar", {"vazio": True})
        _, est = self.ctl("/estado")
        self.assertEqual((est["pessoas"], est["conversas"], est["enviados"]), ([], [], []))

    def test_controle_e_telas_separados(self):
        self.assertNotEqual(self.st.server_address[1], self.sc.server_address[1])
        self.assertEqual(self.st.server_address[0], "127.0.0.1")
        self.assertEqual(self.sc.server_address[0], "127.0.0.1")
        for caminho in ("/estado", "/enviados"):
            self.assertEqual(self.pedir(self.telas, caminho)[0], 404)
        for caminho in ("/pessoas", "/aceitar", "/responder", "/avisos", "/reiniciar", "/opcoes"):
            self.assertEqual(self.pedir(self.telas, caminho, {})[0], 404)
        self.assertEqual(self.pedir(self.ctrl, "/messaging/")[0], 404)
        self.assertEqual(self.pedir(self.ctrl, "/_acoes/convite", {"pessoa": "carla-inventada"})[0], 404)
        for t in TELAS:
            self.assertNotIn(self.ctrl.rsplit(":", 1)[1], self.get(t))


class TestSemente(Base):
    def paginas(self):
        c = self.conversa_de("bruno-ficticio")
        p = list(TELAS) + [f"/messaging/thread/{c['id']}/"]
        out = {}
        for x in p:
            out[x] = self.get(x)
        self.mentira.estado.conversas[c["id"]]["nao_lida"] = True  # reabrir não muda a lista
        return out

    def test_troca_da_semente(self):
        self.ctl("/opcoes", {"semente": "A"})
        a = {k: ler(v) for k, v in self.paginas().items()}
        self.ctl("/opcoes", {"semente": "B"})
        b = {k: ler(v) for k, v in self.paginas().items()}
        mudou_aninhamento = 0
        for k in a:
            ca, cb = classes_internas(a[k]), classes_internas(b[k])
            self.assertTrue(ca and cb, k)
            self.assertEqual(ca & cb, set(), f"classes internas repetidas em {k}")
            ia, ib = ids_internos(a[k]), ids_internos(b[k])
            self.assertEqual(ia & ib, set(), f"ids internos repetidos em {k}")
            self.assertEqual(assinatura_estavel(a[k]), assinatura_estavel(b[k]), f"estável mudou em {k}")
            if [e["caminho"] for e in a[k].elementos] != [e["caminho"] for e in b[k].elementos]:
                mudou_aninhamento += 1
        self.assertGreaterEqual(mudou_aninhamento, len(a) // 2)

    def test_mesma_semente_mesmos_nomes(self):
        self.ctl("/opcoes", {"semente": "A"})
        x = self.get("/in/ana-exemplo/")
        self.assertEqual(x, self.get("/in/ana-exemplo/"))

    def test_semente_pela_linha_de_comando(self):
        parar(self.st, self.sc)
        _, st, sc = iniciar(0, 0, "7")
        self.st, self.sc = st, sc
        self.telas = f"http://127.0.0.1:{st.server_address[1]}"
        self.ctrl = f"http://127.0.0.1:{sc.server_address[1]}"
        self.assertEqual(self.ctl("/estado")[1]["opcoes"]["semente"], "7")


class TestCargaDeMensagens(Base):
    """Medido em 19/11/2026 (terceira medida): a área de mensagens só carrega depois que a aba foi mostrada
    uma vez. Aqui se confere o que o servidor entrega; o comportamento na aba (escondida, mostrada) se
    prova pela extensão num Chrome sem janela (extensao/testes)."""

    def test_padrao_e_depois_de_mostrada(self):
        parar(self.st, self.sc)
        self.mentira, self.st, self.sc = iniciar(0, 0, "0")
        self.telas = f"http://127.0.0.1:{self.st.server_address[1]}"
        self.ctrl = f"http://127.0.0.1:{self.sc.server_address[1]}"
        _, est = self.ctl("/estado")
        self.assertEqual(est["opcoes"]["carga_de_mensagens"], "depois-de-mostrada")
        self.assertFalse(est["opcoes"]["so_com_pagina_a_vista"])
        c = self.conversa_de("bruno-ficticio")
        html = self.get(f"/messaging/thread/{c['id']}/")
        a = ler(html)
        # quinta medida: a página da conversa NÃO espera a aba ser mostrada; tudo no documento principal
        self.assertEqual(len([e for e in a.elementos if "data-event-urn" in e["attrs"]]), 4)
        self.assertEqual(a.no_modelo, [])
        self.assertNotIn('"montarAlvo"', html)
        # a bolha do perfil (raiz separada) carrega por página, só com a página à vista
        js = self.get("/_estatico/pagina.js")
        self.assertIn("if (document.visibilityState === 'visible') vistaNestaPagina = true;", js)
        self.assertNotIn("sessionStorage", js)
        self.assertNotIn("visibilityState = ", js)
        # o perfil e a busca não dependem da carga
        self.assertTrue([e for e in ler(self.get("/search/results/people/?keywords=")).elementos
                         if e["attrs"].get("href", "").startswith("/in/")])

    def test_compor_sem_area_vai_para_mensagem_nova(self):
        # décima quinta medida: o endereço do link abre a página inteira de mensagem nova, sem trocar de endereço
        # (a ida para /messaging/thread/new/ da segunda medida foi de um clique; a rota segue abaixo)
        s, html, _ = self.pedir(self.telas, "/messaging/compose/?profileUrn=x&recipient=FICT0001&screenContext=NON_SELF_PROFILE_VIEW&interop=msgOverlay")
        self.assertEqual(s, 200)
        self.assertIn("Mensagem nova", ler(html).textos)
        # em segundo plano a «mensagem nova» não está medida: padrão «sempre» (suposto) monta a caixa e o
        # destinatário; «a-vista» (o que a medida das 15:37 viu numa aba nunca mostrada) não monta nada
        a = ler(self.get("/messaging/thread/new/?recipient=FICT0001"))
        self.assertEqual(len([e for e in a.elementos if e["attrs"].get("role") == "textbox"]), 1)
        pill = [e for e in a.elementos if "artdeco-pill__text" in e["attrs"].get("class", "").split()]
        self.assertEqual(len(pill), 1)
        self.ctl("/opcoes", {"carga_mensagem_nova": "a-vista"})
        a = ler(self.get("/messaging/thread/new/?recipient=FICT0001"))
        self.assertEqual([e for e in a.elementos if e["attrs"].get("role") == "textbox"], [])
        self.assertEqual(self.ctl("/opcoes", {"carga_mensagem_nova": "outra"})[0], 400)

    def test_dados_da_bolha_e_menu(self):
        nav = ler(self.get("/in/carla-inventada/"))
        self.assertIn("2", nav.textos[:8])  # Bruno e a patrocinada: «2 Mensagens» (no perfil)
        _, lista = self.pedir(self.telas, "/_dados/mensagens")[:2]
        lista = json.loads(lista)
        self.assertEqual(lista["nao_lidas"], 2)
        self.assertEqual(self.ctl("/registro?tipo=conversa-aberta")[1]["registro"], [])  # ler a lista não abre
        _, txt, _ = self.pedir(self.telas, "/_dados/conversa?recipient=FICT0002")
        j = json.loads(txt)
        self.assertEqual(j["pessoa"]["id"], "bruno-ficticio")
        self.assertEqual(len(j["mensagens"]), 4)
        reg = self.ctl("/registro?tipo=conversa-aberta")[1]["registro"]
        self.assertEqual([(x["para"], x["como"]) for x in reg], [("bruno-ficticio", "bolha")])
        self.assertNotIn("2", ler(self.get("/in/carla-inventada/")).textos[:8])  # lida: baixa para 1
        self.assertIn("1", ler(self.get("/in/carla-inventada/")).textos[:8])

    def test_falhas_de_prova_so_pelo_controle(self):
        for f in ("bolha-destinatario-trocado", "caixa-altera-texto", "envio-sem-confirmacao", "lista-sumida", None):
            self.assertEqual(self.ctl("/opcoes", {"falha": f})[1]["opcoes"]["falha"], f)
        self.assertEqual(self.ctl("/opcoes", {"falha": "outra"})[0], 400)


def classes(e):
    return e["attrs"].get("class", "").split()


class TestMedidas19(Base):
    """Quinta e sexta medidas da página de verdade (19/11/2026): a página da conversa no documento principal,
    a raiz que abre a conversa mais recente, a «mensagem nova» com a lista sem abrir conversa, o menu sem
    número no feed."""

    def test_pagina_da_conversa_no_documento_principal(self):
        c = self.conversa_de("bruno-ficticio")
        html = self.get(f"/messaging/thread/{c['id']}/")
        a = ler(html)
        self.assertEqual(a.no_modelo, [])
        self.assertEqual([e for e in a.elementos if e["attrs"].get("id") == "interop-outlet"], [])
        ul = [e for e in a.elementos if "msg-conversations-container__conversations-list" in classes(e)]
        self.assertEqual(len(ul), 1)
        itens = [e for e in a.elementos if "msg-conversation-listitem" in classes(e)]
        self.assertEqual(len(itens), 3)
        for li in itens:  # medido: atributos só id, class e tabindex; sem link e sem identificador da conversa
            self.assertEqual(set(li["attrs"]), {"id", "class", "tabindex"})
        self.assertEqual([e for e in a.elementos if e["attrs"].get("href", "").startswith("/messaging/thread/")], [])
        self.assertEqual(len([e for e in a.elementos if "msg-conversation-listitem__time-stamp" in classes(e)]), 3)
        self.assertIn("Você: Olá, Ana. Obrigado pelo retorno.", a.textos)
        self.assertEqual(a.textos.count("Conversa ativa"), 1)
        self.assertEqual(len([e for e in a.elementos if "msg-conversation-listitem__active-text" in classes(e)]), 1)
        self.assertEqual(len([e for e in a.elementos if "msg-conversation-card__unread-count" in classes(e)]), 1)  # a patrocinada
        self.assertIn("1 nova notificação", a.textos)
        tit = [e for e in a.elementos if "msg-entity-lockup__entity-title" in classes(e)]
        self.assertEqual(len(tit), 1)
        self.assertIn("/a/h2", tit[0]["caminho"])
        # sétima medida: o link do participante traz o identificador interno, o mesmo do recipient do perfil
        fsd = next(p for p in self.ctl("/estado")[1]["pessoas"] if p["id"] == "bruno-ficticio")["urn"].rsplit(":", 1)[-1]
        self.assertTrue(any(e["attrs"].get("href") == f"/in/{fsd}/" and "msg-thread__link-to-profile" in classes(e)
                            for e in a.elementos))
        perfil = ler(self.get("/in/bruno-ficticio/"))
        self.assertTrue(any(f"recipient={fsd}&" in e["attrs"].get("href", "") for e in perfil.elementos))
        msgs = [e for e in a.elementos if "data-event-urn" in e["attrs"]]
        self.assertTrue(msgs and all("msg-s-event-listitem" in classes(m) for m in msgs))
        self.assertEqual(len([e for e in a.elementos if "msg-s-event-listitem__body" in classes(e)]), 4)
        self.assertTrue([e for e in a.elementos if "msg-s-event-with-indicator__sending-indicator--sent" in classes(e)
                         and e["attrs"].get("title", "").startswith("Enviado em ")])
        caixa = [e for e in a.elementos if e["attrs"].get("role") == "textbox"]
        self.assertEqual((len(caixa), caixa[0]["attrs"]["aria-label"]), (1, "Escreva uma mensagem"))
        self.assertIn("msg-form__contenteditable", classes(caixa[0]))
        self.assertTrue([e for e in a.elementos if "msg-form__send-button" in classes(e)])

    def test_raiz_abre_sozinha_a_mais_recente(self):
        _, est = self.ctl("/estado")
        recente = max(est["conversas"], key=lambda c: c["mensagens"][-1]["hora"] if c["mensagens"] else "")
        html = self.get("/messaging/")
        self.assertIn(f'"raizAbre": "{recente["id"]}"', html)
        js = self.get("/_estatico/pagina.js")
        self.assertIn("location.replace('/messaging/thread/' + encodeURIComponent(C.raizAbre) + '/')", js)
        # o servidor sozinho não marca nada: quem marca é a página da conversa que o roteiro abre (e o leitor
        # do ensaio do motor, que não roda roteiro, continua lendo a lista antiga)
        self.assertEqual(self.ctl("/registro?tipo=conversa-aberta")[1]["registro"], [])
        self.get(f"/messaging/thread/{recente['id']}/")
        reg = self.ctl("/registro?tipo=conversa-aberta")[1]["registro"]
        self.assertEqual([x["conversa"] for x in reg], [recente["id"]])

    def test_mensagem_nova_mostra_a_lista_sem_abrir(self):
        _, antes = self.ctl("/estado")
        a = ler(self.get("/messaging/thread/new/"))
        self.assertEqual(len([e for e in a.elementos if "msg-conversation-listitem" in classes(e)]), 3)
        self.assertNotIn("Conversa ativa", a.textos)
        self.assertEqual([e for e in a.elementos if "data-event-urn" in e["attrs"]], [])
        self.assertEqual(len([e for e in a.elementos if e["attrs"].get("role") == "textbox"]), 1)
        self.assertTrue([e for e in a.elementos if e["attrs"].get("aria-label") == "Digite um nome ou vários nomes"])
        _, depois = self.ctl("/estado")
        self.assertEqual([c["nao_lida"] for c in antes["conversas"]], [c["nao_lida"] for c in depois["conversas"]])
        self.assertEqual(self.ctl("/registro?tipo=conversa-aberta,conversa-lida")[1]["registro"], [])

    def test_lista_medida_por_dados_nao_abre(self):
        _, txt, _ = self.pedir(self.telas, "/_dados/lista-medida?ativa=")
        j = json.loads(txt)
        self.assertEqual(len(j["itens"]), 3)
        self.assertIn("msg-conversation-listitem", j["html"])
        self.assertEqual(self.ctl("/registro?tipo=conversa-aberta")[1]["registro"], [])
        self.ctl("/opcoes", {"falha": "lista-sumida"})
        a = ler(self.get("/messaging/thread/new/"))
        self.assertEqual([e for e in a.elementos if "msg-conversation-listitem" in classes(e)], [])

    def test_menu_sem_numero_no_feed(self):
        self.assertNotIn("2", ler(self.get("/feed/")).textos)
        self.assertIn("2", ler(self.get("/in/carla-inventada/")).textos[:8])

    def test_acao_de_mensagem_devolve_a_conversa(self):
        c = self.conversa_de("ana-exemplo")
        s, r = self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "Olá de novo."})
        self.assertEqual((s, r["conversa"]), (200, c["id"]))


class TestChavePaginaAVista(Base):

    def test_ligada_so_monta_a_vista(self):
        self.ctl("/opcoes", {"so_com_pagina_a_vista": True})
        c = self.conversa_de("bruno-ficticio")
        html = self.get(f"/messaging/thread/{c['id']}/")
        a = ler(html)
        # fora do <template> não há mensagem, caixa, lista de conversas nem link de conversa
        self.assertEqual([e for e in a.elementos if "data-event-urn" in e["attrs"]], [])
        self.assertEqual([e for e in a.elementos if e["attrs"].get("role") == "textbox"], [])
        self.assertEqual([e for e in a.elementos if e["attrs"].get("href", "").startswith("/messaging/thread/")], [])
        # dentro do modelo, tudo está pronto para montar
        self.assertEqual(len([e for e in a.no_modelo if "data-event-urn" in e["attrs"]]), 4)
        self.assertIn('"montarAlvo"', html)
        js = self.get("/_estatico/pagina.js")
        self.assertIn("document.visibilityState === 'visible') montarPagina()", js)
        self.assertIn("visibilitychange", js)
        # a chave vale para a lista de conversas e não esconde outras telas
        self.assertEqual([e for e in ler(self.get("/messaging/")).elementos
                          if e["attrs"].get("href", "").startswith("/messaging/thread/")], [])
        self.assertTrue([e for e in ler(self.get("/search/results/people/?keywords=")).elementos
                         if e["attrs"].get("href", "").startswith("/in/")])

    def test_chave_pela_linha_de_comando(self):
        parar(self.st, self.sc)
        _, st, sc = iniciar(0, 0, "0", so_visivel=True)
        self.st, self.sc = st, sc
        self.telas = f"http://127.0.0.1:{st.server_address[1]}"
        self.ctrl = f"http://127.0.0.1:{sc.server_address[1]}"
        self.assertTrue(self.ctl("/estado")[1]["opcoes"]["so_com_pagina_a_vista"])


class TestLinhaDeComando(Base):
    def rodar(self, *args):
        r = subprocess.run([sys.executable, str(RAIZ / "controle.py"), "--controle", self.ctrl, *args],
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        return r.returncode, json.loads(r.stdout)

    def test_cada_comando(self):
        self.assertEqual(self.rodar("criar-pessoa", "--nome", "Hugo Simulado", "--grau", "2",
                                    "--titulo", "Ficticio", "--servico", "Aulas")[1]["pessoa"]["id"], "hugo-simulado")
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "hugo-simulado", "nota": "Olá"})[0], 200)
        self.assertEqual(self.rodar("aceitar", "--pessoa", "hugo-simulado")[1]["convite"]["status"], "aceito")
        self.assertTrue(self.rodar("responder", "--pessoa", "hugo-simulado", "--texto", "Oi!")[1]["ok"])
        self.assertTrue(self.rodar("criar-patrocinada", "--remetente", "Marca Ficticia", "--texto", "Promo")[1]["ok"])
        self.assertTrue(self.rodar("limite", "ligar")[1]["avisos"]["limite"])
        self.assertFalse(self.rodar("limite", "desligar")[1]["avisos"]["limite"])
        self.assertTrue(self.rodar("verificacao", "ligar")[1]["avisos"]["verificacao"])
        self.assertFalse(self.rodar("verificacao", "desligar")[1]["avisos"]["verificacao"])
        env = self.rodar("enviados")[1]["enviados"]
        self.assertEqual([(x["tipo"], x["para"]) for x in env], [("convite", "hugo-simulado")])
        self.assertEqual(self.rodar("opcoes", "--semente", "9", "--so-com-pagina-a-vista", "sim")[1]["opcoes"],
                         {"semente": "9", "so_com_pagina_a_vista": True, "carga_de_mensagens": "sempre",
                          "carga_mensagem_nova": "sempre", "atraso_bolha_ms": 400, "atraso_botao_ms": 150, "falha": None,
                          "troca_de_conversa": "sem-recarregar", "atraso_mensagens_ms": 250, "limite_nota": 300,
                          "carga_do_perfil": "inteira", "mensagem_a_quem_nao_e_conexao": False,
                      "grau_no_topo": "um-escondido", "carga_conexoes": "por-botao", "atraso_conexoes_ms": 600,
                      "botao_conexoes": "depois-de-mostrada",
                  "sales_boas_vindas_feitas": True, "sales_total_texto": None, "atraso_sales_ms": 150,
                  "atraso_previa_ms": 300, "convite_no_mais": "depois-de-retirar", "atraso_retirar_ms": 300,
              "endereco_apos_envio": "muda", "proprio_perfil": "servidor", "atraso_proprio_perfil_ms": 300,
              "sem_conta": "entrada", "notas_por_mes": None, "recusa_notas_texto": None,
              "marcas_de_sigilo": None, "forma_convite": "frase-entre-nos-vazios"})
        self.assertIn("pessoas", self.rodar("estado")[1])
        self.assertTrue(self.rodar("reiniciar")[1]["ok"])
        codigo, r = self.rodar("aceitar", "--pessoa", "ninguem")
        self.assertEqual((codigo, r["erro"]), (1, "pessoa"))


class TestServidorComoPrograma(unittest.TestCase):
    def test_sobe_e_responde(self):
        import socket
        import time
        portas = []
        for _ in range(2):
            s = socket.socket()
            s.bind(("127.0.0.1", 0))
            portas.append(s.getsockname()[1])
            s.close()
        p = subprocess.Popen([sys.executable, str(RAIZ / "servidor.py"), "--porta-telas", str(portas[0]),
                              "--porta-controle", str(portas[1]), "--semente", "3"],
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8")
        try:
            linha = p.stdout.readline()
            self.assertIn(f"telas em http://127.0.0.1:{portas[0]}/", linha)
            fim = time.time() + 10
            while True:
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{portas[1]}/estado", timeout=5) as r:
                        self.assertEqual(json.loads(r.read())["opcoes"]["semente"], "3")
                    break
                except OSError:
                    if time.time() > fim:
                        raise
                    time.sleep(0.2)
        finally:
            p.terminate()
            p.wait(timeout=10)
            p.stdout.close()
            p.stderr.close()


if __name__ == "__main__":
    unittest.main()


class TestOitavaMedida(Base):
    """Oitava medida (19/11/2026, a extensão 0.5.0 na página de verdade): hora do grupo, item «Em destaque •»,
    troca de conversa sem recarregar e mensagens aos poucos."""

    def conversa_com_mensagens(self):
        _, est = self.ctl("/estado")
        return next(c for c in est["conversas"] if not c["patrocinada"] and c.get("mensagens"))

    def test_hora_no_grupo_e_mensagem_sem_hora(self):
        h = self.get(f"/messaging/thread/{self.conversa_com_mensagens()['id']}/")
        a = Arvore()
        a.feed(h)
        horas = [x for x in a.elementos if "msg-s-message-group__timestamp" in x["attrs"].get("class", "").split()]
        msgs = [x for x in a.elementos if "data-event-urn" in x["attrs"]]
        self.assertTrue(horas and msgs, "sem a hora do grupo ou sem mensagens")
        # décima terceira medida: cada mensagem é um div[data-event-urn] dentro de li.msg-s-message-list__event
        self.assertTrue(all(x["tag"] == "div" and x["caminho"].split("/").count("li") >= 1 for x in msgs),
                        "cada mensagem é um div dentro de um item da lista")
        self.assertIn("msg-s-message-list__time-heading", h)

    def test_patrocinada_em_destaque(self):
        h = self.get("/messaging/thread/new/")
        lista = h.split("msg-conversations-container__conversations-list", 1)[1].split("</ul>", 1)[0]
        self.assertIn("Em destaque •", lista)
        self.assertNotIn(">Patrocinado<", lista)

    def test_opcoes_da_oitava_medida(self):
        h = self.get(f"/messaging/thread/{self.conversa_com_mensagens()['id']}/")
        cfg = json.loads(h.split("window.__MENTIRA__=", 1)[1].split(";</script>", 1)[0])
        self.assertEqual((cfg["trocaDeConversa"], cfg["aosPoucosMs"]), ("sem-recarregar", 250))
        self.assertIn("history.pushState", (Path(__file__).resolve().parent.parent / "estatico" / "pagina.js").read_text())


class TestMedidas12e13(Base):
    """Décima segunda e décima terceira medidas (19/11/2026): convite pelo perfil (link do dono, botões de
    outras pessoas, diálogo na raiz separada, limite da nota), estado depois do envio, lista de convites
    enviados sem ul/li e a hora do grupo DEPOIS da primeira mensagem do grupo."""

    def elementos(self, caminho):
        return ler(self.get(caminho)).elementos

    def cfg(self, html):
        return json.loads(html.split("window.__MENTIRA__=", 1)[1].split(";</script>", 1)[0])

    def test_perfil_link_do_dono_e_botoes_de_outras_pessoas(self):
        # homônimo da dona do perfil, que ainda não é conexão: a sugestão dele tem o MESMO rótulo de nome
        self.ctl("/pessoas", {"nome": "Carla Inventada", "grau": 2, "id": "carla-inventada-2"})
        html = self.get("/in/carla-inventada/")
        el = ler(html).elementos
        dono = [e for e in el if "/preload/custom-invite/" in e["attrs"].get("href", "")]
        self.assertEqual(len(dono), 1)
        self.assertEqual((dono[0]["tag"], dono[0]["attrs"]["href"], dono[0]["attrs"]["aria-label"]),
                         ("a", "/preload/custom-invite/?vanityName=carla-inventada", "Convidar Carla Inventada para se conectar"))
        botoes = [e for e in el if e["tag"] == "button" and e["attrs"].get("aria-label", "").startswith("Convidar ")]
        self.assertGreaterEqual(len(botoes), 2, "botões de convidar outras pessoas na mesma página")
        self.assertIn("Convidar Carla Inventada para se conectar", [b["attrs"]["aria-label"] for b in botoes],
                      "o homônimo tem botão com o mesmo rótulo de nome")
        self.assertLess(el.index(botoes[0]), el.index(dono[0]), "a sugestão vem antes do link do dono no documento")
        cfg = self.cfg(html)
        self.assertEqual((cfg["dono"]["id"], cfg["limiteNota"]), ("carla-inventada", 300))
        self.assertNotIn("convite/dialogo", html)
        self.assertFalse([e for e in el if e["attrs"].get("role") == "dialog"], "o diálogo do perfil não mora no documento")

    def test_dialogo_do_convite_na_raiz_separada(self):
        js = (RAIZ / "estatico" / "pagina.js").read_text(encoding="utf-8")
        for medido in ("aria-labelledby', 'send-invite-modal'", "Adicione uma nota para personalizar seu convite a ",
                       "aria-label=\"Enviar sem nota\"", "Adicionar nota", "Restrinja a nota pessoal a ${lim} caracteres.",
                       'textarea id="custom-message" name="message" minlength="1"', "${n} de ${lim}",
                       "Cancelar a inclusão da nota", "aria-label=\"Enviar convite\" disabled",
                       "Convite enviado a ", "Pendente; clique para retirar o convite enviado a ", "Seguindo",
                       "raiz.append(d)", "a[href*=\"/preload/custom-invite/\"]"):
            self.assertIn(medido, js)

    def test_dialogo_do_convite_forma_medida_23_11(self):
        # a forma medida em 23/11/2026: a frase num `span` com filho, o nome completo num `strong` e o resto da frase
        # depois; as folhas na ordem medida. A forma de antes (a frase inteira numa folha) fica por controle.
        # A árvore montada pelo navegador se confere no teste `mentira-convite-forma-medida` da extensão.
        js = (RAIZ / "estatico" / "pagina.js").read_text(encoding="utf-8")
        medida = js.index("d.innerHTML = '<span class=\"a11y-text\">Início do conteúdo do diálogo.</span>'")
        trecho = js[medida:js.index("const passo2 = () => {", medida)]
        for x in ('<span class="a11y-text">Início do conteúdo do diálogo.</span>',
                  '<h2 id="send-invite-modal">Adicionar nota ao seu convite?</h2>', "'<p></p>'",
                  '<span>Adicionar nota</span>', '<span>Enviar sem nota</span>',
                  '<span class="a11y-text">Término do conteúdo do diálogo.</span>',
                  "const FRASE = 'Adicione uma nota para personalizar seu convite a ';",
                  "const RESTO = '. Os usuários do LinkedIn são mais propensos a aceitar convites que incluem uma nota.';",
                  "forte.textContent = nomeNoDialogo;", "d.querySelector('p').append(frase);"):
            self.assertIn(x, trecho)
        ordem = [trecho.index(x) for x in ("Início do conteúdo", "Adicionar nota ao seu convite?", "'<p></p>'",
                                           "<span>Adicionar nota</span>", "<span>Enviar sem nota</span>", "Término do conteúdo")]
        self.assertEqual(ordem, sorted(ordem), "as folhas na ordem medida (o `strong` com o nome entra no `p`)")
        self.assertIn("if (C.formaConvite === 'frase-numa-folha') {", js)
        self.assertIn("`<p>Adicione uma nota para personalizar seu convite a ${esc(nomeNoDialogo)}.</p>`", js,
                      "a forma de antes, mantida por controle")

    def test_dialogo_do_convite_cinco_nos_14_43(self):
        # a terceira medida de 23/11/2026 (14:43, padrão): o `span` da frase com CINCO nós, montados nó a nó (o HTML
        # lido de uma vez juntaria o texto vizinho num nó só): vazio + frase + `strong` + resto + vazio. Só teste: os
        # nós vazios com zero caracteres e um nó vazio entre a frase e o `strong`. A forma da ordem @1 (três nós, sem
        # os vazios) fica por controle. Os nós montados pelo navegador se conferem no teste `mentira-convite-forma-medida`
        # da extensão.
        js = (RAIZ / "estatico" / "pagina.js").read_text(encoding="utf-8")
        for x in ("const vazio = () => txt(C.formaConvite === 'frase-entre-nos-vazios-zero' ? '' : '\\n          ');",
                  "if (C.formaConvite === 'frase-com-nome-em-strong') frase.append(txt(FRASE), nome, txt(RESTO));",
                  "const nome = C.falha === 'convite-dialogo-nome-sem-strong' ? outro : forte;",
                  "else if (C.formaConvite === 'frase-vazio-antes-do-strong') frase.append(vazio(), txt(FRASE), vazio(), nome, txt(RESTO), vazio());",
                  "else frase.append(vazio(), txt(FRASE), nome, txt(RESTO), vazio());"):
            self.assertIn(x, js)
        self.assertNotIn("<p><span>Adicione uma nota para personalizar seu convite a <strong>", js,
                         "a frase não se monta mais por HTML de uma vez (o nó vazio sumiria na frase)")

    def test_forma_do_convite_opcao(self):
        self.assertEqual(self.cfg(self.get("/in/carla-inventada/"))["formaConvite"], "frase-entre-nos-vazios")
        for forma in ("frase-entre-nos-vazios-zero", "frase-vazio-antes-do-strong", "frase-com-nome-em-strong",
                      "frase-numa-folha", "frase-entre-nos-vazios"):
            s, r = self.ctl("/opcoes", {"forma_convite": forma})
            self.assertEqual((s, r["opcoes"]["forma_convite"]), (200, forma))
            self.assertEqual(self.cfg(self.get("/in/carla-inventada/"))["formaConvite"], forma)
        s, r = self.ctl("/opcoes", {"forma_convite": "outra"})
        self.assertEqual((s, r["erro"]), (400, "dados"))
        self.assertEqual(self.cfg(self.get("/in/carla-inventada/"))["formaConvite"], "frase-entre-nos-vazios")

    def test_limite_da_nota_configuravel(self):
        self.assertEqual(self.ctl("/opcoes", {"limite_nota": 200})[0], 200)
        self.assertEqual(self.cfg(self.get("/in/carla-inventada/"))["limiteNota"], 200)
        s, r = self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": "x" * 201})
        self.assertEqual((s, r["erro"], r["detalhe"]), (400, "nota-longa", "201 > 200"))
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": "x" * 200})[0], 200)
        self.ctl("/opcoes", {"limite_nota": 300})
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "daniel-modelo", "nota": "y" * 250})[0], 200)

    def test_perfil_depois_do_convite(self):
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": None})
        el = self.elementos("/in/carla-inventada/")
        rotulos = [e["attrs"].get("aria-label", "") for e in el]
        self.assertIn("Pendente; clique para retirar o convite enviado a Carla Inventada", rotulos)
        self.assertFalse([e for e in el if "vanityName=carla-inventada" in e["attrs"].get("href", "")])
        self.assertIn("Seguindo", ler(self.get("/in/carla-inventada/")).textos)

    def test_convites_enviados_sem_ul_nem_li(self):
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": "Nota fictícia de teste."})
        html = self.get("/mynetwork/invitation-manager/sent/")
        a = ler(html)
        for t in ("Gerenciar convites", "Recebidos", "Enviados", "Pessoas 2", "Retirar", "Nota fictícia de teste."):
            self.assertIn(t, a.textos)
        miolo = html.split("<main", 1)[1].split("</main>", 1)[0]
        self.assertNotIn("<ul", miolo)
        self.assertNotIn("<li", miolo)
        itens = [e for e in a.elementos if e["attrs"].get("role") == "listitem"]
        self.assertEqual(len(itens), 2)
        self.assertTrue(all(e["tag"] == "div" for e in itens))
        self.assertTrue(any(e["attrs"].get("data-testid") == "lazy-column" for e in a.elementos))
        hrefs = [e["attrs"]["href"] for e in a.elementos if e["attrs"].get("href", "").startswith("/in/")]
        # dois links por item (o da foto, sem texto, e o do nome: décima quinta medida)
        self.assertEqual(sorted(set(hrefs)), ["/in/carla-inventada/", "/in/elisa-hipotese/"])
        self.assertTrue(any(x.startswith("Enviados há ") for x in a.textos))
        self.assertFalse([e for e in a.elementos if e["tag"] == "button" and "Retirar" in e["attrs"].get("aria-label", "")])
        # a nota vem logo abaixo do controle «Retirar», no mesmo item
        i = a.textos.index("Nota fictícia de teste.")
        self.assertEqual(a.textos[i - 1], "Retirar")

    def test_hora_do_grupo_depois_da_primeira_mensagem(self):
        h0 = agora().replace(hour=15, minute=0, second=0, microsecond=0)
        for de, minutos, texto in (("eu", 0, "Mensagem 1"), ("ana-exemplo", 3, "Mensagem 2"), ("ana-exemplo", 5, "Mensagem 3"),
                                   ("eu", 20, "Mensagem 4")):
            self.ctl("/historico", {"pessoa": "ana-exemplo", "de": de, "texto": texto,
                                    "hora": (h0 + timedelta(minutes=minutos)).isoformat()})
        c = self.conversa_de("ana-exemplo")
        html = self.get(f"/messaging/thread/{c['id']}/")
        corpo = html.split("<main", 1)[1]
        eventos = corpo.split('msg-s-message-list__event"')[1:]
        self.assertEqual(len(eventos), len(c["mensagens"]))
        com_hora = []
        for ev in eventos:
            ev = ev.split("msg-s-message-list__event")[0]
            if "msg-s-message-group__timestamp" in ev:
                self.assertLess(ev.index("data-event-urn"), ev.index("msg-s-message-group__timestamp"),
                                "a hora do grupo vem DEPOIS da mensagem")
                com_hora.append(ev.split("msg-s-message-group__timestamp", 1)[1].split(">", 1)[1].split("<", 1)[0])
            else:
                com_hora.append(None)
        # Mensagem 2 e 3: o mesmo grupo (Ana, 2 minutos); a 3 não tem hora própria
        textos = [ev.split("msg-s-event-listitem__body", 1)[1].split(">", 1)[1].split("<", 1)[0] for ev in eventos]
        i2, i3 = textos.index("Mensagem 2"), textos.index("Mensagem 3")
        self.assertEqual((com_hora[i2], com_hora[i3]), ("15:03", None))


def secoes_de_main(html):
    """As seções de primeiro nível dentro de main, na ordem do documento, cada uma como (html, textos)."""
    miolo = html.split("<main", 1)[1].split("</main>", 1)[0]
    out, resto = [], miolo
    while "<section" in resto:
        resto = resto.split("<section", 1)[1]
        fim, prof, i = None, 1, 0
        while prof:
            a, f = resto.find("<section", i), resto.find("</section>", i)
            if a != -1 and a < f:
                prof, i = prof + 1, a + 8
            else:
                prof, i = prof - 1, f + 10
        fim = i
        trecho = "<section" + resto[:fim]
        out.append((trecho, ler(trecho).textos))
        resto = resto[fim:]
    return out


class TestMedidas14e15(Base):
    """Décima quarta e décima quinta medidas (19/11/2026): o perfil novo sem título de primeiro nível (o nome no
    título de segundo nível da primeira seção de main e no título da página), as linhas do topo na ordem medida,
    o link de mensagem com os quatro campos, a página inteira de mensagem nova aberta por ele, o aceite (o perfil
    vira 1º grau com o link de mensagem) e, para comparar, o convite recusado ou retirado (some dos pendentes e o
    perfil NÃO vira 1º grau)."""

    def pessoa(self, **campos):
        s, r = self.ctl("/pessoas", campos)
        self.assertEqual(s, 200, r)
        return r["pessoa"]

    def test_perfil_sem_h1_nome_no_h2_da_primeira_secao_e_no_titulo(self):
        html = self.get("/in/carla-inventada/")
        a = ler(html)
        self.assertFalse([e for e in a.elementos if e["tag"] == "h1" and "/main/" in e["caminho"] + "/"], "h1 dentro de main")
        self.assertIn("<title>Carla Inventada | LinkedIn</title>", html)
        sec, textos = secoes_de_main(html)[0]
        h2 = ler(sec)
        self.assertEqual([x for x in h2.elementos if x["tag"] == "h2"][0]["tag"], "h2")
        self.assertEqual(textos[0], "Carla Inventada")
        # o primeiro h2 de main, na ordem do documento, NÃO é o nome (as sugestões vêm antes da primeira seção)
        miolo = html.split("<main", 1)[1]
        primeiro_h2 = ler(miolo).textos
        self.assertNotEqual(miolo.index("<h2"), miolo.index("<section"))
        self.assertLess(miolo.index("<h2"), miolo.index("<section"), "um h2 de fora da primeira seção vem antes dela")
        self.assertIn("Mais perfis para você", primeiro_h2)

    def test_linhas_do_topo_na_ordem_medida(self):
        self.pessoa(nome="Gabriel Teste", id="gabriel-teste", grau=2, titulo="Analista fictício na Empresa Hipotética",
                    local="Cidade Fictícia, Brasil", organizacao="Empresa Hipotética", escola="Escola Fictícia",
                    seguidores=321, conexoes=123)
        _, textos = secoes_de_main(self.get("/in/gabriel-teste/"))[0]
        i = textos.index("Gabriel Teste")
        # décima sexta medida: os dois textos de grau, o cargo, a empresa como link, o local, o ponto, «Dados de
        # contato» (e, da décima quinta, escola, seguidores, conexões)
        self.assertEqual(textos[i:i + 11], ["Gabriel Teste", "· 1º", "• 2º", "Analista fictício na Empresa Hipotética",
                                            "Empresa Hipotética", "Cidade Fictícia, Brasil", "·", "Dados de contato",
                                            "Escola Fictícia", "321 seguidores", "123 conexões"])
        _, ana = secoes_de_main(self.get("/in/ana-exemplo/"))[0]
        self.assertEqual(ana[1:3], ["· 1º", "• 2º"])

    def test_link_de_mensagem_com_os_quatro_campos(self):
        sec, _ = secoes_de_main(self.get("/in/ana-exemplo/"))[0]
        links = [e for e in ler(sec).elementos if "/messaging/compose/" in e["attrs"].get("href", "")]
        self.assertEqual(len(links), 1, "o link de mensagem do perfil mora na primeira seção")
        href = links[0]["attrs"]["href"]
        for campo in ("profileUrn=urn%3Ali%3Afsd_profile%3AFICT0001", "recipient=FICT0001",
                      "screenContext=NON_SELF_PROFILE_VIEW", "interop=msgOverlay"):
            self.assertIn(campo, href)
        self.assertIn("Enviar mensagem", ler(sec).textos)
        # perfil de quem não é conexão: nenhum link de mensagem na primeira seção, mas há nos cartões de outras
        # pessoas da mesma página (medido: «havia 10 na página»)
        html = self.get("/in/carla-inventada/")
        sec, _ = secoes_de_main(html)[0]
        self.assertFalse([e for e in ler(sec).elementos if "/messaging/compose/" in e["attrs"].get("href", "")])
        self.assertTrue([e for e in ler(html).elementos if "/messaging/compose/" in e["attrs"].get("href", "")
                         and "/main/" in e["caminho"] + "/"], "cartões de outras pessoas com link de mensagem")

    def test_pagina_de_mensagem_nova_pelo_link(self):
        sec, _ = secoes_de_main(self.get("/in/ana-exemplo/"))[0]
        href = [e for e in ler(sec).elementos if "/messaging/compose/" in e["attrs"].get("href", "")][0]["attrs"]["href"]
        s, html, _ = self.pedir(self.telas, href)
        self.assertEqual(s, 200, "o endereço do link abre uma página inteira (sem trocar de endereço)")
        a = ler(html)
        for t in ("Lista de conversas", "Mensagem nova", "Conexão de 1º grau"):
            self.assertIn(t, a.textos)
        self.assertTrue([e for e in a.elementos if e["attrs"].get("aria-label") == "Inserir destinatários da mensagem"])
        pilulas = [e for e in a.elementos if "artdeco-pill" in e["attrs"].get("class", "").split()]
        self.assertEqual([e["tag"] for e in pilulas], ["button"])
        textos_pilula = [e for e in a.elementos if "artdeco-pill__text" in e["attrs"].get("class", "").split()]
        self.assertEqual(len(textos_pilula), 1)
        self.assertIn("Ana Exemplo", a.textos)
        self.assertTrue([e for e in a.elementos if "msg-conversation-listitem" in e["attrs"].get("class", "").split()])
        caixa = [e for e in a.elementos if e["attrs"].get("role") == "textbox"]
        self.assertEqual(caixa[0]["attrs"].get("aria-label"), "Escreva uma mensagem")
        botao = [e for e in a.elementos if "msg-form__send-button" in e["attrs"].get("class", "").split()]
        self.assertIn("disabled", botao[0]["attrs"])
        # depois do envio o endereço vira o da conversa nova, sem recarregar, e o título da conversa o nome
        js = self.get("/_estatico/pagina.js")
        self.assertIn("history.replaceState(null, '', '/messaging/thread/' + j.conversa + '/')", js)
        self.assertIn("C.novaTitulo", js)
        self.assertIn('"novaTitulo"', html)

    def test_aceite_como_medido(self):
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": None})
        self.assertIn("Pessoas 2", ler(self.get("/mynetwork/invitation-manager/sent/")).textos)
        self.ctl("/aceitar", {"pessoa": "carla-inventada"})
        enviados = ler(self.get("/mynetwork/invitation-manager/sent/"))
        self.assertIn("Pessoas 1", enviados.textos)
        self.assertNotIn("/in/carla-inventada/", [e["attrs"].get("href") for e in enviados.elementos])
        sec, textos = secoes_de_main(self.get("/in/carla-inventada/"))[0]
        el = ler(sec).elementos
        self.assertEqual(textos[1:3], ["· 1º", "• 2º"])
        self.assertFalse([e for e in el if "/preload/custom-invite/" in e["attrs"].get("href", "")])
        self.assertFalse([e for e in el if e["attrs"].get("aria-label", "").startswith("Pendente;")])
        links = [e for e in el if "/messaging/compose/" in e["attrs"].get("href", "")]
        self.assertEqual(len(links), 1)
        self.assertRegex(links[0]["attrs"]["href"], r"recipient=FICT\d{4}")

    def test_recusado_e_retirado_somem_sem_virar_1o_grau(self):
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": None})
        self.acao("/_acoes/convite", {"pessoa": "daniel-modelo", "nota": None})
        self.assertEqual(self.ctl("/recusar", {"pessoa": "carla-inventada", "como": "recusado"})[0], 200)
        self.assertEqual(self.ctl("/recusar", {"pessoa": "daniel-modelo", "como": "retirado"})[0], 200)
        enviados = ler(self.get("/mynetwork/invitation-manager/sent/"))
        self.assertIn("Pessoas 1", enviados.textos)  # só o de Elisa, semeado
        for pid, grau in (("carla-inventada", "• 2º"), ("daniel-modelo", "• 3º+")):
            sec, textos = secoes_de_main(self.get(f"/in/{pid}/"))[0]
            el = ler(sec).elementos
            self.assertEqual(textos[1:3], ["· 1º", grau])
            self.assertFalse([e for e in el if "/messaging/compose/" in e["attrs"].get("href", "")], pid)
            self.assertFalse([e for e in el if e["attrs"].get("aria-label", "").startswith("Pendente;")], pid)
        _, est = self.ctl("/estado")
        self.assertEqual(sorted(c["status"] for c in est["convites"] if c["pessoa"] in ("carla-inventada", "daniel-modelo")),
                         ["recusado", "retirado"])
        self.assertEqual(self.ctl("/recusar", {"pessoa": "carla-inventada", "como": "recusado"})[0], 400)
        self.assertEqual(self.ctl("/recusar", {"pessoa": "elisa-hipotese", "como": "outro"})[0], 400)

    def test_perfil_preguicoso_so_topo_e_atividades(self):
        self.assertEqual(self.ctl("/estado")[1]["opcoes"]["carga_do_perfil"], "inteira")
        self.assertEqual(self.ctl("/opcoes", {"carga_do_perfil": "topo-e-atividades"})[0], 200)
        a = ler(self.get("/in/ana-exemplo/"))
        for fora in ("Sobre", "Destaques", "Serviços"):
            self.assertNotIn(fora, a.textos)
        for dentro in ("Ana Exemplo", "Atividades", "Publicação fictícia de Ana."):
            self.assertIn(dentro, a.textos)
        self.assertTrue([x for x in a.no_modelo if x["tag"] == "h2"], "as outras partes esperam a página ficar à vista")
        self.assertEqual(self.ctl("/opcoes", {"carga_do_perfil": "outra"})[0], 400)

    def test_convite_enviado_com_link_do_avatar_vazio(self):
        html = self.get("/mynetwork/invitation-manager/sent/")
        item = html.split('role="listitem"', 1)[1]
        primeiro = ler("<div " + item).elementos
        links = [e for e in primeiro if e["tag"] == "a" and e["attrs"].get("href", "").startswith("/in/")]
        self.assertGreaterEqual(len(links), 1)
        # o primeiro link do perfil no item não tem texto (décima quinta medida: o nome veio vazio por ele)
        corpo_link = item.split("<a", 1)[1].split("</a>", 1)[0]
        self.assertEqual(ler("<a" + corpo_link + "</a>").textos, [])
        self.assertIn("Elisa Hipotese", ler("<div " + item).textos)

    def test_falhas_novas_so_pelo_controle(self):
        for f in ("perfil-titulo-diferente", "compose-pilula-de-outra-pessoa", "compose-duas-pilulas"):
            self.assertEqual(self.ctl("/opcoes", {"falha": f})[1]["opcoes"]["falha"], f)
        self.ctl("/opcoes", {"falha": "perfil-titulo-diferente"})
        self.assertNotIn("<title>Carla Inventada | LinkedIn</title>", self.get("/in/carla-inventada/"))
        self.ctl("/opcoes", {"falha": "compose-pilula-de-outra-pessoa"})
        html = self.get("/messaging/compose/?recipient=FICT0001")
        pil = html.split("artdeco-pill__text", 1)[1].split(">", 1)[1].split("<", 1)[0]
        self.assertEqual(html.count('artdeco-pill__text"'), 1)
        self.assertNotEqual(pil, "Ana Exemplo")
        self.ctl("/opcoes", {"falha": "compose-duas-pilulas"})
        a = ler(self.get("/messaging/compose/?recipient=FICT0001"))
        self.assertEqual(len([e for e in a.elementos if "artdeco-pill__text" in e["attrs"].get("class", "").split()]), 2)
        self.ctl("/opcoes", {"falha": None})


class TestMedida16(Base):
    """Décima sexta medida (19/11 e 20/11/2026): o perfil de quem NÃO aceitou engana (dois textos de grau na
    primeira seção, um que não aparece na tela; link de mensagem com destinatário mesmo sem conexão, pela conta
    que escreve a quem não é conexão; nem convidar nem «Pendente» com a aba escondida), e a lista de conexões
    ordenada por «Adicionados recentemente» separa quem aceitou de quem não aceitou sem abrir perfil."""

    def textos_de_grau(self, pid):
        sec, _ = secoes_de_main(self.get(f"/in/{pid}/"))[0]
        # cada folha de grau com o estilo dela (ESCONDIDO = não aparece na tela)
        import re as _re
        return [(m.group(2), "clip:rect(0 0 0 0)" in m.group(1))
                for m in _re.finditer(r'<span([^>]*)>([·•] (?:1º|2º|3º\+))</span>', sec)]

    def test_dois_textos_de_grau_um_que_nao_aparece(self):
        self.assertEqual(self.textos_de_grau("elisa-hipotese"), [("· 1º", True), ("• 2º", False)])
        self.assertEqual(self.textos_de_grau("ana-exemplo"), [("· 1º", False), ("• 2º", True)])
        self.assertEqual(self.textos_de_grau("daniel-modelo"), [("· 1º", True), ("• 3º+", False)])
        self.assertEqual(self.ctl("/opcoes", {"grau_no_topo": "os-dois-a-vista"})[0], 200)
        self.assertEqual(self.textos_de_grau("elisa-hipotese"), [("· 1º", False), ("• 2º", False)])
        self.assertEqual(self.ctl("/opcoes", {"grau_no_topo": "outro"})[0], 400)

    def test_link_de_mensagem_de_quem_nao_e_conexao_pela_opcao(self):
        compor = lambda pid: [e for e in ler(secoes_de_main(self.get(f"/in/{pid}/"))[0][0]).elementos
                              if "/messaging/compose/" in e["attrs"].get("href", "")]
        self.assertEqual(compor("elisa-hipotese"), [])
        self.ctl("/opcoes", {"mensagem_a_quem_nao_e_conexao": True})
        links = compor("elisa-hipotese")
        self.assertEqual(len(links), 1)
        self.assertRegex(links[0]["attrs"]["href"], r"recipient=FICT\d{4}")

    def test_sem_convidar_nem_pendente_com_a_aba_escondida(self):
        tem = lambda pid, pedaco: pedaco in "".join(e["attrs"].get("href", "") + e["attrs"].get("aria-label", "")
                                                   for e in ler(self.get(f"/in/{pid}/")).elementos)
        self.assertTrue(tem("elisa-hipotese", "Pendente;"))
        self.assertTrue(tem("carla-inventada", "/preload/custom-invite/?vanityName=carla-inventada"))
        self.ctl("/opcoes", {"carga_do_perfil": "topo-e-atividades"})
        self.assertFalse(tem("elisa-hipotese", "Pendente;"))
        self.assertFalse(tem("carla-inventada", "/preload/custom-invite/?vanityName=carla-inventada"))
        a = ler(self.get("/in/elisa-hipotese/"))
        self.assertTrue([x for x in a.no_modelo if x["attrs"].get("aria-label", "").startswith("Pendente;")],
                        "o «Pendente» espera a página à vista")

    def test_sinal_antigo_da_falso_aceite_no_perfil_com_armadilhas(self):
        """O sinal da décima quarta medida («· 1º» na primeira seção, link de mensagem com `recipient`, sem
        convidar nem «Pendente») lido no perfil de Elisa, que NÃO aceitou (o convite segue pendente)."""
        self.ctl("/opcoes", {"carga_do_perfil": "topo-e-atividades", "mensagem_a_quem_nao_e_conexao": True})
        sec, textos = secoes_de_main(self.get("/in/elisa-hipotese/"))[0]
        el = ler(sec).elementos
        um = "· 1º" in textos
        link = any("/messaging/compose/" in e["attrs"].get("href", "") and "recipient=" in e["attrs"]["href"] for e in el)
        convida = any("/preload/custom-invite/" in e["attrs"].get("href", "") for e in el)
        pendente = any(e["attrs"].get("aria-label", "").startswith("Pendente;") for e in el)
        self.assertTrue(um and link and not convida and not pendente, "o sinal antigo diz «aceito»")
        self.assertIn("/in/elisa-hipotese/", [e["attrs"].get("href") for e in ler(self.get("/mynetwork/invitation-manager/sent/")).elementos])
        self.assertNotIn("/in/elisa-hipotese/", [e["attrs"].get("href") for e in ler(self.get("/mynetwork/invite-connect/connections/")).elementos])

    def test_conexoes_ordenadas_com_quem_aceitou_no_comeco(self):
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": None})
        self.ctl("/aceitar", {"pessoa": "elisa-hipotese"})
        _, antes = self.ctl("/registro")
        a = ler(self.get("/mynetwork/invite-connect/connections/"))
        self.assertIn("3 conexões", a.textos)
        self.assertIn("Adicionados recentemente", a.textos)
        primeiros = [b["links"][0] for b in blocos_da_coluna(self.get("/mynetwork/invite-connect/connections/"))[::2]]
        self.assertEqual(primeiros[0], "/in/elisa-hipotese/", "quem aceitou por último vem primeiro")
        self.assertEqual(sorted(primeiros[1:]), ["/in/ana-exemplo/", "/in/bruno-ficticio/"])
        self.assertNotIn("/in/carla-inventada/", primeiros, "convite pendente não está na lista de conexões")
        _, depois = self.ctl("/registro")
        self.assertEqual(len(depois["registro"]), len(antes["registro"]), "abrir a lista de conexões não é visita")


class Filhos(HTMLParser):
    """Os filhos diretos da coluna `data-testid="lazy-column"`: de cada um, a tag, os links /in/ e as folhas com texto."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.prof, self.col, self.filhos, self.folha = 0, None, [], None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("img", "input", "br", "meta"):
            return
        self.prof += 1
        if self.col is None and a.get("data-testid") == "lazy-column":
            self.col = self.prof
        elif self.col is not None and self.prof == self.col + 1:
            self.filhos.append({"tag": tag, "links": [], "folhas": [], "todos_links": 0, "role": a.get("role")})
        if self.col is not None and self.prof > self.col + 1 and self.filhos:
            if tag == "a":
                self.filhos[-1]["todos_links"] += 1
                if a.get("href", "").startswith("/in/"):
                    self.filhos[-1]["links"].append(a["href"])
            if a.get("role"):
                self.filhos[-1]["role"] = self.filhos[-1]["role"] or a.get("role")
        self.folha = tag

    def handle_endtag(self, tag):
        if tag in ("img", "input", "br", "meta"):
            return
        if self.col is not None and self.prof == self.col:
            self.col = -999
        self.prof -= 1

    def handle_data(self, data):
        if data.strip() and self.col not in (None, -999) and self.prof > self.col + 1 and self.filhos:
            self.filhos[-1]["folhas"].append((self.folha, data.strip()))


def blocos_da_coluna(html):
    f = Filhos()
    f.feed(html)
    return f.filhos


class TestMedida17(Base):
    """A lista de conexões pela décima sétima medida (20/11/2026): contador com ponto de milhar, coluna sem item de
    lista, filhos alternando bloco e separador, a data em cada bloco, da mais nova para a mais antiga, 10 na abertura e
    10 por clique em «Carregar mais»."""

    def mil_e_oitenta_e_sete(self):
        self.ctl("/reiniciar", {"vazio": True})
        h = agora() - timedelta(days=1)
        self.ctl("/elenco", {"limpar": True, "lotes": [
            {"prefixo": "Contato de teste", "de": 1, "ate": 1000, "grau": 1, "titulo": "Cargo fictício",
             "conectado_em": h.isoformat(), "passo_horas": 12},
            {"prefixo": "Contato de teste", "de": 1001, "ate": 1087, "grau": 1, "titulo": "Cargo fictício",
             "conectado_em": (h - timedelta(hours=12 * 1000)).isoformat(), "passo_horas": 12}]})

    def test_contador_com_ponto_de_milhar(self):
        self.mil_e_oitenta_e_sete()
        html = self.get("/mynetwork/invite-connect/connections/")
        self.assertIn('>1.087 conexões</p>', html)

    def test_coluna_sem_item_de_lista_e_filhos_alternados(self):
        self.mil_e_oitenta_e_sete()
        html = self.get("/mynetwork/invite-connect/connections/")
        self.assertNotIn('role="listitem"', html)
        filhos = blocos_da_coluna(html)
        self.assertEqual(len(filhos), 20, "10 conexões na abertura = 20 filhos")
        for i, f in enumerate(filhos):
            self.assertEqual(f["tag"], "div")
            if i % 2 == 0:
                self.assertEqual(f["todos_links"], 3, f"bloco {i}: 3 links")
                self.assertEqual(len(set(f["links"])), 1, "foto e nome para o mesmo /in/")
            else:
                self.assertEqual(f["todos_links"], 0, f"separador {i}: sem link")
        self.assertIn('<main class="', html)
        self.assertIn('id="workspace"', html)

    def test_bloco_com_as_folhas_na_ordem_medida(self):
        self.mil_e_oitenta_e_sete()
        b = blocos_da_coluna(self.get("/mynetwork/invite-connect/connections/"))[0]
        d = (agora() - timedelta(days=1)).date()
        meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
                 "novembro", "dezembro"]
        self.assertEqual([x for x in b["folhas"]], [("p", "Contato de teste 0001"), ("span", "Cargo fictício"),
                         ("p", f"Conexão feita em {d.day} de {meses[d.month - 1]} de {d.year}"), ("span", "Enviar mensagem")])

    def test_da_mais_nova_para_a_mais_antiga(self):
        self.mil_e_oitenta_e_sete()
        self.ctl("/pessoas", {"nome": "Pessoa Nova Ficticia", "id": "pessoa-nova", "grau": 2, "convite_pendente": True})
        self.ctl("/aceitar", {"pessoa": "pessoa-nova"})
        _, est = self.ctl("/estado")
        datas = []
        de = 0
        primeiro = blocos_da_coluna(self.get("/mynetwork/invite-connect/connections/"))[0]["links"][0]
        self.assertEqual(primeiro, "/in/pessoa-nova/", "quem aceitou agora vem primeiro")
        while de < 200:
            _, j = self.pedir_json(f"/_dados/conexoes?de={de}")
            datas += [x[1] for f in blocos_da_coluna('<div data-testid="lazy-column">' + j["html"] + "</div>")[::2]
                      for x in f["folhas"] if x[1].startswith("Conexão feita em ")]
            de += 10
        self.assertEqual(len(datas), 200)
        conv = [self.data(x) for x in datas]
        self.assertEqual(conv, sorted(conv, reverse=True), "sem inversão")

    def pedir_json(self, caminho):
        s, txt, _ = self.pedir(self.telas, caminho)
        return s, json.loads(txt)

    @staticmethod
    def data(t):
        meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
                 "novembro", "dezembro"]
        _, _, _, dia, _, mes, _, ano = t.split(" ")
        return (int(ano), meses.index(mes) + 1, int(dia))

    def test_carregar_mais_dez_por_clique_ate_o_fim(self):
        self.mil_e_oitenta_e_sete()
        html = self.get("/mynetwork/invite-connect/connections/")
        self.assertRegex(html, r'<button [^>]*>Carregar mais</button>')
        self.assertLess(html.index("<main"), html.index(">Carregar mais<"), "o botão fica dentro de main")
        self.assertLess(html.index(">Carregar mais<"), html.index("</main>"))
        _, j = self.pedir_json("/_dados/conexoes?de=10")
        self.assertEqual(len(blocos_da_coluna('<div data-testid="lazy-column">' + j["html"] + "</div>")), 20)
        self.assertFalse(j["fim"])
        _, j = self.pedir_json("/_dados/conexoes?de=1080")
        self.assertEqual(len(blocos_da_coluna('<div data-testid="lazy-column">' + j["html"] + "</div>")), 14)
        self.assertTrue(j["fim"])
        self.assertEqual(self.ctl("/conexoes-cliques")[1]["cliques"], 2)

    def test_metade_botao_para_e_sumidas(self):
        self.mil_e_oitenta_e_sete()
        self.assertEqual(self.ctl("/opcoes", {"carga_conexoes": "metade"})[0], 200)
        _, j = self.pedir_json("/_dados/conexoes?de=540")
        self.assertTrue(j["fim"], "na metade a lista acaba (o contador diz 1.087)")
        self.assertIn(">1.087 conexões<", self.get("/mynetwork/invite-connect/connections/"))
        self.ctl("/opcoes", {"carga_conexoes": "botao-para"})
        self.ctl("/reiniciar", {"vazio": True})
        self.mil_e_oitenta_e_sete()
        _, j1 = self.pedir_json("/_dados/conexoes?de=10")
        _, j2 = self.pedir_json("/_dados/conexoes?de=20")
        self.assertTrue(j1["html"] and not j2["html"] and not j2["fim"], "do segundo clique em diante nada chega")
        self.assertEqual(self.ctl("/opcoes", {"carga_conexoes": "outra"})[0], 400)
        self.ctl("/opcoes", {"carga_conexoes": "por-botao", "falha": "conexoes-sumidas"})
        a = ler(self.get("/mynetwork/invite-connect/connections/"))
        self.assertFalse([e for e in a.elementos if e["attrs"].get("data-testid") == "lazy-column"])


class TestSalesNavigator(Base):
    """As telas do Sales Navigator pela décima, décima primeira e décima segunda medidas (19/11/2026)."""

    def trinta(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [
            {"nome": f"Lead Ficticio {n:02d}", "id": f"lead-ficticio-{n:02d}", "grau": 2 if n % 3 else 3,
             "titulo": "Diretora fictícia na Empresa Modelo", "local": "Cidade Fictícia, Brasil", "sobre": "Resumo fictício."}
            for n in range(1, 31)]})

    def test_busca_com_total_25_por_pagina_e_dois_preenchidos(self):
        self.trinta()
        html = self.get("/sales/search/people?query=(keywords%3Adiretora)")
        a = ler(html)
        self.assertIn("30 resultados", a.textos)
        ol = [e for e in a.elementos if e["tag"] == "ol" and "artdeco-list" in e["attrs"].get("class", "").split()]
        self.assertEqual(len(ol), 1)
        lis = [e for e in a.elementos if e["tag"] == "li" and "artdeco-list__item" in e["attrs"].get("class", "").split()]
        self.assertEqual(len(lis), 25)
        self.assertEqual(html.count('href="/sales/lead/'), 2, "só 2 dos 25 vêm preenchidos")
        self.assertIn('aria-label="Página 1"', html)
        self.assertIn('aria-label="Página 2"', html)
        self.assertIn("artdeco-pagination", html)
        for t in ("Selecionar todos", "Salvar na lista", "Excluir dos salvos"):
            self.assertIn(t, a.textos)
        p2 = self.get("/sales/search/people?query=(keywords%3Adiretora)&page=2")
        self.assertEqual(p2.count("artdeco-list__item"), 5)

    def test_item_preenchido_como_medido(self):
        self.trinta()
        import re
        html = self.get("/sales/search/people?query=(keywords%3Adiretora)")
        m = re.search(r'href="/sales/lead/(ACw[A-Za-z0-9]+),NAME_SEARCH,([A-Z]{4})"', html)
        self.assertTrue(m)
        self.assertEqual(len(m.group(1)), 39)
        self.assertIn('data-control-name="view_lead_panel_via_search_lead_name"', html)
        for k in ("person-name", "title", "company-name", "location", "job-title", "person-blurb"):
            self.assertIn(f'data-anonymize="{k}"', html)
        self.assertIn("· 2º", ler(html).textos)
        self.assertRegex(html, r'href="/sales/company/\d+"')
        for r in ("Salvar Lead Ficticio 01 como a lead", "Enviar mensagem a Lead Ficticio 01", "Ver mais ações para Lead Ficticio 01",
                  "3 conexões em comum"):
            self.assertIn(f'aria-label="{r}"', html)
        s, txt, _ = self.pedir(self.telas, "/_dados/sales-item?pessoa=lead-ficticio-05")
        self.assertIn("Lead Ficticio 05", json.loads(txt)["html"])

    def test_pagina_do_lead_e_o_menu_com_o_perfil_comum(self):
        self.trinta()
        _, j = self.ctl("/lead?pessoa=lead-ficticio-03")
        _, antes = self.ctl("/registro?tipo=visita")
        html = self.get(j["lead"])
        _, depois = self.ctl("/registro?tipo=visita")
        self.assertEqual(len(depois["registro"]) - len(antes["registro"]), 1, "abrir o lead é visita")
        for r in ("Salvar Lead Ficticio 03", "Abrir menu de estouro de ações"):
            self.assertIn(f'aria-label="{r}"', html)
        self.assertIn(">Enviar mensagem<", html)
        self.assertNotIn("Visualizar perfil do LinkedIn", html, "o menu monta só depois do clique (suposto)")
        self.assertIn('"perfil": "/in/lead-ficticio-03/"', html)

    def test_boas_vindas_e_mil_resultados(self):
        self.trinta()
        self.ctl("/opcoes", {"sales_boas_vindas_feitas": False})
        s, _, h = self.pedir(self.telas, "/sales/search/people?query=(keywords%3Adiretora)")
        self.assertEqual((s, h.get("Location")), (302, "/sales/on-boarding/welcome"))
        self.assertIn("Comece já", self.get("/sales/on-boarding/welcome"))
        self.ctl("/opcoes", {"sales_boas_vindas_feitas": True, "sales_total_texto": "340 mil resultados"})
        self.assertIn("340 mil resultados", ler(self.get("/sales/search/people?query=(keywords%3Adiretora)")).textos)


class TestMedidas18a20(Base):
    """Décima oitava, décima nona e vigésima medidas (20/11/2026): os campos de anexo e a mensagem só com anexo; a chave
    do perfil com símbolo fora do ASCII; em aba nunca mostrada, a lista de conexões sem o botão «Carregar mais»; a busca
    de pessoas só de 1º grau pelo nome."""

    SIMBOLO = "eva-ficticia-®"   # chave fictícia com «®», como o endereço do contato de teste 4

    def elenco(self):
        self.ctl("/reiniciar", {"vazio": True})
        h = agora() - timedelta(days=1)
        self.ctl("/elenco", {"limpar": True, "pessoas": [
            {"nome": "Eva Ficticia", "id": self.SIMBOLO, "grau": 2, "convite_pendente": True},
            {"nome": "Gabriel Ficticio", "id": "gabriel-ficticio", "grau": 2, "convite_pendente": True}],
            "lotes": [{"prefixo": "Contato de teste", "de": 1, "ate": 14, "grau": 1, "titulo": "Cargo fictício",
                       "conectado_em": h.isoformat(), "passo_horas": 12}]})
        self.assertEqual(self.ctl("/aceitar", {"pessoa": self.SIMBOLO})[0], 200)

    def cru(self, caminho_bytes):
        """Pedido com os bytes do caminho como vêm (sem codificar), como faz um cliente que não codifica."""
        import socket
        host, porta = self.telas.split("//")[1].split(":")
        with socket.create_connection((host, int(porta)), timeout=10) as so:
            so.sendall(b"GET " + caminho_bytes + b" HTTP/1.0\r\nHost: " + host.encode() + b"\r\n\r\n")
            bruto = b""
            while True:
                x = so.recv(65536)
                if not x:
                    break
                bruto += x
        cab, _, corpo = bruto.partition(b"\r\n\r\n")
        return int(cab.split(b" ")[1]), corpo.decode("utf-8")

    # ---------- vigésima medida ----------
    def test_m20_chave_com_simbolo_nas_duas_formas(self):
        self.elenco()
        cod = "/in/eva-ficticia-%C2%AE/"
        self.assertIn("Eva Ficticia", self.get(cod))
        self.assertIn("Eva Ficticia", self.get("/in/EVA-FICTICIA-%c2%ae/"))
        s, corpo = self.cru("/in/eva-ficticia-®/".encode("utf-8"))
        self.assertEqual(s, 200)
        self.assertIn("Eva Ficticia", corpo)
        # a página escreve o endereço codificado nos links (a lista de conexões e a busca de 1º grau)
        self.assertIn('href="' + cod + '"', self.get("/mynetwork/invite-connect/connections/"))
        self.assertIn('href="' + cod + '"', self.get("/search/results/people/?keywords=Eva&network=%5B%22F%22%5D"))

    def test_m20_aba_nunca_mostrada_sem_botao_carregar_mais(self):
        self.elenco()
        html = self.get("/mynetwork/invite-connect/connections/")
        self.assertEqual(len([b for b in blocos_da_coluna(html) if b["links"]]), 10, "só as 10 primeiras")
        fora = re.sub(r"<template\b.*?</template>", "", html, flags=re.S)
        self.assertNotIn(">Carregar mais<", fora, "no documento (aba nunca mostrada) não há o botão")
        self.assertRegex(html, r"<template [^>]*><button [^>]*>Carregar mais</button></template>",
                         "o botão só entra quando a página fica à vista (roteiro da página)")
        self.assertIn('"botaoModelo"', html)

    def test_m20_busca_de_primeiro_grau_pelo_nome(self):
        self.elenco()
        html = self.get("/search/results/people/?keywords=Eva%20Ficticia&network=%5B%22F%22%5D")
        cartoes = re.findall(r'<div [^>]*role="listitem"[^>]*>(.*?)</div></div>', html, flags=re.S)
        self.assertEqual(len(cartoes), 1)
        self.assertIn('href="/in/eva-ficticia-%C2%AE/"', cartoes[0])
        self.assertIn("• 1°", cartoes[0])
        self.assertLess(html.index("<main"), html.index('role="listitem"'))
        self.assertNotIn("Nenhum resultado", html)
        nada = self.get("/search/results/people/?keywords=Gabriel%20Ficticio&network=%5B%22F%22%5D")
        self.assertNotIn('role="listitem"', nada)
        self.assertIn(">Nenhum resultado<", nada)

    # ---------- décima oitava medida ----------
    def test_m18_dois_campos_sem_rotulo_e_a_lista_da_previa(self):
        self.ctl("/reiniciar", {})
        c = self.conversa_de("ana-exemplo")
        html = self.get(f"/messaging/thread/{c['id']}/")
        form = next(x for x in re.findall(r"<form\b.*?</form>", html, flags=re.S) if "msg-form__contenteditable" in x)
        campos = re.findall(r"<input [^>]*>", form)
        self.assertEqual(len(campos), 2)
        for x in campos:
            self.assertIn('type="file"', x)
            self.assertNotIn("aria-label", x)
            self.assertRegex(x, r'class="[^"]*\bmsg-form__attachment-upload-input hidden\b')
        self.assertIn('accept="image/*"', campos[0])
        self.assertIn('accept="image/*,.ai,.psd,.pdf,.doc,.docx,.ppt,.pptx,.pps,.ppsx,.xls,.xlsx,.txt,.eml,.mov,.mp4"', campos[1])
        self.assertIn('aria-label="Anexar imagem à conversa com Ana Exemplo"', form)
        self.assertIn('aria-label="Anexar arquivo à conversa com Ana Exemplo"', form)
        self.assertRegex(form, r'class="[^"]*\bmsg-form__attachment-list\b')

    # ---------- décima nona medida ----------
    def test_m19_mensagem_so_com_anexo_sem_corpo(self):
        import base64
        self.ctl("/reiniciar", {})
        c = self.conversa_de("ana-exemplo")
        dados = b"%PDF-1.4 " + b"x" * 776
        s, r = self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "", "anexo": {
            "nome": "anexo-de-teste-pode-ignorar.pdf", "tipo": "application/pdf",
            "conteudo_base64": base64.b64encode(dados).decode()}})
        self.assertEqual(s, 200)
        html = self.get(f"/messaging/thread/{c['id']}/")
        i = html.index(r["urn"])
        msg = html[i:html.index("</li>", i)]
        self.assertNotIn("msg-s-event-listitem__body", msg, "mensagem só com anexo: sem corpo de texto")
        self.assertRegex(msg, r'<button class="[^"]*\bmsg-s-event-listitem__download-attachment-button\b[^"]*" type="button">')
        self.assertRegex(msg, r'<p class="[^"]*\bui-attachment__filename\b[^"]*">anexo-de-teste-pode-ignorar\.pdf</p>')
        self.assertRegex(msg, r'<p class="[^"]*\bui-attachment__filesize\b[^"]*">785 B</p>')
        self.assertIn(">Baixar<", msg)
        self.assertNotIn('role="group"', msg)
        self.assertIn("Enviado em", msg)


class TestMedidas23e24(Base):
    """Vigésima terceira e vigésima quarta medidas (20/11/2026): retirar o convite pela lista de convites enviados (o link
    «Retirar convite enviado a <nome>», o modal, o aviso, o contador e o item que some) e o perfil depois da retirada (sem
    o link de convite; «Convidar <nome> para se conectar» no menu «Mais»; o novo convite barrado por 3 semanas). O que a
    página faz no navegador (abrir e fechar o modal, o item sair sem recarregar) se prova nos testes da extensão."""

    def elenco(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [
            {"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 2, "convite_pendente": True},
            {"nome": "Gabriel Ficticio", "id": "gabriel-ficticio", "grau": 2, "convite_pendente": True}]})

    def test_m23_link_retirar_e_o_modal_no_documento(self):
        self.elenco()
        html = self.get("/mynetwork/invitation-manager/sent/")
        links = re.findall(r'<a [^>]*aria-label="Retirar convite enviado a ([^"]+)"[^>]*>Retirar</a>', html)
        self.assertEqual(sorted(links), ["Eva Ficticia", "Gabriel Ficticio"], "o controle «Retirar» é um link com o nome")
        for a in re.findall(r'<a [^>]*aria-label="Retirar convite[^>]*>', html):
            self.assertIn('href="/"', a, "o destino do link é a página inicial")
        self.assertNotRegex(html.split("<dialog")[0], r"<button[^>]*>Retirar</button>", "na lista, «Retirar» não é botão")
        fora = html.split('<div id="interop-outlet">')[0]
        dlg = re.search(r"<dialog\b[^>]*>.*?</dialog>", fora, flags=re.S)
        self.assertTrue(dlg, "o modal é um dialog no próprio documento, fora da raiz separada")
        d = dlg.group(0)
        self.assertNotIn(" open", d.split(">")[0], "fechado até o clique")
        self.assertRegex(d, r"<header [^>]*style=\"height:50px;box-sizing:border-box;padding:12px 48px 12px 24px;"
                            r"border-bottom:1px solid rgba\(140,140,140,0.2\)")
        self.assertRegex(d, r'<h2 [^>]*style="font-size:20px;line-height:25px;font-weight:600;color:rgba\(0,0,0,0.9\)[^"]*">Retirar convite</h2>')
        self.assertRegex(d, r'<button [^>]*aria-label="Fechar"[^>]*width:32px;height:32px;border-radius:24px')
        self.assertIn(">Caso retire o convite agora, você não poderá reenviá-lo à mesma pessoa por até 3 semanas.</p>", d)
        self.assertRegex(d, r"font-size:12px;line-height:15px;font-weight:400")
        botoes = re.findall(r"<button [^>]*>([^<]+)</button>", d.split("</header>")[1])
        self.assertEqual(botoes, ["Cancelar", "Retirar"], "os dois botões, «Retirar» por último")
        self.assertRegex(d, r'height:32px;border-radius:24px;padding:4px 16px;font-size:16px;font-weight:600[^"]*;background:transparent;'
                            r'color:rgb\(10,102,194\);border:0;box-shadow:inset 0 0 0 1px rgb\(10,102,194\)">Cancelar')
        self.assertRegex(d, r'background:rgb\(10,102,194\);color:#fff;border:0">Retirar')
        self.assertRegex(d, r"justify-content:flex-end;gap:8px;padding:0 16px 16px 0")
        self.assertRegex(html, r"dialog\._[a-z0-9]+\{background:#fff;border-radius:8px;border:0;padding:0;width:320px;max-width:100%;"
                               r"box-shadow:rgba\(140,140,140,0.2\) 0 0 1px 0,rgba\(0,0,0,0.3\) 0 4px 12px 0;")
        self.assertRegex(html, r"dialog\._[a-z0-9]+::backdrop\{background:rgba\(0, 0, 0, 0.75\)\}")

    def test_m24_retirar_guarda_a_hora_e_tira_da_lista(self):
        self.elenco()
        s, r = self.acao("/_acoes/retirar", {"pessoa": "eva-ficticia"})
        self.assertEqual(s, 200)
        _, est = self.ctl("/estado")
        c = next(x for x in est["convites"] if x["pessoa"] == "eva-ficticia")
        self.assertEqual(c["status"], "retirado")
        self.assertEqual(c["hora_retirada"], r["hora_retirada"])
        self.assertEqual([x["para"] for x in est["registro"] if x["tipo"] == "retirada"], ["eva-ficticia"])
        html = self.get("/mynetwork/invitation-manager/sent/")
        self.assertIn(">Pessoas 1<", html)
        self.assertNotIn("Eva Ficticia", html)
        self.assertEqual(self.acao("/_acoes/retirar", {"pessoa": "eva-ficticia"})[0], 400, "sem convite pendente, recusa")

    def test_m24_perfil_depois_da_retirada_convite_no_mais(self):
        self.elenco()
        self.acao("/_acoes/retirar", {"pessoa": "eva-ficticia"})
        html = self.get("/in/eva-ficticia/")
        self.assertNotIn("/preload/custom-invite/", html.split("Mais perfis para você")[-1].split("</aside>")[-1],
                         "não há mais o link de convite do dono")
        self.assertRegex(html, r'<button [^>]*aria-label="Mais ações"[^>]*>Mais</button>')
        self.assertRegex(html, r'<button [^>]*aria-label="Seguir Eva Ficticia"')
        menu = re.search(r'<div [^>]*role="menu"[^>]*hidden[^>]*>(.*?)</div></div>', html, flags=re.S) or \
            re.search(r'<div [^>]*role="menu"[^>]*>(.*)', html, flags=re.S)
        itens = re.findall(r'<div [^>]*role="menuitem"[^>]*aria-label="([^"]+)"', menu.group(0))
        self.assertEqual(itens, ["Ver no Sales Navigator", "Enviar perfil em uma mensagem", "Salvar como PDF",
                                 "Convidar Eva Ficticia para se conectar", "Seguir", "Denunciar", "Bloquear", "Sobre este usuário"])
        self.assertIn('"barrado": true', html)
        # quem nunca teve convite retirado segue com o link da primeira seção
        outro = self.get("/in/gabriel-ficticio/")
        self.assertIn('aria-label="Pendente; clique para retirar o convite enviado a Gabriel Ficticio"', outro)
        self.assertNotIn('role="menu"', outro)

    def test_m24_novo_convite_barrado_por_tres_semanas(self):
        self.elenco()
        self.ctl("/relogio", {"fixar": "2026-11-20T11:02:58-03:00"})
        self.acao("/_acoes/retirar", {"pessoa": "eva-ficticia"})
        s, r = self.acao("/_acoes/convite", {"pessoa": "eva-ficticia"})
        self.assertEqual((s, r["erro"]), (409, "retirado-ha-pouco"))
        _, est = self.ctl("/estado")
        self.assertEqual([x["tipo"] for x in est["registro"] if x.get("para") == "eva-ficticia" and x["tipo"].startswith("convite")],
                         ["convite-barrado"], "nada foi enviado")
        self.assertIn("O convite não foi enviado a ", (AQUI_PAGINA := (Path(__file__).resolve().parents[1] / "estatico" / "pagina.js").read_text(encoding="utf-8")))
        self.assertIn("Você pode reenviar um convite 3 semanas após retirá-lo.", AQUI_PAGINA)
        self.ctl("/relogio", {"adiantar": "20d23h"})
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "eva-ficticia"})[0], 409, "20 dias e 23 horas: ainda barrado")
        self.assertIn('"barrado": true', self.get("/in/eva-ficticia/"))
        self.ctl("/relogio", {"adiantar": "1h"})
        self.assertIn('"barrado": false', self.get("/in/eva-ficticia/"))
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "eva-ficticia"})[0], 200, "21 dias depois: pode")

    def test_m25_endereco_apos_envio(self):
        self.ctl("/reiniciar", {})
        self.assertIn('"enderecoAposEnvio": "muda"', self.get("/feed/"))
        self.ctl("/opcoes", {"endereco_apos_envio": "fica"})
        self.assertIn('"enderecoAposEnvio": "fica"', self.get("/feed/"))
        self.assertEqual(self.ctl("/opcoes", {"endereco_apos_envio": "outro"})[0], 400)


class TestMedida22(Base):
    """Vigésima segunda medida (20/11/2026): a caixa de mensagens do Sales Navigator. A lista por links, a marca de quem
    aceitou a mensagem paga, a caixa de texto simples, o campo de arquivo sem rótulo fora do formulário, «Enviar»
    desligado com a caixa vazia e a mensagem com texto e anexo juntos. A prévia e o botão no navegador se provam nos
    testes da extensão."""

    PDF = base64.b64encode(b"%PDF-1.4 ficticio de teste").decode()

    def preparar(self, responde=True):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [{"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 2}]})
        _, r = self.ctl("/sales-conversa", {"pessoa": "eva-ficticia", "texto": "Mensagem paga de teste."})
        cid = r["conversa"]["id"]
        _, est = self.ctl("/estado")
        self.assertEqual(est["sales_creditos"], 49, "a mensagem paga gasta 1 crédito")
        if responde:
            self.ctl("/sales-responder", {"conversa": cid, "texto": "Resposta de teste da Eva."})
        return cid

    def test_m22_lista_por_links_e_marca_de_aceite(self):
        cid = self.preparar()
        s, _, h = self.pedir(self.telas, "/sales/inbox")
        self.assertEqual((s, h.get("Location")), (302, f"/sales/inbox/{cid}"), "a caixa abre direto na conversa")
        html = self.get(f"/sales/inbox/{cid}")
        # vigésima sétima medida: a lista chega depois da página; os itens vêm no roteiro da página
        links = re.findall(r'<a [^>]*href="/sales/inbox/([^"]+)"[^>]*>(.*?)</a>', cfg_da_pagina(html)["salesLista"]["html"], flags=re.S)
        self.assertEqual(len(links), 1)
        self.assertEqual(links[0][0], cid)
        self.assertIn("Eva Ficticia", links[0][1])
        self.assertIn("Resposta de teste da Eva.", links[0][1], "o trecho da última mensagem no link")
        self.assertIn(">Aceitou seu InMail<", html)
        self.assertIn(">Créditos de InMail: 50 restante(s)<", html, "a resposta devolve o crédito (49 → 50)")
        self.assertIn(">Acessar mensagens do LinkedIn</a>", html)

    def test_m22_caixa_simples_e_campo_de_arquivo_fora_do_formulario(self):
        cid = self.preparar()
        html = self.get(f"/sales/inbox/{cid}")
        form = next(f for f in re.findall(r"<form\b.*?</form>", html, flags=re.S) if 'name="message"' in f)
        self.assertRegex(form, r'<textarea [^>]*name="message"[^>]*placeholder="Insira aqui sua mensagem…"')
        self.assertNotIn('contenteditable', form, "caixa de texto simples, não a caixa rica")
        self.assertNotIn("Assunto", html, "nenhum campo de assunto na resposta")
        enviar = re.search(r"<button [^>]*>Enviar</button>", form).group(0)
        self.assertIn('type="button"', enviar)
        self.assertIn(" disabled", enviar, "«Enviar» desligado com a caixa vazia")
        self.assertRegex(form, r'<button [^>]*type="button"[^>]*>Anexar arquivo</button>')
        arquivos = re.findall(r'<input [^>]*type="file"[^>]*>', html)
        self.assertEqual(len(arquivos), 1, "UM campo de arquivo")
        self.assertNotIn('type="file"', form, "o campo de arquivo fica FORA do formulário")
        self.assertNotIn("aria-label", arquivos[0], "sem rótulo")
        self.assertIn('accept=".doc,.docx,.xls,.xlsx,.pdf,.txt,.rtf,.odf,.html,.csv,.png,.jpg"', arquivos[0])
        js = (Path(__file__).resolve().parent.parent / "estatico" / "pagina.js").read_text(encoding="utf-8")
        self.assertIn("attachment-filename", js)
        self.assertIn("Remover anexo ", js)

    def test_m22_texto_e_anexo_numa_mensagem_so_sem_gastar_credito(self):
        cid = self.preparar()
        s, r = self.acao("/_acoes/sales-mensagem", {"conversa": cid, "texto": "Resposta com anexo.",
                                                    "anexo": {"nome": "teste.pdf", "tipo": "application/pdf", "conteudo_base64": self.PDF}})
        self.assertEqual(s, 200, r)
        _, est = self.ctl("/estado")
        c = est["sales_conversas"][0]
        ult = c["mensagens"][-1]
        self.assertEqual((ult["de"], ult["texto"], ult["anexo"]["nome"]), ("eu", "Resposta com anexo.", "teste.pdf"))
        self.assertEqual(est["sales_creditos"], 50, "responder a quem aceitou não gasta crédito")
        _, reg = self.ctl("/registro?tipo=sales-mensagem,sales-inmail")
        self.assertEqual([x["tipo"] for x in reg["registro"]], ["sales-mensagem"])
        html = self.get(f"/sales/inbox/{cid}").split("<script>")[0]
        self.assertRegex(html, r">Você</span><time [^>]*>\d{2}:\d{2}<")
        bloco = html.rsplit("Resposta com anexo.", 1)[1].split("</li>")[0]
        self.assertIn(">teste.pdf<", bloco, "o anexo na MESMA mensagem")
        self.assertRegex(bloco, r">\d+ b<")
        self.assertIn(">Baixar<", bloco)

    def test_m22_conversa_sem_aceite_e_outra_mensagem_paga(self):
        cid = self.preparar(responde=False)
        html = self.get(f"/sales/inbox/{cid}")
        self.assertIn(">Aguardando resposta de usuário do LinkedIn<", html)
        self.assertNotIn("Aceitou seu InMail", html)
        self.acao("/_acoes/sales-mensagem", {"conversa": cid, "texto": "Outra."})
        _, est = self.ctl("/estado")
        self.assertEqual(est["sales_creditos"], 48, "escrever sem aceite é outra mensagem paga (suposto)")
        _, reg = self.ctl("/registro?tipo=sales-inmail")
        self.assertEqual(len(reg["registro"]), 1)


def cfg_da_pagina(html):
    return json.loads(html.split("window.__MENTIRA__=", 1)[1].split(";</script>", 1)[0])


class TestMedida27(Base):
    """Vigésima sétima medida (20/11/2026): a caixa de verdade do Sales Navigator. A lista que chega depois da página, o
    identificador que termina em «=», e a forma real das mensagens (li › article, autor, time com datetime em UTC,
    assunto, corpo e anexo pela posição). A espera e a leitura no navegador se provam nos testes da extensão."""

    PDF = base64.b64encode(b"%PDF-1.4 ficticio de teste").decode()

    def preparar(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [{"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 2},
                                                       {"nome": "Gabriel Ficticio", "id": "gabriel-ficticio", "grau": 2}]})
        _, r = self.ctl("/sales-conversa", {"pessoa": "eva-ficticia", "texto": "Mensagem paga de teste.", "assunto": "Assunto fictício"})
        _, r2 = self.ctl("/sales-conversa", {"pessoa": "gabriel-ficticio", "texto": "Outra mensagem paga."})
        self.ctl("/sales-responder", {"conversa": r["conversa"]["id"], "texto": "Resposta de teste da Eva."})
        return r["conversa"]["id"], r2["conversa"]["id"]

    def test_m27_identificador_termina_em_igual_e_abre(self):
        eva, gab = self.preparar()
        for cid in (eva, gab):
            self.assertRegex(cid, r"^[A-Za-z0-9_-]+={1,2}$", "letras, números, «-», «_» e «=» no fim")
            s, _, _ = self.pedir(self.telas, f"/sales/inbox/{cid}")
            self.assertEqual(s, 200, cid)
        self.assertNotEqual(eva.count("="), gab.count("="), "um e dois «=»: os dois casos medidos")

    def test_m27_lista_chega_depois_da_pagina(self):
        eva, _ = self.preparar()
        html = self.get(f"/sales/inbox/{eva}")
        antes = html.split("<script>")[0]
        self.assertNotRegex(antes, r'<a [^>]*href="/sales/inbox/', "a página chega sem os itens da lista")
        self.assertIn('name="message"', antes, "a caixa de escrever já está na página")
        self.assertIn("Lista de histórico de mensagens.", antes, "o painel da lista já está")
        self.assertLess(antes.index("<article"), antes.index("Lista de histórico de mensagens."), "o painel é o primeiro article")
        lista = cfg_da_pagina(html)["salesLista"]
        self.assertGreater(lista["atraso"], 0)
        self.assertFalse(lista["nunca"])
        itens = re.findall(r'<a [^>]*href="/sales/inbox/([^"]+)"[^>]*>(.*?)</a>', lista["html"], flags=re.S)
        self.assertEqual(len(itens), 2)
        for _, miolo in itens:
            self.assertRegex(miolo, r'<div [^>]*data-anonymize="person-name"[^>]*>[^<]+</div>')
            self.assertRegex(miolo, r'<div [^>]*data-anonymize="general-blurb"[^>]*>')
            self.assertRegex(miolo, r"<time[^>]*>\d{2}:\d{2}</time>")
        self.ctl("/opcoes", {"falha": "sales-lista-nunca"})
        self.assertTrue(cfg_da_pagina(self.get(f"/sales/inbox/{eva}"))["salesLista"]["nunca"])
        self.ctl("/opcoes", {"falha": None})

    def test_m27_caixa_vazia_tem_texto_proprio(self):
        self.ctl("/reiniciar", {"vazio": True})
        html = self.get("/sales/inbox")
        lista = cfg_da_pagina(html)["salesLista"]["html"]
        self.assertIn("Nenhuma conversa ainda.", lista, "a caixa vazia (suposto: não medida) diz que está vazia")
        self.assertNotIn("/sales/inbox/", lista)

    def test_m27_forma_das_mensagens(self):
        eva, _ = self.preparar()
        self.acao("/_acoes/sales-mensagem", {"conversa": eva, "texto": "Resposta com anexo.",
                                             "anexo": {"nome": "teste.pdf", "tipo": "application/pdf", "conteudo_base64": self.PDF}})
        html = self.get(f"/sales/inbox/{eva}").split("<script>")[0]
        self.assertNotIn("data-urn", html, "não existe li[data-urn]")
        msgs = re.findall(r"<li[^>]*>\s*<article [^>]*tabindex[^>]*>(.*?)</article>\s*</li>", html, flags=re.S)
        self.assertEqual(len(msgs), 3, html[-2000:])
        for li in re.findall(r"<li([^>]*)>\s*<article", html):
            self.assertNotIn("=", li, "li sem atributos")
        primeira, dela, nossa = msgs
        self.assertRegex(primeira, r'^<span[^>]*>Você</span><time [^>]*datetime="\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"[^>]*>\d\d:\d\d</time>'
                         r'<h3 [^>]*data-anonymize="general-blurb"[^>]*>Assunto fictício</h3><p [^>]*data-anonymize="general-blurb"[^>]*>Mensagem paga de teste.</p>$')
        self.assertRegex(dela, r'^<span [^>]*data-anonymize="person-name"[^>]*>Eva Ficticia</span><time [^>]*datetime="[^"]+Z"')
        self.assertNotIn("<h3", dela, "o assunto só na primeira")
        self.assertRegex(nossa, r'<p [^>]*data-anonymize="general-blurb"[^>]*>Resposta com anexo.</p><h3 [^>]*data-anonymize="general-blurb"[^>]*>teste.pdf</h3><p[^>]*>\d+ b</p>')
        # a vigésima nona medida corrige o lugar da marca: dentro do item da resposta da pessoa (TestMedida29)
        self.assertIn("Aceitou seu InMail", dela)
        self.assertNotIn("Aceitou seu InMail", primeira + nossa, "as nossas mensagens sem a marca")
        # a hora em UTC: o datetime convertido de volta dá a hora local mostrada
        dt = re.search(r'datetime="([^"]+)"[^>]*>(\d\d:\d\d)<', primeira)
        local = datetime.fromisoformat(dt.group(1).replace("Z", "+00:00")).astimezone().strftime("%H:%M")
        self.assertEqual(local, dt.group(2))


class Dom(HTMLParser):
    """Uma árvore simples do HTML (sem o que está em <template> e <script>): cada nó com tag, atributos, pai, filhos e
    o texto solto dentro dele."""

    VAZIOS = ("input", "br", "meta", "img", "hr", "link")

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.raiz = {"tag": "#doc", "attrs": {}, "pai": None, "filhos": [], "textos": []}
        self.atual = self.raiz
        self._fora = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("template", "script", "style"):
            self._fora += 1
            return
        if self._fora:
            return
        no = {"tag": tag, "attrs": dict(attrs), "pai": self.atual, "filhos": [], "textos": []}
        self.atual["filhos"].append(no)
        if tag not in self.VAZIOS:
            self.atual = no

    def handle_endtag(self, tag):
        if tag in ("template", "script", "style"):
            self._fora -= 1
            return
        if self._fora:
            return
        n = self.atual
        while n is not self.raiz and n["tag"] != tag:
            n = n["pai"]
        if n is not self.raiz:
            self.atual = n["pai"]

    def handle_data(self, data):
        if data.strip() and not self._fora:
            self.atual["textos"].append(data.strip())


def dom(html):
    d = Dom()
    d.feed(html)
    return d.raiz


def todos(no):
    for f in no["filhos"]:
        yield f
        yield from todos(f)


def texto_de(no):
    return " ".join(no["textos"] + [texto_de(f) for f in no["filhos"]]).strip()


def caminho_de(no, ate):
    tags = []
    while no is not None and no is not ate:
        tags.append(no["tag"])
        no = no["pai"]
    return list(reversed(tags))


class TestMedida28(Base):
    """Vigésima oitava medida (20/11/2026 19:41; CORRIGE a vigésima sétima): o primeiro `article` da página envolve a
    caixa inteira, a lista e a conversa; a lista em `section` › `div` › `ul` › `li` › `a`, sem `article` no item; as
    mensagens em `section` › `section` › `div` › `div` › `ul` › `li` › `article`; o nome da conversa aberta no `h2` com
    rótulo «Conversa com <nome>»; «Aceitou seu InMail» no texto, mas não numa folha com exatamente esse texto. A
    leitura no navegador (e a extensão 0.14.0 que lê zero mensagens) se prova nos testes da extensão."""

    def preparar(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [{"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 2},
                                                       {"nome": "Gabriel Ficticio", "id": "gabriel-ficticio", "grau": 2}]})
        _, r = self.ctl("/sales-conversa", {"pessoa": "eva-ficticia", "texto": "Mensagem paga de teste.", "assunto": "Assunto fictício"})
        self.ctl("/sales-conversa", {"pessoa": "gabriel-ficticio", "texto": "Outra mensagem paga."})
        eva = r["conversa"]["id"]
        self.ctl("/sales-responder", {"conversa": eva, "texto": "Resposta de teste da Eva."})
        self.acao("/_acoes/sales-mensagem", {"conversa": eva, "texto": "Terceira mensagem, nossa."})
        return eva

    def pagina(self, eva):
        html = self.get(f"/sales/inbox/{eva}")
        return html, dom(html), cfg_da_pagina(html)

    def bloco_de_fora(self, raiz):
        arts = [n for n in todos(raiz) if n["tag"] == "article"]
        self.assertTrue(arts, "sem article")
        return arts[0]

    def test_m28_primeiro_article_envolve_a_caixa_inteira(self):
        eva = self.preparar()
        _, raiz, _ = self.pagina(eva)
        fora = self.bloco_de_fora(raiz)
        self.assertEqual(fora["pai"]["tag"], "section")
        main = fora["pai"]["pai"]
        self.assertEqual((main["tag"], main["attrs"].get("role")), ("main", "main"), "o bloco de fora dentro de main[role=main]")
        h2 = [texto_de(n) for n in todos(fora) if n["tag"] == "h2"]
        self.assertEqual(h2, ["Pesquisa da lista de histórico de mensagens.", "Lista de histórico de mensagens.", "Eva Ficticia",
                              "Carregando insights de conversas"], "os quatro títulos h2")
        dentro = [n for n in todos(fora) if n["tag"] == "article"]
        self.assertEqual(len(dentro), 3, "as 3 mensagens estão DENTRO do primeiro article")
        self.assertTrue(any(n["tag"] == "textarea" for n in todos(fora)), "a caixa de escrever também")

    def test_m28_lista_section_div_ul_li_a_sem_article(self):
        eva = self.preparar()
        _, raiz, cfg = self.pagina(eva)
        fora = self.bloco_de_fora(raiz)
        alvo = next(n for n in todos(fora) if n["attrs"].get("id") == cfg["salesLista"]["alvo"])
        self.assertEqual(caminho_de(alvo, fora), ["section", "div"], "o lugar dos itens: bloco › section › div")
        itens = dom(cfg["salesLista"]["html"])
        links = [n for n in todos(itens) if n["tag"] == "a" and n["attrs"].get("href", "").startswith("/sales/inbox/")]
        self.assertEqual(len(links), 2)
        for a in links:
            self.assertEqual(caminho_de(a, itens), ["ul", "li", "a"])
            self.assertFalse(any(n["tag"] == "article" for n in todos(a["pai"])), "o li da lista não tem article")
            self.assertTrue(texto_de(next(n for n in todos(a) if n["attrs"].get("data-anonymize") == "general-blurb")), "o trecho")

    def test_m28_mensagens_section_section_div_div_ul_li_article(self):
        eva = self.preparar()
        _, raiz, _ = self.pagina(eva)
        fora = self.bloco_de_fora(raiz)
        arts = [n for n in todos(fora) if n["tag"] == "article"]
        self.assertEqual(len(arts), 3)
        for a in arts:
            self.assertEqual(caminho_de(a, fora), ["section", "section", "div", "div", "ul", "li", "article"])
            self.assertEqual(a["pai"]["attrs"], {}, "li sem atributos")
            self.assertIn("tabindex", a["attrs"])
            self.assertNotIn("aria-label", a["pai"]["pai"]["attrs"], "ul sem rótulo")
            t = next(n for n in todos(a) if n["tag"] == "time")
            self.assertRegex(t["attrs"].get("datetime", ""), r"Z$")
        autores = [texto_de(a["filhos"][0]) for a in arts]
        self.assertEqual(autores, ["Você", "Eva Ficticia", "Você"])
        self.assertEqual(arts[1]["filhos"][0]["attrs"].get("data-anonymize"), "person-name")

    def test_m28_nome_no_titulo_com_rotulo(self):
        eva = self.preparar()
        _, raiz, _ = self.pagina(eva)
        fora = self.bloco_de_fora(raiz)
        h2 = [n for n in todos(fora) if n["tag"] == "h2" and n["attrs"].get("aria-label", "").startswith("Conversa com ")]
        self.assertEqual(len(h2), 1)
        self.assertEqual(h2[0]["attrs"]["aria-label"], "Conversa com Eva Ficticia")
        self.assertEqual(caminho_de(h2[0], fora), ["section", "header", "h2"])
        nome = [n for n in todos(h2[0]) if n["attrs"].get("data-anonymize") == "person-name"]
        self.assertEqual([texto_de(n) for n in nome], ["Eva Ficticia"])

    def test_m28_aceitou_no_texto_mas_nao_numa_folha(self):
        eva = self.preparar()
        _, raiz, _ = self.pagina(eva)
        self.assertIn("Aceitou seu InMail", texto_de(raiz))
        folhas = [n for n in todos(raiz) if not n["filhos"] and texto_de(n) == "Aceitou seu InMail"]
        self.assertEqual(folhas, [], "não é uma folha com exatamente esse texto")
        arts = [n for n in todos(raiz) if n["tag"] == "article"][1:]
        # a vigésima nona medida corrige o lugar (suposto aqui na vigésima oitava): dentro do item da resposta da pessoa
        self.assertEqual(["Aceitou seu InMail" in texto_de(a) for a in arts], [False, True, False])

    def test_m28_mensagens_que_chegam_depois_ou_nunca(self):
        eva = self.preparar()
        self.ctl("/opcoes", {"falha": "sales-mensagens-nunca"})
        _, raiz, cfg = self.pagina(eva)
        self.assertTrue(cfg["salesMensagens"]["nunca"])
        self.assertEqual(len([n for n in todos(raiz) if n["tag"] == "article"]), 1, "só o bloco de fora; as mensagens não chegam")
        self.assertIn("Terceira mensagem, nossa.", cfg["salesLista"]["html"], "a lista mostra o trecho")
        self.ctl("/opcoes", {"falha": None, "atraso_sales_mensagens_ms": 2500})
        _, raiz, cfg = self.pagina(eva)
        self.assertEqual((cfg["salesMensagens"]["atraso"], cfg["salesMensagens"]["nunca"]), (2500, False))
        self.assertEqual(len(re.findall(r"<article", cfg["salesMensagens"]["html"])), 3)
        self.ctl("/opcoes", {"atraso_sales_mensagens_ms": 0})
        _, raiz, cfg = self.pagina(eva)
        self.assertNotIn("salesMensagens", cfg)


class TestMedida29(Base):
    """Vigésima nona medida (20/11/2026 21:07; corrige o lugar suposto na vigésima oitava): «Aceitou seu InMail» mora
    DENTRO do item da mensagem de resposta da pessoa, antes do corpo, em `li` › `article[tabindex]` › `div` › `div` ›
    `span`, com um `li-icon` e o texto solto (nenhuma folha tem o texto); as nossas mensagens não têm a marca; o texto
    e o assunto das mensagens ficam sem ela; a lista tem 4 `li` para 3 mensagens e o item da resposta é o terceiro.
    Controles: a pessoa que só cita a frase no corpo (`/sales-responder` com `marca: false`, só teste) e o dono da conta
    que a cita no corpo e no assunto: nenhum dos dois tem a marca. A leitura no navegador (e a extensão 0.15.0 que dá
    «aceitou: falso») se prova nos testes da extensão."""

    MARCA = "Aceitou seu InMail"

    def preparar(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [{"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 2},
                                                       {"nome": "Gabriel Ficticio", "id": "gabriel-ficticio", "grau": 2},
                                                       {"nome": "Carla Modelo", "id": "carla-modelo", "grau": 2}]})
        _, r = self.ctl("/sales-conversa", {"pessoa": "eva-ficticia", "texto": "Mensagem paga de teste.", "assunto": "Assunto fictício"})
        eva = r["conversa"]["id"]
        self.ctl("/sales-responder", {"conversa": eva, "texto": "Resposta de teste da Eva."})
        self.acao("/_acoes/sales-mensagem", {"conversa": eva, "texto": "Terceira mensagem, nossa."})
        return eva

    def controles(self):
        # a pessoa que só CITA a frase no corpo (sem a marca: só teste) e o dono da conta que a cita no corpo e no assunto
        _, g = self.ctl("/sales-conversa", {"pessoa": "gabriel-ficticio", "texto": "Mensagem paga a Gabriel."})
        gab = g["conversa"]["id"]
        s, _ = self.ctl("/sales-responder", {"conversa": gab, "texto": self.MARCA, "marca": False})
        self.assertEqual(s, 200)
        _, c = self.ctl("/sales-conversa", {"pessoa": "carla-modelo", "texto": f"Quando aparecer «{self.MARCA}», respondo.",
                                            "assunto": self.MARCA})
        return gab, c["conversa"]["id"]

    def itens(self, cid):
        raiz = dom(self.get(f"/sales/inbox/{cid}"))
        ul = next(n for n in todos(raiz) if n["tag"] == "ul" and any(f["tag"] == "li" and f["filhos"] and f["filhos"][0]["tag"] == "article" for f in n["filhos"]))
        return raiz, ul, [f for f in ul["filhos"] if f["tag"] == "li"]

    def marcas(self, raiz):
        """Os elementos com o texto solto «Aceitou seu InMail» (o texto do próprio nó, não dos filhos)."""
        return [n for n in todos(raiz) if self.MARCA in " ".join(n["textos"])]

    def test_m29_marca_dentro_do_item_da_resposta(self):
        eva = self.preparar()
        raiz, ul, lis = self.itens(eva)
        ms = self.marcas(raiz)
        self.assertEqual(len(ms), 1, "uma marca só")
        span = ms[0]
        art = span["pai"]["pai"]["pai"]
        self.assertEqual([span["tag"], span["pai"]["tag"], span["pai"]["pai"]["tag"], art["tag"], art["pai"]["tag"]],
                         ["span", "div", "div", "article", "li"], "li › article › div › div › span")
        self.assertIn("tabindex", art["attrs"])
        autor = art["filhos"][0]
        self.assertEqual((autor["attrs"].get("data-anonymize"), texto_de(autor)), ("person-name", "Eva Ficticia"), "o item da resposta da pessoa")

    def test_m29_span_com_icone_e_texto_solto_sem_folha(self):
        eva = self.preparar()
        raiz, _, _ = self.itens(eva)
        span = self.marcas(raiz)[0]
        self.assertEqual([f["tag"] for f in span["filhos"]], ["li-icon"], "o ícone dentro do span")
        self.assertEqual(span["textos"], [self.MARCA], "o texto solto ao lado do ícone, 18 letras")
        self.assertEqual(len(self.MARCA), 18)
        folhas = [n for n in todos(raiz) if not n["filhos"] and self.MARCA in texto_de(n)]
        self.assertEqual(folhas, [], "nenhuma folha (elemento sem filhos) contém o texto")

    def test_m29_marca_antes_do_corpo(self):
        eva = self.preparar()
        raiz, _, _ = self.itens(eva)
        span = self.marcas(raiz)[0]
        art = span["pai"]["pai"]["pai"]
        ordem = [f["tag"] if f is not span["pai"]["pai"] else "marca" for f in art["filhos"]]
        self.assertLess(ordem.index("marca"), ordem.index("p"), f"a marca antes do corpo: {ordem}")

    def test_m29_quatro_li_e_a_resposta_no_terceiro(self):
        eva = self.preparar()
        raiz, ul, lis = self.itens(eva)
        self.assertEqual(len(lis), 4, "4 li para 3 mensagens")
        com = [i for i, li in enumerate(lis) if any(f["tag"] == "article" for f in li["filhos"])]
        self.assertEqual(len(com), 3)
        dono = self.marcas(raiz)[0]
        while dono["tag"] != "li":
            dono = dono["pai"]
        self.assertIs(dono, lis[2], "o item da resposta é o terceiro de quatro li")

    def test_m29_nossas_mensagens_sem_marca(self):
        eva = self.preparar()
        _, _, lis = self.itens(eva)
        textos = [(texto_de(li["filhos"][0]["filhos"][0]), self.MARCA in texto_de(li)) for li in lis if li["filhos"] and li["filhos"][0]["tag"] == "article"]
        self.assertEqual(textos, [("Você", False), ("Eva Ficticia", True), ("Você", False)])

    def test_m29_texto_e_assunto_sem_marca(self):
        eva = self.preparar()
        raiz, _, _ = self.itens(eva)
        blurbs = [texto_de(n) for n in todos(raiz) if n["attrs"].get("data-anonymize") == "general-blurb" and n["tag"] in ("p", "h3")]
        self.assertIn("Resposta de teste da Eva.", blurbs)
        self.assertIn("Assunto fictício", blurbs)
        self.assertFalse(any(self.MARCA in b for b in blurbs), blurbs)

    def test_m29_controles_a_frase_citada_nao_e_marca(self):
        self.preparar()
        gab, carla = self.controles()
        for cid, onde in ((gab, "a pessoa cita no corpo"), (carla, "o dono cita no corpo e no assunto")):
            raiz, _, _ = self.itens(cid)
            self.assertIn(self.MARCA, texto_de(raiz), onde)
            self.assertFalse(any(n["tag"] == "li-icon" for n in todos(raiz)), onde + ": sem o ícone da marca")
            soltas = [n for n in self.marcas(raiz) if not (n["tag"] in ("p", "h3") and n["attrs"].get("data-anonymize") == "general-blurb")]
            self.assertEqual(soltas, [], onde + ": a frase só no corpo ou no assunto")
        _, est = self.ctl("/estado")
        por = {c["id"]: c for c in est["sales_conversas"]}
        self.assertFalse(por[gab]["aceitou"] or por[carla]["aceitou"], "os controles não aceitaram")
        self.assertEqual(est["sales_creditos"], 48, "a resposta sem a marca não devolve crédito (só teste)")


class TestJuncao5Campos(Base):
    """Itens 86 e 87 (junção 5; só teste): a «versão mudada» de cada campo, os pedaços da página sem contar visita e a
    mensagem que não aparece na conversa."""

    def test_campos_mudados_e_pedacos(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [{"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 2, "titulo": "Cargo fictício"},
                                                       {"nome": "Carla Modelo", "id": "carla-modelo", "grau": 2, "titulo": "Outro cargo"}]})
        normal = json.loads(self.get("/_dados/perfil-topo?pessoa=eva-ficticia"))["html"]
        self.assertIn("custom-invite/?vanityName=eva-ficticia", normal)
        self.ctl("/opcoes", {"campos_mudados": ["perfil.nome", "perfil.cargo", "perfil.convidar", "conversa.escrever"]})
        mudado = json.loads(self.get("/_dados/perfil-topo?pessoa=eva-ficticia"))["html"]
        for x in ('data-papel="nome-do-dono"', 'data-papel="nome-sugestao"', 'data-papel="cargo-do-dono"', 'data-papel="convidar-dono"'):
            self.assertIn(x, mudado)
        self.assertNotIn("custom-invite/?vanityName=eva-ficticia", mudado)
        caixa = json.loads(self.get("/_dados/caixa-de-escrever?alvo=x"))["html"]
        self.assertIn('textarea data-papel="escrever"', caixa)
        _, reg = self.ctl("/registro?tipo=visita")
        self.assertEqual(reg["registro"], [], "os pedaços não contam visita")
        self.ctl("/opcoes", {"campos_mudados": []})
        s, _ = self.ctl("/opcoes", {"campos_mudados": ["campo-que-nao-existe"]})
        self.assertNotEqual(s, 200)

    def test_mensagem_que_nao_aparece(self):
        self.ctl("/reiniciar", {"vazio": True})
        self.ctl("/elenco", {"limpar": True, "pessoas": [{"nome": "Eva Ficticia", "id": "eva-ficticia", "grau": 1}]})
        self.ctl("/opcoes", {"falha": "mensagem-nao-aparece"})
        s, r = self.acao("/_acoes/mensagem", {"pessoa": "eva-ficticia", "texto": "Teste."})
        self.ctl("/opcoes", {"falha": None})
        self.assertEqual(s, 200)
        self.assertIsNone(r.get("conversa"))
        _, est = self.ctl("/estado")
        self.assertFalse(any(m["texto"] == "Teste." for c in est["conversas"] for m in c["mensagens"]))


class TestMedida31(Base):
    """Trigésima primeira medida (20/11/2026 23:41): onde a página diz a conta entrada. Com a conta entrada, o endereço
    do próprio perfil (`/in/me/`) termina no endereço do perfil da conta, `/in/<identificador>/`, e o identificador é o
    mesmo do link do cartão lateral do feed (`aside` › `a` com `/in/`): duas fontes iguais. No feed as classes são
    sorteadas, não há `link[rel=canonical]` nem bloco `code` com o identificador, e dos 5 links com `/in/` 4 são da
    própria conta e 1 é `/in/me/add-edit/…`. Abrir `/in/me/` é abrir o próprio perfil, não visita a outra pessoa.
    Controles: trocada a conta fictícia, o endereço final é o da outra; sem conta entrada (NÃO medido, suposto), o
    endereço final não tem a forma do perfil: a página de entrada (padrão) ou o próprio `/in/me/` (opção «fica»). A
    leitura no navegador (e a extensão 0.15.1, que não tem a operação) se prova nos testes da extensão."""

    FORMA = re.compile(r"/in/([^/?#]+)/")

    def seguir(self, caminho, limite=5):
        """Os endereços por que o pedido passa até a página final, como o navegador seguiria: [(estado, caminho)]."""
        cadeia = []
        for _ in range(limite):
            s, corpo, cab = self.pedir(self.telas, caminho)
            cadeia.append((s, caminho))
            if s in (301, 302, 303, 307, 308):
                caminho = cab["Location"]
                continue
            return cadeia, corpo
        self.fail("redirecionamento sem fim: %s" % cadeia)

    def final_tem_forma(self, caminho):
        m = self.FORMA.fullmatch(caminho.split("?")[0])
        return m.group(1) if m and m.group(1) != "me" else None

    def test_m31_proprio_perfil_termina_no_perfil_da_conta(self):
        cadeia, corpo = self.seguir("/in/me/")
        self.assertEqual(cadeia, [(302, "/in/me/"), (200, "/in/conta-ficticia/")])
        self.assertEqual(self.final_tem_forma(cadeia[-1][1]), "conta-ficticia")
        self.assertIn("Conta Ficticia", ler(corpo).textos)

    def test_m31_duas_fontes_iguais(self):
        cadeia, _ = self.seguir("/in/me/")
        a = ler(self.get("/feed/"))
        no_aside = [e["attrs"]["href"] for e in a.elementos
                    if e["tag"] == "a" and "/aside/" in e["caminho"] and "/in/" in e["attrs"].get("href", "")]
        ids = {self.FORMA.match(h).group(1) for h in no_aside if self.FORMA.match(h) and not h.startswith("/in/me/")}
        self.assertEqual(ids, {self.final_tem_forma(cadeia[-1][1])})

    def test_m31_feed_sem_regra_e_cinco_links(self):
        a = ler(self.get("/feed/"))
        self.assertTrue(classes_internas(a), "as classes do feed têm de ser sorteadas")
        self.assertFalse([e for e in a.elementos if e["tag"] == "link" and e["attrs"].get("rel") == "canonical"])
        self.assertFalse([e for e in a.elementos if e["tag"] == "code"])
        links = [e["attrs"]["href"] for e in a.elementos if "/in/" in e["attrs"].get("href", "")]
        self.assertEqual(len(links), 5, links)
        self.assertEqual(sum(1 for h in links if h.startswith("/in/conta-ficticia/")), 4, links)
        self.assertEqual([h for h in links if h.startswith("/in/me/")], ["/in/me/add-edit/forms/next-action/"])

    def test_m31_proprio_perfil_nao_e_visita(self):
        self.seguir("/in/me/")
        self.get("/in/conta-ficticia/")
        self.assertEqual(self.ctl("/registro?tipo=visita")[1]["registro"], [])
        self.get("/in/carla-inventada/")  # o perfil de outra pessoa continua sendo visita
        self.assertEqual([x["para"] for x in self.ctl("/registro?tipo=visita")[1]["registro"]], ["carla-inventada"])

    def test_m31_controle_conta_trocada(self):
        s, r = self.ctl("/conta", {"nome": "Outra Conta Ficticia", "id": "outra-conta-ficticia"})
        self.assertEqual((s, r["entrada"]), (200, True))
        cadeia, _ = self.seguir("/in/me/")
        self.assertEqual(cadeia[-1], (200, "/in/outra-conta-ficticia/"))
        links = [e["attrs"]["href"] for e in ler(self.get("/feed/")).elementos if "/in/" in e["attrs"].get("href", "")]
        self.assertEqual(sum(1 for h in links if h.startswith("/in/outra-conta-ficticia/")), 4, links)
        self.assertEqual(self.pedir(self.telas, "/in/conta-ficticia/")[0], 404)  # a conta de antes não é mais a própria

    def test_m31_controle_sem_conta_entrada(self):
        s, r = self.ctl("/conta", {"sair": True})
        self.assertEqual((s, r["entrada"], self.ctl("/conta")[1]["entrada"]), (200, False, False))
        cadeia, corpo = self.seguir("/in/me/")  # padrão «entrada»: vai à página de entrada
        self.assertEqual(cadeia, [(302, "/in/me/"), (200, "/login/?session_redirect=%2Fin%2Fme%2F")])
        self.assertIsNone(self.final_tem_forma(cadeia[-1][1]))
        self.assertFalse([e for e in ler(corpo).elementos if e["tag"] in ("input", "textarea", "form") and "/aside/" not in e["caminho"]
                          and e["attrs"].get("role") != "search" and e["attrs"].get("name") != "keywords"])
        self.assertEqual(self.ctl("/opcoes", {"sem_conta": "fica"})[0], 200)
        cadeia, _ = self.seguir("/in/me/")  # «fica»: o endereço final é o próprio atalho
        self.assertEqual(cadeia, [(200, "/in/me/")])
        self.assertIsNone(self.final_tem_forma(cadeia[-1][1]))
        self.assertEqual(self.pedir(self.telas, "/in/conta-ficticia/")[0], 404)
        self.assertEqual(self.ctl("/registro?tipo=visita")[1]["registro"], [])
        self.assertEqual(self.ctl("/opcoes", {"sem_conta": "outra"})[0], 400)
        self.assertTrue(self.ctl("/conta", {"entrar": True})[1]["entrada"])
        self.assertEqual(self.seguir("/in/me/")[0][-1], (200, "/in/conta-ficticia/"))

    def test_m31_atalho_que_troca_de_endereco_pela_pagina(self):
        self.assertEqual(self.ctl("/opcoes", {"proprio_perfil": "pagina", "atraso_proprio_perfil_ms": 500})[0], 200)
        cadeia, corpo = self.seguir("/in/me/")
        self.assertEqual(cadeia, [(200, "/in/me/")])
        self.assertIn('location.replace("/in/conta-ficticia/")', corpo)
        self.assertIn(", 500);", corpo)
        self.assertEqual(self.ctl("/opcoes", {"proprio_perfil": "outra"})[0], 400)

    def test_m31_controle_pela_linha_de_comando(self):
        def rodar(*args):
            r = subprocess.run([sys.executable, str(RAIZ / "controle.py"), "--controle", self.ctrl, *args],
                               capture_output=True, text=True, encoding="utf-8", timeout=30)
            return r.returncode, json.loads(r.stdout)
        self.assertEqual(rodar("conta", "--sair")[1]["entrada"], False)
        self.assertEqual(self.seguir("/in/me/")[0][-1][1], "/login/?session_redirect=%2Fin%2Fme%2F")
        self.assertEqual(rodar("conta", "--entrar")[1]["entrada"], True)
        self.assertEqual(rodar("conta")[1]["entrada"], True)


class TestTestesQueFaltam(Base):
    """Os instrumentos dos testes da extensão que o placar único dos 213 casos apontou (21/11/2026): o registro de
    cada item do menu «Mais» acionado (C34-05), as marcas de sigilo em toda página (C37-02, C56-01) e a recusa da
    nota do mês (C39-07, NÃO medida: o número e o texto são supostos). A leitura pela extensão se prova nos testes
    dela."""

    def test_menu_mais_registra_cada_item(self):
        s, _ = self.acao("/_acoes/menu", {"pessoa": "carla-inventada", "item": "Salvar como PDF"})
        self.assertEqual(s, 200)
        _, r = self.ctl("/registro?tipo=menu-item")
        self.assertEqual([(x["para"], x["item"]) for x in r["registro"]], [("carla-inventada", "Salvar como PDF")])

    def test_menu_mais_cada_item_com_rotulo(self):
        self.ctl("/opcoes", {"convite_no_mais": "sempre"})
        a = ler(self.get("/in/carla-inventada/"))
        rot = [e["attrs"].get("aria-label") for e in a.elementos if e["attrs"].get("role") == "menuitem"]
        self.assertEqual(rot, ["Ver no Sales Navigator", "Enviar perfil em uma mensagem", "Salvar como PDF",
                               "Convidar Carla Inventada para se conectar", "Seguir", "Denunciar", "Bloquear",
                               "Sobre este usuário"])

    def test_marcas_de_sigilo_em_toda_pagina(self):
        marcas = {"senha": "senha-ficticia-MARCADOR-3702", "cookie": "cookie-ficticio-MARCADOR-3703",
                  "sessao": "sessao-ficticia-MARCADOR-5601"}
        s, _ = self.ctl("/opcoes", {"marcas_de_sigilo": marcas})
        self.assertEqual(s, 200)
        for caminho in ("/feed/", "/in/carla-inventada/", "/messaging/thread/new/"):
            with urllib.request.urlopen(self.telas + caminho, timeout=10) as r:
                cookies = r.headers.get_all("Set-Cookie") or []
                corpo = r.read().decode("utf-8")
            self.assertIn("ensaio_cookie=cookie-ficticio-MARCADOR-3703; Path=/; SameSite=Lax", cookies, caminho)
            self.assertIn("ensaio_sessao=sessao-ficticia-MARCADOR-5601; Path=/; HttpOnly; SameSite=Lax", cookies, caminho)
            senhas = [e for e in ler(corpo).elementos if e["tag"] == "input" and e["attrs"].get("type") == "password"]
            self.assertEqual([e["attrs"].get("value") for e in senhas], ["senha-ficticia-MARCADOR-3702"], caminho)
        self.ctl("/opcoes", {"marcas_de_sigilo": None})
        with urllib.request.urlopen(self.telas + "/feed/", timeout=10) as r:
            self.assertFalse(r.headers.get_all("Set-Cookie"))
            self.assertNotIn("MARCADOR-3702", r.read().decode("utf-8"))
        s, _ = self.ctl("/opcoes", {"marcas_de_sigilo": {"senha": "com espaço"}})
        self.assertEqual(s, 400)

    def test_recusa_da_nota_do_mes(self):
        self.ctl("/opcoes", {"notas_por_mes": 1, "recusa_notas_texto": "Recusa fictícia MARCADOR-3907-RECUSA"})
        self.ctl("/pessoas", {"nome": "Bruno Novo", "grau": 2})
        self.ctl("/pessoas", {"nome": "Davi Novo", "grau": 2})
        s, _ = self.acao("/_acoes/convite", {"pessoa": "carla-inventada", "nota": "Nota um."})
        self.assertEqual(s, 200)
        s, j = self.acao("/_acoes/convite", {"pessoa": "bruno-novo", "nota": "Nota dois."})
        self.assertEqual((s, j["erro"], j["detalhe"]), (409, "notas-do-mes", "Recusa fictícia MARCADOR-3907-RECUSA"))
        s, _ = self.acao("/_acoes/convite", {"pessoa": "davi-novo", "nota": None})
        self.assertEqual(s, 200, "o convite sem nota não conta a nota do mês")
        _, r = self.ctl("/registro?tipo=convite,convite-recusado")
        self.assertEqual([(x["tipo"], x["para"]) for x in r["registro"]],
                         [("convite", "carla-inventada"), ("convite-recusado", "bruno-novo"), ("convite", "davi-novo")])
        self.ctl("/relogio", {"adiantar": "32d"})
        s, _ = self.acao("/_acoes/convite", {"pessoa": "bruno-novo", "nota": "Nota no mês seguinte."})
        self.assertEqual(s, 200, "no mês seguinte a nota volta a ser aceita")
        s, _ = self.ctl("/opcoes", {"notas_por_mes": -1})
        self.assertEqual(s, 400)


class TestConexaoMedida24(Base):
    """Medida de 24/11/2026 (décimo nono acréscimo (bq), só teste pela opção `perfil_de_conexao`): o perfil de quem já é
    conexão de 1º grau traz, na primeira seção de main, duas folhas <p> de grau («· 1º» com caixa desenhada e «• 2º» com
    caixa de 0 por 0) e os controles do topo: o link «Enviar mensagem» para a página de mensagens e o botão «Mais», sem
    controle de convidar (nem link, nem item no menu). Padrão: a forma de antes (só o link)."""

    def topo(self, pid):
        return secoes_de_main(self.get(f"/in/{pid}/"))[0][0]

    def test_forma_medida_e_padrao_igual(self):
        antes = self.topo("ana-exemplo")
        self.assertNotIn("Mais ações", antes)
        self.assertEqual(self.ctl("/opcoes", {"perfil_de_conexao": "mensagem-e-mais"})[0], 200)
        sec = self.topo("ana-exemplo")
        graus = re.findall(r'<p[^>]*style="([^"]*)"[^>]*>([·•] (?:1º|2º))</p>', sec)
        self.assertEqual([g for _, g in graus], ["· 1º", "• 2º"])
        self.assertNotIn("width:0", graus[0][0])
        self.assertIn("width:0;height:0", graus[1][0])
        links = re.findall(r'<a [^>]*href="([^"]*)"[^>]*>Enviar mensagem</a>', sec)
        self.assertEqual(len(links), 1)
        self.assertTrue(links[0].startswith("/messaging/compose/"), links)
        self.assertIn('aria-label="Mais ações"', sec)
        itens = re.findall(r'role="menuitem"[^>]*aria-label="([^"]+)"', sec)
        self.assertEqual(len(itens), 7, itens)
        self.assertFalse([x for x in itens if x.startswith("Convidar")], itens)
        self.assertNotIn("/preload/custom-invite/", sec)
        # quem não é conexão continua com o link de convidar, sem o «Mais»
        outro = self.topo("carla-inventada")
        self.assertIn("/preload/custom-invite/?vanityName=carla-inventada", outro)
        self.assertNotIn("Mais ações", outro)
        # a opção de volta: a forma de antes, igual
        self.assertEqual(self.ctl("/opcoes", {"perfil_de_conexao": "so-mensagem"})[0], 200)
        self.assertEqual(self.topo("ana-exemplo"), antes)
        self.assertEqual(self.ctl("/opcoes", {"perfil_de_conexao": "outra"})[0], 400)


class TestTituloDoDiaMedida24(Base):
    """Medida de 24/11/2026 (vigésimo terceiro acréscimo (cj), só teste pela opção `titulo_do_dia`): na página de verdade o
    título do dia de mensagens antigas traz o mês abreviado («15 DE FEV. DE 2024», «12 DE FEV. DE 2025») e a hora do grupo
    não dá data (no banco de verdade, as horas das mensagens antigas da pessoa ficaram como texto, «18 de jan. de 2021
    18:22»). Com «medido-24»: o título com o mês abreviado no texto, em maiúsculas pela aparência, e nenhum `datetime` na
    hora do grupo nem no título. «extenso» e «maiusculas-sem-ponto»: as variantes do controle da extensão. Padrão: a forma
    de antes, igual byte a byte."""

    def conversa_antiga(self):
        hoje = datetime.now().astimezone().replace(second=0, microsecond=0)
        horas = [hoje.replace(year=hoje.year - 2, month=2, day=15, hour=10, minute=5),
                 hoje.replace(year=hoje.year - 1, month=2, day=12, hour=9, minute=40),
                 hoje - timedelta(minutes=2)]
        for i, h in enumerate(horas):
            self.assertEqual(self.ctl("/historico", {"pessoa": "bruno-ficticio", "de": "bruno-ficticio", "texto": f"Mensagem {i} MARCADOR-DIA",
                                                      "hora": h.isoformat()})[0], 200)
        return self.conversa_de("bruno-ficticio"), horas

    def titulos(self, html):
        return re.findall(r'<li[^>]*msg-s-message-list__time-heading[^>]*><h3([^>]*)><time([^>]*)>([^<]*)</time>', html)

    def test_forma_medida_e_padrao_igual(self):
        c, horas = self.conversa_antiga()
        self.get(f"/messaging/thread/{c['id']}/")   # abrir marca a conversa como lida (o contador muda uma vez)
        antes = self.get(f"/messaging/thread/{c['id']}/")
        self.assertEqual(self.ctl("/opcoes", {"titulo_do_dia": "medido-24"})[0], 200)
        html = self.get(f"/messaging/thread/{c['id']}/")
        tit = self.titulos(html)
        textos = [x[2] for x in tit]
        a, b = horas[0], horas[1]
        self.assertIn(f"15 de fev. de {a.year}", textos)
        self.assertIn(f"12 de fev. de {b.year}", textos)
        self.assertIn("Hoje", textos)
        for h3, time, _ in tit:
            self.assertIn("text-transform:uppercase", h3)
            self.assertNotIn("datetime", time)
        grupos = re.findall(r'<time[^>]*msg-s-message-group__timestamp[^>]*>', html)
        self.assertTrue(grupos)
        self.assertFalse([g for g in grupos if "datetime" in g], grupos)
        self.assertEqual(self.ctl("/opcoes", {"titulo_do_dia": "extenso"})[0], 200)
        textos = [x[2] for x in self.titulos(self.get(f"/messaging/thread/{c['id']}/"))]
        self.assertIn(f"15 de fevereiro de {a.year}", textos)
        self.assertEqual(self.ctl("/opcoes", {"titulo_do_dia": "maiusculas-sem-ponto"})[0], 200)
        textos = [x[2] for x in self.titulos(self.get(f"/messaging/thread/{c['id']}/"))]
        self.assertIn(f"15 DE FEV DE {a.year}", textos)
        self.assertIn("HOJE", textos)
        # a opção de volta: a forma de antes, igual
        self.assertEqual(self.ctl("/opcoes", {"titulo_do_dia": "padrao"})[0], 200)
        self.assertEqual(self.get(f"/messaging/thread/{c['id']}/"), antes)
        self.assertEqual(self.ctl("/opcoes", {"titulo_do_dia": "outra"})[0], 400)
