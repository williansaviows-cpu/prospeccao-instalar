# Extensão do Chrome (parte 4)

O único acesso do sistema ao LinkedIn, no Mac e no Windows (itens 10, 33, 65 e 79, texto aprovado em
19/11/2026). Manifest V3. Instalação pelo modo de desenvolvedor: `instalar/INSTALAR.md`, seção «Extensão
do Chrome». Nomes e textos dos testes são fictícios.

## Versão 0.17.7: a lista da caixa do Sales Navigator inteira (achado 76 do teste de verdade, 26/11/2026)

No teste de verdade, a leitura da caixa do Sales Navigator falhou 58 vezes em 58 como «não carregou», com conversa na
caixa. A causa (lida no código pelo gerente e medida aqui, com a extensão e a ligação juntas contra o LinkedIn de mentira):
a ligação pede a lista do jeito que o motor pede, `ler_caixa_sales {quantas: 0}` (sem abrir conversa); a 0.17.6 devolvia
só as conversas que abriu, ou seja nenhuma (`{"conversas":[],"lidas":0,"na_lista":1,"vazia":false}` com uma conversa na
caixa), e a ligação lia a lista vazia sem o aviso de caixa vazia como página que não carregou. A 0.17.7, sem permissão
nova (D127, D129, D140; ordem `prospeccao-caixa-do-sales-navigator@2`):

- **a lista volta inteira, para qualquer número de conversas**: o identificador, o nome, o trecho e a hora de cada
  conversa da lista, na ordem da página. `quantas` (padrão 10, até 50) só limita quantas se abrem para ler dentro (as
  primeiras da lista), e só essas trazem `respondeu`, `aceitou` e `mensagens`; as outras não têm esses campos (não são
  `falso`: não foram abertas). `lidas` é quantas se abriram; `na_lista`, quantas a lista tem.
- **caixa vazia e lista que não chegou ficam como na 0.14.0**: vazia só com o aviso de caixa vazia (`vazia: true`); a lista
  que não chegou no prazo é a falha `nao_carregou`, nunca caixa vazia.
- **a ligação** (ver «Ligação com o motor»): a lista vazia com `na_lista` maior que zero (a extensão anterior à 0.17.7)
  continua falha «não carregou», nunca caixa vazia, agora com o motivo próprio («a extensão viu N conversa(s) … e
  devolveu a lista sem nenhuma …: atualize a extensão»), separado do «não sei se carregou».

**De onde vem cada forma.** A lista (`li` › `a` com o link `/sales/inbox/<identificador>`, o nome, o trecho e a hora) é
medida (vigésima sétima e vigésima oitava medidas); que a caixa de verdade do operador tem conversa, com o lugar da lista
achado, com item e sem aviso de caixa vazia, foi medido pelo gerente na página de verdade em 26/11/2026 (relatado na
ordem). O texto do aviso de caixa vazia continua suposto («Nenhuma conversa ainda.», o da mentira) e não mudou. Que a
caixa abre sozinha na conversa mais recente (`/sales/inbox` vai a `/sales/inbox/<id>`) é da vigésima segunda medida: esse
pouso é da página, não conversa aberta pela extensão, e os testes o separam das conversas abertas. Que a lista chegue
inteira na página de verdade com a 0.17.7 é deduzido da medida e dos testes contra a mentira, não rodado.

**O lado do motor (medido, sem mudança no motor)**, pelo teste `par-caixa-sales-motor` (`ensaio-extensao caixa-motor`,
o motor de verdade pela ligação e pela extensão): depois de três leituras que não carregam (o aviso `caixa-sales` aberto),
a leitura que volta grava cada conversa da lista no canal da caixa (a de um contato em campanha fica para abrir; a de quem
não é contato, só registrada), grava a linha `rotina` com `itens` e `novidades`, zera a conta de falhas seguidas, e o
aviso da caixa fecha (linha `aviso-fechado`, «a caixa do Sales Navigator voltou a ser lida»); a leitura não abre conversa;
a chamada seguinte da rotina, depois da pausa entre ações, abre só a conversa do contato em campanha.

Testes: `par-caixa-sales-com-conversas` (o par, pela ponte nativa: uma conversa e doze chegam inteiras ao motor; na 0.17.6
FALHA com «não carregou»), `par-caixa-sales-controles` (a caixa vazia e a lista que não chegou, pelo par; passam nas duas
versões), `par-caixa-sales-motor` (o lado do motor, acima; na 0.17.6 FALHA, a leitura que volta dá «não carregou» e o aviso
não fecha) e `sales-caixa-abre-so-as-pedidas` (só a extensão: doze conversas pedidas sem abrir e abrindo duas; na 0.17.6
FALHA, «conversas: []»). Os testes de antes que pedem a lista abrindo conversas (`sales-caixa-ler`,
`sales-caixa-espera-a-lista`, `sales-m28-caixa-inteira`, `sales-m29-*`) seguem como estavam. Mutantes
`M-sales-lista-cortada` (a 0.17.6), `M-sales-com-conversas-vazia` e `M-sales-abre-todas`.

**Para valer no Chrome de quem usa:** recarregar a extensão (a pasta com a 0.17.7) em `chrome://extensions` e trocar a
ponte pela ligação compilada deste commit (quem troca é o gerente, depois de conferir). Só a extensão nova já conserta a
leitura; só a ligação nova muda apenas o motivo da falha. (Desde 01/12/2026, no Mac, trocar a ponte e a extensão é rodar de novo
`instalar/instalar-aplicativo.sh`: ele põe a ponte compilada e uma cópia da extensão no lugar fixo e diz para tocar em «Recarregar».)

## Versão 0.17.6: o título do dia com o mês abreviado (medida de 24/11/2026)

No teste real de 24/11/2026, duas pessoas que não responderam ficaram como «respondeu»: ao ler a conversa pela primeira vez,
as mensagens antigas delas (de anos anteriores) vieram com a hora como texto da página («18 de jan. de 2021 18:22»), porque
o título do dia dessas mensagens traz o mês abreviado («15 DE FEV. DE 2024» na aparência; «15 de fev. de 2024» no texto do
nó) e a 0.17.5 só conhecia o mês por extenso; o motor contava a hora que não se lê como posterior à campanha. A 0.17.6, sem
permissão nova (D125; vigésimo terceiro acréscimo (cf)):

- **o título do dia se lê com o mês abreviado** (`numeroDoMes`: jan., fev., mar., abr., mai., jun., jul., ago., set., out.,
  nov., dez.), com ou sem o ponto, em maiúsculas ou minúsculas, além do mês por extenso, de «Hoje» e de «Ontem»; a hora da
  mensagem sai no formato do motor (`aaaa-mm-ddThh:mm:00±hh:mm`) em vez do texto da página.

**O que continua suposto.** As abreviaturas medidas são jan., fev., jul., ago., set. e nov. (no banco de verdade); as dos
outros seis meses são supostas. O título de outro dia do mesmo ano (sem o ano) não foi medido; a extensão o lê com o ano
corrente, como antes. Que a hora das mensagens antigas saia como data na página de verdade é deduzido da medida e do teste
contra a mentira, não rodado. O lado do motor (a mensagem com hora que não se lê, antes de uma com data anterior à campanha,
não é resposta; o «respondeu» que nasceu desse erro desfeito ao abrir o banco) está em `motor/LEIA.md`.

Testes: `hora-mes-abreviado` (novo: os 12 meses de dois anos atrás, ontem e hoje, com o título na forma medida, em
maiúsculas sem o ponto e por extenso; na 0.17.5 FALHA com 12 de 14 horas como texto da página, «15 de jan. de 2024 10:00»).
Mutantes `M-mes-so-extenso`, `M-mes-ponto-nao-tirado` e `M-mes-maiusculas`. A forma na mentira (opção `titulo_do_dia`):
`linkedin-de-mentira/TELAS.md` 6q.

## Versão 0.17.5: a mensagem com imagem, enviada e lida (medida de 24/11/2026)

No teste real de 24/11/2026, duas mensagens com texto e o mesmo anexo de imagem saíram de verdade; a 0.17.4 deu uma delas
por falha («sem confirmação de envio na página (sem identificador e indicador de enviada) ou sem o anexo «<nome>» na mensagem
nova»), porque procurava o nome do arquivo na mensagem nova e a imagem enviada aparece sem nome; depois, a leitura daquela
conversa deixou de assentar a cada rodada («a conversa não terminou de carregar no prazo»), porque a lista mostra o trecho
«Você enviou um anexo» e a extensão o comparava com o corpo da última mensagem. A medida do gerente na página de verdade (2
de 2 conversas): a mensagem é um `[data-event-urn]` com o corpo num `p` fora de botão, a imagem num `img` de classe
`msg-s-event-listitem__image` dentro de um botão cujo texto é «Clique ou pressione Enter para exibir na pré-visualização da
imagem», o indicador «Enviado em <dd/mm/aaaa> às <hh:mm>»; sem «Baixar», nome de arquivo, `.ui-attachment__filename` nem
grupo «Anexo: ». A 0.17.5, sem permissão nova (D123 e D124; vigésimo segundo acréscimo (cb) e (cc)):

- **o envio de imagem se confirma pela imagem** na mensagem nova (`imagemDa`; o anexo é imagem pelo tipo `image/…` ou, sem
  ele, pelo nome `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`); o arquivo que não é imagem continua pelo nome; o texto
  que chega sem o anexo continua recusa, com a prévia tirada da caixa;
- **a conversa cujo trecho na lista é «Você enviou um anexo» chega** quando a última mensagem tem anexo, o nome ou a imagem,
  com ou sem texto (`ultimaChegou`);
- **a leitura da conversa devolve `imagem`** em cada mensagem; a mensagem com imagem vem com o texto dela e o `anexo` nulo,
  sem nome inventado; a ligação entrega `imagem` ao motor, que acerta a ação com anexo que a 0.17.4 deu por falha quando lê
  a mensagem na conversa (`motor/LEIA.md`).

**O que continua suposto.** O que a página mostra logo depois do clique, antes de a imagem assentar (a conferência espera até
15 s pela imagem; não medido); a mensagem só com imagem, sem texto, na mesma forma; o trecho de quando a OUTRA pessoa manda
anexo (fica como antes, pelo corpo) e o de quando o nosso anexo não é imagem; a forma da imagem na bolha do perfil (lá vale o
nome, como antes). Que a mensagem com imagem saia com recibo na página de verdade com a 0.17.5 é deduzido da medida e dos
testes contra a mentira, não rodado.

Testes: `anexo-imagem-envio` (novo: o texto que chega sem a imagem é recusa com a prévia tirada; o controle PDF pelo nome;
texto e imagem na conversa e só a imagem pela mensagem nova, com recibo; na 0.17.4 FALHA com a recusa do teste real) e
`anexo-imagem-leitura` (novo: lidas 3 de 3 com as mensagens chegando aos poucos, a última com imagem, texto e anexo nulo; só
a imagem; o controle sem anexo; na 0.17.4 FALHA com «não assentou»); `anexo-so-arquivo` passa a esperar a imagem lida sem
nome. Mutantes `M-imagem-pelo-nome`, `M-imagem-sem-conferir`, `M-aviso-anexo-pelo-corpo`, `M-aviso-anexo-sem-esperar`,
`M-imagem-sem-marca` e `M-imagem-nome-inventado`; `M-anexo-sem-nome` com a linha nova. Na ligação,
`imagem_da_mensagem_chega_ao_motor_sem_nome`. A forma na mentira: `linkedin-de-mentira/TELAS.md` 6p.

## Versão 0.17.4: o convite a quem já é conexão (medida de 24/11/2026)

No teste real de 24/11/2026, 5 de 13 pessoas da campanha pararam em «erro» porque já eram conexões de 1º grau: o perfil
delas não tem o controle de convidar, a 0.17.3 abria o menu «Mais», não achava «Convidar <nome> para se conectar» e
respondia com a recusa «o menu «Mais» não tem «Convidar <nome> para se conectar»; nada foi clicado», e o motor dava a
pessoa por erro. A medida do gerente na página de verdade (aba escondida, perfil de uma conexão de 1º grau): na primeira
seção de `main`, duas folhas `<p>` de grau, «· 1º» com caixa desenhada de 20 por 18 e «• 2º» com caixa de 0 por 0 (a
regra `grauVisivel` dá 1); os controles do topo são o link «Enviar mensagem» para a página de mensagens e o botão «Mais»,
sem controle de convidar. A 0.17.4, sem permissão nova (decisões D94 e D118; décimo nono acréscimo (bq)):

