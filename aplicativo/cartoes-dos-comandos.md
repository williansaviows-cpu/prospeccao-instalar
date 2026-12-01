# Cartões dos pedidos da tela

> Um cartão por pedido que a tela faz ao motor (`src/tela.rs`), com o que faz e a classe do ato. Classes: «lê», «interno» (muda só o banco local), «ato da pessoa» (um dos atos que são só da pessoa, D52, D55, D63, e a troca das escolhas em aberto; só por gesto na tela). Nenhum pedido sai para o LinkedIn por si: o que sai, sai pela rotina «enviar», quando a pessoa a liga para rodar sozinha (chave da tela, `rotina.sozinha`) e só com o «ok» de cada item ou o envio direto que ela ligou. Toda leitura é pelas funções de leitura do motor: a tela não lê o banco.
>
> Por comando, o mesmo estado se lê e se desliga pelo programa do motor (`prospeccao itens listar|desligar`, `campanhas listar`, `contatos listar`, `fila`...), menos os oito atos, que ele recusa. O que a tela mostra e o comando NÃO lista hoje: o briefing de cada campanha (falta no motor; ver a entrega da parte 6).

| pedido | o que faz | classe |
|---|---|---|
| `estado` | Parar tudo, parada por aviso, avisos abertos, rotinas, conta, acesso, IA, quantos textos fixos estão parados por uma regra (`textos_barrados`), o limite da nota que a página disse (`limite_da_nota_guardado`), a hora do motor, a marca do nome (`fila::MARCA_DO_NOME`), cada rotina com a chave de rodar sozinha, a última tentativa e a última vez que fez algo, o intervalo das rotinas, e as chaves (acesso ligado ou não e o último teste da extensão; a IA, a forma em uso, as formas e o último teste). | lê |
| `parar_tudo` com `parar: true` | Aciona a chave de parar tudo. | interno |
| `parar_tudo` com `parar: false` | Solta a chave de parar tudo. | ato da pessoa |
| `voltar` | Volta depois de parada por limite ou verificação. | ato da pessoa |
| `aviso.resolver` | Fecha um aviso. | interno |
| `rotina.ligar` | Liga ou desliga uma rotina no motor. | interno |
| `rotina.sozinha` | A chave «Rodar sozinha» de uma rotina (montar a fila, ler as respostas, enviar): ligada, ela roda de intervalo em intervalo (um minuto) enquanto o aplicativo está aberto, sem rodar com a chave de parar tudo, com o acesso desligado ou fora do horário; ligar também liga a rotina no motor. Nasce desligada. | ato da pessoa |
| `fila` | A fila do dia pela função do motor `fila` (com a origem do texto e quem editou), a impressão, as avulsas, os textos fixos parados por uma regra (`textos_barrados`, com o motivo, o anexo e o tamanho dele) e o que voltou para a pessoa (`com_a_pessoa`, inclusive o que não saiu por falta do nome guardado). | lê |
| `texto.aprovar` | O «Aprovo» do modal: a pessoa declara que aprova o texto fixo parado por uma regra, preso à ficha mostrada, pela função do motor `aprovar_texto_barrado`; o texto sai como foi digitado, uma vez, e não conta como erro da IA. «Cancelar», o botão de fechar e Esc não chamam este pedido. | ato da pessoa |
| `fila.montar` | Monta a fila do dia (como a rotina). | interno |
| `fila.ok` | O «ok» da fila, preso à impressão mostrada. | ato da pessoa |
| `acao.ok` | O «ok» de uma mensagem avulsa, preso à ficha mostrada. | ato da pessoa |
| `acao.editar` | Reescreve o texto de um item; o «ok» antigo cai. | interno |
| `campanhas` | Campanhas com números, briefing e quantos contatos. | lê |
| `campanha.listas` | As listas genéricas do motor para montar os campos: tipos de resposta, ações, formas de marcar reunião, escolhas para quem não aceita (cada uma dizendo se está disponível), campos do briefing e da campanha. | lê |
| `campanha.criar` | Cria a campanha com todos os campos pela função do motor `nova_campanha`; nasce desligada, sempre. | interno |
| `campanha.automatica` | O botão «Criar campanha automaticamente»: descrição, público e região vão à IA pela função do motor `criar_campanha_automatica`; a campanha nasce desligada, com todos os campos preenchidos e editáveis; o motor também busca as pessoas pelo público e pela região e as põe na lista desmarcadas, sem contatar ninguém (`pessoas_postas`), ou diz por que não buscou (com o acesso desligado, nenhum acesso). Sem IA, recusa dizendo por quê e o que fazer. | interno |
| `campanha.editar` | Tudo ou nada (`tudo_ou_nada`, junção 9): um campo recusado desfaz os outros. Muda os campos pelas funções do motor: `editar_campanha` (nome, passos, reunião, quem não aceita), `gravar_briefing` (os quatro campos; o objetivo de campanha ligada não se apaga) e `definir_acoes_por_tipo`, e só o que mudou em relação ao que o motor tem (`campanha`): «Guardar» sem mudança não chama função nenhuma e não registra nada. Forma de reunião ou escolha de quem não aceita vazia, onde havia uma, apaga pela função do motor. O que não veio fica como estava. | interno |
| `campanha.ligar` com `ligada: true` | Liga a campanha pela função do motor, que confere o objetivo e a escolha para quem não aceita. A tela mostra antes o motivo (`motivo_para_nao_ligar`) e deixa o botão apagado enquanto ele existir. | ato da pessoa |
| `campanha.ligar` com `ligada: false` | Desliga a campanha. | interno |
| `contatos.planilha` | Importa a planilha (o texto do CSV que a pessoa escolheu) pela função do motor `importar_planilha` (ou `importar_planilha_para`, com campanha): quantos entraram, quantos já existiam, quem entrou na campanha e quem ficou de fora, e cada linha que ficou de lado (`de_lado`, com o número e o motivo). | interno |
| `regra.editar` | Muda o texto de uma regra de texto livre (`editar_regra`). | interno |
| `regra.apagar` | Apaga uma regra de texto livre (`apagar_regra`); o registro fica como estava. | apaga |
| `contato.editar` | O contato editado à mão: nome, cargo, empresa, e-mail (`editar_contato`); o digitado vale sobre a leitura do perfil. | interno |
| `contato.apagar` | Apaga o contato nunca contatado (`apagar_contato`); o já contatado é recusado. | apaga |
| `contato.arquivar` | Arquiva o contato (sai das campanhas em andamento) ou o tira do arquivo (`arquivar_contato`). | interno |
| `campanha.duplicar` | Duplica a campanha, sem as pessoas, desligada (`duplicar_campanha`). | interno |
| `campanha.arquivar` | Arquiva a campanha (desliga e sai da lista) ou a tira do arquivo (`arquivar_campanha`). | interno |
| `campanha.apagar` | Apaga a campanha que nunca agiu (`apagar_campanha`); a que agiu é recusada. | apaga |
| `teste.tirar` | Deixa de ter contato de teste (`tirar_contato_de_teste`). | ato da pessoa |
| `anexo.uso` | Onde o arquivo é usado: cada passo e cada tipo de resposta de campanha (`uso_do_anexo`). | lê |
| `anexo.tirar` | Tira o arquivo da lista e da pasta de dados (`tirar_anexo`), dizendo quem o usava. | apaga |
| `campo.definir` com `rotinas-intervalo`, `adiamento-dias` ou `registro-quantos` | O intervalo das rotinas (1 a 60 minutos), o adiamento sem data (1 a 365 dias) e quantos acontecimentos o Registro mostra (10 a 10000): escolhas de quem usa (junção 9). | interno |
| `taxa` | A taxa de erro da IA: a última gravada (erros, total, data, se vale para a IA em uso), o número de erro, a medição feita e ainda não gravada (cada caso, o que a IA escreveu, o que o sistema conferiu e o que pede juízo) e o andamento de «Medir». | lê |
| `taxa.medir` | «Medir a taxa de erro da IA»: numa linha à parte, a IA em uso escreve os 16 casos do conjunto de texto livre (`medir_taxa`); o sistema confere o que dá por programa. | ato da pessoa |
| `taxa.julgar` | O juízo da pessoa num caso que pede juízo: certo ou erro (`julgar_linha_da_medicao`). | ato da pessoa |
| `taxa.gravar` | Grava a taxa medida para a IA em uso (`gravar_medicao`), só com todos os casos julgados e com a mesma IA. | ato da pessoa |
| `taxa.descartar` | Descarta a medição sem gravar. | interno |
| `campanha.envio_direto` com `ligado: true` | Liga o envio direto da campanha. | ato da pessoa |
| `campanha.envio_direto` com `ligado: false` | Desliga o envio direto. | interno |
| `campanha.membros` | Pessoas da campanha pela função do motor `pessoas_da_campanha`: nome, cargo, empresa, local, passo, situação, convite, aceite, resposta e saída; `dentro` diz se está na campanha; e, de quem teve o convite retirado, a data em que pode ser convidado de novo (`convite_livre_em`); e, de quem teve o convite pulado porque já tinha respondido na conversa, a hora do pulo (`convite_pulado_resposta_em`), achada na linha «convite-pulado» do registro (`acontecimentos_ate`) com o motivo do motor (`fila::MOTIVO_JA_RESPONDEU`), desta campanha e desta pessoa, e com a hora igual à do aceite que o pulo gravou (a leitura do motor não devolve essa hora). | lê |
| `campanha.marcar` | A caixa de seleção, pelas funções do motor: `dentro: false` chama `tirar_da_campanha`; `dentro: true` chama `por_de_volta` com a escolha da pessoa (`escolha`: retomar ou encerrar), enquanto essa decisão estiver em aberto. O histórico não muda. | interno |
| `resposta.trocar_tipo` | Troca o tipo de uma resposta na fila (com a data de retomada, se houver) pela função do motor `trocar_tipo_de_resposta`; o texto é refeito e o «ok» antigo cai. | interno |
| `perguntas` | As sete escolhas do sistema, cada uma com o padrão do sistema, as opções e a que vale hoje. | lê |
| `pergunta.definir` | Troca a opção de uma das sete escolhas; só na tela. | ato da pessoa |
| `campanha.incluir` | Põe contatos na campanha, salvo quem está ativo noutra. | interno |
| `campanha.incluir_a_forca` | Inclui à força um contato que está noutra campanha. | ato da pessoa |
| `contatos` | Contatos pela função do motor `listar_contatos` (com cargo, empresa, local e a retirada), a data em que o convite pode voltar (`convite_livre_em`), as campanhas de cada um (`campanhas_do_contato`) e a marca de quem nunca contatar. | lê |
| `contatos.importar` | Importa endereços colados, sem duplicar; com campanha, diz quem ficou de fora. | interno |
| `nunca.lista` | A lista de quem nunca contatar. | lê |
| `nunca.incluir` | Põe na lista de quem nunca contatar. | interno |
| `nunca.tirar` | Tira da lista de quem nunca contatar. | ato da pessoa |
| `regras` | Regras de texto livre e campos fixos. | lê |
| `regra.nova` | Cria uma regra de texto livre. | interno |
| `item.mudar` | Liga ou desliga um item (regra, campo fixo). | interno |
| `campo.definir` com `erro-maximo` | Muda o número de erro. | ato da pessoa |
| `campo.definir` (outros campos) | Define um campo fixo pela função do motor `definir_campo_com_aviso` (junção 9): vazio apaga o valor; `horario` leva o início e o fim juntos; devolve `aviso` quando o valor desliga o sistema ou voltou ao padrão. | interno |
| `conversas` | As conversas, com a última mensagem (`conversas_com_ultima`). | lê |
| `conversa.mensagens` | As mensagens de uma conversa, com quem editou (`mensagens_com_quem_editou`). | lê |
| `registro` | O que saiu (quando, para quem, quem escreveu) e os acontecimentos (`o_que_saiu`, `acontecimentos`). | lê |
| `exportar` | A planilha (CSV) em texto. | lê |
| `anexos` | Os arquivos deixados disponíveis como anexo (`listar_anexos`). | lê |
| `anexo.enviar` | Deixa um arquivo escolhido na tela disponível como anexo (`disponibilizar_anexo` do motor), em «Anexos disponíveis» ou no próprio passo, que já fica com ele escolhido. | interno |
| `busca` | A busca do topo: contatos, campanhas e conversas que têm o texto (`buscar_contatos`, `buscar_campanhas`, `buscar_conversas`). | lê |
| `acesso.ligar` com `ligado: true` | Liga a chave «Acesso ao LinkedIn»: põe no motor o acesso pela extensão do Chrome e pergunta à extensão se ela está aí (operação `tipo`, que não toca a página). Recusa no modo local aberto sem `--com-acesso`. | ato da pessoa |
| `acesso.ligar` com `ligado: false` | Desliga a chave: o motor volta ao acesso que recusa tudo, e nada lê nem sai. | interno |
| `acesso.testar` | Pergunta de novo à extensão «está respondendo?» (a operação com nome próprio, que não lê nem mexe em página), com o prazo curto do motor (`acesso_esta_respondendo_curto`, `PRAZO_CURTO_DE_RESPONDER_S`), e diz o que fazer quando não responde. Ao ligar a chave, a mesma pergunta curta. | lê |
| `ia.testar` | Faz um pedido inofensivo à IA ligada, sem dado de contato, e guarda a resposta ou o erro para a tela. | lê |
| `busca.trazer` | «Trazer da busca do Sales Navigator»: sem campanha, a importação da busca do motor que devolve o tipo da falha (`importar_busca_com_tipo`); com campanha, a importação do motor para dentro dela (`importar_busca_para`), que diz quem foi lido, quem entrou e quem ficou sem entrar, com o motivo de cada um; a tela só acrescenta a quem ficou de fora por estar ativo noutra campanha o número do contato, para «Incluir à força». A falha vira o que fazer, pelo tipo dela numa palavra. Com o acesso desligado, recusa sem ler. | interno |

