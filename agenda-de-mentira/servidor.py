#!/usr/bin/env python3
"""Agenda de mentira: o banco de ensaio das formas de ligar a agenda (D82 a D84; medidas da agenda de 20/11/2026).

Só fala com a própria máquina (127.0.0.1). Nada aqui é agenda de verdade: nomes, endereços e senhas são fictícios.

Duas portas: a das agendas (o que o sistema usa) e a de controle (o que os testes usam para montar e olhar).

Agendas (o papel de cada fornecedor):
- endereço de agenda publicada do Google (medido): GET /calendar/ical/<conta>/private-<código>/basic.ics, o arquivo
  iCalendar INTEIRO (sempre inteiro, sem janela de datas), com título, descrição, local e convidados de cada
  compromisso: quem tem o endereço lê tudo; o sistema tem de usar só as horas;
- endereço de agenda publicada do Outlook (SUPOSTO: a publicação não foi achada na conta medida): GET
  /owa/calendar/<conta>/<código>/calendar.ics, o mesmo arquivo;
- API do Google (forma da documentação pública, não medida hoje): POST /calendar/v3/freeBusy e
  POST /calendar/v3/calendars/primary/events?sendUpdates=all (cria o compromisso e manda o convite ao convidado);
- API da Microsoft: POST /v1.0/me/calendar/getSchedule (janela em UTC, medido: a janela de consulta do módulo da
  Microsoft é em UTC; com «me» no lugar do endereço da conta, volta 200, sem itens e com o erro 5035 dentro do item,
  como a agenda de verdade respondeu na medida do gerente de 24/11/2026; com o endereço da conta, os itens), GET
  /v1.0/me/calendarView?startDateTime=…&endDateTime=… (a lista dos compromissos do período, uma linha por ocorrência,
  com início e fim em UTC, `showAs`, `isCancelled` e `isAllDay`, em páginas de `pagina` itens, 10 por padrão, com o
  endereço da página seguinte em `@odata.nextLink`; ordem prospeccao-leitura-outlook@1) e POST /v1.0/me/events (cria
  e convida).
Mudar o compromisso já criado (ordem prospeccao-troca-de-horario@1; forma da documentação pública, não medida):
PATCH /calendar/v3/calendars/primary/events/<id>?sendUpdates=all (Google) e PATCH /v1.0/me/events/<id> (Microsoft, em
UTC), com o início e o fim novos: o MESMO compromisso muda de hora (registro «mudanca», com de quando para quando) e o
convidado recebe o convite atualizado (registro «convite-atualizado»); identificador que não existe é 404.
A API pede `Authorization: Bearer <token>`; token errado é 401. `recusar_proxima` faz o próximo pedido àquela agenda
voltar 401 uma vez (a recusa de acesso do C55-03); `recusar_mudanca` (com `status`, 404 por padrão) faz a próxima
mudança de compromisso naquela agenda ser recusada, uma vez (registro «mudanca-recusada»).

A renovação do acesso (forma da documentação pública do OAuth 2.0, não medida hoje): POST /token (o papel de
oauth2.googleapis.com) e POST /<locatario>/oauth2/v2.0/token (o papel de login.microsoftonline.com), corpo em
formulário com grant_type=refresh_token, client_id, client_secret e refresh_token. Devolve um token de acesso novo
(`acesso-<agenda>-<n>`) com `expires_in` (a validade da agenda, `validade_s`, 3600 por padrão); a Microsoft devolve
também um código de renovação NOVO e o anterior deixa de valer (`rotaciona`, ligado por padrão na microsoft). Código,
identificador ou segredo errado é 400 `invalid_grant`/`invalid_client`. O controle `POST /vencer {id}` faz vencer os
tokens de acesso já dados àquela agenda (a hora que passou), e o token colado (`token`) vence junto se
`token_vence` estiver ligado.

Controle (só testes): POST /agenda {id, fornecedor, conta, codigo, token, eventos, cliente_id, cliente_segredo,
renovacao, validade_s, rotaciona, token_vence}, GET /registro (cada pedido recebido, com o tipo «leitura»,
«compromisso», «convite», «renovacao» ou «renovacao-recusada», a agenda, o destinatário, o início e o fim, o título,
o texto e a duração do compromisso, a hora e se o token conferiu; nunca o código, o token, o identificador, o segredo
nem o código de renovação), GET /cofre-da-agenda/<id> (só testes: o código de renovação que vale agora, para o caso
conferir a troca), POST /opcoes {recusar_proxima: id, recusar_mudanca: id, status}, POST /vencer {id}, POST /reiniciar, GET /saude.

A autorização pelo navegador (ordem prospeccao-motor-autorizar-agenda@1; forma da documentação pública do OAuth 2.0
lembrada, não conferida): a página de autorização do Google, GET /o/oauth2/v2/auth, e a da Microsoft, GET
/<locatario>/oauth2/v2.0/authorize, com client_id, redirect_uri (só 127.0.0.1 ou localhost), response_type=code,
scope, state, code_challenge e code_challenge_method=S256 (sem a prova de posse, 400). Sem decisão no controle, a
página mostra o consentimento (fictício) com «Permitir» e «Negar», que vão por POST /consentimento {pedido, decisao};
com `POST /autorizacao {decisao: "aceitar" | "negar"}` no controle, a página já responde. Aceitar devolve 302 ao
redirect_uri com ?code=<código>&state=<o mesmo>; negar, com ?error=access_denied&state=<o mesmo>. O código vale uma
vez. A troca vai ao mesmo endereço da renovação, grant_type=authorization_code, com code, redirect_uri (o mesmo da
página), client_id, client_secret (o Google pede; o aplicativo público da Microsoft, criado sem `cliente_segredo`,
recusa quem manda um) e code_verifier (a soma S256 tem de bater com o desafio). Devolve access_token, expires_in e
refresh_token (o Google só com access_type=offline), e o código de renovação novo passa a ser o que vale para a
renovação. `POST /autorizacao {troca: "recusar"}` faz a próxima troca voltar 400 invalid_grant; `prefixo` dá um
começo aos códigos e tokens que ela cria (para o teste procurar onde aparecem). Permissões (junção 17, passo 3): no Google, a página
mostra uma caixa por permissão pedida (`name=permissao`), marcadas, salvo `POST /autorizacao {marcadas: [...]}` dizer
quais vêm marcadas (a página de verdade as traz desmarcadas, medida de 23/11/2026); «Permitir» dá só as marcadas;
`POST /autorizacao {permissoes: [...]}` diz quais a decisão do controle dá (nulo: todas). A troca devolve as dadas
em `scope` (como a documentação do Google descreve), e a API do Google responde 403 ao pedido que depende de uma
permissão pedida e não dada. O registro tem `autorizacao-pagina`
(com a decisão), `autorizacao-troca` e `autorizacao-recusada` (com o motivo), nunca o código, o estado, o
verificador, o token, o identificador nem o segredo.

A porta com cifra (acabamento da agenda): as mesmas agendas por https em 127.0.0.1, com um certificado feito na
hora pelo `openssl` da máquina (válido por 2 dias, só para 127.0.0.1, numa pasta temporária apagada ao sair). A
primeira linha diz `cifra` (o endereço https) e `certificado` (o arquivo que o cliente de teste usa para confiar);
sem `openssl`, `cifra` é nulo e `sem_cifra` diz por quê.

Uso: python3 servidor.py --porta-agendas 0 --porta-controle 0 (0 = porta livre; as portas saem na primeira linha).
"""
import argparse
import atexit
import base64
import hashlib
import html
import json
import re
import shutil
import ssl
import subprocess
import tempfile
import urllib.parse
import threading
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Estado:
    def __init__(self):
        self.trava = threading.RLock()
        self.reiniciar()

    def reiniciar(self):
        with self.trava:
            self.agendas = {}
            self.registro = []
            self.recusar = set()
            self.recusar_mudanca = {}  # agenda → o status com que a próxima mudança de compromisso é recusada
            self.defeito = {}          # agenda → a forma de falha da leitura (ordem prospeccao-leitura-outlook@1), até ser tirada
            self.criados = []
            self.dados = 0
            self.decisao = None      # «aceitar», «negar» ou None (a página mostra o consentimento)
            self.troca = None        # «recusar»: a próxima troca volta 400
            self.prefixo = ""
            self.permissoes = None   # as permissões que a decisão do controle dá (None: todas as pedidas)
            self.marcadas = None     # as que a página do Google mostra marcadas (None: todas)
            self.pedidos = {}        # o consentimento que a página mostrou, por pedido
            self.codigos = {}        # o código dado, por código: agenda, redirect_uri, desafio, cliente, offline, usado

    def registrar(self, **kw):
        kw["hora"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        kw["seq"] = len(self.registro) + 1
        self.registro.append(kw)


E = Estado()


def ics_de(ag):
    """O arquivo iCalendar inteiro da agenda, com tudo o que a agenda de verdade traz (título, descrição, local,
    convidados), nas formas que o cálculo do horário livre tem de tratar."""
    linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Agenda de mentira//PT", "CALSCALE:GREGORIAN",
              f"X-WR-CALNAME:Agenda fictícia {ag['id']}"]
    for ev in ag["eventos"]:
        linhas.append("BEGIN:VEVENT")
        linhas.append(f"UID:{ev.get('uid') or ev['titulo']}@agenda-ficticia.test")
        for k, nome in (("inicio", "DTSTART"), ("fim", "DTEND")):
            v = ev.get(k)
            if not v:
                continue
            if ev.get("dia_inteiro"):
                linhas.append(f"{nome};VALUE=DATE:{v.replace('-', '')[:8]}")
            elif ev.get("tzid"):
                linhas.append(f"{nome};TZID={ev['tzid']}:{local_ics(v)}")
            else:
                linhas.append(f"{nome}:{utc_ics(v)}")
        if ev.get("recurrence_id"):
            linhas.append(f"RECURRENCE-ID:{utc_ics(ev['recurrence_id'])}")
        if ev.get("rrule"):
            linhas.append(f"RRULE:{ev['rrule']}")
        for x in ev.get("exdate") or []:
            linhas.append(f"EXDATE:{utc_ics(x)}")
        linhas.append(f"SUMMARY:{ev['titulo']}")
        linhas.append(f"DESCRIPTION:{ev.get('descricao') or 'Descrição fictícia de ' + ev['titulo']}")
        linhas.append(f"LOCATION:{ev.get('local') or 'Sala fictícia'}")
        for c in ev.get("convidados") or ["convidado@exemplo-ficticio.test"]:
            linhas.append(f"ATTENDEE;CN=Convidado fictício;ROLE=REQ-PARTICIPANT:mailto:{c}")
        if ev.get("transp"):
            linhas.append(f"TRANSP:{ev['transp']}")
        if ev.get("status"):
            linhas.append(f"STATUS:{ev['status']}")
        linhas.append("END:VEVENT")
    linhas.append("END:VCALENDAR")
    return "\r\n".join(linhas) + "\r\n"


