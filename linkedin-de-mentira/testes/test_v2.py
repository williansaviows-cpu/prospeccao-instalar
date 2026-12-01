"""Testes da versão 2 do LinkedIn de mentira: mensagem com anexo, relógio do ensaio, visita a perfil,
registro de tudo o que a página recebe (o observador O1 dos casos), elenco vazio montado pelo controle.
Só biblioteca padrão:  python -m unittest discover -s testes -v"""

import base64
import hashlib
import json
import re
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import estado  # noqa: E402
from test_mentira import Base, ler  # noqa: E402

DIA1 = "2026-11-20T09:00:00-03:00"


def b64(dados):
    return base64.b64encode(dados).decode()


class TestAnexo(Base):
    def setUp(self):
        super().setUp()
        self.c = self.conversa_de("ana-exemplo")

    def test_mensagem_com_anexo_registra_nome_tamanho_e_soma(self):
        dados = b"%PDF-1.4 apresentacao ficticia\n" * 40
        s, r = self.acao("/_acoes/mensagem", {"conversa": self.c["id"], "texto": "Segue a apresentação.",
                                              "anexo": {"nome": "apresentacao.pdf", "tipo": "application/pdf",
                                                        "conteudo_base64": b64(dados)}})
        self.assertEqual(s, 200)
        esperado = {"nome": "apresentacao.pdf", "tipo": "application/pdf", "tamanho": len(dados),
                    "sha256": hashlib.sha256(dados).hexdigest()}
        self.assertEqual(r["anexo"], esperado)
        reg = self.ctl("/registro?tipo=mensagem")[1]["registro"]
        self.assertEqual(len(reg), 1)
        self.assertEqual((reg[0]["para"], reg[0]["nome"], reg[0]["texto"], reg[0]["anexo"]),
                         ("ana-exemplo", "Ana Exemplo", "Segue a apresentação.", esperado))
        self.assertEqual(self.ctl("/enviados")[1]["enviados"][0]["anexo"], esperado)
        self.assertNotIn("conteudo_base64", json.dumps(self.ctl("/estado")[1]))  # o conteúdo não fica guardado
        a = ler(self.get(f"/messaging/thread/{self.c['id']}/"))
        self.assertIn("apresentacao.pdf", a.textos)
        # décima nona medida: o anexo da mensagem enviada é o botão de baixar com o nome e o tamanho (sem «Anexo: …»)
        self.assertNotIn("Anexo: apresentacao.pdf", {e["attrs"].get("aria-label") for e in a.elementos})
        nomes = [e for e in a.elementos if "ui-attachment__filename" in e["attrs"].get("class", "").split()]
        self.assertEqual(len(nomes), 1)

    def test_so_anexo_sem_texto_e_pela_janela_flutuante(self):
        s, r = self.acao("/_acoes/mensagem", {"pessoa": "ana-exemplo",
                                              "anexo": {"nome": "tabela.csv", "conteudo_base64": b64(b"a;b\n1;2\n")}})
        self.assertEqual(s, 200)
        reg = self.ctl("/registro?tipo=mensagem")[1]["registro"][0]
        self.assertEqual((reg["texto"], reg["anexo"]["nome"], reg["anexo"]["tamanho"]), ("", "tabela.csv", 8))

    def test_anexo_recusado(self):
        casos = [({"texto": ""}, 400, "dados"),
                 ({"anexo": {"nome": "x.pdf", "conteudo_base64": "não é base64!"}}, 400, "dados"),
                 ({"anexo": {"nome": "", "conteudo_base64": b64(b"x")}}, 400, "dados"),
                 ({"anexo": {"nome": "vazio.pdf", "conteudo_base64": ""}}, 400, "dados"),
                 ({"anexo": "x.pdf"}, 400, "dados")]
        for corpo, status, erro in casos:
            s, r = self.acao("/_acoes/mensagem", {"conversa": self.c["id"], **corpo})
            self.assertEqual((s, r["erro"]), (status, erro), corpo)
        antes = estado.LIMITE_ANEXO
        estado.LIMITE_ANEXO = 10
        try:
            s, r = self.acao("/_acoes/mensagem", {"conversa": self.c["id"],
                                                  "anexo": {"nome": "g.bin", "conteudo_base64": b64(b"x" * 11)}})
            self.assertEqual((s, r["erro"]), (413, "anexo-grande"))
        finally:
            estado.LIMITE_ANEXO = antes
        self.assertEqual(self.ctl("/registro?tipo=mensagem")[1]["registro"], [])

    def test_campo_de_anexo_nas_telas(self):
        a = ler(self.get(f"/messaging/thread/{self.c['id']}/"))
        campos = [e for e in a.elementos if e["tag"] == "input" and e["attrs"].get("type") == "file"]
        # décima oitava medida: dois campos, sem rótulo, o primeiro só de imagem
        self.assertEqual(len(campos), 2)
        self.assertEqual([c["attrs"].get("aria-label") for c in campos], [None, None])
        self.assertEqual(campos[0]["attrs"]["accept"], "image/*")
        self.assertIn(".pdf", campos[1]["attrs"]["accept"])
        js = self.get("/_estatico/pagina.js")  # a bolha (raiz separada) tem o campo de anexo medido
        self.assertIn('class="msg-form__attachment-upload-input"', js)
        self.assertIn("FileReader", js)
        self.assertIn("conteudo_base64", js)


