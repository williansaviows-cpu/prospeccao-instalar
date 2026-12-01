# LinkedIn de mentira

Imita as telas do LinkedIn na própria máquina, para que todo teste de envio do sistema de prospecção rode
aqui e nunca no LinkedIn de verdade. Só nomes fictícios. Python 3, só biblioteca padrão, igual no Mac e no
Windows. Nada sai da máquina: os dois servidores escutam só `127.0.0.1`.

O que é medido e o que é suposto em cada tela, e o que falta medir: `TELAS.md`.

## Rodar

```
python servidor.py                       # telas em 8770, controle em 8771, semente 0
python servidor.py --semente 7           # outros nomes internos
python servidor.py --so-com-pagina-a-vista   # a parte de mensagens só monta com a página à vista
python servidor.py --carga-de-mensagens sempre   # a área de mensagens carrega ao abrir (padrão: depois que a aba foi mostrada uma vez, medido)
python servidor.py --porta-telas 8790 --porta-controle 8791 --vazio
```

Ctrl+C para parar. (No Windows, `python`; no Mac, `python3`.)

## Duas portas, separadas

- **Telas** (8770): o que o sistema lê e onde «envia». Páginas: `/feed/`, `/search/results/people/?keywords=`,
  `/in/<id>/`, `/messaging/` (a raiz: no navegador abre sozinha a conversa mais recente e a marca como lida),
  `/messaging/thread/<id>/`, `/messaging/thread/new/[?recipient=…]`, `/mynetwork/invitation-manager/sent/`,
  `/mynetwork/invite-connect/connections/` (a lista de conexões, décima sexta medida), `/checkpoint/challenge/`. Ações da própria página (o que o clique chama):
  `POST /_acoes/convite {pessoa, nota}`, `POST /_acoes/mensagem {texto, conversa | pessoa, anexo?}` (anexo =
  `{nome, tipo, conteudo_base64}`; texto pode ficar vazio se houver anexo), `POST /_acoes/marcar-lida {conversa}`
  e `POST /_acoes/marcar-nao-lida {conversa}`.
- **Página da conversa** (quinta medida, 19/11/2026; ver `TELAS.md`): `/messaging/thread/<id>/` traz a lista
  e a conversa no documento principal, sem raiz separada, e carrega numa aba nunca mostrada; cada item da
  lista é um `<li>` sem link e sem identificador (clicar abre a conversa); o link do participante traz o
  identificador interno do perfil, o mesmo do `recipient` do perfil (sétima medida). **Mensagem nova** (sexta medida): `/messaging/thread/new/` mostra a lista
  sem abrir conversa; com `?recipient=…`, o destinatário posto e a caixa (suposto); em segundo plano,
  opção `carga_mensagem_nova` (`sempre`, padrão suposto, ou `a-vista`). A lista dessas páginas se atualiza
  sozinha (`GET /_dados/lista-medida?ativa=`, que não abre nada). No feed o menu vem sem o número de não lidas.