def dt(v):
    d = datetime.fromisoformat(v.replace("Z", "+00:00"))
    return d if d.tzinfo else d.astimezone()


def utc_ics(v):
    return dt(v).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def local_ics(v):
    return dt(v).strftime("%Y%m%dT%H%M%S")


ERRO_5035 = {"responseCode": "5035", "message": "The email address provided is not a valid SMTP address."}


def utc_ms(d):
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.0000000")


def itens_do_periodo(ag, de, ate):
    """A lista dos compromissos do período como a calendarView da Microsoft a devolve sem fuso pedido (ordem
    prospeccao-leitura-outlook@1): uma linha por ocorrência (a repetição expandida, menos as exceções), com início e
    fim em UTC, a situação (`showAs`: o `show_as` do evento; transparente é «free»; senão «busy»), `isCancelled` (o
    cancelado continua na lista) e `isAllDay` (o dia inteiro vem da meia-noite à meia-noite, sem fuso; suposto)."""
    out = []
    for ev in ag["eventos"]:
        show = ev.get("show_as") or ("free" if ev.get("transp") == "TRANSPARENT" else "busy")
        base = {"id": ev.get("id") or ev.get("uid"), "subject": ev.get("titulo") or "", "showAs": show,
                "isCancelled": ev.get("status") == "CANCELLED", "isAllDay": bool(ev.get("dia_inteiro"))}
        if ev.get("dia_inteiro"):
            i0 = datetime.fromisoformat(ev["inicio"][:10])
            f0 = datetime.fromisoformat(ev["fim"][:10])
            # a janela confere o dia na hora local da máquina (a mesma conta de `ocupados`)
            if dt(ev["inicio"][:10] + "T00:00:00") < ate and dt(ev["fim"][:10] + "T00:00:00") > de:
                out.append((i0.replace(tzinfo=timezone.utc), dict(base, start={"dateTime": i0.strftime("%Y-%m-%dT%H:%M:%S.0000000"), "timeZone": "UTC"},
                                                                  end={"dateTime": f0.strftime("%Y-%m-%dT%H:%M:%S.0000000"), "timeZone": "UTC"})))
            continue
        i, f = dt(ev["inicio"]), dt(ev["fim"])
        exdates = {dt(x) for x in ev.get("exdate") or []}
        for oi in expandir(i, ev.get("rrule"), ate):
            of = oi + (f - i)
            if oi not in exdates and oi < ate and of > de:
                out.append((oi, dict(base, start={"dateTime": utc_ms(oi), "timeZone": "UTC"}, end={"dateTime": utc_ms(of), "timeZone": "UTC"})))
    out.sort(key=lambda x: x[0])
    return [x for _, x in out]


