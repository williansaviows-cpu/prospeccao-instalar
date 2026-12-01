# Telas do LinkedIn de mentira: o que é medido e o que é suposto

Regra desta tabela: só é «medido» o que tem medida registrada na página de verdade, com a fonte. Tudo o
mais é **suposto**, inclusive o que veio do protótipo da parte 1 sem medida citada (marcado «suposto,
herdado do protótipo»). Nomes, textos de pessoas e mensagens são todos fictícios.

Fontes (lidas em 19/11/2026):

- **[F]** bloco «Fatos para não remedir» do `estado.md` da caixa do projeto (leitura do gerente no Chrome do operador, nada enviado).
- **[C]** `pesquisa/e-conferido-pelo-gerente.md` da caixa do projeto (número do item ou parágrafo).
- **[P1]** `entregas/parte1-acesso.md` da caixa do projeto (seção citada).
- **[M19]** medida do gerente na página de verdade, 19/11/2026 (arquivo `medidas-pagina-de-verdade/2026-11-19-envio-a-mao-contato-1.md` da caixa do projeto: primeira medida às 15:29, segunda às 15:36 e terceira às 15:48, que corrige a segunda). Citada como [M19 §n] (n = item da «Estrutura medida») ou [M19 3ª] (tabela da terceira medida). A quarta (16:20), a quinta (17:13: a extensão 0.4.0 na página de verdade e a página da conversa inteira em segundo plano), a sexta (17:29: a página «mensagem nova») e a sétima (17:54: o link do outro participante) entram como [M19 4ª] a [M19 7ª]; a oitava (18:36 a 18:39: a extensão 0.5.0 na página de verdade, pela ponte) como [M19 8ª]; a décima segunda (19:23 a 19:27: convite sem nota e com nota, à mão, no perfil comum) como [M19 12ª] a décima terceira (19:44: a hora das mensagens recebidas e a lista de convites enviados) como [M19 13ª]; a décima quarta (20:19: como o aceite de um convite aparece) como [M19 14ª] e a décima quinta (20:27 a 20:30: a extensão 0.7.0 na página de verdade, o perfil novo e a primeira mensagem a uma conexão nova) como [M19 15ª]; a décima sexta (19/11 21:35 e 20/11 01:07: a extensão 0.8.0 na página de verdade, o falso aceite, o perfil de quem não aceitou e a lista de conexões) como [M19 16ª].
- **[PA]** protótipo da parte 1: `prototipos/acesso/pagina/index.html` e `prototipos/acesso/extensao/ler-campos.js`. O comentário da página diz «estrutura medida», sem citar a medida; por isso o que vem só daqui é suposto.

Estável em qualquer semente (passo 4): papel (`role`), rótulos (`aria-*`), `data-event-urn`, endereços
(`href`), a classe `msg-s-event-listitem--other`, o id `interop-outlet` e o texto visível. Trocável pela
semente: classes, ids, camadas de `div` (0 a 2 por bloco) e a ordem dos dois painéis da página de mensagens.

## 1. Busca de pessoas — `/search/results/people/?keywords=…`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| A página de busca de pessoas existe e se lê pelo Chrome | medido | [F] «leitura pelo Chrome funciona (busca, …)» |
| Endereço `/search/results/people/` com `keywords` | suposto | — |
| Resultados numa `ul role="list"`, um `li` por pessoa, nome como link `/in/<id>/` | suposto | — |
| Grau de conexão: «• 1º», «• 2º», «• 3º+» visível e «Conexão de 2º grau» para leitor de tela | suposto | — |
| Botão «Conectar» (rótulo «Convidar <nome> para se conectar»), «Mensagem» (rótulo «Enviar mensagem para <nome>») só no 1º grau, «Pendente» desabilitado com convite pendente | suposto | — |
| «Aproximadamente N resultados»; busca por parte do nome ou do título | suposto | — |
| Campo de busca no topo: `form role="search"`, `input aria-label="Pesquisar"` | suposto | — |
| O campo tem `data-testid="typeahead-input"` | medido em 19/11/2026 | [M19 §1] |
| O link «Mensagens» do menu do topo mostra o número de não lidas («1 Mensagens») mesmo com a aba escondida, e volta a «Mensagens» quando não há | medido em 19/11/2026 | [M19, segunda medida e «Mensagem recebida»] |
| No feed o mesmo link vem SEM número havendo não lida (o número depende da página): não é sinal confiável de resposta nova | medido em 19/11/2026 | [M19 4ª] e [M19 5ª] «no feed o link do menu não traz o número» |

## 2. Perfil — `/in/<id>/`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| O perfil se lê pelo Chrome | medido | [F] «(… perfil, …)» |
| Endereço `/in/<id>/` | suposto | — |
| NÃO há título de primeiro nível (`h1`); o nome está num `h2` dentro da PRIMEIRA `section` de `main` e no título da página («<nome> \| LinkedIn») | medido em 19/11/2026, com a aba escondida | [M19 15ª] |
| A primeira `section` traz, em linhas: nome, grau («· 1º»), cargo, local, «Dados de contato», empresa, escola, seguidores, conexões (e conexões em comum, que a mentira não põe) | medido em 19/11/2026 (a ordem e os textos) | [M19 15ª] |
| As FOLHAS do topo, na ordem: nome, DOIS textos de grau («· 1º» e «• 2º», no perfil de quem aceitou e no de quem não aceitou), cargo, a empresa como link, local, um ponto («·»), «Dados de contato»; na mentira, depois: escola, seguidores, conexões | medido em 19/11 e 20/11/2026 (a ordem e os dois graus; a 0.8.0 leu cargo «• 2º» e local «·» nos dois perfis) | [M19 16ª] |
| Um dos dois textos de grau NÃO aparece na tela; QUAL não foi medido (a leitura travou). Na mentira aparece o grau verdadeiro e o outro fica na forma só para leitor de tela (recortado em 1 px): no perfil de 1º grau, «• 2º» escondido; nos outros, «· 1º» escondido. Opção `grau_no_topo` «os-dois-a-vista» (só teste): os dois aparecem e não dá para saber qual vale | medido: os dois textos e que um não aparece; suposto: qual e a forma de esconder | [M19 16ª] |
| Perfil de quem NÃO é conexão com link de mensagem com `recipient` na primeira seção: a conta medida (com Sales Navigator) escreve a quem não é conexão. Na mentira, opção `mensagem_a_quem_nao_e_conexao` (padrão desligada: o que a conta grátis mostra é suposto) | medido na conta do operador | [M19 16ª] |
| Com a aba escondida, no perfil de quem não aceitou, nem o link de convidar nem o de «Pendente» apareceram (com a janela à vista, às 19:26, o «Pendente» estava lá). Na mentira, com `carga_do_perfil` «topo-e-atividades», os dois esperam a página à vista (num `<template>`) | medido | [M19 16ª] |
| Por causa das três linhas acima, «1º grau no texto + link de mensagem + sem convidar nem pendente» acontece num perfil que não aceitou: o sinal de aceite da décima quarta medida NÃO presta (a mentira o reproduz: `TestMedida16.test_sinal_antigo_da_falso_aceite_no_perfil_com_armadilhas`) | medido | [M19 16ª] |
| A forma de cada linha (na mentira, um elemento só de texto cada, em 0 a 2 camadas de `div`); «· 2º» e «· 3º+» na forma do «· 1º»; «Dados de contato» como link; os textos «N seguidores» e «N conexões»; empresa e escola só quando existem | suposto | — |
| Com a aba escondida só carregaram o cartão do topo e «Atividades»; na mentira, `carga_do_perfil` «topo-e-atividades» faz isso (o resto num `<template>` que entra quando a página fica à vista) e «inteira» (padrão, suposto, para os outros testes) põe tudo na hora; o que a página de verdade deixa no lugar das partes que não carregaram é suposto (a mentira deixa um `div` vazio) | medido (o que carregou); o resto suposto | [M19 15ª] |
| As sugestões, com o próprio `h2` («Mais perfis para você»), vêm ANTES da primeira seção no documento: o primeiro `h2` de `main` não é o nome | suposto (o caso difícil de propósito) | — |
| Defeito de prova «perfil-titulo-diferente» (só teste): o título da página é de outra pessoa (o título velho de uma página que trocou de perfil sem recarregar) | da mentira, para provar a extensão | — |
| O controle de convidar do DONO do perfil é um LINK `a[href*="/preload/custom-invite/"]` com `?vanityName=<endereço do perfil>` e o rótulo «Convidar <nome> para se conectar» (texto «Conectar» suposto); clicar não troca o endereço | medido em 19/11/2026 | [M19 12ª] |
| O mesmo link aparece 1 vez com a janela escondida e 3 vezes com ela à vista; a mentira põe 1 | medido (a repetição); a mentira com 1, escolha | [M19 12ª] |
| Na mesma página, BOTÕES «Convidar <outra pessoa> para se conectar» nas sugestões | medido em 19/11/2026 | [M19 12ª] |
| Quem aparece nas sugestões (até 3 pessoas que ainda não são conexão, o homônimo do dono primeiro), o título «Mais perfis para você» e a ordem no documento (as sugestões ANTES do perfil, mostradas depois por `order`, o caso mais difícil para quem acha pelo primeiro «Convidar») | suposto | — |
| Depois do convite: o link do dono vira o link «Pendente; clique para retirar o convite enviado a <nome>»; o botão «Seguir» vira «Seguindo»; a página NÃO recarrega | medido em 19/11/2026 (o destino do link «Pendente» e o rótulo de «Seguir», supostos) | [M19 12ª] |
| Com conexão de 1º grau, no lugar do controle de convidar, o link «Enviar mensagem» | medido (o link) | [M19 §2] |
| Classes embaralhadas (trocáveis pela semente) e atributos `data-testid` (`lazy-column`, `expandable-text-box`) | medido em 19/11/2026 | [M19 §1] |
| O botão «Enviar mensagem» (1º grau) é um link `a[href*="/messaging/compose/"]` com `profileUrn`, `recipient` (`ACoA…`; na mentira `FICT…`), `screenContext=NON_SELF_PROFILE_VIEW` e `interop=msgOverlay`; há outros iguais na página (o do topo, fora de `main`, e os de cartões de outras pessoas); o primeiro dentro de `main` com esse texto é o do perfil (num perfil de 1º grau) | medido em 19/11/2026 | [M19 §2] e [M19 15ª] (os quatro campos) |
| Que o link de mensagem do dono mora DENTRO da primeira `section`; num perfil que não é de 1º grau, os links «Enviar mensagem» de `main` são só os dos cartões de outras pessoas | suposto | — |
| Aceite (a pessoa aceitou o convite): o perfil passa a «· 1º», somem o link de convidar e o de «Pendente», e aparece o link de mensagem com `recipient=ACoA…`; na lista de convites enviados o item some e «Pessoas N» baixa um | medido em 19/11/2026 | [M19 14ª] |
| Convite recusado pela pessoa ou retirado pela conta (controle `/recusar`, `como` «recusado» ou «retirado»): o item some dos pendentes e o perfil NÃO vira 1º grau (volta o controle de convidar) | suposto (some: dito na medida como «também some: não medido»; o perfil depois, suposto) | [M19 14ª] |
| Rótulo «Enviar mensagem para <nome>» no link; quantos cartões há e onde | suposto | — |
| Seções com `h2`: «Destaques», «Sobre», «Serviços», «Atividades» (publicações em `article` com `time`); seção vazia não aparece, salvo «Atividades» («Nenhuma publicação recente») | o nome «Atividades» medido em 19/11/2026 ([M19 15ª]); o resto suposto | [M19 15ª] |
| A janela flutuante de mensagem vive numa camada separada, `#interop-outlet` | medido | [F] «a janela flutuante de mensagens vive em camada separada (`#interop-outlet`)» |
| Essa camada é uma raiz separada ABERTA (shadow root, modo aberto); dentro dela as classes são legíveis (`msg-…`) | medido em 19/11/2026 | [M19 §3] |
| A área de mensagens só é carregada depois que a aba foi mostrada uma vez; numa aba nunca mostrada a raiz existe, com filhos, mas sem elemento de mensagem, e o clique em «Enviar mensagem» leva a `/messaging/thread/new/?recipient=…`, onde nada monta; depois de carregada, a conversa abre, lê e envia mesmo com a aba escondida | medido em 19/11/2026 | [M19 3ª] (2 de 2 abas nunca mostradas vazias; 1 de 1 carregada depois do Chrome à frente; 1 de 1 envio com a aba escondida) |
| A carga da área vale POR PÁGINA carregada e pede a aba ATIVA na janela (a página diz `visible`): aba em segundo plano, com ou sem o Chrome à frente, não carrega; a mesma página, depois, em segundo plano, continua carregada; a página recarregada em segundo plano não carrega de novo. Na mentira: só a página que ficou `visible` carrega (sem memória da aba) | medido em 19/11/2026 | [M19 5ª] tabela «O que dispara a carga da bolha» |
| Bolha `.msg-overlay-conversation-bubble` (nova: `--is-compose`, título «Nova mensagem»); destinatário em `.artdeco-pill__text`; caixa `.msg-form__contenteditable` com rótulo «Escreva uma mensagem»; botão `.msg-form__send-button` desligado até a caixa ter texto, ligando um instante depois; anexo `.msg-form__attachment-upload-input`; lista `.msg-s-message-list`; mensagem `.msg-s-event-listitem` com `data-event-urn`; corpo `.msg-s-event-listitem__body`; a do outro com `--other`; indicador `.msg-s-event-with-indicator__sending-indicator--sent` com título «Enviado em <data> às <hora>»; hora do grupo `.msg-s-message-group__timestamp`; meta do grupo `.msg-s-message-group__meta`; dia `.msg-s-message-list__time-heading` («HOJE») | medido em 19/11/2026 | [M19 §4 e «Mensagem recebida»] |
| Rótulos dos botões da bolha: «Feche sua conversa com …», «Minimizar conversa com …», «Anexar arquivo à conversa com …», «Anexar imagem à conversa com …», «Responder a esta mensagem» | medido em 19/11/2026 | [M19 «Mensagem recebida»] |
| Depois do envio a bolha troca o título para o nome do destinatário e a caixa esvazia | medido em 19/11/2026 | [M19 §5] |
| A caixa da bolha tem `role="textbox"`; o botão de enviar tem o texto «Enviar» e `type="submit"`; o tempo até a bolha montar (padrão 400 ms; medido «até 11 s») e até o botão ligar (padrão 150 ms) | suposto (tempos: opções do controle) | [M19 3ª] dá só o «até 11 s» |
| A lista minimizada de conversas na raiz (`msg-overlay-list-bubble`, itens e marcas) | suposto | [M19 3ª] só contou «112 elementos» e «lista minimizada» |

