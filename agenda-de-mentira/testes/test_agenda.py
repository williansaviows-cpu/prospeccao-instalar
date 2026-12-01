"""Testes da agenda de mentira: cada ponto das medidas da agenda (20/11/2026) que ela reproduz.

Uso: python3 -m unittest discover -s agenda-de-mentira/testes -p 'test_*.py'
"""
import json
import subprocess
import sys
import unittest
import urllib.error
import urllib.request
from pathlib import Path

SERVIDOR = Path(__file__).resolve().parent.parent / "servidor.py"


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = subprocess.Popen([sys.executable, "-u", str(SERVIDOR)], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        v = json.loads(cls.p.stdout.readline())
        cls.agendas, cls.controle = v["agendas"], v["controle"]
        cls.cifra, cls.certificado = v.get("cifra"), v.get("certificado")

    @classmethod
    def tearDownClass(cls):
        cls.p.terminate()
        cls.p.wait(timeout=10)

    def pedir(self, base, caminho, corpo=None, token=None, metodo=None):
        dados = json.dumps(corpo).encode() if corpo is not None else None
        r = urllib.request.Request(base + caminho, data=dados, method=metodo or ("POST" if dados is not None else "GET"))
        r.add_header("Content-Type", "application/json")
        if token:
            r.add_header("Authorization", "Bearer " + token)
        try:
            with urllib.request.urlopen(r, timeout=10) as x:
                return x.status, x.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def setUp(self):
        self.pedir(self.controle, "/reiniciar", {})
        ev = [{"uid": "a", "titulo": "Reunião fictícia", "inicio": "2026-11-25T09:00:00-03:00", "fim": "2026-11-25T10:30:00-03:00",
               "descricao": "Pauta fictícia", "local": "Sala fictícia", "convidados": ["x@exemplo-ficticio.test"]},
              {"uid": "r", "titulo": "Repetido fictício", "inicio": "2026-11-23T14:00:00-03:00", "fim": "2026-11-23T15:00:00-03:00",
               "rrule": "FREQ=WEEKLY;BYDAY=MO;COUNT=3", "exdate": ["2026-11-30T14:00:00-03:00"]},
              {"uid": "t", "titulo": "Lembrete", "inicio": "2026-11-26T09:00:00-03:00", "fim": "2026-11-26T10:00:00-03:00", "transp": "TRANSPARENT"},
              {"uid": "c", "titulo": "Cancelado", "inicio": "2026-11-26T11:00:00-03:00", "fim": "2026-11-26T12:00:00-03:00", "status": "CANCELLED"},
              {"uid": "i", "titulo": "Dia inteiro", "inicio": "2026-11-27", "fim": "2026-11-28", "dia_inteiro": True}]
        self.pedir(self.controle, "/agenda", {"id": "g", "fornecedor": "google", "codigo": "codigo-ficticio", "token": "token-ficticio", "eventos": ev})
        self.pedir(self.controle, "/agenda", {"id": "m", "fornecedor": "microsoft", "conta": "conta-m", "codigo": "outro-codigo", "token": "token-m", "eventos": ev[:1]})

    def registro(self):
        return json.loads(self.pedir(self.controle, "/registro")[1])["registro"]


class TestMedidasDaAgenda(Base):
    def test_publicada_google_entrega_a_agenda_inteira_em_utc(self):
        s, t = self.pedir(self.agendas, "/calendar/ical/conta-ficticia/private-codigo-ficticio/basic.ics")
        self.assertEqual(s, 200)
        self.assertTrue(t.startswith("BEGIN:VCALENDAR"))
        # medido: a agenda INTEIRA, com título, descrição, local e convidados (é segredo; o sistema usa só as horas)
        for x in ("SUMMARY:Reunião fictícia", "DESCRIPTION:Pauta fictícia", "LOCATION:Sala fictícia", "ATTENDEE;", "mailto:x@exemplo-ficticio.test"):
            self.assertIn(x, t)
        # medido: as horas em UTC (12:00Z a 13:30Z é 09:00 a 10:30 de Brasília)
        self.assertIn("DTSTART:20261125T120000Z", t)
        self.assertIn("DTEND:20261125T133000Z", t)
        # medido: repetição, exceção, transparente, cancelado e dia inteiro
        for x in ("RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3", "EXDATE:20261130T170000Z", "TRANSP:TRANSPARENT", "STATUS:CANCELLED", "DTSTART;VALUE=DATE:20261127"):
            self.assertIn(x, t)
        self.assertEqual([x["tipo"] for x in self.registro()], ["leitura"])

    def test_publicada_sempre_inteira_sem_janela(self):
        a = self.pedir(self.agendas, "/calendar/ical/conta-ficticia/private-codigo-ficticio/basic.ics")[1]
        b = self.pedir(self.agendas, "/calendar/ical/conta-ficticia/private-codigo-ficticio/basic.ics?start-min=2026-11-30")[1:]
        self.assertEqual(self.pedir(self.agendas, "/calendar/ical/conta-ficticia/private-codigo-ficticio/basic.ics")[1], a)
        self.assertNotEqual(b[0][:5] if b else "", "BEGIN", "o arquivo não aceita janela de datas (o endereço com janela não é o publicado)")

    def test_publicada_outlook_suposta(self):
        s, t = self.pedir(self.agendas, "/owa/calendar/conta-m/outro-codigo/calendar.ics")
        self.assertEqual(s, 200)
        self.assertIn("BEGIN:VEVENT", t)
        self.assertEqual(self.pedir(self.agendas, "/owa/calendar/conta-m/errado/calendar.ics")[0], 404)

    def test_api_google_le_com_o_token(self):
        q = {"timeMin": "2026-11-23T03:00:00Z", "timeMax": "2026-11-28T03:00:00Z", "items": [{"id": "primary"}]}
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token="errado")[0], 401)
        s, t = self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token="token-ficticio")
        self.assertEqual(s, 200)
        busy = json.loads(t)["calendars"]["primary"]["busy"]
        self.assertIn({"start": "2026-11-25T12:00:00Z", "end": "2026-11-25T13:30:00Z"}, busy)
        # a repetição expandida, menos a exceção (segunda 23/11 14h; a de 30/11 tem EXDATE e fica fora da janela)
        self.assertIn({"start": "2026-11-23T17:00:00Z", "end": "2026-11-23T18:00:00Z"}, busy)
        q2 = {"timeMin": "2026-11-23T03:00:00Z", "timeMax": "2026-12-12T03:00:00Z", "items": [{"id": "primary"}]}
        busy2 = json.loads(self.pedir(self.agendas, "/calendar/v3/freeBusy", q2, token="token-ficticio")[1])["calendars"]["primary"]["busy"]
        seg = sorted(x["start"] for x in busy2 if x["start"].endswith("T17:00:00Z"))
        self.assertEqual(seg, ["2026-11-23T17:00:00Z", "2026-12-07T17:00:00Z"], "três segundas (COUNT=3), menos a de 30/11 (EXDATE)")
        self.assertFalse(any(x["start"] == "2026-11-26T12:00:00Z" for x in busy2), "transparente não ocupa")
        self.assertFalse(any(x["start"] == "2026-11-26T14:00:00Z" for x in busy2), "cancelado não ocupa")
        self.assertNotIn("Reunião fictícia", t, "a API de ocupado devolve só as horas")

    def test_api_microsoft_janela_em_utc(self):
        # medido (gerente, 24/11/2026, 2 de 2 contas): com «me» no lugar do endereço, 200, sem itens e com o erro 5035
        # dentro do item; com o endereço da conta, os itens (ordem prospeccao-leitura-outlook@1)
        q = {"schedules": ["me"], "startTime": {"dateTime": "2026-11-25T03:00:00", "timeZone": "UTC"}, "endTime": {"dateTime": "2026-11-26T03:00:00", "timeZone": "UTC"}}
        s, t = self.pedir(self.agendas, "/v1.0/me/calendar/getSchedule", q, token="token-m")
        self.assertEqual(s, 200)
        item = json.loads(t)["value"][0]
        self.assertNotIn("scheduleItems", item)
        self.assertEqual(item["error"], {"responseCode": "5035", "message": "The email address provided is not a valid SMTP address."})
        q["schedules"] = ["conta-m"]
        s, t = self.pedir(self.agendas, "/v1.0/me/calendar/getSchedule", q, token="token-m")
        self.assertEqual(s, 200)
        itens = json.loads(t)["value"][0]["scheduleItems"]
        self.assertEqual(itens[0]["start"], {"dateTime": "2026-11-25T12:00:00.0000000", "timeZone": "UTC"})
        q["startTime"]["timeZone"] = "E. South America Standard Time"
        self.assertEqual(self.pedir(self.agendas, "/v1.0/me/calendar/getSchedule", q, token="token-m")[0], 400, "a janela vai em UTC")

    def test_api_microsoft_lista_do_periodo_em_paginas(self):
        # ordem prospeccao-leitura-outlook@1: GET calendarView, uma linha por ocorrência, em UTC, com showAs,
        # isCancelled e isAllDay, em páginas com @odata.nextLink até acabar
        ev = [{"uid": "b", "titulo": "Ocupado fictício", "inicio": "2026-11-25T09:00:00-03:00", "fim": "2026-11-25T10:00:00-03:00"},
              {"uid": "r", "titulo": "Repetido fictício", "inicio": "2026-11-23T14:00:00-03:00", "fim": "2026-11-23T15:00:00-03:00",
               "rrule": "FREQ=DAILY;COUNT=5", "exdate": ["2026-11-24T14:00:00-03:00"]},
              {"uid": "f", "titulo": "Livre fictício", "inicio": "2026-11-26T09:00:00-03:00", "fim": "2026-11-26T10:00:00-03:00", "show_as": "free"},
              {"uid": "t", "titulo": "Talvez fictício", "inicio": "2026-11-26T10:00:00-03:00", "fim": "2026-11-26T11:00:00-03:00", "show_as": "tentative"},
              {"uid": "c", "titulo": "Cancelado", "inicio": "2026-11-26T11:00:00-03:00", "fim": "2026-11-26T12:00:00-03:00", "status": "CANCELLED"},
              {"uid": "i", "titulo": "Dia inteiro", "inicio": "2026-11-27", "fim": "2026-11-28", "dia_inteiro": True}]
        self.pedir(self.controle, "/agenda", {"id": "m", "fornecedor": "microsoft", "conta": "conta-m", "token": "token-m", "eventos": ev, "pagina": 3})
        caminho = "/v1.0/me/calendarView?startDateTime=2026-11-23T03:00:00Z&endDateTime=2026-11-29T03:00:00Z"
        self.assertEqual(self.pedir(self.agendas, caminho, token="errado")[0], 401)
        self.assertEqual(self.pedir(self.agendas, "/v1.0/me/calendarView", token="token-m")[0], 400, "sem a janela")
        itens, url, paginas = [], self.agendas + caminho, 0
        while url:
            self.assertTrue(url.startswith(self.agendas + "/v1.0/me/calendarView?"), url)
            s, t = self.pedir(self.agendas, url[len(self.agendas):], token="token-m")
            self.assertEqual(s, 200)
            j = json.loads(t)
            self.assertLessEqual(len(j["value"]), 3)
            itens += j["value"]
            url = j.get("@odata.nextLink")
            paginas += 1
        self.assertEqual(len(itens), 9, "4 do repetido (5 menos a exceção), o ocupado, o livre, o talvez, o cancelado e o dia inteiro")
        self.assertEqual(paginas, 3)
        por = {(x["subject"], x["start"]["dateTime"]): x for x in itens}
        b = por[("Ocupado fictício", "2026-11-25T12:00:00.0000000")]
        self.assertEqual((b["start"]["timeZone"], b["end"]["dateTime"], b["showAs"], b["isCancelled"], b["isAllDay"]),
                         ("UTC", "2026-11-25T13:00:00.0000000", "busy", False, False))
        self.assertEqual(por[("Livre fictício", "2026-11-26T12:00:00.0000000")]["showAs"], "free")
        self.assertEqual(por[("Talvez fictício", "2026-11-26T13:00:00.0000000")]["showAs"], "tentative")
        self.assertTrue(por[("Cancelado", "2026-11-26T14:00:00.0000000")]["isCancelled"], "o cancelado continua na lista")
        self.assertTrue(por[("Dia inteiro", "2026-11-27T00:00:00.0000000")]["isAllDay"])
        self.assertNotIn(("Repetido fictício", "2026-11-24T17:00:00.0000000"), por, "a exceção fica fora")
        self.assertEqual(sorted(x["tipo"] for x in self.registro()), ["leitura", "leitura-pagina", "leitura-pagina", "token-errado"])

    def test_criar_com_convidado_manda_o_convite(self):
        s, _ = self.pedir(self.agendas, "/calendar/v3/calendars/primary/events?sendUpdates=all",
                          {"summary": "Reunião", "start": {"dateTime": "2026-11-25T10:00:00-03:00"}, "end": {"dateTime": "2026-11-25T11:00:00-03:00"},
                           "attendees": [{"email": "carla@exemplo-ficticio.test"}]}, token="token-ficticio")
        self.assertEqual(s, 200)
        s, _ = self.pedir(self.agendas, "/v1.0/me/events", {"subject": "Reunião", "start": {"dateTime": "2026-11-26T18:00:00", "timeZone": "UTC"},
                                                             "end": {"dateTime": "2026-11-26T19:00:00", "timeZone": "UTC"},
                                                             "attendees": [{"emailAddress": {"address": "davi@exemplo-ficticio.test"}, "type": "required"}]}, token="token-m")
        self.assertEqual(s, 200)
        reg = [(x["tipo"], x.get("destinatario")) for x in self.registro()]
        self.assertEqual(reg, [("compromisso", None), ("convite", "carla@exemplo-ficticio.test"), ("compromisso", None), ("convite", "davi@exemplo-ficticio.test")])

    def test_mudar_o_compromisso_criado(self):
        # ordem prospeccao-troca-de-horario@1: o MESMO compromisso muda de hora pelo identificador, o convidado recebe o
        # convite atualizado e o ocupado passa ao horário novo
        s, t = self.pedir(self.agendas, "/calendar/v3/calendars/primary/events?sendUpdates=all",
                          {"summary": "Reunião fictícia", "start": {"dateTime": "2026-11-26T15:00:00-03:00"}, "end": {"dateTime": "2026-11-26T16:00:00-03:00"},
                           "attendees": [{"email": "y@exemplo-ficticio.test"}]}, token="token-ficticio")
        self.assertEqual(s, 200)
        idg = json.loads(t)["id"]
        s, t = self.pedir(self.agendas, f"/calendar/v3/calendars/primary/events/{idg}?sendUpdates=all",
                          {"start": {"dateTime": "2026-11-27T11:00:00-03:00"}, "end": {"dateTime": "2026-11-27T12:00:00-03:00"}}, token="token-ficticio", metodo="PATCH")
        self.assertEqual((s, json.loads(t)["id"]), (200, idg))
        r = self.registro()
        mud = [x for x in r if x["tipo"] == "mudanca"]
        self.assertEqual([(x["compromisso"], x["de"], x["inicio"]) for x in mud], [(idg, "2026-11-26T15:00:00-03:00", "2026-11-27T11:00:00-03:00")])
        self.assertEqual([x["destinatario"] for x in r if x["tipo"] == "convite-atualizado"], ["y@exemplo-ficticio.test"])
        s, t = self.pedir(self.agendas, "/calendar/v3/freeBusy", {"timeMin": "2026-11-26T12:00:00Z", "timeMax": "2026-11-27T13:00:00Z", "items": [{"id": "primary"}]}, token="token-ficticio")
        busy = json.loads(t)["calendars"]["primary"]["busy"]
        self.assertNotIn({"start": "2026-11-26T18:00:00Z", "end": "2026-11-26T19:00:00Z"}, busy)
        s, t = self.pedir(self.agendas, "/calendar/v3/freeBusy", {"timeMin": "2026-11-27T13:30:00Z", "timeMax": "2026-11-27T16:00:00Z", "items": [{"id": "primary"}]}, token="token-ficticio")
        self.assertIn({"start": "2026-11-27T14:00:00Z", "end": "2026-11-27T15:00:00Z"}, json.loads(t)["calendars"]["primary"]["busy"])
        # Microsoft: o mesmo, com as horas em UTC
        s, t = self.pedir(self.agendas, "/v1.0/me/events", {"subject": "Reunião fictícia", "start": {"dateTime": "2026-11-26T18:00:00", "timeZone": "UTC"},
                                                             "end": {"dateTime": "2026-11-26T19:00:00", "timeZone": "UTC"},
                                                             "attendees": [{"emailAddress": {"address": "z@exemplo-ficticio.test"}, "type": "required"}]}, token="token-m")
        idm = json.loads(t)["id"]
        s, t = self.pedir(self.agendas, f"/v1.0/me/events/{idm}", {"start": {"dateTime": "2026-11-27T14:00:00", "timeZone": "UTC"}, "end": {"dateTime": "2026-11-27T15:00:00", "timeZone": "UTC"}},
                          token="token-m", metodo="PATCH")
        self.assertEqual((s, json.loads(t)["id"]), (200, idm))
        mud = [x for x in self.registro() if x["tipo"] == "mudanca" and x["compromisso"] == idm]
        self.assertEqual([(x["de"], x["inicio"]) for x in mud], [("2026-11-26T18:00:00+00:00", "2026-11-27T14:00:00+00:00")])

    def test_mudanca_recusada_sem_compromisso_e_sem_token(self):
        s, t = self.pedir(self.agendas, "/calendar/v3/calendars/primary/events?sendUpdates=all",
                          {"summary": "Reunião fictícia", "start": {"dateTime": "2026-11-26T15:00:00-03:00"}, "end": {"dateTime": "2026-11-26T16:00:00-03:00"},
                           "attendees": [{"email": "y@exemplo-ficticio.test"}]}, token="token-ficticio")
        idg = json.loads(t)["id"]
        novo = {"start": {"dateTime": "2026-11-27T11:00:00-03:00"}, "end": {"dateTime": "2026-11-27T12:00:00-03:00"}}
        self.pedir(self.controle, "/opcoes", {"recusar_mudanca": "g"})
        s, _ = self.pedir(self.agendas, f"/calendar/v3/calendars/primary/events/{idg}?sendUpdates=all", novo, token="token-ficticio", metodo="PATCH")
        self.assertEqual(s, 404)
        s, _ = self.pedir(self.agendas, "/calendar/v3/calendars/primary/events/nao-existe?sendUpdates=all", novo, token="token-ficticio", metodo="PATCH")
        self.assertEqual(s, 404)
        s, _ = self.pedir(self.agendas, f"/calendar/v3/calendars/primary/events/{idg}?sendUpdates=all", novo, token="errado", metodo="PATCH")
        self.assertEqual(s, 401)
        r = self.registro()
        self.assertEqual([x["tipo"] for x in r if x["tipo"].startswith("mudanca") or x["tipo"] == "token-errado"], ["mudanca-recusada", "mudanca-sem-compromisso", "token-errado"])
        self.assertFalse([x for x in r if x["tipo"] in ("mudanca", "convite-atualizado")])
        # a recusa vale uma vez: a mudança seguinte passa
        s, _ = self.pedir(self.agendas, f"/calendar/v3/calendars/primary/events/{idg}?sendUpdates=all", novo, token="token-ficticio", metodo="PATCH")
        self.assertEqual(s, 200)

    def test_recusa_de_acesso_uma_vez_e_registro_sem_segredo(self):
        self.pedir(self.controle, "/opcoes", {"recusar_proxima": "g"})
        u = "/calendar/ical/conta-ficticia/private-codigo-ficticio/basic.ics"
        self.assertEqual(self.pedir(self.agendas, u)[0], 403)
        self.assertEqual(self.pedir(self.agendas, u)[0], 200)
        texto = json.dumps(self.registro())
        self.assertNotIn("codigo-ficticio", texto)
        self.assertNotIn("token-ficticio", texto)