- **Bolha do perfil** (medida em 19/11/2026; ver `TELAS.md`): o roteiro da página monta a área da bolha numa
  raiz separada aberta de `#interop-outlet`, com as classes `msg-…` medidas, só na página que ficou à vista
  (a carga vale por página); o link «Enviar mensagem» (`/messaging/compose/…`) abre a bolha se a área estiver
  carregada e, se não, leva a `/messaging/thread/new/?recipient=…`. Dados que a área
  lê: `GET /_dados/mensagens` (lista; não abre nada) e `GET /_dados/conversa?recipient=FICT…` (a bolha; abrir
  a bolha de uma conversa que existe é «conversa-aberta», `como: bolha`). Opções novas do controle (`POST
  /opcoes`): `carga_de_mensagens` (`depois-de-mostrada` | `sempre`), `atraso_bolha_ms`, `atraso_botao_ms` e
  `carga_mensagem_nova` (`sempre` | `a-vista`) e `falha` (só para provas da extensão:
  `bolha-destinatario-trocado`, `caixa-altera-texto`, `envio-sem-confirmacao`, `lista-sumida`). A ação de
  mensagem passou a devolver também `conversa`. As ações e o controle que o ensaio do motor usa não mudaram.
  Oitava medida (19/11/2026): `troca_de_conversa` (`sem-recarregar`, padrão medido: clicar no item da lista
  troca o endereço e a conversa sem recarregar o documento; ou `recarrega`) e `atraso_mensagens_ms` (padrão
  250: a conversa mostra a primeira mensagem na hora e as outras uma a uma; 0 = todas de uma vez); na lista
  da página da conversa e da «mensagem nova», o item promovido traz o trecho «Em destaque • …» sem selo; a
  hora fica só no cabeçalho do grupo (`time.msg-s-message-group__timestamp`) e cada mensagem é um `li`.
  Décima segunda e décima terceira medidas (19/11/2026): no perfil, o controle de convidar do dono é um link
  `/preload/custom-invite/?vanityName=<id>` e a mesma página tem botões de convidar OUTRAS pessoas sugeridas
  (o homônimo do dono primeiro, antes no documento); o diálogo do convite abre na raiz separada, nomeia a
  pessoa e, com nota, diz o limite de caracteres (opção `limite_nota`, padrão 300; 200 para a conta grátis)
  com o contador «N de <limite>»; depois do envio, aviso, «Pendente» e «Seguindo», sem recarregar. A página
  de convites enviados tem a estrutura medida (itens `role="listitem"` na coluna `data-testid="lazy-column"`,
  sem `ul`/`li`, contador «Pessoas N», «Enviados há …», «Retirar», a nota abaixo). Cada mensagem da conversa
  é um `div[data-event-urn]` dentro de `li.msg-s-message-list__event`, com a hora do grupo no `li` da primeira
  mensagem do grupo, depois dela. Décima quarta e décima quinta medidas (19/11/2026): o perfil sem `h1`, com o
  nome no `h2` da primeira seção e no título da página («<nome> | LinkedIn»), as linhas do topo (grau «· 1º»,
  cargo, local, «Dados de contato», empresa, escola, seguidores, conexões; campos novos da pessoa `local`,
  `organizacao`, `escola`, `seguidores`, `conexoes`), «Atividades», a opção `carga_do_perfil` (`inteira`, padrão
  suposto, ou `topo-e-atividades`, o medido com a aba escondida); o link de mensagem com `screenContext=
  NON_SELF_PROFILE_VIEW` e `interop=msgOverlay`; `/messaging/compose/…` dá a página inteira de mensagem nova
  (títulos, lista, uma pílula, caixa, botão desligado; depois do envio o endereço vira o da conversa sem
  recarregar); o controle `POST /recusar {pessoa, como: recusado|retirado}` tira o convite dos pendentes sem a
  pessoa virar conexão; na lista de convites enviados o primeiro link do item é o da foto, sem texto; `falha`
  ganhou `perfil-titulo-diferente`, `compose-pilula-de-outra-pessoa` e `compose-duas-pilulas`.
  `falha` ganhou também (décima segunda e décima terceira) `convites-incompletos`, `convites-sumidos`,
  `convite-dialogo-de-outra-pessoa`, `nota-campo-alterado`, `nota-contador-errado` e
  `convite-sem-confirmacao` (só provas da extensão). O acesso de ensaio do motor lê a página de convites e a
  hora pela estrutura nova. Décima sexta medida (19/11 e 20/11/2026): as folhas do topo na ordem medida (nome, os
  dois textos de grau «· 1º» e «• <grau>», um que não aparece na tela, cargo, empresa como link, local, «·»,
  «Dados de contato»); as opções `grau_no_topo` (`um-escondido`, padrão, ou `os-dois-a-vista`, só teste),
  `mensagem_a_quem_nao_e_conexao` (link de mensagem com `recipient` na primeira seção de quem não é conexão,
  como na conta medida; padrão desligada) e `carga_conexoes` (`inteira`, `aos-poucos`, `metade`); com
  `carga_do_perfil` «topo-e-atividades», o convidar e o «Pendente» esperam a página à vista; a lista de conexões
  ordenada por «Adicionados recentemente» (quem aceitou no começo; não é visita); `falha` ganhou
  `conexoes-sumidas`. O acesso de ensaio do motor confere o aceite pela lista de conexões. Décima sétima medida (20/11/2026): a lista
  de conexões na forma medida (contador com ponto de milhar num `p`; coluna sem item de lista; filhos alternando
  o bloco da conexão e o separador; «Conexão feita em <dia> de <mês> de <ano>» em cada bloco; da mais nova para a
  mais antiga; 10 na abertura e 10 por clique no botão «Carregar mais»; rolar não carrega; `main#workspace`); a data
  da conexão de cada pessoa (`conectado_em`, também no lote com `conectado_em` e `passo_horas`); `carga_conexoes`
  passa a `por-botao` (padrão), `metade` e `botao-para`; `atraso_conexoes_ms`; `GET /conexoes-cliques`. **O acesso
  de ensaio do motor passou a ler a forma medida na junção 2** (as conexões carregadas e a busca de 1º grau).
  Décima oitava a vigésima medidas (junção 2): a chave do perfil com símbolo fora do ASCII (codificada no
  endereço, aberta nas duas formas); numa aba nunca mostrada a lista de conexões sem o botão «Carregar mais»
  (`botao_conexoes`: `depois-de-mostrada`, padrão medido, ou `sempre`, só teste); a busca de pessoas só de 1º grau
  pelo nome (`network=%5B%22F%22%5D`); os dois campos de arquivo sem rótulo, a prévia do anexo
  (`atraso_previa_ms`), «Enviar» ligado só com anexo, a mensagem só com anexo sem corpo e com o botão de baixar;
  `falha` `anexo-some-no-envio` (só teste). Tudo em `TELAS.md` (6c). Sales Navigator (nona a décima segunda
  medidas): a busca de pessoas com o total, 25 por página, 2 preenchidos e o resto só rolando com a página à vista,
  a paginação, a página do lead com o menu e o link «Visualizar perfil do LinkedIn», as boas-vindas
  (`sales_boas_vindas_feitas`), `sales_total_texto` (só teste), `atraso_sales_ms`, `atraso_sales_lista_ms` (a lista da caixa que chega depois da página, vigésima sétima medida; falha só de teste `sales-lista-nunca`; `TELAS.md` 6f), `atraso_sales_mensagens_ms` (só teste: as mensagens da conversa da caixa que chegam depois da página; falha só de teste `sales-mensagens-nunca`; a forma da vigésima oitava medida em `TELAS.md` 6h), `campos_mudados` (a versão mudada de cada campo dos itens 86 e 87, com as rotas `/_dados/perfil-topo` e `/_dados/caixa-de-escrever`, e a falha só de teste `mensagem-nao-aparece`; `TELAS.md` 6g) e `GET /lead?pessoa=<chave>`
  (o endereço do lead, só teste). Tudo em `TELAS.md` (6a e 6b). Vigésima terceira e vigésima quarta medidas
  (junção 3): o link «Retirar convite enviado a <nome>» e o modal `dialog` «Retirar convite» na lista de convites
  enviados, a rota da página `POST /_acoes/retirar {pessoa}` (o convite fica «retirado» com `hora_retirada`, registro
  `retirada`), o aviso de retirado, o contador e o item que some; o perfil depois da retirada com o convite no menu
  «Mais» (`convite_no_mais`: `depois-de-retirar`, padrão, ou `sempre`); o convite barrado por 3 semanas (409
  `retirado-ha-pouco`, registro `convite-barrado`, o aviso das 3 semanas); `atraso_retirar_ms`; `endereco_apos_envio`
  (`muda`, padrão, ou `fica`: vigésima quinta medida, só teste); `falha` `retirar-sem-aviso`, `retirar-item-fica` e
  `retirar-modal-de-outro` (só teste). `POST /recusar` com `como: retirado` também guarda a hora da retirada. Tudo em
  `TELAS.md` (6d). Trigésima primeira medida (a conta entrada): `/in/me/` leva ao perfil da conta entrada (`proprio_perfil`:
  `servidor`, padrão, ou `pagina`, com `atraso_proprio_perfil_ms`), o perfil da própria conta sem visita, o cartão lateral do
  feed com o mesmo identificador, e o controle suposto sem conta entrada (`sem_conta`: `entrada`, padrão, a página
  `/login/`, ou `fica`); tudo em `TELAS.md` (6j). Os instrumentos dos testes que faltavam (placar único dos 213 casos;
  só teste, nada medido): o registro `menu-item` de cada item do menu «Mais» acionado (`POST /_acoes/menu`, C34-05); as
  marcas de sigilo em toda página (`marcas_de_sigilo {senha, cookie, sessao}`: um campo de senha preenchido, um cookie que
  a página lê e o cookie da sessão, HttpOnly; C37-02 e C56-01); e a recusa da nota do mês (`notas_por_mes`, padrão sem
  teto, e `recusa_notas_texto`: a nota seguinte volta 409 `notas-do-mes`, registro `convite-recusado`, o texto no aviso
  da raiz separada; C39-07, NÃO medida). Tudo em `TELAS.md` (6k). Medida de 23/11/2026, o diálogo do convite: a frase
  num `span` com filho, o nome completo num `strong`; na terceira medida (14:43), o `span` da frase com cinco nós, um nó
  de texto vazio antes e outro depois (opção `forma_convite`: `frase-entre-nos-vazios`, padrão, medida às 14:43;
  `frase-entre-nos-vazios-zero` e `frase-vazio-antes-do-strong`, só teste; `frase-com-nome-em-strong`, a forma da ordem
  @1, e `frase-numa-folha`, a de antes, por controle); falhas só de teste `convite-dialogo-sem-nome` e
  `convite-dialogo-nome-sem-strong`. Tudo em `TELAS.md` (6l e 6m).