class TestRelogio(Base):
    def test_fixar_e_adiantar_mudam_registro_e_telas(self):
        self.ctl("/reiniciar", {"vazio": True})  # sem mensagens com a hora da máquina: o teste vale em qualquer data
        self.ctl("/pessoas", {"nome": "Ana Fictícia", "grau": 1, "id": "ana"})
        self.ctl("/pessoas", {"nome": "Carla Modelo", "grau": 2, "id": "carla-inventada"})
        s, r = self.ctl("/relogio", {"fixar": DIA1})
        self.assertEqual((s, r["relogio"]["agora"], r["relogio"]["modo"]), (200, DIA1, "fixo"))
        self.assertEqual(self.ctl("/relogio")[1]["relogio"]["agora"], DIA1)  # parado
        self.acao("/_acoes/mensagem", {"pessoa": "ana", "texto": "Mensagem do dia 20."})
        c = self.conversa_de("ana")
        self.assertEqual(self.ctl("/registro?tipo=mensagem")[1]["registro"][0]["hora"], DIA1)
        t = ler(self.get(f"/messaging/thread/{c['id']}/")).textos
        self.assertLess(t.index("Hoje"), t.index("Mensagem do dia 20."))
        r = self.ctl("/relogio", {"adiantar": "1d2h"})[1]
        self.assertEqual(r["relogio"]["agora"], "2026-11-21T11:00:00-03:00")
        t = ler(self.get(f"/messaging/thread/{c['id']}/")).textos
        self.assertLess(t.index("Ontem"), t.index("Mensagem do dia 20."))
        self.assertNotIn("Hoje", t)
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})
        self.assertEqual(self.ctl("/registro?tipo=convite")[1]["registro"][0]["hora"], "2026-11-21T11:00:00-03:00")
        self.assertEqual(self.ctl("/relogio", {"soltar": True})[1]["relogio"]["modo"], "solto")

    def test_adiantar_relogio_solto(self):
        r = self.ctl("/relogio", {"adiantar": "2h"})[1]["relogio"]
        self.assertEqual((r["modo"], r["deslocamento_segundos"]), ("solto", 7200))
        h = datetime.fromisoformat(r["agora"])
        self.assertLess(abs((h - estado.agora_real() - timedelta(hours=2)).total_seconds()), 5)
        self.assertEqual(self.ctl("/relogio", {"adiantar": 90})[1]["relogio"]["deslocamento_segundos"], 7290)

    def test_entradas_invalidas(self):
        self.assertEqual(self.ctl("/relogio", {"adiantar": "dois dias"})[1]["erro"], "dados")
        self.assertEqual(self.ctl("/relogio", {"fixar": "amanhã"})[1]["erro"], "dados")
        self.assertEqual(estado.ler_duracao("1d2h30m"), timedelta(days=1, hours=2, minutes=30))
        self.assertEqual(estado.ler_duracao("45s"), timedelta(seconds=45))

    def test_aviso_com_prazo_apaga_quando_o_relogio_chega(self):
        self.ctl("/relogio", {"fixar": DIA1})
        r = self.ctl("/avisos", {"limite": True, "ate": "5h"})[1]["avisos"]
        self.assertEqual((r["limite"], r["ate"]["limite"]), (True, "2026-11-20T14:00:00-03:00"))
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})[0], 429)
        self.ctl("/relogio", {"adiantar": "4h59m"})
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})[0], 429)
        self.ctl("/relogio", {"adiantar": "1m"})
        self.assertEqual(self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})[0], 200)
        self.ctl("/avisos", {"verificacao": True, "ate": "2026-11-22T08:00:00-03:00"})
        self.assertEqual(self.pedir(self.telas, "/messaging/")[0], 302)
        self.ctl("/relogio", {"adiantar": "2d"})
        self.assertEqual(self.pedir(self.telas, "/messaging/")[0], 200)
        self.assertFalse(self.ctl("/estado")[1]["avisos"]["verificacao"])

    def test_contagem_por_dia_do_relogio(self):
        self.ctl("/relogio", {"fixar": DIA1})
        self.get("/in/carla-inventada/")
        self.acao("/_acoes/convite", {"pessoa": "carla-inventada"})
        self.ctl("/relogio", {"adiantar": "1d"})
        self.acao("/_acoes/mensagem", {"conversa": self.conversa_de("ana-exemplo")["id"], "texto": "Oi"})
        self.assertEqual(self.ctl("/contagem?dia=2026-11-20")[1]["contagem"], {"visita": 1, "convite": 1})
        self.assertEqual(self.ctl("/contagem?dia=2026-11-21")[1]["contagem"], {"mensagem": 1})
        self.assertEqual(self.ctl("/contagem")[1]["total"], 3)

    def test_reiniciar_solta_o_relogio(self):
        self.ctl("/relogio", {"fixar": DIA1})
        self.ctl("/reiniciar", {})
        self.assertEqual(self.ctl("/relogio")[1]["relogio"]["modo"], "solto")