- **no convite, a extensão olha o topo do perfil antes de procurar o controle de convidar**: com o texto de grau que
  aparece na tela dizendo 1º grau (`grauVisivel`, a mesma regra da leitura do perfil), nada é clicado (nem o «Mais») e a
  resposta é `{"falha": "ja_conexao", "motivo": "o topo do perfil de «<nome>» diz 1º grau …; nada foi clicado"}`;
- **a ligação** (`ligacao/`) traduz «ja_conexao» em `Falha::JaConexao`, que o motor já trata (D94): o convite fica como
  pulado, a pessoa conta como quem aceitou naquele momento e segue para o próximo passo, com o registro do convite pulado;
- **a leitura do perfil** já devolvia `grau`; a ligação agora o entrega ao motor no `Perfil` (`grau`), e o motor o guarda
  no contato na visita, para o convite a quem é de 1º grau ser pulado antes de ser tentado (décimo nono acréscimo (br));
- nada mais muda: quem não é conexão continua recebendo o convite pelo link do dono ou pelo menu «Mais».

**O que continua suposto.** Que o «· 1º» à vista no topo sempre quer dizer conexão de 1º grau na página de verdade (a
décima sexta medida viu, no perfil de quem não aceitou, o «· 1º» num texto que NÃO aparece, que a regra não conta); que
a resposta chegue igual com a aba à vista; os itens do menu desse «Mais» (não medidos). Que a pessoa siga na página de
verdade com a 0.17.4 é deduzido da medida e dos testes contra a mentira, não rodado.

Testes: `convite-a-quem-ja-e-conexao` (novo: o perfil de Ana, 1º grau, na forma medida, lido no navegador; o convite
responde «ja_conexao», 0 cliques no «Mais» e 0 convites; o controle, Carla, 2º grau com o «· 1º» escondido, recebe o
convite; na 0.17.3 FALHA com «o menu «Mais» não tem «Convidar Ana Fictícia para se conectar»; nada foi clicado»);
`convite-pessoa-certa` passa a esperar «ja_conexao» (não mais a recusa) no perfil de conexão de 1º grau. Mutantes
`M-ja-conexao-sem-olhar` («não olha o grau do topo», a 0.17.3) e `M-ja-conexao-grau-escondido` («toma o «· 1º» escondido
por 1º grau»). Na ligação, `ja_conexao_chega_ao_motor_e_o_membro_anda` e
`grau_lido_no_perfil_fica_guardado_e_o_convite_e_pulado`. A forma na mentira: `linkedin-de-mentira/TELAS.md` 6o
(opção `perfil_de_conexao`).

## Versão 0.17.3: o corpo da mensagem lido como texto visto (medida de 24/11/2026)

No teste real de 24/11/2026 uma mensagem de confirmação com parágrafos chegou ao LinkedIn, e a 0.17.2 a registrou como
falha, «sem confirmação de envio na página (sem identificador e indicador de enviada)». A medida do gerente na página
de verdade achou a causa: dentro do corpo da mensagem cada linha é um nó de texto e as linhas se separam por `<br>`, sem
espaço entre elas, e a extensão lia o corpo por `textContent`, que cola as palavras («sistema.Nome,»); o texto lido não
batia com o pedido. A 0.17.3, sem permissão nova (decisão D117; décimo oitavo acréscimo (bo)):

- **o corpo de uma mensagem se lê como texto visto** (`textoVisto` em `pagina.js`): o `<br>` e o começo e o fim de um
  elemento de bloco contam como espaço entre palavras; nó de comentário não conta; espaços seguidos viram um. A leitura
  anda só pela árvore de nós, sem `innerText` (que depende do desenho da página e da aba à vista);
- vale em todo lugar que lê o corpo de uma mensagem: a conferência depois do clique de enviar (página da conversa,
  mensagem nova e bolha do perfil, que usam a mesma conferência), a leitura das mensagens da conversa (`lerMensagens`),
  a última mensagem que diz se a conversa terminou de carregar (`ultimaChegou`), o trecho da última mensagem no item da
  lista de conversas, e no Sales Navigator o corpo da mensagem (leitura da conversa e recibo da resposta) e o trecho
  do item da lista; mensagem sem `<br>` nem bloco dentro do corpo se lê igual à 0.17.2;
- nada mais muda.

**O que continua suposto.** A forma medida foi a do corpo da mensagem na página da conversa; na bolha, no trecho da lista
e no Sales Navigator a forma com quebra de linha não foi medida (a leitura nova vale lá também, e é igual à de antes
quando não há `<br>`). Que a mensagem com parágrafos saia com recibo na página de verdade com a 0.17.3 é deduzido da
medida, não rodado. A mensagem que a 0.17.2 já registrou como falha não muda (fora desta versão).

Testes: `mensagem-com-paragrafos` (novo: quatro parágrafos com linha em branco, com um e-mail, enviados pela página da
conversa, pela mensagem nova e pela bolha; a conversa lida com a mensagem enviada e a da outra pessoa em parágrafos, com
um espaço entre as linhas e nenhuma palavra colada; na 0.17.2 FALHA com «sem confirmação de envio na página (sem
identificador e indicador de enviada)»). Mutantes `M-corpo-br-some` («o `<br>` não conta como espaço») e
`M-corpo-textcontent` («o corpo lido por `textContent`», a leitura da 0.17.2). A forma na mentira:
`linkedin-de-mentira/TELAS.md` 6n.

## Versão 0.17.2: o nome no diálogo do convite com os nós de texto vazios (terceira medida de 23/11/2026)

A 0.17.1 passou contra o LinkedIn de mentira, mas a regra dela, rodada pelo gerente na página de verdade às 14:43 de
23/11/2026 (só leitura, nada enviado), não achou o nome: exigia que o texto «Adicione uma nota para personalizar seu
convite a » fosse o PRIMEIRO nó do elemento, e na página de verdade o elemento da frase tem CINCO nós filhos, nesta
ordem: um nó de texto vazio ou só de espaços, o nó de texto com a frase (49 caracteres depois de limpo), o `strong` com o
nome completo, o nó de texto com o resto da frase (85 caracteres) e outro nó de texto vazio ou só de espaços; nenhum nó
de comentário. Com a 0.17.1 o convite continuaria falhando com «não achei na página: o nome da pessoa no diálogo do
convite», sem enviar. A 0.17.2, sem permissão nova:

- **a frase se procura entre os nós de texto filhos do elemento**, pulando os vazios (não precisa mais ser o primeiro
  nó), e **o nome é o `strong` que vem logo depois da frase**, pulado nó de texto vazio se houver;
- continua **sem nome e sem envio** quando o que vem depois da frase (pulados os vazios) não é um `strong` ou quando o
  nome é vazio (`nao_achei` «não achei na página: o nome da pessoa no diálogo do convite», o diálogo fechado pelo
  «Fechar»), e continua **recusando o nome de outra pessoa** (`recusa` «o diálogo do convite é de «<outro>», não de
  «<nome>»; nada foi enviado»); a forma de antes (a frase inteira numa folha) continua lida como na 0.17.1;
- nada mais muda no envio.

**O que continua suposto.** Não foi medido se o nó vazio tem zero caracteres ou só espaços (a medida leu o tamanho
depois de tirar os espaços: 0); a mentira usa espaços e quebra de linha, e o teste cobre também os nós de zero
caracteres. Um nó vazio ENTRE a frase e o `strong` não foi visto na página; a 0.17.2 o pula, e o teste o cobre. O que
aparece depois de «Adicionar nota» e depois de enviar segue a 12ª medida. Que o convite saia na página de verdade com
a 0.17.2 é deduzido da medida, não rodado.

Testes: `mentira-convite-forma-medida` (agora lê no navegador os nós do elemento da frase em cinco formas: a medida às
14:43, padrão da mentira; os nós vazios com zero caracteres e um nó vazio antes do `strong`, só teste; a forma da ordem
@1, três nós; e a de antes, a frase numa folha), `convite-nome-nos-vazios` (novo: Carla sem nota e Davi com nota na
forma medida às 14:43, e Carla nas duas formas só de teste; na 0.17.1 FALHA com «não achei na página: o nome da pessoa
no diálogo do convite», a falha do teste real), `convite-nome-forma-medida` (agora na forma da ordem @1, por controle, e
na de antes) e `convite-dialogo-errado-ou-sem-nome` (nas três formas, o diálogo de outra pessoa e o sem nome; e,
só teste, o nome num `span` no lugar do `strong`, falha `convite-dialogo-nome-sem-strong` da mentira: sem nome, nada
sai). Mutantes novos `M-convite-nome-primeiro-no` («exige a frase no primeiro nó do elemento», a leitura da 0.17.1),
`M-convite-nome-sem-pular-vazio` («não pula o nó de texto vazio entre a frase e o `strong`») e
`M-convite-nome-depois-nao-strong` («toma por nome qualquer elemento depois da frase»); `M-convite-nome-so-folha` e
`M-convite-nome-frase-inteira` passaram para o código novo e são cobrados também pelo teste novo. A forma na mentira:
`linkedin-de-mentira/TELAS.md` 6m (opção `forma_convite`, padrão `frase-entre-nos-vazios`).

## Versão 0.17.1: o nome no diálogo do convite pela medida de 23/11/2026

No teste real de 23/11/2026 nenhum convite saiu: a 0.17.0 falhou quatro vezes com «não achei na página: o nome da pessoa
no diálogo do convite». A medida do gerente na página de verdade (13:08 e 13:47, só leitura, nada enviado) achou a causa:
a 0.17.0 procurava, entre as folhas do diálogo (elementos sem filhos), uma com a frase inteira «Adicione uma nota para
personalizar seu convite a <nome>.»; a página de hoje põe a frase num `span` que TEM um filho: o texto «Adicione uma nota
para personalizar seu convite a », o nome completo num `strong` e o resto da frase depois («. Os usuários do LinkedIn são
mais propensos a aceitar convites que incluem uma nota.»). Nenhuma folha começa pela frase. A 0.17.1, sem permissão nova:

- **o nome no diálogo do convite se lê nas duas formas**, só dentro do diálogo: a frase inteira numa folha (a forma de
  antes, a 12ª medida) ou o elemento cujo primeiro nó de texto é «Adicione uma nota para personalizar seu convite a » e
  cujo nó seguinte é um `strong` (a forma medida em 23/11/2026; o nome é o texto do `strong`, nunca o resto da frase);
- **sem nome continua sem envio**: sem a frase, sem o `strong` logo depois dela ou com o nome vazio, o diálogo se fecha
  pelo «Fechar» e a falha é a mesma de antes, `nao_achei` «não achei na página: o nome da pessoa no diálogo do convite»
  (a forma de antes com o lugar do nome vazio, que a 0.17.0 recusava como «o diálogo do convite é de «»», também passa a
  dar essa falha); o diálogo de outra pessoa continua `recusa` «o diálogo do convite é de «<outro>», não de «<nome>»; nada
  foi enviado»;
- nada mais muda no envio (o controle de convidar, a nota, o contador, o aviso e o «Pendente», como na 0.17.0).

**O que não foi medido em 23/11/2026** (fica como na 12ª medida, na mentira e na extensão): o que aparece depois de
«Adicionar nota» (o campo, o contador, o botão de enviar) e depois de enviar; o perfil de quem já é conexão; a mesma
forma com a aba escondida.

Testes: `mentira-convite-forma-medida` (a mentira monta o diálogo nas duas formas; as folhas na ordem medida, lidas no
navegador), `convite-nome-forma-medida` (Carla sem nota e Davi com nota na forma medida, Carla na de antes) e
`convite-dialogo-errado-ou-sem-nome` (nas duas formas, o diálogo de outra pessoa e o diálogo sem nome: nada sai). Na
0.17.0, os dois últimos e o `convite-dialogo-nomeia` FALHAM com «não achei na página: o nome da pessoa no diálogo do
convite», a falha do teste real. Mutantes `M-convite-nome-so-folha` («procura o nome só numa folha com a frase inteira»,
a 0.17.0), `M-convite-nome-frase-inteira` («toma por nome o resto da frase, não o `strong`») e `M-convite-sem-nome-envia`
(«envia com o diálogo sem nome»); `M-dialogo-nome` derruba também o teste novo. A forma na mentira:
`linkedin-de-mentira/TELAS.md` 6l (opção `forma_convite`, padrão a medida).

