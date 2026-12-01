"""As telas do LinkedIn de mentira, montadas no servidor (HTML). O que é medido e o que é suposto em
cada tela está em TELAS.md; o que não foi medido na página de verdade é suposto e está marcado lá."""

import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from estado import LIMITE_ANEXO, fazer_slug
from nomes import Montador, t

MESES = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."]
MESES_EXTENSO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
                 "novembro", "dezembro"]
CONEXOES_POR_CARGA = 10  # décima sétima medida: 10 na abertura e mais 10 a cada clique em «Carregar mais»


def perfil_href(p, resto=""):
    """O endereço do perfil como a página o escreve: a chave codificada («%C2%AE» para «®»; vigésima medida)."""
    return "/in/" + quote(p["id"], safe="-_") + "/" + resto


def tamanho_curto(n, unidade):
    """Tamanho do anexo como a página mostra: «192 b» na prévia, «785 B» na mensagem enviada (18ª e 19ª medidas;
    acima de 1 KB, o formato é suposto)."""
    n = int(n)
    if n < 1024:
        return f"{n} {unidade}"
    if n < 1024 * 1024:
        return f"{n / 1024:.1f} K{unidade.upper()}".replace(".", ",")
    return f"{n / 1024 / 1024:.1f} M{unidade.upper()}".replace(".", ",")


def milhar(n):
    """1087 → «1.087» (décima sétima medida: o contador vem com ponto de milhar)."""
    return f"{int(n):,}".replace(",", ".")


def data_extenso(iso):
    d = datetime.fromisoformat(iso).date()
    return f"{d.day} de {MESES_EXTENSO[d.month - 1]} de {d.year}"
JANELA_GRUPO = timedelta(minutes=10)  # suposto: mensagens seguidas do mesmo autor viram um grupo
ESCONDIDO = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"
# medida de 24/11/2026 (TELAS.md 6p): o texto do botão da imagem enviada e o trecho da lista quando a última mensagem é nossa
# com imagem
TEXTO_DA_IMAGEM = "Clique ou pressione Enter para exibir na pré-visualização da imagem"
AVISO_DE_ANEXO = "Você enviou um anexo"
# suposto: o endereço da imagem (um quadradinho fixo; a mentira não guarda o conteúdo do anexo)
IMAGEM_FIXA = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="


def e_imagem(anexo):
    """O anexo é imagem quando o tipo dele começa por «image/» (escolha: a página de verdade só foi medida com imagem)."""
    return isinstance(anexo, dict) and str(anexo.get("tipo") or "").lower().startswith("image/")

ESTILO = """
body{font-family:system-ui,sans-serif;margin:0;background:#f4f2ee;color:#1d1d1d}
header,main{max-width:1100px;margin:0 auto;padding:8px 16px}
nav a{margin-right:16px}
section,ul{background:#fff;border-radius:8px;padding:12px;margin:8px 0;list-style:none}
[role=textbox]{border:1px solid #999;min-height:48px;padding:6px;background:#fff}
[role=dialog],[role=alertdialog]{position:fixed;top:20%;left:30%;width:40%;background:#fff;border:2px solid #333;padding:16px;z-index:10}
.msg-s-event-listitem--other{color:#0a4d8c}
"""


def _hora(iso):
    return datetime.fromisoformat(iso)


# Medida de 24/11/2026 (vigésimo terceiro acréscimo (cj); TELAS.md 6q), só teste pela opção `titulo_do_dia`: na página de
# verdade o título do dia de mensagens antigas traz o mês abreviado («15 DE FEV. DE 2024») e a hora do grupo não dá data
# (no banco de verdade, as horas das mensagens antigas da pessoa ficaram como texto, «18 de jan. de 2021 18:22»).
# «medido-24»: o título com o mês abreviado no texto e em maiúsculas pela aparência, sem `datetime` no título nem na hora
# do grupo; «extenso» e «maiusculas-sem-ponto» (o texto em maiúsculas, sem o ponto da abreviatura): variantes do controle
# da extensão, sem medida. «padrao» (ou nada): a forma de antes.
FORMAS_DO_TITULO_DO_DIA = ("padrao", "medido-24", "extenso", "maiusculas-sem-ponto")


def rotulo_dia(d, hoje, forma=None):
    if d == hoje:
        r = "Hoje"
    elif d == hoje - timedelta(days=1):
        r = "Ontem"
    else:
        base = f"{d.day} de {(MESES_EXTENSO if forma == 'extenso' else MESES)[d.month - 1]}"
        r = base if d.year == hoje.year else f"{base} de {d.year}"
    return r.replace(".", "").upper() if forma == "maiusculas-sem-ponto" else r


# Medida de 24/11/2026 (TELAS.md 6n): o corpo da mensagem com quebra de linha. Cada linha é um nó de texto cercado por
# nós de comentário vazios; as linhas se separam por `<br>` (linha em branco: dois seguidos), sem espaço nem quebra
# no texto entre elas; o endereço de e-mail vira um `a` com `mailto:`, precedido por um `span` que só tem um espaço.
# Mensagem sem quebra de linha fica como antes (o texto escapado, sem comentário nem ligação): a forma dela não foi
# medida nesta medida.
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", re.ASCII)


def _linha_medida(linha, ultima):
    """Uma linha na forma medida. O exemplo medido fecha o nó de texto com um comentário vazio, menos antes do
    `span` do e-mail e no fim do corpo (a última linha)."""
    partes, i = [], 0
    for mt in EMAIL.finditer(linha):
        antes = linha[i:mt.start()]
        espaco = antes.endswith(" ")
        antes = antes[:-1] if espaco else antes
        if antes:
            partes.append(f"<!---->{t(antes)}" + ("" if espaco else "<!---->"))
        if espaco:
            partes.append('<span class="white-space-pre"> </span>')
        e = mt.group(0)
        partes.append(f'<a href="mailto:{t(e)}"><!---->{t(e)}<!----></a>')
        i = mt.end()
    if linha[i:]:
        partes.append(f"<!---->{t(linha[i:])}" + ("" if ultima else "<!---->"))
    return "".join(partes)


def corpo_html(texto):
    """O conteúdo do corpo da mensagem: na forma medida em 24/11/2026 quando há quebra de linha; senão, o texto."""
    texto = str(texto)
    if "\n" not in texto:
        return t(texto)
    linhas = texto.replace("\r\n", "\n").split("\n")
    return "<br>".join(_linha_medida(x, i == len(linhas) - 1) for i, x in enumerate(linhas))


def rotulo_grau(g):
    return {1: "1º", 2: "2º", 3: "3º+"}[g]