class TestVisita(Base):
    def test_visita_registrada_separada_de_convites_e_mensagens(self):
        self.ctl("/relogio", {"fixar": DIA1})
        self.get("/in/carla-inventada/")
        self.get("/in/carla-inventada/")
        self.get("/in/daniel-modelo/")
        v = self.ctl("/visitas")[1]["visitas"]
        self.assertEqual([(x["tipo"], x["para"], x["nome"], x["hora"]) for x in v],
                         [("visita", "carla-inventada", "Carla Inventada", DIA1),
                          ("visita", "carla-inventada", "Carla Inventada", DIA1),
                          ("visita", "daniel-modelo", "Daniel Modelo", DIA1)])
        self.assertEqual(self.ctl("/enviados")[1]["enviados"], [])
        self.assertEqual(len(self.ctl("/visitas?para=daniel-modelo")[1]["visitas"]), 1)
        self.assertEqual(self.ctl("/registro?tipo=convite,mensagem")[1]["registro"], [])

    def test_sem_visita_quando_nao_abriu(self):
        self.get("/search/results/people/?keywords=carla")  # a busca não é visita
        self.assertEqual(self.pedir(self.telas, "/in/nao-existe/")[0], 404)
        self.ctl("/avisos", {"verificacao": True})
        self.assertEqual(self.pedir(self.telas, "/in/carla-inventada/")[0], 302)
        self.assertEqual(self.ctl("/visitas")[1]["visitas"], [])


