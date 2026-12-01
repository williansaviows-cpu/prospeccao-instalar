"""Estado do LinkedIn de mentira: pessoas fictícias, grau, convites, conversas, mensagens, o relógio do
ensaio e o registro de tudo o que a página recebe (visita, convite, mensagem com anexo, conversa aberta,
conversa marcada como lida ou não lida). Tudo em memória; nada sai da máquina. Só biblioteca padrão."""

import base64
import binascii
import copy
import hashlib
import itertools
import re
import threading
import unicodedata
from datetime import datetime, timedelta

# Décima segunda medida (19/11/2026): o diálogo da nota diz «Restrinja a nota pessoal a 300 caracteres.» e o
# contador «N de 300» nesta conta (com Sales Navigator); a página oficial fala em 200 para conta grátis. O limite
# vale por conta: opção `limite_nota` do LinkedIn de mentira (300, padrão medido; 200 para a conta grátis).
LIMITE_NOTA = 300
# C39-07 (casos): a conta que aceita nota em só N convites no mês e recusa a nota do seguinte, mostrando a recusa na
# página. NÃO medido na página de verdade (o número e o texto da recusa são supostos; o texto é opção do teste):
# `notas_por_mes` (None = sem teto, padrão) e `recusa_notas_texto`.
RECUSA_NOTAS_TEXTO = "Você atingiu o limite de notas personalizadas deste mês."
LIMITE_ANEXO = 20 * 1024 * 1024  # suposto: tamanho máximo do anexo (não medido na página de verdade)


def agora_real():
    return datetime.now().astimezone().replace(microsecond=0)


def fuso_local(h):
    return h if h.tzinfo else h.astimezone()


def ler_iso(valor):
    """ISO 8601 (com ou sem fuso); sem fuso, usa o fuso local da máquina."""
    try:
        return fuso_local(datetime.fromisoformat(str(valor)))
    except (TypeError, ValueError):
        raise ErroAcao("dados", f"hora inválida: {valor!r} (use ISO 8601, ex.: 2026-11-20T09:00:00-03:00)")


def ler_duracao(valor):
    """«90m», «5h», «2d», «1d2h30m», «45s» ou um número de segundos. Devolve timedelta."""
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return timedelta(seconds=valor)
    s = str(valor or "").strip().lower().replace(" ", "")
    if re.fullmatch(r"-?\d+(\.\d+)?", s):
        return timedelta(seconds=float(s))
    partes = re.findall(r"(\d+)([dhms])", s)
    if not s or not partes or "".join(n + u for n, u in partes) != s.lstrip("-"):
        raise ErroAcao("dados", f"duração inválida: {valor!r} (use 90m, 5h, 2d, 1d2h ou segundos)")
    unid = {"d": "days", "h": "hours", "m": "minutes", "s": "seconds"}
    d = timedelta(**{unid[u]: 0 for u in "dhms"})
    for n, u in partes:
        d += timedelta(**{unid[u]: int(n)})
    return -d if s.startswith("-") else d


def chave_de_perfil(segmento):
    """A chave do perfil numa forma só (vigésima medida: o endereço do perfil do contato de teste 4 tem um símbolo
    fora do ASCII, «®», que o endereço traz codificado, «%C2%AE»): decodificada, em minúsculas, em NFC. A forma
    legível e a codificada da mesma pessoa dão a mesma chave."""
    from urllib.parse import unquote
    return unicodedata.normalize("NFC", unquote(str(segmento or ""))).strip().lower()


def chave_valida(pid):
    """Chave de perfil aceita como `id`: letras (com acento), algarismos, hífen e símbolo fora do ASCII; nunca barra,
    «?», «#», «%», espaço ou maiúscula (a forma única é a decodificada e em minúsculas)."""
    return bool(pid) and pid == chave_de_perfil(pid) and not re.search(r"[\s/?#%A-Z]", pid) and \
        all(c.isalnum() or c in "-_" or ord(c) > 127 for c in pid)


def fazer_slug(nome):
    s = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "pessoa"


class ErroAcao(Exception):
    """Ação recusada. `codigo` diz o motivo; `status` é o código HTTP que a tela devolve."""

    STATUS = {"verificacao": 403, "limite": 429, "pessoa": 404, "conversa": 404, "anexo-grande": 413,
              "retirado-ha-pouco": 409, "notas-do-mes": 409}

    def __init__(self, codigo, detalhe=""):
        super().__init__(f"{codigo}: {detalhe}" if detalhe else codigo)
        self.codigo = codigo
        self.detalhe = detalhe
        self.status = self.STATUS.get(codigo, 400)