- **Controle** (8771): só para os testes. Nenhuma tela aponta para ele, e as rotas de um não respondem no
  outro (há teste disso).

## O registro (o juiz dos ensaios, observador O1 dos casos)

A página guarda cada coisa que recebe, na ordem (`seq`), com a hora do relógio do ensaio e a conta que estava
entrada: `visita` (abrir `/in/<id>/`), `convite` (com a nota), `mensagem` (destinatário, texto e anexo com nome,
tipo, tamanho e soma sha256; o conteúdo do arquivo não fica guardado), `conversa-aberta` (abrir a conversa),
`conversa-lida` (`como: abrir` ou `como: botao`), `conversa-nao-lida`, `menu-item` (cada item do menu «Mais» do perfil
acionado, com o rótulo; só teste) e `convite-recusado` (a nota recusada pela cota do mês; só teste). Montar o elenco pelo controle não entra
no registro. `enviados` é o mesmo registro, só com convites e mensagens (como na versão 1).

## O relógio do ensaio (observador O5)

Solto (padrão): hora da máquina. `relogio --fixar ISO` para o relógio numa hora; `relogio --adiantar 5h` soma
(parado ou solto); `relogio --soltar` volta à hora da máquina. Telas («Hoje», «Ontem»), registro, convites,
respostas e prazos dos avisos usam esse relógio. `reiniciar` solta o relógio.