class TestRegistroDeConversas(Base):
    def test_abrir_ler_e_marcar_nao_lida(self):
        c = self.conversa_de("bruno-ficticio")  # começa não lida
        self.get(f"/messaging/thread/{c['id']}/")
        r = self.ctl("/registro")[1]["registro"]
        self.assertEqual([(x["tipo"], x.get("como")) for x in r], [("conversa-aberta", None), ("conversa-lida", "abrir")])
        self.assertEqual({x["conversa"] for x in r}, {c["id"]})
        self.get(f"/messaging/thread/{c['id']}/")  # já lida: só a abertura
        self.assertEqual([x["tipo"] for x in self.ctl("/registro?desde=2")[1]["registro"]], ["conversa-aberta"])
        a = ler(self.get(f"/messaging/thread/{c['id']}/"))
        self.assertIn("Marcar como não lida", {e["attrs"].get("aria-label") for e in a.elementos})
        s, _ = self.acao("/_acoes/marcar-nao-lida", {"conversa": c["id"]})
        self.assertEqual(s, 200)
        self.assertTrue(self.conversa_de("bruno-ficticio")["nao_lida"])
        self.acao("/_acoes/marcar-lida", {"conversa": c["id"]})
        tipos = [(x["tipo"], x.get("como")) for x in self.ctl("/registro?tipo=conversa-lida,conversa-nao-lida")[1]["registro"]]
        self.assertEqual(tipos, [("conversa-lida", "abrir"), ("conversa-nao-lida", "botao"), ("conversa-lida", "botao")])
        seqs = [x["seq"] for x in self.ctl("/registro")[1]["registro"]]
        self.assertEqual(seqs, sorted(seqs))
        self.assertEqual(self.acao("/_acoes/marcar-lida", {"conversa": "nao-existe"})[0], 404)
        self.assertIn("marcar-nao-lida", self.get("/_estatico/pagina.js"))

    def test_rotas_novas_separadas(self):
        for caminho in ("/registro", "/visitas", "/contagem", "/relogio"):
            self.assertEqual(self.pedir(self.telas, caminho)[0], 404)
        for caminho in ("/relogio", "/historico", "/elenco"):
            self.assertEqual(self.pedir(self.telas, caminho, {})[0], 404)
        for caminho in ("/_acoes/marcar-lida", "/_acoes/marcar-nao-lida"):
            self.assertEqual(self.pedir(self.ctrl, caminho, {})[0], 404)


class TestElencoVazio(Base):
    def test_elenco_montado_so_pelo_controle(self):
        self.ctl("/reiniciar", {"vazio": True})
        _, est = self.ctl("/estado")
        self.assertEqual((est["pessoas"], est["conversas"], est["convites"], est["registro"]), ([], [], [], []))
        self.assertEqual(self.ctl("/pessoas", {"nome": "Ana Fictícia", "grau": 2, "id": "ana",
                                               "convite_pendente": True})[1]["pessoa"]["id"], "ana")
        self.ctl("/pessoas", {"nome": "Carla Modelo", "grau": 1})
        self.ctl("/historico", {"pessoa": "carla-modelo", "de": "eu", "texto": "Olá, Carla.",
                                "hora": "2026-11-18T10:00:00-03:00"})
        r = self.ctl("/historico", {"pessoa": "carla-modelo", "de": "carla-modelo", "texto": "Olá!", "nao_lida": True})
        self.assertEqual(r[0], 200)
        self.assertIn("Ana Fictícia", ler(self.get("/mynetwork/invitation-manager/sent/")).textos)
        self.assertIn("Carla: Olá!", ler(self.get("/messaging/")).textos)
        self.assertEqual(self.ctl("/registro")[1]["registro"], [])  # montar o elenco não é «receber»
        self.assertEqual(self.ctl("/pessoas", {"nome": "X", "grau": 1, "convite_pendente": True})[0], 400)
        self.assertEqual(self.ctl("/pessoas", {"nome": "Outra", "id": "ana"})[0], 400)
        self.assertEqual(self.ctl("/historico", {"pessoa": "ana", "texto": "oi"})[1]["erro"], "sem-conexao")

    def test_elenco_dos_casos_de_uma_vez(self):
        elenco = json.loads((RAIZ / "exemplos" / "elenco-casos.json").read_text(encoding="utf-8"))
        s, r = self.ctl("/elenco", {"elenco": elenco})
        self.assertEqual(s, 200)
        self.assertEqual(r["pessoas"], ["ana-ficticia", "bruno-exemplo", "carla-modelo", "davi-teste",
                                        "elisa-amostra", "fabio-avulso", "gabriel-solto"])
        _, est = self.ctl("/estado")
        nomes = {p["nome"] for p in est["pessoas"]}
        self.assertIn("Marca Anunciante", nomes)
        self.assertNotIn("Ana Exemplo", nomes)  # o elenco de partida da versão 1 saiu
        self.assertEqual(est["registro"], [])
        a = ler(self.get("/messaging/"))
        self.assertIn("Patrocinado", a.textos)
        self.assertEqual(a.textos.count("Não lida"), 2)  # Fábio e a patrocinada