No modo local (`servir-local`) e na ponte de ensaio, os mesmos pedidos chegam por `POST /pedido` em 127.0.0.1, com a conferência do cabeçalho Host.

## A agenda, quem assina, o contato de teste e as regras aprendidas (ordem `prospeccao-tela-agenda-e-quem-assina@1`)

| pedido | o que faz | classe |
|---|---|---|
| `sobre` | A apresentação de quem assina (`apresentacao`). | lê |
| `sobre.definir` | Guarda a apresentação, uma vez para todas as campanhas (`definir_apresentacao`, como tela). | interno |
| `comunicacao` | A comunicação geral que vale agora e se é o texto inicial do sistema (`comunicacao_geral`), com o texto inicial da constante do motor (`campanha::COMUNICACAO_GERAL_INICIAL`), que o controle «Trazer o texto inicial» põe no campo. | lê |
| `comunicacao.definir` | Grava a comunicação geral, uma vez para todas as campanhas (`definir_comunicacao_geral`, como tela); vazio grava vazio, e os textos da IA e as revisões saem sem ela. | interno |
| `agenda` | As formas que o motor descreve (`formas_de_agenda`, com `campos` quando o motor os traz), as agendas ligadas sem segredo (`listar_agendas`), os horários livres (`horarios_livres_para_propor`; a falha volta como texto, sem segredo), se há agenda de horários e a posição da chave do convite de agenda. | lê |
| `agenda.ligar` | Liga uma agenda (`ligar_agenda`, como tela). Com `valores` (a forma trouxe `campos`), manda os valores juntos, como texto de um objeto `{nome: valor}` só com os preenchidos; sem, manda `valor`. Devolve a agenda sem o valor. | interno |
| `agenda.chave` | Liga ou desliga uma agenda (`ligar_desligar_agenda`). | interno |
| `agenda.apagar` | Tira a agenda e o segredo dela do cofre (`apagar_agenda`), depois do modal. | interno |
| `agenda.testar` | Lê a agenda agora e diz quantos compromissos achou (`testar_agenda`). | lê |
| `convite_agenda.chave` | Muda a chave do convite de agenda entre «esperar» e «sozinho» (`definir_chave_do_convite_de_agenda`), só depois da confirmação no modal. | ato da pessoa |
| `sumido` / `sumido.definir` | A escolha do que fazer com o convite que sumiu sem a pessoa virar conexão (`opcao_convite_sumido`, `definir_opcao_convite_sumido`). | lê / ato da pessoa |
| `teste` | O contato de teste, o nome dele, o texto fixo de teste (`TEXTO_DE_TESTE`) e as campanhas de teste. | lê |
| `teste.indicar` | Indica o contato de teste (`indicar_contato_de_teste`): pelo número do contato, escolhido na lista (que só oferece quem não está numa campanha comum), ou pelo endereço do perfil colado (`endereco`), de quem ainda não é contato: a pessoa entra nos contatos pela importação do motor (`importar_colados`) e é indicada. Quem está numa campanha comum é recusado, com a frase do porquê. | ato da pessoa |
| `agenda.autorizar` | Começa a autorização da agenda pelo navegador (`comecar_autorizacao_da_agenda`, como tela), com a opção (Google ou Microsoft) e os valores digitados (identificador, segredo, locatário; só os preenchidos). Um pedido por vez: começar outro cancela o que esperava. A página de autorização que o motor devolve nunca chega à tela: no aplicativo, a casca a abre no navegador padrão (pelo complemento do Tauri que abre endereço); no modo local e na ponte de ensaio, o servidor a guarda em memória e devolve à tela só o caminho `/autorizar/<pedido>`, que a aba nova aberta pela tela pede uma vez e que leva à página. | ato da pessoa |
| `agenda.autorizacao` | O andamento do pedido (`andamento_da_autorizacao`), lido pela tela a cada segundo: a frase do motor e se terminou; na primeira leitura depois do retorno, o motor troca o código e liga a agenda. Nunca traz valor secreto nem endereço. | lê |
| `agenda.autorizacao.cancelar` | Cancela o pedido que espera (`cancelar_autorizacao_da_agenda`): «Cancelar» na tela, a tela que fecha (a página manda o pedido ao sair) e a janela do aplicativo que fecha (a casca manda o pedido). Sem `pedido`, cancela o que esperava. Nada é guardado e a porta de retorno fecha. | interno |
| `teste.campanha` | Cria a campanha de teste só com o contato de teste (`nova_campanha_de_teste`), com os passos e o briefing de uma campanha escolhida, desligada. | ato da pessoa |
| `aprendidas` | As regras aprendidas (`regras_aprendidas`) e as partes não achadas com ação esperando (`partes_nao_achadas`: quantas ações, de quem e em que campanha, e a frase do motivo da última tentativa); a parte sem ação esperando se fecha antes. | lê |
| `regra.aprovar` / `regra.recusar` / `regra.desfazer` | Aprovar a regra nova de envio, recusá-la, ou voltar à anterior. | ato da pessoa / interno / interno |
| `regra.tentar` / `regra.indicar` | «Tentar de novo» e «Indicar onde está», da parte não achada (`tentar_de_novo`, `indicar_campo`). O «Tentar de novo» que não acha devolve `por_que`, a frase do motor para o motivo da última tentativa (`frase_da_ultima_tentativa`). | interno / ato da pessoa |
| `regra.testar` | Testa a regra nova de mensagem no contato de teste (`testar_regra_no_contato_de_teste`). | ato da pessoa |