## Controle de teste

```
python controle.py estado
python controle.py reiniciar [--vazio]                  # --vazio: elenco vazio, para montar o dos casos
python controle.py elenco --arquivo exemplos/elenco-casos.json [--manter]
python controle.py criar-pessoa --nome "Igor Exemplar" [--id igor] --grau 2 [--convite-pendente] [--titulo T] [--sobre S] [--destaque D] [--servico S] [--publicacao P]
python controle.py lote --prefixo "Contato Fictício" --de 1 --ate 30 --grau 2
python controle.py historico --pessoa carla-modelo --de eu|carla-modelo --texto "Olá" [--hora ISO] [--nao-lida sim]
python controle.py conta [--nome "Conta Fictícia Dois" --id conta-2]
python controle.py conta --sair | --entrar              # sem conta entrada (controle suposto da trigésima primeira medida) e de volta
python controle.py aceitar --pessoa elisa-hipotese [--hora ISO]
python controle.py responder --pessoa elisa-hipotese --texto "Obrigada!" [--hora ISO]
python controle.py criar-patrocinada --remetente "Marca Anunciante" --texto "Oferta"
python controle.py limite ligar|desligar [--ate ISO|5h]
python controle.py verificacao ligar|desligar [--ate ISO|2d]
python controle.py relogio [--fixar ISO] [--adiantar 1d2h] [--soltar]
python controle.py registro [--tipo visita,mensagem] [--dia AAAA-MM-DD] [--desde N] [--para ID]
python controle.py visitas [--dia AAAA-MM-DD] [--para ID]
python controle.py contagem [--dia AAAA-MM-DD]
python controle.py enviados
python controle.py opcoes [--semente S] [--so-com-pagina-a-vista sim|nao]
```

