"""Nomes internos embaralhados por semente.

Classes, ids e camadas de aninhamento (e a ordem de alguns blocos no DOM) saem de um hash da semente:
trocar a semente troca todos. O que é estável na página de verdade NÃO passa por aqui e fica igual em
qualquer semente: papel (role), rótulos (aria-*), data-event-urn, endereços (href), a classe
msg-s-event-listitem--other e o id interop-outlet (os dois medidos), além do texto visível."""

import hashlib
from html import escape

# Medidos na página de verdade (estado.md, «Fatos para não remedir»): ficam iguais em toda semente.
CLASSES_ESTAVEIS = (
    "msg-s-event-listitem--other",
    # medidos na página da conversa (/messaging/thread/<id>/, quinta medida, 19/11/2026), no documento principal
    "msg-conversations-container__conversations-list", "msg-conversation-listitem",
    "msg-conversation-listitem__time-stamp", "msg-conversation-card__message-snippet",
    "msg-conversation-listitem__active-text", "msg-conversation-card__unread-count", "notification-badge--show",
    "msg-entity-lockup__entity-title", "msg-s-event-listitem", "msg-s-event-listitem__body",
    "msg-s-event-with-indicator__sending-indicator--sent", "msg-form__contenteditable", "msg-form__send-button",
    # medidos na bolha (quarta medida) e usados na página por suposição: nome do participante, anexo, destinatário
    "msg-conversation-card__participant-names", "msg-form__attachment-upload-input", "artdeco-pill__text",
    # medido (décima quinta medida): a pílula do destinatário na página de mensagem nova
    "artdeco-pill",
    # medidos (décima oitava e décima nona medidas, 20/11/2026): os campos de arquivo escondidos, a lista da prévia do
    # anexo e a mensagem enviada com anexo (o botão de baixar, o nome e o tamanho)
    "hidden", "msg-form__attachment-list", "msg-s-event-listitem__download-attachment-button",
    "ui-attachment__filename", "ui-attachment__filesize",
    # medido (24/11/2026, vigésimo segundo acréscimo (ce)): a imagem enviada na mensagem
    "msg-s-event-listitem__image",
    # suposto: o link do título da conversa para o perfil do participante (não medido)
    "msg-thread__link-to-profile",
    # medidos (terceira e oitava medidas): o cabeçalho do grupo de mensagens, a hora do grupo e o dia
    "msg-s-message-group__meta", "msg-s-message-group__timestamp", "msg-s-message-list__time-heading",
    # medido (décima terceira medida): o item da lista de cada mensagem
    "msg-s-message-list__event",
    # medidos no Sales Navigator (décima medida): a lista de resultados, cada item e a paginação
    "artdeco-list", "artdeco-list__item", "artdeco-pagination",
)
# interop-outlet: a raiz separada (medido); workspace: o `main` que rola na lista de conexões (décima sétima medida)
IDS_ESTAVEIS = ("interop-outlet", "workspace")

VAZIOS = {"input", "br", "meta", "img"}


def _b36(n):
    d = "0123456789abcdefghijklmnopqrstuvwxyz"
    s = ""
    while True:
        n, r = divmod(n, 36)
        s = d[r] + s
        if not n:
            return s


def t(texto):
    """Texto visível, escapado."""
    return escape(str(texto), quote=False)


class Montador:
    def __init__(self, semente):
        self.semente = str(semente)

    def _h(self, *partes):
        return hashlib.sha256("\x1f".join((self.semente,) + partes).encode()).digest()

    def classe(self, nome):
        return "_" + _b36(int.from_bytes(self._h("c", nome)[:5], "big"))

    def ident(self, nome):
        return "e" + _b36(int.from_bytes(self._h("i", nome)[:5], "big"))

    def camadas(self, nome):
        return self._h("k", nome)[0] % 3

    def trocar(self, nome):
        return self._h("o", nome)[0] % 2 == 1

    def el(self, tag, nome, *filhos, attrs=None, ident=None, estaveis=()):
        """Elemento com classe embaralhada; `ident` dá um id embaralhado; `estaveis` são classes medidas."""
        a = {"class": " ".join([self.classe(nome), *estaveis])}
        if ident:
            a["id"] = self.ident(ident)
        a.update(attrs or {})
        partes = [tag]
        for k, v in a.items():
            if v is None or v is False:
                continue
            partes.append(k if v is True else f'{k}="{escape(str(v), quote=True)}"')
        abre = "<" + " ".join(partes) + ">"
        if tag in VAZIOS:
            return abre
        return abre + "".join(filhos) + f"</{tag}>"

    def bloco(self, nome, html):
        """Envolve em 0 a 2 camadas de div, conforme a semente: caminho por posição quebra."""
        for i in range(self.camadas(nome)):
            html = self.el("div", f"{nome}/camada{i}", html)
        return html