A `fila` passou a trazer também `convites_agenda` (`convites_de_agenda`) e a posição da chave; o «ok» de cada convite é o `acao.ok` de sempre, preso à ficha mostrada. As mensagens avulsas deixaram de repetir os convites de agenda.

## O acabamento da agenda (ordem `prospeccao-tela-acabamento-da-agenda@1`)

| pedido | o que faz | classe |
|---|---|---|
| `agenda` | Passou a trazer também a regra dos horários da instalação (`regra_de_horarios`) e os dias da semana como o motor os escreve (`DIAS_DA_SEMANA`). | lê |
| `agenda.regra` | Guarda a regra dos horários propostos da instalação (`definir_regra_de_horarios`, como tela): os dias, a hora de começar e a de terminar, a duração, quantos dias à frente e a antecedência. Número digitado vai como número; a recusa do motor volta em frase simples, sem nome interno de campo. | interno |
| `campanha.agenda` | A agenda de uma campanha: a regra que vale para ela (`regra_de_horarios_da_campanha`, com `da_campanha`), a geral, o compromisso (`compromisso_da_campanha`), os modelos de partida e os horários que ela proporia (`horarios_livres_para_propor_da_campanha`). | lê |
| `campanha.regra` | A regra só desta campanha (`definir_regra_de_horarios_da_campanha`); com `geral: true`, tira a regra própria e a campanha volta à regra geral. | interno |
| `campanha.compromisso` | O título, o texto e a duração do compromisso que a campanha cria (`definir_compromisso_da_campanha`); a duração só vai quando mudou, porque ela mora na regra dos horários da campanha. | interno |