## 3. A raiz de mensagens — `/messaging/`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Abrir `/messaging/` sem conversa no endereço abre sozinha a conversa mais recente e a marca como lida | medido em 19/11/2026 | [M19 5ª] «CUIDADO medido» |
| Na mentira: o roteiro da página troca o endereço para `/messaging/thread/<mais recente>/`, que abre e marca como lida (registro `conversa-aberta` e `conversa-lida`) | suposto (a forma: se a página de verdade troca o endereço ou abre sem trocar) | — |
| O servidor entrega na raiz a lista antiga (links `/messaging/thread/<id>/`, `aria-label="Lista de conversas"`), que só o leitor do ensaio do motor (sem roteiro) usa; o navegador sai dela na hora | peça de ensaio, não imita a página de verdade | — |
| Cada item mostra «Você:» ou o nome de quem escreveu por último | medido | [F] «a lista mostra «Você:» ou o nome de quem escreveu por último» |
| A página inteira de mensagens NÃO vive em `#interop-outlet` | medido | [F] e [M19 5ª] «sem `#interop-outlet`» |
| O título da página fala de mensagens | medido | [P1] Prova, `titulo_de_mensagens: true` |

## 3a. A lista de conversas na página da conversa e na «mensagem nova»

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Lista `ul.msg-conversations-container__conversations-list` no documento principal | medido em 19/11/2026 | [M19 5ª] «Estrutura» |
| Item `li.msg-conversation-listitem` com atributos só `id`, `class` e `tabindex`, SEM link e sem identificador da conversa | medido em 19/11/2026 | [M19 5ª] |
| Hora `.msg-conversation-listitem__time-stamp` (texto: hora de hoje ou dia) | medido (a classe); o texto da hora e o `datetime`, supostos | [M19 5ª] |
| Trecho `.msg-conversation-card__message-snippet` no formato «<primeiro nome>: <texto>» («Você: …» quando a última é da conta) | medido em 19/11/2026 | [M19 4ª] e [M19 5ª] |
| A conversa aberta marcada por `.msg-conversation-listitem__active-text` («Conversa ativa») | medido em 19/11/2026 | [M19 5ª] |
| Não lida: `.msg-conversation-card__unread-count` com o selo `notification-badge--show` e o texto «N nova notificação» | medido (na bolha, [M19 4ª]; a classe do contador também na página, [M19 5ª]); o número e o texto na página, supostos | [M19 4ª], [M19 5ª] |
| Nome do participante em `.msg-conversation-card__participant-names` | medido na bolha [M19 4ª]; na página, suposto | — |
| Item promovido: o trecho começa por «Em destaque •» (a mentira põe «Em destaque • <texto>» e nenhum selo) | medido em 19/11/2026 | [M19 8ª] (1 de 8 itens) |
| Selo «Patrocinado» no item da conversa patrocinada | não visto na página de verdade (a mentira não o põe mais na lista desta página) | [M19 8ª] |
| Clicar no item troca o endereço para `/messaging/thread/<id>/` SEM recarregar (a origem de tempo do documento fica a mesma); na mentira, opção `troca_de_conversa`: «sem-recarregar» (padrão) ou «recarrega» | medido em 19/11/2026 | [M19 8ª] |
| Depois da troca, as mensagens da conversa aparecem aos poucos (medido: 1 de 7 em 0,1 s, as 7 em 5 s); na mentira, a primeira na hora e cada uma das outras depois de `atraso_mensagens_ms` (padrão 250; 0 = todas de uma vez), também ao abrir a página da conversa direto | medido (na troca); o ritmo e a abertura direta, supostos | [M19 8ª] |
| A lista se atualiza sozinha quando chega mensagem (na mentira, a cada 1 s, por `/_dados/lista-medida`, que não abre nada) | suposto | — |
| Ordem da mais recente | suposto | — |

## 3b. Mensagem nova — `/messaging/thread/new/`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Sem destinatário no endereço: a lista (20 itens na medida) sem NENHUMA conversa aberta (0 «Conversa ativa», 0 mensagens), o campo de destinatário e a caixa; as não lidas ficam como estavam | medido em 19/11/2026, com a aba à vista | [M19 6ª] |
| Em segundo plano (aba nunca mostrada) | NÃO medido: na mentira, `carga_mensagem_nova` «sempre» (padrão, suposto: monta) ou «a-vista» (só monta depois que a página ficou à vista: o que a medida das 15:37 viu, com destinatário no endereço, numa aba nunca mostrada) | [M19 2ª] e [M19 6ª] «Falta repetir» |
| Rótulo do campo de destinatário «Digite um nome ou vários nomes» | suposto | — |
| Com `?recipient=<id do perfil>` (para onde o CLIQUE no link «Enviar mensagem» levou com a área da bolha sem carregar, [M19 2ª]): o destinatário já posto em `.artdeco-pill__text`, a caixa e o botão | suposto (a pílula medida é a da bolha) | — |

## 3c. Mensagem nova pelo endereço do link do perfil — `/messaging/compose/?profileUrn=…&recipient=…`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Abrir o endereço do link «Enviar mensagem» do perfil dá uma página inteira e o endereço fica em `/messaging/compose/…` (não passa por `/messaging/thread/new/`) | medido em 19/11/2026, janela à vista ao abrir | [M19 15ª] |
| Os títulos «Lista de conversas» e «Mensagem nova»; a lista de conversas; a área «Inserir destinatários da mensagem» com UMA pílula (`button.artdeco-pill` com `span.artdeco-pill__text` = o nome) e a linha «Conexão de 1º grau»; a caixa `.msg-form__contenteditable` («Escreva uma mensagem») e o botão `.msg-form__send-button` desligado | medido em 19/11/2026 | [M19 15ª] |
| Depois do envio: o endereço passa a `/messaging/thread/<id novo>/` SEM recarregar; 1 mensagem com `data-event-urn`, o indicador «Enviado em …», a hora do grupo e o título da conversa com o nome do destinatário | medido em 19/11/2026 | [M19 15ª] |
| A área como `section` com esse rótulo (`aria-label`); a linha do grau como texto solto; a página montar numa aba NUNCA mostrada do começo ao fim (na mentira segue `carga_mensagem_nova`, como a «mensagem nova») | suposto | [M19 15ª] «página nunca mostrada do começo ao fim: NÃO medido» |
| Defeitos de prova (só teste): «compose-pilula-de-outra-pessoa» (a pílula, e o envio, são de outra pessoa de 1º grau) e «compose-duas-pilulas» (duas pílulas: a pedida e outra) | da mentira, para provar a extensão | — |