def ocupados(ag, de, ate):
    """O ocupado da agenda na janela, como a API devolveria: só o que ocupa (sem os transparentes e cancelados), com
    as repetições simples (a API de verdade expande sozinha); a agenda de mentira usa a mesma conta do arquivo."""
    out = []
    for ev in ag["eventos"]:
        if ev.get("transp") == "TRANSPARENT" or ev.get("status") == "CANCELLED" or ev.get("dia_inteiro"):
            if ev.get("dia_inteiro") and ev.get("transp") != "TRANSPARENT" and ev.get("status") != "CANCELLED":
                i, f = dt(ev["inicio"] + "T00:00:00" if len(ev["inicio"]) == 10 else ev["inicio"]), dt(ev["fim"] + "T00:00:00" if len(ev["fim"]) == 10 else ev["fim"])
                if i < ate and f > de:
                    out.append((i, f))
            continue
        i, f = dt(ev["inicio"]), dt(ev["fim"])
        exdates = {dt(x) for x in ev.get("exdate") or []}
        for oi in expandir(i, ev.get("rrule"), ate):
            of = oi + (f - i)
            if oi not in exdates and oi < ate and of > de:
                out.append((oi, of))
    return out


DIAS = {"MO": 0, "TU": 1, "WE": 2, "TH": 3, "FR": 4, "SA": 5, "SU": 6}