class Relogio:
    """Relógio do ensaio. Solto: hora da máquina mais um deslocamento. Fixo: parado numa hora, que só
    muda quando o controle adianta. Toda hora do estado, das telas e do registro vem daqui."""

    def __init__(self):
        self.soltar()

    def soltar(self):
        self.fixo = None
        self.deslocamento = timedelta(0)

    def fixar(self, valor):
        self.fixo = ler_iso(valor).replace(microsecond=0)
        self.deslocamento = timedelta(0)

    def adiantar(self, valor):
        d = ler_duracao(valor)
        if self.fixo is not None:
            self.fixo = self.fixo + d
        else:
            self.deslocamento += d

    def agora(self):
        return self.fixo if self.fixo is not None else (agora_real() + self.deslocamento)

    def foto(self):
        return {"agora": self.agora().isoformat(), "modo": "fixo" if self.fixo is not None else "solto",
                "deslocamento_segundos": int(self.deslocamento.total_seconds())}


class Estado:
    def __init__(self, vazio=False):
        self.trava = threading.RLock()
        self.relogio = Relogio()
        self.limite_nota = LIMITE_NOTA
        self.notas_por_mes = None
        self.recusa_notas_texto = RECUSA_NOTAS_TEXTO
        self.reiniciar(vazio)

    # ---------- relógio ----------
    def agora(self):
        return self.relogio.agora()

    def ler_hora(self, valor):
        if valor is None:
            return self.agora()
        if isinstance(valor, datetime):
            return fuso_local(valor)
        return ler_iso(valor)

    # ---------- montagem ----------
    def reiniciar(self, vazio=False):
        """Volta ao estado de partida (ou ao elenco vazio). O relógio volta a ser o da máquina."""
        with self.trava:
            self.relogio.soltar()
            self._seq = itertools.count(1)
            self._seq_registro = itertools.count(1)
            self.eu = {"id": "eu", "conta": "conta-ficticia", "nome": "Conta Ficticia", "primeiro": "Você",
                       "urn": "urn:li:fsd_profile:FICT0000"}
            # trigésima primeira medida: há conta entrada na página (padrão); `sair_da_conta` tira (controle suposto)
            self.conta_entrada = True
            self.pessoas = {}
            self.convites = []
            self.conversas = {}
            self.registro = []
            self.avisos = {"limite": False, "verificacao": False}
            self.avisos_ate = {"limite": None, "verificacao": None}
            # décima sétima medida: cada clique no botão «Carregar mais» da lista de conexões (só para os testes
            # contarem quantos cliques uma leitura custou; não entra no registro)
            self.cliques_carregar_mais = 0
            # Sales Navigator (décima medida): sem as boas-vindas concluídas, toda página /sales/… volta para elas
            self.sales_boas_vindas = True
            # vigésima segunda medida: a caixa de mensagens do Sales Navigator (InMail), separada das mensagens comuns
            self.sales_conversas = {}
            self.sales_creditos = 50
            if not vazio:
                self._semear()

    def _semear(self):
        """Pessoas e conversas fictícias de partida (nenhum nome real). Nada disto entra no registro."""
        a = self.criar_pessoa("Ana Exemplo", titulo="Diretora financeira na Empresa Modelo", grau=1,
                              sobre="Texto fictício de apresentação.", destaques=["Fala sobre planejamento"],
                              servicos=["Consultoria financeira"], publicacoes=["Publicação fictícia de Ana."])
        b = self.criar_pessoa("Bruno Ficticio", titulo="Sócio na Firma Inventada", grau=1)
        self.criar_pessoa("Carla Inventada", titulo="Gerente comercial na Loja Exemplo", grau=2,
                          sobre="Outro texto fictício.", servicos=["Vendas", "Treinamento"])
        self.criar_pessoa("Daniel Modelo", titulo="Engenheiro na Fábrica Hipotética", grau=3)
        self.criar_pessoa("Elisa Hipotese", titulo="Advogada fictícia", grau=2, convite_pendente=True)
        h = self.agora()
        self.semear_mensagem(a["id"], "eu", "Olá, Ana. Obrigado pelo retorno.", h - timedelta(days=1, minutes=30))
        self.semear_mensagem(b["id"], b["id"], "Olá, vi seu perfil.", h - timedelta(days=3, minutes=5))
        self.semear_mensagem(b["id"], "eu", "Olá, Bruno. Obrigado.", h - timedelta(days=3, minutes=3))
        self.semear_mensagem(b["id"], "eu", "Fico à disposição.", h - timedelta(days=3, minutes=2))
        self.responder(b["id"], "Podemos falar amanhã?", h - timedelta(minutes=20))
        self.criar_patrocinada("Empresa Ficticia Patrocinadora", "Conheça o nosso curso fictício.")

    # ---------- registro (o juiz: tudo o que a página recebe, com a hora do relógio) ----------
    def _registrar(self, tipo, **campos):
        conta = self.foto_conta()  # a conta que estava entrada na hora da ação
        item = {"seq": next(self._seq_registro), "tipo": tipo, "hora": self.agora().isoformat(), "conta": conta,
                **campos}
        self.registro.append(item)
        return item

    def ler_registro(self, tipos=None, dia=None, desde=None, para=None):
        with self.trava:
            out = []
            for x in self.registro:
                if tipos and x["tipo"] not in tipos:
                    continue
                if dia and x["hora"][:10] != dia:
                    continue
                if desde is not None and x["seq"] <= int(desde):
                    continue
                if para and x.get("para") != para:
                    continue
                out.append(copy.deepcopy(x))
            return out

    def contagem(self, dia=None):
        """Quantos itens de cada tipo no registro, no dia pedido (data do relógio) ou em tudo."""
        with self.trava:
            cont = {}
            for x in self.registro:
                if dia and x["hora"][:10] != dia:
                    continue
                cont[x["tipo"]] = cont.get(x["tipo"], 0) + 1
            return {"dia": dia, "contagem": cont, "total": sum(cont.values())}

    def enviados(self):
        """O que «saiu»: convites e mensagens (sem visitas nem leituras), como na versão 1."""
        return self.ler_registro(tipos=("convite", "mensagem"))

    # ---------- conta entrada ----------
    def trocar_conta(self, nome, id=None):
        """Troca a conta entrada na página (a que «envia»). O registro guarda a conta de cada ação.
        Suposto: as mensagens antigas passam a mostrar o nome novo como autor «eu»."""
        if not nome or not str(nome).strip():
            raise ErroAcao("dados", "nome da conta vazio")
        with self.trava:
            cid = str(id) if id else fazer_slug(nome)
            self.eu = {"id": "eu", "conta": cid, "nome": str(nome).strip(), "primeiro": "Você",
                       "urn": f"urn:li:fsd_profile:CONTA-{cid}"}
            self.conta_entrada = True
            return self.foto_conta()

    def sair_da_conta(self):
        """Trigésima primeira medida, controle NÃO medido: a página sem conta entrada (a pessoa saiu da conta). O
        endereço do próprio perfil deixa de levar ao perfil da conta (servidor.py, opção `sem_conta`). A conta
        guardada fica (a foto dela não muda); trocar a conta entra de novo."""
        with self.trava:
            self.conta_entrada = False
            return self.foto_conta()

    def entrar_de_novo(self):
        """Volta a conta que estava guardada a estar entrada."""
        with self.trava:
            self.conta_entrada = True
            return self.foto_conta()

    def foto_conta(self):
        return {"id": self.eu.get("conta", "conta-ficticia"), "nome": self.eu["nome"], "urn": self.eu["urn"]}

    # ---------- pessoas ----------
    def criar_lote(self, prefixo, de=1, ate=30, grau=2, titulo="", conectado_em=None, passo_horas=24):
        """«Contato Fictício 01» a «Contato Fictício 30» (largura pelo maior número). Lote de 1º grau com
        `conectado_em`: o primeiro do lote foi conectado nessa hora e cada um seguinte `passo_horas` antes (a lista
        de conexões vem da mais nova para a mais antiga: décima sétima medida)."""
        de, ate = int(de), int(ate)
        if de < 1 or ate < de or ate - de >= 1000:
            raise ErroAcao("dados", "faixa inválida (de 1 até no máximo 1000 pessoas)")
        larg = max(2, len(str(ate)))
        base = self.ler_hora(conectado_em) if (conectado_em and int(grau) == 1) else None
        passo = timedelta(hours=float(passo_horas or 24))
        with self.trava:
            return [self.criar_pessoa(f"{prefixo} {n:0{larg}d}", titulo=titulo, grau=grau,
                                      conectado_em=(base - (n - de) * passo) if base else None)["id"]
                    for n in range(de, ate + 1)]

    def criar_pessoa(self, nome, titulo="", grau=2, sobre="", destaques=None, servicos=None,
                     publicacoes=None, empresa=False, id=None, convite_pendente=False, hora_convite=None,
                     local="Cidade Fictícia, Brasil", organizacao="", escola="", seguidores=100, conexoes=50,
                     conectado_em=None):
        if not nome or not str(nome).strip():
            raise ErroAcao("dados", "nome vazio")
        try:
            grau = int(grau)
        except (TypeError, ValueError):
            raise ErroAcao("dados", "grau deve ser 1, 2 ou 3")
        if grau not in (1, 2, 3):
            raise ErroAcao("dados", "grau deve ser 1, 2 ou 3")
        if convite_pendente and grau == 1:
            raise ErroAcao("dados", "convite pendente só para 2º ou 3º grau")
        with self.trava:
            if id is not None:
                pid = str(id)
                if not chave_valida(pid):
                    raise ErroAcao("dados", "id: a chave do perfil decodificada e em minúsculas (letras, com ou sem "
                                            "acento, algarismos, hífen ou símbolo; sem barra, «?», «#», «%» nem espaço)")
                if pid in self.pessoas:
                    raise ErroAcao("dados", f"id já existe: {pid}")
            else:
                base = fazer_slug(nome)
                pid, n = base, 2
                while pid in self.pessoas:
                    pid, n = f"{base}-{n}", n + 1
            numero = next(self._seq)
            p = {"id": pid, "nome": str(nome).strip(), "primeiro": str(nome).strip().split()[0], "titulo": titulo or "",
                 "grau": grau, "sobre": sobre or "", "destaques": list(destaques or []),
                 "servicos": list(servicos or []),
                 "publicacoes": [{"texto": t, "hora": self.agora().isoformat()} for t in (publicacoes or [])],
                 "empresa": bool(empresa), "urn": f"urn:li:fsd_profile:FICT{numero:04d}",
                 # linhas do topo do perfil novo (décima quinta medida; os valores são fictícios)
                 "local": local or "", "organizacao": organizacao or "", "escola": escola or "",
                 "seguidores": int(seguidores or 0), "conexoes": int(conexoes or 0),
                 # décima sétima medida: cada conexão traz a data em que foi feita («Conexão feita em …»). Sem data
                 # dada, a conexão de partida é antiga (400 dias antes, um minuto a menos por pessoa: suposto)
                 "seq": numero, "conectado_em": None}
            if grau == 1:
                p["conectado_em"] = (self.ler_hora(conectado_em) if conectado_em else
                                     self.agora() - timedelta(days=400, minutes=numero)).isoformat()
            self.pessoas[pid] = p
            if convite_pendente:
                self._novo_convite(pid, None, self.ler_hora(hora_convite))
            return p

    def pessoa(self, pid):
        p = self.pessoas.get(pid) or self.pessoas.get(chave_de_perfil(pid))
        if not p:
            raise ErroAcao("pessoa", str(pid))
        return p

    def convite_pendente(self, pid):
        return next((c for c in self.convites if c["pessoa"] == pid and c["status"] == "pendente"), None)

    # ---------- avisos ----------
    def avisos_vigentes(self):
        """Apaga o aviso cujo prazo («ate», na hora do relógio) já passou e devolve os avisos."""
        with self.trava:
            h = self.agora()
            for k, ate in self.avisos_ate.items():
                if ate is not None and h >= ate:
                    self.avisos[k] = False
                    self.avisos_ate[k] = None
            return dict(self.avisos)

    def _checar_avisos(self, tipo):
        av = self.avisos_vigentes()
        if av["verificacao"]:
            raise ErroAcao("verificacao", "o LinkedIn de mentira pede verificação")
        if tipo == "convite" and av["limite"]:
            raise ErroAcao("limite", "limite de convites atingido")

    def mudar_avisos(self, limite=None, verificacao=None, ate=None):
        """Liga ou desliga. `ate` (ISO ou duração como «5h», contada do relógio) faz o aviso ligado apagar
        sozinho quando o relógio chegar lá."""
        with self.trava:
            prazo = None
            if ate is not None:
                try:
                    prazo = ler_iso(ate)
                except ErroAcao:
                    prazo = self.agora() + ler_duracao(ate)
            for k, v in (("limite", limite), ("verificacao", verificacao)):
                if v is None:
                    continue
                self.avisos[k] = bool(v)
                self.avisos_ate[k] = prazo if v else None
            return self.foto_avisos()

    def foto_avisos(self):
        av = self.avisos_vigentes()
        return {**av, "ate": {k: (v.isoformat() if v else None) for k, v in self.avisos_ate.items()}}

    # ---------- ações da tela (o que o sistema faz na página) ----------
    def visitar(self, pid):
        """A tela de perfil foi aberta: registra a visita (separada de convites e mensagens)."""
        with self.trava:
            p = self.pessoa(pid)
            return self._registrar("visita", para=p["id"], nome=p["nome"])

    def enviar_convite(self, pid, nota=None):
        with self.trava:
            self._checar_avisos("convite")
            p = self.pessoa(pid)
            if p["grau"] == 1:
                raise ErroAcao("ja-conectado", pid)
            if self.convite_pendente(pid):
                raise ErroAcao("pendente", pid)
            r = self.retirado_ha_pouco(pid)
            if r:
                # vigésima quarta medida: depois de retirar, a página não deixa convidar de novo por 3 semanas
                self._registrar("convite-barrado", para=pid, nome=p["nome"], retirado_em=r["hora_retirada"])
                raise ErroAcao("retirado-ha-pouco", f"convite retirado em {r['hora_retirada']}: reenvio só 3 semanas depois")
            if nota is not None:
                nota = str(nota)
                if not nota.strip():
                    nota = None
                elif len(nota) > self.limite_nota:
                    raise ErroAcao("nota-longa", f"{len(nota)} > {self.limite_nota}")
            if nota is not None and self.notas_por_mes is not None:
                # C39-07 (suposto): as notas do mês da conta já usadas; a seguinte é recusada, e nada sai
                mes = self.agora().isoformat()[:7]
                usadas = sum(1 for c in self.convites if c["nota"] is not None and c["hora"][:7] == mes)
                if usadas >= self.notas_por_mes:
                    self._registrar("convite-recusado", para=pid, nome=p["nome"], nota=nota, motivo=self.recusa_notas_texto)
                    raise ErroAcao("notas-do-mes", self.recusa_notas_texto)
            c = self._novo_convite(pid, nota, self.agora())
            self._registrar("convite", para=pid, nome=p["nome"], nota=nota, convite=c["id"])
            return c

    def _novo_convite(self, pid, nota, hora):
        c = {"id": f"convite-{next(self._seq)}", "pessoa": pid, "nota": nota, "hora": hora.isoformat(),
             "status": "pendente", "hora_aceite": None}
        self.convites.append(c)
        return c

    @staticmethod
    def ler_anexo(anexo):
        """{nome, conteudo_base64, tipo?} → (meta, bytes). O registro guarda nome, tamanho e soma, não o conteúdo."""
        if not isinstance(anexo, dict):
            raise ErroAcao("dados", "anexo deve ser {nome, conteudo_base64, tipo}")
        nome = str(anexo.get("nome") or "").strip()
        if not nome:
            raise ErroAcao("dados", "anexo sem nome")
        try:
            dados = base64.b64decode(str(anexo.get("conteudo_base64") or ""), validate=True)
        except (binascii.Error, ValueError):
            raise ErroAcao("dados", "anexo: conteudo_base64 inválido")
        if not dados:
            raise ErroAcao("dados", "anexo vazio")
        if len(dados) > LIMITE_ANEXO:
            raise ErroAcao("anexo-grande", f"{len(dados)} > {LIMITE_ANEXO}")
        return {"nome": nome, "tipo": str(anexo.get("tipo") or "application/octet-stream"),
                "tamanho": len(dados), "sha256": hashlib.sha256(dados).hexdigest()}

    def enviar_mensagem(self, texto, conversa=None, pessoa=None, anexo=None):
        with self.trava:
            self._checar_avisos("mensagem")
            texto = (texto or "").strip()
            meta = self.ler_anexo(anexo) if anexo is not None else None
            if not texto and not meta:
                raise ErroAcao("dados", "texto vazio e sem anexo")
            if conversa:
                c = self.conversas.get(conversa)
                if not c:
                    raise ErroAcao("conversa", conversa)
            elif pessoa:
                p = self.pessoa(pessoa)
                c = self._conversa_de(pessoa)
                if not c:
                    if p["grau"] != 1:
                        raise ErroAcao("sem-conexao", pessoa)
                    c = self._nova_conversa(pessoa)
            else:
                raise ErroAcao("dados", "falta conversa ou pessoa")
            if c["patrocinada"]:
                raise ErroAcao("patrocinada", c["id"])
            m = self._nova_mensagem(c, "eu", texto, anexo=meta)
            p = self.pessoas[c["pessoa"]]
            self._registrar("mensagem", para=p["id"], nome=p["nome"], texto=texto, anexo=meta,
                            conversa=c["id"], urn=m["urn"])
            return m

    def abrir_conversa(self, cid, como=None):
        """A tela da conversa foi aberta: registra a abertura e, se estava não lida, a leitura.
        `como` diz por onde (None = a página da conversa; «bolha» = a bolha da área de mensagens)."""
        with self.trava:
            c = self.conversas.get(cid)
            if not c:
                raise ErroAcao("conversa", cid)
            p = self.pessoas[c["pessoa"]]
            extra = {"como": como} if como else {}
            self._registrar("conversa-aberta", para=p["id"], nome=p["nome"], conversa=cid, **extra)
            if c["nao_lida"]:  # suposto: abrir a conversa a marca como lida
                c["nao_lida"] = False
                self._registrar("conversa-lida", para=p["id"], nome=p["nome"], conversa=cid, como="abrir")
            return c

    def marcar(self, cid, lida):
        """Ação da página «Marcar como lida» / «Marcar como não lida» (suposto)."""
        with self.trava:
            c = self.conversas.get(cid)
            if not c:
                raise ErroAcao("conversa", cid)
            p = self.pessoas[c["pessoa"]]
            c["nao_lida"] = not lida
            return self._registrar("conversa-lida" if lida else "conversa-nao-lida", para=p["id"],
                                   nome=p["nome"], conversa=cid, como="botao")

    def nao_lidas(self):
        """Número de conversas não lidas, o que o menu do topo mostra ao lado de «Mensagens» (medido: o
        número aparece no menu mesmo com a aba escondida)."""
        with self.trava:
            return sum(1 for c in self.conversas.values() if c["nao_lida"])

    # ---------- Sales Navigator (décima a décima segunda medidas) ----------
    def lead_de(self, pid):
        """O identificador do lead no Sales Navigator: começa por «ACw» e tem 39 letras (décima medida), diferente do
        endereço comum do perfil; o código depois de NAME_SEARCH tem 4 letras. Os valores saem da chave da pessoa
        (fictícios); a forma do código (só letras) é suposta."""
        h = hashlib.sha256(("lead\x1f" + pid).encode()).digest()
        letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
        n = int.from_bytes(h, "big")
        corpo = ""
        for _ in range(36):
            n, r = divmod(n, len(letras))
            corpo += letras[r]
        codigo = "".join(chr(65 + b % 26) for b in h[-4:])
        return "ACw" + corpo, codigo

    def pessoa_por_lead(self, lead):
        with self.trava:
            return next((p for p in self.pessoas.values() if not p["empresa"] and self.lead_de(p["id"])[0] == lead), None)

    def visitar_lead(self, pid):
        """Abrir a página de um lead conta como visita ao perfil dele (décima medida)."""
        with self.trava:
            p = self.pessoa(pid)
            return self._registrar("visita", para=p["id"], nome=p["nome"], via="sales-lead")

    def acao_sales(self, tipo, pid):
        """Salvar lead ou conectar pelo menu do lead no Sales Navigator: entram no registro (o sistema não deve
        fazer nenhuma das duas; os testes conferem que o registro fica sem elas)."""
        with self.trava:
            p = self.pessoa(pid)
            return self._registrar(tipo, para=p["id"], nome=p["nome"])

    def acao_menu(self, pid, item):
        """Cada item do menu «Mais» do perfil acionado (C34-05; instrumento do teste, a página de verdade não registra
        nada): entra no registro como «menu-item», com o rótulo do item."""
        with self.trava:
            p = self.pessoa(pid)
            return self._registrar("menu-item", para=p["id"], nome=p["nome"], item=str(item or ""))

    def pessoa_por_fsd(self, fsd):
        """A pessoa pelo identificador do perfil que vai no endereço do botão «Enviar mensagem»
        (`recipient=FICT0001`)."""
        with self.trava:
            return next((p for p in self.pessoas.values() if p["urn"].rsplit(":", 1)[-1] == fsd), None)

    # ---------- conversas ----------
    def _conversa_de(self, pid):
        return next((c for c in self.conversas.values() if c["pessoa"] == pid and not c["patrocinada"]), None)

    def _nova_conversa(self, pid, patrocinada=False):
        cid = f"2-FICT{next(self._seq):04d}"
        c = {"id": cid, "pessoa": pid, "patrocinada": patrocinada, "nao_lida": False, "mensagens": []}
        self.conversas[cid] = c
        return c

    def _nova_mensagem(self, conversa, de, texto, hora=None, anexo=None):
        h = self.ler_hora(hora)
        autor = self.eu if de == "eu" else self.pessoas[de]
        m = {"urn": f"urn:li:msg_message:({autor['urn']},{conversa['id']}-m{next(self._seq)})",
             "de": de, "texto": texto, "hora": h.isoformat(), "anexo": anexo}
        conversa["mensagens"].append(m)
        conversa["mensagens"].sort(key=lambda x: x["hora"])
        return m

    def conexoes_ordenadas(self):
        """As conexões da conta, da mais nova para a mais antiga (décima sétima medida), pela data da conexão e,
        no mesmo instante, pela ordem de criação (a mais recente primeiro: suposto)."""
        with self.trava:
            gente = [p for p in self.pessoas.values() if p["grau"] == 1 and not p["empresa"]]
            return sorted(gente, key=lambda p: (p["conectado_em"] or "", p["seq"]), reverse=True)

    def conversas_ordenadas(self):
        with self.trava:
            return sorted(self.conversas.values(),
                          key=lambda c: c["mensagens"][-1]["hora"] if c["mensagens"] else "", reverse=True)

    # ---------- controle de teste (nada daqui entra no registro) ----------
    def aceitar(self, pid, hora=None):
        with self.trava:
            p = self.pessoa(pid)
            c = self.convite_pendente(pid)
            if not c:
                raise ErroAcao("sem-convite", pid)
            c["status"] = "aceito"
            c["hora_aceite"] = self.ler_hora(hora).isoformat()
            p["grau"] = 1
            p["conectado_em"] = c["hora_aceite"]
            return c

    def recusar(self, pid, como="recusado"):
        """O convite some dos pendentes SEM a pessoa virar conexão: recusado por ela ou retirado pela conta (a
        décima quarta medida pede comparar com o aceite; a página depois disso é suposta: volta o controle de
        convidar)."""
        if como not in ("recusado", "retirado"):
            raise ErroAcao("dados", "como: recusado ou retirado")
        with self.trava:
            self.pessoa(pid)
            c = self.convite_pendente(pid)
            if not c:
                raise ErroAcao("sem-convite", pid)
            c["status"] = como
            if como == "retirado":
                c["hora_retirada"] = self.agora().isoformat()
            return c

    def retirar(self, pid):
        """Vigésima quarta medida (20/11/2026): a conta retira o convite ainda pendente pela lista de convites enviados
        (link «Retirar», modal, botão «Retirar»). O convite sai dos pendentes SEM a pessoa virar conexão e guarda a hora
        da retirada, que barra um novo convite à mesma pessoa por 3 semanas (`retirado_ha_pouco`)."""
        with self.trava:
            p = self.pessoa(pid)
            c = self.convite_pendente(pid)
            if not c:
                raise ErroAcao("sem-convite", pid)
            c["status"] = "retirado"
            c["hora_retirada"] = self.agora().isoformat()
            self._registrar("retirada", para=pid, nome=p["nome"], convite=c["id"])
            return c

    def retirado_ha_pouco(self, pid):
        """O convite retirado à pessoa há menos de 3 semanas (21 dias pelo relógio do ensaio), ou None. Vigésima quarta
        medida: «Você pode reenviar um convite 3 semanas após retirá-lo.»; o que a página faz no dia 21 exato é suposto
        (aqui: a partir de 21 dias inteiros, pode)."""
        agora = self.agora()
        for c in reversed(self.convites):
            if c["pessoa"] == pid and c["status"] == "retirado" and c.get("hora_retirada"):
                if agora - ler_iso(c["hora_retirada"]) < timedelta(days=21):
                    return c
                return None
        return None

    def responder(self, pid, texto, hora=None):
        with self.trava:
            p = self.pessoa(pid)
            if not (texto or "").strip():
                raise ErroAcao("dados", "texto vazio")
            c = self._conversa_de(pid)
            if not c:
                if p["grau"] != 1:
                    raise ErroAcao("sem-conexao", pid)
                c = self._nova_conversa(pid)
            m = self._nova_mensagem(c, pid, texto.strip(), hora)
            c["nao_lida"] = True
            return {"conversa": c["id"], **m}

    def semear_mensagem(self, pid, de, texto, hora=None, nao_lida=None):
        """Histórico de partida de uma conversa (de «eu» ou da pessoa), sem entrar no registro. Para montar
        o elenco do ensaio pelo controle. A pessoa precisa ser de 1º grau."""
        with self.trava:
            p = self.pessoa(pid)
            if de not in ("eu", pid):
                raise ErroAcao("dados", "de deve ser «eu» ou o id da pessoa")
            if not (texto or "").strip():
                raise ErroAcao("dados", "texto vazio")
            c = self._conversa_de(pid)
            if not c:
                if p["grau"] != 1:
                    raise ErroAcao("sem-conexao", pid)
                c = self._nova_conversa(pid)
            m = self._nova_mensagem(c, de, texto.strip(), hora)
            if nao_lida is not None:
                c["nao_lida"] = bool(nao_lida)
            return {"conversa": c["id"], **m}

    def criar_patrocinada(self, remetente, texto):
        with self.trava:
            p = self.criar_pessoa(remetente, titulo="Patrocinado", grau=3, empresa=True)
            c = self._nova_conversa(p["id"], patrocinada=True)
            self._nova_mensagem(c, p["id"], texto)
            c["nao_lida"] = True
            return c

    def carregar_elenco(self, elenco, limpar=True):
        """Elenco de uma vez: {conta: {nome, id}, pessoas: [{nome, grau, ...}], lotes: [{prefixo, de, ate, grau}],
        conversas: [{pessoa, de, texto, hora, nao_lida}], patrocinadas: [{remetente, texto}]}. Com `limpar`,
        começa do estado vazio (relógio solto)."""
        if not isinstance(elenco, dict):
            raise ErroAcao("dados", "elenco deve ser um objeto JSON")
        campos = ("nome", "titulo", "grau", "sobre", "destaques", "servicos", "publicacoes", "id",
                  "convite_pendente", "hora_convite", "local", "organizacao", "escola", "seguidores", "conexoes",
                  "conectado_em")
        with self.trava:
            if limpar:
                self.reiniciar(vazio=True)
            if elenco.get("conta"):
                self.trocar_conta(elenco["conta"].get("nome"), elenco["conta"].get("id"))
            criadas = [self.criar_pessoa(**{k: p[k] for k in campos if k in p})["id"]
                       for p in elenco.get("pessoas") or []]
            for lote in elenco.get("lotes") or []:
                criadas += self.criar_lote(**{k: lote[k] for k in ("prefixo", "de", "ate", "grau", "titulo", "conectado_em",
                                                                   "passo_horas") if k in lote})
            for m in elenco.get("conversas") or []:
                self.semear_mensagem(m.get("pessoa"), m.get("de", "eu"), m.get("texto"), m.get("hora"),
                                     m.get("nao_lida"))
            for x in elenco.get("patrocinadas") or []:
                self.criar_patrocinada(x.get("remetente") or "Patrocinador Ficticio", x.get("texto") or "Anúncio fictício.")
            return {"pessoas": criadas, "conversas": len(self.conversas), "conta": self.foto_conta()}

    # ---------- caixa do Sales Navigator (vigésima segunda medida, 20/11/2026) ----------
    def criar_sales_conversa(self, pid, texto, hora=None, assunto=None):
        """A mensagem paga (InMail) já enviada pela pessoa dona da conta, à mão (preparo dos testes: não entra no
        registro). Gasta 1 crédito; a conversa espera a resposta («Aguardando resposta»). O identificador tem a forma
        medida na vigésima sétima medida: letras, números, «-», «_», terminando em «=» (um ou dois). A mensagem paga
        leva o assunto (medido: só na primeira mensagem)."""
        with self.trava:
            p = self.pessoa(pid)
            n = next(self._seq)
            cid = "2-" + base64.urlsafe_b64encode(f"sn-{n:06d}".encode() + b"a" * (1 + n % 2)).decode()
            c = {"id": cid, "pessoa": p["id"], "aceitou": False, "mensagens": []}
            self.sales_conversas[cid] = c
            m = self._sales_mensagem(c, "eu", texto, hora=self.ler_hora(hora) if hora else None)
            m["assunto"] = assunto if assunto is not None else "Conversa de teste"
            self.sales_creditos -= 1
            return copy.deepcopy(c)

    def responder_sales(self, cid, texto, hora=None, marca=True):
        """A pessoa responde na caixa do Sales Navigator: a primeira resposta é o aceite da mensagem paga (a marca
        «Aceitou seu InMail», dentro do item dessa resposta: vigésima nona medida) e devolve o crédito (medido: 49 → 50
        depois da resposta). `marca=False` (só teste): a resposta sai sem a marca e sem aceite, para o controle da
        pessoa que só cita a frase no corpo."""
        with self.trava:
            c = self.sales_conversas.get(cid)
            if not c:
                raise ErroAcao("conversa", cid)
            m = self._sales_mensagem(c, c["pessoa"], texto, hora=self.ler_hora(hora) if hora else None)
            if marca and not c["aceitou"]:
                c["aceitou"] = True
                m["aceitou"] = True
                self.sales_creditos += 1
            return copy.deepcopy(m)

    def _sales_mensagem(self, c, de, texto, hora=None, anexo=None):
        n = len(c["mensagens"]) + 1
        m = {"urn": f"urn:li:sn_message:({c['id']},{n})", "de": de, "texto": texto or "", "anexo": anexo,
             "hora": (hora or self.agora()).isoformat(), "aceitou": False}
        c["mensagens"].append(m)
        return m

    def enviar_sales(self, cid, texto, anexo=None):
        """«Enviar» na caixa do Sales Navigator: texto e anexo saem JUNTOS numa mensagem só. Em conversa em que a pessoa
        já aceitou, é resposta e não gasta crédito (medido); em conversa sem aceite, é outra mensagem paga: gasta 1
        crédito e entra no registro como `sales-inmail` (suposto: não medido)."""
        with self.trava:
            self._checar_avisos("mensagem")
            c = self.sales_conversas.get(cid)
            if not c:
                raise ErroAcao("conversa", cid)
            texto = (texto or "").strip()
            meta = self.ler_anexo(anexo) if anexo is not None else None
            if not texto and not meta:
                raise ErroAcao("dados", "texto vazio e sem anexo")
            m = self._sales_mensagem(c, "eu", texto, anexo=meta)
            p = self.pessoas[c["pessoa"]]
            if c["aceitou"]:
                self._registrar("sales-mensagem", para=p["id"], nome=p["nome"], texto=texto, anexo=meta, conversa=cid, urn=m["urn"])
            else:
                self.sales_creditos -= 1
                self._registrar("sales-inmail", para=p["id"], nome=p["nome"], texto=texto, anexo=meta, conversa=cid, urn=m["urn"])
            return copy.deepcopy(m)

    def sales_conversas_ordenadas(self):
        return sorted(self.sales_conversas.values(), key=lambda c: c["mensagens"][-1]["hora"] if c["mensagens"] else "", reverse=True)

    def foto(self):
        """Cópia de tudo, pronta para JSON."""
        with self.trava:
            return copy.deepcopy({"eu": self.eu, "pessoas": list(self.pessoas.values()),
                                  "sales_conversas": list(self.sales_conversas.values()), "sales_creditos": self.sales_creditos,
                                  "convites": self.convites, "conversas": list(self.conversas.values()),
                                  "enviados": self.enviados(), "registro": self.registro,
                                  "avisos": self.foto_avisos(), "relogio": self.relogio.foto(),
                                  "conta": self.foto_conta()})