## 4. Conversa — `/messaging/thread/<id>/`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| A página da conversa carrega TUDO no documento principal (sem `#interop-outlet`), numa aba nunca mostrada, com o Chrome em segundo plano: lista, mensagens, caixa e botão; envia assim | medido em 19/11/2026 | [M19 5ª] (20 itens, 4 mensagens, envio às 17:12) |
| Abrir `/messaging/thread/<id>/` abre só a conversa pedida; o identificador da conversa está no endereço | medido em 19/11/2026 | [M19 5ª] |
| Título da conversa `.msg-entity-lockup__entity-title` | medido em 19/11/2026 | [M19 5ª] |
| Link `a.msg-thread__link-to-profile` para o perfil do participante na forma `/in/<identificador interno>/` (na verdade começa por `ACo…`; na mentira, `FICT…`), o mesmo identificador do `recipient` do link «Enviar mensagem» do perfil | medido em 19/11/2026 | [M19 7ª] |
| O título fica dentro desse link | suposto | — |
| Mensagens `msg-s-event-listitem` (do outro `--other`) com `data-event-urn`, corpo `.msg-s-event-listitem__body`, caixa `.msg-form__contenteditable` com o rótulo «Escreva uma mensagem», botão `.msg-form__send-button`, indicador «Enviado em …» (`.msg-s-event-with-indicator__sending-indicator--sent`) | medido em 19/11/2026 (os mesmos nomes da bolha) | [M19 5ª] |
| A conversa se lê; o botão de responder, escrever e apagar funcionam | medido | [F] «(… conversa, botão de responder, escrever e apagar; nada enviado)» |
| Cada mensagem tem `data-event-urn` | medido | [F] «cada mensagem tem `data-event-urn`» |
| As do outro têm a classe `msg-s-event-listitem--other` | medido | [F] «as do outro têm a classe `msg-s-event-listitem--other`» |
| A classe do outro está no mesmo elemento que o `data-event-urn` | suposto, herdado do protótipo | [PA] |
| Formato do urn `urn:li:msg_message:(urn:li:fsd_profile:<id>,<id>)` | medido em 19/11/2026 | [M19 §4] |
| O segundo identificador do urn é `<conversa>-m<n>` | suposto, herdado do protótipo | [PA] |
| A mensagem enviada traz o indicador com o título «Enviado em <data> às <hora>» | medido em 19/11/2026 (na bolha e na página da conversa) | [M19 §4], [M19 8ª] |
| A hora mora na hora do grupo (`time.msg-s-message-group__timestamp`, uma por grupo, «15:47»), não na mensagem; o dia em `.msg-s-message-list__time-heading` | medido em 19/11/2026; o atributo `datetime` da hora do grupo, suposto | [M19 8ª], [M19 «Mensagem recebida»] |
| Cada mensagem é um `div[data-event-urn]` dentro de um `li.msg-s-message-list__event`; a hora do grupo fica DENTRO do `li` da PRIMEIRA mensagem do grupo e vem DEPOIS do elemento da mensagem na ordem do documento; as mensagens seguintes do mesmo grupo têm `li` próprio SEM hora (valem a do `li` anterior que tem) | medido em 19/11/2026 | [M19 13ª] |
| Caixa de escrever `role="textbox"`, `contenteditable="true"`, `aria-multiline="true"` (o rótulo «Escreva uma mensagem» é medido, linha acima) | suposto, herdado do protótipo | [PA]; [P1] não achou a caixa na página de verdade (aba escondida) |
| Botão «Enviar» (`type="submit"`) ao lado da caixa | suposto | — |
| Grupos: o nome do autor e a hora no `li` da primeira mensagem (medido, linha acima); o que faz um grupo (mensagens seguidas do mesmo autor, no mesmo dia, até 10 minutos entre uma e a próxima) | suposto | — |
| Cabeçalhos de data: «Hoje», «Ontem», «12 de nov.», «12 de nov. de 2025» em `h3 > time` | suposto | — |
| Botão de enviar desligado até a caixa ter texto | medido em 19/11/2026 (na bolha) | [M19 §4]; na página da conversa, suposto |
| Depois de enviar, a mensagem nova entra na lista sem recarregar a página | suposto (até a versão 2 era «a página recarrega», também suposto) | — |

## 5. Conversa patrocinada — `/messaging/thread/<id>/` de anunciante

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Não tem caixa de resposta | medido | [F] «conversa patrocinada não tem caixa de resposta» |
| Rótulo «Patrocinado» na lista e na conversa; botão-link «Saiba mais»; chega como não lida | suposto | — |
| Remetente é empresa, fora da busca de pessoas | suposto | — |

## 6. Convite com e sem nota — no perfil (décima segunda medida) e na busca (suposto)

No perfil (`/in/<id>/`), pelo link do dono (seção 2) ou por um botão de sugestão:

| Item | Medido ou suposto | Fonte |
|---|---|---|
| O diálogo abre DENTRO da raiz separada de `#interop-outlet` (a mesma da bolha de mensagens), com `aria-labelledby="send-invite-modal"`, e abre com a janela escondida | medido em 19/11/2026 | [M19 12ª] |
| Se o diálogo depende da carga da área de mensagens (a mentira o abre sempre) | suposto | — |
| Texto: «Adicionar nota ao seu convite? Adicione uma nota para personalizar seu convite a <nome>.»; botões «Fechar», «Adicionar nota», «Enviar sem nota» (`aria-label="Enviar sem nota"`) | medido em 19/11/2026 (os rótulos dos outros dois, supostos); a forma da frase mudou nas medidas de 23/11/2026: ver 6l e 6m (a forma de antes fica por controle) | [M19 12ª] |
| O papel `role="dialog"` e o título em `h2#send-invite-modal` | suposto | — |
| «Adicionar nota» troca o conteúdo do MESMO diálogo: «Adicione uma nota ao seu convite. Restrinja a nota pessoal a <limite> caracteres.», campo `textarea#custom-message` (`name="message"`, `minlength=1`), contador «N de <limite>», botões «Cancelar a inclusão da nota» e «Enviar convite» (desligado com o campo vazio) | medido em 19/11/2026 | [M19 12ª] |
| O limite: 300 na conta medida (com Sales Navigator); 200 na conta grátis pela página oficial; opção `limite_nota` da mentira (padrão 300); o servidor recusa nota maior (`nota-longa`, «<tamanho> > <limite>») | 300 medido; 200 da página oficial, não medido na tela; a recusa do servidor, suposta | [M19 12ª] |
| O campo sem `maxlength`; o que o contador conta (a mentira: o tamanho do texto em unidades do navegador) | suposto | — |
| Digitar com `document.execCommand('insertText')` no campo em foco funciona: o valor fica idêntico, o botão liga | medido em 19/11/2026 | [M19 12ª] |
| Depois do envio: o diálogo fecha; o aviso «Convite enviado a <primeiro nome>.»; o link do dono vira «Pendente…»; «Seguir» vira «Seguindo» | medido em 19/11/2026 | [M19 12ª] |
| O lugar do aviso (a mentira o põe na região de avisos da raiz separada, `role="alert"`) e quanto tempo ele fica | suposto | — |

Na busca (`/search/results/people/`), a forma antiga, não medida:

| Item | Medido ou suposto | Fonte |
|---|---|---|
| A conta do operador é gratuita (sem Premium nem Sales Navigator) | medido (fato da conta, não da tela) | [F] «conta dele no LinkedIn é gratuita»; [C] item 15 |
| Diálogo `role="dialog"` «Convidar para se conectar», título «Adicionar uma nota ao convite?» | suposto | — |
| Botões «Adicionar nota» (rótulo «Adicionar uma nota»), «Enviar sem nota», e, com nota, campo `textarea aria-label="Nota do convite"` e botão «Enviar» (rótulo «Enviar convite») | suposto | — |
| Nota de até 300 caracteres (`maxlength`) | suposto | — |
| Depois do envio, o botão vira «Pendente» | suposto | — |
| A página de convites enviados existe e lista os pendentes | medido (existência e contagem) | [C] parágrafo «Medido na máquina»: «página de convites enviados lida pela sessão dele (1 convite pendente)» |
| Endereço `/mynetwork/invitation-manager/sent/`; título «Gerenciar convites»; abas «Recebidos» e «Enviados»; contador «Pessoas N» | medido em 19/11/2026 (com a aba escondida) | [M19 13ª] |
| Cada convite é um `div[role="listitem"]` dentro de `div[data-testid="lazy-column"]`, SEM `ul` nem `li`, com o link do perfil `a[href*="/in/<endereço>/"]`, o nome, o cargo, «Enviados há <tempo>», o controle «Retirar» (não é `button`) e, quando o convite foi com nota, a nota inteira logo abaixo | medido em 19/11/2026 | [M19 13ª] |
| O nome do convite NÃO vem no texto do primeiro link do perfil do item (a extensão 0.7.0 leu o nome vazio por ele); na mentira o primeiro link é o da foto, sem texto, e o nome vem num segundo link para o mesmo perfil | medido (o nome vazio pela regra antiga); a forma, suposta | [M19 15ª] |
| A forma do controle «Retirar» (na mentira, um bloco de texto que se pode focar), o formato do tempo além de «há» («há 1 minuto», «há 2 horas», «há 3 dias»), o texto da página sem convite («Nenhum convite pendente») e se a coluna mostra todos os convites de uma vez (a mentira mostra; com muitos, não medido: o nome «lazy-column» sugere carga aos poucos) | suposto | — |
| Defeitos de prova (só teste, pelo controle `/opcoes`, `falha`): «convites-incompletos» (o contador diz N e falta um item), «convites-sumidos» (a coluna não aparece), «convite-dialogo-de-outra-pessoa», «nota-campo-alterado» (a página troca a primeira letra da nota), «nota-contador-errado» (o contador soma 1), «convite-sem-confirmacao» (o diálogo fecha e nada sai), e da décima quinta medida «perfil-titulo-diferente», «compose-pilula-de-outra-pessoa» e «compose-duas-pilulas» | da mentira, para provar a extensão | — |

## 6a. Lista de conexões — `/mynetwork/invite-connect/connections/` (décima sexta e décima sétima medidas)