def expandir(inicio, regra, ate):
    """As ocorrências como a API de verdade as expande sozinha: DAILY e WEEKLY (com BYDAY), com COUNT, UNTIL e
    INTERVAL; sem regra, a própria."""
    if not regra:
        return [inicio]
    r = dict(x.split("=", 1) for x in regra.split(";") if "=" in x)
    count = int(r["COUNT"]) if "COUNT" in r else None
    until = dt(r["UNTIL"][:4] + "-" + r["UNTIL"][4:6] + "-" + r["UNTIL"][6:8] + "T23:59:59+00:00") if "UNTIL" in r else None
    passo = int(r.get("INTERVAL", "1"))
    dias = [DIAS[d[-2:]] for d in r.get("BYDAY", "").split(",") if d[-2:] in DIAS]
    out, h, n = [], inicio, 0
    um_dia = timedelta(days=1)
    while h <= ate and (count is None or n < count) and (until is None or h <= until) and len(out) < 5000:
        semana = ((h.date() - inicio.date()).days // 7) % passo == 0 if r.get("FREQ") == "WEEKLY" else ((h.date() - inicio.date()).days % passo == 0)
        if (r.get("FREQ") == "DAILY" and semana) or (r.get("FREQ") == "WEEKLY" and semana and (h.weekday() in dias if dias else h.weekday() == inicio.weekday())):
            out.append(h)
            n += 1
        h += um_dia
        if r.get("FREQ") not in ("DAILY", "WEEKLY"):
            break
    return out


class Agendas(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def responder(self, status, corpo, tipo="application/json; charset=utf-8"):
        b = corpo.encode() if isinstance(corpo, str) else corpo
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def corpo(self):
        n = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return {}

    def recusada(self, ag, como):
        if ag["id"] in E.recusar:
            E.recusar.discard(ag["id"])
            E.registrar(tipo="recusa", agenda=ag["id"], como=como)
            return True
        return False

    def redirecionar(self, destino):
        self.send_response(302)
        self.send_header("Location", destino)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def autorizar(self, fornecedor, consulta):
        q = {k: v[0] for k, v in urllib.parse.parse_qs(consulta, keep_blank_values=True).items()}
        ag = next((a for a in E.agendas.values() if a.get("cliente_id") and a["cliente_id"] == q.get("client_id") and a["fornecedor"] == fornecedor), None)
        retorno = q.get("redirect_uri") or ""
        alvo = urllib.parse.urlsplit(retorno)
        if not ag:
            E.registrar(tipo="autorizacao-recusada", fornecedor=fornecedor, motivo="cliente")
            return self.responder(400, "<p>Erro 400: invalid_client (aplicativo fictício não encontrado)</p>", "text/html; charset=utf-8")
        if alvo.scheme != "http" or alvo.hostname not in ("127.0.0.1", "localhost"):
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="redirect_uri")
            return self.responder(400, "<p>Erro 400: redirect_uri_mismatch</p>", "text/html; charset=utf-8")
        falta = [k for k in ("response_type", "scope", "state", "code_challenge", "code_challenge_method") if not q.get(k)]
        if falta or q.get("response_type") != "code" or q.get("code_challenge_method") != "S256":
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="pedido", falta=falta)
            # o erro volta ao redirect_uri, como a página de verdade faz com pedido inválido
            return self.redirecionar(retorno + "?" + urllib.parse.urlencode({"error": "invalid_request", "state": q.get("state", "")}))
        E.dados += 1
        pedido = f"consentimento-{E.dados}"
        E.pedidos[pedido] = {"agenda": ag["id"], "retorno": retorno, "state": q["state"], "desafio": q["code_challenge"], "cliente": q["client_id"],
                             "offline": fornecedor == "microsoft" and "offline_access" in q.get("scope", "") or q.get("access_type") == "offline",
                             "fornecedor": fornecedor, "pedidas": q.get("scope", "").split()}
        if E.decisao in ("aceitar", "negar"):
            return self.decidir(pedido, E.decisao, E.permissoes)
        E.registrar(tipo="autorizacao-pagina", agenda=ag["id"], fornecedor=fornecedor, decisao="mostrada")
        quem = "Google" if fornecedor == "google" else "Microsoft"
        # no Google, uma caixa por permissão pedida, como a página de verdade (que as traz desmarcadas, medida do gerente
        # em 23/11/2026); aqui vêm marcadas, salvo o controle dizer quais (`marcadas`), para os testes de antes
        caixas = "" if fornecedor != "google" else "".join(
            f"<label><input type=checkbox name=permissao value={html.escape(s)}{' checked' if E.marcadas is None or s in E.marcadas else ''}> {html.escape(s)}</label>"
            for s in E.pedidos[pedido]["pedidas"]) + "<input type=hidden name=caixas value=1>"
        pagina = (f"<!doctype html><title>Fazer login - {quem} (fictício)</title><h1>O aplicativo fictício quer acessar a sua agenda</h1>"
                  f"<form method=post action=/consentimento><input type=hidden name=pedido value={html.escape(pedido)}>{caixas}"
                  "<button name=decisao value=aceitar>Permitir</button><button name=decisao value=negar>Negar</button></form>")
        return self.responder(200, pagina, "text/html; charset=utf-8")

    def decidir(self, pedido, decisao, permissoes=None):
        x = E.pedidos.pop(pedido, None)
        if not x:
            return self.responder(400, "<p>Erro 400: o pedido de consentimento não existe</p>", "text/html; charset=utf-8")
        E.registrar(tipo="autorizacao-pagina", agenda=x["agenda"], fornecedor=x["fornecedor"], decisao=decisao)
        if decisao != "aceitar":
            return self.redirecionar(x["retorno"] + "?" + urllib.parse.urlencode({"error": "access_denied", "state": x["state"]}))
        E.dados += 1
        codigo = f"{E.prefixo}codigo-{x['agenda']}-{E.dados}"
        # as permissões dadas: as marcadas (ou as que o controle dá); a troca as devolve em «scope»
        dadas = x["pedidas"] if permissoes is None else [s for s in x["pedidas"] if s in permissoes]
        E.codigos[codigo] = dict(x, usado=False, dadas=dadas)
        return self.redirecionar(x["retorno"] + "?" + urllib.parse.urlencode({"code": codigo, "state": x["state"]}))

    def do_GET(self):
        with E.trava:
            caminho, _, consulta = self.path.partition("?")
            if caminho == "/o/oauth2/v2/auth":
                return self.autorizar("google", consulta)
            if re.fullmatch(r"/[^/]+/oauth2/v2\.0/authorize", caminho):
                return self.autorizar("microsoft", consulta)
            if caminho == "/v1.0/me/calendarView":
                return self.periodo(consulta)
            m = re.fullmatch(r"/calendar/ical/([^/]+)/private-([^/]+)/basic\.ics", self.path) or \
                re.fullmatch(r"/owa/calendar/([^/]+)/([^/]+)/calendar\.ics", self.path)
            if m:
                ag = next((a for a in E.agendas.values() if a["conta"] == m.group(1) and a["codigo"] == m.group(2)), None)
                if not ag:
                    return self.responder(404, '{"erro": "nao-achei"}')
                if self.recusada(ag, "publicada"):
                    return self.responder(403, '{"erro": "acesso-recusado"}')
                E.registrar(tipo="leitura", agenda=ag["id"], como="publicada", fornecedor=ag["fornecedor"])
                return self.responder(200, ics_de(ag), "text/calendar; charset=utf-8")
            return self.responder(404, '{"erro": "caminho"}')

    def periodo(self, consulta):
        """GET /v1.0/me/calendarView: a lista dos compromissos do período, em páginas (ordem prospeccao-leitura-outlook@1)."""
        auth = self.headers.get("Authorization") or ""
        token = auth[len("Bearer "):] if auth.startswith("Bearer ") else ""
        ag = next((a for a in E.agendas.values() if token and (a.get("token") == token or token in (a.get("acessos") or []))), None)
        if not ag:
            E.registrar(tipo="token-errado", caminho="/v1.0/me/calendarView")
            return self.responder(401, '{"error": {"code": "InvalidAuthenticationToken", "message": "Unauthorized"}}')
        if self.recusada(ag, "api"):
            return self.responder(401, '{"error": {"code": "InvalidAuthenticationToken", "message": "Unauthorized"}}')
        q = {k: v[0] for k, v in urllib.parse.parse_qs(consulta, keep_blank_values=True).items()}
        if not q.get("startDateTime") or not q.get("endDateTime"):
            return self.responder(400, '{"error": {"code": "ErrorInvalidParameter", "message": "startDateTime and endDateTime are required"}}')
        de, ate = dt(q["startDateTime"]), dt(q["endDateTime"])
        pular = int(q.get("$skip") or 0)
        tamanho = int(ag.get("pagina") or 10)
        itens = itens_do_periodo(ag, de, ate)
        pagina = itens[pular:pular + tamanho]
        E.registrar(tipo="leitura" if pular == 0 else "leitura-pagina", agenda=ag["id"], como="api", fornecedor="microsoft", token_ok=True,
                    de=q["startDateTime"], ate=q["endDateTime"], pagina=pular // tamanho + 1, itens=len(pagina))
        corpo = {"@odata.context": "https://graph.microsoft.com/v1.0/$metadata#users('me')/calendarView", "value": pagina}
        # as formas de falha da leitura que o teste liga (`/opcoes {defeito_leitura, forma}`): sem a lista, com um erro
        # dentro, e a página seguinte que falha
        defeito = E.defeito.get(ag["id"])
        if defeito == "sem-lista":
            del corpo["value"]
        elif defeito == "erro-dentro":
            corpo["error"] = {"code": "ErrorInternalServerTransientError", "message": "An internal server error occurred. The operation failed."}
        elif defeito == "pagina-falha" and pular > 0:
            return self.responder(503, '{"error": {"code": "ServiceNotAvailable", "message": "The service is temporarily unavailable."}}')
        if pular + tamanho < len(itens):
            esquema = "https" if isinstance(self.connection, ssl.SSLSocket) else "http"
            resto = urllib.parse.urlencode({"startDateTime": q["startDateTime"], "endDateTime": q["endDateTime"], "$skip": pular + tamanho})
            corpo["@odata.nextLink"] = f"{esquema}://{self.headers.get('Host')}/v1.0/me/calendarView?{resto}"
        return self.responder(200, json.dumps(corpo))

    def segredo_confere(self, ag, f):
        """O aplicativo com segredo tem de mandá-lo igual; o aplicativo público (sem `cliente_segredo`) não pode mandar
        nenhum (a Microsoft recusa o aplicativo público que manda segredo; documentação lembrada)."""
        if ag.get("cliente_segredo"):
            return ag["cliente_segredo"] == f.get("client_secret")
        return "client_secret" not in f

    def trocar_codigo(self, fornecedor, f):
        x = E.codigos.get(f.get("code") or "")
        ag = E.agendas.get(x["agenda"]) if x else None
        if not x or not ag or x["fornecedor"] != fornecedor or x["cliente"] != f.get("client_id"):
            E.registrar(tipo="autorizacao-recusada", fornecedor=fornecedor, motivo="codigo")
            return self.responder(400, '{"error": "invalid_grant"}')
        if not self.segredo_confere(ag, f):
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="segredo")
            return self.responder(401, '{"error": "invalid_client"}')
        if E.troca == "recusar":
            E.troca = None
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="recusada-pelo-teste")
            return self.responder(400, '{"error": "invalid_grant"}')
        if x["usado"]:
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="codigo-usado")
            return self.responder(400, '{"error": "invalid_grant"}')
        if f.get("redirect_uri") != x["retorno"]:
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="redirect_uri")
            return self.responder(400, '{"error": "invalid_grant"}')
        verif = f.get("code_verifier") or ""
        desafio = base64.urlsafe_b64encode(hashlib.sha256(verif.encode()).digest()).decode().rstrip("=")
        if not verif or desafio != x["desafio"]:
            E.registrar(tipo="autorizacao-recusada", agenda=ag["id"], motivo="prova-de-posse")
            return self.responder(400, '{"error": "invalid_grant"}')
        x["usado"] = True
        E.dados += 1
        acesso = f"{E.prefixo}acesso-{ag['id']}-{E.dados}"
        ag.setdefault("acessos", []).append(acesso)
        r = {"access_token": acesso, "token_type": "Bearer", "expires_in": ag.get("validade_s") or 3600, "scope": " ".join(x.get("dadas") or [])}
        # as pedidas e não dadas: a API recusa o que depende delas
        ag["negadas"] = [p for p in x.get("pedidas") or [] if p not in (x.get("dadas") or [])]
        if x["offline"]:
            ag["renovacao"] = f"{E.prefixo}renovacao-{ag['id']}-{E.dados}"
            r["refresh_token"] = ag["renovacao"]
        E.registrar(tipo="autorizacao-troca", agenda=ag["id"], fornecedor=fornecedor, com_renovacao="refresh_token" in r)
        return self.responder(200, json.dumps(r))

    def renovar(self, fornecedor):
        n = int(self.headers.get("Content-Length") or 0)
        f = {k: v[0] for k, v in urllib.parse.parse_qs((self.rfile.read(n) or b"").decode(), keep_blank_values=True).items()}
        if f.get("grant_type") == "authorization_code":
            return self.trocar_codigo(fornecedor, f)
        ag = next((a for a in E.agendas.values() if a.get("cliente_id") and a["cliente_id"] == f.get("client_id")), None)
        if f.get("grant_type") != "refresh_token" or not ag or ag["fornecedor"] != fornecedor:
            E.registrar(tipo="renovacao-recusada", motivo="cliente")
            return self.responder(400, '{"error": "invalid_client"}')
        if not self.segredo_confere(ag, f):
            E.registrar(tipo="renovacao-recusada", agenda=ag["id"], motivo="segredo")
            return self.responder(401, '{"error": "invalid_client"}')
        if ag.get("renovacao") != f.get("refresh_token"):
            E.registrar(tipo="renovacao-recusada", agenda=ag["id"], motivo="codigo")
            return self.responder(400, '{"error": "invalid_grant"}')
        E.dados += 1
        novo = f"acesso-{ag['id']}-{E.dados}"
        ag.setdefault("acessos", []).append(novo)
        r = {"access_token": novo, "token_type": "Bearer", "expires_in": ag.get("validade_s") or 3600}
        if ag.get("rotaciona", fornecedor == "microsoft"):
            ag["renovacao"] = f"renovacao-{ag['id']}-{E.dados}"
            r["refresh_token"] = ag["renovacao"]
        E.registrar(tipo="renovacao", agenda=ag["id"], fornecedor=fornecedor, rotacionou="refresh_token" in r)
        return self.responder(200, json.dumps(r))

    def do_POST(self):
        with E.trava:
            caminho = self.path.split("?", 1)[0]
            if caminho == "/consentimento":
                n = int(self.headers.get("Content-Length") or 0)
                todos = urllib.parse.parse_qs((self.rfile.read(n) or b"").decode())
                f = {k: v[0] for k, v in todos.items()}
                # a página com caixas (Google) dá só as marcadas; sem caixas (Microsoft, ou o teste que manda só a
                # decisão), todas as pedidas
                return self.decidir(f.get("pedido") or "", f.get("decisao") or "", todos.get("permissao", []) if f.get("caixas") else None)
            if caminho == "/token":
                return self.renovar("google")
            if re.fullmatch(r"/[^/]+/oauth2/v2\.0/token", caminho):
                return self.renovar("microsoft")
            auth = self.headers.get("Authorization") or ""
            token = auth[len("Bearer "):] if auth.startswith("Bearer ") else ""
            ag = next((a for a in E.agendas.values() if token and (a.get("token") == token or token in (a.get("acessos") or []))), None)
            if caminho not in ("/calendar/v3/freeBusy", "/calendar/v3/calendars/primary/events", "/v1.0/me/calendar/getSchedule", "/v1.0/me/events"):
                return self.responder(404, '{"erro": "caminho"}')
            if not ag:
                E.registrar(tipo="token-errado", caminho=caminho)
                return self.responder(401, '{"error": {"code": 401, "message": "Unauthorized"}}')
            if self.recusada(ag, "api"):
                return self.responder(401, '{"error": {"code": 401, "message": "Unauthorized"}}')
            # a agenda autorizada no Google sem a permissão que o pedido usa: 403, como a API do Google responde
            precisa = {"/calendar/v3/freeBusy": "calendar.freebusy", "/calendar/v3/calendars/primary/events": "calendar.events"}.get(caminho)
            if precisa and any(d.endswith("/" + precisa) for d in ag.get("negadas") or []):
                E.registrar(tipo="sem-permissao", agenda=ag["id"], caminho=caminho)
                return self.responder(403, '{"error": {"code": 403, "message": "Request had insufficient authentication scopes.", "status": "PERMISSION_DENIED"}}')
            b = self.corpo()
            if caminho == "/calendar/v3/freeBusy":
                de, ate = dt(b["timeMin"]), dt(b["timeMax"])
                E.registrar(tipo="leitura", agenda=ag["id"], como="api", fornecedor="google", token_ok=True, de=b["timeMin"], ate=b["timeMax"])
                busy = [{"start": i.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"), "end": f.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")}
                        for i, f in ocupados(ag, de, ate)]
                defeito = E.defeito.get(ag["id"])
                if defeito == "google-erros":
                    return self.responder(200, json.dumps({"kind": "calendar#freeBusy", "calendars": {"primary": {"errors": [{"domain": "global", "reason": "notFound"}], "busy": []}}}))
                if defeito == "google-sem-primary":
                    return self.responder(200, json.dumps({"kind": "calendar#freeBusy", "calendars": {}}))
                return self.responder(200, json.dumps({"kind": "calendar#freeBusy", "calendars": {"primary": {"busy": busy}}}))
            if caminho == "/v1.0/me/calendar/getSchedule":
                st, en = b["startTime"], b["endTime"]
                if st.get("timeZone") != "UTC" or en.get("timeZone") != "UTC":
                    return self.responder(400, '{"error": {"code": "BadRequest", "message": "timeZone"}}')
                de, ate = dt(st["dateTime"] + "+00:00"), dt(en["dateTime"] + "+00:00")
                E.registrar(tipo="leitura", agenda=ag["id"], como="api", fornecedor="microsoft", token_ok=True, de=st["dateTime"], ate=en["dateTime"])
                itens = [{"status": "busy", "start": {"dateTime": i.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.0000000"), "timeZone": "UTC"},
                          "end": {"dateTime": f.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.0000000"), "timeZone": "UTC"}}
                         for i, f in ocupados(ag, de, ate)]
                # medido (gerente, 24/11/2026, 2 de 2 contas): «me» no lugar do endereço volta 200, sem itens e com o erro
                # 5035 dentro do item; com o endereço da conta, os itens
                return self.responder(200, json.dumps({"value": [{"scheduleId": s, "scheduleItems": itens} if s == ag["conta"] else {"scheduleId": s, "error": ERRO_5035}
                                                                 for s in b.get("schedules") or []]}))
            # criar o compromisso com convidado: na agenda de verdade, cria e manda o convite na hora (medido)
            if caminho == "/calendar/v3/calendars/primary/events":
                ini, fim = b["start"]["dateTime"], b["end"]["dateTime"]
                convidados = [x.get("email") for x in b.get("attendees") or []]
                manda = "sendUpdates=all" in self.path
            else:
                ini = b["start"]["dateTime"] + ("Z" if b["start"].get("timeZone") == "UTC" else "")
                fim = b["end"]["dateTime"] + ("Z" if b["end"].get("timeZone") == "UTC" else "")
                convidados = [x.get("emailAddress", {}).get("address") for x in b.get("attendees") or []]
                manda = True
            n = len(E.criados) + 1
            texto = b.get("description") if "description" in b else (b.get("body") or {}).get("content")
            ev = {"uid": f"criado-{n}", "id": f"evento-ficticio-{n}", "titulo": b.get("summary") or b.get("subject") or "", "inicio": ini, "fim": fim, "convidados": convidados}
            ag["eventos"].append(ev)
            E.criados.append(ev)
            E.registrar(tipo="compromisso", agenda=ag["id"], fornecedor=ag["fornecedor"], inicio=dt(ini).isoformat(), fim=dt(fim).isoformat(), token_ok=True,
                        titulo=ev["titulo"], texto=texto or "", minutos=int((dt(fim) - dt(ini)).total_seconds() // 60))
            if manda:
                for c in convidados:
                    E.registrar(tipo="convite", agenda=ag["id"], destinatario=c, inicio=dt(ini).isoformat(), fim=dt(fim).isoformat())
            return self.responder(200, json.dumps({"id": f"evento-ficticio-{n}", "status": "confirmed"}))

    # a mudança do compromisso já criado (ordem prospeccao-troca-de-horario@1; forma da documentação pública, não medida):
    # Google, PATCH /calendar/v3/calendars/primary/events/<id>?sendUpdates=all; Microsoft, PATCH /v1.0/me/events/<id>
    def do_PATCH(self):
        with E.trava:
            caminho = self.path.split("?", 1)[0]
            m = re.fullmatch(r"/calendar/v3/calendars/primary/events/([^/]+)", caminho) or re.fullmatch(r"/v1\.0/me/events/([^/]+)", caminho)
            if not m:
                return self.responder(404, '{"erro": "caminho"}')
            google = caminho.startswith("/calendar/")
            auth = self.headers.get("Authorization") or ""
            token = auth[len("Bearer "):] if auth.startswith("Bearer ") else ""
            ag = next((a for a in E.agendas.values() if token and (a.get("token") == token or token in (a.get("acessos") or []))), None)
            if not ag:
                E.registrar(tipo="token-errado", caminho=caminho)
                return self.responder(401, '{"error": {"code": 401, "message": "Unauthorized"}}')
            if self.recusada(ag, "api"):
                return self.responder(401, '{"error": {"code": 401, "message": "Unauthorized"}}')
            uid = urllib.parse.unquote(m.group(1))
            b = self.corpo()
            if ag["id"] in E.recusar_mudanca:
                st = E.recusar_mudanca.pop(ag["id"])
                E.registrar(tipo="mudanca-recusada", agenda=ag["id"], compromisso=uid, status=st)
                return self.responder(st, json.dumps({"error": {"code": st, "message": "Not Found" if st == 404 else "recusado"}}))
            ev = next((x for x in ag["eventos"] if x.get("id") == uid), None)
            if not ev:
                E.registrar(tipo="mudanca-sem-compromisso", agenda=ag["id"], compromisso=uid)
                return self.responder(404, '{"error": {"code": 404, "message": "Not Found"}}')
            if google:
                ini, fim = b["start"]["dateTime"], b["end"]["dateTime"]
                manda = "sendUpdates=all" in self.path
            else:
                ini = b["start"]["dateTime"] + ("Z" if b["start"].get("timeZone") == "UTC" else "")
                fim = b["end"]["dateTime"] + ("Z" if b["end"].get("timeZone") == "UTC" else "")
                manda = True
            de = ev["inicio"]
            ev["inicio"], ev["fim"] = ini, fim
            E.registrar(tipo="mudanca", agenda=ag["id"], fornecedor=ag["fornecedor"], compromisso=uid, de=dt(de).isoformat(), inicio=dt(ini).isoformat(),
                        fim=dt(fim).isoformat(), token_ok=True)
            if manda:
                for c in ev["convidados"]:
                    E.registrar(tipo="convite-atualizado", agenda=ag["id"], destinatario=c, compromisso=uid, inicio=dt(ini).isoformat(), fim=dt(fim).isoformat())
            return self.responder(200, json.dumps({"id": uid, "status": "confirmed"}))

class Controle(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def responder(self, status, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        with E.trava:
            if self.path == "/registro":
                return self.responder(200, {"registro": E.registro})
            if self.path == "/saude":
                return self.responder(200, {"ok": True})
            if self.path.startswith("/cofre-da-agenda/"):
                ag = E.agendas.get(self.path.rsplit("/", 1)[1])
                return self.responder(200, {"renovacao": (ag or {}).get("renovacao")})
            return self.responder(404, {"erro": "caminho"})

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        b = json.loads(self.rfile.read(n) or b"{}")
        with E.trava:
            if self.path == "/agenda":
                E.agendas[b["id"]] = {"id": b["id"], "fornecedor": b.get("fornecedor") or "google", "conta": b.get("conta") or "conta-ficticia",
                                      "codigo": b.get("codigo") or "", "token": b.get("token") or "", "eventos": b.get("eventos") or [],
                                      "cliente_id": b.get("cliente_id") or "", "cliente_segredo": b.get("cliente_segredo") or "",
                                      "renovacao": b.get("renovacao") or "", "validade_s": b.get("validade_s") or 3600, "token_vence": bool(b.get("token_vence")),
                                      "pagina": b.get("pagina") or 10}
                if "rotaciona" in b:
                    E.agendas[b["id"]]["rotaciona"] = bool(b["rotaciona"])
                return self.responder(200, {"ok": True})
            if self.path == "/autorizacao":
                if "decisao" in b:
                    E.decisao = b["decisao"]
                if "troca" in b:
                    E.troca = b["troca"]
                if "prefixo" in b:
                    E.prefixo = b["prefixo"] or ""
                if "permissoes" in b:
                    E.permissoes = b["permissoes"]
                if "marcadas" in b:
                    E.marcadas = b["marcadas"]
                return self.responder(200, {"ok": True})
            if self.path == "/opcoes":
                if b.get("recusar_proxima"):
                    E.recusar.add(b["recusar_proxima"])
                if b.get("recusar_mudanca"):
                    E.recusar_mudanca[b["recusar_mudanca"]] = int(b.get("status") or 404)
                if b.get("defeito_leitura"):
                    if b.get("forma"):
                        E.defeito[b["defeito_leitura"]] = b["forma"]
                    else:
                        E.defeito.pop(b["defeito_leitura"], None)
                return self.responder(200, {"ok": True})
            if self.path == "/vencer":
                ag = E.agendas.get(b.get("id"))
                if ag:
                    ag["acessos"] = []
                    if ag.get("token_vence"):
                        ag["token"] = ""
                    E.registrar(tipo="venceu", agenda=ag["id"])
                return self.responder(200, {"ok": True})
            if self.path == "/reiniciar":
                E.reiniciar()
                return self.responder(200, {"ok": True})
            return self.responder(404, {"erro": "caminho"})


class ServidorCifrado(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        pass  # o cliente que não confia no certificado fecha a conexão: esperado nos testes


def subir_cifra():
    """A porta https com o certificado feito na hora; (servidor, certificado) ou (None, motivo)."""
    exe = shutil.which("openssl")
    if not exe:
        return None, "sem o programa openssl na máquina"
    pasta = tempfile.mkdtemp(prefix="agenda-de-mentira-")
    atexit.register(shutil.rmtree, pasta, True)
    cert, chave = f"{pasta}/certificado.pem", f"{pasta}/chave.pem"
    r = subprocess.run([exe, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=127.0.0.1",
                        "-addext", "subjectAltName=IP:127.0.0.1", "-addext", "basicConstraints=critical,CA:TRUE",
                        "-keyout", chave, "-out", cert], capture_output=True)
    if r.returncode != 0:
        return None, "o openssl não fez o certificado"
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, chave)
    s = ServidorCifrado(("127.0.0.1", 0), Agendas)
    s.socket = ctx.wrap_socket(s.socket, server_side=True)
    return s, cert


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--porta-agendas", type=int, default=0)
    ap.add_argument("--porta-controle", type=int, default=0)
    ap.add_argument("--sem-cifra", action="store_true")
    a = ap.parse_args()
    s1 = ThreadingHTTPServer(("127.0.0.1", a.porta_agendas), Agendas)
    s2 = ThreadingHTTPServer(("127.0.0.1", a.porta_controle), Controle)
    s3, cert = (None, "pedido sem cifra") if a.sem_cifra else subir_cifra()
    linha = {"agendas": f"http://127.0.0.1:{s1.server_address[1]}", "controle": f"http://127.0.0.1:{s2.server_address[1]}",
             "cifra": f"https://127.0.0.1:{s3.server_address[1]}" if s3 else None}
    if s3:
        linha["certificado"] = cert
        threading.Thread(target=s3.serve_forever, daemon=True).start()
    else:
        linha["sem_cifra"] = cert
    print(json.dumps(linha), flush=True)
    threading.Thread(target=s1.serve_forever, daemon=True).start()
    s2.serve_forever()


if __name__ == "__main__":
    main()
