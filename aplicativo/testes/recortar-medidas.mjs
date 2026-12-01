// Recorta a medição bruta das páginas de referência (feita por testes/medir-paginas.mjs, FORA do
// repositório, com os textos reais das páginas) no que pode entrar no repositório: só caixas e estilos,
// SEM NENHUM TEXTO. Os elementos são achados pelo rótulo de interface do LinkedIn («Aceitar», «Recebidos»)
// ou pela posição; o texto usado para achar não é gravado. Grava:
//   desenho/medidas/paginas/<página>.json — os lugares nomeados (caixa, estilo, estados) e o índice de
//     cada valor de estilo que aparece na página (valor → primeiro lugar ou elemento onde aparece);
//   desenho/medidas/paginas/icones.json — o desenho vetorial dos ícones usados, tirado das cópias pelo id.
// Uso: node testes/recortar-medidas.mjs <pasta da medição bruta> <pasta das cópias>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [bruta, copias] = process.argv.slice(2);
const saida = path.join(app, 'desenho', 'medidas', 'paginas');
fs.mkdirSync(saida, { recursive: true });

// lugar → como achar: t (rótulo de interface), a (rótulo acessível), p ([x, y] com tag/w/h), sobe (pais acima)
const LUGARES = {
  'minha-rede': [
    ['barra global', { p: [0, 0], w: 1280, h: 52, tag: 'div' }],
    ['campo de busca global', { p: [66, 9], tag: 'input' }],
    ['marca da barra (34px)', { p: [20, 9], tag: 'svg' }],
    ['lista de itens da barra', { p: [350, 0], tag: 'nav' }],
    ['item da barra, parado (botão)', { t: /^Início$/, sobe: 2 }],
    ['rótulo do item da barra, parado', { t: /^Início$/ }],
    ['ícone do item da barra', { p: [386, 6], tag: 'svg' }],
    ['item da barra, escolhido', { t: /^Minha rede$/, sobe: 2 }],
    ['rótulo do item da barra, escolhido', { t: /^Minha rede$/ }],
    ['selo vermelho do item da barra', { p: [402, 4], tag: 'span' }],
    ['divisa vertical da barra', { p: [1063, 0], tag: 'hr' }],
    ['item largo da barra («Para negócios»)', { p: [1076, 0], tag: 'button' }],
    ['cartão da coluna de gerenciar', { t: /^Gerenciar minha rede$/, sobe: 2 }],
    ['título do cartão de gerenciar', { t: /^Gerenciar minha rede$/ }],
    ['item da coluna de gerenciar', { t: /^Conexões$/, sobe: 2 }],
    ['rótulo do item de gerenciar', { t: /^Conexões$/ }],
    ['número do item de gerenciar', { p: [329, 144], tag: 'span' }],
    ['cartão das abas', { p: [412, 76], tag: 'section' }],
    ['aba escolhida', { t: /^Amplie sua rede$/, sobe: 2 }],
    ['rótulo da aba escolhida', { t: /^Amplie sua rede$/ }],
    ['aba', { t: /^Fique por dentro$/, sobe: 2 }],
    ['rótulo da aba', { t: /^Fique por dentro$/ }],
    ['cartão da lista de convites', { p: [412, 140], tag: 'section' }],
    ['cabeça da lista de convites', { t: /^Convites \(/, sobe: 1 }],
    ['título da cabeça da lista (16px)', { t: /^Convites \(/ }],
    ['botão «Exibir tudo»', { t: /^Exibir tudo$/, sobe: 1 }],
    ['rótulo do botão «Exibir tudo»', { t: /^Exibir tudo$/ }],
    ['botão contorno «Resolver agora»', { t: /^Resolver agora$/, sobe: 1 }],
  ],
  'convites-recebidos': [
    ['cartão do cabeçalho «Gerenciar convites»', { p: [76, 76], tag: 'section' }],
    ['título «Gerenciar convites» (18px)', { t: /^Gerenciar convites$/ }],
    ['linha do título', { t: /^Gerenciar convites$/, sobe: 1 }],
    ['folga do cabeçalho', { t: /^Gerenciar convites$/, sobe: 2 }],
    ['aba escolhida «Recebidos»', { t: /^Recebidos$/, sobe: 2 }],
    ['rótulo da aba escolhida', { t: /^Recebidos$/ }],
    ['aba «Enviados»', { t: /^Enviados$/, sobe: 2 }],
    ['faixa das pílulas', { p: [76, 169], tag: 'div', h: 56 }],
    ['pílula escolhida', { t: /^Prioritárias/ }],
    ['pílula', { t: /^Verificados/ }],
    ['linha de convite', { p: [76, 226], tag: 'div', w: 792 }],
    ['foto 72', { p: [92, 242], tag: 'img' }],
    ['linha de cima (12px)', { p: [172, 259], tag: 'span' }],
    ['frase do convite (16px)', { p: [172, 278], tag: 'p' }],
    ['nome em negrito na frase', { p: [172, 279], tag: 'strong' }],
    ['botão «Aceitar»', { t: /^Aceitar$/, sobe: 1 }],
    ['rótulo do botão «Aceitar»', { t: /^Aceitar$/ }],
    ['botão «Ignorar»', { t: /^Ignorar$/, sobe: 1 }],
    ['rótulo do botão «Ignorar»', { t: /^Ignorar$/ }],
    ['botão por fora do «Ignorar»', { t: /^Ignorar$/, sobe: 2 }],
  ],
  'convites-enviados': [
    ['linha do convite enviado', { p: [76, 220], tag: 'div', w: 792 }],
    ['nome com folga embaixo', { p: [168, 239], tag: 'p' }],
    ['cargo cinza', { p: [168, 263], tag: 'span' }],
    ['quando (12px)', { p: [168, 281], tag: 'span' }],
    ['caixa da nota do convite', { p: [168, 312], tag: 'div' }],
    ['texto da nota (12px)', { p: [180, 320], tag: 'span' }],
    ['botão «Retirar»', { t: /^Retirar$/, sobe: 1 }],
    ['pílula única «Pessoas»', { t: /^Pessoas/ }],
  ],
  conexoes: [
    ['cartão da lista de conexões', { p: [76, 76], tag: 'section' }],
    ['título «N conexões» (18px)', { t: /conexões$/ }],
    ['«Classificar por»', { t: /^Classificar por/ }],
    ['linha de «Classificar por»', { t: /^Classificar por/, sobe: 1 }],
    ['campo «Pesquisar nome»', { p: [497, 125], tag: 'input' }],
    ['link azul «Pesquisar com filtros»', { t: /^Pesquisar com filtros$/ }],
    ['divisa do cabeçalho', { p: [76, 169], tag: 'hr' }],
    ['linha de conexão', { p: [76, 170], tag: 'div', h: 88 }],
    ['foto 72 da conexão', { p: [100, 178], tag: 'img' }],
    ['nome da conexão', { p: [188, 184], tag: 'p' }],
    ['cargo da conexão', { p: [188, 208], tag: 'span' }],
    ['linha cinza «Conexão feita em»', { t: /^Conexão feita em/ }],
    ['divisa da linha', { p: [188, 258], tag: 'hr' }],
    ['botão «Enviar mensagem»', { t: /^Enviar mensagem$/, sobe: 1 }],
    ['rótulo do botão «Enviar mensagem»', { t: /^Enviar mensagem$/ }],
    ['grupo dos botões da linha', { a: /^Mais ações/, sobe: 1 }],
  ],
  mensagens: [
    ['cartão das mensagens', { p: [76, 76], tag: 'main' }],
    ['cabeça das mensagens', { p: [76, 76], tag: 'div', h: 48 }],
    ['título «Mensagens»', { p: [76, 88], tag: 'h1' }],
    ['campo «Pesquisar mensagens»', { p: [195, 84], tag: 'input' }],
    ['lupa do campo', { p: [204, 92], tag: 'svg' }],
    ['botão de ícone 40', { p: [766, 80], tag: 'button' }],
    ['faixa dos filtros', { p: [76, 124], tag: 'div', h: 48 }],
    ['folga dos filtros', { p: [76, 132], tag: 'div' }],
    ['pílula escolhida «Focadas»', { t: /^Focadas$/ }],
    ['pílula «Vagas»', { t: /^Vagas$/, tag: 'button' }],
    ['divisa entre pílulas', { p: [216, 136], tag: 'div' }],
    ['lista de conversas', { p: [76, 172], tag: 'ul' }],
    ['item escolhido da lista', { p: [76, 172], tag: 'div', w: 312 }],
    ['foto 56 da lista', { p: [88, 190], tag: 'img' }],
    ['círculo de seleção 28', { p: [102, 204], tag: 'div' }],
    ['corpo do item', { p: [144, 172], tag: 'div' }],
    ['nome no item', { p: [152, 184], tag: 'span' }],
    ['hora do item', { p: [307, 186], tag: 'time' }],
    ['trecho cinza', { p: [152, 208], tag: 'p' }],
    ['botão de ícone 32', { p: [348, 180], tag: 'button' }],
    ['cabeça da conversa', { p: [389, 172], tag: 'div' }],
    ['nome na cabeça da conversa', { p: [402, 175], tag: 'h2' }],
    ['cargo na cabeça da conversa', { p: [401, 195], tag: 'div' }],
    ['linha do grupo de mensagens', { p: [389, 338], tag: 'div' }],
    ['nome do grupo', { p: [445, 339], tag: 'span' }],
    ['hora do grupo', { p: [553, 340], tag: 'time' }],
    ['balão de texto', { p: [445, 366], tag: 'p' }],
    ['caixa de escrever', { p: [401, 689], tag: 'div', h: 100 }],
    ['rodapé', { p: [389, 801], tag: 'footer' }],
    ['botão «Enviar» desligado', { t: /^Enviar$/, tag: 'button' }],
    ['menu flutuante (sombra)', { p: [984, 852], tag: 'div' }],
    ['cartão da direita', { p: [882, 76], tag: 'section' }],
  ],
  notificacoes: [
    ['coluna 216', { p: [76, 76], tag: 'div', w: 216 }],
    ['cartão das pílulas', { p: [316, 76], tag: 'div', h: 56 }],
    ['pílula escolhida «Todas»', { t: /^Todas$/ }],
    ['pílula «Vagas»', { t: /^Vagas$/, tag: 'label' }],
    ['cartão da lista', { p: [316, 144], tag: 'div', h: 920 }],
    ['linha de notificação', { p: [316, 144], tag: 'div', h: 92 }],
    ['foto 48', { p: [340, 162], tag: 'img' }],
    ['texto da notificação (14/20)', { p: [396, 161], tag: 'span' }],
    ['nome em negrito', { p: [396, 161], tag: 'strong' }],
    ['linha «Via Premium» (12px)', { t: /^Via Premium$/ }],
    ['hora (12px)', { p: [830, 160], tag: 'span' }],
    ['botão «Mais opções»', { a: /^Mais opções$/ }],
    ['cartão «Gerenciar notificações»', { p: [76, 326], tag: 'div', h: 56 }],
    ['item «Gerenciar notificações»', { p: [76, 330], tag: 'div', h: 48 }],
    ['rótulo «Gerenciar notificações»', { t: /^Gerenciar notificações$/ }],
    ['nome do perfil (20px)', { p: [92, 197], tag: 'span' }],
  ],
  configuracoes: [
    ['barra das configurações', { p: [0, 0], tag: 'div', h: 52 }],
    ['coluna lateral 240', { p: [0, 52], tag: 'div', w: 240 }],
    ['cabeça da coluna lateral', { p: [0, 53], tag: 'div' }],
    ['título «Configurações» (30px)', { t: /^Configurações$/ }],
    ['item escolhido', { t: /^Preferências da conta$/, sobe: 2 }],
    ['rótulo do item escolhido', { t: /^Preferências da conta$/ }],
    ['ícone do item escolhido', { p: [16, 180], tag: 'svg' }],
    ['item', { t: /^Acesso e segurança$/, sobe: 2 }],
    ['rótulo do item', { t: /^Acesso e segurança$/ }],
    ['área do meio', { p: [240, 52], tag: 'div', w: 1040 }],
    ['pilha de cartões', { p: [256, 68], tag: 'div' }],
    ['cartão 720', { p: [400, 68], tag: 'div' }],
    ['título do cartão (20px)', { t: /^Informações do perfil$/ }],
    ['linha', { p: [401, 122], tag: 'div' }],
    ['texto da linha (16px)', { t: /^Nome, localidade e setor$/ }],
    ['flecha da linha', { p: [1079, 140], tag: 'svg' }],
    ['divisa da linha', { p: [401, 174], tag: 'hr' }],
    ['valor «Ativado»', { t: /^Ativado$/ }],
  ],
  'busca-pessoas': [
    ['faixa dos filtros', { p: [76, 52], tag: 'div', w: 1128 }],
    ['pílula escolhida «Pessoas»', { t: /^Pessoas$/, tag: 'label' }],
    ['pílula «1º»', { t: /^1º$/ }],
    ['divisa vertical', { p: [180, 66], tag: 'hr' }],
    ['botão azul «Comece já»', { t: /^Comece já$/, sobe: 1 }],
    ['rótulo do botão azul', { t: /^Comece já$/ }],
    ['cartão de resultados', { p: [76, 438], tag: 'div' }],
    ['foto 48 do resultado', { p: [93, 451], tag: 'img' }],
    ['nome do resultado', { p: [149, 452], tag: 'a' }],
    ['grau «• 2º»', { t: /^• 2º$/ }],
    ['cargo do resultado', { p: [149, 471], tag: 'span' }],
    ['local do resultado', { p: [149, 489], tag: 'span' }],
    ['faixa da linha 12px', { p: [141, 514], tag: 'div' }],
    ['linha 12px «Atual»', { p: [149, 514], tag: 'span' }],
    ['botão «Conectar»', { t: /^Conectar$/, sobe: 1 }],
    ['rótulo do botão «Conectar»', { t: /^Conectar$/ }],
  ],
  inicio: [
    ['cartão 216', { p: [76, 76], tag: 'div', w: 216 }],
    ['cartão 552', { p: [316, 365], tag: 'div' }],
    ['cartão 312 da direita', { p: [892, 76], tag: 'div', w: 312 }],
    ['título do cartão da direita (20px)', { t: /^LinkedIn Notícias$/ }],
    ['subtítulo cinza (16px)', { t: /^Assuntos em alta$/ }],
    ['número das visualizações', { t: /^17$/ }],
    ['rótulo das visualizações', { t: /^Visualizações do perfil$/ }],
  ],
  perfil: [
    ['cartão do perfil', { p: [76, 76], tag: 'section' }],
    ['foto 160', { p: [100, 178], tag: 'div' }],
    ['folga do bloco do perfil', { p: [76, 354], tag: 'div' }],
  ],
  // as sete cópias das páginas de ajustes (vigésima quarta medida do gerente, 25/11/2026; ordem
  // prospeccao-desenho-regras-e-componentes@1), achadas pela posição na janela de 1280×900 e pelo tipo do elemento; os
  // pseudo-elementos (o trilho e o botão redondo do interruptor, o anel e o miolo da opção) entram pelo tipo «::before» e
  // «::after» na posição do elemento que os desenha
  'ajustes-lista-a': [
    ['cartão do grupo de ajustes', { p: [400, 305], tag: 'div' }],
    ['título do grupo de ajustes (20px)', { p: [401, 326], tag: 'p' }],
    ['linha que abre (a linha inteira é o link)', { p: [401, 359], tag: 'a' }],
    ['folga da linha que abre', { p: [425, 375], tag: 'p', sobe: 1 }],
    ['rótulo da linha que abre', { p: [425, 375], tag: 'p' }],
    ['seta da linha que abre', { p: [1079, 377], tag: 'svg' }],
    ['separador entre linhas', { p: [401, 174], tag: 'hr' }],
    ['linha que abre com valor', { p: [401, 596], tag: 'a' }],
    ['valor da linha (o estado de agora)', { p: [1021, 613], tag: 'span' }],
    ['entre o valor e a seta', { p: [1021, 612], tag: 'div', w: 74 }],
  ],
  'ajustes-lista-b': [
    ['cartão do grupo de ajustes', { tag: 'div', w: 720 }],
  ],
  'ajustes-interruptor-ligado': [
    ['voltar (link)', { p: [442, 93], tag: 'a' }],
    ['ícone de voltar', { p: [442, 93], tag: 'svg' }],
    ['rótulo de voltar', { p: [466, 93], tag: 'span' }],
    ['cabeçalho da página do ajuste', { p: [417, 68], tag: 'header' }],
    ['título da página do ajuste', { p: [442, 125], tag: 'h1' }],
    ['corpo da página do ajuste', { p: [417, 145], tag: 'div' }],
    ['frase da página do ajuste', { p: [442, 149], tag: 'p' }],
    ['linha do interruptor', { p: [442, 199], tag: 'div', w: 676 }],
    ['rótulo da linha do interruptor', { p: [442, 205], tag: 'p' }],
    ['interruptor (o conjunto)', { p: [1020, 206], tag: 'span', sobe: 1 }],
    ['palavra do estado', { p: [1020, 206], tag: 'span' }],
    ['trilho do interruptor ligado', { p: [1020, 199], tag: '::before' }],
    ['botão redondo do interruptor ligado', { p: [1020, 199], tag: '::after' }],
    ['caixa de marcar invisível do interruptor', { p: [1068, 215], tag: 'input' }],
  ],
  'ajustes-interruptor-desligado': [
    ['cabeçalho da página do ajuste', { p: [417, 68], tag: 'header' }],
    ['trilho do interruptor desligado', { p: [999, 216], tag: '::before' }],
    ['botão redondo do interruptor desligado', { p: [999, 216], tag: '::after' }],
    ['palavra do estado', { p: [999, 223], tag: 'span' }],
    ['frase de apoio abaixo do controle', { p: [442, 280], tag: 'p' }],
    ['link no texto', { p: [442, 281], tag: 'a' }],
    ['link de saber mais', { p: [965, 330], tag: 'a' }],
  ],
  'ajustes-escolha-a': [
    ['grupo de escolha', { p: [442, 149], tag: 'fieldset' }],
    ['legenda do grupo de escolha', { p: [442, 149], tag: 'legend' }],
    ['opção do grupo', { p: [442, 199], tag: 'div' }],
    ['rótulo da opção', { p: [442, 203], tag: 'label' }],
    ['anel da opção', { p: [442, 203], tag: '::before' }],
    ['miolo da opção', { p: [442, 203], tag: '::after' }],
    ['opção seguinte (com a distância entre opções)', { p: [442, 243], tag: 'div' }],
    ['frase abaixo do grupo', { p: [442, 347], tag: 'p' }],
  ],
  'ajustes-escolha-b': [
    ['grupo de escolha', { tag: 'fieldset' }],
    ['legenda do grupo de escolha', { tag: 'legend' }],
    ['rótulo da opção', { tag: 'label' }],
    ['anel da opção', { tag: '::before', w: 24 }],
  ],
  'ajustes-caixa-de-escolha': [
    ['bloco do campo', { p: [442, 149], tag: 'div', w: 676 }],
    ['rótulo da caixa de escolha', { p: [442, 149], tag: 'label' }],
    ['caixa de escolha', { p: [442, 199], tag: 'select' }],
    ['frase abaixo do campo', { p: [442, 279], tag: 'p' }],
    ['link de saber mais', { p: [905, 279], tag: 'a' }],
  ],
  // as cinco cópias de seções e listas (trigésimo quarto acréscimo do gerente, 25/11/2026; ordem
  // prospeccao-desenho-telas-nomes-e-textos@2, passo A), achadas pela posição na janela de 1280×900 e pelo tipo; nenhum
  // texto: o rótulo acessível dos botões traz dado da conta e não é usado para achar
  'secao-com-itens': [
    ['cartão da seção', { p: [76, 126], tag: 'div', w: 792 }],
    ['folga do cartão da seção', { p: [100, 138], tag: 'div', w: 744, sobe: 1 }],
    ['cabeçalho da seção (título de um lado, atos do outro)', { p: [100, 138], tag: 'div', w: 744 }],
    ['título da seção', { p: [156, 149], tag: 'p' }],
    ['atos do cabeçalho (lado a lado)', { p: [748, 138], tag: 'div' }],
    ['botão de ícone de acrescentar (mais)', { p: [796, 138], tag: 'button' }],
    ['folga do botão de ícone', { p: [796, 138], tag: 'span' }],
    ['ícone do botão de acrescentar', { p: [808, 150], tag: 'svg' }],
    ['item da lista com imagem', { p: [100, 198], tag: 'a', sobe: 1 }],
    ['imagem do item (48)', { p: [100, 198], tag: 'img' }],
    ['texto do item, depois da imagem', { p: [148, 198], tag: 'div' }],
    ['título do item', { p: [156, 198], tag: 'p' }],
    ['segunda linha do item', { p: [156, 218], tag: 'p' }],
    ['linha de apoio do item (o ponto une período e duração)', { p: [156, 239], tag: 'p' }],
    ['atos do item (do outro lado)', { p: [611, 186], tag: 'div', w: 233 }],
    ['botão de ícone de editar do item (lápis)', { p: [796, 222], tag: 'a' }],
    ['ícone de editar do item', { p: [808, 234], tag: 'svg' }],
    ['linha entre itens', { p: [100, 293], tag: 'hr' }],
  ],
  'perfil-alto': [
    ['título de seção com acrescentar e editar', { p: [100, 1286], tag: 'h2' }],
    ['acrescentar no alto da seção', { p: [760, 1274], tag: 'a' }],
    ['editar no alto da seção', { p: [808, 1274], tag: 'a' }],
    ['editar sozinho no alto da seção', { p: [808, 2139], tag: 'a' }],
  ],
  'lista-de-listas': [
    ['tabela das listas', { p: [25, 235], tag: 'table' }],
    ['cabeçalho da tabela das listas', { p: [25, 235], tag: 'th' }],
    ['linha da tabela das listas', { p: [25, 299], tag: 'tr' }],
    ['ato da linha da tabela', { p: [1094, 317], tag: 'button' }],
  ],
  'lista-de-pessoas': [
    ['barra de atos da lista, sem linha marcada', { p: [41, 338], tag: 'ul', sobe: 1 }],
    ['rótulo de selecionar todos', { p: [41, 346], tag: 'label' }],
    ['caixa de marcar de selecionar todos', { p: [41, 346], tag: '::before' }],
    ['ato da barra, sem linha marcada (apagado)', { p: [193, 338], tag: 'button' }],
    ['cartão da tabela de pessoas', { p: [24, 378], tag: 'div', w: 1232 }],
    ['cabeçalho da tabela de pessoas', { p: [25, 379], tag: 'th' }],
    ['célula da linha da pessoa', { p: [25, 445], tag: 'td' }],
    ['caixa de marcar da linha', { p: [49, 479], tag: '::before' }],
    ['foto da linha (56)', { p: [77, 459], tag: 'img' }],
    ['nome na linha', { p: [141, 457], tag: 'a' }],
    ['linha de apoio da pessoa', { p: [141, 481], tag: 'span' }],
  ],
  'lista-com-selecao': [
    ['barra de atos da lista, com linha marcada', { p: [41, 338], tag: 'ul', sobe: 1 }],
    ['ato da barra, com linha marcada (na cor de ação)', { p: [210, 344], tag: 'span' }],
    ['ato da barra que segue apagado', { p: [309, 338], tag: 'button' }],
    ['caixa de marcar da linha marcada', { p: [49, 479], tag: '::before' }],
  ],
};

const FORA = new Set(['0px', 'none', 'normal', 'auto', 'rgba(0, 0, 0, 0)']);
const lados = ['top', 'right', 'bottom', 'left'];
// as mesmas categorias que o teste de estilo confere
function categorias(st) {
  const out = [];
  const add = (c, v) => { if (v !== undefined && v !== null && v !== '') out.push([c, v]); };
  add('cor', st['color']); add('cor', st['background-color']);
  add('fonte', st['font-family']); add('tamanho', st['font-size']); add('peso', st['font-weight']); add('entrelinha', st['line-height']);
  for (const l of ['top', 'bottom', 'left']) if (st[`border-${l}-width`] && st[`border-${l}-width`] !== '0px' && st[`border-${l}-style`] !== 'none') add('borda', `${st[`border-${l}-width`]} ${st[`border-${l}-style`]} ${st[`border-${l}-color`]}`);
  add('raio', st['border-top-left-radius']); add('raio', st['border-bottom-left-radius']);
  add('sombra', st['box-shadow']);
  if (st['transition']) for (const t of st['transition'].split(/,\s*(?=[a-z-]*\s*[\d.]+m?s)/)) add('transicao', t.trim());
  for (const l of lados) { add('espaco', st[`padding-${l}`]); add('espaco', st[`margin-${l}`]); }
  add('espaco', st['row-gap']); add('espaco', st['column-gap']);
  return out;
}

function acharNo(base, regra) {
  let alvo = null;
  for (const e of base) {
    if (regra.tag && e.tag !== regra.tag) continue;
    if (regra.t && !regra.t.test(e.texto)) continue;
    if (regra.a && !regra.a.test(e.aria)) continue;
    if (regra.p && (e.x !== regra.p[0] || e.y !== regra.p[1])) continue;
    if (regra.w && e.w !== regra.w) continue;
    if (regra.h && e.h !== regra.h) continue;
    alvo = e; break;
  }
  if (!alvo) return null;
  const idx = new Map(base.map((e) => [e.id, e]));
  for (let k = 0; k < (regra.sobe || 0) && alvo && alvo.pai !== null; k++) alvo = idx.get(alvo.pai);
  return alvo;
}

const relatorio = [];
for (const arq of fs.readdirSync(bruta).filter((f) => f.endsWith('.json')).sort()) {
  const pagina = arq.replace('.json', '');
  const d = JSON.parse(fs.readFileSync(path.join(bruta, arq), 'utf8'));
  const estadosDe = (id) => Object.fromEntries(Object.entries(d.estados).map(([k, v]) => [k, (v.find((x) => x.id === id) || {}).dif]).filter(([, v]) => v && Object.keys(v).length));
  const nomeDe = new Map();
  const lugares = [];
  let achados = 0;
  for (const [lugar, regra] of LUGARES[pagina] || []) {
    const e = acharNo(d.base, regra);
    if (!e) { lugares.push({ lugar, achado: false }); continue; }
    achados++;
    nomeDe.set(e.id, lugar);
    const estilo = Object.fromEntries(Object.entries(e.st).filter(([, v]) => !FORA.has(v)));
    lugares.push({ lugar, achado: true, tag: e.tag, caixa: { x: e.x, y: e.y, l: e.w, a: e.h }, estilo, estados: estadosDe(e.id) });
  }
  // índice: cada valor de estilo que aparece na página → primeiro lugar nomeado, ou o elemento pela caixa
  const indice = {};
  const anotar = (cat, valor, onde) => { indice[cat] ||= {}; if (!indice[cat][valor] || (nomeDe.size && !indice[cat][valor].startsWith('«') && onde.startsWith('«'))) indice[cat][valor] = onde; };
  for (const e of d.base) {
    const onde = nomeDe.has(e.id) ? `«${nomeDe.get(e.id)}»` : `${e.tag} em (${e.x}, ${e.y}) ${e.w}×${e.h}`;
    for (const [c, v] of categorias(e.st)) anotar(c, v, onde);
    for (const [k, v] of Object.entries(d.estados)) {
      const x = v.find((z) => z.id === e.id);
      if (x) for (const [c, val] of categorias({ ...e.st, ...x.dif })) anotar(c, val, `${onde} (${k === 'hover' ? 'ao passar o mouse' : k === 'hover+active' ? 'ao clicar' : 'com foco'})`);
    }
  }
  const COPIA_SECOES = { 'secao-com-itens': 'perfil-experiencia', 'perfil-alto': 'perfil-secoes', 'lista-de-listas': 'sn-listas', 'lista-de-pessoas': 'sn-lista-de-pessoas', 'lista-com-selecao': 'sn-lista-com-selecao' };
  const COPIA_AJUSTES = { 'ajustes-lista-a': 'account', 'ajustes-lista-b': 'privacy', 'ajustes-interruptor-ligado': 'autoplay-videos', 'ajustes-interruptor-desligado': 'signal-recruiter-for-job-alerts', 'ajustes-escolha-a': 'dark-mode', 'ajustes-escolha-b': 'show-profile-photos', 'ajustes-caixa-de-escolha': 'language' };
  const copia = COPIA_SECOES[pagina] ? `trigésimo quarto acréscimo: paginas-secoes-e-listas/${COPIA_SECOES[pagina]}.html (cópia local do gerente, fora do repositório), aberta no navegador sem janela em 25/11/2026, janela 1280×900` : COPIA_AJUSTES[pagina] ? `vigésima quarta medida: paginas-ajustes/${COPIA_AJUSTES[pagina]}.html (cópia local do gerente, fora do repositório), aberta no navegador sem janela em 25/11/2026, janela 1280×900` : `paginas/${pagina}.html (cópia local do gerente, fora do repositório)`;
  fs.writeFileSync(path.join(saida, `${pagina}.json`), JSON.stringify({ pagina, copia, lugares, indice }, null, 1));
  relatorio.push(`${pagina}: ${achados} de ${(LUGARES[pagina] || []).length} lugares achados; ${Object.values(indice).reduce((s, x) => s + Object.keys(x).length, 0)} valores no índice`);
}

// ícones: o desenho vetorial, pelo id, tirado das cópias (sem texto de página)
const ICONES_QUERO = ['people-two-fill-medium', 'person-outline-medium', 'newspaper-outline-medium', 'eye-outline-medium', 'eye-slash-outline-medium',
  'clock-outline-small', 'shield-check-outline-medium', 'arrow-right-outline-small', 'person-plus-outline-small', 'lock-outline-medium', 'bell-fill-medium', 'sales-navigator-medium',
  'plus-outline-medium', 'pencil-outline-medium', 'pencil-outline-small', 'arrow-left-outline-medium'];
const icones = {};
for (const f of fs.readdirSync(copias).filter((x) => x.endsWith('.html')).sort()) {
  const t = fs.readFileSync(path.join(copias, f), 'utf8');
  for (const id of ICONES_QUERO) {
    if (icones[id]) continue;
    const m = new RegExp(`<svg[^>]*id="${id}"[^>]*>([\\s\\S]*?)</svg>`).exec(t);
    if (!m) continue;
    const abre = m[0].slice(0, m[0].indexOf('>') + 1);
    const vb = /viewBox="([^"]+)"/.exec(abre);
    const fill = /\sfill="([^"]+)"/.exec(abre);
    icones[id] = { viewBox: vb ? vb[1] : '0 0 24 24', fill: fill ? fill[1] : null, corpo: m[1].replace(/\s(class|data-[a-z-]+)="[^"]*"/g, ''), pagina: f.replace('.html', '') };
  }
}
const iconesAntes = fs.existsSync(path.join(saida, 'icones.json')) ? JSON.parse(fs.readFileSync(path.join(saida, 'icones.json'), 'utf8')) : {};
// o que já estava medido fica como estava (a página de onde saiu e a ordem também); só entra o ícone novo
const iconesJuntos = { ...iconesAntes };
for (const [id, v] of Object.entries(icones)) if (!iconesJuntos[id]) iconesJuntos[id] = v;
fs.writeFileSync(path.join(saida, 'icones.json'), JSON.stringify(iconesJuntos, null, 1));
relatorio.push(`ícones: ${Object.keys(icones).length} de ${ICONES_QUERO.length} achados nas cópias (${ICONES_QUERO.filter((x) => !icones[x]).join(', ') || 'todos'} ${ICONES_QUERO.filter((x) => !icones[x]).length ? 'faltaram' : ''})`);
console.log(relatorio.join('\n'));