| O que a tela mostra | Situação | Fonte |
|---|---|---|
| A lista de conexões, ordenada por «Adicionados recentemente», traz o endereço do perfil de quem aceitou (no começo dela) e não traz o de quem não aceitou; abri-la não abre o perfil de ninguém (não é visita) | medido em 19/11 e 20/11/2026 | [M19 16ª] e [M19 17ª] |
| A lista de convites enviados traz quem não aceitou e não traz quem aceitou | medido | [M19 16ª] e [M19 13ª] |
| O contador é um `p` com «<N> conexões», com ponto de milhar («1.087 conexões») | medido em 20/11/2026 (aba escondida) | [M19 17ª] |
| A coluna é `main [data-testid="lazy-column"]`, SEM nenhum `[role="listitem"]`; os filhos diretos dela alternam o bloco da conexão (`div` com 3 links) e um separador (`div` sem link); 10 conexões na abertura = 20 filhos | medido | [M19 17ª] |
| O bloco: o link da foto para `/in/<chave>/` (sem texto), o link do nome para o mesmo endereço (com texto) e as folhas, na ordem: `p` com o nome, `span` com o cargo, `p` «Conexão feita em <dia> de <mês por extenso> de <ano>», `span` «Enviar mensagem» | medido | [M19 17ª] |
| O terceiro link do bloco ser o de mensagem (`/messaging/compose/…`, como o do perfil) com a folha «Enviar mensagem» dentro; o nome dentro do link do nome; o aninhamento de cada folha (0 a 2 camadas pela semente) | suposto (a medida contou 3 links e listou as folhas) | — |
| A ordem é da mais nova para a mais antiga, pela data de cada bloco (70 lidas, sem inversão). Na mentira: a data da conexão de cada pessoa (`conectado_em`: a hora do aceite, a dada no elenco ou no lote com `conectado_em` e `passo_horas`, ou, sem nada, 400 dias antes de criada); no mesmo instante, a criada depois primeiro (suposto) | medido (a ordem e a data); o desempate, suposto | [M19 17ª] |
| Mais conexões só pelo botão «Carregar mais» (`button` dentro de `main`, texto exato): 10 por clique, em menos de 3 s, também com a aba escondida; rolar a janela não carrega nada; quem rola é `main#workspace` | medido (6 cliques seguidos) | [M19 17ª] |
| O fim da lista: na mentira o botão some quando a última conexão apareceu | suposto (não medido: «o botão some? o número de blocos chega ao contador?») | — |
| O tempo de cada clique: `atraso_conexoes_ms` (padrão 600 ms; a medida diz «menos de 3 s») | suposto (o número) | — |
| Opções de prova (só teste): `carga_conexoes` «por-botao» (padrão, medido; «inteira» é o nome antigo e vira este), «metade» (o botão some na metade e o contador diz mais) e «botao-para» (o botão fica e, do segundo clique em diante, nada chega); `falha` «conexoes-sumidas» (a coluna não aparece); o controle `GET /conexoes-cliques` conta os cliques que a página recebeu | da mentira, para provar a extensão | — |

## 6c. Décima oitava a vigésima medidas (20/11/2026): anexo, chave com símbolo, aba nunca mostrada, busca de 1º grau

| O que a mentira faz | Origem | Teste |
|---|---|---|
| Chave do perfil com símbolo fora do ASCII (`®`): a página escreve o endereço codificado (`%C2%AE`) e abre pela forma legível, pela codificada e com maiúsculas | medido (20ª) | `TestMedidas18a20.test_m20_chave_com_simbolo_nas_duas_formas` |
| Lista de conexões numa aba nunca mostrada: só as 10 primeiras e NENHUM botão «Carregar mais»; o botão vem num modelo e o roteiro da página o põe quando a página fica à vista pela primeira vez (300 ms; medido «em 1 s»). Opção `botao_conexoes` «sempre» (só teste): a janela que foi mostrada ao ser criada (a 17ª medida, contaminada) | medido (20ª) | `test_m20_aba_nunca_mostrada_sem_botao_carregar_mais`; extensão `conexoes-alem-das-carregadas` |
| Busca de pessoas só de 1º grau pelo nome (`network=%5B%22F%22%5D`): cartões `main [role="listitem"]` com o link `/in/<chave>` e «• 1°»; nenhum: «Nenhum resultado». Monta numa aba nunca mostrada. Supostos: o casamento do nome (pedaço, sem maiúscula), homônimos, nome com acento, o resto do cartão | medido (20ª) | `test_m20_busca_de_primeiro_grau_pelo_nome` |
| Formulário de mensagem: dois campos de arquivo `msg-form__attachment-upload-input hidden`, sem rótulo, o primeiro `image/*`, o segundo `image/*,.ai,.psd,.pdf,…`; os rótulos nos botões «Anexar imagem/arquivo à conversa com <nome>» | medido (18ª) | `test_m18_dois_campos_sem_rotulo_e_a_lista_da_previa` |
| Prévia em `div.msg-form__attachment-list` › `figure` com `h3` nome, `span` «N b», `p` «Anexo» e botão de tirar sem rótulo; o campo fica vazio; «Enviar» ligado só com anexo; tirar desliga. Supostos: um anexo por vez, arquivo que o campo não aceita ignorado, o tempo (`atraso_previa_ms`, 300) | medido (18ª) | extensão `anexo-forma-medida` |
| Mensagem só com anexo: sem corpo de texto; botão `msg-s-event-listitem__download-attachment-button` com `p.ui-attachment__filename`, `p.ui-attachment__filesize` («785 B») e «Baixar»; sem `[role="group"]`. A prévia sai da caixa depois do envio. Supostos: a recebida na mesma forma; acima de 1 KB; a bolha segue na forma antiga | medido (19ª) | `test_m19_mensagem_so_com_anexo_sem_corpo`; extensão `anexo-so-arquivo` |
| `falha` «anexo-some-no-envio» (só teste): a mensagem sai sem o anexo | defeito de propósito | extensão `anexo-sem-nome-na-mensagem` |

## 6d. Vigésima terceira e vigésima quarta medidas (20/11/2026): retirar o convite e o convite depois da retirada

| O quê | Situação | Fonte |
|---|---|---|
| Na lista de convites enviados, o controle «Retirar» de cada convite é um LINK (`a`), `aria-label` «Retirar convite enviado a <nome>», `href` da página inicial; o clique abre o modal sem navegar | medido | [M19 23ª] |
| O modal é um `dialog` aberto no próprio documento (não na raiz separada); fundo atrás `rgba(0, 0, 0, 0.75)`; caixa branca, raio 8px, sombra `rgba(140,140,140,0.2) 0 0 1px 0, rgba(0,0,0,0.3) 0 4px 12px 0`, sem borda, 320px de largura (máximo: a janela) | medido (janela de 564×507) | [M19 23ª] |
| Cabeçalho de 50px, recuo `12px 48px 12px 24px`, linha de baixo; título «Retirar convite» 20px/25px, peso 600; «Fechar» 32×32, raio 24px, no canto | medido | [M19 23ª] |
| Texto «Caso retire o convite agora, você não poderá reenviá-lo à mesma pessoa por até 3 semanas.» (12px/15px) | medido | [M19 23ª] |
| Botões «Cancelar» (contorno azul) e «Retirar» (fundo `rgb(10,102,194)`), 32px, raio 24px, recuo `4px 16px`, 16px peso 600, à direita, 8px entre eles | medido | [M19 23ª] |
| «Cancelar» fecha o modal e a página não muda | medido | [M19 23ª] |
| «Retirar»: o modal fecha; o contador desce um («Pessoas 2» → «Pessoas 1»); o item sai sem recarregar; o aviso «O convite enviado a <primeiro nome> foi retirado.» | medido (4 s depois) | [M19 24ª] |
| O tempo até o aviso e o sumiço (300 ms aqui, `atraso_retirar_ms`); o lugar do aviso (aqui uma região do documento com papel de alerta); o texto da lista quando o último convite sai | suposto | — |
| O perfil depois da retirada: «Enviar mensagem», «Mais» e «Seguir <nome>»; sem o link de convite; no menu «Mais», o item «Convidar <nome> para se conectar» (um `div` do menu com `aria-label`), ao lado de «Ver no Sales Navigator», «Enviar perfil em uma mensagem», «Salvar como PDF», «Seguir», «Denunciar», «Bloquear» e «Sobre este usuário» | medido (janela à vista) | [M19 24ª] |
| O papel «menu»/«menuitem», os rótulos dos outros itens iguais ao texto, o texto visível do item de convidar («Conectar»), o menu fora do documento até o clique; quando o convite mora no menu fora do caso medido (`convite_no_mais`: `depois-de-retirar`, padrão, ou `sempre`, só teste) | suposto | — |
| Clicar em «Convidar…» com o convite retirado há menos de 3 semanas: nenhum diálogo e o aviso «O convite não foi enviado a <primeiro nome>. Você pode reenviar um convite 3 semanas após retirá-lo.»; nada sai | medido | [M19 24ª] |
| A conta das 3 semanas como 21 dias inteiros pelo relógio do ensaio; depois delas, o item abre o diálogo do convite de sempre; o convite pelo menu põe o «Pendente» no lugar do botão «Mais» | suposto | — |
| O servidor também barra o convite antes das 3 semanas (`/_acoes/convite` devolve 409 `retirado-ha-pouco` e registra `convite-barrado`) | da mentira (para provar que nada sai) | — |
| `falha` (só teste): `retirar-sem-aviso` (o item some, sem aviso e sem retirar), `retirar-item-fica` (o aviso, sem o item sair e sem retirar), `retirar-modal-de-outro` (o modal que abre tem outro título) | da mentira | — |
| Vigésima quinta medida: a resposta do envio só com anexo veio sem a conversa. A causa não foi medida; `endereco_apos_envio` `fica` (só teste) deixa o endereço da página de mensagem nova sem trocar para o da conversa depois do envio; `muda` é o padrão | suposto | [M19 25ª] |

## 6e. Vigésima segunda medida (20/11/2026): a caixa de mensagens do Sales Navigator