## Versão 0.17.0: os testes que faltavam, o pedido vencido, a recusa da página e os homônimos até achar

O placar único dos 213 casos de aceitação (21/11/2026) listou os testes que faltavam na extensão; cada um confere o campo
«esperado» do caso ponto a ponto, contra o LinkedIn de mentira montado como a cena, e tem defeito plantado que o derruba
(ordem `prospeccao-extensao-testes-que-faltam@1`). Quatro deles acharam defeito, consertado nesta versão, sem permissão
nova:

- **O pedido vencido não se cumpre (C33-02).** Com o Chrome parado (o computador dormindo), o pedido que o motor mandava
  ficava na fila da ponte; a ponte respondia «nao_respondeu» no prazo e o motor pedia de novo, e quando o Chrome voltava a
  extensão cumpria os dois: duas mensagens à mesma pessoa. Agora a ponte e o HTTP local mandam `vence_em` (a hora em que o
  pedido vence, em milissegundos desde 1970, o relógio da máquina), e a extensão não começa pedido vencido: devolve
  `nao_respondeu` («o pedido … venceu …; nada foi feito»). O que já começou e passa do prazo continua como antes (o prazo
  da operação, `prazo_op_ms`, é menor que o da ponte).
- **A conversa da própria pessoa sem o identificador guardado (C34-04).** `abrir_conversa {pessoa}` com a chave do perfil
  e sem o identificador interno dela guardado (a extensão a viu só no convite, antes de ser conexão) recusava a conversa
  dela também, porque a página da conversa mostra o participante pelo identificador interno. Agora lê o identificador no
  perfil dela antes (uma vez; fica guardado) e confere. Custa uma visita ao perfil, só na primeira vez.
- **A recusa da página com o texto dela (C39-07).** Um alerta novo da página (papel «alert», no documento ou na raiz
  separada) depois do clique de enviar o convite é a recusa da página: `{falha: 'recusa', texto_da_pagina, motivo}`, sem
  recibo e sem convite sem nota no lugar. A recusa da nota do mês não foi medida na página de verdade: o lugar é suposto
  (o mesmo do «Convite enviado a …»), o texto vem da página.
- **Os homônimos até achar (D71, P25; achado 11 do inventário).** A conversa de uma primeira mensagem cujo endereço não
  muda se acha abrindo os itens da lista com o nome da pessoa ATÉ ACHAR a mensagem nova pelo identificador dela (a 0.16.0
  parava em 3). O teto é o prazo da operação (`prazo_op_ms`, 120 s no uso), contado do começo da busca: depois dele não se
  abre outro item, e o prazo da operação se estende para a abertura em curso terminar (a mensagem já saiu, e a operação
  nunca acaba em «nao_respondeu» por causa da busca). A resposta diz `conversa_busca {itens, abertos, parou}`
  (`achou`, `teto` ou `fim da lista`).

Os testes novos, cada um com o caso que confere e os defeitos plantados que o derrubam:

| teste | caso | o que confere | defeitos plantados |
|---|---|---|---|
| `c39-05-nota-da-cena` | C39-05 | a nota da cena («Olá, Elisa! Vi a «Feira Modelo» — ação & sustentabilidade: vamos conversar? …») recebida igual byte a byte | M-nota-sem-acento, M-nota-primeiro-caractere, M-nota-sem-nota-no-lugar |
| `c34-03-sugestoes` | C34-03 | as sugestões Bruno e Carla e um «Conectar» antes do link da dona no documento; um convite só, a Ana, com a nota | M-dono-primeiro, M-convite-h2 |
| `c34-05-menu-cada-item` | C34-05 | depois de uma retirada, o convite pelo item do menu «Mais»; 1 de 8 itens acionado (registro `menu-item` da mentira) | M-mais, M-mais-outro-item |
| `c37-02-c56-01-sigilo` | C37-02, C56-01 | senha, cookie legível e sessão marcados em toda página; 0 ocorrências em 12 operações e no que a extensão guarda | M-sigilo-pagina-inteira |
| `c33-02-chrome-parado` | C33-02 | o Chrome do ensaio suspenso pelo tempo da cena (`C33_MINUTOS`, padrão 3; a cena pede 40); 0 mensagens no tempo parado, o pedido de então volta falha com motivo e hora, as três seguintes saem sozinhas, uma de cada | M-pedido-vencido |
| `c34-04-homonimas-ate-achar` | C34-04 (parte da extensão) | duas «Ana Fictícia», sem conversa guardada, nas duas ordens: abertas até achar a de Ana, e só até achar; nada da outra Ana entregue | M-dono, M-chave, M-dono-sem-ler-perfil |
| `c19-13-busca-sales-inteira` | C19-13 (parte da extensão) | a busca de 25 (2 preenchidos) inteira, cada lead no perfil comum (Ana em `/in/ana-ficticia`), a busca igual, nenhuma busca nova; escondida, a de 14 é falha com «N de 14» | M-sales-so-preenchidos, M-lead-sem-perfil-comum |
| `c39-07-recusa-da-nota` | C39-07 (parte da extensão) | 3 notas aceitas no mês; o quarto tentado e recusado com o texto da página; Davi sem convite nenhum | M-recusa-sem-texto, M-recusa-como-enviado, M-recusa-sem-nota-no-lugar, M-contador-proprio |
| `homonimos-ate-achar` | D71 (P25) | 5 homônimos em cima: abertos até achar; 25 e o prazo de 30 s: para no teto, com recibo e uma mensagem | M-homonimos-3, M-homonimos-sem-teto, M-conversa-nula |

O que fica para o motor em cada caso que também o pede (nada disso mudou aqui): no C34-04, ligar a resposta a Ana, parar
a sequência, não mandar a primeira mensagem do dia 3, não sugerir à outra Ana e parar de abrir itens depois de achar
(o laço dos itens pendentes é dele); no C19-13, os contatos sem duplicar (Ana uma vez) e a contagem dita na tela; no
C39-07, mostrar a falha com o texto da página, contar 3 de 4 e não pedir cota; no C37-02 e no C56-01, os dados, o
registro, a planilha exportada e os pedidos à IA sem os valores; no C33-02, registrar cada falha com motivo e hora e
mandar de novo o que falhou, dentro do horário.

## Versão 0.16.0: a conta entrada pela trigésima primeira medida

A trigésima primeira medida achou onde a página diz a conta do LinkedIn entrada no Chrome: o endereço do próprio perfil, `https://www.linkedin.com/in/me/`, aberto com a conta entrada, termina no endereço do perfil da conta, `/in/<identificador>/` (página pronta em até 6 s), e o identificador é o mesmo do link do cartão lateral do feed. No feed as classes são sorteadas e não há link canônico nem bloco `code` com o identificador; a leitura pelo endereço final não depende de classe nem da forma da página. A 0.16.0, sem permissão nova:

- **`conta_entrada`** abre `/in/me/` na aba de trabalho (em segundo plano; a aba nunca é mostrada) e espera o endereço final, lido pela própria página (`location`), até `prazo_area_ms`. Com a forma `/in/<identificador>/`, devolve `{conta, endereco_final}`, com a conta na forma única da chave (decodificada, em minúsculas). **Todo endereço final sem essa forma é «não sei»**: `{conta: null, endereco_final, motivo}`, nunca conta; o `me` do próprio atalho também. Fora do atalho e parado por `assentar_ms` (a página de entrada, outra página), responde logo; parado no atalho, espera o prazo inteiro (a página pode trocar de endereço depois de carregar). O pedido de verificação é a falha própria dele, `verificacao`;
- a conta nunca se lê por classe, cookie, pedido de rede, nem abrindo o perfil de outra pessoa; abrir o próprio perfil não é visita a outra pessoa (o LinkedIn de mentira não a põe no registro);
- **o controle sem conta entrada NÃO foi medido na página de verdade**: é suposto que o endereço final fique em `/in/me/` ou vá à página de entrada; a mentira reproduz os dois (`linkedin-de-mentira/TELAS.md` 6j), e os dois dão «não sei».

**A ligação e o prazo de guarda.** `AcessoExtensao::conta_ligada` (`ligacao/`) responde à pergunta de conta que o motor já faz ao ligar o acesso (`perguntar_conta_entrada`, junção 7) e antes de cada ação que não é visita (`perceber_conta`), pela `conta_entrada`. A conta lida fica guardada por **5 minutos** (`PRAZO_DA_CONTA`), para o próprio perfil não ser aberto a cada ação: dentro desse prazo a resposta é a guardada, sem abrir página. **O que o prazo deixa passar:** se a pessoa troca de conta no Chrome dentro dos 5 minutos depois de uma leitura, o motor só percebe a troca na primeira pergunta depois de o prazo vencer; até lá ele segue com a conta de antes, e uma ação feita nesse intervalo sai pela conta nova no LinkedIn mas fica registrada no motor com a conta de antes, e o «ok» dado na conta de antes continua valendo para ela. Percebida a troca, vale o que o motor já faz (o «ok» dado na outra conta deixa de valer). «Não sei», a resposta sem a forma da chave e a extensão sem a operação (0.15.1 e antes) viram «não sei» no motor e não ficam guardados (a pergunta seguinte lê de novo); a falha da página chega ao motor como a falha dela e apaga a guardada.

Testes: `conta-entrada-m31` (a conta pelo endereço final, igual à do cartão do feed; a conta fictícia trocada; a página que troca de endereço depois de carregar; sem visita; aba nunca mostrada) e `conta-entrada-sem-conta` (o controle suposto: a página de entrada e o atalho parado dão «não sei»; o pedido de verificação), que falham os dois na 0.15.1 («operação desconhecida»); `ligacao-conta-ponte` (o motor pergunta a conta pela ligação e pela extensão no Chrome de teste, pela ponte nativa, com a guarda encurtada para 3 s: a conta lida, a trocada dentro do prazo, que dá a guardada sem abrir o perfil, e depois dele, que é percebida, e o «não sei»; falha na 0.15.1). Mutantes `M-conta-atalho` («tomou o próprio atalho por conta»), `M-conta-entrada` («tomou a página de entrada por conta») e `M-conta-sem-esperar` («leu o endereço antes do fim»). Na ligação, os testes de unidade `conta_entrada_lida_nao_sei_e_forma`, `conta_entrada_guardada_pelo_prazo` e `motor_pergunta_a_conta_pela_ligacao`.

## Versão 0.15.1: «Aceitou seu InMail» pela vigésima nona medida

A 0.15.0, na conversa de verdade da caixa do Sales Navigator, leu certo as 3 mensagens, os autores, as horas, o assunto e o anexo, mas devolveu «aceitou: falso» com a página mostrando «Aceitou seu InMail»: ela procurava a marca só FORA das mensagens. A vigésima nona medida achou a marca DENTRO do item da mensagem de resposta da pessoa, antes do corpo: `li` › `article[tabindex]` › `div` › `div` › `span`, e o `span` tem um ícone (`li-icon`) e o texto solto ao lado, sem folha própria. A 0.15.1, sem permissão nova:

- **`aceitou`** vem de um item de mensagem (`li` › `article`) que tem, dentro, um elemento cujo texto PRÓPRIO (só os nós de texto dele, sem os filhos) é exatamente «Aceitou seu InMail»; não conta nada com `data-anonymize` nem o que está dentro disso (o corpo `p`, o assunto e o nome do anexo `h3`, o nome do autor). A mensagem que só CITA a frase, da pessoa ou do dono da conta, no corpo ou no assunto, não é aceite;
- a marca não é mais procurada fora das mensagens (era suposição da 0.15.0, nunca vista na página de verdade);
- o texto e o assunto das mensagens seguem sem a marca (o `texto` é só o corpo; o `assunto`, só o `h3`).