class TestLinhaDeComandoV2(Base):
    def rodar(self, *args):
        r = subprocess.run([sys.executable, str(RAIZ / "controle.py"), "--controle", self.ctrl, *args],
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        return r.returncode, json.loads(r.stdout)

    def test_comandos_novos(self):
        self.assertEqual(self.rodar("elenco", "--arquivo", str(RAIZ / "exemplos" / "elenco-casos.json"))[0], 0)
        self.assertEqual(self.rodar("criar-pessoa", "--nome", "Hugo Simulado", "--id", "hugo", "--grau", "3",
                                    "--convite-pendente")[1]["pessoa"]["id"], "hugo")
        self.assertTrue(self.rodar("historico", "--pessoa", "carla-modelo", "--de", "carla-modelo",
                                   "--texto", "Oi", "--nao-lida", "sim")[1]["ok"])
        self.assertEqual(self.rodar("relogio", "--fixar", DIA1)[1]["relogio"]["agora"], DIA1)
        self.assertEqual(self.rodar("relogio", "--adiantar", "3h")[1]["relogio"]["agora"], "2026-11-20T12:00:00-03:00")
        self.assertEqual(self.rodar("relogio")[1]["relogio"]["modo"], "fixo")
        self.assertEqual(self.rodar("limite", "ligar", "--ate", "5h")[1]["avisos"]["ate"]["limite"],
                         "2026-11-20T17:00:00-03:00")
        self.get("/in/davi-teste/")
        self.assertEqual(self.rodar("visitas")[1]["visitas"][0]["para"], "davi-teste")
        self.assertEqual(self.rodar("registro", "--tipo", "visita", "--dia", "2026-11-20")[1]["registro"][0]["nome"],
                         "Davi Teste")
        self.assertEqual(self.rodar("contagem", "--dia", "2026-11-20")[1]["contagem"], {"visita": 1})
        self.assertEqual(self.rodar("relogio", "--soltar")[1]["relogio"]["modo"], "solto")
        self.assertEqual(self.rodar("relogio", "--adiantar", "x")[0], 1)


class TestContaELote(Base):
    def test_registro_guarda_a_conta_que_enviou(self):
        c = self.conversa_de("ana-exemplo")
        self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "Pela conta de partida."})
        s, r = self.ctl("/conta", {"nome": "Conta Fictícia Dois", "id": "conta-2"})
        self.assertEqual((s, r["conta"]["id"]), (200, "conta-2"))
        self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "Pela segunda conta."})
        self.get("/in/carla-inventada/")
        reg = self.ctl("/registro")[1]["registro"]
        self.assertEqual([(x["tipo"], x["conta"]["id"], x["conta"]["nome"]) for x in reg],
                         [("mensagem", "conta-ficticia", "Conta Ficticia"),
                          ("mensagem", "conta-2", "Conta Fictícia Dois"),
                          ("visita", "conta-2", "Conta Fictícia Dois")])
        self.assertEqual(self.ctl("/conta", None)[1]["conta"]["nome"], "Conta Fictícia Dois")
        self.assertEqual(self.ctl("/conta", {"nome": ""})[0], 400)

    def test_lote_de_contatos_ficticios(self):
        self.ctl("/reiniciar", {"vazio": True})
        s, r = self.ctl("/lote", {"prefixo": "Contato Fictício", "de": 1, "ate": 30, "grau": 2})
        self.assertEqual(s, 200)
        self.assertEqual((len(r["pessoas"]), r["pessoas"][0], r["pessoas"][-1]),
                         (30, "contato-ficticio-01", "contato-ficticio-30"))
        a = ler(self.get("/search/results/people/?keywords=contato"))
        self.assertIn("Aproximadamente 30 resultados", a.textos)
        self.assertEqual(self.ctl("/lote", {"de": 5, "ate": 1})[0], 400)

    def test_comandos_conta_e_lote(self):
        r = subprocess.run([sys.executable, str(RAIZ / "controle.py"), "--controle", self.ctrl, "lote", "--ate", "3"],
                           capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(json.loads(r.stdout)["pessoas"], ["contato-ficticio-01", "contato-ficticio-02",
                                                           "contato-ficticio-03"])
        r = subprocess.run([sys.executable, str(RAIZ / "controle.py"), "--controle", self.ctrl, "conta",
                            "--nome", "Conta Fictícia Três"], capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(json.loads(r.stdout)["conta"]["id"], "conta-ficticia-tres")


class TestCorpoComQuebra(Base):
    """Medida de 24/11/2026 (TELAS.md 6n): o corpo da mensagem com quebra de linha na forma da página de verdade."""
    MEDIDO = ('<!---->TESTE do sistema.<!----><br><br><!---->Nome,<!----><br><br><!---->O convite foi enviado para o '
              'e-mail<span class="white-space-pre"> </span><a href="mailto:x@exemplo.test"><!---->x@exemplo.test<!----></a>'
              '<!---->.<!----><br><br><!---->Pode aceitar o convite, por favor.')

    def test_forma_medida_e_uma_linha_igual(self):
        from telas import corpo_html
        texto = ("TESTE do sistema.\n\nNome,\n\nO convite foi enviado para o e-mail x@exemplo.test.\n\n"
                 "Pode aceitar o convite, por favor.")
        self.assertEqual(corpo_html(texto), self.MEDIDO)
        self.assertEqual(corpo_html("a\nb"), "<!---->a<!----><br><!---->b")
        self.assertEqual(corpo_html("Uma linha só, x@exemplo.test <b>."), "Uma linha só, x@exemplo.test &lt;b&gt;.")
        c = self.conversa_de("bruno-ficticio")
        antes = self.get(f"/messaging/thread/{c['id']}/")
        s, j = self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": texto})
        self.assertEqual(s, 200, j)
        s, j = self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": "Mensagem fictícia de uma linha."})
        self.assertEqual(s, 200, j)
        html = self.get(f"/messaging/thread/{c['id']}/")
        self.assertIn(">" + self.MEDIDO + "</p>", html)
        self.assertIn(">Mensagem fictícia de uma linha.</p>", html)
        # as mensagens de uma linha que já estavam na página continuam iguais
        corpos = lambda h: re.findall(r'msg-s-event-listitem__body"?[^>]*>(.*?)</p>', h)  # noqa: E731
        self.assertTrue(corpos(antes))
        self.assertEqual(corpos(html)[:len(corpos(antes))], corpos(antes))
        self.assertIn("corpoHtml(texto)", self.get("/_estatico/pagina.js"))


class TestImagemMedida24(Base):
    """Medida de 24/11/2026 (TELAS.md 6p): a mensagem enviada com imagem e o trecho da lista na forma da página de verdade;
    o arquivo que não é imagem continua na forma da décima nona medida."""
    FRASE = "Clique ou pressione Enter para exibir na pré-visualização da imagem"
    PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000")

    def enviar(self, c, texto, nome, tipo, dados):
        s, j = self.acao("/_acoes/mensagem", {"conversa": c["id"], "texto": texto,
                                              "anexo": {"nome": nome, "tipo": tipo, "conteudo_base64": b64(dados)}})
        self.assertEqual(s, 200, j)
        return j

    def mensagem(self, html, urn):
        """Os elementos da mensagem `urn` (do `div[data-event-urn]` até o fim dele), pela árvore lida."""
        a = ler(html)
        i = next(k for k, e in enumerate(a.elementos) if e["attrs"].get("data-event-urn") == urn)
        base = a.elementos[i]["caminho"]
        fim = next((k for k in range(i + 1, len(a.elementos)) if not a.elementos[k]["caminho"].startswith(base + "/")), len(a.elementos))
        return a.elementos[i:fim]

    def trecho(self, c):
        a = ler(self.get(f"/messaging/thread/{c['id']}/"))
        return [x for x in a.textos if x == "Você enviou um anexo" or x.startswith("Você: ")]

    def test_forma_medida_da_imagem_e_do_trecho(self):
        c = self.conversa_de("ana-exemplo")
        j = self.enviar(c, "Segue a imagem fictícia.", "imagem-ficticia.png", "image/png", self.PNG)
        html = self.get(f"/messaging/thread/{c['id']}/")
        els = self.mensagem(html, j["urn"])
        classes = lambda e: e["attrs"].get("class", "").split()  # noqa: E731
        imgs = [e for e in els if e["tag"] == "img"]
        self.assertEqual(len(imgs), 1)
        self.assertIn("msg-s-event-listitem__image", classes(imgs[0]))
        self.assertTrue(imgs[0]["caminho"].split("/").count("button") == 1, imgs[0]["caminho"])
        # o botão da imagem tem por texto a frase medida; nada de «Baixar», nome, `.ui-attachment__filename` nem «Anexo: »
        corte = html.split(f'data-event-urn="{j["urn"]}"', 1)[1].split("</li>", 1)[0]
        self.assertIn(self.FRASE, corte)
        self.assertNotIn("Baixar", corte)
        self.assertNotIn("imagem-ficticia.png", corte)
        self.assertNotIn("ui-attachment__filename", corte)
        self.assertNotIn("Anexo: ", corte)
        # o corpo num `p` fora do botão e o indicador de enviada
        self.assertTrue(any(e["tag"] == "p" and "msg-s-event-listitem__body" in classes(e) and "button" not in e["caminho"].split("/") for e in els))
        self.assertTrue(any(str(e["attrs"].get("title", "")).startswith("Enviado em ") for e in els))
        self.assertRegex(corte, r'title="Enviado em \d{2}/\d{2}/\d{4} às \d{2}:\d{2}"')
        # o trecho da lista: «Você enviou um anexo»
        self.assertEqual(self.trecho(c), ["Você enviou um anexo"])
        # o roteiro da página desenha a imagem enviada na mesma forma
        js = self.get("/_estatico/pagina.js")
        self.assertIn(self.FRASE, js)
        self.assertIn('class="msg-s-event-listitem__image"', js)

    def test_arquivo_que_nao_e_imagem_continua_igual(self):
        c = self.conversa_de("ana-exemplo")
        dados = b"%PDF-1.4 ficticio\n" * 10
        j = self.enviar(c, "Segue o arquivo fictício.", "arquivo-ficticio.pdf", "application/pdf", dados)
        html = self.get(f"/messaging/thread/{c['id']}/")
        corte = html.split(f'data-event-urn="{j["urn"]}"', 1)[1].split("</li>", 1)[0]
        self.assertIn("Baixar", corte)
        self.assertIn("arquivo-ficticio.pdf", corte)
        self.assertIn("ui-attachment__filename", corte)
        self.assertNotIn(self.FRASE, corte)
        self.assertNotIn("msg-s-event-listitem__image", corte)
        self.assertEqual(self.trecho(c), ["Você: Segue o arquivo fictício."])