- `/sales/inbox` abre direto na conversa mais recente (302 para `/sales/inbox/<id>`); sem conversa, a caixa vazia. No topo, «Créditos de InMail: N restante(s)» e o link «Acessar mensagens do LinkedIn».
- A lista de conversas é feita de links `a[href*="/sales/inbox/"]` com o nome e o trecho da última mensagem.
- Na conversa: «Este é o início da sua conversa com <nome>»; cada mensagem com «Você HH:MM» (ou o nome e a hora); a primeira resposta da pessoa com a marca «Aceitou seu InMail»; sem resposta, «Aguardando resposta de usuário do LinkedIn».
- A caixa de escrever é `textarea[name="message"]` («Insira aqui sua mensagem…») dentro de um formulário, com «Anexar arquivo» e «Enviar» (`type="button"`, desligado com a caixa vazia); nenhum campo de assunto. UM `input[type="file"]`, sem rótulo, FORA do formulário, com `accept=".doc,.docx,.xls,.xlsx,.pdf,.txt,.rtf,.odf,.html,.csv,.png,.jpg"`; «Anexar arquivo» o abre.
- Posto o arquivo, a prévia com `h3.attachment-filename` (o nome) e o texto de acessibilidade «Remover anexo <nome>»; «Enviar» liga.
- «Enviar» (`POST /_acoes/sales-mensagem {conversa, texto, anexo}`) manda texto e anexo JUNTOS numa mensagem só; depois de `atraso_sales_envio_ms` (padrão 700; a medida viu 7 s) a caixa esvazia e a mensagem aparece com «Você HH:MM», o texto e o anexo com o nome, «N b» e «Baixar». Responder a quem aceitou não gasta crédito (registro `sales-mensagem`).
- Supostos: a forma de cada mensagem (`li` com `data-urn`), o identificador da conversa (`2-SN<número>`), a lista com conversa não lida, «Enviar» ligado só com anexo, e escrever numa conversa sem aceite como outra mensagem paga (gasta crédito; registro `sales-inmail`). Falhas só de teste: `sales-anexo-some` (sai só o texto) e `sales-nao-aparece` (a mensagem sai, mas não aparece na conversa).

## 6f. Vigésima sétima medida (20/11/2026): a caixa de verdade do Sales Navigator (corrige a 6e)

- **A lista chega depois da página.** O painel da lista (a 6h CORRIGE: o primeiro `article` envolve a caixa inteira, não só a lista; com «Pesquisa da lista de histórico de mensagens.», «Lista de histórico de mensagens.», «Todas as mensagens», «Escrever nova mensagem» e a busca «Pesquisar conversas.») e a caixa de escrever vêm com a página; os itens da lista chegam depois de `atraso_sales_lista_ms` (padrão 1500 ms). Cada item: link `a` com `href` /sales/inbox/<identificador> e, dentro, `div[data-anonymize="person-name"]`, `div[data-anonymize="general-blurb"]` e `time` (só «HH:MM»).
- **Caixa vazia** (suposto: a caixa vazia de verdade não foi medida): o painel diz «Nenhuma conversa ainda.». Falha só de teste `sales-lista-nunca`: os itens nunca chegam (a caixa que não carregou).
- **O identificador** tem letras, números, «-», «_» e termina em «=» (um ou dois, os dois casos na mentira).
- **Cada mensagem** é `li` sem atributos › `article[tabindex]`, dentro de um `ul`, com as folhas na ordem: o autor (`span` «Você»; `span[data-anonymize="person-name"]` com o nome da pessoa), `time` («HH:MM» e `datetime` em UTC, com milésimos e «Z»), o assunto da mensagem paga só na primeira (`h3[data-anonymize="general-blurb"]`), o corpo (`p[data-anonymize="general-blurb"]`) e, quando há anexo, o `h3[data-anonymize="general-blurb"]` com o nome DEPOIS do corpo, o `p` com «N b» e «Baixar». Não há `li[data-urn]`.
- **«Aceitou seu InMail»** fica na conversa, fora das mensagens (ERRADO: a 6i, pela vigésima nona medida, a acha dentro do item da resposta da pessoa).
- Testes: `TestMedida27` (4); contra a mentira anterior, 4 de 4 falham.

## 6g. Itens 86 e 87 (junção 5): a versão mudada de cada campo (só teste; não medida)

- Opção `campos_mudados` (lista): `perfil.nome` (o nome do dono num `p[data-papel="nome-do-dono"]`, não no `h2`; e, fora da primeira seção, as sugestões com o nome de outra pessoa em `p[data-papel="nome-sugestao"]`), `perfil.cargo` ou `perfil.cargo@<pessoa>` (o cargo num `span[data-papel="cargo-do-dono"][data-n="2"]`; nas sugestões, `span[data-papel="cargo-sugestao"][data-n="1"]`), `perfil.convidar` (o controle do dono é `button[data-papel="convidar-dono"]`, sem o link de convidar), `conversa.escrever` (a caixa é `textarea[data-papel="escrever"]`), `conversa.hora-v2` e `conversa.hora-v3` (a hora do grupo em `span[data-papel="hora-v2"]` ou `small[data-papel="hora-v3"]`, com `data-quando`).
- Rotas de dados, sem contar visita: `GET /_dados/perfil-topo?pessoa=<chave>` (a página do perfil a partir de `main`) e `GET /_dados/caixa-de-escrever?alvo=…` (o formulário de escrever).
- Falha só de teste `mensagem-nao-aparece`: o envio de mensagem volta feito, mas a mensagem não fica na conversa (registro `mensagem-sumida`).
- Na página (para a extensão 0.15.0 achar e usar o campo pela regra): com `conversa.escrever`, a caixa da conversa e da mensagem nova é `textarea[data-papel="escrever"]` e o envio lê o valor dela; com `perfil.convidar`, clicar no `button[data-papel="convidar-dono"]` abre o diálogo do convite do dono, e depois do envio ele vira «Pendente».
- Testes: `TestJuncao5Campos` (2).

## 6h. Vigésima oitava medida (20/11/2026 19:41): a caixa de verdade do Sales Navigator (CORRIGE a 6f)

- **O bloco de fora.** O PRIMEIRO `article` da página, dentro de `main[role="main"]`, ENVOLVE A CAIXA INTEIRA: a lista e a conversa, com quatro `h2`: «Pesquisa da lista de histórico de mensagens.», «Lista de histórico de mensagens.», o nome da conversa aberta e «Carregando insights de conversas». A 6f dizia que o primeiro `article` era só o painel da lista; a extensão 0.14.0, que tira tudo o que está dentro dele, lê zero mensagens, «aceitou: falso» e «respondeu: falso» (medido, e reproduzido aqui).
- **A lista:** dentro do bloco, `section` › `div` › `ul` › `li` › `a` (o link /sales/inbox/<identificador>); o `li` da lista NÃO tem `article`. Os itens seguem chegando depois da página no `div` (6f).
- **As mensagens:** `section` › `section` › `div` › `div` › `ul` (sem rótulo) › `li` (sem atributos) › `article[tabindex]`, cada uma com `time[datetime]`; o autor como na 6f.
- **O nome da conversa aberta:** `section` › `header` › `h2[aria-label="Conversa com <nome>"]` com `[data-anonymize="person-name"]` dentro.
- **«Aceitou seu InMail»** está no texto da página, mas não é uma folha com exatamente esse texto (medido); o lugar e a forma estão na 6i (vigésima nona medida).
- Só teste: `atraso_sales_mensagens_ms` (as mensagens chegam depois da página; não medido) e a falha `sales-mensagens-nunca` (as mensagens nunca chegam, com o trecho na lista: a conversa que não carregou).
- Testes: `TestMedida28` (6); contra a mentira anterior, 6 de 6 falham.

## 6i. Vigésima nona medida (20/11/2026 21:07): onde mora «Aceitou seu InMail» (CORRIGE o lugar suposto na 6h)

- **A marca mora DENTRO do item da mensagem de resposta da pessoa**, antes do corpo: `li` › `article[tabindex]` › `div` › `div` › `span`. O `span` tem um `li-icon` (o ícone) e o texto solto «Aceitou seu InMail» ao lado (18 letras); nenhuma folha (elemento sem filhos) tem o texto. A extensão 0.15.0, que procura a marca só fora das mensagens, devolve «aceitou: falso» (medido na página de verdade, e reproduzido aqui).
- **As nossas mensagens não têm a marca**; o texto (`p`) e o assunto (`h3`) de nenhuma mensagem a trazem.
- **A lista de mensagens tem um `li` a mais, sem `article`** (4 `li` para 3 mensagens; o item da resposta é o terceiro). Aqui ele é o primeiro `li` do `ul` e vem vazio: suposto, o que ele traz não foi lido.
- Na mentira, a marca vai no item da primeira resposta da pessoa (a que é o aceite); «Aguardando resposta de usuário do LinkedIn» aparece enquanto a pessoa não escreveu.
- Só teste, para os controles: `/sales-responder {…, marca: false}` faz a resposta da pessoa sair SEM a marca e sem aceite (não devolve o crédito), para a pessoa que só CITA a frase no corpo. O dono da conta que cita a frase no corpo e no assunto não precisa de opção: é a mensagem paga com esse texto.
- Testes: `TestMedida29` (7); contra a mentira anterior, 6 de 7 falham (o sétimo, «o texto e o assunto sem a marca», já valia).

## 6j. Trigésima primeira medida (20/11/2026 23:41): onde a página diz a conta entrada

- **O endereço do próprio perfil, `/in/me/`, termina no perfil da conta entrada**, `/in/<identificador>/` (aqui, `/in/<id da conta>/`, a do controle `/conta`). A medida viu só o endereço final (página pronta em até 6 s); COMO a página chega lá não foi medido. Opção `proprio_perfil`: `servidor` (padrão, suposto: o servidor manda ao endereço final, 302) ou `pagina` (suposto: `/in/me/` carrega e troca de endereço por `location.replace` depois de `atraso_proprio_perfil_ms`, padrão 300).
- **O perfil da própria conta** (`/in/<id da conta>/`) abre sem entrar no registro: abrir o próprio perfil não é visita a outra pessoa. O conteúdo dessa página (o nome e um link «Adicionar seção ao perfil») é suposto; nenhuma leitura depende dele.
- **O cartão lateral do feed** (`aside` › `a` com `/in/` no endereço) traz o mesmo identificador: duas fontes iguais. Dos 5 links com `/in/` do feed, 4 são da própria conta (foto, nome, «Experiência», «Atividade») e 1 é `/in/me/add-edit/forms/next-action/`; a quantidade e a divisão são medidas, os rótulos, a posição e o fim do endereço de cada um são supostos. No feed não há `link[rel=canonical]` nem bloco `code` com o identificador, e as classes são sorteadas. A extensão NÃO lê a conta do cartão: a regra é o endereço final de `/in/me/`.
- **Trocada a conta** (`POST /conta {nome, id}`), o endereço final e o cartão passam a ser os da outra, e o perfil da conta de antes deixa de ser o próprio (404, como pessoa que não está no elenco).
- **Sem conta entrada — controle NÃO medido (suposto).** `POST /conta {sair: true}` (ou `controle.py conta --sair`) tira a conta entrada; `{entrar: true}` (ou `--entrar`) a põe de volta. Opção `sem_conta`: `entrada` (padrão) leva `/in/me/` à página de entrada, `/login/?session_redirect=%2Fin%2Fme%2F`; `fica` deixa o endereço final em `/in/me/` mesmo, com a chamada para entrar. Nos dois o endereço final não tem a forma `/in/<identificador>/`. As duas páginas não têm campo nenhum (nada aqui pede ou recebe senha). Só `/in/me/` e o perfil da própria conta mudam sem conta entrada; o resto das páginas continua como se houvesse conta (suposto, e nenhum teste depende disso).
- Testes: `TestMedida31` (8); contra a mentira anterior, os 8 falham (5 falhas e 3 erros).