Testes: `sales-m29-aceite-no-item` (a 0.15.0: FALHA, «aceitou: falso», como na página de verdade) e `sales-m29-frase-citada` (os dois controles: a pessoa que cita a frase no corpo e o dono da conta que a cita no corpo e no assunto); mutantes `M-sales-aceite-fora-do-item` («não achou a marca de dentro do item»), `M-sales-aceite-corpo` e `M-sales-aceite-contem` («tomou por aceite a frase citada no corpo»); `M-sales-aceite-folha` aponta para o trecho novo. A forma na mentira: `linkedin-de-mentira/TELAS.md` 6i.

## Versão 0.15.0: a caixa do Sales Navigator pela vigésima oitava medida

A vigésima oitava medida corrige a vigésima sétima: o primeiro `article` da página ENVOLVE A CAIXA INTEIRA (a lista e a conversa). A 0.14.0 tirava tudo o que estava dentro dele e, na caixa de verdade, leu zero mensagens de uma conversa com três («aceitou: falso», «respondeu: falso»). A 0.15.0 não usa o primeiro bloco para nada, sem permissão nova:

- **mensagem** é todo `li` › `article` fora do formulário; **a lista** é todo `li` › `a` com o link /sales/inbox/<identificador> (o item da lista não tem `article`);
- **o nome da conversa aberta** vem do título `h2[aria-label="Conversa com <nome>"]` (o `[data-anonymize="person-name"]` dentro dele);
- **«Aceitou seu InMail»** está no texto da página, mas não numa folha com exatamente esse texto: a 0.15.0 tomava o menor elemento que contém a marca, fora das mensagens, da lista e do formulário (ERRADO: a vigésima nona medida a achou dentro do item da resposta da pessoa; ver 0.15.1);
- **zero mensagens nunca de conversa com trecho**: `ler_conversa_sales` espera as mensagens (até 12 s) e só devolve zero quando a lista já chegou e mostra a conversa SEM trecho; a conversa que a lista mostra com trecho e cujas mensagens não chegam é a falha `nao_carregou`, e `ler_caixa_sales` devolve essa falha (nunca uma conversa com 0 mensagens).

Testes: `sales-m28-caixa-inteira`, `sales-zero-com-trecho-e-falha`, `sales-mensagens-chegam-depois` (a 0.14.0: 0 de 3); mutantes `M-sales-zero-com-trecho`, `M-sales-primeiro-article`, `M-sales-nome-sem-titulo`, `M-sales-aceite-folha`, `M-sales-sem-esperar-mensagens`.

### O conserto pela IA na extensão (itens 86 e 87)

O motor já tinha o conserto (`motor/src/regras.rs`); a 0.15.0 cumpre as três operações da interface de acesso, sem permissão nova:

- **`usar_regras {regras}`**: o motor manda as regras em uso inteiras (`{campo: regra}`; vazio = as do programa). O roteiro de fundo as guarda e as passa em toda pergunta à página; a nova troca a anterior do mesmo campo. A página acha por elas os cinco campos: o nome do dono do perfil (conferido com o título da página), o cargo, a hora das mensagens recebidas (no item da mensagem ou nos irmãos de antes, em `datetime` ou `data-quando`), o controle de convidar (só na primeira seção; o nome no diálogo do convite segue conferido) e o campo de escrever (caixa editável ou caixa de texto).
- **Campo não achado diz qual**: pela regra em uso ou pela do programa, a falha é `nao_achei` com «campo «perfil.nome»: …» (ou `perfil.cargo`, `conversa.hora`, `perfil.convidar`, `conversa.escrever`), que o motor lê para pedir o conserto. Mensagem recebida sem hora nunca volta com a hora vazia; conversa sem campo de escrever que não é patrocinada é «campo «conversa.escrever»», e nada sai.
- **`retrato_para_achar {campo, alvo}`**: abre a página do alvo (o perfil da chave; a conversa; para o campo de escrever, a conversa ou a mensagem nova do link do próprio perfil) e devolve só o pedaço onde o campo mora: a área principal do perfil, os formulários de escrever, ou a lista das mensagens. Cópia sem roteiro, estilo, modelo, imagem, quadro, valor de campo, texto digitado na caixa e atributos de estilo, evento ou mídia; até 60 mil letras. Nunca cookie, nunca a página inteira.
- **`testar_regra {campo, alvo, regra}`**: o teste próprio do campo, no navegador (o mesmo do acesso de ensaio): nome e cargo na primeira seção com texto; convidar na primeira seção; hora legível; escrever dentro de formulário, caixa de texto ou editável. Devolve `{passou, valor, motivo}`; regra que não acha nada nunca passa.

Testes: `regra-nome-e-cargo`, `regra-retrato-e-teste`, `regra-hora`, `regra-convidar`, `regra-escrever` (a 0.14.0: 0 de 5); mutantes `M-regra-antiga` («achou o campo pela regra antiga depois de receber a nova»), `M-teste-sem-achar` («disse que a regra passou no teste sem achar o campo»), `M-teste-fora-do-dono`, `M-retrato-pagina-inteira`, `M-retrato-sem-limpar`, `M-regra-ignorada`, `M-campo-sem-nome`, `M-hora-vazia`, `M-convidar-sem-regra`, `M-escrever-sem-campo`. A versão mudada de cada campo é invenção da mentira (`linkedin-de-mentira/TELAS.md` 6g), não medida.

## Versão 0.14.0 (junção 5): a caixa de verdade do Sales Navigator (vigésima sétima medida)

A 0.13.0 errou três vezes na caixa de verdade; a 0.14.0 corrige os três, sem permissão nova:

- **A lista chega depois da página.** `ler_caixa_sales` espera (até 12 s) os itens da lista (a 0.15.0 corrige: não pelo primeiro `article`): cada link `a[href*="/sales/inbox/"]` com `div[data-anonymize="person-name"]`, `div[data-anonymize="general-blurb"]` e `time`. Devolve `{conversas: [{conversa, nome, trecho, hora, respondeu, aceitou, mensagens}], lidas, na_lista, vazia: false}`. **Caixa vazia e caixa que não carregou nunca saem iguais:** `vazia: true` (com `conversas: []`) só quando o painel diz que a caixa está vazia; sem itens e sem esse aviso no prazo, a falha `nao_carregou` («não sei se está vazia»). O texto da caixa vazia de verdade NÃO foi medido: a 0.14.0 reconhece o da mentira («Nenhuma conversa ainda.»); na página de verdade, uma caixa vazia com outro texto dá `nao_carregou`, nunca «vazia».
- **O identificador de verdade** (letras, números, «-», «_» e «=» no fim, um ou dois) é aceito em `ler_conversa_sales` e `responder_sales`.
- **As mensagens pela forma medida** (`li` › `article`, sem `li[data-urn]`): cada uma com `autor` («eu» pelo `span` «Você»; «pessoa» pelo `span[data-anonymize="person-name"]`, com `nome`), `hora` («HH:MM»), `datahora_utc` (o `datetime` do `time`), `assunto` (o `h3[data-anonymize="general-blurb"]` ANTES do corpo, só na mensagem paga), `texto` (o `p[data-anonymize="general-blurb"]`), `anexo` e `tamanho` (o `h3` DEPOIS do corpo e o `p` com «N b»); a posição separa o assunto do anexo. `aceitou` é da conversa: a marca «Aceitou seu InMail» dentro do item da resposta da pessoa (0.15.1; a 0.14.0 e a 0.15.0 a procuravam fora das mensagens). O recibo de `responder_sales` é a mensagem nova DEPOIS das que havia, nossa, com o texto e o nome do arquivo; `urn` é `sn:<conversa>:<posição>:<datetime>` (a página não traz identificador de mensagem).
- Testes novos `sales-caixa-espera-a-lista`, `sales-caixa-vazia-ou-nao-carregou`, `sales-identificador-com-igual`, `sales-mensagens-forma-medida` (0 de 4 na 0.13.0, e `sales-caixa-ler` também falha nela); mutantes M-sales-vazia-sem-carregar («devolveu a caixa vazia sem ter carregado»), M-sales-sem-espera, M-sales-id-sem-igual, M-sales-assunto-anexo e M-sales-hora-local.
- A ligação ganhou as três operações (`ler_caixa_sales`, `ler_conversa_sales`, `responder_sales`): ver «Ligação com o motor».

## Versão 0.13.0 (junção 4)

- `esta_respondendo {}`: a pergunta com nome próprio «a extensão está respondendo?»; devolve `{respondendo: true, versao}` (a versão do manifesto) sem ler nem mexer em página. A ligação a usa em `Acesso::esta_respondendo`; com uma extensão anterior, sem a operação, a ligação cai na pergunta inofensiva `tipo` e devolve `sem_operacao_propria`. Teste `esta-respondendo`; mutante M-respondendo-sem-versao.
- **A caixa do Sales Navigator (vigésima segunda medida)**, operações novas, sem permissão nova:
  - `ler_caixa_sales {quantas?}` (padrão 10, até 50): abre `/sales/inbox`, lê a lista de links `a[href*="/sales/inbox/"]` (nome e trecho) e abre cada conversa pelo endereço para dizer se a pessoa respondeu; devolve `{conversas: [{conversa, nome, trecho, respondeu, mensagens}], lidas, na_lista}`. Abrir a conversa pode marcá-la como lida na página (não medido).
  - `ler_conversa_sales {conversa}`: as mensagens da conversa (`li[data-urn]`, suposto), cada uma com `autor` («eu» pela linha «Você HH:MM», ou «pessoa»), `hora`, `texto`, `anexo` (o nome, pelo link «Baixar») e `aceitou` (a marca «Aceitou seu InMail»); e `respondeu`.
  - `responder_sales {conversa, texto, anexo?, nome?}`: só numa conversa que já existe e em que a pessoa já respondeu; sem resposta, a falha própria `mensagem_paga` e nada sai (escrever ali seria outra mensagem paga); nunca abre a escrita de mensagem paga nova (o «Enviar mensagem» do lead não é tocado). Escreve na `textarea[name="message"]` do formulário (`execCommand('insertText')`, como na medida), põe o anexo no campo de arquivo sem rótulo que o aceita (fora do formulário), espera a prévia (`h3.attachment-filename` ou «Remover anexo <nome>»), confere na hora do clique a conversa, a pessoa, o texto e o anexo, clica «Enviar» e só devolve recibo com a mensagem NOVA na conversa, nossa, com o texto e o nome do arquivo (até 15 s); sem ela, `recusa` «sem a mensagem na conversa».
  - Testes `sales-caixa-ler`, `sales-responder-texto-e-anexo`, `sales-nunca-mensagem-paga-nova`, `sales-recibo-so-com-a-mensagem` (0 de 4 na 0.12.0); mutantes M-sales-sem-recibo («disse respondido sem a mensagem na conversa»), M-sales-anexo, M-sales-paga («iniciou mensagem paga nova») e M-sales-respondeu.
  - A ligação ainda não tem estas operações (o motor não as chama nesta junção): o teste de verdade pede a extensão direto.
- Testes: `--mutante ID1,ID2` roda só os mutantes nomeados (com `--mutantes` ou `--so-mutantes`).

## Versão 0.12.0: retirar o convite, o convite pelo menu «Mais» e as 3 semanas

Pela vigésima terceira e pela vigésima quarta medidas (20/11/2026; ordem `prospeccao-juncao-3@1`), reproduzidas antes
no LinkedIn de mentira (`linkedin-de-mentira/TELAS.md`, 6d); cada ponto com teste que falha na 0.11.0 e mutante que cai:

- **`retirar_convite {chave, nome?}`**: a lista de convites enviados (recarregada), o item pela chave do perfil, o link
  «Retirar convite enviado a <nome>», o modal `dialog` aberto no documento conferido pelo título «Retirar convite» e pelo
  texto das 3 semanas (outro modal: «Cancelar», nada retirado), o botão «Retirar». Recibo SÓ com as três coisas: o aviso
  «O convite enviado a <primeiro nome> foi retirado.», o item fora da lista e o contador «Pessoas N» um a menos
  (`{retirada: {retirado, aviso, nome, contador_antes, contador_depois, em}}`); faltando uma, `recusa` sem recibo. Sem o
  convite na lista inteira: a falha própria `sem_convite`. A hora fica guardada (`retirados`). Testes
  `retirar-modal-medido`, `retirar-convite`, `retirar-sem-confirmacao`; mutantes M-retirar-aviso («disse retirado sem
  o aviso»), M-retirar-item, M-retirar-titulo, M-retirar-chave.