A `fila` traz em cada convite de agenda o título, o texto e a duração (`convites_de_agenda`); a tela os mostra antes do «ok», e sem eles o «ok» não aparece.

## O cadastro da agenda do motor, os gestos da IA em segundo plano e a autorização vencida (ordem `prospeccao-juncao-8@1`)

| pedido | o que faz | classe |
|---|---|---|
| `agenda` | `cadastro` passou a ser o cadastro do aplicativo da agenda que o motor diz (`motor::cadastro::cadastro_do_aplicativo`), por serviço (`google`, `microsoft`) e tipo de conta (`pessoal`, `empresa`): o passo a passo, as notas, o endereço de retorno, as permissões, o texto para a IA da pessoa e os tipos de conta. Cada agenda que renova traz `autorizacao_vencida` (e `vencida_em`), do motor. | lê |
| `agenda.autorizar` | Leva também `substitui` («Autorizar de novo» na agenda vencida): ligada a nova, a vencida sai e o aviso fecha (motor). | ato da pessoa |
| `ia.usar` | «Usar esta IA» numa linha de execução à parte, com um motor próprio aberto na mesma pasta: o de lá confere de novo com o programa e ativa a forma, e passa a servir os pedidos à IA; a resposta é o retrato das formas (`ia.formas`), com `trabalhos.usar` (`rodando`, a frase do andamento; no fim, `ok` e a frase do motor). O motor da tela põe a IA em uso no pedido seguinte. | ato da pessoa |
| `ia.testar` | O pedido de teste numa linha à parte (um motor de lá liga a forma em uso e pede); `trabalhos.testar` diz o andamento, e o resultado vira o `teste` de sempre. | lê |
| `ia.comando` | «Conferir e guardar» numa linha à parte; `trabalhos.comando` diz o andamento e, no fim, `ok`, a frase e a resposta da IA. | interno |
| `ia.entrada` | A leitura do andamento roda numa linha à parte e a tela espera por ela só 0,4 s; o fim do «entrar», que pergunta o estado ao programa, volta como `conferindo: true` com a frase «O programa terminou a entrada: conferindo com ele a conta entrada…» até a resposta chegar. | lê |
| `ia.formas` | Traz também `trabalhos` (os gestos acima, com o andamento de cada um). | lê |