## 6k. Os instrumentos dos testes que faltavam (21/11/2026; só teste, nada medido)

O placar único dos 213 casos de aceitação apontou testes da extensão que precisavam de algo na mentira:

- **C34-05, cada item do menu «Mais» acionado.** Todo clique num item do menu «Mais» do perfil (os 8 da vigésima quarta medida) entra no registro como `menu-item`, com o rótulo do item (`POST /_acoes/menu {pessoa, item}`, feito pelo roteiro da página). A página de verdade não registra nada disso: é o instrumento do teste, que confere que só o item de convidar foi acionado.
- **C37-02 e C56-01, as marcas de sigilo.** Opção `marcas_de_sigilo` (`null`, padrão, ou `{senha, cookie, sessao}`, cada valor com letras, números e «-»): toda página leva no topo um campo de senha preenchido (`input type=password`, valor = `senha`), um cookie que a própria página lê (`ensaio_cookie`, valor = `cookie`) e o cookie da sessão, que só o navegador lê (`ensaio_sessao`, HttpOnly, valor = `sessao`). O teste confere que nada do que a extensão entrega e guarda leva os três valores.
- **C39-07, a recusa da nota do mês (NÃO medida na página de verdade; o número e o texto são da cena).** Opção `notas_por_mes` (`null`, padrão, sem teto; ou um número ≥ 0) e `recusa_notas_texto` (`null` = «Você atingiu o limite de notas personalizadas deste mês.», suposto). Contam as notas da conta no mês do relógio do ensaio; a nota seguinte volta 409 `notas-do-mes` com o texto, entra no registro como `convite-recusado` (com a nota) e nada sai; a página mostra o texto no aviso da raiz separada (o mesmo lugar do «Convite enviado a …»; suposto). O convite sem nota não conta.
- Testes: `TestTestesQueFaltam` (4).

## 6b. Sales Navigator — `/sales/…` (nona a décima segunda medidas)

| O que a tela mostra | Situação | Fonte |
|---|---|---|
| Sem as boas-vindas concluídas, toda página `/sales/…` volta para `/sales/on-boarding/welcome` («Ao clicar em “Comece já”, você concorda com a utilização dos seus dados do LinkedIn pelo Sales Navigator…»); o clique é aceite de termos, da pessoa. Opção `sales_boas_vindas_feitas` (padrão `true`, como a conta depois da décima medida) | medido | [M19 9ª] e [M19 10ª] |
| Busca de pessoas `/sales/search/people?query=(keywords%3A<palavra>)`: o total em texto («340 mil resultados»); `ol.artdeco-list` com 25 `li.artdeco-list__item` por página; a paginação `.artdeco-pagination` com botões «Página N»; no topo «Selecionar todos», «Salvar na lista», «Excluir dos salvos» | medido (janela à vista) | [M19 10ª] |
| Só 2 dos 25 itens vêm preenchidos; os outros se preenchem quando a página rola até cada um (25 de 25 em 7 s, janela à vista) | medido | [M19 10ª] |
| Com a janela escondida, rolar item a item NÃO preenche os outros (4 de 14 depois de três voltas) | medido; na mentira, escondida não preenche nenhum além dos 2 (a medida viu mais 2: suposto) | [M19 11ª] |
| O item: link do lead `a[href*="/sales/lead/"]` na forma `/sales/lead/<ACw…, 39 letras>,NAME_SEARCH,<4 letras>` com `data-control-name="view_lead_panel_via_search_lead_name"`; campos por `data-anonymize` (`person-name`, `title`, `company-name`, `location`, `job-title`, `person-blurb`); grau «· 2º»; link da empresa `/sales/company/<número>`; botões «Salvar <nome> como a lead», «Enviar mensagem a <nome>», «Ver mais ações para <nome>», «N conexões em comum»; uma caixa de seleção | medido | [M19 10ª] |
| A ordem das folhas do item e o aninhamento; `job-title` como a linha da experiência atual; o rótulo da caixa de seleção; o número de conexões em comum; o identificador do lead (fictício, tirado da chave da pessoa; as 4 letras só maiúsculas); o item ainda não preenchido como um `li` vazio com altura; o tempo de preencher (`atraso_sales_ms`, 150 ms); o parâmetro `page` no endereço e o clique em «Página N» recarregar a página; a ordem dos resultados (a de criação); quem entra na busca (a palavra no nome ou no cargo) | suposto | — |
| A página do lead (`/sales/lead/<id>,NAME_SEARCH,<código>`): botões «Salvar <nome>», «Enviar mensagem», «Abrir menu de estouro de ações»; o menu traz «Conectar», «Adicionar nota», «Visualizar perfil do LinkedIn» (link para o endereço COMUM do perfil, `https://www.linkedin.com/in/<endereço com o nome>`; na mentira, o `/in/<chave>/` dela) e «Copiar URL do LinkedIn.com»; lido com a janela escondida; abrir a página do lead conta como visita | medido | [M19 10ª] e [M19 12ª] |
| A página do lead aberta direto pelo endereço (a medida a viu como painel sobre a busca); o nome num título de primeiro nível com `data-anonymize="person-name"`; o menu só montar depois do clique e a forma dele (`role="menu"`); «Salvar» e «Conectar» do menu entram no registro como `sales-salvar` e `sales-conectar` (para os testes provarem que o sistema não os clica) | suposto | — |
| Não reproduzido: a lista de pessoas de uma empresa (`/sales/search/people/list/employees-for-account/<número>`, [M19 11ª]), a busca de contas, as listas de leads e de contas, as buscas salvas, a caixa de entrada e a mensagem paga (InMail, [M19 12ª]) | fora desta versão (a ordem não pede) | — |

## 7. Aviso de limite e pedido de verificação