- **O convite pelo menu «Mais»**: sem o link de convidar na primeira seção (depois de uma retirada), o botão «Mais» da
  primeira seção e, no menu que ele abriu, o item com o rótulo exato «Convidar <nome> para se conectar» (nunca o botão
  de uma sugestão homônima); daí o diálogo de sempre. Teste `convite-pelo-menu-mais`; mutantes M-mais e M-mais-sugestao.
- **O aviso das 3 semanas** («O convite não foi enviado a <primeiro nome>. Você pode reenviar um convite 3 semanas após
  retirá-lo.»), vigiado desde antes do clique, é a falha própria `retirado_ha_pouco`: nada saiu e não é passageira.
  Teste `convite-retirado-ha-pouco`; mutante M-barrado-passageira.
- **A conversa da primeira mensagem** (vigésima quinta medida: a resposta do envio só com anexo veio com `conversa:
  null`): quando o endereço não muda no prazo, a conversa se acha sem enviar nada de novo, pelo endereço lido de novo,
  pela conversa já vista com o mesmo destinatário ou pela lista de conversas (só os itens com o nome da pessoa, abertos
  até achar a mensagem nova pelo identificador dela); a resposta diz `conversa_por`. A causa na página de verdade não foi
  medida. Teste `anexo-conversa-sem-endereco`; mutante M-conversa-nula.
- **`buscar_pessoas {termos}`** (D80, item 5): a busca de pessoas pelos termos na aba de trabalho, lida como a busca
  aberta; não abre perfil, não convida, não escreve. Teste `buscar-pessoas-sem-visitar`; mutante M-buscar-termos.
- Ligação: `retirar_convite` e `buscar_pessoas` (extensão sem a operação: «ainda não disponível»); `retirado_ha_pouco` vira
  `Falha::RetiradoHaPouco`; `sem_convite`, `Falha::Recusa`. Nenhuma permissão nova.

## Versão 0.11.0: aceite sem aba à vista, a chave numa forma só e o anexo de verdade

A 0.10.0 mostrou três defeitos na página de verdade (vigésima medida, 20/11/2026) e dois no anexo (décima oitava e
décima nona medidas). A 0.11.0 (ordem `prospeccao-juncao-2@1`); cada ponto com teste que falha na 0.10.0 contra o
LinkedIn de mentira novo e mutante que cai:

- **A chave do perfil numa forma só** (`normalizarChave`): decodificada, em minúsculas, em NFC, em toda operação
  (perfil, convite, aceite, mensagem, identificador interno, o que fica guardado). Letra com acento e símbolo («®»)
  valem; o endereço vai codificado. A chave legível e a codificada da mesma pessoa dão a mesma resposta. Teste
  `chave-com-simbolo`; mutantes M-chave-forma («respondeu nenhuma para quem aceitou») e M-chave-valida.
- **`convite_aceito {chave, desde?, nome?}` sem aba à vista.** Numa aba nunca mostrada a lista de conexões traz só as
  10 primeiras e não tem o botão «Carregar mais». A ordem: a lista de convites enviados inteira («pendente»); as
  conexões já carregadas, sem clicar, pela chave («aceito», `por: conexoes-carregadas`); a busca de pessoas só de 1º
  grau pelo nome (`/search/results/people/?keywords=<nome>&network=%5B%22F%22%5D`), conferindo a chave do cartão e o
  «1°» («aceito» ou «nenhuma», `por: busca-primeiro-grau`). O nome vem do argumento `nome` ou do que a extensão
  guardou ao ver a pessoa (`nomes_vistos`: lista de enviados, convite, perfil). Sem nome, a falha própria `sem_nome`,
  nunca «nenhuma». As primeiras conexões incompletas (menos que 10 ou que o contador) são `nao_carregou`. `desde` só
  volta na resposta: não decide. Testes `aceite-sem-aba-a-vista`, `aceite-pela-lista-de-conexoes`,
  `aceite-lista-pela-metade`, `aceite-1087-medido`; mutantes M-aceite-sem-achar, M-sem-nome-nenhuma («respondeu
  nenhuma sem ter nome para buscar»), M-busca-sem-chave (homônimo), M-aceite-clica.
- **`ler_conexoes` além das carregadas sem o botão**: falha própria `conexoes_so_a_vista` («a lista de conexões só
  carrega mais que as N primeiras com a aba à vista»), sem resposta parcial. Com o botão (janela já mostrada) segue
  como na 0.10.0. Testes `conexoes-alem-das-carregadas`, `conexoes-com-botao-interrompida`; mutante M-so-a-vista-parcial.
- **A primeira mensagem** confere a conexão pelas carregadas e, fora delas, pela busca de 1º grau pelo nome (o
  guardado ou, sem ele, o do perfil); a pessoa confirmada fica guardada (`conexoes`).
- **O anexo.** O campo se escolhe pelo que aceita (`accept`; o primeiro campo só aceita imagem); a prévia com o nome
  do arquivo é o sinal de anexo posto (o campo fica vazio quando a página aceita); na hora do clique, uma só prévia,
  com o nome; «enviado» só com o nome do arquivo na mensagem nova (mensagem só com anexo não tem corpo); envio recusado
  depois de o anexo posto tira a prévia da caixa; anexo de outro envio preso na caixa: nada sai. O anexo de mensagem
  enviada se lê pelo botão com o nome e «Baixar». Testes `anexo-so-arquivo`, `anexo-recusa-tira-previa`,
  `anexo-sem-nome-na-mensagem`, `mensagem-com-anexo`; mutantes M-anexo-campo-classe, M-anexo-files, M-anexo-sem-nome
  («disse enviado sem o anexo na mensagem»), M-previa-presa, M-anexo-preso-antes, M-anexo-grupo, M-corpo-nome.
- Saíram três mutantes da 0.10.0 cujo teste deixou de existir com o desenho novo: M-para-cedo, M-desde-45 e
  M-desde-argumento (o aceite não para mais pela data do convite).
- Suposto, não medido: «Nenhum resultado» conferido de novo 1,5 s depois (a busca pode montar os cartões aos poucos);
  homônimos e nome com acento na busca; texto e anexo juntos numa mensagem só; o trecho da lista de conversas para a
  mensagem só com anexo (a conversa se dá por assentada quando a última traz o nome do arquivo); o anexo na bolha.

## Versão 0.10.0: a lista de conexões de verdade e a busca do Sales Navigator

A 0.9.0 leu 0 de 1.087 conexões na página de verdade (décima sétima medida, 20/11/2026): a lista de conexões não
tem item com papel de item de lista. A 0.10.0 (ordem `prospeccao-extensao-conexoes-e-sales-navigator@1`); cada
ponto com teste que falha na 0.9.0 contra o LinkedIn de mentira novo e mutante:

- **A lista de conexões pelo bloco medido.** O contador é um `p` «<N> conexões» com ponto de milhar; a coluna
  `main [data-testid="lazy-column"]`; cada filho dela com link `/in/<chave>/` é uma conexão (os outros são os
  separadores); de cada bloco: a chave, o endereço, o nome (o link do nome, com texto), o cargo (a folha fora de
  link entre o nome e a data) e a data em que a conexão foi feita (`conectado_em`, aaaa-mm-dd, de «Conexão feita
  em <dia> de <mês> de <ano>»). Mais conexões só pelo botão «Carregar mais» (texto exato, dentro de `main`), um
  clique de cada vez, esperando as novas chegarem (prazo de 10 s por clique; medido: menos de 3 s). Não rola a
  janela.
- **Paradas da leitura.** Lê-se do topo (a mais nova) para baixo e para em uma de quatro: achou a chave pedida,
  passou da data pedida (um bloco com data anterior), leu a quantidade pedida ou chegou ao contador (o fim).
  Qualquer outra parada é falha, nunca resposta: o botão sumiu antes do contador (`nao_carregou`, «lidas N de M
  conexões: o botão «Carregar mais» sumiu antes do fim da lista»), o clique não trouxe nada no prazo
  (`nao_carregou`), a lista não se achou (`nao_achei`), bloco sem endereço ou, parando por data, sem data
  (`nao_achei`).
- **`convite_aceito {chave, desde?}`.** Lê inteira a lista de convites enviados: quem está nela segue
  «pendente» (sem ler a de conexões). Fora dela, lê a de conexões do topo até achar a pessoa («aceito»), até
  passar da data do convite ou até o fim («nenhuma»: recusado ou retirado, nunca aceito). Nunca a lista inteira a
  cada vez: quem aceitou depois do convite está acima de qualquer conexão mais antiga que ele. A data do convite:
  o argumento opcional `desde` (data ou hora), senão a hora que a extensão guardou (`convites_vistos`) ao enviar o
  convite ou ao ver a pessoa pela primeira vez na lista de enviados, senão 45 dias atrás. A resposta traz, além
  de `aceito`, `estado` e `motivo`: `lidas`, `cliques`, `lido_ate` (a data da última conexão lida), `total`,
  `desde` e `desde_fonte`. Contra 1.087 conexões na mentira: aceitou ontem, 0 cliques; pendente, 0 cliques;
  nenhuma com o convite guardado hoje, 0 cliques; nenhuma sem data (45 dias), 8 cliques (números da entrega).
- **`ler_conexoes {ate?, quantidade?}`** devolve a lista como antes (cada uma agora com `cargo` e
  `conectado_em`): com `ate`, do topo até passar da data; com `quantidade`, as N primeiras; sem limite, a lista
  inteira, com o prazo da operação estendido em proporção ao contador (10 s por clique possível). As chaves lidas
  ficam guardadas como conexões confirmadas.
- **A primeira mensagem** a quem a extensão ainda não confirmou: lê do topo até achar a pessoa; sem achar, até o
  fim da lista, e então `nao_conexao`.
- **`ler_busca_sales {pagina?}`** (décima e décima primeira medidas): na aba que a pessoa deixou com a busca de
  pessoas do Sales Navigator (`/sales/search/people…`, a mais recente), lê o total («340 mil resultados» vira
  `total` 340000 com `aproximado`), a página, quantas páginas, e de cada item o nome, o cargo, a empresa, o local
  (pelos `data-anonymize` medidos), o grau («· 2º»), o identificador e o endereço do lead. Rola item a item até a
  vista (como a página pede) e volta a rolagem ao lugar. Nunca devolve a busca pela metade: o item que não se
  preenche em 4 s encerra a leitura com falha, `busca_sales_escondida` («a busca do Sales Navigator só se preenche
  com a aba à vista …; nada foi devolvido») quando a página informa que está escondida, `nao_carregou` quando não.
  Não finge que a aba está à vista. Com `pagina`, clica antes em «Página N» (só quando pedida). Nas boas-vindas
  do Sales Navigator, recusa sem clicar (o «Comece já» é aceite de termos, da pessoa).
- **`perfil_comum_do_lead {lead}`** (décima segunda medida): abre na aba de trabalho a página do lead
  (`/sales/lead/<ACw…>,NAME_SEARCH,<código>`), abre o menu «Abrir menu de estouro de ações», lê o link
  «Visualizar perfil do LinkedIn» e fecha o menu; devolve `perfil_url`, `chave`, `nome` e `lead`. Não salva, não
  convida, não escreve. Abrir a página do lead conta como visita (décima medida).
- Nenhuma permissão nova no manifesto; o contrato das operações antigas não muda (argumentos novos opcionais,
  campos novos a mais na resposta).

## Versão 0.9.0: o aceite pela lista de conexões, o topo do perfil e a volta depois de dormir

> A leitura da lista de conexões e o `convite_aceito` desta versão foram trocados na 0.10.0 (acima): a forma da
> lista era suposta e é falsa. O resto vale.

A 0.8.0 disse, na página de verdade, que um convite ainda pendente tinha sido aceito (décima sexta medida,
19/11 e 20/11/2026): no perfil de quem NÃO aceitou havia dois textos de grau, «· 1º» e «• 2º», um deles que não
aparece na tela; link de mensagem com destinatário mesmo sem conexão (a conta medida escreve a quem não é
conexão); e, com a aba escondida, nem o link de convidar nem o de «Pendente». O sinal do perfil (o da 0.8.0) não
presta. A 0.9.0 faz assim (ordem `prospeccao-extensao-aceite-pela-lista@1`); cada ponto com teste que falha na
0.8.0 e mutante:

- **O aceite** (`convite_aceito {chave}`) NÃO abre o perfil: lê inteiras a lista de convites enviados e a lista de
  conexões (`/mynetwork/invite-connect/connections/`, a medida «Adicionados recentemente») e devolve `estado`:
  «aceito» só quando o endereço do perfil está na lista de conexões; «pendente» quando está na de convites
  enviados; «nenhuma» quando não está em nenhuma das duas (recusado ou retirado, nunca aceito). Lista que não
  carregou inteira (menos itens que o contador «<N> conexões» ou «Pessoas N») é a falha `nao_carregou`; lista que
  não se achou é `nao_achei`; nas duas ao mesmo tempo, `nao_carregou`. O grau escrito no perfil e o link de
  mensagem não valem como sinal de aceite. Operação nova `ler_conexoes` (a lista inteira, para conferir).
- **A primeira mensagem** a quem não tem conversa (`enviar_mensagem` com `destino.pessoa`, os dois caminhos) só
  sai para quem a lista de conexões confirma: antes de abrir o perfil, lê a lista inteira; fora dela, a falha
  própria `nao_conexao` («… não está na lista de conexões …; nada foi aberto»), sem abrir o perfil nem as
  mensagens.
- **O grau** só pelo texto de grau que APARECE na tela (o estilo calculado: nem `display: none`, nem `visibility`
  oculta, nem a forma só para leitor de tela, recortada em 1 px). Nenhum ou dois graus diferentes à vista: `grau`
  `null` («não sei»).
- **Cargo e local** pelas folhas medidas (nome, os dois textos de grau, cargo, empresa como link, local, ponto,
  «Dados de contato»): tirados os textos de grau e os pontos soltos, o cargo é a primeira folha fora de link e o
  local a última fora de link antes de «Dados de contato». A 0.8.0 leu cargo «• 2º» e local «·».
- **A volta depois de dormir.** Cada pergunta à página tem prazo: uma aba congelada pelo Chrome (o que ele faz com
  abas em segundo plano) aceita a pergunta e nunca responde, e a 0.8.0 ficava pendurada ali, com as operações
  seguintes esperando atrás. A 0.9.0: a página que não responde vira a falha `nao_respondeu` e, na navegação, a
  aba é trocada por outra em segundo plano; cada operação tem prazo (`prazo_op_ms`, padrão 120 s; vencido,
  `nao_respondeu`, a aba de trabalho sai e a fila anda); a ligação com a ponte se refaz logo que cai (espera
  crescente de 0,3 s a 30 s enquanto a ponte não abre; o despertador de 30 s fica de reserva). A ponte devolve
  `{"falha": "nao_respondeu", "erro": "a extensão não respondeu no prazo (…)"}` no prazo do pedido (`prazo_ms`;
  sem ele, 150 s) em vez de deixar o pedido pendurado; a ligação trata isso como falha passageira
  (`Falha::NaoCarregou`). Nenhuma permissão nova no manifesto.

## Versão 0.8.0: o perfil de verdade, a primeira mensagem a uma conexão nova e o aceite

> O aceite e as linhas do topo desta versão foram trocados na 0.9.0 (acima); o resto vale.

A 0.7.0 falhou na página de verdade com «não achei na página: o nome do perfil»: o perfil novo do LinkedIn não
tem título de primeiro nível. O gerente mediu o perfil novo, a primeira mensagem a uma conexão nova e como o
aceite de um convite aparece (décima quarta e décima quinta medidas, 19/11/2026). A 0.8.0 faz assim (ordem
`prospeccao-extensao-perfil-de-verdade@1`); cada ponto com teste que falha na 0.7.0 e mutante:

- **O nome do perfil.** Pelo título de segundo nível (`h2`) da PRIMEIRA `section` de `main`, conferido contra o
  título da página («<nome> | LinkedIn», sem o «(N) » de avisos, se houver). Os dois têm de bater: se não
  baterem, ou faltar um, falha `nao_achei` com o motivo («…não bate com o título da página…»), nunca um nome
  errado. O primeiro `h2` de `main` não serve (as sugestões, com o próprio título, podem vir antes). Vale para
  `ler_perfil`, `enviar_convite` (o nome conferido no diálogo é este), a primeira mensagem e o aceite.
- **As linhas do topo.** A primeira seção traz, em linhas: nome, grau («· 1º»), cargo, local, «Dados de
  contato», empresa, escola, seguidores, conexões. `ler_perfil` devolve `grau` (1, 2 ou 3), `titulo` (o cargo)
  e `local`: cargo e local são as linhas entre o grau e «Dados de contato» (sem «Dados de contato», só o cargo).
- **Parte que não carregou.** Com a aba escondida só carregaram o cartão do topo e «Atividades». As partes
  `sobre`, `destaques`, `servicos` e `publicacoes` que não aparecem em 1,5 s saem `null` e listadas em
  `nao_carregou`, nunca vazias como se não existissem (a página não diz se a parte não carregou ou não existe:
  as duas saem assim). Aceita «Atividade» e «Atividades».
- **O link de mensagem do próprio perfil.** O `a[href*="/messaging/compose/"]` «Enviar mensagem» da primeira
  seção; sem ele, e só com o topo dizendo 1º grau, o primeiro de `main`. Num perfil que não é de 1º grau os
  links «Enviar mensagem» da página são de cartões de OUTRAS pessoas: não servem (a 0.7.0 tomava o primeiro
  deles e guardava o identificador de outra pessoa).
- **A primeira mensagem** (caminho padrão `pagina-nova`): abre o ENDEREÇO do link de mensagem do próprio
  perfil (`/messaging/compose/?profileUrn=…&recipient=…&screenContext=NON_SELF_PROFILE_VIEW&interop=msgOverlay`),
  que dá uma página inteira com «Mensagem nova» e a área «Inserir destinatários da mensagem». Antes de digitar
  e na hora do clique confere: o `recipient` do endereço é o do perfil, há UMA pílula (`.artdeco-pill__text`) e
  ela traz o nome da pessoa pedida. Digita, confere o texto idêntico, envia e devolve o recibo com o
  identificador da mensagem e a conversa do endereço novo (`/messaging/thread/<id>/`, sem recarregar). Sem link
  de mensagem no perfil (não é conexão): recusa sem abrir as mensagens.
- **Convites enviados: o nome.** O primeiro link do perfil no item é o da foto, sem texto (por isso a 0.7.0
  leu o nome vazio): o nome é o primeiro link do mesmo perfil com texto ou, sem ele, a primeira linha do item.
- **O aceite** (operação nova `convite_aceito {chave}`): abre o perfil (é visita) e diz `aceito: true` só pelo
  sinal completo: grau 1 nas linhas do topo, sem o controle de convidar nem o de «Pendente», com o link de
  mensagem do próprio perfil (o identificador interno fica guardado). Recusado ou retirado também some dos
  pendentes e NÃO é aceite (`aceito: false`, com o grau e o motivo). Sem o grau no topo: `nao_achei`.

## Versão 0.7.0: convite, convites enviados e hora pela página de verdade

O gerente enviou à mão, na página de verdade, um convite sem nota e um com nota e leu a lista de convites
enviados e a hora das mensagens (décima segunda e décima terceira medidas, 19/11/2026). A 0.7.0 faz assim
(ordem `prospeccao-extensao-convite-de-verdade@1`); cada ponto com teste que falha na 0.6.0 e mutante:

- **A pessoa certa.** O controle de convidar do dono do perfil é um LINK `a[href*="/preload/custom-invite/"]`
  com `?vanityName=<endereço do perfil>`; a mesma página tem BOTÕES «Convidar <outra pessoa> para se conectar»
  nas sugestões. A extensão acha o do dono pelo endereço do perfil aberto (`/in/<endereço>/` igual ao
  `vanityName`), nunca pelo texto, e confere o rótulo «Convidar <nome do perfil> para se conectar»; sem ele
  (conexão de 1º grau, convite já pendente, link de outra pessoa), recusa sem clicar. A 0.6.0 achava pelo
  rótulo com o nome e, na página com um homônimo nas sugestões, clicava no botão dele.
- **O diálogo nomeia a pessoa.** Ele abre na raiz separada (`#interop-outlet`, a mesma da bolha), com
  `aria-labelledby="send-invite-modal"`; a extensão lê «…personalizar seu convite a <nome>.» e recusa (fechando
  o diálogo) quando o nome não é o do perfil. Sem o diálogo, sem a frase ou sem um botão: «não achei».
- **A nota.** «Adicionar nota» troca o conteúdo do mesmo diálogo; a extensão lê o limite no texto («Restrinja a
  nota pessoal a <N> caracteres.») e confere que o contador diz o mesmo; nota maior que ele: falha própria
  `nota_longa`, com `limite` e `tamanho` e o motivo dizendo o limite lido, sem digitar nada. Senão digita
  (`execCommand('insertText')`, o caminho medido), confere o campo idêntico ao texto, o contador «<tamanho> de
  <N>» e o botão «Enviar convite» ligado, e só então clica. O limite lido fica guardado (`limite_nota`, operação
  de mesmo nome; o motor o guarda por conta).
- **Recibo.** Depois do clique: o aviso «Convite enviado a <primeiro nome>.» (vigiado desde antes do clique,
  porque some), o link «Pendente; clique para retirar o convite enviado a <nome>» e o controle do dono fora da
  página; só com os três sai o recibo `{urn: null, conversa: null, convite: {pendente, aviso, nota, limite}}`.
  Aviso de limite de convites e pedido de verificação continuam parando (`limite`, `verificacao`).
- **Convites enviados.** `ler_convites_pendentes` lê a página `/mynetwork/invitation-manager/sent/` pela
  estrutura medida: o contador «Pessoas N» e os itens `[role="listitem"]` da coluna `[data-testid="lazy-column"]`
  (sem `ul`/`li`); de cada um, `chave`, `perfil_url`, `nome`, `tempo` («Enviados há …») e `nota` (o texto depois de
  «Retirar»). Sem o contador ou sem a coluna: «não achei». Menos itens que o contador: «não carregou» (lista pela
  metade nunca sai: o motor lê convite que falta como aceito). Lista vazia só com «Pessoas 0».
- **Hora das recebidas.** Cada mensagem é um `div[data-event-urn]` dentro de `li.msg-s-message-list__event`;
  a hora do grupo fica no `li` da primeira mensagem do grupo, DEPOIS dela; as seguintes não têm hora. A
  extensão sobe do `li` da mensagem pelos `li` anteriores até o primeiro com a hora (sem passar do título do
  dia). A 0.6.0 tomava «o último grupo antes da mensagem» e dava a hora do grupo anterior (medido: 15:28 no
  lugar de 15:31).

## Versão 0.6.0: junção com o motor e a oitava medida

O gerente usou a 0.5.0 no LinkedIn de verdade em 19/11/2026 (oitava medida). A 0.6.0, junto com o motor da
mesma ordem (`prospeccao-juncao-motor-extensao@1`), corrige o que apareceu e fala o mesmo contrato do motor:

- **um contrato só com o motor**: a ligação (`ligacao/`) cumpre os acréscimos da interface `Acesso`:
  `abrir_conversa_conferida` (abre pela chave do item ou pelo identificador da conversa e devolve o
  identificador do endereço e o identificador interno do participante; com a pessoa esperada, recusa sem
  ler a conversa de outra pessoa), `perfil_da_conversa` (só o que a extensão já viu: item novo = «não
  sei»), `enviar_mensagem_conferida` (escreve só se a conversa for da pessoa), `id_interno_do_perfil` (o
  `recipient` do link «Enviar mensagem» lido no perfil: o motor o guarda no contato e confere o dono por
  ele, nunca pelo nome), `lista_sem_identificador` (o item da lista traz só a chave do item: o motor nunca
  guarda conversa por ela) e `escolher_primeira_mensagem` (o caminho que a pessoa escolheu no motor);
