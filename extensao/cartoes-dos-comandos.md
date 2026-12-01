# Cartões dos programas da extensão (parte 4)

Cada linha é a saída da ajuda do próprio programa (`ajuda --tabela` ou `--ajuda --tabela`), conferida pelo teste `cartoes-conferidos` de `testes/testes.mjs`. Classe do ato: o que o comando muda fora dele.

## prospeccao-ponte (a ponte da mensagem nativa do Chrome)

| comando | o que faz | classe do ato |
|---|---|---|
| registrar | registra a ponte no Chrome do usuário (Mac: arquivo na pasta do Chrome; Windows: chave do usuário no registro), sem administrador | muda configuração local do usuário |
| desregistrar | tira o registro feito por «registrar» | muda configuração local do usuário |
| onde | mostra onde fica o registro e o arquivo da ponte | só lê |
| ajuda | mostra os comandos (com --tabela, em tabela) | só lê |
| chrome-extension://… | modo ponte, aberto pelo Chrome: passa os pedidos do motor à extensão | abre porta local em 127.0.0.1 |

## ensaio-extensao (prova do item 65, a pergunta de conta e a caixa do Sales Navigator pela ligação)

| comando | o que faz | classe do ato |
|---|---|---|
| --telas URL --controle URL [--dados PASTA] [--canal ponte ou http] [--dias N] | roda a mesma campanha pelo acesso de ensaio e pelo acesso por extensão contra o LinkedIn de mentira e compara; sai 0 se igual | só teste: escreve só no LinkedIn de mentira local e numa pasta temporária |
| conta --telas URL --controle URL [--dados PASTA] [--canal ponte ou http] [--prazo-conta-ms N] | a pergunta de conta do motor pela ligação e pela extensão: a conta lida, a trocada dentro do prazo de guarda e depois dele, e o «não sei» sem conta entrada; sai 0 se tudo bate | só teste: troca a conta só no LinkedIn de mentira local e escreve numa pasta temporária |
| caixa --telas URL [--dados PASTA] [--canal ponte ou http] | uma leitura da caixa do Sales Navigator pela ligação e pela extensão, como o motor pede: o pedido, a resposta crua da extensão e o que a ligação entregou ao motor | só teste: só lê o LinkedIn de mentira local |
| caixa-motor --telas URL --controle URL [--dados PASTA] [--canal ponte ou http] | o que o motor faz com a lista da caixa do Sales Navigator que chega pela ligação: o que grava, o aviso da caixa aberto e fechado, as conversas abertas | só teste: muda só o LinkedIn de mentira local e escreve numa pasta temporária |
| ajuda | mostra os comandos (com --tabela, em tabela) | só lê |

## testes/testes.mjs (testes da extensão, com Node)

| comando | o que faz | classe do ato |
|---|---|---|
| (sem opção) | roda os testes da extensão contra o LinkedIn de mentira num Chrome de teste sem janela e o ensaio do item 65 | só teste: abre Chrome de teste com pasta temporária e o LinkedIn de mentira local |
| --so NOME1,NOME2 | roda só os testes nomeados | só teste |
| --mutantes | roda também os mutantes (extensão estragada de propósito, numa cópia temporária) | só teste |
| --extensao PASTA | roda os testes contra outra cópia da extensão (a versão anterior, para provar que o teste novo falha nela) | só teste |
| --so-mutantes | roda só os mutantes | só teste |
| --mutante ID1,ID2 | com --mutantes ou --so-mutantes, roda só os mutantes nomeados | só teste |
| --sem-ensaio | deixa de fora o ensaio do item 65 e o mutante dele | só teste |
| --saida ARQUIVO | grava o resultado em JSON | escreve o arquivo pedido |
| --ajuda [--tabela] | mostra as opções | só lê |

Variável do ambiente `C33_MINUTOS=N` (padrão 3): quanto o teste `c33-02-chrome-parado` suspende o Chrome do ensaio (a cena do C33-02 pede 40); só teste, suspende só os processos do Chrome de teste, nunca a ponte.

## A extensão (manifest.json, sw.js, pagina.js), versão 0.17.6