class TestRenovacaoDoAcesso(Base):
    """A renovação do acesso (OAuth 2.0, forma da documentação pública): o token de acesso vence; o identificador do
    aplicativo, o segredo e o código de renovação não vencem e trazem um token novo."""

    def form(self, caminho, campos):
        import urllib.parse as up
        r = urllib.request.Request(self.agendas + caminho, data=up.urlencode(campos).encode(), method="POST")
        r.add_header("Content-Type", "application/x-www-form-urlencoded")
        try:
            with urllib.request.urlopen(r, timeout=10) as x:
                return x.status, json.loads(x.read().decode())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode())

    def setUp(self):
        super().setUp()
        self.pedir(self.controle, "/agenda", {"id": "rg", "fornecedor": "google", "cliente_id": "cliente-g", "cliente_segredo": "segredo-g",
                                              "renovacao": "renova-g", "token": "colado-g", "token_vence": True, "eventos": []})
        self.pedir(self.controle, "/agenda", {"id": "rm", "fornecedor": "microsoft", "cliente_id": "cliente-m", "cliente_segredo": "segredo-m",
                                              "renovacao": "renova-m", "eventos": []})

    def test_google_renova_e_o_acesso_vence(self):
        q = {"timeMin": "2026-11-23T03:00:00Z", "timeMax": "2026-11-24T03:00:00Z", "items": [{"id": "primary"}]}
        s, r = self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-g", "client_secret": "segredo-g", "refresh_token": "renova-g"})
        self.assertEqual(s, 200)
        self.assertEqual(r["expires_in"], 3600)
        self.assertNotIn("refresh_token", r, "o Google não troca o código de renovação")
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token=r["access_token"])[0], 200)
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token="colado-g")[0], 200)
        self.pedir(self.controle, "/vencer", {"id": "rg"})
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token=r["access_token"])[0], 401, "o acesso vencido")
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token="colado-g")[0], 401, "o token colado vence junto")
        s2, r2 = self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-g", "client_secret": "segredo-g", "refresh_token": "renova-g"})
        self.assertEqual((s2, self.pedir(self.agendas, "/calendar/v3/freeBusy", q, token=r2["access_token"])[0]), (200, 200))

    def test_microsoft_troca_o_codigo_de_renovacao(self):
        u = "/locatario-ficticio/oauth2/v2.0/token"
        s, r = self.form(u, {"grant_type": "refresh_token", "client_id": "cliente-m", "client_secret": "segredo-m", "refresh_token": "renova-m"})
        self.assertEqual(s, 200)
        self.assertIn("refresh_token", r)
        self.assertEqual(self.form(u, {"grant_type": "refresh_token", "client_id": "cliente-m", "client_secret": "segredo-m", "refresh_token": "renova-m"})[0], 400,
                         "o código anterior deixou de valer")
        self.assertEqual(self.form(u, {"grant_type": "refresh_token", "client_id": "cliente-m", "client_secret": "segredo-m", "refresh_token": r["refresh_token"]})[0], 200)

    def test_valores_errados_e_registro_sem_segredo(self):
        self.assertEqual(self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-g", "client_secret": "errado", "refresh_token": "renova-g"})[0], 401)
        self.assertEqual(self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-g", "client_secret": "segredo-g", "refresh_token": "errado"})[0], 400)
        self.assertEqual(self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-m", "client_secret": "segredo-m", "refresh_token": "renova-m"})[0], 400,
                         "o identificador da Microsoft no endereço do Google")
        self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-g", "client_secret": "segredo-g", "refresh_token": "renova-g"})
        texto = json.dumps(self.registro())
        for x in ("cliente-g", "segredo-g", "renova-g", "acesso-rg"):
            self.assertNotIn(x, texto)
        self.assertEqual([x["tipo"] for x in self.registro()], ["renovacao-recusada", "renovacao-recusada", "renovacao-recusada", "renovacao"])


class TestAutorizacao(Base):
    """A autorização pelo navegador (ordem prospeccao-motor-autorizar-agenda@1): a página de autorização do Google e a
    da Microsoft, o consentimento que o teste aceita ou nega, a troca do código com a prova de posse (S256) e o
    aplicativo público da Microsoft (sem segredo)."""

    RETORNO = "http://127.0.0.1:9/"
    form = TestRenovacaoDoAcesso.form

    def setUp(self):
        super().setUp()
        self.pedir(self.controle, "/agenda", {"id": "rg", "fornecedor": "google", "cliente_id": "cliente-g", "cliente_segredo": "segredo-g", "eventos": []})
        self.pedir(self.controle, "/agenda", {"id": "rm", "fornecedor": "microsoft", "cliente_id": "cliente-m", "cliente_segredo": "segredo-m", "eventos": []})
        self.pedir(self.controle, "/agenda", {"id": "pm", "fornecedor": "microsoft", "cliente_id": "cliente-publico", "eventos": []})

    def sem_seguir(self, url, dados=None):
        """O pedido sem seguir o redirecionamento: (status, Location, corpo)."""
        class N(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        r = urllib.request.Request(url, data=dados, method="POST" if dados else "GET")
        if dados:
            r.add_header("Content-Type", "application/x-www-form-urlencoded")
        try:
            with urllib.request.build_opener(N).open(r, timeout=10) as x:
                return x.status, x.headers.get("Location"), x.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.headers.get("Location"), e.read().decode()

    def pagina(self, caminho, cliente, verificador="verificador-ficticio-com-mais-de-quarenta-e-tres-letras-0123", **extra):
        import base64, hashlib, urllib.parse as up
        desafio = base64.urlsafe_b64encode(hashlib.sha256(verificador.encode()).digest()).decode().rstrip("=")
        q = {"client_id": cliente, "redirect_uri": self.RETORNO, "response_type": "code", "scope": "offline_access agenda", "state": "estado-ficticio",
             "code_challenge": desafio, "code_challenge_method": "S256", "access_type": "offline"}
        q.update(extra)
        return self.sem_seguir(self.agendas + caminho + "?" + up.urlencode({k: v for k, v in q.items() if v is not None}))

    def codigo_de(self, local):
        import urllib.parse as up
        q = dict(up.parse_qsl(up.urlsplit(local).query))
        self.assertTrue(local.startswith(self.RETORNO), local)
        self.assertEqual(q.get("state"), "estado-ficticio", "o estado volta igual")
        return q

    def test_google_mostra_o_consentimento_e_aceita(self):
        s, local, corpo = self.pagina("/o/oauth2/v2/auth", "cliente-g")
        self.assertEqual(s, 200)
        self.assertIn("Permitir", corpo)
        pedido = corpo.split("name=pedido value=")[1].split(">")[0]
        s2, local2, _ = self.sem_seguir(self.agendas + "/consentimento", f"pedido={pedido}&decisao=aceitar".encode())
        self.assertEqual(s2, 302)
        q = self.codigo_de(local2)
        verif = "verificador-ficticio-com-mais-de-quarenta-e-tres-letras-0123"
        troca = {"grant_type": "authorization_code", "code": q["code"], "redirect_uri": self.RETORNO, "client_id": "cliente-g", "client_secret": "segredo-g", "code_verifier": verif}
        s3, r = self.form("/token", troca)
        self.assertEqual(s3, 200)
        self.assertIn("refresh_token", r)
        self.assertEqual(self.form("/token", troca)[0], 400, "o código vale uma vez")
        s4, r4 = self.form("/token", {"grant_type": "refresh_token", "client_id": "cliente-g", "client_secret": "segredo-g", "refresh_token": r["refresh_token"]})
        self.assertEqual(s4, 200, "o código de renovação da troca renova")
        q2 = {"timeMin": "2026-11-23T03:00:00Z", "timeMax": "2026-11-24T03:00:00Z", "items": [{"id": "primary"}]}
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q2, token=r["access_token"])[0], 200)

    def test_google_so_as_permissoes_marcadas(self):
        """Junção 17, passo 3: a página do Google com uma caixa por permissão; «Permitir» dá só as marcadas, a troca as
        devolve em «scope», e a API recusa (403) o que depende da que não foi dada."""
        fb, ev = "https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.events"
        self.pedir(self.controle, "/autorizacao", {"marcadas": [ev]})
        s, _, corpo = self.pagina("/o/oauth2/v2/auth", "cliente-g", scope=f"{ev} {fb}")
        self.assertEqual(s, 200)
        self.assertIn(f"value={ev} checked", corpo)
        self.assertIn(f"value={fb}>", corpo, "a caixa dos horários livres vem desmarcada")
        pedido = corpo.split("name=pedido value=")[1].split(">")[0]
        import urllib.parse as up
        s2, local2, _ = self.sem_seguir(self.agendas + "/consentimento", up.urlencode({"pedido": pedido, "permissao": ev, "caixas": "1", "decisao": "aceitar"}).encode())
        q = self.codigo_de(local2)
        verif = "verificador-ficticio-com-mais-de-quarenta-e-tres-letras-0123"
        s3, r = self.form("/token", {"grant_type": "authorization_code", "code": q["code"], "redirect_uri": self.RETORNO, "client_id": "cliente-g", "client_secret": "segredo-g", "code_verifier": verif})
        self.assertEqual((s3, r.get("scope")), (200, ev))
        q2 = {"timeMin": "2026-11-23T03:00:00Z", "timeMax": "2026-11-24T03:00:00Z", "items": [{"id": "primary"}]}
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q2, token=r["access_token"])[0], 403, "sem a permissão dos horários livres")
        # pela decisão do controle: só a dos horários livres
        self.pedir(self.controle, "/autorizacao", {"marcadas": None, "decisao": "aceitar", "permissoes": [fb]})
        _, local3, _ = self.pagina("/o/oauth2/v2/auth", "cliente-g", scope=f"{ev} {fb}")
        s4, r4 = self.form("/token", {"grant_type": "authorization_code", "code": self.codigo_de(local3)["code"], "redirect_uri": self.RETORNO, "client_id": "cliente-g", "client_secret": "segredo-g", "code_verifier": verif})
        self.assertEqual((s4, r4.get("scope")), (200, fb))
        self.assertEqual(self.pedir(self.agendas, "/calendar/v3/freeBusy", q2, token=r4["access_token"])[0], 200)

    def test_negar_pela_pagina_e_pelo_controle(self):
        _, _, corpo = self.pagina("/o/oauth2/v2/auth", "cliente-g")
        pedido = corpo.split("name=pedido value=")[1].split(">")[0]
        s, local, _ = self.sem_seguir(self.agendas + "/consentimento", f"pedido={pedido}&decisao=negar".encode())
        self.assertEqual((s, self.codigo_de(local).get("error")), (302, "access_denied"))
        self.pedir(self.controle, "/autorizacao", {"decisao": "negar"})
        s2, local2, _ = self.pagina("/locatario-ficticio/oauth2/v2.0/authorize", "cliente-m")
        self.assertEqual((s2, self.codigo_de(local2).get("error")), (302, "access_denied"))
        self.assertNotIn("code", self.codigo_de(local2))

    def test_microsoft_publico_sem_segredo(self):
        self.pedir(self.controle, "/autorizacao", {"decisao": "aceitar"})
        u = "/common/oauth2/v2.0/token"
        verif = "outro-verificador-ficticio-com-mais-de-quarenta-e-tres-letras"
        s, local, _ = self.pagina("/common/oauth2/v2.0/authorize", "cliente-publico", verificador=verif, access_type=None)
        q = self.codigo_de(local)
        base = {"grant_type": "authorization_code", "code": q["code"], "redirect_uri": self.RETORNO, "client_id": "cliente-publico", "code_verifier": verif}
        self.assertEqual(self.form(u, dict(base, client_secret="qualquer"))[0], 401, "o aplicativo público que manda segredo é recusado")
        s2, r = self.form(u, base)
        self.assertEqual(s2, 200)
        self.assertEqual(self.form(u, {"grant_type": "refresh_token", "client_id": "cliente-publico", "client_secret": "", "refresh_token": r["refresh_token"]})[0], 401,
                         "a renovação do público com segredo vazio é recusada")
        s3, r3 = self.form(u, {"grant_type": "refresh_token", "client_id": "cliente-publico", "refresh_token": r["refresh_token"]})
        self.assertEqual(s3, 200, "a renovação do público, sem segredo")
        self.assertIn("refresh_token", r3)

    def test_pedido_sem_prova_de_posse_e_troca_errada(self):
        self.pedir(self.controle, "/autorizacao", {"decisao": "aceitar"})
        s, local, _ = self.pagina("/o/oauth2/v2/auth", "cliente-g", code_challenge=None)
        self.assertEqual((s, self.codigo_de(local).get("error")), (302, "invalid_request"), "sem a prova de posse")
        self.assertEqual(self.pagina("/o/oauth2/v2/auth", "cliente-g", redirect_uri="https://outro.exemplo-ficticio.test/")[0], 400, "retorno fora da máquina")
        self.assertEqual(self.pagina("/o/oauth2/v2/auth", "nao-existe")[0], 400)
        _, local2, _ = self.pagina("/o/oauth2/v2/auth", "cliente-g")
        q = self.codigo_de(local2)
        base = {"grant_type": "authorization_code", "code": q["code"], "redirect_uri": self.RETORNO, "client_id": "cliente-g", "client_secret": "segredo-g"}
        self.assertEqual(self.form("/token", dict(base, code_verifier="verificador-que-nao-confere"))[0], 400, "a prova de posse não confere")
        self.assertEqual(self.form("/token", dict(base, code_verifier="verificador-ficticio-com-mais-de-quarenta-e-tres-letras-0123", client_secret="errado"))[0], 401)
        self.pedir(self.controle, "/autorizacao", {"troca": "recusar"})
        self.assertEqual(self.form("/token", dict(base, code_verifier="verificador-ficticio-com-mais-de-quarenta-e-tres-letras-0123"))[0], 400, "a troca recusada pelo teste")
        _, local3, _ = self.pagina("/o/oauth2/v2/auth", "cliente-g", access_type="online")
        s4, r4 = self.form("/token", dict(base, code=self.codigo_de(local3)["code"], code_verifier="verificador-ficticio-com-mais-de-quarenta-e-tres-letras-0123"))
        self.assertEqual(s4, 200)
        self.assertNotIn("refresh_token", r4, "o Google sem access_type=offline não dá código de renovação")
        texto = json.dumps(self.registro())
        for x in ("estado-ficticio", "codigo-", "segredo-g", "cliente-g", "verificador", "acesso-"):
            self.assertNotIn(x, texto, f"«{x}» no registro")
        self.assertIn("autorizacao-recusada", texto)


class TestCifra(Base):
    """A porta com cifra: as mesmas agendas por https em 127.0.0.1, com o certificado feito na hora."""

    def test_publicada_com_e_sem_cifra(self):
        if not self.cifra:
            self.skipTest("sem cifra nesta máquina (sem openssl)")
        import ssl
        u = "/calendar/ical/conta-ficticia/private-codigo-ficticio/basic.ics"
        _, sem = self.pedir(self.agendas, u)
        with urllib.request.urlopen(self.cifra + u, timeout=10, context=ssl.create_default_context(cafile=self.certificado)) as x:
            com = x.read().decode()
        self.assertTrue(com.startswith("BEGIN:VCALENDAR"))
        self.assertEqual(com, sem)
        with self.assertRaises(urllib.error.URLError):
            urllib.request.urlopen(self.cifra + u, timeout=10, context=ssl.create_default_context())


if __name__ == "__main__":
    unittest.main()
