# Cartões dos comandos do motor

> Um cartão por comando: o nome, o que faz e a classe do ato. Classes: «lê» (só lê), «interno» (muda só o banco local), «sai para terceiro» (algo sai da máquina: o canal ou a IA configurada), «apaga» (tira sem volta), «registra» (grava um ato da pessoa, como o «ok»). A tabela abaixo é conferida contra `prospeccao ajuda --tabela` pelo teste `tests/cartoes.rs`: comando que muda na ajuda sem mudar aqui (ou o contrário) derruba o teste.
>
> Por comando, os oito atos que são só da pessoa (D52, D55) são recusados sem mudar nada: ligar o envio direto (`itens ligar --item modo-envio:<campanha>`), o «ok» da fila (`fila aprovar`) e o de mensagem avulsa (`acao aprovar`), voltar depois de parada (`voltar`), soltar o «parar tudo» (`soltar-tudo`), ligar campanha (`itens ligar --item campanha:<nome>`; criada por comando, ela nasce desligada), tirar da lista de quem nunca contatar (`nunca-contatar tirar`) e mudar o número de erro (`config definir --campo erro-maximo`). O teste `tests/atos_da_pessoa.rs` roda cada um pelo programa e confere que o banco ficou igual; o mesmo teste confere que todo comando «lê» deixa o banco igual e que `exportar` recusa gravar dentro de repositório. `enviar-agora` existe só para provar o contrato de envio: todo pedido de envio sem ficha mostrada é recusado e a recusa fica registrada (item 43).