| Item | Medido ou suposto | Fonte |
|---|---|---|
| O LinkedIn tem teto semanal de convites | não medido na página; afirmação de vendedor | [C] item 6 («LinkedIn's own weekly cap») |
| Aviso de limite: `role="alertdialog"` «Limite de convites», texto «Você atingiu o limite semanal de convites», botão «Entendi»; aparece ao tentar enviar convite; o convite não sai | suposto | — |
| O limite vale só para convites (mensagens seguem) | suposto | — |
| Pedido de verificação: toda tela redireciona (302) para `/checkpoint/challenge/`, com título «Vamos fazer uma verificação rápida de segurança» e `role="alert"` «Verificação necessária»; toda ação devolve 403 e nada sai | suposto | — |

## Versão 2: anexo, marcar não lida, visita e relógio

Nada desta seção foi medido na página de verdade: é tudo **suposto**, para os ensaios do motor conseguirem
observar o que os casos pedem (`casos/LEIA.md`, observadores O1 e O5).

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Campo de anexo junto da caixa de escrever, na conversa e na janela flutuante: `input type="file"`, `aria-label="Anexar arquivo"`, `name="anexo"` | suposto | — (a página de verdade tem um botão de anexar; a forma não foi medida) |
| O arquivo vai junto da mensagem (`anexo: {nome, tipo, conteudo_base64}`); pode sair só o anexo, sem texto | suposto | — |
| Limite do anexo: 20 MB (`LIMITE_ANEXO`); acima disso a ação devolve 413 `anexo-grande` | suposto | — |
| Na conversa, a mensagem com anexo mostra um grupo `role="group"` com rótulo «Anexo: <nome>», o nome e o tamanho em bytes | suposto | — |
| Botão «Marcar como não lida» (rótulo igual) no alto da conversa; depois dele a página volta à lista | suposto | — (na página de verdade há a opção num menu; não medida) |
| Abrir a conversa a marca como lida (já era suposto na versão 1) e agora fica no registro | suposto | — |
| Abrir o perfil `/in/<id>/` é a visita; a busca não é visita | suposto | — (a página de verdade avisa a pessoa visitada; o que conta como visita não foi medido) |
| «Hoje», «Ontem» e as horas das telas seguem o relógio do ensaio, não o da máquina | suposto (é peça de ensaio) | — |
| Uma conta entrada por vez; trocar a conta pelo controle muda o autor «eu» também nas mensagens antigas | suposto | — |

## Chave «só com a página à vista» (passo 5) — substituída pela carga medida

Desde a quinta medida (19/11/2026) a página da conversa carrega sempre, no documento principal, em
segundo plano; `carga_de_mensagens` (`depois-de-mostrada`, padrão, ou `sempre`) vale só para a área da
bolha (raiz separada) e para a lista antiga da raiz. A chave antiga abaixo continua no controle e, ligada,
põe a página da conversa num `<template>` que só entra no documento com a página à vista.

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Com a aba escondida, a parte de mensagens da página de verdade não montou (0 caixa, 0 mensagem, 0 conversa, 1.206 a 1.208 elementos) | medido | [P1] Pronto 4 |
| A causa é a aba estar escondida (com a aba à vista, monta) | hipótese, não medida | [P1] Dúvida, item «Página de verdade com 0 campos» |
| Na mentira: com a chave ligada, lista e conversa vêm num `<template>` e o roteiro só as põe no documento quando `document.visibilityState === 'visible'` (e no `visibilitychange`); desligada por padrão | suposto (imita a hipótese) | — |

## O que falta medir na página de verdade

Para trocar «suposto» por «medido», com a aba à vista e sem enviar nada:

1. Busca: endereço, forma da lista, onde e como o grau aparece (texto visível e para leitor), rótulos dos botões Conectar/Mensagem/Pendente.
2. Perfil: títulos e marcação das seções Destaques, Sobre, Serviços e «Atividades» (publicações) e o que a página deixa no lugar das que não carregaram com a aba escondida (se há marca de «carregando» que diga que a parte existe); a forma de cada linha do topo; se o link de mensagem do dono mora dentro da primeira seção (a extensão 0.8.0 o procura ali; num perfil de 1º grau também aceita o primeiro de `main`); o perfil de quem recusou o convite ou teve o convite retirado (se volta o controle de convidar).
3. Lista de conversas: forma da marca de não lida (classe, texto para leitor, atributo); primeiro nome ou nome inteiro antes do trecho; formato do endereço de cada conversa.
4. Conversa: texto exato do rótulo da caixa de escrever e papel dela; o botão de enviar (texto, rótulo, tipo); se `data-event-urn` e a classe do outro estão no mesmo elemento; formato do urn; marcação dos grupos (nome e hora) e dos cabeçalhos de data.
5. Conversa patrocinada: como se marca na lista e na conversa.
6. Convite: o limite de caracteres na conta grátis (200 pela página oficial, não visto na tela); o papel do diálogo e os rótulos de «Fechar» e «Adicionar nota»; onde mora o aviso «Convite enviado a …» e quanto tempo fica; o que o contador conta com emoji e quebra de linha; a página de convites enviados com muitos convites (se carrega aos poucos ao rolar) e sem nenhum; a ordem no documento entre as sugestões e o controle do dono.
7. Aviso de limite e pedido de verificação: forma, texto, endereço (se redireciona) e o que bloqueiam. Não se provoca de propósito; mede-se quando acontecer.
15. Décima sexta medida: QUAL dos dois textos de grau do topo do perfil não aparece na tela e como ele se esconde (a extensão 0.9.0 lê o que aparece pelo estilo calculado e, se não der para saber, diz «não sei»); a forma da lista de conexões foi medida na décima sétima (ver 16); o que dispara a extensão parar de responder depois que o Mac dorme (a 0.9.0 trata a aba congelada, a ligação que cai e a operação pendurada; a causa medida falta).
8. A «mensagem nova» (`/messaging/thread/new/`, com e sem `?recipient=`) e a página aberta pelo endereço do link do perfil (`/messaging/compose/…`) numa aba NUNCA mostrada do começo ao fim, com tempo suficiente (com a janela à vista ao abrir, a segunda está medida: [M19 15ª]); a forma da área «Inserir destinatários da mensagem».
11. Se o título da conversa fica dentro do link do participante ou ao lado dele.
12. O clique no item da lista troca o endereço sem recarregar (medido, [M19 8ª]); falta: o ritmo em que as mensagens chegam (intervalo entre uma e outra; se chegam todas de uma vez depois de um tempo), se abrir `/messaging/thread/<id>/` direto também as mostra aos poucos, e se o trecho do item ativo é sempre a última mensagem (o sinal que a extensão usa para saber que a conversa assentou).
13. Na lista da página: a classe do nome do participante e o texto da hora (o item promovido, «Em destaque •», está medido).
14. A hora do grupo: se `time.msg-s-message-group__timestamp` tem o atributo `datetime`; os rótulos do dia além de «HOJE» (ontem, dia da semana, data) e o formato da data; o que separa um grupo do seguinte (tempo entre mensagens do mesmo autor).
9. Anexo (forma medida na 18ª e na 19ª; ver 6c): texto e anexo juntos (uma mensagem ou duas?), anexo recebido, anexo maior, os tipos e o tamanho na conta gratuita, a bolha e a caixa do Sales Navigator.
10. «Marcar como não lida»: onde fica e o que muda na lista; se abrir a conversa a marca como lida.
16. Décima sétima medida, o que ficou de fora: o FIM da lista de conexões (se o botão «Carregar mais» some ou fica quando a última aparece); a data das conexões do mesmo dia (a ordem entre elas); o terceiro link do bloco; quanto tempo leva cada clique com a aba escondida por muito tempo (a mentira usa 600 ms).
17. Sales Navigator: quantos itens a busca preenche com a aba escondida (a medida viu 4 de 14; a mentira, 2); se a página do lead aberta direto pelo endereço é a mesma do painel sobre a busca; se o menu do lead existe no documento antes do clique; o endereço da página N da busca; a busca com mais de 25 resultados na página seguinte (o que muda no endereço).
19. Vigésima terceira e vigésima quarta medidas, o que ficou de fora: o modal em janela grande e o efeito ao passar o mouse; onde mora o aviso de retirado e quanto tempo fica; a lista vazia depois da última retirada; o perfil depois das 3 semanas (volta o link da primeira seção? o item do menu abre o diálogo?); onde fica o «Pendente» depois de um convite pelo menu; se a página mostra o item de convidar no menu também para quem nunca teve convite retirado.
20. Vigésima quinta medida: por que a resposta do envio só com anexo veio sem a conversa (o endereço não mudou? mudou depois do prazo de 10 s?).
21. Trigésima primeira medida, o que ficou de fora: o endereço final de `/in/me/` SEM conta entrada (a página de entrada, `/in/me/` mesmo ou outro); como a página chega ao endereço final (o servidor manda, ou a página troca de endereço depois de carregar); o que `/in/me/` faz com o pedido de verificação aceso.
22. A recusa da nota quando a conta passa da cota do mês (C39-07): se existe, o número da conta grátis, o texto e onde aparece.
18. Vigésima medida, o que ficou de fora: a lista de convites enviados com mais itens do que a aba escondida carrega de uma vez; homônimos e nome com acento na busca de 1º grau; se «Nenhum resultado» aparece antes de os cartões montarem.

## 6l. Medida de 23/11/2026 (13:08 e 13:47): a forma da frase no diálogo do convite

Medida do gerente na página de verdade, em português, em dois perfis de 2º grau, só leitura e cliques de navegação; o diálogo fechado pelo «Fechar», nada enviado. No teste real do mesmo dia, a extensão 0.17.0 falhou quatro vezes com «não achei na página: o nome da pessoa no diálogo do convite», porque procurava uma folha com a frase inteira.

| Item | Medido ou suposto | Fonte |
|---|---|---|
| A frase num `span` que TEM um filho: o texto «Adicione uma nota para personalizar seu convite a », o nome completo num `strong` e, depois, «. Os usuários do LinkedIn são mais propensos a aceitar convites que incluem uma nota.»; nenhuma folha começa pela frase | medido em 23/11/2026 | medida do gerente, 23/11/2026 13:47 |
| As folhas do diálogo, na ordem: `span` «Início do conteúdo do diálogo.»; `h2` «Adicionar nota ao seu convite?»; `strong` «<nome completo>»; `span` «Adicionar nota»; `span` «Enviar sem nota»; `span` «Término do conteúdo do diálogo.» | medido em 23/11/2026 | idem |
| O diálogo dentro da raiz separada de `#interop-outlet`, `[role=dialog]` com `aria-labelledby="send-invite-modal"` e sem `aria-label`; o texto «Adicionar nota» fora do `innerText` do documento; o endereço não muda ao clicar no link de convidar; «Fechar» fecha sem enviar | medido em 23/11/2026 (confirma a 12ª medida) | medida do gerente, 23/11/2026 13:08 |
| O `p` em volta do `span` da frase, as classes, o ícone do «Fechar» sem texto (`svg`) e o texto dos botões num `span` dentro do `button` | suposto | — |
| O que aparece depois de «Adicionar nota» (o campo da nota, o contador, o botão de enviar) e depois de enviar | NÃO medido em 23/11/2026 (a mentira segue a 12ª medida) | — |

Na mentira: opção `forma_convite`, `frase-com-nome-em-strong` (a forma desta medida, três nós, sem os nós de texto vazios; padrão até a 6m, hoje por controle) ou `frase-numa-folha` (a forma de antes, mantida por controle: `<p>Adicione uma nota para personalizar seu convite a <nome>.</p>`). A medida das 14:43 corrigiu os nós da frase: ver 6m. Só teste: a falha `convite-dialogo-sem-nome` deixa vazio o lugar do nome nas duas formas. Testes: `TestMedidas12e13.test_dialogo_do_convite_forma_medida_23_11` e `test_forma_do_convite_opcao` (aqui), e `mentira-convite-forma-medida` na extensão (lê no navegador as folhas do diálogo montado, nas duas formas).

## 6m. Terceira medida de 23/11/2026 (14:43): os nós do elemento da frase do convite

Medida do gerente na página de verdade, em português, num perfil de 2º grau, só leitura e cliques de navegação; o diálogo fechado pelo «Fechar», nada enviado. A regra da extensão 0.17.1 (o elemento cujo PRIMEIRO nó é o texto da frase, com um `strong` logo depois), escrita à mão e rodada na página, não achou o elemento: com ela o convite continuaria falhando com «não achei na página: o nome da pessoa no diálogo do convite». A 6l descreveu três filhos porque foi lida sem contar os nós vazios.

| Item | Medido ou suposto | Fonte |
|---|---|---|
| O `span` que contém a frase tem CINCO nós filhos, nesta ordem: um nó de texto vazio ou só de espaços; o nó de texto com a frase «Adicione uma nota para personalizar seu convite a » (49 caracteres depois de limpo); o `strong` com o nome completo; o nó de texto com o resto da frase (85 caracteres); outro nó de texto vazio ou só de espaços | medido em 23/11/2026 | medida do gerente, 23/11/2026 14:43 |
| Nenhum nó de comentário entre os filhos | medido em 23/11/2026 | idem |
| Se o nó vazio tem zero caracteres ou só espaços (a medida leu o tamanho depois de tirar os espaços: 0) | NÃO medido; a forma padrão usa espaços e quebra de linha, e a `frase-entre-nos-vazios-zero` usa zero caracteres | — |
| Um nó de texto vazio entre a frase e o `strong` | NÃO visto na página; só teste, `frase-vazio-antes-do-strong` | — |
| O nome num elemento que não é `strong` depois da frase | NÃO visto na página; só teste, falha `convite-dialogo-nome-sem-strong` (o nome num `span`) | — |
| As folhas do diálogo, o `p` em volta, as classes e os botões | como na 6l | 6l |

Na mentira: a opção `forma_convite` passa a ter cinco valores. `frase-entre-nos-vazios` (padrão, esta medida: os cinco nós, os vazios com espaços e quebra de linha); `frase-entre-nos-vazios-zero` (só teste: os mesmos cinco nós, os vazios com zero caracteres); `frase-vazio-antes-do-strong` (só teste: seis nós, mais um nó vazio entre a frase e o `strong`); `frase-com-nome-em-strong` (a forma da 6l e da ordem @1, três nós, por controle); `frase-numa-folha` (a forma de antes, por controle). O elemento da frase se monta nó a nó (`createTextNode`), porque o HTML lido de uma vez juntaria o nó vazio ao texto da frase num nó só. Só teste: a falha `convite-dialogo-nome-sem-strong` põe o nome num `span` no lugar do `strong`, nas formas com o elemento da frase. Testes: `TestMedidas12e13.test_dialogo_do_convite_cinco_nos_14_43`, `test_dialogo_do_convite_forma_medida_23_11` e `test_forma_do_convite_opcao` (aqui), e `mentira-convite-forma-medida` na extensão (lê no navegador os nós do elemento da frase nas cinco formas: tipo, tamanho e texto de cada nó).

## 6n. Medida de 24/11/2026: o corpo da mensagem com quebra de linha

Medida do gerente na página de verdade, depois do envio de uma mensagem de confirmação com parágrafos no teste real (a mensagem chegou; a extensão 0.17.2 a registrou como falha, «sem confirmação de envio na página», porque leu o corpo por `textContent`, que cola as linhas: «sistema.Nome,»). Exemplo medido, com o nome trocado: `<!---->TESTE do sistema.<!----><br><br><!---->Nome,<!----><br><br><!---->O convite foi enviado para o e-mail<span class="white-space-pre"> </span><a href="mailto:x@exemplo.test"><!---->x@exemplo.test<!----></a><!---->.<!----><br><br><!---->Pode aceitar o convite, por favor.`

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Dentro do corpo da mensagem, cada linha é um nó de texto cercado por nós de comentário vazios; as linhas se separam por elementos `<br>` (linha em branco: dois `<br>` seguidos), sem espaço nem quebra no texto entre uma linha e outra | medido em 24/11/2026 | medida do gerente, 24/11/2026 (ordem `prospeccao-quebra-de-linha@1`) |
| O endereço de e-mail vira um elemento de ligação (`a` com `mailto:`), precedido por um `span` que só tem um espaço | medido em 24/11/2026 | idem |
| O comentário que fecha o nó de texto antes do `span` do e-mail e no fim do corpo: ausente no exemplo medido | como no exemplo; se o fim do corpo foi cortado na medida, não se sabe | — |
| A mensagem SEM quebra de linha nesta forma (comentários, ligação do e-mail) | NÃO medido: na mentira fica como antes, o texto escapado | — |
| A mesma forma na bolha e na mensagem que a página desenha depois do envio | suposto (os mesmos componentes `msg-s-…`); medido só o corpo da mensagem na conversa | — |
| A mesma forma no Sales Navigator e no trecho da lista de conversas | NÃO medido; na mentira ficam como antes (o texto com a quebra de linha dentro) | — |

Na mentira: sem opção; a forma vale para toda mensagem com quebra de linha, no HTML do servidor (`telas.py`, `corpo_html`) e no que o roteiro da página desenha depois do envio e na bolha (`estatico/pagina.js`, `corpoHtml`). Testes: `TestCorpoComQuebra.test_forma_medida_e_uma_linha_igual` (aqui: o exemplo medido à letra, a página servida e a mensagem de uma linha igual) e `mensagem-com-paragrafos` na extensão.

## 6o. Medida de 24/11/2026: o perfil de quem já é conexão de 1º grau

Medida do gerente na página de verdade, com a aba escondida, no perfil de uma conexão de 1º grau (décimo nono acréscimo (bq); ordem `prospeccao-ja-conexao-de-verdade@1`), depois de 5 de 13 pessoas da campanha de teste pararem em «erro» no convite.

| Item | Medido ou suposto | Fonte |
|---|---|---|
| Na primeira seção de `main`, duas folhas `<p>` de grau: «· 1º» com caixa desenhada de 20 por 18 e «• 2º» com caixa de 0 por 0 | medido em 24/11/2026 | medida do gerente, 24/11/2026 |
| Os controles do topo: uma ligação `<a>` «Enviar mensagem» que aponta para a página de mensagens e um botão «Mais»; nenhum controle de convidar | medido em 24/11/2026 | idem |
| O tamanho exato da caixa do «· 1º» na mentira (aqui, o do texto: 22 por 18 no Chrome dos testes) | suposto; só importa ser maior que 1 por 1 | — |
| Os itens do menu desse «Mais» (aqui, os do menu da vigésima quarta medida sem o de convidar) | NÃO medido | — |

Na mentira: opção `perfil_de_conexao` (só teste): «so-mensagem» (padrão, a forma de antes: só o link «Enviar mensagem», as folhas de grau em `span`) ou «mensagem-e-mais» (a forma medida, só no perfil de quem é de 1º grau). Com ela, o clique no próprio botão «Mais» entra no registro como `menu-item` com o item «(o botão «Mais»)» (instrumento do teste, a página de verdade não registra nada), para o teste dizer que nada foi clicado. Testes: `TestConexaoMedida24.test_forma_medida_e_padrao_igual` (aqui) e `convite-a-quem-ja-e-conexao` na extensão.

## 6p. Medida de 24/11/2026: a mensagem enviada com imagem e o trecho da lista

Medida do gerente na página de verdade, só leitura, em 2 de 2 conversas com mensagem nossa de texto e imagem (vigésimo segundo acréscimo (ce); ordem `prospeccao-anexo-de-imagem@1`), depois de a extensão 0.17.4 dar por falha uma dessas mensagens, que tinha saído, e de a leitura da conversa deixar de assentar.

| Item | Medido ou suposto | Fonte |
|---|---|---|
| A mensagem é um `[data-event-urn]` com o corpo num `p` que não está dentro de botão | medido em 24/11/2026 | medida do gerente, 24/11/2026 |
| A imagem é um `img` de classe `msg-s-event-listitem__image` dentro de um botão cujo texto é «Clique ou pressione Enter para exibir na pré-visualização da imagem» | medido em 24/11/2026 | idem |
| O indicador de enviada com `title` «Enviado em <dd/mm/aaaa> às <hh:mm>» | medido em 24/11/2026 | idem |
| Na mensagem com imagem não há botão «Baixar», nome de arquivo, `.ui-attachment__filename` nem grupo «Anexo: » | medido em 24/11/2026 | idem |
| Na lista de conversas, o trecho da conversa cuja última mensagem é essa: «Você enviou um anexo» | medido em 24/11/2026 | idem |
| A frase do botão numa folha escondida, o `alt` vazio, o endereço da imagem (aqui um quadradinho fixo) | suposto | — |
| A mesma forma na mensagem só com imagem, sem texto, e o mesmo trecho da lista para ela | suposto (medida só com texto e imagem) | — |
| O que a página mostra logo depois do clique, antes de a imagem assentar | NÃO medido | — |
| O trecho da lista quando é a OUTRA pessoa que manda anexo, e quando o nosso anexo não é imagem | NÃO medido; na mentira ficam como antes («<primeiro nome>: <texto>» e «Você: <texto>») | — |
| A forma da imagem na bolha do perfil | NÃO medido; na mentira a bolha fica com a forma antiga, suposta (o grupo «Anexo: <nome>») | — |

Na mentira: sem opção; anexo cujo tipo começa por «image/» sai na forma medida no HTML do servidor (`telas.py`, `anexo_html`, e o trecho em `lista_medida`) e na mensagem que o roteiro da página desenha depois do envio, na conversa e na mensagem nova (`estatico/pagina.js`); o arquivo que não é imagem continua na forma da décima nona medida (o botão com o nome, o tamanho e «Baixar»). A lista antiga da raiz `/messaging/`, que o leitor do ensaio do motor lê, fica como antes. Classe medida nova em `nomes.py`: `msg-s-event-listitem__image`. Testes: `TestImagemMedida24` (aqui) e, na extensão, `anexo-imagem-envio` e `anexo-imagem-leitura`.

## 6q. Medida de 24/11/2026: o título do dia das mensagens antigas com o mês abreviado

Medida do gerente na página de verdade, só leitura, e no banco de verdade (vigésimo terceiro acréscimo (cf) e (cj); ordem `prospeccao-resposta-antiga@1`), depois de duas pessoas que não responderam ficarem como «respondeu».

| Item | Medido ou suposto | Fonte |
|---|---|---|
| O título do dia de mensagens de outro ano traz o mês abreviado, visto como «15 DE FEV. DE 2024», «23 DE FEV. DE 2024», «12 DE FEV. DE 2025» | medido em 24/11/2026 | medida do gerente, 24/11/2026 |
| As abreviaturas jan., fev., jul., ago., set. e nov. | medido em 24/11/2026 (no banco de verdade, nas horas guardadas como texto) | idem |
| As abreviaturas mar., abr., mai., jun., out. e dez. | suposto (as dos outros seis meses não apareceram) | — |
| A hora do grupo das mensagens antigas da pessoa não dá data: a extensão até a 0.17.5 guardou «<título do dia> <hh:mm>» como texto («18 de jan. de 2021 18:22») | deduzido do banco de verdade (a extensão lê o `datetime` da hora do grupo antes do título; se ele existisse com a data, a hora teria saído como data) | idem |
| O texto do título em minúsculas («18 de jan. de 2021»), com as maiúsculas só na aparência | deduzido do banco de verdade (a extensão lê o texto do nó, não a aparência) | idem |
| A mensagem nossa antiga com a data pelo indicador «Enviado em <dd/mm/aaaa> às <hh:mm>» | medido (no banco de verdade, as horas das nossas ficaram como data) | idem |
| O título de outro dia do mesmo ano (sem o ano), e se o título tem `datetime` | NÃO medido; na mentira, «15 de fev.» e sem `datetime` com a opção | — |

Na mentira: só teste, pela opção `titulo_do_dia` (`servidor.py`; `telas.py`, `rotulo_dia` e `mensagens_html`): «medido-24» é a forma medida (o título com o mês abreviado, o texto em minúsculas e `text-transform:uppercase` na aparência, sem `datetime` no título nem na hora do grupo); «extenso» e «maiusculas-sem-ponto» (o texto em maiúsculas e sem o ponto) são variantes, não medidas, para o controle da extensão; «padrao» é a forma de antes, igual byte a byte, com o `datetime` suposto na hora do grupo (o leitor do ensaio do motor lê a hora só por ele). O padrão não mudou porque o ensaio do motor depende do `datetime`. Com a opção, o roteiro da página (`estatico/pagina.js`), que mostra as mensagens aos poucos, devolve os títulos do dia na ordem, cada um antes da mensagem do dia dele; sem a opção, as mensagens voltam no fim da lista, depois de todos os títulos (a forma de antes; com o `datetime` a extensão não depende do título). Testes: `TestTituloDoDiaMedida24` (aqui) e, na extensão, `hora-mes-abreviado`.