- **falhas com tipo próprio**: «a página não carregou» (`nao_carregou`, também a página que não respondeu e
  a conversa que não assentou) e «não achei na página» (`nao_achei`) chegam ao motor como
  `Falha::NaoCarregou` e `Falha::NaoAchei`, nunca como falha comum de rede, lista vazia ou «ninguém respondeu»;
- **conversa lida só assentada**: a página troca de conversa na hora e mostra as mensagens aos poucos
  (medido: 1 de 7 em 0,1 s, as 7 em 5 s). A extensão só lê (e só escreve) quando a conversa no endereço, o
  participante e a contagem de mensagens ficam iguais por `assentar_ms` (padrão 1,5 s) e a última mensagem é
  a do trecho do item ativo da lista; sem isso no prazo, falha `nao_carregou`;
- **hora da mensagem**: a do cabeçalho do grupo (`.msg-s-message-group__timestamp`) com o dia
  (`.msg-s-message-list__time-heading`), ou a do indicador «Enviado em <data> às <hora>» da mensagem enviada;
- **item promovido**: o trecho que começa por «Em destaque •» é patrocinado (medido); o selo «Patrocinado»
  fica como segunda opção;
- **a opção de mostrar a aba saiu**: a extensão nunca mostra a aba de trabalho; a opção que a 0.5.0 guardava
  é apagada do armazenamento quando a 0.6.0 é instalada ou atualizada;
- **aba de trabalho lembrada**: o número da aba fica guardado; quando a extensão recarrega (ou o Chrome para
  o roteiro de fundo), a mesma aba continua sendo a de trabalho, recarregada para o roteiro de página novo
  entrar; ao abrir o Chrome o número guardado é esquecido (as abas renascem com outro número).

## Versão 0.5.0: o que mudou com o uso na página de verdade

A 0.4.0, usada pelo gerente no LinkedIn de verdade em 19/11/2026 (quinta medida), leu a lista pela raiz
`/messaging/` (que abre sozinha a conversa mais recente e a marca como lida), devolveu lista VAZIA sem ter
achado a lista e não enviou pela bolha do perfil (a bolha só carrega na página que ficou à vista). A 0.5.0:

- **conversa conhecida** (a que o motor já conhece): abre, lê e envia pela página `/messaging/thread/<id>/`
  na aba de trabalho, em segundo plano, sem mostrar aba nenhuma (medido: essa página carrega tudo no
  documento principal numa aba nunca mostrada). O identificador da conversa é o do endereço;
- **dono da conversa**: depois de abrir e antes de ler ou enviar, lê na página o perfil do outro
  participante (título da conversa e o link dele) e o devolve; recusa agir quando o motor disse de quem a
  conversa deveria ser (`pessoa`) e não é;
- **lista de conversas**: lida na página «mensagem nova» (`/messaging/thread/new/`), que não abre conversa
  (sexta medida); nunca pela raiz. O item da lista não tem identificador (medido): cada item volta com uma
  chave (`item-…`, de nome, hora, trecho e posição entre iguais), mais nome, trecho, hora, não lida e
  patrocinada. A extensão só abre o item quando o motor pede aquela chave, e ao abrir devolve o
  identificador do endereço e o perfil do participante (e guarda a ligação para responder depois);
- **primeira mensagem** a quem ainda não tem conversa: dois caminhos, por `configurar {primeira_mensagem}`,
  para o gerente medir na página de verdade: `pagina-nova` (padrão; vai à página «mensagem nova» com o
  destinatário tirado do link «Enviar mensagem» do perfil) e `bolha` (a bolha do perfil, como na 0.4.0; só
  funciona na página do perfil que ficou à vista: a carga vale por página);
- **não achei ≠ vazio**: toda leitura que não acha, dentro do prazo, o lugar onde a coisa mora (lista de
  conversas, resultado da busca, nome do perfil, lista de convites) devolve a falha `nao_achei` com o
  motivo; lista vazia só quando o lugar foi achado e está vazio;
- o **número do menu** deixou de ser sinal de resposta nova (`ler_menu` devolve `confiavel: false`): no feed
  ele vem sem número havendo não lida;
- **não recarrega** a página quando a aba já está nela (a carga da bolha vale por página). Exceção: a lista
  de convites enviados, que não se atualiza sozinha, recarrega;
- **nenhum caminho visita a raiz** `/messaging/`: o código não tem esse endereço e `ir()` recusa a raiz.

## O que a extensão faz a mais que o acesso de ensaio (C65-01; medido em 21/11/2026, sem mudar o comportamento)

O caso C65-01 pede «as mesmas ações, na mesma ordem» pelos dois acessos. O ensaio do item 65 (`ensaio-extensao`, a mesma
campanha de 5 dias, pela ponte e pelo HTTP local) guarda cada ação na página dos dois acessos (`acoes_na_pagina_ensaio` e
`acoes_na_pagina_extensao`, do registro do LinkedIn de mentira). Os 7 convites e mensagens saem iguais e na mesma ordem
(hora, destinatário, texto e nota), e as 3 visitas do passo «visitar» estão nos dois. A extensão faz 6 ações a mais, as
mesmas nos dois canais:

| # | ação a mais pela extensão | para | dia e hora do ensaio | logo antes de | por quê |
|---|---|---|---|---|---|
| 1 | perfil aberto (visita) | Ana | dia 2, 09:08 | o convite a Ana | o convite só se faz pelo controle do dono, no perfil dele (décima segunda medida); o acesso de ensaio manda o convite direto, sem página |
| 2 | perfil aberto (visita) | Bruno | dia 2, 09:16 | o convite a Bruno | idem |
| 3 | perfil aberto (visita) | Carla | dia 2, 09:23 | o convite a Carla | idem |
| 4 | perfil aberto (visita) | Ana | dia 3, 09:08 | a primeira mensagem a Ana | a primeira mensagem sai pelo endereço do link «Enviar mensagem» do próprio perfil (décima quinta medida) |
| 5 | perfil aberto (visita) | Bruno | dia 3, 09:15 | a primeira mensagem a Bruno | idem |
| 6 | conversa aberta | Bruno | dia 5, 09:37 | a mensagem na conversa de Bruno | escrever numa conversa conhecida é abrir a página dela (quinta medida); a de Ana já estava aberta pela leitura da resposta, e a extensão não recarrega |

Do acesso de ensaio sem par na extensão: 0. A diferença é de meio, não de saída: nenhuma visita ou abertura a mais é a
quem o motor não mandou convidar ou escrever. O efeito fora do sistema: a pessoa visitada vê a visita ao perfil (no
LinkedIn de verdade, «quem viu seu perfil»), e cada visita conta no que o LinkedIn mede da conta. A decisão (o caso aceitar
o meio de cada acesso, ou o acesso de ensaio passar a registrar a mesma visita e a mesma abertura, que é mudança no motor)
é do gerente; a extensão não muda.

## Como acha cada campo

Pelo rótulo (`aria-label`), pelo papel (`role`), pelo texto do botão, pelo endereço do link (`href`) e
pelo identificador estável de cada mensagem (`data-event-urn`). Nunca por classe embaralhada. Na área de
mensagens a medida deu os nomes legíveis `msg-…` (a lista, o item, a hora, o trecho, a marca de conversa
ativa, o contador de não lida, o título da conversa, a pílula do destinatário): onde a medida só deu esse
nome, ele é a forma de achar; onde há rótulo ou papel, entra como **segunda opção**, marcada assim no
código (`pagina.js`).

### Os rótulos do LinkedIn em português que a extensão compara (inventário de 21/11/2026)

A extensão acha botões, diálogos, avisos, contadores e datas também pelo texto que a página mostra, e esse texto é o do
LinkedIn em português: com a conta do LinkedIn em outro idioma, cada linha abaixo deixa de achar o que procura (a leitura
vira «não achei» ou «não carregou», e o envio não sai). Inventário só, sem mudança no código: o idioma é decisão aberta do
operador. 72 rótulos em 1 arquivo: todos em `pagina.js`; `sw.js` não compara texto da página (lido inteiro). A recusa da
página do convite (0.17.0) se acha pelo papel «alert», não pelo texto. Linhas do commit desta tabela; a lista se gera por
programa a partir de um trecho de cada linha (o mesmo trecho achado uma vez só no arquivo). As linhas de `pagina.js` são
as da 0.17.2 (as depois da 405 refeitas pela diferença entre a 0.17.0 e a 0.17.2, com o trecho de cada uma conferido na
linha nova; as duas da frase do convite, à mão).

