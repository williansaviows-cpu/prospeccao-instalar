//! A tabela dos comandos: nome, o que faz e a classe do ato. É a fonte da ajuda do programa; o cartão
//! de cada comando (`motor/cartoes-dos-comandos.md`) é conferido contra esta ajuda por teste.
//!
//! Classes: «lê» (só lê, nada muda), «interno» (muda só o banco local), «sai para terceiro» (algo sai
//! da máquina: o canal ou a IA configurada), «apaga» (tira algo sem volta), «registra» (grava um ato
//! da pessoa, como o «ok»).

pub struct Comando {
    pub nome: &'static str,
    pub uso: &'static str,
    pub faz: &'static str,
    pub classe: &'static str,
}

pub const COMANDOS: &[Comando] = &[
    Comando { nome: "ajuda", uso: "ajuda [--tabela]", faz: "Mostra os comandos, o que cada um faz e a classe do ato.", classe: "lê" },
    Comando { nome: "onde", uso: "onde", faz: "Mostra a pasta de dados desta instalação.", classe: "lê" },
    Comando { nome: "contatos listar", uso: "contatos listar", faz: "Lista os contatos.", classe: "lê" },
    Comando { nome: "contatos importar-busca", uso: "contatos importar-busca", faz: "Importa os contatos da busca de pessoas aberta na aba, sem duplicar.", classe: "interno" },
    Comando { nome: "contatos importar-planilha", uso: "contatos importar-planilha --arquivo CSV [--campanha NOME]", faz: "Importa os contatos de uma planilha (CSV), sem duplicar; com campanha, diz quem ficou de fora por estar noutra.", classe: "interno" },
    Comando { nome: "contatos colar", uso: "contatos colar --texto \"ENDEREÇOS\"", faz: "Importa endereços de perfil colados, sem duplicar.", classe: "interno" },
    Comando { nome: "nunca-contatar incluir", uso: "nunca-contatar incluir --perfil ENDEREÇO", faz: "Põe um perfil na lista opcional de quem nunca contatar.", classe: "interno" },
    Comando { nome: "nunca-contatar tirar", uso: "nunca-contatar tirar --perfil ENDEREÇO", faz: "Tira um perfil da lista de quem nunca contatar; só a pessoa, na tela: por comando é recusado.", classe: "apaga" },
    Comando { nome: "nunca-contatar listar", uso: "nunca-contatar listar", faz: "Lista quem nunca contatar.", classe: "lê" },
    Comando { nome: "campanhas criar", uso: "campanhas criar --nome NOME --passos JSON", faz: "Cria uma campanha em passos; nasce desligada e no modo com aprovação (ligar é só na tela).", classe: "interno" },
    Comando { nome: "campanhas listar", uso: "campanhas listar", faz: "Lista as campanhas, com o modo e os passos.", classe: "lê" },
    Comando { nome: "campanhas incluir", uso: "campanhas incluir --campanha NOME --contato PERFIL", faz: "Põe um contato numa campanha, salvo se já está ativo noutra (D57).", classe: "interno" },
    Comando { nome: "campanhas numeros", uso: "campanhas numeros --campanha NOME", faz: "Mostra enviados, aceitos e respostas da campanha.", classe: "lê" },
    Comando { nome: "regras criar", uso: "regras criar --texto \"REGRA\"", faz: "Cria uma regra de texto livre, que vai à IA.", classe: "interno" },
    Comando { nome: "regras listar", uso: "regras listar", faz: "Lista as regras de texto livre.", classe: "lê" },
    Comando { nome: "config definir", uso: "config definir --campo CAMPO --valor VALOR", faz: "Define um campo fixo (limites, horário, pausa, período de volta, trocas, assuntos, conta, tipo de conta, caminho da primeira mensagem: pagina-nova ou bolha); o número de erro só na tela.", classe: "interno" },
    Comando { nome: "itens listar", uso: "itens listar", faz: "Lista tudo o que a tela mostra ou muda, cada item ligado ou desligado.", classe: "lê" },
    Comando { nome: "itens ligar", uso: "itens ligar --item ID", faz: "Liga um item; envio direto, campanha e rotina nunca se ligam por comando.", classe: "interno" },
    Comando { nome: "itens desligar", uso: "itens desligar --item ID", faz: "Desliga um item, só ele.", classe: "interno" },
    Comando { nome: "fila mostrar", uso: "fila mostrar", faz: "Mostra a fila do dia, com a ficha de cada item e a impressão da fila.", classe: "lê" },
    Comando { nome: "fila aprovar", uso: "fila aprovar --impressao IMPRESSÃO", faz: "O «ok» único da fila é só da pessoa, na tela: por comando é recusado.", classe: "registra" },
    Comando { nome: "acao aprovar", uso: "acao aprovar --acao N --ficha FICHA", faz: "O «ok» de uma ficha só (mensagem avulsa) é só da pessoa, na tela: por comando é recusado.", classe: "registra" },
    Comando { nome: "acao editar", uso: "acao editar --acao N [--texto T] [--para PERFIL] [--anexo NOME]", faz: "Muda texto, destinatário ou anexo; o «ok» antigo deixa de valer.", classe: "interno" },
    Comando { nome: "esperando-ok", uso: "esperando-ok", faz: "Lista sugestões e mensagens avulsas (fora de campanha ou para quem não é membro) que esperam o «ok» de cada ficha.", classe: "lê" },
    Comando { nome: "mensagem pedir", uso: "mensagem pedir --para PERFIL --texto T [--campanha NOME] [--anexo NOME]", faz: "Pede uma mensagem; segue o modo da campanha, e fora de campanha (ou para quem não é membro) espera o «ok».", classe: "interno" },
    Comando { nome: "enviar-agora", uso: "enviar-agora --para PERFIL --texto T", faz: "Pedido de envio sem ficha: é sempre recusado e a recusa fica registrada (contrato de envio).", classe: "interno" },
    Comando { nome: "rotina montar-fila", uso: "rotina montar-fila", faz: "Monta a fila do dia; a IA configurada escreve os textos.", classe: "sai para terceiro" },
    Comando { nome: "rotina ler-respostas", uso: "rotina ler-respostas", faz: "Lê aceites e respostas pela lista de conversas; no modo direto a IA responde.", classe: "sai para terceiro" },
    Comando { nome: "rotina enviar", uso: "rotina enviar", faz: "Faz a próxima ação pronta no canal (visita, convite ou mensagem).", classe: "sai para terceiro" },
    Comando { nome: "rotina ligar", uso: "rotina ligar --nome ROTINA", faz: "Ligar uma rotina é só da pessoa, na tela: por comando é recusado e nada muda (oitavo acréscimo (am), como a D55).", classe: "interno" },
    Comando { nome: "rotina desligar", uso: "rotina desligar --nome ROTINA", faz: "Desliga uma rotina, só ela.", classe: "interno" },
    Comando { nome: "rotina sozinha", uso: "rotina sozinha --nome ROTINA --ligada nao", faz: "Para uma rotina de rodar sozinha com o aplicativo aberto (Regras › Rotinas); ligar para rodar sozinha é só da pessoa, na tela: por comando é recusado.", classe: "interno" },
    Comando { nome: "parar-tudo", uso: "parar-tudo", faz: "Chave de parar tudo: nada mais age no canal.", classe: "interno" },
    Comando { nome: "soltar-tudo", uso: "soltar-tudo", faz: "Soltar a chave de parar tudo é só da pessoa, na tela: por comando é recusado.", classe: "interno" },
    Comando { nome: "voltar", uso: "voltar", faz: "Voltar depois da parada por limite ou verificação é só da pessoa, na tela: por comando é recusado.", classe: "interno" },
    Comando { nome: "avisos listar", uso: "avisos listar", faz: "Lista os avisos abertos, cada um com a ação que pede.", classe: "lê" },
    Comando { nome: "avisos resolver", uso: "avisos resolver --id N", faz: "Marca um aviso como resolvido.", classe: "interno" },
    Comando { nome: "conversas listar", uso: "conversas listar", faz: "Lista as conversas conhecidas e o estado de cada uma.", classe: "lê" },
    Comando { nome: "conversas mensagens", uso: "conversas mensagens --conversa ID", faz: "Mostra as mensagens de uma conversa, com hora, autor e origem.", classe: "lê" },
    Comando { nome: "ia-sozinha", uso: "ia-sozinha", faz: "Lista o que a IA mandou sozinha.", classe: "lê" },
    Comando { nome: "registro", uso: "registro [--desde N]", faz: "Mostra o registro de tudo o que o motor fez.", classe: "lê" },
    Comando { nome: "exportar", uso: "exportar --arquivo CSV | --pasta PASTA", faz: "Exporta contatos, campanhas e mensagens em planilha (CSV); recusa gravar dentro de repositório. Com --pasta, grava um arquivo novo nessa pasta e a guarda para a tela, como «Exportar» na tela.", classe: "interno" },
    Comando { nome: "anexos disponibilizar", uso: "anexos disponibilizar --arquivo CAMINHO", faz: "Deixa um arquivo disponível como anexo (cópia na pasta de dados).", classe: "interno" },
    Comando { nome: "anexos listar", uso: "anexos listar", faz: "Lista os anexos disponíveis.", classe: "lê" },
    Comando { nome: "agenda cadastro", uso: "agenda cadastro --servico google|microsoft --conta pessoal|empresa", faz: "Mostra o passo a passo do cadastro do aplicativo da agenda no Google ou na Microsoft e o texto pronto para entregar à sua IA, o mesmo que a tela mostra.", classe: "lê" },
    Comando { nome: "agenda listar", uso: "agenda listar", faz: "Lista as agendas ligadas e desligadas (forma, opção, ligada, se renova sozinha ou se vence, se foi autorizada pelo navegador, se é aplicativo sem segredo), sem o segredo: nem o endereço publicado, nem a chave, nem o token, nem os valores do aplicativo.", classe: "lê" },
    Comando { nome: "taxa gravar", uso: "taxa gravar --erros N --total M", faz: "Gravar a taxa de erro da IA é só da pessoa, na tela, medindo com o conjunto de casos: por comando é recusado.", classe: "registra" },
    Comando { nome: "ia configurar", uso: "ia configurar --arquivo JSON", faz: "Escolher a IA é ato da pessoa, na tela: por comando é recusado e nada muda (D91).", classe: "interno" },
    Comando { nome: "ia desligar", uso: "ia desligar", faz: "Desliga a IA em uso: nada que dependa dela sai até a pessoa escolher uma IA de novo, na tela.", classe: "interno" },
    // junção 11, passo 7 (segundo acréscimo (y)): o que a pessoa monta pela tela, também por comando, pela mesma função do motor
    Comando { nome: "sobre definir", uso: "sobre definir --texto \"COMO VOCÊ SE APRESENTA\"", faz: "Grava como você se apresenta (Regras › Sobre você); vazio apaga.", classe: "interno" },
    // D130 a D132 (df): a comunicação geral de quem usa, pelo contrato da apresentação
    Comando { nome: "comunicacao mostrar", uso: "comunicacao mostrar", faz: "Mostra a comunicação geral que vale para toda campanha e se é o texto inicial do sistema ou o seu.", classe: "lê" },
    Comando { nome: "comunicacao definir", uso: "comunicacao definir --texto \"COMO ESCREVER EM TODA CAMPANHA\"", faz: "Grava a comunicação geral que vale para toda campanha (vai a todo pedido de escrita e de revisão); vazio grava vazio, e o pedido sai sem ela.", classe: "interno" },
    Comando { nome: "regras editar", uso: "regras editar --id N --texto \"REGRA\"", faz: "Muda o texto de uma regra de texto livre.", classe: "interno" },
    Comando { nome: "regras apagar", uso: "regras apagar --id N", faz: "Apaga uma regra de texto livre (o registro guarda que ela existiu).", classe: "apaga" },
    Comando { nome: "teste tirar", uso: "teste tirar", faz: "Deixa de ter contato de teste (Regras › Contato de teste).", classe: "interno" },
    Comando { nome: "regras-aprendidas recusar", uso: "regras-aprendidas recusar --campo CAMPO", faz: "Recusa a regra nova que espera a sua aprovação; aprovar é só da pessoa, na tela.", classe: "interno" },
    Comando { nome: "regras-aprendidas desfazer", uso: "regras-aprendidas desfazer --campo CAMPO", faz: "Volta à regra anterior de uma parte da página.", classe: "interno" },
    Comando { nome: "regras-aprendidas tentar", uso: "regras-aprendidas tentar --campo CAMPO", faz: "Pede de novo à IA onde está a parte da página que o sistema não achou.", classe: "sai para terceiro" },
    Comando { nome: "regras-aprendidas testar", uso: "regras-aprendidas testar --campo CAMPO", faz: "Testa a regra de uma parte da página no perfil do contato de teste.", classe: "sai para terceiro" },
    Comando { nome: "agenda chave", uso: "agenda chave --id N --ligada sim|nao", faz: "Liga ou desliga uma agenda já ligada (o que está guardado fica).", classe: "interno" },
    Comando { nome: "agenda apagar", uso: "agenda apagar --id N", faz: "Apaga uma agenda ligada e o que ela guardava.", classe: "apaga" },
    Comando { nome: "agenda regra", uso: "agenda regra --regra JSON", faz: "Grava a regra dos horários propostos (dias, inicio, fim, duracao_minutos, dias_a_frente, antecedencia_horas).", classe: "interno" },
    Comando { nome: "agenda prazo-guardado", uso: "agenda prazo-guardado --horas N", faz: "Grava por quantas horas o horário escolhido fica guardado, de 1 a 720.", classe: "interno" },
    Comando { nome: "agenda compromisso", uso: "agenda compromisso [--titulo T] [--texto T] [--duracao MINUTOS]", faz: "Grava o compromisso que o sistema cria para as campanhas que não têm o seu (a duração vai à regra dos horários).", classe: "interno" },
    Comando { nome: "campanhas compromisso", uso: "campanhas compromisso --campanha NOME [--titulo T] [--texto T] [--duracao MINUTOS]", faz: "Grava o compromisso só desta campanha (título, texto e duração); campanha em envio direto não muda por comando.", classe: "interno" },
    Comando { nome: "campanhas automatica", uso: "campanhas automatica --descricao D [--publico P] [--regiao R]", faz: "Pede à IA em uso uma campanha inteira; ela nasce desligada, para a pessoa conferir.", classe: "sai para terceiro" },
    Comando { nome: "campanhas editar", uso: "campanhas editar --campanha NOME --campo CAMPO --valor VALOR", faz: "Muda um campo da campanha: nome, objetivo, quem, tom, regras, passos, acoes_por_tipo, reuniao ou sem_aceite (os quatro últimos em JSON); ligar a campanha e a escolha do convite sumido continuam só na tela; campanha em envio direto não muda por comando (passe-a antes para o modo com aprovação).", classe: "interno" },
    // junção 12, passo 1 (D93 (d)): passar a campanha de envio direto para o modo com aprovação é um desligar
    Comando { nome: "campanhas aprovacao", uso: "campanhas aprovacao --campanha NOME", faz: "Passa a campanha do envio direto para o modo com aprovação (é um desligar); ligar o envio direto de novo é só da pessoa, na tela.", classe: "interno" },
    Comando { nome: "campanhas regra", uso: "campanhas regra --campanha NOME --regra JSON", faz: "Grava a regra dos horários só desta campanha; vazia ({}), volta à geral; campanha em envio direto não muda por comando.", classe: "interno" },
    // junção 15, passo 2 (C72-10; segundo acréscimo (y)): o contato e a campanha, como na tela
    Comando { nome: "contatos editar", uso: "contatos editar --contato PERFIL [--nome N] [--cargo C] [--empresa E] [--email M]", faz: "Muda o nome, o cargo, a empresa ou o e-mail do contato; tudo ou nada, como na tela.", classe: "interno" },
    Comando { nome: "contatos apagar", uso: "contatos apagar --contato PERFIL", faz: "Apaga um contato nunca contatado; o já contatado se arquiva. O registro continua.", classe: "apaga" },
    Comando { nome: "contatos arquivar", uso: "contatos arquivar --contato PERFIL --arquivar sim|nao", faz: "Arquiva o contato (sai da lista) ou o tira do arquivo.", classe: "interno" },
    Comando { nome: "campanhas duplicar", uso: "campanhas duplicar --campanha NOME", faz: "Duplica a campanha, desligada e sem as pessoas, com o nome seguido de (cópia).", classe: "interno" },
    Comando { nome: "campanhas arquivar", uso: "campanhas arquivar --campanha NOME --arquivar sim|nao", faz: "Arquiva a campanha (desliga e sai da lista) ou a tira do arquivo, desligada.", classe: "interno" },
    Comando { nome: "campanhas apagar", uso: "campanhas apagar --campanha NOME", faz: "Apaga a campanha que nunca agiu; a que já agiu se arquiva. O registro continua.", classe: "apaga" },
    Comando { nome: "campanhas marcar", uso: "campanhas marcar --campanha NOME --contato PERFIL --dentro sim|nao [--escolha retomar|encerrar]", faz: "Tira a pessoa da campanha ou a põe de volta (retomando de onde parou ou encerrando); o histórico fica.", classe: "interno" },
    Comando { nome: "anexos tirar", uso: "anexos tirar --nome NOME", faz: "Tira um anexo da lista; diz cada passo ou resposta que ainda o usava, e esses envios voltam para a pessoa escolher.", classe: "apaga" },
    Comando { nome: "resposta trocar-tipo", uso: "resposta trocar-tipo --acao N --tipo TIPO [--data AAAA-MM-DD]", faz: "Troca o tipo de uma resposta na fila; o texto é refeito e o «ok» antigo deixa de valer.", classe: "sai para terceiro" },
    Comando { nome: "acesso configurar", uso: "acesso configurar --ensaio ENDEREÇO", faz: "Liga o acesso de ensaio ao LinkedIn de mentira (só endereço local).", classe: "interno" },
    Comando { nome: "segredo gravar", uso: "segredo gravar --nome NOME  (valor pela entrada padrão)", faz: "Guarda um segredo no cofre do sistema operacional.", classe: "interno" },
    Comando { nome: "segredo apagar", uso: "segredo apagar --nome NOME", faz: "Apaga um segredo do cofre do sistema operacional.", classe: "apaga" },
];

pub fn achar(palavras: &[String]) -> Option<(&'static Comando, usize)> {
    let mut melhor: Option<(&'static Comando, usize)> = None;
    for c in COMANDOS {
        let partes: Vec<&str> = c.nome.split(' ').collect();
        if palavras.len() >= partes.len() && partes.iter().zip(palavras).all(|(a, b)| *a == b) {
            if melhor.map(|(_, n)| partes.len() > n).unwrap_or(true) {
                melhor = Some((c, partes.len()));
            }
        }
    }
    melhor
}

pub fn tabela() -> String {
    let mut s = String::from("| comando | o que faz | classe |\n|---|---|---|\n");
    for c in COMANDOS {
        s.push_str(&format!("| `{}` | {} | {} |\n", c.nome, c.faz, c.classe));
    }
    s
}