## A IA pela tela, o horário guardado, o cadastro da agenda e os primeiros passos (ordem `prospeccao-juncao-7@1`)

Os pedidos `ia.ligar` saíram: a tela não liga mais formas por arquivo (D88). Desde a junção 10 (D91), o programa de comando do motor também não põe IA em uso: `prospeccao ia configurar` é recusado, e por comando só se desliga (`prospeccao ia desligar`).

| pedido | o que faz | classe |
|---|---|---|
| `ia.formas` | As três formas de partida do motor (`formas_de_ia`: o programa do Claude, o do Codex, outra IA por um comando), com o estado de cada uma: o do Claude e o do Codex, o último perguntado em segundo plano (`conferindo` enquanto pergunta); o do comando, lido na hora; a forma ativa, se a IA está ligada, o «entrar» que espera, o aviso e o último teste. Nenhuma forma por chave de API, token ou arquivo. | lê |
| `ia.conferir` | «Conferir de novo»: pergunta o estado do Claude e do Codex (`estado_da_forma_de_ia`) numa linha de execução à parte, com um motor próprio na mesma pasta de dados; a tela não trava e mostra «Conferindo…». | lê |
| `ia.entrar` | «Entrar»: o «entrar» do próprio programa (`entrar_na_forma_de_ia`), que abre a página de entrada no navegador da pessoa, pela assinatura; um por vez. Não liga a IA. | ato da pessoa |
| `ia.entrada` | O andamento do «entrar» (`andamento_da_entrada`), lido a cada segundo; a página que o programa abriu nunca vem à tela (só `tem_endereco`). Terminado, pergunta o estado de novo; terminado por chave de API com a forma em uso, a tela desliga a IA. | lê |
| `ia.entrada.abrir` | «Abrir a página de novo»: a casca tira da resposta a página que o programa disse ter aberto e a abre no navegador (no aplicativo, pelo complemento do Tauri; no modo local, numa aba nova por `/autorizar/<pedido>`, de uso único). | interno |
| `ia.entrada.cancelar` | «Cancelar» o «entrar» (`cancelar_entrada`): o programa para. A tela que fecha e a janela do aplicativo que fecha também mandam este pedido. | interno |
| `ia.sair` | «Sair»: o «sair» do próprio programa (`sair_da_forma_de_ia`), em segundo plano; se a forma estava em uso, a IA desliga. | interno |
| `ia.usar` | «Usar esta IA» (`ativar_forma_de_ia`): o motor confere de novo com o programa e recusa a forma que não está pronta. | ato da pessoa |
| `ia.desligar` | «Desligar a IA» (`desativar_ia`). | interno |
| `ia.comando` | «Conferir e guardar» o comando digitado (`definir_comando_de_ia`): o teste inofensivo; só guarda se a IA responder; comando com chave de API ou token é recusado. | interno |
| `acesso.ligar` com `ligado: true` | Passou a perguntar também a conta entrada ao acesso (`perguntar_conta_entrada`), que o motor guarda; a resposta das chaves traz `acesso.conta` (`lida`, a conta ou o motivo). | ato da pessoa |
| `agenda` | Passou a trazer também o prazo do horário guardado (`prazo_do_horario_guardado`), os horários guardados com o nome da campanha (`horarios_guardados`) e, para o cadastro do aplicativo da agenda, o endereço de retorno e as permissões que o motor usa (`ENDERECO_DE_RETORNO_A_REGISTRAR`, `ESCOPO_GOOGLE`, `ESCOPO_MICROSOFT`); cada agenda de token colado traz `vencido` (pelo motor). | lê |
| `agenda.prazo_guardado` | Guarda o prazo do horário guardado, em horas (`definir_prazo_do_horario_guardado`, 1 a 720); a recusa do motor em frase simples. | interno |
| `passos` | Os primeiros passos: se já apareceram (`tela-primeiros-passos`) e, lido do motor, o que está feito: IA ativa, apresentação de quem assina, agenda ligada, campanha (fora a de teste) e contato de teste. | lê |
| `passos.visto` | Marca que os primeiros passos já apareceram (a tela abre nos primeiros passos só na primeira abertura). | interno |
| `perguntas` | Cada escolha traz também `padrao`, o padrão do sistema dito pelo motor, que a tela mostra; a decisão do dono de uma instalação não vai à tela. | lê |
| `fila.montar` | A recusa traz o motivo próprio da parada (`parada`: `parar-tudo` ou `rotina-desligada`), que a tela diz com o que fazer. | interno |