Não tem comando: recebe do motor, pela ponte ou pelo HTTP local, uma operação da interface `Acesso` (`ler_busca_aberta`, `ler_perfil`, `enviar_convite`, `enviar_mensagem`, `ler_lista_conversas`, `abrir_conversa`, `ler_convites_pendentes`), `convite_aceito {chave, desde?}` (diz se o convite foi aceito SEM abrir o perfil: a lista de convites enviados inteira e, fora dela, a de conexões do topo até achar a pessoa, passar da data do convite ou chegar ao fim: `estado` «aceito», «pendente» ou «nenhuma», com `lidas`, `cliques` e `lido_ate`; leitura interrompida é falha), `ler_conexoes {ate?, quantidade?}` (a lista de conexões pelo botão «Carregar mais», do topo até a data, a quantidade ou o fim; só lê), `ler_busca_sales {pagina?}` (lê a busca de pessoas do Sales Navigator que a pessoa deixou aberta, rolando item a item na aba dela; nunca pela metade: com a aba escondida, falha `busca_sales_escondida`; com `pagina`, clica em «Página N» antes; não salva nada), `perfil_comum_do_lead {lead}` (abre a página do lead na aba de trabalho, que conta como visita, e lê no menu de ações o endereço comum do perfil; não salva, não convida, não escreve), `ler_caixa_sales {quantas?}` (a caixa do Sales Navigator: espera a lista, que chega depois da página; `vazia: true` só com o aviso de caixa vazia, e lista que não chegou é a falha `nao_carregou`), `ler_conversa_sales {conversa}` (as mensagens pela forma medida: autor, hora em UTC, assunto, corpo, anexo; `aceitou` pela marca «Aceitou seu InMail» dentro do item da resposta da pessoa, nunca pela frase citada no corpo ou no assunto) `responder_sales {conversa, texto, anexo?, nome?}` (só em conversa que já existe e em que a pessoa já respondeu; nunca mensagem paga nova; escreve no LinkedIn), `usar_regras {regras}` (guarda as regras em uso que o motor manda, `{campo: regra}` na forma «tag» ou «tag[atributo=valor]»; a página acha por elas o nome, o cargo, a hora, o controle de convidar e o campo de escrever, e o campo que não acha volta «campo «<campo>»: …»; não abre página), `retrato_para_achar {campo, alvo}` (abre a página do alvo e devolve só o pedaço onde o campo mora, sem roteiro, estilo, imagem nem texto digitado; nunca cookie, nunca a página inteira; só lê) e `testar_regra {campo, alvo, regra}` (o teste próprio do campo para a regra proposta, no navegador: `{passou, valor, motivo}`; só lê), `conta_entrada` (0.16.0: abre o endereço do próprio perfil, `/in/me/`, na aba de trabalho e lê o endereço final: com a forma `/in/<identificador>/`, `{conta, endereco_final}`; sem ela, `{conta: null, endereco_final, motivo}`, «não sei», nunca conta; o pedido de verificação é a falha `verificacao`; abrir o próprio perfil não é visita; só lê) e mais `perfil_da_conversa`, `id_interno` e `limite_nota` (só a memória da extensão, sem abrir página; `limite_nota` é o limite de caracteres da nota lido na página no último convite com nota), `ler_menu` (número do menu, só informação: `confiavel: false`), `configurar` (endereço base, caminho da primeira mensagem `pagina-nova` ou `bolha`, prazo, tempo de assentar a conversa, canal HTTP, prazo de cada operação `prazo_op_ms`) e `estado_da_aba` (só lê). Classe do ato: as de envio (`enviar_convite`, `enviar_mensagem`) escrevem no LinkedIn (`enviar_convite` só clica no controle do dono do perfil, achado pelo endereço do perfil, confere o nome no diálogo do convite, na frase inteira numa folha ou no `strong` logo depois da frase (0.17.1, medida de 23/11/2026), e recusa sem enviar a nota maior que o limite lido na página: falha `nota_longa` com o limite); as de leitura abrem páginas na aba de trabalho (abrir um perfil é a visita, item 20; `convite_aceito` e `ler_conexoes` não abrem perfil); a primeira mensagem só sai para quem a lista de conexões confirma (fora dela, falha `nao_conexao` sem abrir nada), abre o endereço do link de mensagem do próprio perfil e só envia com uma pílula só, com o nome pedido; operação além de `prazo_op_ms` vira a falha `nao_respondeu` e a fila anda; o pedido que chega já vencido (`vence_em`, que a ponte e o HTTP local mandam) não começa: falha `nao_respondeu`, nada feito (0.17.0); `abrir_conversa {pessoa}` sem o identificador interno da pessoa guardado lê o perfil dela antes (uma visita, uma vez; 0.17.0); a recusa da página ao convite volta `{falha: recusa, texto_da_pagina}` (0.17.0); a conversa da primeira mensagem sem o endereço novo se acha abrindo os itens da lista com o nome até achar, com o prazo da operação como teto (`conversa_busca`; 0.17.0); `abrir_conversa` abre só a conversa pedida e a marca como lida; `ler_lista_conversas` lê na página «mensagem nova», que não abre conversa. Nenhuma visita a raiz `/messaging/`. Lista completa e regras: `LEIA.md`.