`--controle http://127.0.0.1:PORTA` escolhe outra porta. Exemplos rodados: `provas/exemplos-controle.txt`
(versão 1) e `provas/exemplos-v2.txt` (versão 2, gerado por `python provas/rodar-exemplos-v2.py`, que sobe e
para o servidor em portas livres). Por HTTP (JSON): `GET /estado`, `/enviados`, `/registro`, `/visitas`,
`/contagem`, `/relogio`, `/conta`, `/conexoes-cliques`, `/lead?pessoa=<chave>`; `POST /pessoas`, `/lote`, `/historico`, `/elenco`, `/conta`, `/aceitar`,
`/responder`, `/patrocinada`, `/conta {sair}` e `/conta {entrar}` (a conta entrada; `GET /conta` diz `entrada`), `/sales-conversa {pessoa, texto, hora, assunto}` (a mensagem paga já enviada, gasta 1 crédito), `/sales-responder {conversa, texto, hora, marca}` (a resposta da pessoa na caixa do Sales Navigator: o aceite, que devolve o crédito, com a marca «Aceitou seu InMail» dentro do item da resposta pela vigésima nona medida; `marca: false`, só teste: a resposta sem a marca e sem aceite, para o controle da frase só citada; `TELAS.md` 6i), `/avisos {limite, verificacao, ate}`, `/relogio {fixar, adiantar, soltar}`,
`/opcoes {semente, so_com_pagina_a_vista}`, `/reiniciar {vazio}`.

Estado de partida, sem `--vazio` (fictício, o da versão 1): Ana Exemplo e Bruno Ficticio (1º grau, com conversa;
a de Bruno não lida), Carla Inventada e Elisa Hipotese (2º; Elisa com convite pendente), Daniel Modelo (3º), e uma
conversa patrocinada. O elenco dos casos (`exemplos/elenco-casos.json`) usa os nomes do `casos/LEIA.md`; graus,
títulos e conversas dele são supostos, e cada ensaio os ajusta pelo controle.

## Testes

```
python -m unittest discover -s testes -v     # de dentro desta pasta
```

A nuvem roda os mesmos testes no Mac e no Windows: `.github/workflows/linkedin-de-mentira.yml`.

## Arquivos

`servidor.py` (as duas portas), `estado.py` (pessoas, convites, conversas, registro, relógio, conta, avisos),
`telas.py` (o HTML de cada tela), `nomes.py` (nomes internos pela semente), `estatico/pagina.js`
(cliques, envio com anexo, janela flutuante, marcar não lida, chave da página à vista), `controle.py` (linha de
comando do controle), `exemplos/elenco-casos.json`, `testes/` (`test_mentira.py` da versão 1, `test_v2.py`),
`provas/`.