| comando | o que faz | classe |
|---|---|---|
| `ajuda` | Mostra os comandos, o que cada um faz e a classe do ato. | lê |
| `onde` | Mostra a pasta de dados desta instalação. | lê |
| `contatos listar` | Lista os contatos. | lê |
| `contatos importar-busca` | Importa os contatos da busca de pessoas aberta na aba, sem duplicar. | interno |
| `contatos importar-planilha` | Importa os contatos de uma planilha (CSV), sem duplicar; com campanha, diz quem ficou de fora por estar noutra. | interno |
| `contatos colar` | Importa endereços de perfil colados, sem duplicar. | interno |
| `nunca-contatar incluir` | Põe um perfil na lista opcional de quem nunca contatar. | interno |
| `nunca-contatar tirar` | Tira um perfil da lista de quem nunca contatar; só a pessoa, na tela: por comando é recusado. | apaga |
| `nunca-contatar listar` | Lista quem nunca contatar. | lê |
| `campanhas criar` | Cria uma campanha em passos; nasce desligada e no modo com aprovação (ligar é só na tela). | interno |
| `campanhas listar` | Lista as campanhas, com o modo e os passos. | lê |
| `campanhas incluir` | Põe um contato numa campanha, salvo se já está ativo noutra (D57). | interno |
| `campanhas numeros` | Mostra enviados, aceitos e respostas da campanha. | lê |
| `regras criar` | Cria uma regra de texto livre, que vai à IA. | interno |
| `regras listar` | Lista as regras de texto livre. | lê |
| `config definir` | Define um campo fixo (limites, horário, pausa, período de volta, trocas, assuntos, conta, tipo de conta, caminho da primeira mensagem: pagina-nova ou bolha); o número de erro só na tela. | interno |
| `itens listar` | Lista tudo o que a tela mostra ou muda, cada item ligado ou desligado. | lê |
| `itens ligar` | Liga um item; envio direto, campanha e rotina nunca se ligam por comando. | interno |
| `itens desligar` | Desliga um item, só ele. | interno |
| `fila mostrar` | Mostra a fila do dia, com a ficha de cada item e a impressão da fila. | lê |
| `fila aprovar` | O «ok» único da fila é só da pessoa, na tela: por comando é recusado. | registra |
| `acao aprovar` | O «ok» de uma ficha só (mensagem avulsa) é só da pessoa, na tela: por comando é recusado. | registra |
| `acao editar` | Muda texto, destinatário ou anexo; o «ok» antigo deixa de valer. | interno |
| `esperando-ok` | Lista sugestões e mensagens avulsas (fora de campanha ou para quem não é membro) que esperam o «ok» de cada ficha. | lê |
| `mensagem pedir` | Pede uma mensagem; segue o modo da campanha, e fora de campanha (ou para quem não é membro) espera o «ok». | interno |
| `enviar-agora` | Pedido de envio sem ficha: é sempre recusado e a recusa fica registrada (contrato de envio). | interno |
| `rotina montar-fila` | Monta a fila do dia; a IA configurada escreve os textos. | sai para terceiro |
| `rotina ler-respostas` | Lê aceites e respostas pela lista de conversas; no modo direto a IA responde. | sai para terceiro |
| `rotina enviar` | Faz a próxima ação pronta no canal (visita, convite ou mensagem). | sai para terceiro |
| `rotina ligar` | Ligar uma rotina é só da pessoa, na tela: por comando é recusado e nada muda (oitavo acréscimo (am), como a D55). | interno |
| `rotina desligar` | Desliga uma rotina, só ela. | interno |
| `rotina sozinha` | Para uma rotina de rodar sozinha com o aplicativo aberto (Regras › Rotinas); ligar para rodar sozinha é só da pessoa, na tela: por comando é recusado. | interno |
| `parar-tudo` | Chave de parar tudo: nada mais age no canal. | interno |
| `soltar-tudo` | Soltar a chave de parar tudo é só da pessoa, na tela: por comando é recusado. | interno |
| `voltar` | Voltar depois da parada por limite ou verificação é só da pessoa, na tela: por comando é recusado. | interno |
| `avisos listar` | Lista os avisos abertos, cada um com a ação que pede. | lê |
| `avisos resolver` | Marca um aviso como resolvido. | interno |
| `conversas listar` | Lista as conversas conhecidas e o estado de cada uma. | lê |
| `conversas mensagens` | Mostra as mensagens de uma conversa, com hora, autor e origem. | lê |
| `ia-sozinha` | Lista o que a IA mandou sozinha. | lê |
| `registro` | Mostra o registro de tudo o que o motor fez. | lê |
| `exportar` | Exporta contatos, campanhas e mensagens em planilha (CSV); recusa gravar dentro de repositório. Com --pasta, grava um arquivo novo nessa pasta e a guarda para a tela, como «Exportar» na tela. | interno |
| `anexos disponibilizar` | Deixa um arquivo disponível como anexo (cópia na pasta de dados). | interno |
| `anexos listar` | Lista os anexos disponíveis. | lê |
| `agenda cadastro` | Mostra o passo a passo do cadastro do aplicativo da agenda no Google ou na Microsoft e o texto pronto para entregar à sua IA, o mesmo que a tela mostra. | lê |
| `agenda listar` | Lista as agendas ligadas e desligadas (forma, opção, ligada, se renova sozinha ou se vence, se foi autorizada pelo navegador, se é aplicativo sem segredo), sem o segredo: nem o endereço publicado, nem a chave, nem o token, nem os valores do aplicativo. | lê |
| `taxa gravar` | Gravar a taxa de erro da IA é só da pessoa, na tela, medindo com o conjunto de casos: por comando é recusado. | registra |
| `ia configurar` | Escolher a IA é ato da pessoa, na tela: por comando é recusado e nada muda (D91). | interno |
| `ia desligar` | Desliga a IA em uso: nada que dependa dela sai até a pessoa escolher uma IA de novo, na tela. | interno |
| `sobre definir` | Grava como você se apresenta (Regras › Sobre você); vazio apaga. | interno |
| `comunicacao mostrar` | Mostra a comunicação geral que vale para toda campanha e se é o texto inicial do sistema ou o seu. | lê |
| `comunicacao definir` | Grava a comunicação geral que vale para toda campanha (vai a todo pedido de escrita e de revisão); vazio grava vazio, e o pedido sai sem ela. | interno |
| `regras editar` | Muda o texto de uma regra de texto livre. | interno |
| `regras apagar` | Apaga uma regra de texto livre (o registro guarda que ela existiu). | apaga |
| `teste tirar` | Deixa de ter contato de teste (Regras › Contato de teste). | interno |
| `regras-aprendidas recusar` | Recusa a regra nova que espera a sua aprovação; aprovar é só da pessoa, na tela. | interno |
| `regras-aprendidas desfazer` | Volta à regra anterior de uma parte da página. | interno |
| `regras-aprendidas tentar` | Pede de novo à IA onde está a parte da página que o sistema não achou. | sai para terceiro |
| `regras-aprendidas testar` | Testa a regra de uma parte da página no perfil do contato de teste. | sai para terceiro |
| `agenda chave` | Liga ou desliga uma agenda já ligada (o que está guardado fica). | interno |
| `agenda apagar` | Apaga uma agenda ligada e o que ela guardava. | apaga |
| `agenda regra` | Grava a regra dos horários propostos (dias, inicio, fim, duracao_minutos, dias_a_frente, antecedencia_horas). | interno |
| `agenda prazo-guardado` | Grava por quantas horas o horário escolhido fica guardado, de 1 a 720. | interno |
| `agenda compromisso` | Grava o compromisso que o sistema cria para as campanhas que não têm o seu (a duração vai à regra dos horários). | interno |
| `campanhas compromisso` | Grava o compromisso só desta campanha (título, texto e duração); campanha em envio direto não muda por comando. | interno |
| `campanhas automatica` | Pede à IA em uso uma campanha inteira; ela nasce desligada, para a pessoa conferir. | sai para terceiro |
| `campanhas editar` | Muda um campo da campanha: nome, objetivo, quem, tom, regras, passos, acoes_por_tipo, reuniao ou sem_aceite (os quatro últimos em JSON); ligar a campanha e a escolha do convite sumido continuam só na tela; campanha em envio direto não muda por comando (passe-a antes para o modo com aprovação). | interno |
| `campanhas aprovacao` | Passa a campanha do envio direto para o modo com aprovação (é um desligar); ligar o envio direto de novo é só da pessoa, na tela. | interno |
| `campanhas regra` | Grava a regra dos horários só desta campanha; vazia ({}), volta à geral; campanha em envio direto não muda por comando. | interno |
| `campanhas marcar` | Tira a pessoa da campanha ou a põe de volta (retomando de onde parou ou encerrando); o histórico fica. | interno |
| `contatos editar` | Muda o nome, o cargo, a empresa ou o e-mail do contato; tudo ou nada, como na tela. | interno |
| `contatos apagar` | Apaga um contato nunca contatado; o já contatado se arquiva. O registro continua. | apaga |
| `contatos arquivar` | Arquiva o contato (sai da lista) ou o tira do arquivo. | interno |
| `campanhas duplicar` | Duplica a campanha, desligada e sem as pessoas, com o nome seguido de (cópia). | interno |
| `campanhas arquivar` | Arquiva a campanha (desliga e sai da lista) ou a tira do arquivo, desligada. | interno |
| `campanhas apagar` | Apaga a campanha que nunca agiu; a que já agiu se arquiva. O registro continua. | apaga |
| `anexos tirar` | Tira um anexo da lista; diz cada passo ou resposta que ainda o usava, e esses envios voltam para a pessoa escolher. | apaga |
| `resposta trocar-tipo` | Troca o tipo de uma resposta na fila; o texto é refeito e o «ok» antigo deixa de valer. | sai para terceiro |
| `acesso configurar` | Liga o acesso de ensaio ao LinkedIn de mentira (só endereço local). | interno |
| `segredo gravar` | Guarda um segredo no cofre do sistema operacional. | interno |
| `segredo apagar` | Apaga um segredo do cofre do sistema operacional. | apaga |