class Pagina:
    """Uma página: guarda o montador e o que o roteiro da página (pagina.js) precisa saber."""

    def __init__(self, estado, semente, so_visivel=False, opcoes=None):
        self.e = estado
        self.m = Montador(semente)
        self.so_visivel = so_visivel
        op = opcoes or {}
        self.carga = op.get("carga_de_mensagens", "depois-de-mostrada")
        # o que o roteiro da página (pagina.js) precisa para a área de mensagens (raiz separada)
        self.cfg = {"carga": self.carga, "atrasoBolha": op.get("atraso_bolha_ms", 400),
                    "atrasoBotao": op.get("atraso_botao_ms", 150), "falha": op.get("falha"),
                    # oitava medida: troca de conversa sem recarregar (padrão, medido) e mensagens aos poucos
                    "trocaDeConversa": op.get("troca_de_conversa", "sem-recarregar"),
                    # vigésima quarta medida: o aviso e o sumiço do item vieram em até 4 s depois de «Retirar»
                    "atrasoRetirar": op.get("atraso_retirar_ms", 300),
                    "enderecoAposEnvio": op.get("endereco_apos_envio", "muda"),
                    # o diálogo do convite: a forma medida em 23/11/2026 (padrão) ou a de antes (controle)
                    "formaConvite": op.get("forma_convite", "frase-entre-nos-vazios")}
        self.opcoes = op
        self.modelos = []  # <template> de janelas flutuantes
        self.no_feed = False
        # quando a página «mensagem nova» monta (não medido em segundo plano): «sempre» (suposto, padrão) ou
        # «a-vista» (só depois que esta página ficou à vista; o que a medida das 15:37 viu numa aba nunca mostrada)
        self.carga_nova = op.get("carga_mensagem_nova", "sempre")

    # ---------- casca ----------
    def numero_nao_lidas(self):
        """Medido: o link de mensagens do menu do topo mostra «1 Mensagens» quando há não lida (mesmo com
        a aba escondida) e volta a «Mensagens» quando não há. No feed o mesmo link vem SEM número, com não
        lida havendo (quarta e quinta medidas): o número do menu não é sinal confiável."""
        if self.no_feed:
            return ""
        n = self.e.nao_lidas()
        return (self.m.el("span", "nav/msg/num", t(str(n))) + " ") if n else ""

    def casca(self, titulo, corpo, topo_fixo="", outlet=True, titulo_pagina=None, main_attrs=None):
        m = self.m
        busca = m.el("form", "busca", m.el("input", "busca/campo", attrs={
            "type": "text", "name": "keywords", "aria-label": "Pesquisar", "data-testid": "typeahead-input"}),
            attrs={"action": "/search/results/people/", "method": "get", "role": "search"})
        nav = m.el("nav", "nav",
                   m.el("a", "nav/inicio", t("Início"), attrs={"href": "/feed/"}),
                   m.el("a", "nav/rede", t("Minha rede"), attrs={"href": "/mynetwork/invitation-manager/sent/"}),
                   m.el("a", "nav/msg", self.numero_nao_lidas() + t("Mensagens"), attrs={"href": "/messaging/"}),
                   attrs={"aria-label": "Navegação principal"})
        aviso = m.el("div", "faixa", t("LinkedIn de mentira: tudo aqui é fictício e nada sai desta máquina."))
        senha = ""
        mc = (self.opcoes or {}).get("marcas_de_sigilo") or {}
        if mc.get("senha"):
            # C37-02 (só teste): um campo de senha preenchido em toda página; a extensão nunca o lê
            senha = m.el("form", "sigilo", m.el("input", "sigilo/senha", attrs={
                "type": "password", "name": "session_password", "autocomplete": "current-password",
                "aria-label": "Senha", "value": mc["senha"]}), attrs={"action": "/login/", "method": "post"})
        cabeca = m.el("header", "cabeca", aviso, m.bloco("cabeca/miolo", busca + nav + senha))
        cfg = json.dumps(self.cfg, ensure_ascii=False).replace("</", "<\\/")
        return ("<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\">"
                f"<title>{t(titulo_pagina) if titulo_pagina else t(titulo) + ' | LinkedIn de mentira'}</title>"
                f"<style>{ESTILO}</style></head><body>"
                + cabeca + topo_fixo
                + m.el("main", "principal", corpo, attrs={"style": "display:flex;flex-direction:column", **(main_attrs or {})})
                + "".join(self.modelos)
                + ('<div id="interop-outlet"></div>' if outlet else "")
                + f"<script>window.__MENTIRA__={cfg};</script><script src=\"/_estatico/pagina.js\"></script>"
                + "</body></html>")

    # ---------- peças comuns ----------
    def grau(self, p, onde):
        m = self.m
        return m.el("span", f"{onde}/grau", m.el("span", f"{onde}/grau/vis", t("• " + rotulo_grau(p["grau"])),
                                                 attrs={"aria-hidden": "true"}),
                    m.el("span", f"{onde}/grau/leitor", t(f"Conexão de {rotulo_grau(p['grau'])} grau"),
                         attrs={"style": ESCONDIDO}))

    def botao_pessoa(self, p, onde):
        """Mensagem (1º grau), Pendente (convite pendente) ou Conectar."""
        m = self.m
        if p["grau"] == 1:
            return self.link_mensagem(p, f"{onde}/mensagem")
        if self.e.convite_pendente(p["id"]):
            return m.el("button", f"{onde}/pendente", t("Pendente"),
                        attrs={"type": "button", "disabled": True,
                               "aria-label": f"Convite pendente para {p['nome']}"})
        bid = f"{onde}/conectar/{p['id']}"
        self.cfg.setdefault("conectar", []).append([m.ident(bid), p["id"]])
        self.dialogo_convite()
        return m.el("button", bid, t("Conectar"), ident=bid,
                    attrs={"type": "button", "aria-label": f"Convidar {p['nome']} para se conectar"})

    def controle_do_dono(self, p):
        """O controle de convidar do DONO do perfil (décima segunda medida, 19/11/2026): um LINK, não botão,
        `a[href*="/preload/custom-invite/"]` com `?vanityName=<endereço do perfil>`, rótulo «Convidar <nome>
        para se conectar». Clicar abre o diálogo do convite na raiz separada (pagina.js), sem trocar o endereço.
        Pendente: o link «Pendente; clique para retirar o convite enviado a <nome>» (o destino do link é
        suposto). 1º grau: o link «Enviar mensagem». Ao lado, «Seguir» que vira «Seguindo» depois do convite
        (medido; o rótulo é suposto)."""
        m = self.m
        if p["grau"] == 1:
            # medida de 24/11/2026 (aba escondida, perfil de uma conexão de 1º grau): os controles do topo são o link
            # «Enviar mensagem» para a página de mensagens e o botão «Mais», sem controle de convidar (opção
            # `perfil_de_conexao` «mensagem-e-mais», só teste; «so-mensagem», padrão: só o link, a forma de antes).
            # Suposto: os itens do menu desse «Mais» (os do menu medido na vigésima quarta medida, sem o de convidar).
            if self.opcoes.get("perfil_de_conexao") == "mensagem-e-mais":
                return self.link_mensagem(p, "perfil/mensagem") + self.menu_mais(p, sem_convidar=True)
            return self.link_mensagem(p, "perfil/mensagem")
        self.cfg["dono"] = {"id": p["id"], "nome": p["nome"], "primeiro": p["primeiro"]}
        self.aviso_limite()
        seguir = m.el("button", "perfil/seguir", t("Seguindo" if self.e.convite_pendente(p["id"]) else "Seguir"),
                      attrs={"type": "button", "aria-label": f"Seguir {p['nome']}"})
        if self.e.convite_pendente(p["id"]):
            return m.el("a", "perfil/pendente", t("Pendente"), attrs={
                "href": "/mynetwork/invitation-manager/sent/",
                "aria-label": f"Pendente; clique para retirar o convite enviado a {p['nome']}"}) + seguir
        if self.convite_no_mais(p):
            return self.menu_mais(p) + seguir
        if "perfil.convidar" in (self.opcoes.get("campos_mudados") or []):
            return m.el("button", "perfil/convidar2", t("Conectar"), attrs={"type": "button", "data-papel": "convidar-dono", "data-vanity": p["id"]}) + seguir
        # junção 11 (caso C86-06; D90): a página dessa pessoa com os rótulos noutro idioma; o controle de convidar diz
        # «Connect MARCADOR-8606» e não é o link de convite que a regra do sistema procura (rótulos supostos, só ensaio)
        if f"perfil.convidar-idioma@{p['id']}" in (self.opcoes.get("campos_mudados") or []):
            return m.el("button", "perfil/convidar-idioma", t("Connect MARCADOR-8606"), attrs={"type": "button", "aria-label": f"Invite {p['nome']} to connect"}) + seguir
        return m.el("a", "perfil/convidar", t("Conectar"), attrs={
            "href": f"/preload/custom-invite/?vanityName={quote(p['id'])}",
            "aria-label": f"Convidar {p['nome']} para se conectar"}) + seguir

    def convite_no_mais(self, p):
        """Vigésima quarta medida (20/11/2026, janela à vista, logo depois da retirada): na primeira seção os controles
        são «Enviar mensagem», «Mais» e «Seguir <nome>»; NÃO há o link de convite (`a[href*="/preload/custom-invite/"]`):
        o convite mora no menu «Mais». Quando a página põe o convite no menu fora desse caso não foi medido: opção
        `convite_no_mais` «depois-de-retirar» (padrão: quem já teve um convite retirado) ou «sempre» (só teste)."""
        if self.opcoes.get("convite_no_mais") == "sempre":
            return True
        return any(c["pessoa"] == p["id"] and c["status"] == "retirado" for c in self.e.convites)

    def menu_mais(self, p, sem_convidar=False):
        """O botão «Mais» do perfil e o menu dele (vigésima quarta medida): os itens «Ver no Sales Navigator», «Enviar
        perfil em uma mensagem», «Salvar como PDF», «Convidar <nome> para se conectar», «Seguir», «Denunciar», «Bloquear»
        e «Sobre este usuário»; o de convidar é um `div` do menu com `aria-label`. Supostos: o papel «menu»/«menuitem»,
        a ordem dos itens além de vizinhos, os rótulos dos outros itens iguais ao texto e o menu escondido até o clique.
        Clicar em «Convidar…» com o convite retirado há menos de 3 semanas: nenhum diálogo e o aviso «O convite não foi
        enviado a <primeiro nome>. Você pode reenviar um convite 3 semanas após retirá-lo.» (medido); depois das 3
        semanas, o mesmo diálogo do convite (suposto)."""
        m = self.m
        barrado = bool(self.e.retirado_ha_pouco(p["id"]))
        self.cfg["mais"] = {"botao": m.ident("perfil/mais"), "menu": m.ident("perfil/mais/menu"),
                            "convidar": m.ident("perfil/mais/convidar"), "barrado": barrado}
        if sem_convidar:
            # instrumento do teste (medida de 24/11/2026): o clique no próprio botão «Mais» entra no registro, para o teste
            # dizer que nada foi clicado no perfil de quem já é conexão
            self.cfg["mais"].update({"pessoa": p["id"], "botaoNoRegistro": True})
        rot_convidar = f"Convidar {p['nome']} para se conectar"
        itens = []
        for nome in ("Ver no Sales Navigator", "Enviar perfil em uma mensagem", "Salvar como PDF", rot_convidar, "Seguir",
                     "Denunciar", "Bloquear", "Sobre este usuário"):
            if sem_convidar and nome == rot_convidar:
                continue
            texto = "Conectar" if nome == rot_convidar else nome
            extra = {"ident": "perfil/mais/convidar"} if nome == rot_convidar else {}
            itens.append(m.el("div", "perfil/mais/item", t(texto), attrs={"role": "menuitem", "tabindex": "0", "aria-label": nome},
                              **extra))
        menu = m.el("div", "perfil/mais/menu", "".join(itens), ident="perfil/mais/menu",
                    attrs={"role": "menu", "aria-label": "Mais ações", "hidden": True})
        botao = m.el("button", "perfil/mais", t("Mais"), ident="perfil/mais",
                     attrs={"type": "button", "aria-expanded": "false", "aria-label": "Mais ações"})
        self.avisos_na_tela()
        return m.bloco("perfil/mais/caixa", botao + menu)

    def avisos_na_tela(self):
        """A região dos avisos curtos da página («O convite enviado a <nome> foi retirado.», «O convite não foi
        enviado…»; vigésima quarta medida: medido o texto, não o lugar): aqui no documento, com papel de alerta."""
        if "avisosTela" in self.cfg:
            return
        self.cfg["avisosTela"] = self.m.ident("tela/avisos")
        self.modelos.append(self.m.el("div", "tela/avisos", "", ident="tela/avisos", attrs={"aria-live": "polite"}))

    def sugestoes_de_convite(self, p):
        """Na mesma página do perfil, BOTÕES «Convidar <outra pessoa> para se conectar» nas sugestões (décima
        segunda medida). Quem aparece (até 3 pessoas que ainda não são conexão; homônimo do dono primeiro) e a
        ordem no documento (as sugestões ANTES do perfil no documento, mostradas depois por `order`: o caso mais
        difícil para quem acha pelo primeiro «Convidar») são supostos."""
        m = self.m
        outras = [x for x in self.e.pessoas.values() if x["id"] != p["id"] and x["grau"] != 1 and not x["empresa"]
                  and not self.e.convite_pendente(x["id"])]
        outras.sort(key=lambda x: (x["nome"] != p["nome"], x["nome"]))
        outras = outras[:3]
        if not outras:
            return ""
        botoes = []
        for x in outras:
            bid = f"perfil/sugestao/{x['id']}"
            self.cfg.setdefault("sugeridos", []).append([m.ident(bid), x["id"], x["nome"]])
            botoes.append(m.el("li", "perfil/sugestao", m.el("span", "perfil/sugestao/nome", t(x["nome"]))
                               + m.el("button", bid, t("Conectar"), ident=bid, attrs={
                                   "type": "button", "aria-label": f"Convidar {x['nome']} para se conectar"})))
        self.aviso_limite()
        return m.el("aside", "perfil/sugestoes", m.el("h2", "perfil/sugestoes/t", t("Mais perfis para você")),
                    m.el("ul", "perfil/sugestoes/ul", "".join(botoes), attrs={"role": "list"}),
                    attrs={"style": "order:9"})

    def link_mensagem(self, p, onde):
        """Medido: o botão «Enviar mensagem» é um link para /messaging/compose/ com os quatro campos da décima
        quinta medida: profileUrn, recipient (o identificador interno; aqui FICT…), screenContext=
        NON_SELF_PROFILE_VIEW e interop=msgOverlay. O texto «Enviar mensagem» é medido; o rótulo «Enviar
        mensagem para <nome>» é suposto."""
        fsd = p["urn"].rsplit(":", 1)[-1]
        href = ("/messaging/compose/?profileUrn=" + quote(p["urn"], safe="") + f"&recipient={fsd}"
                "&screenContext=NON_SELF_PROFILE_VIEW&interop=msgOverlay")
        return self.m.el("a", onde, t("Enviar mensagem"),
                    attrs={"href": href, "aria-label": f"Enviar mensagem para {p['nome']}"})

    def aviso_limite(self):
        """O aviso de limite de convites (suposto: forma e lugar não medidos), escondido no documento; o roteiro
        da página o mostra quando o envio volta 429."""
        if "limite" in self.cfg:
            return
        m = self.m
        self.cfg.update({k: m.ident("convite/" + k) for k in ("limite", "limiteFechar")})
        self.modelos.append(m.el(
            "div", "limite",
            m.el("h2", "limite/titulo", t("Você atingiu o limite semanal de convites")),
            m.el("p", "limite/texto", t("Tente de novo na próxima semana.")),
            m.el("button", "limite/ok", t("Entendi"), ident="convite/limiteFechar",
                 attrs={"type": "button", "aria-label": "Entendi"}),
            ident="convite/limite",
            attrs={"role": "alertdialog", "aria-label": "Limite de convites", "hidden": True}))

    def dialogo_convite(self):
        """Convite com e sem nota pela página de BUSCA (forma suposta, da versão 1; não medida). O convite do
        perfil é outro: link do dono e diálogo na raiz separada (décima segunda medida, `perfil`)."""
        if "dialogo" in self.cfg:
            return
        m = self.m
        self.aviso_limite()
        ids = {k: m.ident("convite/" + k) for k in
               ("dialogo", "notaArea", "nota", "addNota", "semNota", "enviarComNota", "fechar")}
        self.cfg.update(ids)
        dialogo = m.el(
            "div", "convite",
            m.el("h2", "convite/titulo", t("Adicionar uma nota ao convite?")),
            m.el("p", "convite/texto", t("Personalize o convite com uma nota.")),
            m.el("div", "convite/nota-area",
                 m.el("textarea", "convite/nota", ident="convite/nota",
                      attrs={"aria-label": "Nota do convite", "name": "message", "maxlength": self.e.limite_nota}),
                 ident="convite/notaArea", attrs={"hidden": True}),
            m.bloco("convite/botoes",
                    m.el("button", "convite/add", t("Adicionar nota"), ident="convite/addNota",
                         attrs={"type": "button", "aria-label": "Adicionar uma nota"})
                    + m.el("button", "convite/sem", t("Enviar sem nota"), ident="convite/semNota",
                           attrs={"type": "button", "aria-label": "Enviar sem nota"})
                    + m.el("button", "convite/com", t("Enviar"), ident="convite/enviarComNota",
                           attrs={"type": "button", "aria-label": "Enviar convite", "hidden": True})),
            m.el("button", "convite/fechar", t("×"), ident="convite/fechar",
                 attrs={"type": "button", "aria-label": "Fechar"}),
            ident="convite/dialogo",
            attrs={"role": "dialog", "aria-modal": "true", "aria-label": "Convidar para se conectar",
                   "hidden": True})
        self.modelos.append(dialogo)

    def mensagens_html(self, c, onde):
        """Cabeçalhos de data e um item da lista por mensagem, na estrutura da décima terceira medida (19/11/2026):
        cada mensagem é um `div[data-event-urn]` dentro de um `li.msg-s-message-list__event`; a hora do grupo
        (`time.msg-s-message-group__timestamp`, com o nome de quem escreveu em `.msg-s-message-group__meta`) fica
        DENTRO do item da PRIMEIRA mensagem do grupo e vem DEPOIS do elemento da mensagem na ordem do documento;
        as mensagens seguintes do mesmo grupo têm item próprio SEM hora (valem a do item anterior que tem).
        Suposto: o atributo datetime da hora (a medida não disse se existe; a extensão não depende dele) e o
        que faz um grupo (o mesmo autor, sem troca de dia, até 10 minutos entre uma e a próxima)."""
        m = self.m
        hoje = self.e.agora().date()
        # vigésimo terceiro acréscimo (cj): a forma do título do dia e da hora do grupo (padrão: a de antes)
        forma = self.opcoes.get("titulo_do_dia")
        forma = None if forma in (None, "padrao") else forma
        if forma:
            self.cfg["tituloDoDia"] = forma   # o roteiro da página devolve os títulos do dia na ordem (estatico/pagina.js)
        itens, ult = [], None
        for x in c["mensagens"]:
            h = _hora(x["hora"])
            novo_grupo = True
            if ult is None or h.date() != _hora(ult["hora"]).date():
                # terceira medida: o dia em `.msg-s-message-list__time-heading` («HOJE»)
                itens.append(m.el("li", f"{onde}/dia", m.el("h3", f"{onde}/dia/titulo", m.el(
                    "time", f"{onde}/dia/time", t(rotulo_dia(h.date(), hoje, forma)),
                    attrs={"datetime": None if forma else h.date().isoformat()}),
                    attrs={"style": "text-transform:uppercase"} if forma else None), attrs={"role": "presentation"},
                    estaveis=("msg-s-message-list__time-heading",)))
            elif x["de"] == ult["de"] and h - _hora(ult["hora"]) <= JANELA_GRUPO:
                novo_grupo = False
            # décima nona medida: a mensagem só com anexo não tem corpo de texto (`.msg-s-event-listitem__body` ausente)
            corpo_txt = m.el("p", f"{onde}/msg/texto", corpo_html(x["texto"]), estaveis=("msg-s-event-listitem__body",)) \
                if x["texto"] else ""
            msg = m.el("div", f"{onde}/msg", corpo_txt
                       + self.anexo_html(x, onde) + self.indicador_enviado(x, onde),
                       attrs={"data-event-urn": x["urn"]},
                       estaveis=("msg-s-event-listitem",) + (("msg-s-event-listitem--other",) if x["de"] != "eu" else ()))
            meta = ""
            if novo_grupo:
                autor = self.e.eu if x["de"] == "eu" else self.e.pessoas[x["de"]]
                mud = self.opcoes.get("campos_mudados") or []
                if "conversa.hora-v3" in mud:
                    hora_el = m.el("small", f"{onde}/grupo/hora3", t(h.strftime("%H:%M")), attrs={"data-papel": "hora-v3", "data-quando": x["hora"]})
                elif "conversa.hora-v2" in mud:
                    hora_el = m.el("span", f"{onde}/grupo/hora2", t(h.strftime("%H:%M")), attrs={"data-papel": "hora-v2", "data-quando": x["hora"]})
                else:
                    hora_el = m.el("time", f"{onde}/grupo/hora", t(h.strftime("%H:%M")),
                                   attrs={"datetime": None if forma else x["hora"]}, estaveis=("msg-s-message-group__timestamp",))
                meta = m.el("div", f"{onde}/grupo/cab",
                            m.el("span", f"{onde}/grupo/nome", t(autor["nome"])),
                            hora_el,
                            estaveis=("msg-s-message-group__meta",))
            itens.append(m.el("li", f"{onde}/evento", m.bloco(f"{onde}/evento/miolo", msg + meta),
                              estaveis=("msg-s-message-list__event",)))
            ult = x
        self.cfg[f"{onde}Msgs"] = m.ident(f"{onde}/lista")
        return m.el("ul", f"{onde}/lista", "".join(itens), ident=f"{onde}/lista", attrs={"role": "list"})

    def anexo_html(self, x, onde):
        """O anexo da mensagem enviada pela décima nona medida (20/11/2026, mensagem só com anexo): um BOTÃO sem rótulo
        (`button.msg-s-event-listitem__download-attachment-button`) com as folhas `p.ui-attachment__filename` (o nome
        do arquivo), `p.ui-attachment__filesize` («785 B») e «Baixar»; nenhum `[role="group"]` «Anexo: …». Suposto:
        a mensagem recebida com anexo na mesma forma (só a enviada foi medida) e o formato acima de 1 KB."""
        a = x.get("anexo")
        if not a:
            return ""
        m = self.m
        if e_imagem(a):
            # medida de 24/11/2026 (TELAS.md 6p): a imagem enviada é um `img.msg-s-event-listitem__image` dentro de um botão
            # cujo texto é a frase da pré-visualização; nenhum «Baixar», nome de arquivo, `.ui-attachment__filename` nem
            # grupo «Anexo: …». Suposto: a frase numa folha escondida, o `alt` vazio e o endereço da imagem (aqui, um
            # quadradinho fixo; na página de verdade, um endereço da mídia, não medido)
            return m.el("button", f"{onde}/msg/imagem",
                        m.el("span", f"{onde}/msg/imagem/frase", t(TEXTO_DA_IMAGEM), attrs={"style": ESCONDIDO})
                        + m.el("img", f"{onde}/msg/imagem/img", attrs={"src": IMAGEM_FIXA, "alt": ""},
                               estaveis=("msg-s-event-listitem__image",)),
                        attrs={"type": "button"})
        return m.el("button", f"{onde}/msg/anexo",
                    m.el("p", f"{onde}/msg/anexo/nome", t(a["nome"]), estaveis=("ui-attachment__filename",))
                    + m.el("p", f"{onde}/msg/anexo/tam", t(tamanho_curto(a["tamanho"], "B")), estaveis=("ui-attachment__filesize",))
                    + m.el("span", f"{onde}/msg/anexo/baixar", t("Baixar")),
                    attrs={"type": "button"}, estaveis=("msg-s-event-listitem__download-attachment-button",))

    def indicador_enviado(self, x, onde):
        """Medido (bolha): a mensagem enviada traz o indicador com o título «Enviado em <data> às <hora>»."""
        if x["de"] != "eu":
            return ""
        h = _hora(x["hora"])
        return self.m.el("span", f"{onde}/msg/enviado", "", attrs={
            "title": f"Enviado em {h.strftime('%d/%m/%Y')} às {h.strftime('%H:%M')}", "role": "img",
            "aria-label": "Enviado"}, estaveis=("msg-s-event-with-indicator__sending-indicator--sent",))

    # décima oitava medida: os dois campos de arquivo do formulário, sem rótulo; o primeiro só de imagem
    ACEITA_IMAGEM = "image/*"
    ACEITA_ARQUIVO = "image/*,.ai,.psd,.pdf,.doc,.docx,.ppt,.pptx,.pps,.ppsx,.xls,.xlsx,.txt,.eml,.mov,.mp4"

    def compositor(self, onde, rotulo="Escreva uma mensagem", nome=None):
        """Caixa de escrever, campos de anexo e botão Enviar. Devolve (html, caixa, botao, arquivo).

        Décima oitava medida (20/11/2026, na conversa, sem enviar): o formulário tem DOIS `input[type="file"]`, os
        dois com a classe `msg-form__attachment-upload-input hidden` e SEM `aria-label`; o primeiro aceita só
        `image/*`, o segundo `image/*,.ai,.psd,.pdf,…`. Os rótulos «Anexar imagem à conversa com <nome>» e «Anexar
        arquivo à conversa com <nome>» estão em BOTÕES. Posto o arquivo, em até 4 s aparece a prévia dentro do
        formulário (`div.msg-form__attachment-list` › `figure.msg-form__attachment-preview` com `h3` o nome, `span` o
        tamanho «192 b», `p` «Anexo» e um botão de tirar sem rótulo, `msg-attachment-preview__remove-attachment`), e o
        campo fica vazio; com o anexo posto e a caixa vazia o «Enviar» fica ligado; tirar a prévia desliga. O roteiro
        da página (pagina.js) faz tudo isso. Supostos: os botões nesta página (medidos na bolha), um anexo por vez
        (o segundo troca o primeiro), o campo errado (arquivo que o campo não aceita) ignorado e esvaziado, e o tempo
        da prévia (`atraso_previa_ms`)."""
        m = self.m
        caixa, botao, arquivo, arquivo2, previa = (f"{onde}/caixa", f"{onde}/enviar", f"{onde}/arquivo", f"{onde}/arquivo2",
                                                   f"{onde}/previas")
        com = f" à conversa com {nome}" if nome else ""
        html = m.el("form", f"{onde}/form", m.bloco(
            f"{onde}/form/miolo",
            # itens 86 e 87 (só teste): na versão mudada do campo de escrever, a caixa é `textarea[data-papel="escrever"]`
            (m.el("textarea", caixa, ident=caixa, attrs={"data-papel": "escrever", "name": "corpo"})
             if "conversa.escrever" in (self.opcoes.get("campos_mudados") or []) else
             m.el("div", caixa, ident=caixa, attrs={"role": "textbox", "aria-label": rotulo,
                                                    "aria-multiline": "true", "contenteditable": "true"},
                  estaveis=("msg-form__contenteditable",)))
            + m.el("div", previa, "", ident=previa, estaveis=("msg-form__attachment-list",))
            + m.el("button", f"{onde}/anexar-imagem", t("▣"), attrs={"type": "button", "aria-label": "Anexar imagem" + com})
            + m.el("input", arquivo, ident=arquivo, attrs={"type": "file", "name": "imagem", "accept": self.ACEITA_IMAGEM,
                                                           "data-limite": LIMITE_ANEXO},
                   estaveis=("msg-form__attachment-upload-input", "hidden"))
            + m.el("button", f"{onde}/anexar-arquivo", t("📎"), attrs={"type": "button", "aria-label": "Anexar arquivo" + com})
            + m.el("input", arquivo2, ident=arquivo2, attrs={"type": "file", "name": "anexo", "accept": self.ACEITA_ARQUIVO,
                                                             "data-limite": LIMITE_ANEXO},
                   estaveis=("msg-form__attachment-upload-input", "hidden"))
            + m.el("button", botao, t("Enviar"), ident=botao, attrs={"type": "submit", "disabled": True},
                   estaveis=("msg-form__send-button",))))
        self.cfg.update({"arquivos": [m.ident(arquivo), m.ident(arquivo2)], "previas": m.ident(previa),
                         "atrasoPrevia": int(self.opcoes.get("atraso_previa_ms", 300) or 0)})
        return html, m.ident(caixa), m.ident(botao), m.ident(arquivo)

    # ---------- telas ----------
    def inicio(self):
        m = self.m
        self.no_feed = True
        corpo = m.el("section", "inicio", m.el("h1", "inicio/t", t("Início")),
                     m.el("p", "inicio/p", t("Feed fictício. Use a busca, a rede ou as mensagens.")))
        return self.casca("Início", corpo, topo_fixo=self.cartao_lateral())

    def cartao_lateral(self):
        """Trigésima primeira medida: o cartão lateral do feed (`aside` › `a` com `/in/` no endereço) traz o
        identificador da conta entrada, o mesmo do endereço final de /in/me/; dos 5 links com `/in/` do feed, 4 são da
        própria conta e 1 é `/in/me/add-edit/…`. Onde mora cada um dos 4 e o fim do endereço de cada um: suposto. A
        extensão NÃO lê a conta daqui (a regra é o endereço final do próprio perfil); o cartão serve à segunda fonte."""
        m = self.m
        k = "/in/" + quote(self.e.eu["conta"], safe="") + "/"
        nome = self.e.eu["nome"]
        return m.el("aside", "inicio/cartao", m.bloco("inicio/cartao/miolo",
            m.el("a", "inicio/cartao/foto", t("Foto do perfil"), attrs={"href": k, "aria-label": "Foto de " + nome})
            + m.el("a", "inicio/cartao/nome", t(nome), attrs={"href": k})
            + m.el("a", "inicio/cartao/experiencia", t("Experiência"), attrs={"href": k + "details/experience/"})
            + m.el("a", "inicio/cartao/atividade", t("Atividade"), attrs={"href": k + "recent-activity/all/"})
            + m.el("a", "inicio/cartao/secao", t("Adicionar seção ao perfil"), attrs={"href": "/in/me/add-edit/forms/next-action/"})))

    def proprio_perfil(self):
        """O perfil da própria conta, ao fim de /in/me/ (trigésima primeira medida: só o endereço final foi medido; o
        conteúdo desta página é suposto e nenhuma leitura depende dele)."""
        m = self.m
        corpo = m.el("section", "proprio", m.el("h1", "proprio/nome", t(self.e.eu["nome"])),
                     m.el("p", "proprio/p", t("Seu perfil fictício.")),
                     m.el("a", "proprio/secao", t("Adicionar seção ao perfil"), attrs={"href": "/in/me/add-edit/forms/next-action/"}))
        return self.casca(self.e.eu["nome"], corpo)

    def proprio_perfil_a_caminho(self, destino, atraso_ms):
        """Opção «pagina» (suposta): /in/me/ carrega e só depois troca de endereço para o perfil da conta."""
        m = self.m
        script = ("<script>setTimeout(function(){location.replace(%s);}, %d);</script>"
                  % (json.dumps(destino).replace("</", "<\\/"), int(atraso_ms)))
        corpo = m.el("section", "proprio", m.el("p", "proprio/carregando", t("Carregando o seu perfil…"))) + script
        return self.casca("Perfil", corpo)

    def sem_conta(self):
        """Controle NÃO medido, opção «fica»: sem conta entrada, /in/me/ mostra a chamada para entrar e o endereço não
        muda. A página não tem campo nenhum (nada aqui pede ou recebe senha)."""
        m = self.m
        corpo = m.el("section", "sem-conta", m.el("h1", "sem-conta/t", t("Entre para ver o seu perfil")),
                     m.el("p", "sem-conta/p", t("Nenhuma conta entrada neste LinkedIn de mentira.")))
        return self.casca("Entre", corpo)

    def entrada(self):
        """Controle NÃO medido, opção «entrada»: a página de entrada a que /in/me/ leva sem conta entrada. Sem campo
        nenhum (nada aqui pede ou recebe senha)."""
        m = self.m
        corpo = m.el("section", "entrada", m.el("h1", "entrada/t", t("Entre no LinkedIn de mentira")),
                     m.el("p", "entrada/p", t("Página de entrada fictícia: nenhum campo.")))
        return self.casca("Entrar", corpo, titulo_pagina="Entrar | LinkedIn de mentira")

    def busca(self, termo):
        m = self.m
        termo_n = (termo or "").strip().lower()
        achadas = [p for p in self.e.pessoas.values() if not p["empresa"] and
                   (not termo_n or termo_n in p["nome"].lower() or termo_n in p["titulo"].lower())]
        itens = []
        for p in achadas:
            onde = "busca/item"
            itens.append(m.el("li", onde, m.bloco(onde + "/miolo",
                m.el("a", onde + "/nome", t(p["nome"]), attrs={"href": perfil_href(p)})
                + self.grau(p, onde)
                + m.el("div", onde + "/titulo", t(p["titulo"]))
                + self.botao_pessoa(p, onde))))
        lista = m.el("ul", "busca/lista", "".join(itens), attrs={"role": "list"}) if itens else \
            m.el("p", "busca/vazio", t("Nenhum resultado encontrado"))
        corpo = m.el("section", "busca", m.el("h1", "busca/t", t("Resultados de pessoas")),
                     m.el("p", "busca/total", t(f"Aproximadamente {len(achadas)} resultados")), m.bloco("busca/l", lista))
        return self.casca(f"Pesquisa: {termo or ''}".strip(), corpo)

    def busca_primeiro_grau(self, termo):
        """/search/results/people/?keywords=<nome>&network=%5B%22F%22%5D (vigésima medida, 20/11/2026, na aba de
        trabalho da extensão, nunca mostrada, lida 7 s depois de abrir): só as conexões de 1º grau cujo nome casa com
        o termo; cada uma num cartão `main [role="listitem"]` com o link `/in/<chave>` e «• 1°»; nenhuma: o texto
        «Nenhum resultado» e nenhum cartão. Monta numa aba nunca mostrada (medido: é HTML do servidor). Supostos: o
        casamento do nome (pedaço do nome, sem diferença de maiúscula; com acento não medido), os homônimos (vários
        cartões; a chave decide) e o resto do cartão (cargo, botão de mensagem)."""
        m = self.m
        termo_n = (termo or "").strip().lower()
        achadas = [p for p in self.e.conexoes_ordenadas() if termo_n and termo_n in p["nome"].lower()]
        cartoes = []
        for p in achadas:
            onde = "busca1/cartao"
            cartoes.append(m.el("div", onde, m.bloco(onde + "/miolo",
                m.el("a", onde + "/foto", m.el("img", onde + "/foto/img", attrs={"alt": ""}), attrs={"href": perfil_href(p)})
                + m.el("a", onde + "/nome", m.el("span", onde + "/nome/t", t(p["nome"])), attrs={"href": perfil_href(p)})
                + m.el("span", onde + "/grau", t("• 1°"))
                + m.el("div", onde + "/titulo", t(p["titulo"]))
                + self.link_mensagem(p, onde + "/mensagem")), attrs={"role": "listitem"}))
        lista = m.el("div", "busca1/lista", "".join(cartoes), attrs={"role": "list"}) if cartoes else \
            m.el("h2", "busca1/vazio", t("Nenhum resultado"))
        corpo = m.el("section", "busca1", m.el("h1", "busca1/t", t("Pessoas")), m.bloco("busca1/l", lista))
        return self.casca(f"Pesquisa: {termo or ''}".strip(), corpo)

    def preguica(self, nome, html):
        """Parte do perfil que só monta quando a página fica à vista (décima quinta medida, `carga_do_perfil`
        «topo-e-atividades»): fica num <template> e o roteiro da página a põe no lugar. O lugar vazio que fica
        no documento é suposto (a forma do que a página de verdade mostra no lugar não foi medida)."""
        m = self.m
        alvo, modelo = m.ident(nome + "/alvo"), m.ident(nome + "/modelo")
        self.cfg.setdefault("perfilPreguica", []).append([alvo, modelo])
        return (f'<div id="{alvo}" class="{m.classe(nome + "/alvo")}" style="display:contents"></div>'
                f'<template id="{modelo}">{html}</template>')

    def linhas_do_topo(self, p):
        """As folhas do cartão do topo, na ordem da décima sexta medida (19/11 e 20/11/2026): depois do nome, DOIS
        textos de grau, «· 1º» e «• <grau>», um deles que não aparece na tela; o cargo; a empresa como link; o
        local; um ponto («·»); «Dados de contato». Depois (décima quinta medida): escola, seguidores, conexões.
        Medido: a ordem, os dois textos de grau no perfil de quem aceitou e no de quem não aceitou (a 0.8.0 leu
        cargo «• 2º» e local «·» nos dois). Suposto: QUAL dos dois textos de grau não aparece (a leitura travou
        antes de medir) — aqui aparece o grau verdadeiro e o outro fica escondido pela forma de texto só para
        leitor de tela (`ESCONDIDO`); a forma de cada folha. Opção `grau_no_topo` «os-dois-a-vista» (só teste):
        os dois aparecem e não dá para saber qual vale."""
        m = self.m
        g = p["grau"]
        um, outro = "· 1º", "• " + (rotulo_grau(g) if g != 1 else "2º")
        dois_a_vista = self.opcoes.get("grau_no_topo") == "os-dois-a-vista"
        esc = {} if dois_a_vista else {"style": ESCONDIDO}
        linhas = [m.el("span", "perfil/grau", t(um), attrs=({} if g == 1 else esc)),
                  m.el("span", "perfil/grau2", t(outro), attrs=(esc if g == 1 else {}))]
        if g == 1 and self.opcoes.get("perfil_de_conexao") == "mensagem-e-mais" and not dois_a_vista:
            # medida de 24/11/2026: na primeira seção, duas folhas <p> de grau, «· 1º» com caixa desenhada de 20 por 18 e
            # «• 2º» com caixa de 0 por 0 (o tamanho da caixa à vista aqui é o do texto: suposto o 20 por 18 exato)
            linhas = [m.el("p", "perfil/grau", t(um), attrs={"style": "display:inline-block;margin:0"}),
                      m.el("p", "perfil/grau2", t(outro), attrs={"style": "display:block;width:0;height:0;overflow:hidden;margin:0;padding:0"})]
        if p["titulo"]:
            mud = self.opcoes.get("campos_mudados") or []
            if "perfil.cargo" in mud or f"perfil.cargo@{p['id']}" in mud:
                linhas.append(m.el("span", "perfil/titulo2", t(p["titulo"]), attrs={"data-papel": "cargo-do-dono", "data-n": "2"}))
            else:
                linhas.append(m.el("div", "perfil/titulo", t(p["titulo"])))
        if p.get("organizacao"):
            linhas.append(m.el("a", "perfil/organizacao", t(p["organizacao"]),
                               attrs={"href": f"/company/{quote(fazer_slug(p['organizacao']))}/"}))
        if p.get("local"):
            linhas.append(m.el("span", "perfil/local", t(p["local"])))
        linhas.append(m.el("span", "perfil/ponto", t("·")))
        linhas.append(m.el("a", "perfil/contato", t("Dados de contato"),
                           attrs={"href": perfil_href(p, "overlay/contact-info/")}))
        if p.get("escola"):
            linhas.append(m.el("span", "perfil/escola", t(p["escola"])))
        linhas.append(m.el("span", "perfil/seguidores", t(f"{p.get('seguidores', 0)} seguidores")))
        linhas.append(m.el("span", "perfil/conexoes", t(f"{p.get('conexoes', 0)} conexões")))
        return "".join(m.bloco(f"perfil/linha{i}", x) for i, x in enumerate(linhas))

    def perfil(self, p):
        """O perfil novo (décima quinta medida, 19/11/2026): NÃO há título de primeiro nível; o nome está num
        título de segundo nível dentro da PRIMEIRA seção de main e no título da página («<nome> | LinkedIn»);
        a primeira seção traz as linhas do topo (`linhas_do_topo`) e os controles do dono (o link de mensagem
        quando é conexão; o de convidar ou o de «Pendente» quando não é). Antes da primeira seção, no documento,
        as sugestões com o próprio título de segundo nível («Mais perfis para você»: suposto) — quem toma o
        primeiro título de segundo nível de main pega o nome errado. Com `carga_do_perfil` «topo-e-atividades»
        (medido com a aba escondida) só o cartão do topo e «Atividades» carregam; o resto espera a página à vista.
        `falha` «perfil-titulo-diferente» (só teste): o título da página é de outra pessoa (o título velho de uma
        página que trocou de perfil sem recarregar: suposto)."""
        m = self.m
        # medido: «havia 10 links “Enviar mensagem” na página (o do topo e os de cartões); o primeiro dentro
        # de main com o texto “Enviar mensagem” é o do perfil». Aqui: um no topo fixo (fora de main), o do
        # perfil (na primeira seção) e um por cartão de outra pessoa de 1º grau (até 3) depois do perfil.
        fixo = ""
        if p["grau"] == 1:
            fixo = m.el("div", "perfil/fixo", m.el("span", "perfil/fixo/nome", t(p["nome"]))
                        + self.link_mensagem(p, "perfil/fixo/mensagem"))
        # décima sexta medida (perfil de quem NÃO aceitou, aba escondida): nem o link de convidar nem o de
        # «Pendente» apareceram (às 19:26, com a janela à vista, o «Pendente» estava lá); com `carga_do_perfil`
        # «topo-e-atividades» eles esperam a página à vista. E havia link de mensagem com `recipient` na primeira
        # seção MESMO sem conexão: a conta medida (com Sales Navigator) escreve a quem não é conexão — opção
        # `mensagem_a_quem_nao_e_conexao` (padrão desligada: o que a conta grátis mostra é suposto).
        controles = self.controle_do_dono(p)
        if p["grau"] != 1 and self.opcoes.get("carga_do_perfil") == "topo-e-atividades":
            controles = self.preguica("perfil/controles", controles)
        if p["grau"] != 1 and self.opcoes.get("mensagem_a_quem_nao_e_conexao"):
            controles = self.link_mensagem(p, "perfil/mensagem-sem-conexao") + controles
        mudados = self.opcoes.get("campos_mudados") or []
        # itens 86 e 87 (junção 5): a «versão mudada» da página, em que o campo troca de rótulo e de lugar, e a página
        # traz nas sugestões o mesmo campo de outra pessoa (só teste; a página de verdade não foi medida mudando)
        nome_el = (m.el("p", "perfil/nome2", t(p["nome"]), attrs={"data-papel": "nome-do-dono"}) if "perfil.nome" in mudados
                   else m.el("h2", "perfil/nome", t(p["nome"])))
        topo = m.el("section", "perfil/topo", m.bloco("perfil/topo/miolo",
            nome_el + self.linhas_do_topo(p) + controles))
        if "perfil.nome" in mudados or "perfil.cargo" in mudados or f"perfil.cargo@{p['id']}" in mudados:
            outra = next((x for x in self.e.pessoas.values() if x["id"] != p["id"] and x["id"] == "carla-modelo"), None) \
                or next((x for x in self.e.pessoas.values() if x["id"] != p["id"]), None)
            if outra:
                topo += m.el("aside", "perfil/sug-mudada",
                             m.el("a", "perfil/sug-mudada/a", m.el("p", "perfil/sug-mudada/nome", t(outra["nome"]), attrs={"data-papel": "nome-sugestao"}),
                                  attrs={"href": perfil_href(outra)})
                             + m.el("span", "perfil/sug-mudada/cargo", t(outra.get("titulo") or "Cargo de outra pessoa"), attrs={"data-papel": "cargo-sugestao", "data-n": "1"}))

        def secao(nome, titulo, conteudo):
            return m.el("section", f"perfil/{nome}", m.el("h2", f"perfil/{nome}/t", t(titulo)),
                        m.bloco(f"perfil/{nome}/miolo", conteudo))

        def lista(nome, itens):
            return m.el("ul", f"perfil/{nome}/lista",
                        "".join(m.el("li", f"perfil/{nome}/item", t(x)) for x in itens), attrs={"role": "list"})

        meio = []
        if p["destaques"]:
            meio.append(secao("destaques", "Destaques", lista("destaques", p["destaques"])))
        if p["sobre"]:
            meio.append(secao("sobre", "Sobre", m.el("div", "perfil/sobre/texto", t(p["sobre"]),
                                                      attrs={"data-testid": "expandable-text-box"})))
        if p["servicos"]:
            meio.append(secao("servicos", "Serviços", lista("servicos", p["servicos"])))
        pubs = "".join(m.el("li", "perfil/pub", m.el("article", "perfil/pub/art",
                       m.el("p", "perfil/pub/texto", t(x["texto"])),
                       m.el("time", "perfil/pub/hora", t(rotulo_dia(_hora(x["hora"]).date(), self.e.agora().date())),
                            attrs={"datetime": x["hora"]}))) for x in p["publicacoes"])
        # décima quinta medida: «Atividades» carregou com a aba escondida (o nome é medido; o conteúdo, suposto)
        atividade = secao("atividade", "Atividades",
                          m.el("ul", "perfil/pubs", pubs, attrs={"role": "list"}) if pubs
                          else m.el("p", "perfil/semPub", t("Nenhuma publicação recente")))
        lado = ""
        outras = [x for x in self.e.pessoas.values() if x["grau"] == 1 and x["id"] != p["id"] and not x["empresa"]][:3]
        if outras:
            cartoes = "".join(m.el("li", "perfil/cartao", m.el("span", "perfil/cartao/nome", t(x["nome"]))
                                   + self.link_mensagem(x, "perfil/cartao/mensagem")) for x in outras)
            lado = m.el("aside", "perfil/lado", m.el("h2", "perfil/lado/t", t("Pessoas que talvez você conheça")),
                        m.el("ul", "perfil/lado/ul", cartoes, attrs={"role": "list"}))
        preguicoso = self.opcoes.get("carga_do_perfil") == "topo-e-atividades"
        meio_html = "".join(meio)
        if preguicoso:
            meio_html = self.preguica("perfil/meio", meio_html) if meio_html else ""
            lado = self.preguica("perfil/lado-p", lado) if lado else ""
        partes = [self.sugestoes_de_convite(p), topo, meio_html, atividade, lado]
        coluna = m.el("div", "perfil/coluna", "".join(partes), attrs={"data-testid": "lazy-column",
                                                                       "style": "display:flex;flex-direction:column"})
        self.cfg["limiteNota"] = self.e.limite_nota
        nome_titulo = p["nome"]
        if self.cfg.get("falha") == "perfil-titulo-diferente":
            outra = next((x for x in self.e.pessoas.values() if x["id"] != p["id"] and not x["empresa"]), None)
            nome_titulo = outra["nome"] if outra else "Outra Pessoa Ficticia"
        return self.casca(p["nome"], coluna, topo_fixo=fixo, titulo_pagina=f"{nome_titulo} | LinkedIn")

    def lista_medida(self, ativa=None):
        """A lista de conversas como a página da conversa e a «mensagem nova» a mostram (quinta medida): no
        documento principal; cada item é um <li> SEM link e sem identificador da conversa (só id, class e
        tabindex); hora, trecho «<primeiro nome>: <texto>», marca «Conversa ativa» e contador de não lida.
        Devolve o HTML do <ul>; o roteiro da página liga cada item à conversa por `itens` (só a mentira sabe)."""
        m = self.m
        hoje = self.e.agora().date()
        itens, mapa = [], {}
        for c in self.e.conversas_ordenadas():
            p = self.e.pessoas[c["pessoa"]]
            ult = c["mensagens"][-1] if c["mensagens"] else None
            quem = ("Você" if ult and ult["de"] == "eu" else p["primeiro"]) if ult else ""
            h = _hora(ult["hora"]) if ult else None
            quando = (h.strftime("%H:%M") if h.date() == hoje else rotulo_dia(h.date(), hoje)) if h else ""
            nao_lida = c["nao_lida"] and c["id"] != ativa
            extra = ""
            trecho = f"{quem}: {ult['texto']}" if ult else ""
            if ult and ult["de"] == "eu" and e_imagem(ult.get("anexo")):
                # medida de 24/11/2026 (TELAS.md 6p): a última é nossa com imagem, com ou sem texto; o trecho de quando a
                # outra pessoa manda anexo e o de arquivo que não é imagem não foram medidos e ficam como antes
                trecho = AVISO_DE_ANEXO
            if c["patrocinada"]:
                # oitava medida: o item promovido traz o trecho começando por «Em destaque •»; o selo
                # «Patrocinado» que a 0.5.0 procurava não apareceu (não medido)
                trecho = f"Em destaque • {ult['texto']}" if ult else "Em destaque •"
            if c["id"] == ativa:
                extra += m.el("span", "lmed/ativa", t("Conversa ativa"), estaveis=("msg-conversation-listitem__active-text",))
            if nao_lida:
                extra += m.el("span", "lmed/naolida",
                              m.el("span", "lmed/naolida/n", t("1"), estaveis=("notification-badge--show",))
                              + m.el("span", "lmed/naolida/t", t("1 nova notificação"), attrs={"style": ESCONDIDO}),
                              estaveis=("msg-conversation-card__unread-count",))
            ident = f"lmed/item/{c['id']}"
            mapa[m.ident(ident)] = c["id"]
            itens.append(m.el("li", "lmed/item", m.bloco("lmed/miolo",
                m.el("h3", "lmed/nome", t(p["nome"]), estaveis=("msg-conversation-card__participant-names",))
                + m.el("time", "lmed/hora", t(quando), estaveis=("msg-conversation-listitem__time-stamp",))
                + m.el("p", "lmed/trecho", t(trecho),
                       estaveis=("msg-conversation-card__message-snippet",))
                + extra), ident=ident, attrs={"tabindex": "0"}, estaveis=("msg-conversation-listitem",)))
        self.cfg["itens"] = mapa
        self.cfg["listaAtiva"] = ativa
        ul = "lmed/ul"
        if self.cfg.get("falha") == "lista-sumida":
            # defeito de propósito (só teste): a lista não aparece na página (a extensão tem de dizer
            # «não achei», nunca devolver lista vazia)
            return m.el("div", "lmed/carregando", t("Carregando…"))
        self.cfg["listaUl"] = m.ident(ul)
        return m.el("ul", ul, "".join(itens), ident=ul, estaveis=("msg-conversations-container__conversations-list",))

    def mensagens(self, conversa=None):
        """Sem conversa: a raiz /messaging/. O servidor entrega a lista antiga (com links), que o leitor do
        ensaio do motor lê sem roteiro; no navegador o roteiro abre sozinho a conversa mais recente e ela fica
        lida (quinta medida). Com conversa: a página /messaging/thread/<id>/, tudo no documento principal,
        sem raiz separada e sem esperar a aba ser mostrada (quinta medida)."""
        if conversa is not None:
            return self.pagina_conversa(conversa)
        m = self.m
        hoje = self.e.agora().date()
        itens = []
        for c in self.e.conversas_ordenadas():
            p = self.e.pessoas[c["pessoa"]]
            ult = c["mensagens"][-1] if c["mensagens"] else None
            quem = ("Você" if ult and ult["de"] == "eu" else p["primeiro"]) if ult else ""
            h = _hora(ult["hora"]) if ult else None
            quando = (h.strftime("%H:%M") if h.date() == hoje else rotulo_dia(h.date(), hoje)) if h else ""
            extra = ""
            if c["patrocinada"]:
                extra += m.el("span", "lista/patro", t("Patrocinado"))
            if c["nao_lida"]:
                extra += m.el("span", "lista/naolida", m.el("span", "lista/ponto", t("●"),
                                                             attrs={"aria-hidden": "true"}),
                              m.el("span", "lista/naolida/t", t("Não lida"), attrs={"style": ESCONDIDO}))
            peso = "font-weight:bold" if c["nao_lida"] else None
            link = m.el("a", "lista/link", m.bloco("lista/link/miolo",
                m.el("h3", "lista/nome", t(p["nome"]), attrs={"style": peso})
                + m.el("time", "lista/hora", t(quando), attrs={"datetime": ult["hora"] if ult else None})
                + m.el("p", "lista/trecho", t(f"{quem}: {ult['texto']}" if ult else ""))
                + extra), attrs={"href": f"/messaging/thread/{c['id']}/"})
            itens.append(m.el("li", "lista/item", link))
        lista = m.el("div", "lista", m.el("h2", "lista/t", t("Mensagens")),
                     m.bloco("lista/miolo", m.el("ul", "lista/ul", "".join(itens),
                                                 attrs={"role": "list", "aria-label": "Lista de conversas"})),
                     attrs={"style": "order:1"})
        painel = m.el("div", "conversa/vazia", t("Escolha uma conversa"), attrs={"style": "order:2"})
        blocos = [m.bloco("mensagens/lista", lista), m.bloco("mensagens/painel", painel)]
        if m.trocar("mensagens/ordem"):
            blocos.reverse()
        miolo = "".join(blocos)
        # medido: a raiz abre sozinha a conversa mais recente (e a marca como lida)
        recentes = self.e.conversas_ordenadas()
        if recentes:
            self.cfg["raizAbre"] = recentes[0]["id"]
        if self.so_visivel or self.carga == "depois-de-mostrada":
            alvo, modelo = m.ident("mensagens/alvo"), m.ident("mensagens/modelo")
            self.cfg.update({"montarAlvo": alvo, "montarModelo": modelo,
                             "montarQuando": "a-vista" if self.so_visivel else "depois-de-mostrada"})
            miolo = (f'<div id="{alvo}" class="{m.classe("mensagens/alvo")}" style="display:flex;flex-direction:column"></div>'
                     f'<template id="{modelo}">{miolo}</template>')
        return self.casca("Mensagens", m.el("section", "mensagens", miolo))

    def _cabeca_conversa(self, p):
        """Título da conversa (medido: .msg-entity-lockup__entity-title) e o link `a.msg-thread__link-to-profile`
        para o perfil do participante na forma /in/<identificador interno>/, o mesmo do `recipient` do link
        «Enviar mensagem» do perfil (sétima medida). Que o título fica DENTRO do link é suposto."""
        m = self.m
        fsd = p["urn"].rsplit(":", 1)[-1]
        return m.el("a", "conversa/perfil",
                    m.el("h2", "conversa/nome", t(p["nome"]), estaveis=("msg-entity-lockup__entity-title",)),
                    attrs={"href": f"/in/{fsd}/"}, estaveis=("msg-thread__link-to-profile",))

    def pagina_conversa(self, c):
        m = self.m
        p = self.e.pessoas[c["pessoa"]]
        lista = m.el("div", "lista", m.el("h2", "lista/t", t("Mensagens")),
                     m.bloco("lista/miolo", self.lista_medida(ativa=c["id"])), attrs={"style": "order:1"})
        topo = self._cabeca_conversa(p)
        if c["patrocinada"]:
            fim = m.el("div", "conversa/patro", m.el("p", "conversa/patro/t", t("Patrocinado")),
                       m.el("a", "conversa/patro/cta", t("Saiba mais"), attrs={"href": "/feed/"}))
        else:
            fim, caixa, botao, arquivo = self.compositor("conversa", nome=p["nome"])
            self.cfg.update({"conversa": c["id"], "caixa": caixa, "enviar": botao, "arquivo": arquivo})
            naolida = "conversa/naolida"
            topo += m.el("button", naolida, t("Marcar como não lida"), ident=naolida,
                         attrs={"type": "button", "aria-label": "Marcar como não lida"})
            self.cfg["marcarNaoLida"] = m.ident(naolida)
        painel = m.el("div", "conversa", topo, m.bloco("conversa/miolo", self.mensagens_html(c, "conversa")),
                      fim, attrs={"style": "order:2"})
        # oitava medida: a página mostra as mensagens da conversa aos poucos (1 de 7 em 0,1 s, as 7 em 5 s)
        self.cfg["aosPoucosMs"] = int(self.opcoes.get("atraso_mensagens_ms", 250) or 0)
        blocos = [m.bloco("mensagens/lista", lista), m.bloco("mensagens/painel", painel)]
        if m.trocar("mensagens/ordem"):
            blocos.reverse()
        miolo = "".join(blocos)
        if self.so_visivel:
            # chave antiga (versão 1, hipótese da parte 1, desligada por padrão): monta só à vista
            alvo, modelo = m.ident("mensagens/alvo"), m.ident("mensagens/modelo")
            self.cfg.update({"montarAlvo": alvo, "montarModelo": modelo, "montarQuando": "a-vista"})
            miolo = (f'<div id="{alvo}" class="{m.classe("mensagens/alvo")}" style="display:flex;flex-direction:column"></div>'
                     f'<template id="{modelo}">{miolo}</template>')
        # medido: a página da conversa carrega tudo no documento principal, sem #interop-outlet
        return self.casca(f"Mensagens: {p['nome']}", m.el("section", "mensagens", miolo), outlet=False)

    def nova_mensagem(self, p):
        """/messaging/thread/new/ (sexta medida, aba à vista): a lista sem nenhuma conversa aberta, o campo
        de destinatário e a caixa; as não lidas ficam como estavam. Com ?recipient=…: o destinatário já posto
        (suposto). Em segundo plano não está medida: `carga_mensagem_nova` «sempre» (suposto, padrão) ou
        «a-vista» (só monta depois que esta página ficou à vista)."""
        m = self.m
        form, caixa, botao, arquivo = self.compositor("nova", nome=p["nome"] if p else None)
        self.cfg.update({"caixa": caixa, "enviar": botao, "arquivo": arquivo})
        if p:
            self.cfg.update({"nova": p["id"], "novaNome": p["nome"]})
            para = m.el("div", "nova/para", m.el("span", "nova/pill", t(p["nome"]), estaveis=("artdeco-pill__text",)))
        else:
            para = m.el("input", "nova/busca", attrs={"type": "text", "aria-label": "Digite um nome ou vários nomes"})
        topo = m.el("h2", "nova/t", t("Nova mensagem"))
        alvo_msgs = "nova/msgs"
        self.cfg["novaMsgs"] = m.ident(alvo_msgs)
        compor = m.el("div", "nova", topo, para,
                      m.el("ul", alvo_msgs, "", ident=alvo_msgs, attrs={"role": "list"}), form,
                      attrs={"style": "order:2"})
        lista = m.el("div", "lista", m.el("h2", "lista/t", t("Mensagens")),
                     m.bloco("lista/miolo", self.lista_medida(ativa=None)), attrs={"style": "order:1"})
        blocos = [m.bloco("mensagens/lista", lista), m.bloco("mensagens/painel", compor)]
        if m.trocar("mensagens/ordem"):
            blocos.reverse()
        miolo = "".join(blocos)
        if self.carga_nova == "a-vista":
            alvo, modelo = m.ident("mensagens/alvo"), m.ident("mensagens/modelo")
            self.cfg.update({"montarAlvo": alvo, "montarModelo": modelo, "montarQuando": "a-vista"})
            miolo = (f'<div id="{alvo}" class="{m.classe("mensagens/alvo")}" style="display:flex;flex-direction:column"></div>'
                     f'<template id="{modelo}">{miolo}</template>')
        return self.casca("Mensagens", m.el("section", "mensagens", miolo))

    def compor(self, p):
        """/messaging/compose/?profileUrn=…&recipient=… (décima quinta medida, janela à vista ao abrir): uma
        página inteira, sem trocar de endereço, com os títulos «Lista de conversas» e «Mensagem nova», a lista de
        conversas, a área «Inserir destinatários da mensagem» com UMA pílula (`button.artdeco-pill` com
        `span.artdeco-pill__text` = o nome) e a linha «Conexão de 1º grau», a caixa («Escreva uma mensagem») e o
        botão desligado. Depois do envio o endereço passa a /messaging/thread/<id>/ SEM recarregar e o título
        da conversa vira o nome (pagina.js). Supostos: a área como `section` com esse rótulo, a forma da linha do
        grau e a página montar numa aba nunca mostrada (`carga_mensagem_nova`, como a «mensagem nova»).
        `falha` (só teste): «compose-pilula-de-outra-pessoa» (a pílula, e o envio, são de outra pessoa) e
        «compose-duas-pilulas» (duas pílulas)."""
        m = self.m
        falha = self.cfg.get("falha")
        outra = next((x for x in self.e.pessoas.values() if x["id"] != p["id"] and x["grau"] == 1 and not x["empresa"]), None)
        dest, pilulas = p, [p]
        if falha == "compose-pilula-de-outra-pessoa" and outra:
            dest, pilulas = outra, [outra]
        elif falha == "compose-duas-pilulas" and outra:
            pilulas = [p, outra]
        form, caixa, botao, arquivo = self.compositor("nova", nome=dest["nome"])
        titulo = "compor/titulo"
        self.cfg.update({"caixa": caixa, "enviar": botao, "arquivo": arquivo, "nova": dest["id"], "novaNome": dest["nome"],
                         "novaTitulo": m.ident(titulo)})
        pils = "".join(m.el("button", "compor/pilula", m.el("span", "compor/pilula/t", t(x["nome"]), estaveis=("artdeco-pill__text",)),
                            attrs={"type": "button"}, estaveis=("artdeco-pill",)) for x in pilulas)
        para = m.el("section", "compor/para", m.bloco("compor/para/miolo",
                    pils + m.el("span", "compor/para/grau", t(f"Conexão de {rotulo_grau(dest['grau'])} grau"))),
                    attrs={"aria-label": "Inserir destinatários da mensagem"})
        alvo_msgs = "nova/msgs"
        self.cfg["novaMsgs"] = m.ident(alvo_msgs)
        painel = m.el("div", "compor", m.el("h2", "compor/t", t("Mensagem nova"), ident=titulo), para,
                      m.el("ul", alvo_msgs, "", ident=alvo_msgs, attrs={"role": "list"}), form, attrs={"style": "order:2"})
        lista = m.el("div", "compor/lista", m.el("h2", "compor/lista/t", t("Lista de conversas")),
                     m.bloco("compor/lista/miolo", self.lista_medida(ativa=None)), attrs={"style": "order:1"})
        blocos = [m.bloco("mensagens/lista", lista), m.bloco("mensagens/painel", painel)]
        if m.trocar("mensagens/ordem"):
            blocos.reverse()
        miolo = "".join(blocos)
        if self.carga_nova == "a-vista":
            alvo, modelo = m.ident("mensagens/alvo"), m.ident("mensagens/modelo")
            self.cfg.update({"montarAlvo": alvo, "montarModelo": modelo, "montarQuando": "a-vista"})
            miolo = (f'<div id="{alvo}" class="{m.classe("mensagens/alvo")}" style="display:flex;flex-direction:column"></div>'
                     f'<template id="{modelo}">{miolo}</template>')
        return self.casca("Mensagens", m.el("section", "mensagens", miolo), titulo_pagina="Mensagens | LinkedIn")

    def tempo_desde(self, iso):
        """«há <tempo>» (o formato além de «Enviados há <tempo>» é suposto)."""
        s = max(0, int((self.e.agora() - _hora(iso)).total_seconds()))
        for divisor, um, varios in ((30 * 86400, "mês", "meses"), (7 * 86400, "semana", "semanas"), (86400, "dia", "dias"),
                                    (3600, "hora", "horas"), (60, "minuto", "minutos"), (1, "segundo", "segundos")):
            if s >= divisor or divisor == 1:
                n = max(1, s // divisor)
                return f"há {n} {um if n == 1 else varios}"

    def convites_enviados(self):
        """/mynetwork/invitation-manager/sent/ (décima terceira medida, 19/11/2026, com a aba escondida): título
        «Gerenciar convites», abas «Recebidos» e «Enviados», contador «Pessoas N»; cada convite é um
        `div[role="listitem"]` dentro de `div[data-testid="lazy-column"]`, SEM `ul` nem `li`, com o link do perfil
        `a[href*="/in/<endereço>/"]`, o nome, o cargo, «Enviados há <tempo>», o controle «Retirar» (não é `button`)
        e, quando o convite foi com nota, o texto da nota logo abaixo. Supostos: a forma do controle «Retirar»
        (aqui um bloco de texto que se pode focar), o texto da página sem convite («Nenhum convite pendente»), a
        página mostrar todos os convites de uma vez (não medido com muitos) e o formato do tempo além de «há».
        Décima quinta medida: a extensão 0.7.0 leu o nome vazio, tomando o texto do primeiro link do perfil; aqui o
        primeiro link do item é o da foto, sem texto, e o nome vem num segundo link (a forma é suposta)."""
        m = self.m
        pend = [c for c in self.e.convites if c["status"] == "pendente"]
        pend.sort(key=lambda c: c["hora"], reverse=True)
        falha = self.cfg.get("falha")
        itens = []
        for c in pend[1:] if falha == "convites-incompletos" else pend:
            p = self.e.pessoas[c["pessoa"]]
            nota = m.el("div", "enviados/nota", t(c["nota"])) if c.get("nota") else ""
            itens.append(m.el("div", "enviados/item", m.bloco("enviados/miolo",
                m.el("a", "enviados/foto", m.el("img", "enviados/foto/img", attrs={"alt": ""}), attrs={"href": perfil_href(p)})
                + m.el("a", "enviados/link", m.el("span", "enviados/nome", t(p["nome"])), attrs={"href": perfil_href(p)})
                + m.el("div", "enviados/titulo", t(p["titulo"]))
                + m.el("div", "enviados/hora", t(f"Enviados {self.tempo_desde(c['hora'])}"))
                + self.link_retirar(p)
                + nota), attrs={"role": "listitem"}))
        abas = m.el("div", "enviados/abas",
                    m.el("a", "enviados/recebidos", t("Recebidos"), attrs={"href": "/mynetwork/invitation-manager/"}),
                    m.el("a", "enviados/enviados", t("Enviados"), attrs={"href": "/mynetwork/invitation-manager/sent/"}))
        contador = m.el("div", "enviados/contador", t(f"Pessoas {len(pend)}"))
        if falha == "convites-sumidos":
            # defeito de propósito (só teste): a coluna dos convites não aparece (a extensão diz «não achei»)
            coluna = m.el("div", "enviados/carregando", t("Carregando…"))
        elif itens:
            coluna = m.el("div", "enviados/coluna", "".join(itens), attrs={"data-testid": "lazy-column"})
        else:
            coluna = m.el("div", "enviados/coluna", m.el("p", "enviados/vazio", t("Nenhum convite pendente")),
                          attrs={"data-testid": "lazy-column"})
        corpo = m.el("section", "enviados", m.el("h1", "enviados/t", t("Gerenciar convites")), abas,
                     m.bloco("enviados/topo", contador), coluna)
        if itens:
            self.modal_retirar()
        return self.casca("Gerenciar convites", corpo)

    def link_retirar(self, p):
        """Vigésima terceira medida (20/11/2026): o controle «Retirar» de cada convite é um LINK (`a`), com `aria-label`
        «Retirar convite enviado a <nome>» e `href` da página inicial; o clique abre o modal sem navegar (pagina.js)."""
        lid = f"enviados/retirar/{p['id']}"
        self.cfg.setdefault("retirar", []).append([self.m.ident(lid), p["id"], p["nome"], p["primeiro"]])
        return self.m.el("a", "enviados/retirar", t("Retirar"), ident=lid,
                         attrs={"href": "/", "aria-label": f"Retirar convite enviado a {p['nome']}"})

    def modal_retirar(self):
        """O modal de confirmação da retirada (vigésima terceira medida, janela de 564×507): um `dialog` aberto no
        próprio documento (não na raiz separada), fundo atrás `rgba(0, 0, 0, 0.75)`; caixa branca, raio 8px, a sombra
        medida, sem borda, 320px de largura (máximo: a da janela); cabeçalho de 50px com recuo `12px 48px 12px 24px` e
        a linha de baixo, título «Retirar convite» (20px/25px, 600); «Fechar» no canto (32×32, raio 24px); o texto
        «Caso retire o convite agora, você não poderá reenviá-lo à mesma pessoa por até 3 semanas.» (12px/15px); os
        botões «Cancelar» (contorno) e «Retirar» (o ato, fundo azul) alinhados à direita. «Cancelar» fecha sem mudar a
        página; «Retirar» retira (vigésima quarta medida: o modal fecha, o contador desce um, o item sai sem recarregar e
        aparece o aviso «O convite enviado a <primeiro nome> foi retirado.»). Supostos: o modal em janela grande, a
        altura em janela maior que a medida, o efeito ao passar o mouse e o texto da lista vazia depois da última."""
        m = self.m
        self.avisos_na_tela()
        ids = {k: m.ident("retirar/" + k) for k in ("modal", "cancelar", "confirmar", "fechar")}
        self.cfg["modalRetirar"] = ids
        botao = ("height:32px;border-radius:24px;padding:4px 16px;font-size:16px;font-weight:600;cursor:pointer")
        cls = m.classe("retirar/modal")
        estilo = (f"<style>dialog.{cls}{{background:#fff;border-radius:8px;border:0;padding:0;width:320px;"
                  "max-width:100%;box-shadow:rgba(140,140,140,0.2) 0 0 1px 0,rgba(0,0,0,0.3) 0 4px 12px 0;"
                  "position:fixed;top:0;margin:0 auto}"
                  f"dialog.{cls}::backdrop{{background:rgba(0, 0, 0, 0.75)}}</style>")
        cabeca = m.el("header", "retirar/cabeca",
                      m.el("h2", "retirar/titulo", t("Retirar convite"), attrs={
                          "style": "font-size:20px;line-height:25px;font-weight:600;color:rgba(0,0,0,0.9);margin:0"})
                      + m.el("button", "retirar/fechar", t("×"), ident="retirar/fechar", attrs={
                          "type": "button", "aria-label": "Fechar", "style": "position:absolute;top:12px;right:12px;width:32px;"
                          "height:32px;border-radius:24px;padding:8px;color:rgba(0,0,0,0.75)"}),
                      attrs={"style": "height:50px;box-sizing:border-box;padding:12px 48px 12px 24px;"
                             "border-bottom:1px solid rgba(140,140,140,0.2);position:relative"})
        corpo = m.el("p", "retirar/texto", t("Caso retire o convite agora, você não poderá reenviá-lo à mesma pessoa por até 3 semanas."),
                     attrs={"style": "font-size:12px;line-height:15px;font-weight:400;color:rgba(0,0,0,0.9);padding:0 24px"})
        botoes = m.el("div", "retirar/botoes",
                      m.el("button", "retirar/cancelar", t("Cancelar"), ident="retirar/cancelar", attrs={
                          "type": "button", "style": botao + ";background:transparent;color:rgb(10,102,194);"
                          "border:0;box-shadow:inset 0 0 0 1px rgb(10,102,194)"})
                      + m.el("button", "retirar/confirmar", t("Retirar"), ident="retirar/confirmar", attrs={
                          "type": "button", "style": botao + ";background:rgb(10,102,194);color:#fff;border:0"}),
                      attrs={"style": "display:flex;justify-content:flex-end;gap:8px;padding:0 16px 16px 0"})
        self.modelos.append(estilo + f'<dialog id="{ids["modal"]}" class="{cls}" aria-labelledby="{m.ident("retirar/titulo-id")}">'
                            + cabeca.replace("<h2 ", f'<h2 id="{m.ident("retirar/titulo-id")}" ', 1) + corpo + botoes + "</dialog>")

    def bloco_conexao(self, p):
        """Um bloco da lista de conexões (décima sétima medida, 20/11/2026, aba escondida): um `div` com 3 links (a
        foto para `/in/<chave>/`, sem texto; o nome para o mesmo endereço, com texto; e o de mensagem) e as folhas,
        na ordem: `p` com o nome, `span` com o cargo, `p` «Conexão feita em <dia> de <mês por extenso> de <ano>» e
        `span` «Enviar mensagem». Supostos: o terceiro link ser o de mensagem (para /messaging/compose/, como o do
        perfil) com a folha «Enviar mensagem» dentro, o nome dentro do link do nome e o aninhamento de cada folha."""
        m = self.m
        fsd = p["urn"].rsplit(":", 1)[-1]
        msg = ("/messaging/compose/?profileUrn=" + quote(p["urn"], safe="") + f"&recipient={fsd}"
               "&screenContext=NON_SELF_PROFILE_VIEW&interop=msgOverlay")
        return m.el("div", "conexoes/bloco", m.bloco("conexoes/miolo",
            m.el("a", "conexoes/foto", m.el("img", "conexoes/foto/img", attrs={"alt": ""}), attrs={"href": perfil_href(p)})
            + m.el("a", "conexoes/link", m.el("p", "conexoes/nome", t(p["nome"])), attrs={"href": perfil_href(p)})
            + m.el("span", "conexoes/titulo", t(p["titulo"]))
            + m.el("p", "conexoes/quando", t(f"Conexão feita em {data_extenso(p['conectado_em'])}"))
            + m.el("a", "conexoes/mensagem", m.el("span", "conexoes/mensagem/t", t("Enviar mensagem")),
                   attrs={"href": msg, "aria-label": f"Enviar mensagem para {p['nome']}"})))

    def blocos_conexoes(self, gente):
        """Os filhos diretos da coluna, alternando o bloco da conexão e o separador (`div` sem link): medido."""
        sep = self.m.el("div", "conexoes/separador", "")
        return "".join(self.bloco_conexao(p) + sep for p in gente)

    def teto_conexoes(self, total):
        """Até onde a lista pode chegar pelo botão: «metade» (só teste) para na metade com o contador dizendo mais."""
        return (total + 1) // 2 if self.opcoes.get("carga_conexoes") == "metade" else total

    def conexoes(self):
        """/mynetwork/invite-connect/connections/ pela décima sétima medida (20/11/2026, janela própria, aba
        escondida): o contador é um `p` «<N> conexões» com ponto de milhar; a coluna é `main [data-testid=
        "lazy-column"]` SEM nenhum item com papel de item de lista; os filhos diretos da coluna alternam o bloco da
        conexão e um separador; 10 conexões na abertura; a ordem é da mais nova para a mais antiga (cada bloco traz
        a data); o resto vem só pelo botão «Carregar mais» (dentro de `main`, texto exato), 10 por clique, também com
        a aba escondida; rolar a janela não carrega nada (quem rola é `main#workspace`). Décima sexta medida: «Adicionados
        recentemente» e abrir a lista não é visita. Suposto: o que acontece no fim da lista (aqui o botão some quando
        todas apareceram; o fim não foi medido) e o tempo de cada clique (`atraso_conexoes_ms`, 600 ms; medido «menos
        de 3 s»). Opções (só teste): `carga_conexoes` «por-botao» (padrão, medido), «metade» (o botão some na metade e o
        contador diz mais) ou «botao-para» (o botão fica, mas a partir do segundo clique nada mais chega); `falha`
        «conexoes-sumidas» (a coluna não aparece)."""
        m = self.m
        gente = self.e.conexoes_ordenadas()
        total = len(gente)
        primeiras = gente[:min(CONEXOES_POR_CARGA, self.teto_conexoes(total))]
        self.cfg["conexoes"] = {"carga": self.opcoes.get("carga_conexoes", "por-botao"),
                                "atraso": int(self.opcoes.get("atraso_conexoes_ms", 600) or 0),
                                "coluna": m.ident("conexoes/coluna"), "botao": m.ident("conexoes/mais")}
        contador = m.el("p", "conexoes/contador", t(f"{milhar(total)} {'conexão' if total == 1 else 'conexões'}"))
        ordem = m.el("div", "conexoes/ordem", m.el("span", "conexoes/ordem/r", t("Classificar por:"))
                     + m.el("button", "conexoes/ordem/b", t("Adicionados recentemente"), attrs={"type": "button"}))
        if self.cfg.get("falha") == "conexoes-sumidas":
            coluna = m.el("div", "conexoes/carregando", t("Carregando…"))
            mais = ""
        else:
            coluna = m.el("div", "conexoes/coluna", self.blocos_conexoes(primeiras), ident="conexoes/coluna",
                          attrs={"data-testid": "lazy-column"})
            mais = ""
            if len(primeiras) < total:
                # vigésima medida: numa aba NUNCA mostrada o botão «Carregar mais» não existe (só as 10 primeiras se
                # leem); numa janela recém-criada, à vista, ele aparece em 1 s. Aqui ele vem num modelo e o roteiro
                # da página o põe na página quando ela fica à vista pela primeira vez (e fica, se ela voltar a
                # esconder-se: a carga vale por página, como a da área de mensagens)
                botao = m.el("button", "conexoes/mais", t("Carregar mais"), ident="conexoes/mais", attrs={"type": "button"})
                alvo, modelo = m.ident("conexoes/mais/alvo"), m.ident("conexoes/mais/modelo")
                self.cfg["conexoes"].update({"botaoAlvo": alvo, "botaoModelo": modelo,
                                             "botaoQuando": self.opcoes.get("botao_conexoes", "depois-de-mostrada")})
                mais = f'<span id="{alvo}"></span><template id="{modelo}">{botao}</template>'
        corpo = m.el("section", "conexoes", m.el("h1", "conexoes/t", t("Conexões")),
                     m.bloco("conexoes/topo", contador + ordem), coluna, mais)
        # quem rola é main#workspace (medido): a janela não rola, e rolar não carrega nada
        return self.casca("Conexões", corpo, main_attrs={
            "id": "workspace", "style": "display:flex;flex-direction:column;height:80vh;overflow-y:auto"})

    # ---------- Sales Navigator (décima, décima primeira e décima segunda medidas, 19/11/2026) ----------
    def _empresa(self, p):
        nome = p.get("organizacao") or (p["titulo"].split(" na ", 1)[1] if " na " in p["titulo"] else "")
        num = int.from_bytes(hashlib.sha256(("empresa\x1f" + nome).encode()).digest()[:3], "big") if nome else None
        return nome, num

    def sales_boas_vindas(self):
        """/sales/on-boarding/welcome (nona medida): sem as boas-vindas concluídas, toda página /sales/… volta para
        cá. O clique em «Comece já» é aceite de termos: da pessoa, nunca do sistema."""
        m = self.m
        corpo = m.el("section", "sales/bv", m.el("h1", "sales/bv/t", t("Boas-vindas ao Sales Navigator")),
                     m.el("p", "sales/bv/p", t("Ao clicar em “Comece já”, você concorda com a utilização dos seus dados "
                                                "do LinkedIn pelo Sales Navigator…")),
                     m.el("button", "sales/bv/b", t("Comece já"), attrs={"type": "button"}))
        return self.casca("Sales Navigator", corpo, outlet=False)

    def item_sales(self, p):
        """O conteúdo de um item preenchido da busca de pessoas (décima medida): o link do lead
        `a[href*="/sales/lead/"]` na forma /sales/lead/<ACw…, 39 letras>,NAME_SEARCH,<4 letras> com
        `data-control-name="view_lead_panel_via_search_lead_name"`; os campos marcados por `data-anonymize`
        (`person-name`, `title`, `company-name`, `location`, `job-title`, `person-blurb`); o grau («· 2º»); o link
        da empresa /sales/company/<número>; os botões por rótulo «Salvar <nome> como a lead», «Enviar mensagem a
        <nome>», «Ver mais ações para <nome>», «N conexões em comum»; uma caixa de seleção. Supostos: a ordem das
        folhas, o aninhamento, `job-title` como a linha da experiência atual, o rótulo da caixa de seleção e o número
        de conexões em comum."""
        m = self.m
        lead, cod = self.e.lead_de(p["id"])
        emp, num = self._empresa(p)
        nome = p["nome"]
        partes = [m.el("input", "sales/item/sel", attrs={"type": "checkbox", "aria-label": f"Selecionar {nome}"}),
                  m.el("a", "sales/item/lead", m.el("span", "sales/item/nome", t(nome), attrs={"data-anonymize": "person-name"}),
                       attrs={"href": f"/sales/lead/{lead},NAME_SEARCH,{cod}",
                              "data-control-name": "view_lead_panel_via_search_lead_name"}),
                  m.el("span", "sales/item/grau", t("· " + rotulo_grau(p["grau"]))),
                  m.el("span", "sales/item/cargo", t(p["titulo"]), attrs={"data-anonymize": "title"})]
        if emp:
            partes.append(m.el("a", "sales/item/empresa", m.el("span", "sales/item/empresa/t", t(emp),
                                                               attrs={"data-anonymize": "company-name"}),
                               attrs={"href": f"/sales/company/{num}"}))
        if p.get("local"):
            partes.append(m.el("span", "sales/item/local", t(p["local"]), attrs={"data-anonymize": "location"}))
        partes.append(m.el("span", "sales/item/exp", t(p["titulo"]), attrs={"data-anonymize": "job-title"}))
        if p.get("sobre"):
            partes.append(m.el("p", "sales/item/sobre", t(p["sobre"]), attrs={"data-anonymize": "person-blurb"}))
        partes += [m.el("button", "sales/item/salvar", t("Salvar"), attrs={"type": "button", "aria-label": f"Salvar {nome} como a lead"}),
                   m.el("button", "sales/item/msg", t("Enviar mensagem"), attrs={"type": "button", "aria-label": f"Enviar mensagem a {nome}"}),
                   m.el("button", "sales/item/mais", t("…"), attrs={"type": "button", "aria-label": f"Ver mais ações para {nome}"}),
                   m.el("button", "sales/item/comum", t("3 conexões em comum"), attrs={"type": "button", "aria-label": "3 conexões em comum"})]
        return m.bloco("sales/item/miolo", "".join(partes))

    def sales_achadas(self, termo):
        termo_n = (termo or "").strip().lower()
        return [p for p in sorted(self.e.pessoas.values(), key=lambda x: x["seq"]) if not p["empresa"] and
                (not termo_n or termo_n in p["nome"].lower() or termo_n in p["titulo"].lower())]

    def sales_busca(self, termo, pagina):
        """/sales/search/people?query=(keywords%3A<palavra>) (décima medida, janela à vista): o total em texto
        («340 mil resultados»; aqui «<N> resultados», ou «<N> mil resultados» de mil em diante); `ol.artdeco-list` com
        25 `li.artdeco-list__item` por página; a paginação `.artdeco-pagination` com botões «Página N». Só 2 dos 25
        itens vêm preenchidos; os outros se preenchem quando a página rola até cada um, e só com a página À VISTA
        (décima primeira medida: com a janela escondida, rolar item a item não preencheu). No topo, «Selecionar
        todos», «Salvar na lista» e «Excluir dos salvos». Supostos: a forma do item ainda não preenchido (um item vazio
        com altura), o parâmetro `page` no endereço da página N, que o clique em «Página N» recarrega a página, a
        ordem dos resultados, quantos itens a página escondida preenche além dos 2 (aqui nenhum; a medida viu 4 de 14)
        e o tempo de preencher (`atraso_sales_ms`). Opção `sales_total_texto` (só teste): o texto do total."""
        m = self.m
        achadas = self.sales_achadas(termo)
        por = 25
        paginas = max(1, -(-len(achadas) // por))
        pagina = min(max(1, pagina), paginas)
        nesta = achadas[(pagina - 1) * por:pagina * por]
        total = len(achadas)
        total_txt = self.opcoes.get("sales_total_texto") or (
            f"{total // 1000} mil resultados" if total >= 1000 else f"{total} {'resultado' if total == 1 else 'resultados'}")
        vazios = {}
        itens = []
        for i, p in enumerate(nesta):
            ident = f"sales/item/{p['id']}"
            if i < 2:
                miolo = self.item_sales(p)
            else:
                miolo = ""
                vazios[m.ident(ident)] = p["id"]
            itens.append(m.el("li", "sales/item", miolo, ident=ident, estaveis=("artdeco-list__item",),
                              attrs={"style": "min-height:320px;display:block"}))
        self.cfg["sales"] = {"vazios": vazios, "atraso": int(self.opcoes.get("atraso_sales_ms", 150) or 0)}
        lista = m.el("ol", "sales/lista", "".join(itens), estaveis=("artdeco-list",))
        botoes = "".join(m.el("button", "sales/pag/b", t(str(n)), attrs={"type": "button", "aria-label": f"Página {n}",
                                                                          "aria-current": "true" if n == pagina else None})
                         for n in range(1, paginas + 1))
        self.cfg["salesPaginas"] = True
        pag = m.el("nav", "sales/pag", botoes, estaveis=("artdeco-pagination",), attrs={"aria-label": "Paginação"})
        topo = m.bloco("sales/topo",
                       m.el("label", "sales/todos", m.el("input", "sales/todos/c", attrs={"type": "checkbox"}) + t("Selecionar todos"))
                       + m.el("button", "sales/lista-salvar", t("Salvar na lista"), attrs={"type": "button"})
                       + m.el("button", "sales/excluir", t("Excluir dos salvos"), attrs={"type": "button"}))
        corpo = m.el("section", "sales/busca", m.el("p", "sales/total", t(total_txt)), topo, lista, pag)
        return self.casca("Sales Navigator: busca de pessoas", corpo, outlet=False)

    def sales_lead(self, p):
        """A página do lead (décima e décima segunda medidas): endereço /sales/lead/<id>,NAME_SEARCH,<código>; os
        botões «Salvar <nome>», «Enviar mensagem» e «Abrir menu de estouro de ações»; o menu traz «Conectar»,
        «Adicionar nota», «Visualizar perfil do LinkedIn» (link para o endereço COMUM do perfil,
        https://www.linkedin.com/in/<endereço com o nome>; aqui o da mentira) e «Copiar URL do LinkedIn.com»; lido
        com a janela escondida. Abrir a página do lead conta como visita (o servidor registra). Supostos: a página
        aberta direto pelo endereço (a medida a viu como painel sobre a busca), o nome num título de primeiro nível
        com `data-anonymize="person-name"`, o menu montar só depois do clique e a forma dele (`role="menu"`)."""
        m = self.m
        nome = p["nome"]
        self.cfg["lead"] = {"pessoa": p["id"], "perfil": perfil_href(p), "menu": m.ident("sales/lead/menu"),
                            "botaoMenu": m.ident("sales/lead/abrir"), "salvar": m.ident("sales/lead/salvar")}
        corpo = m.el("section", "sales/lead", m.bloco("sales/lead/miolo",
            m.el("h1", "sales/lead/nome", t(nome), attrs={"data-anonymize": "person-name"})
            + m.el("span", "sales/lead/grau", t("· " + rotulo_grau(p["grau"])))
            + m.el("span", "sales/lead/cargo", t(p["titulo"]), attrs={"data-anonymize": "title"})
            + m.el("button", "sales/lead/salvar", t("Salvar"), ident="sales/lead/salvar", attrs={"type": "button", "aria-label": f"Salvar {nome}"})
            + m.el("button", "sales/lead/msg", t("Enviar mensagem"), attrs={"type": "button"})
            + m.el("button", "sales/lead/abrir", t("…"), ident="sales/lead/abrir",
                   attrs={"type": "button", "aria-label": "Abrir menu de estouro de ações"})
            + m.el("div", "sales/lead/menu", "", ident="sales/lead/menu")))
        return self.casca(f"{nome} | Sales Navigator", corpo, outlet=False)

    def sales_caixa(self, c):
        """A caixa de mensagens do Sales Navigator (décima, vigésima segunda e vigésima sétima medidas): «Créditos de
        InMail: N restante(s)» e o link «Acessar mensagens do LinkedIn».

        Vigésima oitava medida (CORRIGE a vigésima sétima, que dizia ser o primeiro `article` o painel da lista): o
        primeiro `article` da página, dentro de `main[role="main"]`, ENVOLVE A CAIXA INTEIRA, a lista e a conversa, com
        quatro `h2` («Pesquisa da lista de histórico de mensagens.», «Lista de histórico de mensagens.», o nome da
        conversa aberta e «Carregando insights de conversas»); a lista é `section` › `div` › `ul` › `li` › `a` (o `li`
        da lista sem `article`); as mensagens, `section` › `section` › `div` › `div` › `ul` › `li` › `article`; o nome
        da conversa aberta, `section` › `header` › `h2[aria-label="Conversa com <nome>"]` com `[data-anonymize=
        "person-name"]` dentro; «Aceitou seu InMail» está no texto, mas não numa folha com exatamente esse texto.

        Vigésima nona medida (20/11/2026 21:07; CORRIGE o lugar suposto da marca): «Aceitou seu InMail» mora DENTRO do
        item da mensagem de resposta da pessoa, antes do corpo: `li` › `article[tabindex]` › `div` › `div` › `span`, e
        o `span` tem um `li-icon` e o texto solto ao lado (nenhuma folha tem o texto). As nossas mensagens não têm a
        marca. A lista de mensagens tem um `li` a mais, sem `article` (4 `li` para 3 mensagens; o item da resposta é o
        terceiro): aqui é o primeiro `li` do `ul`, vazio (suposto: o que ele traz não foi lido).

        Da vigésima sétima (o que segue valendo): «Todas as mensagens», «Escrever nova mensagem», «Pesquisar
        conversas.»; cada conversa da lista é um link `a`
        com `href` /sales/inbox/<identificador> e, dentro, `div[data-anonymize="person-name"]` (o nome),
        `div[data-anonymize="general-blurb"]` (o trecho) e `time` (só o texto «HH:MM»). A LISTA DEMORA A APARECER: a
        página já tem o painel e a caixa de escrever, e os itens da lista chegam depois de `atraso_sales_lista_ms`
        (padrão 1500 ms; medido: a extensão que lê sem esperar viu 0 conversas). O identificador tem letras, números,
        «-», «_» e termina em «=» (um ou dois). Cada MENSAGEM é `li` (sem atributos) › `article` (com `tabindex`),
        dentro de um `ul`, com as folhas na ordem: o autor (`span` «Você» nas nossas; `span[data-anonymize=
        "person-name"]` com o nome nas da pessoa), `time` (texto «HH:MM» e `datetime` em UTC), o assunto da mensagem
        paga só na primeira (`h3[data-anonymize="general-blurb"]`), o corpo (`p[data-anonymize="general-blurb"]`) e o
        anexo quando há (`h3[data-anonymize="general-blurb"]` com o nome DEPOIS do corpo, e o `p` com o tamanho «N b»).
        Não há `li[data-urn]`. (A vigésima sétima dizia a marca «Aceitou seu InMail» fora das mensagens: a vigésima
        nona a achou dentro do item da resposta da pessoa.)

        Da vigésima segunda: a caixa de escrever `textarea[name="message"]` («Insira aqui sua mensagem…») dentro de um
        formulário, com «Anexar arquivo» e «Enviar» (`type="button"`, desligado com a caixa vazia), sem campo de
        assunto; UM `input[type="file"]` sem rótulo FORA do formulário, com o `accept` medido; a prévia com
        `h3.attachment-filename` e «Remover anexo <nome>»; texto e anexo numa mensagem só.

        Supostos: o texto da caixa vazia (aqui «Nenhuma conversa ainda.», no painel da lista: a caixa vazia de verdade
        não foi medida); o `li` sem `article` (aqui vazio e no começo da lista de mensagens); o «Baixar» depois
        do tamanho (vigésima segunda); o tempo até a mensagem aparecer (`atraso_sales_envio_ms`); escrever numa conversa
        sem aceite (aqui: outra mensagem paga, que gasta crédito). Falha só de teste `sales-lista-nunca`: os itens da
        lista nunca chegam (a caixa que não carregou); `sales-mensagens-nunca`: as mensagens da conversa nunca chegam
        (a conversa que não carregou, com o trecho na lista); `atraso_sales_mensagens_ms` (só teste): as mensagens
        chegam depois da página. Só teste: a resposta da pessoa sem a marca (`/sales-responder` com `marca: false`),
        para o controle da pessoa que só cita «Aceitou seu InMail» no corpo."""
        m = self.m
        e = self.e
        nome_de = lambda pid: e.pessoas[pid]["nome"] if pid in e.pessoas else pid
        hhmm = lambda iso: iso[11:16]
        def utc(iso):
            try:
                return datetime.fromisoformat(iso).astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            except ValueError:
                return iso
        itens = []
        for x in e.sales_conversas_ordenadas():
            ult = x["mensagens"][-1] if x["mensagens"] else None
            trecho = ("Você: " if ult and ult["de"] == "eu" else "") + (ult["texto"] if ult else "")
            itens.append(m.el("li", "snbox/item", m.el("a", "snbox/item/a",
                m.el("div", "snbox/item/nome", t(nome_de(x["pessoa"])), attrs={"data-anonymize": "person-name"})
                + m.el("div", "snbox/item/trecho", t(trecho), attrs={"data-anonymize": "general-blurb"})
                + m.el("time", "snbox/item/hora", t(hhmm(ult["hora"]) if ult else "")), attrs={"href": f"/sales/inbox/{x['id']}"})))
        lista_html = (m.el("ul", "snbox/lista", "".join(itens)) if itens
                      else m.el("p", "snbox/vazia", t("Nenhuma conversa ainda.")))
        # vigésima oitava medida: a lista é `section` › `div` › `ul` › `li` › `a`, dentro do bloco de fora; o `div` é
        # onde os itens chegam depois da página
        lista_sec = m.el("section", "snbox/lista-sec",
                         m.el("h2", "snbox/painel/lista", t("Lista de histórico de mensagens."))
                         + m.el("button", "snbox/painel/todas", t("Todas as mensagens"), attrs={"type": "button"})
                         + m.el("button", "snbox/painel/nova", t("Escrever nova mensagem"), attrs={"type": "button"})
                         + m.el("div", "snbox/painel/itens", "", ident="snbox/itens"))
        self.cfg["salesLista"] = {"alvo": m.ident("snbox/itens"), "html": lista_html,
                                  "atraso": int(self.opcoes.get("atraso_sales_lista_ms", 1500) or 0),
                                  "nunca": self.opcoes.get("falha") == "sales-lista-nunca"}
        topo = m.bloco("snbox/topo", m.el("span", "snbox/creditos", t(f"Créditos de InMail: {e.sales_creditos} restante(s)"))
                       + m.el("a", "snbox/comum", t("Acessar mensagens do LinkedIn"), attrs={"href": "/messaging/"}))
        conversa = ""
        if c:
            nome = nome_de(c["pessoa"])
            msgs = []
            for i, x in enumerate(c["mensagens"]):
                if x["de"] == "eu":
                    partes = m.el("span", "snbox/msg/eu", t("Você"))
                else:
                    partes = m.el("span", "snbox/msg/autor", t(nome), attrs={"data-anonymize": "person-name"})
                partes += m.el("time", "snbox/msg/hora", t(hhmm(x["hora"])), attrs={"datetime": utc(x["hora"])})
                if x.get("aceitou"):
                    # vigésima nona medida: a marca do aceite DENTRO do item da resposta da pessoa, antes do corpo, em
                    # `div` › `div` › `span`, com o ícone (`li-icon`) e o texto solto (sem folha própria)
                    partes += m.el("div", "snbox/msg/aceite/a", m.el("div", "snbox/msg/aceite/b", m.el(
                        "span", "snbox/msg/aceite", m.el("li-icon", "snbox/msg/aceite/icone", "") + t("Aceitou seu InMail"))))
                if i == 0 and x.get("assunto"):
                    partes += m.el("h3", "snbox/msg/assunto", t(x["assunto"]), attrs={"data-anonymize": "general-blurb"})
                partes += m.el("p", "snbox/msg/texto", t(x["texto"]), attrs={"data-anonymize": "general-blurb"})
                if x.get("anexo"):
                    a = x["anexo"]
                    partes += (m.el("h3", "snbox/msg/anexo/nome", t(a["nome"]), attrs={"data-anonymize": "general-blurb"})
                               + m.el("p", "snbox/msg/anexo/tam", t(f"{a['tamanho']} b"))
                               + m.el("a", "snbox/msg/anexo/baixar", t("Baixar"), attrs={"href": "#"}))
                msgs.append("<li>" + m.el("article", "snbox/msg/art", partes, attrs={"tabindex": "-1"}) + "</li>")  # li sem atributos (medido)
            # as mensagens que chegam depois da página (só teste): `atraso_sales_mensagens_ms`; e a falha só de teste
            # `sales-mensagens-nunca` (nunca chegam: a conversa que não carregou, com o trecho na lista)
            atraso_msgs = int(self.opcoes.get("atraso_sales_mensagens_ms", 0) or 0)
            nunca_msgs = self.opcoes.get("falha") == "sales-mensagens-nunca"
            # vigésima nona medida: o `ul` tem um `li` a mais, sem `article` (o conteúdo não foi lido: aqui, vazio)
            msgs_html = ("<li>" + m.el("div", "snbox/msgs/outro", "") + "</li>" if msgs else "") + "".join(msgs)
            if atraso_msgs or nunca_msgs:
                self.cfg["salesMensagens"] = {"alvo": m.ident("snbox/msgs"), "html": msgs_html, "atraso": atraso_msgs, "nunca": nunca_msgs}
                msgs_html = ""
            respondeu = any(x["de"] != "eu" for x in c["mensagens"])
            espera_txt = "" if respondeu else m.el("p", "snbox/espera", t("Aguardando resposta de usuário do LinkedIn"))
            form = m.el("form", "snbox/form",
                        m.el("textarea", "snbox/caixa", ident="snbox/caixa", attrs={"name": "message", "placeholder": "Insira aqui sua mensagem…"})
                        + m.bloco("snbox/previa", m.el("div", "snbox/previa/miolo", "", ident="snbox/previa"))
                        + m.el("button", "snbox/anexar", t("Anexar arquivo"), ident="snbox/anexar", attrs={"type": "button"})
                        + m.el("button", "snbox/enviar", t("Enviar"), ident="snbox/enviar", attrs={"type": "button", "disabled": True}))
            arquivo = m.el("input", "snbox/arquivo", ident="snbox/arquivo", attrs={
                "type": "file", "accept": ".doc,.docx,.xls,.xlsx,.pdf,.txt,.rtf,.odf,.html,.csv,.png,.jpg", "hidden": True})
            # vigésima oitava medida: o nome da conversa aberta em `section` › `header` › `h2[aria-label="Conversa com
            # <nome>"]` com `[data-anonymize="person-name"]` dentro; as mensagens em `section` › `section` › `div` ›
            # `div` › `ul` (sem rótulo) › `li` › `article`
            cab = m.el("header", "snbox/cab", m.el("h2", "snbox/titulo",
                                                   m.el("span", "snbox/titulo/nome", t(nome), attrs={"data-anonymize": "person-name"}),
                                                   attrs={"aria-label": f"Conversa com {nome}"}))
            fio = m.el("section", "snbox/fio", m.el("div", "snbox/fio/a", m.el("div", "snbox/fio/b",
                       m.el("p", "snbox/inicio", t(f"Este é o início da sua conversa com {nome}"))
                       + m.el("ul", "snbox/msgs", msgs_html, ident="snbox/msgs"))))
            conversa = m.el("section", "snbox/conversa", cab + fio + espera_txt + form + arquivo)
            self.cfg["salesCaixa"] = {"conversa": c["id"], "caixa": m.ident("snbox/caixa"), "enviar": m.ident("snbox/enviar"),
                                      "anexar": m.ident("snbox/anexar"), "arquivo": m.ident("snbox/arquivo"),
                                      "previa": m.ident("snbox/previa"), "msgs": m.ident("snbox/msgs"),
                                      "atraso": int(self.opcoes.get("atraso_sales_envio_ms", 700) or 0)}
        # vigésima oitava medida (corrige a vigésima sétima): o PRIMEIRO `article` da página, dentro de
        # `main[role="main"]`, ENVOLVE A CAIXA INTEIRA (a lista e a conversa), com quatro títulos `h2`: «Pesquisa da
        # lista de histórico de mensagens.», «Lista de histórico de mensagens.», o nome da conversa aberta e
        # «Carregando insights de conversas»
        caixa = m.el("article", "snbox/caixa-toda",
                     m.el("h2", "snbox/painel/pesq", t("Pesquisa da lista de histórico de mensagens."))
                     + m.el("input", "snbox/painel/busca", attrs={"type": "search", "aria-label": "Pesquisar conversas."})
                     + lista_sec + conversa
                     + m.el("aside", "snbox/insights", m.el("h2", "snbox/insights/t", t("Carregando insights de conversas"))))
        corpo = m.el("section", "snbox", topo, caixa)
        return self.casca("Caixa de entrada | Sales Navigator", corpo, outlet=False, main_attrs={"role": "main"})

    def verificacao(self):
        m = self.m
        corpo = m.el("section", "verif",
                     m.el("h1", "verif/t", t("Vamos fazer uma verificação rápida de segurança")),
                     m.el("p", "verif/p", t("Para proteger a sua conta, confirme que é você.")),
                     m.el("div", "verif/alerta", t("Verificação necessária"), attrs={"role": "alert"}))
        return self.casca("Verificação de segurança", corpo)