| arquivo | linha | texto do LinkedIn comparado | para que serve |
|---|---|---|---|
| `pagina.js` | 87 | «Baixar» | anexo de mensagem enviada (o botão de baixar com o nome do arquivo) |
| `pagina.js` | 91 | «Anexo:» | anexo na bolha (forma antiga, suposta) |
| `pagina.js` | 92 | «Anexo: <arquivo>» | nome do anexo na bolha (forma antiga, suposta) |
| `pagina.js` | 105 | «janeiro … dezembro» | nome do mês no título do dia e na data «<d> de <mês>» (hora das mensagens) |
| `pagina.js` | 114 | «hoje» | título do dia «Hoje» na conversa (hora das mensagens) |
| `pagina.js` | 115 | «ontem» | título do dia «Ontem» na conversa (hora das mensagens) |
| `pagina.js` | 116 | «<d> de <mês> [de <aaaa>]» | data por extenso no título do dia |
| `pagina.js` | 135 | «Enviado em <dd>/<mm>/<aaaa> às <hh>:<mm>» | hora da mensagem enviada, pelo título do indicador |
| `pagina.js` | 174 | «Enviado em» | achar o indicador de enviada (recibo da mensagem) |
| `pagina.js` | 180 | «Conexão de 1º grau» | grau no topo do perfil |
| `pagina.js` | 181 | «Conexão de 2º grau» | grau no topo do perfil |
| `pagina.js` | 182 | «Conexão de 3º+ grau» | grau no topo do perfil |
| `pagina.js` | 196 | «Nenhum resultado» | busca de pessoas aberta vazia (diferente de «não carregou») |
| `pagina.js` | 251 | «· 1º / • 2º / 3º+» | texto de grau à vista no topo do perfil |
| `pagina.js` | 285 | «Dados de contato» | fim do topo do perfil: o local é a última folha antes dele |
| `pagina.js` | 298 | «Sobre, Destaques, Serviços, Atividade, Atividades» | títulos das partes do perfil lidas |
| `pagina.js` | 310 | «Sobre» | tirar o título da parte «Sobre» do texto lido |
| `pagina.js` | 333 | «Enviar mensagem» | link de mensagem do próprio perfil (destinatário e conexão) |
| `pagina.js` | 369 | «Limite de convites» | aviso de limite de convites (para e chama a pessoa) |
| `pagina.js` | 391 | «Pendente; clique para retirar o convite enviado a <nome>» | convite já pendente ao dono do perfil; confirmação do convite |
| `pagina.js` | 403 | «Fechar; Cancelar a inclusão da nota» | fechar o diálogo do convite sem enviar |
| `pagina.js` | 432 | «<n> de <limite>» | contador da nota do convite |
| `pagina.js` | 441 | «Convite enviado a <primeiro nome>.» | aviso de convite enviado (recibo do convite) |
| `pagina.js` | 457 | «Mais» | botão «Mais» da primeira seção do perfil (convite pelo menu) |
| `pagina.js` | 466 | «Convidar <nome> para se conectar» | item de convidar no menu «Mais» |
| `pagina.js` | 476 | «O convite não foi enviado a <primeiro nome>. Você pode reenviar um convite 3 semanas após retirá-lo.» | aviso das 3 semanas depois de retirar (falha própria) |
| `pagina.js` | 509 | «Convidar <nome> para se conectar» | rótulo do controle de convidar do dono |
| `pagina.js` | 418 | «Adicione uma nota para personalizar seu convite a <nome>.» | nome da pessoa no diálogo do convite (a forma de antes: a frase inteira numa folha) |
| `pagina.js` | 415 | «Adicione uma nota para personalizar seu convite a» | tirar o nome da frase do diálogo; nas medidas de 23/11/2026, o nó de texto antes do `strong` com o nome, procurado entre os nós de texto filhos do elemento (linha 423), pulados os vazios (0.17.2) |
| `pagina.js` | 526 | «Enviar sem nota» | convite sem nota |
| `pagina.js` | 532 | «Adicionar nota» | abrir o campo da nota |
| `pagina.js` | 537 | «Restrinja a nota pessoal a <n> caracteres» | limite da nota lido na página |
| `pagina.js` | 553 | «Enviar convite» | enviar o convite com nota |
| `pagina.js` | 559 | «<n> de <limite>» | contador batendo com a nota antes de enviar |
| `pagina.js` | 585 | «Escreva uma mensagem» | caixa de escrever (bolha, conversa, mensagem nova) |
| `pagina.js` | 590 | «Enviar» | botão de enviar a mensagem (segunda opção, depois do tipo «submit») |
| `pagina.js` | 694 | «Feche sua conversa com» | achar a bolha da conversa |
| `pagina.js` | 701 | «Feche sua conversa com» | achar o botão de fechar da bolha (nome do destinatário) |
| `pagina.js` | 702 | «Feche sua conversa com <nome>» | nome do destinatário na bolha |
| `pagina.js` | 748 | «Em destaque •» | item patrocinado na lista de conversas |
| `pagina.js` | 749 | «Patrocinado» | item patrocinado na lista (segunda opção) |
| `pagina.js` | 807 | «Patrocinado» | conversa patrocinada montada |
| `pagina.js` | 831 | «Em destaque •» | o item ativo patrocinado não é sinal de conversa assentada |
| `pagina.js` | 864 | «Patrocinado» | conversa patrocinada ao ler (recusa) |
| `pagina.js` | 881 | «Patrocinado» | conversa patrocinada ao enviar (recusa) |
| `pagina.js` | 936 | «Pessoas <n>» | contador da lista de convites enviados (lista inteira) |
| `pagina.js` | 937 | «Pessoas» | número do contador de convites |
| `pagina.js` | 949 | «<n> conexão / <n> conexões» | contador da lista de conexões (lista inteira) |
| `pagina.js` | 953 | «Conexão feita em <d> de <mês> de <aaaa>» | data de cada conexão (aceite do convite) |
| `pagina.js` | 971 | «Conexão feita em» | achar a data no bloco da conexão |
| `pagina.js` | 978 | «Carregar mais» | botão que traz mais conexões |
| `pagina.js` | 1045 | «Nenhum resultado» | busca de 1º grau sem a pessoa (aceite e primeira mensagem) |
| `pagina.js` | 1057 | «• 1° / · 1º» | cartão de 1º grau na busca de 1º grau |
| `pagina.js` | 1084 | «<n> resultado(s) / <n> mil resultados» | total da busca do Sales Navigator |
| `pagina.js` | 1111 | «Página <n>» | páginas da busca do Sales Navigator |
| `pagina.js` | 1120 | «Página <n>» | ir à página pedida da busca do Sales Navigator |
| `pagina.js` | 1132 | «Abrir menu de estouro de ações» | menu de ações do lead |
| `pagina.js` | 1135 | «Visualizar perfil do LinkedIn» | do lead ao perfil comum |
| `pagina.js` | 1150 | «Retirar» | fim do item na lista de convites enviados |
| `pagina.js` | 1151 | «Enviado(s) há …» | tempo do convite na lista de enviados |
| `pagina.js` | 1213 | «Retirar convite enviado a <nome>» | link de retirar o convite |
| `pagina.js` | 1220 | «Cancelar» | fechar o modal de retirar sem retirar |
| `pagina.js` | 1222 | «Retirar convite» | título do modal de retirar |
| `pagina.js` | 1223 | «3 semanas» | texto do modal de retirar (conferido antes de retirar) |
| `pagina.js` | 1224 | «Retirar» | botão que retira no modal |
| `pagina.js` | 1256 | «Nenhuma conversa ainda.» | caixa do Sales Navigator vazia (diferente de «não carregou») |
| `pagina.js` | 1257 | «Aceitou seu InMail» | a pessoa aceitou a mensagem paga (pode responder) |
| `pagina.js` | 1307 | «Você» | autor da mensagem na caixa do Sales Navigator (a própria conta) |
| `pagina.js` | 1327 | «Conversa com <nome>» | nome da conversa na caixa do Sales Navigator |
| `pagina.js` | 1329 | «Conversa com» | tirar o nome do título da conversa |
| `pagina.js` | 1368 | «Remover anexo <arquivo>» | anexo posto na caixa do Sales Navigator |
| `pagina.js` | 1380 | «Enviar» | botão de enviar na caixa do Sales Navigator |

## O que ela faz, e o que nunca faz

- Operações da interface `Acesso` do motor (`motor/src/acesso.rs`): ler a busca aberta (a aba que a
  pessoa deixou aberta), ler perfil, convite com e sem nota, mensagem com e sem anexo (à pessoa, pela
  página «mensagem nova» ou pela bolha, ou à conversa conhecida), ler a lista de conversas, abrir conversa
  (com `pessoa` opcional, o dono esperado), convites pendentes. Mais: `ler_menu` (só informação, não
  confiável), `configurar` e `estado_da_aba`.
- Só abre a conversa que o motor pedir; conversa patrocinada é reconhecida na lista e deixada de lado
  (abrir uma patrocinada é recusado sem abrir).
- Antes de clicar em enviar, confere na página que o destinatário (pílula e endereço na mensagem nova;
  pílula na bolha; endereço e participante na conversa) e o texto (e o anexo) são os pedidos; depois, que a
  mensagem apareceu com identificador próprio e o indicador de enviada, e devolve o identificador como
  recibo. Sem isso, falha e não há recibo.
- Aviso de limite → falha «limite»; pedido de verificação → falha «verificacao» (o motor para e chama a
  pessoa, item 25). Não tenta resolver nenhum dos dois.
- Age numa aba própria, aberta em segundo plano (`active: false`): não tira a pessoa do que ela faz.
- Permissões: só `nativeMessaging`, `storage` e `alarms`; páginas: só `https://www.linkedin.com/*` e a
  página de mentira local dos testes (`http://127.0.0.1/*`). Nenhuma permissão de cookie, de senha, de
  abas, de leitura de rede ou de depuração. Não finge para a página que a aba está à vista e não traz
  função para esconder do LinkedIn que há um programa agindo.

## A bolha do perfil: primeira carga

A carga da bolha vale por página e pede a aba ativa na janela (quinta medida). Medido no LinkedIn de
mentira (teste `bolha-carga-por-pagina`): depois de trocar de página a área não volta sozinha; mostrar a
aba uma vez no feed não basta, igual à página de verdade (por isso a opção que fazia isso saiu na 0.6.0).
Por isso o padrão da primeira mensagem é a página «mensagem nova», que não depende da bolha.

## Ligação com o motor (`ligacao/`)

Pacote Rust que usa a biblioteca do motor sem mudá-la:

- `ligacao::AcessoExtensao` cumpre a interface `Acesso`. Canal principal: mensagem nativa do Chrome
  (`prospeccao-ponte`, registrada como `com.prospeccao.ponte`); a ponte escuta só em 127.0.0.1 numa
  porta livre e deixa porta e número de sessão em `<pasta de dados>/ponte-extensao.json`. Reserva: HTTP
  local em `127.0.0.1:47615` (a extensão busca o pedido e entrega a resposta), ligada por
  `configurar {canal_http: true}`.
- **Onde a ponte e a extensão moram depois de instaladas (Mac, desde 01/12/2026):** a ponte registrada é uma cópia em
  `~/Library/Application Support/prospeccao-chrome/ponte/prospeccao-ponte` (o registro `com.prospeccao.ponte.json` guarda esse
  caminho, porque `registrar` guarda o caminho do programa que o chamou), e a extensão carregada no Chrome é a cópia de
  `manifest.json`, `sw.js` e `pagina.js` em `.../prospeccao-chrome/extensao`; nada do que roda fica na pasta da casa. A ponte compilada
  para a instalação fica em `ligacao/target-instalado`, que não é a `ligacao/target` dos ensaios. Quem muda `extensao/*.js`, o
  manifesto ou a ligação só vê a mudança no Chrome depois de rodar `instalar/instalar-aplicativo.sh` de novo e tocar em
  «Recarregar» no cartão da extensão. A ponte (`ponte.rs`) não mudou nesta revisão; no Windows nada mudou.
- Limite do canal nativo (documentação do Chrome): mensagem da ponte para a extensão até 1 MB; anexo
  acima de ~700 KB só passa pelo HTTP local.
- As falhas «área de mensagens não carregou» e «não achei na página» chegam ao motor como `Falha::Rede`,
  que o motor de hoje trata como falha comum da ação (nunca como lista vazia).
- `AcessoExtensao::abrir_conversa_com_dono` devolve, além das mensagens, o identificador do endereço e o
  perfil do participante, que a interface `Acesso` do motor ainda não tem.
- `ensaio-extensao`: prova do item 65 (a mesma campanha pelos dois acessos) e, com `conta`, a pergunta de conta do
  motor pela ligação (0.16.0; `--prazo-conta-ms` encurta a guarda); com `caixa` e `caixa-motor`, a caixa do Sales Navigator
  pela ligação e o que o motor faz com a lista (0.17.7).
- Cada pedido leva `vence_em` (0.17.0, C33-02): a ponte o põe pelo `prazo_ms` do pedido, o HTTP local pelo prazo do
  acesso; a extensão não começa pedido vencido.
- `conta_ligada` (0.16.0): a conta entrada pela `conta_entrada` da extensão, guardada por `PRAZO_DA_CONTA` (5 minutos);
  o que o prazo deixa passar está na seção da 0.16.0, acima. O ensaio do item 65 não passa a pergunta de conta adiante
  (o invólucro dele não tem `conta_ligada`), e a campanha dele não muda.


0.15.0 (itens 86 e 87): `usar_regras` (pede `usar_regras {regras}`), `retrato_para_achar` (o retrato não vazio, senão «não carregou») e `testar_regra` (`passou` só com o verdadeiro explícito da extensão); extensão sem as operações: «ainda não disponível». O «não achei» com «campo «<campo>»: …» chega ao motor como `Falha::NaoAchei` com o nome do campo. Teste `conserto_pela_ia_regras_retrato_e_teste`.

Junção 5: `ler_caixa_sales` (pede `ler_caixa_sales {quantas: 0}`, só a lista; `vazia: true` vira lista vazia; lista vazia sem essa certeza, como a 0.13.0 a dava, vira «não carregou»), `abrir_conversa_sales` (`ler_conversa_sales`; a hora é o `datetime` em UTC) e `responder_sales` (recibo só com a mensagem nova devolvida pela extensão, com o texto e o anexo pedidos; `mensagem_paga` vira recusa); extensão sem as operações: «ainda não disponível». Teste `juncao_5_caixa_do_sales_navigator`.

0.17.7 (achado 76): `ler_caixa_sales` continua pedindo `{quantas: 0}`; a extensão 0.17.7 devolve a lista inteira. A lista vazia com `na_lista` maior que zero (a extensão anterior, que cortava a lista pelo número a abrir) é `Falha::NaoCarregou` com o motivo próprio («… devolveu a lista sem nenhuma (a extensão anterior à 0.17.7 corta a lista …): atualize a extensão»), nunca caixa vazia. `ensaio-extensao caixa` (uma leitura pelo par: o pedido, a resposta crua e o que a ligação entregou) e `ensaio-extensao caixa-motor` (o que o motor faz com a lista). Teste `juncao_5_caixa_do_sales_navigator` com a lista de três e a cortada.
## Testes

```
~/.cargo/bin/cargo build --locked --bins --manifest-path extensao/ligacao/Cargo.toml
npm ci --ignore-scripts --prefix extensao/testes          # uma vez
node extensao/testes/testes.mjs --mutantes                 # Chrome de teste SEM janela
```

`C33_MINUTOS=N` (padrão 3): quanto o teste `c33-02-chrome-parado` deixa o Chrome do ensaio suspenso; a cena do C33-02 pede 40.
O Chrome de teste: `CHROME=<caminho>` ou o Chrome for Testing baixado em `testes/.navegador/` (fora do
git). Na máquina de quem testa, nunca com janela; com janela, só na nuvem
(`.github/workflows/extensao.yml`, Mac e Windows, `TESTE_COM_JANELA=1`). Cartões dos programas:
`cartoes-dos-comandos.md`.