## O que a pessoa monta pela tela e fica sem comando, com o motivo

Junção 12, passo 7 (terceiro acréscimo (ac) da nota à D89). Os campos da tela que não têm comando, ou que têm comando só para desligar, cada um com o motivo (os números são os do inventário de campos de 21/11/2026, na leitura da entrega da junção 11):

- **C20 a C26, as sete escolhas do sistema (P38 a P44):** escolha que a pessoa faz na tela (D80), e a da P43 é uma declaração de aprovação dela; por comando, o motor recusa («trocável só na tela»).
- **C27, o convite que some (Regras › Escolhas do sistema), e a mesma escolha na campanha:** ato da pessoa, na tela; por comando é recusado.
- **C28, indicar o contato de teste:** a pessoa vê, ao indicar, o texto fixo que vai para o contato de teste; por isso fica na tela. Deixar de ter contato de teste tem comando (`teste tirar`), porque é um desligar.
- **C30, criar a campanha de teste:** pelo mesmo motivo do C28, a pessoa vê o texto fixo ao criar.
- **C32 a C34, ligar cada rotina para rodar sozinha:** ligar é da pessoa, na tela; desligar tem comando (`rotina sozinha --nome ROTINA --ligada nao`), pela mesma função do motor que a tela chama, e vale com o aplicativo aberto.
- **C35, o acesso ao LinkedIn:** é a ligação do aplicativo aberto com a extensão do navegador; o programa de comando não tem a extensão.
- **C36 e C37, a forma de IA e o comando de outra IA:** ativar ou trocar a IA é ato só da pessoa, na tela (D91); por comando, só `ia desligar`.
- **C38 a C43, ligar a agenda (o link, o endereço publicado, os valores pela API, autorizar pelo navegador, o comando da agenda):** o segredo da ligação não passa por linha de comando, onde ficaria no histórico do terminal e na lista de processos. Ligar e desligar uma agenda já ligada, e apagá-la, têm comando (`agenda chave`, `agenda apagar`).
- **C45, a chave do convite de agenda:** passar a «enviado sozinho» é da pessoa, na tela (o C24-10 pede a recusa por comando).

