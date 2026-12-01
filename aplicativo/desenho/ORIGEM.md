# Origem de cada valor visual da tela (versão 2)

> GERADO por `node testes/gerar-origem.mjs` a partir das medidas das dez páginas de referência; a casa dos valores é `desenho/origem.json`. Não editar à mão.
> Regra do operador (D76): cópia o mais fiel possível do desenho do LinkedIn, formas de botão e o resto; a montagem também é copiada, página por página. As páginas de referência são cópias locais na caixa do gerente e não entram no repositório; aqui só entram as medidas, sem nenhum texto.

**Contagem:** 139 valores (97 de estilo, 16 medidas de caixa e posição, 26 ícones); **139 de 139 com origem medida** numa página de referência. Os 0 sem medida própria estão marcados IMPOSTA PELO NAVEGADOR ou SUPOSTO, com o porquê.

**Valores usados na tela sem origem nem exceção:** nenhum.
**Números da folha de estilo sem medida:** nenhum.

## Qual página cada área copia

| área | página de referência | o que se copiou |
|---|---|---|
| barra do topo | barra global (todas as páginas; medida em minha-rede) | altura 52, marca 34, busca 280×34 redonda, itens 80×52 com ícone 24 e rótulo 12px, traço preto de 2px no escolhido, selo vermelho, divisa e item largo à direita |
| Fila do dia | convites-recebidos e convites-enviados | cabeçalho «Gerenciar convites» 18px com engrenagem, abas verdes, faixa de pílulas, linha de convite (foto 72, linha 12px, frase 16px com nome em negrito, «Ignorar» e «Aceitar» à direita), caixa da nota do convite enviado |
| Campanhas | minha-rede (coluna de gerenciar) e busca-pessoas (lista de pessoas) | coluna 312 «Gerenciar…» com itens 48, cartão das abas, cabeça de lista 16px com «Exibir tudo»; a lista de pessoas como resultado de busca (foto 48, nome 16/600, grau, cargo, local, linha 12px) com a caixa de seleção |
| Contatos | conexoes | cartão 792 com «N conexões» 18px, «Classificar por», campo «Pesquisar nome», linha 8×24 com foto 72, nome 16/600, cargo, linha cinza e botão de contorno 14px |
| Conversas | mensagens | cartão 782 + coluna 322, cabeça «Mensagens» com campo azul-claro, pílulas verdes, lista 312 com item escolhido (fundo azul-claro e faixa verde de 4px), conversa com grupos (nome, hora 12px, balões com recuo de 56) e a caixa de escrever bege |
| Regras | configuracoes | coluna lateral branca 240 com título 30px e itens 64 (escolhido verde com barra de 4px), cartões 720 com borda, título 20px, linhas 16px com valor cinza à direita |
| modal de confirmação | modal-confirmacao (vigésima terceira medida: o modal de verdade «Retirar convite», janela 564×507) | fundo escuro atrás, caixa branca de 320 com raio 8 e sombra, cabeçalho de 50 com título 20/25 peso 600 e linha de baixo, botão de fechar 32×32 a 12 do topo e da direita, texto 12/15, «Cancelar» de contorno e o ato preenchido à direita, 8 entre eles; NÃO medido (dito em modal-confirmacao.json, «nao_medido»): a posição em janela grande, o recuo do corpo e da linha dos botões fora da direita, o efeito ao passar o mouse |
| Registro e Avisos | notificacoes | três colunas 216 / 552 / 312, cartão das pílulas, linhas 16×12×16×24 com foto 48, texto 14/20, hora 12px, «Via…» 12px, item «Gerenciar notificações» com flecha |

## Papéis (a casa única das regras: `desenho/regras.json`, gerada em `ui/regras.css` por `testes/gerar-regras.mjs`)

**139 de 139 papéis com origem medida.** A folha de estilo e o programa da tela só usam estes papéis (var(--…)); o conferente das regras (testes/conferir-regras.mjs) barra valor escrito fora daqui.

| papel (variável) | valor | quando se usa | de onde saiu (página · lugar) |
|---|---|---|---|
| `--fonte-sistema` | `system-ui, -apple-system, "system-ui", "Segoe UI", Roboto, Ubuntu, Oxygen, Cantarell, "Fira Sans", "Droid Sans", "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"` | a família de letra de toda a tela | minha-rede · «barra global» |
| `--letra-titulo-pagina` | `30px / 37.5px / 600` | título da página (a coluna de Regras) | configuracoes · «título «Configurações» (30px)» |
| `--letra-titulo-secao` | `20px / 25px / 600` | título de seção, de cartão de ajustes e de modal | configuracoes · «título do cartão (20px)» |
| `--letra-titulo-cartao` | `18px / 22.5px / 400` | título do cartão de uma área (Fila do dia, Contatos) | convites-recebidos · «título «Gerenciar convites» (18px)» |
| `--letra-titulo-lista` | `16px / 20px / 600` | título de lista e de cartão pequeno | minha-rede · «título do cartão de gerenciar» |
| `--letra-titulo-ajuste` | `16px / 20px / 600` | título da página de um ajuste só | ajustes-interruptor-ligado · «título da página do ajuste» |
| `--letra-corpo` | `16px / 20px / 400` | texto de leitura: frases, linhas, valores, campos | ajustes-lista-a · «rótulo da linha que abre» |
| `--letra-corpo-forte` | `16px / 20px / 600` | nome em negrito, botão, aba, item de navegação | convites-recebidos · «rótulo da aba escolhida» |
| `--letra-corpo-conversa` | `16px / 24px / 400` | nome e linha da lista de conversas | mensagens · «cartão das mensagens» |
| `--letra-titulo-conversa` | `16px / 24px / 600` | título da caixa de conversas | mensagens · «título «Mensagens»» |
| `--letra-apoio` | `14px / 17.5px / 400` | texto de apoio: linha de cima, dica, explicação curta, hora, palavra do estado | ajustes-interruptor-ligado · «frase da página do ajuste» |
| `--letra-apoio-forte` | `14px / 17.5px / 600` | rótulo de campo, pílula de filtro, botão pequeno | convites-recebidos · «pílula escolhida» |
| `--letra-numero` | `20px / 25px / 600` | número de destaque | inicio · «título do cartão da direita (20px)» |
| `--letra-selo` | `12px / 15px / 600` | SÓ o número do selo vermelho | minha-rede · «selo vermelho do item da barra» |
| `--letra-iniciais-72` | `20px / 25px / 600` | as iniciais na foto de 72 | inicio · «título do cartão da direita (20px)» |
| `--letra-iniciais-48` | `16px / 20px / 600` | as iniciais na foto de 56 e de 48 | minha-rede · «título do cartão de gerenciar» |
| `--letra-iniciais-40` | `14px / 17.5px / 600` | as iniciais na foto de 40 | convites-recebidos · «pílula escolhida» |
| `--letra-linha-do-item` | `14px / 21px / 400` | segunda linha e linha de apoio de um item de lista com imagem (o cargo, a empresa, o período) | secao-com-itens · «segunda linha do item» |
| `--cor-texto` | `rgba(0, 0, 0, 0.9)` | texto de leitura | minha-rede · «barra global» |
| `--cor-texto-medio` | `rgba(0, 0, 0, 0.75)` | rótulo de linha, ícone, título de cartão de ajustes | ajustes-lista-a · «título do grupo de ajustes (20px)» |
| `--cor-texto-apoio` | `rgba(0, 0, 0, 0.6)` | texto de apoio e valor à direita da linha | ajustes-lista-a · «valor da linha (o estado de agora)» |
| `--cor-texto-apagado` | `rgba(0, 0, 0, 0.3)` | texto de controle sem poder mexer | mensagens · «botão «Enviar» desligado» |
| `--cor-texto-via` | `rgb(102, 102, 102)` | a linha «via» da notificação | notificacoes · «linha «Via Premium» (12px)» |
| `--cor-sobre-acao` | `rgb(255, 255, 255)` | texto sobre o fundo de ação e sobre o selo | convites-recebidos · «faixa das pílulas» |
| `--cor-sobre-acao-clique` | `rgba(255, 255, 255, 0.6)` | texto sobre o fundo de ação, ao clicar | convites-recebidos · «pílula escolhida» (ao clicar) |
| `--cor-acao` | `rgb(10, 102, 194)` | ação: botão principal, contorno, link | convites-recebidos · «botão «Aceitar»» |
| `--cor-acao-sobre` | `rgb(0, 65, 130)` | ação ao passar o mouse | convites-recebidos · «botão «Aceitar»» (ao passar o mouse) |
| `--cor-acao-fundo-sobre` | `rgba(55, 143, 233, 0.1)` | fundo do botão de contorno ao passar o mouse | convites-recebidos · «botão «Aceitar»» (ao passar o mouse) |
| `--cor-acao-fundo-clique` | `rgba(55, 143, 233, 0.2)` | fundo do botão de contorno ao clicar | convites-recebidos · «botão «Aceitar»» (ao clicar) |
| `--cor-escolhido` | `rgb(1, 117, 79)` | aba, pílula e item escolhidos | minha-rede · «aba escolhida» |
| `--cor-escolhido-sobre` | `rgb(0, 76, 51)` | escolhido ao passar o mouse | convites-recebidos · «aba escolhida «Recebidos»» (ao passar o mouse) |
| `--cor-escolhido-clique` | `rgb(1, 55, 38)` | escolhido ao clicar | minha-rede · «aba escolhida» (ao clicar) |
| `--cor-ligado` | `rgb(5, 118, 66)` | trilho do interruptor ligado | ajustes-interruptor-ligado · «trilho do interruptor ligado» |
| `--cor-interruptor-desligado` | `rgba(0, 0, 0, 0.75)` | contorno do trilho e botão redondo do interruptor desligado | ajustes-interruptor-desligado · «botão redondo do interruptor desligado» |
| `--cor-erro` | `rgb(203, 17, 45)` | erro e selo | minha-rede · «selo vermelho do item da barra» |
| `--cor-fundo-pagina` | `rgb(244, 242, 238)` | fundo da página | ajustes-lista-a (não minha-rede) · div em (256, 52) 1008×1447 |
| `--cor-fundo-cartao` | `rgb(255, 255, 255)` | fundo do cartão e da barra | minha-rede · «selo vermelho do item da barra» |
| `--cor-fundo-escolhido` | `rgb(237, 243, 248)` | fundo da linha escolhida e do campo de busca de conversas | mensagens · «campo «Pesquisar mensagens»» |
| `--cor-fundo-sobre` | `rgba(140, 140, 140, 0.1)` | fundo ao passar o mouse | minha-rede · «campo de busca global» (ao passar o mouse) |
| `--cor-fundo-clique` | `rgba(140, 140, 140, 0.2)` | fundo ao clicar; fundo de controle sem poder mexer | minha-rede · «campo de busca global» (ao clicar) |
| `--cor-fundo-sobre-pilula` | `rgba(140, 140, 140, 0.3)` | fundo da pílula ao passar o mouse | convites-recebidos · «pílula» (ao passar o mouse) |
| `--cor-fundo-clique-pilula` | `rgba(140, 140, 140, 0.4)` | fundo da pílula ao clicar | convites-recebidos · «pílula» (ao clicar) |
| `--cor-fundo-sobre-conversa` | `rgba(0, 0, 0, 0.08)` | fundo da linha da lista de conversas ao passar o mouse | mensagens · div em (76, 172) 312×92 (ao passar o mouse) |
| `--cor-fundo-atras-do-modal` | `rgba(0, 0, 0, 0.75)` | fundo atrás do modal | modal-confirmacao · «fundo atrás do modal (::backdrop)» |
| `--cor-transparente` | `rgba(255, 255, 255, 0)` | sem fundo | minha-rede · «campo de busca global» |
| `--cor-separador` | `rgba(140, 140, 140, 0.2)` | separador, borda do cartão | ajustes-lista-a · span em (76, 0) 255×32 (ao clicar) |
| `--espaco-1` | `4px` | passo 1 da escala de 4 em 4: vão entre ícone e texto, entre rótulo e campo | convites-recebidos · «linha do título» |
| `--espaco-2` | `8px` | passo 2: vão entre botões e entre cartões | convites-recebidos · «linha do título» |
| `--espaco-3` | `12px` | passo 3 | convites-recebidos · «folga do cabeçalho» |
| `--espaco-4` | `16px` | passo 4: folga da linha de lista | ajustes-lista-a · «folga da linha que abre» |
| `--espaco-5` | `20px` | passo 5 | configuracoes · «item escolhido» |
| `--espaco-6` | `24px` | passo 6: folga lateral do cartão | ajustes-lista-a · «título do grupo de ajustes (20px)» |
| `--espaco-8` | `32px` | passo 8: entre a frase e o controle | ajustes-interruptor-ligado · «frase da página do ajuste» |
| `--espaco-fio` | `1px` | folga de 1px (cabeça da conversa, alto da coluna de Regras) | mensagens · «campo «Pesquisar mensagens»» |
| `--espaco-meio-passo` | `6px` | alto do item da barra | minha-rede · lupa 16×16 em (82, 18); campo em (66, 9): 82−66 = 16; 18−9 = 9 |
| `--espaco-rodape-conversa` | `10px` | folga do rodapé da conversa | mensagens · «rodapé» |
| `--espaco-foto-na-lista-de-conversas` | `18px` | alto da foto na lista de conversas | mensagens · item em y 172; foto 56 em y 190 |
| `--espaco-recuo-busca-de-conversas` | `28px` | recuo à direita no campo de busca de conversas | mensagens · «campo «Pesquisar mensagens»» |
| `--espaco-recuo-icone-no-campo` | `40px` | recuo do texto depois da lupa | minha-rede · «campo de busca global» |
| `--espaco-recuo-fechar-modal` | `48px` | recuo do título do modal até o botão de fechar | modal-confirmacao · «cabeçalho do modal (header)» |
| `--espaco-recuo-balao` | `56px` | recuo do balão da conversa | mensagens · «balão de texto» |
| `--tamanho-pagina` | `1128px` | largura da página | busca-pessoas (não minha-rede) · «faixa dos filtros» (1128×56) |
| `--tamanho-coluna-esquerda` | `216px` | coluna da esquerda | notificacoes · «coluna 216» (216×988) |
| `--tamanho-coluna-direita` | `312px` | coluna da direita e lista de conversas | minha-rede · «cartão da coluna de gerenciar» (312×389) |
| `--tamanho-coluna-direita-conversas` | `322px` | coluna da direita das conversas | mensagens · «cartão da direita» (322×157) |
| `--tamanho-coluna-meio` | `552px` | coluna do meio | notificacoes · «cartão das pílulas» (552×56) |
| `--tamanho-coluna-larga-conversas` | `782px` | coluna larga das conversas | mensagens · «cartão das mensagens» (782×824) |
| `--tamanho-coluna-larga` | `792px` | coluna larga dos contatos | conexoes · «cartão da lista de conexões» (792×1005) |
| `--tamanho-coluna-ajustes` | `240px` | coluna lateral de Regras | configuracoes · «coluna lateral 240» (240×848) |
| `--tamanho-cartao-ajustes` | `720px` | cartão de ajustes | configuracoes · «cartão 720» (720×221) |
| `--tamanho-modal` | `320px` | largura do modal | modal-confirmacao · «caixa do modal (dialog)» (320×507) |
| `--tamanho-barra` | `52px` | altura da barra do topo | minha-rede · «barra global» (1280×52) |
| `--tamanho-marca` | `34px` | marca e altura do campo de busca | minha-rede · «campo de busca global» (280×34) |
| `--tamanho-busca` | `280px` | campo de busca do topo | minha-rede · «campo de busca global» (280×34) |
| `--tamanho-busca-de-conversas` | `214px` | campo de busca de conversas | mensagens · «campo «Pesquisar mensagens»» (214×32) |
| `--tamanho-item-da-barra` | `80px` | item da barra | minha-rede · «item da barra, parado (botão)» (80×52) |
| `--tamanho-item-da-barra-largo` | `96px` | item largo da barra | minha-rede · «item largo da barra («Para negócios»)» (96×52) |
| `--tamanho-campo-curto` | `204px` | campo curto numa linha de ajuste | conexoes (não configuracoes) · «campo «Pesquisar nome»» (204×32) |
| `--tamanho-resultados-da-busca` | `552px` | lista que abre embaixo da busca | inicio (não minha-rede) · «cartão 552» (552×116) |
| `--tamanho-controle` | `32px` | altura mínima de botão e de campo; botão de ícone | conexoes · «campo «Pesquisar nome»» (204×32) |
| `--tamanho-controle-grande` | `40px` | botão de ícone grande; foto de 40 | mensagens · «botão de ícone 40» (40×40) |
| `--tamanho-linha` | `48px` | altura mínima de linha e de aba | minha-rede · «item da coluna de gerenciar» (312×48) |
| `--tamanho-linha-alta` | `64px` | linha alta (cabeça de lista, item da coluna de Regras) | configuracoes · «item escolhido» (240×64) |
| `--tamanho-cabeca-da-conversa` | `44px` | cabeça da conversa | minha-rede (não mensagens) · selo 16×16 em (402, 4); item em (358, 0): 402−358 = 44 |
| `--tamanho-cabeca-do-modal` | `50px` | cabeça do modal | modal-confirmacao · «cabeçalho do modal (header)» (320×50) |
| `--tamanho-area-de-texto` | `64px` | altura mínima da caixa de texto | configuracoes · «item escolhido» (240×64) |
| `--tamanho-icone` | `24px` | ícone | minha-rede · «ícone do item da barra» (24×24) |
| `--tamanho-icone-pequeno` | `16px` | ícone pequeno, seta da linha que abre | ajustes-lista-a · «seta da linha que abre» (16×16) |
| `--tamanho-selo` | `16px` | selo | minha-rede · «rótulo do item da barra, parado» (30×16) |
| `--tamanho-foto-72` | `72px` | foto de 72 | convites-recebidos · «foto 72» (72×72) |
| `--tamanho-foto-56` | `56px` | foto de 56 | convites-recebidos · «faixa das pílulas» (792×56) |
| `--tamanho-foto-48` | `48px` | foto de 48 | busca-pessoas · «foto 48 do resultado» (48×48) |
| `--tamanho-traco` | `2px` | traço do escolhido | minha-rede · aba escolhida «Amplie sua rede», ::after (153,766×2, absolute, bottom 0px, left 0px) |
| `--tamanho-barra-do-escolhido` | `4px` | barra à esquerda do item escolhido | configuracoes · item escolhido «Preferências da conta», ::after (4×64, absolute, bottom 0px, left 0px) |
| `--tamanho-fio` | `1px` | divisa | minha-rede · «divisa vertical da barra» (1×52) |
| `--tamanho-trilho-largura` | `48px` | trilho do interruptor | ajustes-interruptor-ligado · «trilho do interruptor ligado» (48×32) |
| `--tamanho-trilho-altura` | `32px` | trilho do interruptor | ajustes-interruptor-ligado · «linha do interruptor» (676×32) |
| `--tamanho-botao-redondo` | `24px` | botão redondo do interruptor | ajustes-interruptor-ligado · «botão redondo do interruptor ligado» (24×24) |
| `--tamanho-folga-do-botao-redondo` | `4px` | do botão redondo até a borda do trilho | ajustes-interruptor-ligado · «botão redondo do interruptor ligado» (top) |
| `--tamanho-curso-do-botao-redondo` | `20px` | onde o botão redondo fica com o interruptor ligado | ajustes-interruptor-ligado · «título da página do ajuste» (264×20) |
| `--tamanho-lupa-esquerda` | `16px` | lupa dentro do campo de busca | minha-rede · «rótulo do item da barra, parado» (30×16) |
| `--tamanho-lupa-alto` | `9px` | lupa dentro do campo de busca | minha-rede · lupa 16×16 em (82, 18); campo em (66, 9): 82−66 = 16; 18−9 = 9 |
| `--tamanho-lupa-conversas-esquerda` | `9px` | lupa dentro do campo de busca de conversas | mensagens · lupa em (204, 92); campo em (195, 84); faixa da cabeça em y 76: 204−195 = 9; 92−76 = 16 |
| `--tamanho-lupa-conversas-alto` | `16px` | lupa dentro do campo de busca de conversas | mensagens · «lupa do campo» (16×16) |
| `--tamanho-selo-esquerda` | `44px` | selo sobre o ícone do item da barra | minha-rede · selo 16×16 em (402, 4); item em (358, 0): 402−358 = 44 |
| `--tamanho-selo-alto` | `4px` | selo sobre o ícone do item da barra | minha-rede · selo 16×16 em (402, 4); item em (358, 0): 402−358 = 44 |
| `--tamanho-fechar-modal` | `12px` | botão de fechar do modal, do alto e da direita | modal-confirmacao · «botão de fechar «Fechar»» (top) |
| `--tamanho-abaixo-da-busca` | `34px` | a lista da busca abre embaixo do campo | minha-rede · «campo de busca global» (280×34) |
| `--tamanho-palavra-ate-o-trilho` | `8px` | da palavra do estado até o trilho do interruptor | ajustes-interruptor-ligado · «rótulo de voltar» (a mesma medida, como espaço) |
| `--tamanho-botao-icone-48` | `48px` | botão de ícone no alto de uma seção e no item (acrescentar, editar): 48 de lado, ícone de 24 com folga de 12 | secao-com-itens · «cabeçalho da seção (título de um lado, atos do outro)» (744×48) |
| `--raio-cartao` | `8px` | cartão, modal, nota | ajustes-lista-a · «cartão do grupo de ajustes» |
| `--raio-campo` | `4px` | campo, botão discreto | conexoes · «campo «Pesquisar nome»» |
| `--raio-botao` | `24px` | botão principal e de contorno | convites-recebidos · «botão «Aceitar»» |
| `--raio-pilula` | `16px` | pílula de filtro | convites-recebidos · «pílula escolhida» |
| `--raio-trilho` | `16px` | trilho e botão redondo do interruptor | ajustes-interruptor-ligado · «trilho do interruptor ligado» |
| `--raio-selo` | `12px` | selo e número do item | minha-rede · «selo vermelho do item da barra» |
| `--raio-pilula-de-conversas` | `19.9px` | pílula das conversas | mensagens · «pílula «Vagas»» |
| `--raio-redondo` | `999px` | campo de busca, botão de ícone, foto | minha-rede · «campo de busca global» |
| `--sombra-cartao` | `rgba(140, 140, 140, 0.2) 0px 0px 0px 1px` | contorno do cartão | minha-rede · «cartão da coluna de gerenciar» |
| `--sombra-lista-que-abre` | `rgba(140, 140, 140, 0.2) 0px 0px 0px 1px, rgba(0, 0, 0, 0.3) 0px 4px 4px 0px` | lista que abre embaixo da busca | mensagens (não minha-rede) · «menu flutuante (sombra)» |
| `--sombra-modal` | `rgba(140, 140, 140, 0.2) 0px 0px 1px 0px, rgba(0, 0, 0, 0.3) 0px 4px 12px 0px` | modal | modal-confirmacao · «caixa do modal (dialog)» |
| `--sombra-contorno-acao` | `rgb(10, 102, 194) 0px 0px 0px 1px inset` | botão de contorno parado | convites-recebidos · «botão «Aceitar»» |
| `--sombra-contorno-acao-sobre` | `rgb(0, 65, 130) 0px 0px 0px 2px inset` | botão de contorno ao passar o mouse | convites-recebidos · «botão «Aceitar»» (ao passar o mouse) |
| `--sombra-contorno-acao-clique` | `rgb(0, 65, 130) 0px 0px 0px 1px inset` | botão de contorno ao clicar | convites-recebidos · «botão «Aceitar»» (ao clicar) |
| `--sombra-contorno-pilula` | `rgba(0, 0, 0, 0.3) 0px 0px 0px 1px inset` | pílula parada | convites-recebidos · «pílula» |
| `--sombra-contorno-pilula-sobre` | `rgba(0, 0, 0, 0.45) 0px 0px 0px 2px inset` | pílula ao passar o mouse | convites-recebidos · «pílula» (ao passar o mouse) |
| `--sombra-contorno-pilula-clique` | `rgba(0, 0, 0, 0.45) 0px 0px 0px 1px inset` | pílula ao clicar | convites-recebidos · «pílula» (ao clicar) |
| `--sombra-contorno-escolhido-sobre` | `rgb(0, 76, 51) 0px 0px 0px 1px inset` | pílula escolhida ao passar o mouse | convites-recebidos · «pílula escolhida» (ao passar o mouse) |
| `--sombra-contorno-campo-sobre` | `rgba(0, 0, 0, 0.9) 0px 0px 0px 2px inset` | campo de busca de conversas ao passar o mouse | mensagens · «campo «Pesquisar mensagens»» (ao passar o mouse) |
| `--sombra-barra-do-escolhido` | `rgb(1, 117, 79) 4px 0px 0px 0px inset` | linha escolhida da lista de conversas | mensagens · div em (76, 172) 312×92 |
| `--sombra-trilho-desligado` | `rgba(0, 0, 0, 0.75) 0px 0px 0px 1px inset` | contorno do trilho do interruptor desligado | ajustes-interruptor-desligado · «trilho do interruptor desligado» |
| `--sombra-anel-da-opcao` | `rgba(0, 0, 0, 0.6) 0px 0px 0px 1px inset` | anel da opção do grupo de escolha | ajustes-escolha-a · «anel da opção» |
| `--transicao-padrao` | `0.216s cubic-bezier(0.34, 0, 0.21, 1)` | fundo, cor e contorno de botão, aba, item | minha-rede · «botão contorno «Resolver agora»» (box-shadow 0.216s cubic-bezier(0.34, 0, 0.21, 1)) |
| `--transicao-icone` | `0.167s cubic-bezier(0.4, 0, 0.2, 1)` | botão de ícone e pílula das conversas | mensagens · «menu flutuante (sombra)» |
| `--transicao-rapida` | `0.084s cubic-bezier(0.34, 0, 0.21, 1)` | interruptor e campo de busca de conversas | ajustes-interruptor-ligado · «trilho do interruptor ligado» |
| `--borda-separador` | `1px solid rgba(140, 140, 140, 0.2)` | separador entre linhas, borda do cartão de ajustes | ajustes-lista-a · «separador entre linhas» |
| `--borda-campo` | `1px solid rgba(0, 0, 0, 0.75)` | campo e caixa de escolha | conexoes · «campo «Pesquisar nome»» |
| `--borda-campo-apagado` | `1px solid rgba(0, 0, 0, 0.3)` | campo sem poder mexer; campo de busca do topo | minha-rede · «campo de busca global» |
| `--imagem-seta-da-escolha` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill=%22rgba(0,0,0,0.9)%22 d=%22M14.242 6.566 8 11.994 1.758 6.566l.984-1.132L8 10.004l5.258-4.57z%22%3E%3C/path%3E%3C/svg%3E")` | a seta para baixo da caixa de escolha | ícone chevron-down-outline-small (medidas/linkedin-icones.json) na cor do papel --cor-texto |

## Componentes (o catálogo fechado: `desenho/regras.json`, «componentes»; cada um montado por uma função só em `ui/app.js`)

| componente | função | estados | quando se usa | de onde saiu |
|---|---|---|---|---|
| botao-principal | `botao('principal' \| 'principal-pequeno', …)` | parado: fundo de ação, texto branco, ao passar o mouse: fundo de ação escuro, ao clicar: texto branco 60%, com foco: contorno do navegador, sem poder mexer: fundo e texto apagados ([msg] «Enviar» sem texto) | o ato principal do lugar: um só por cartão ou modal | convites-recebidos · «Aceitar»; mensagens · «Enviar» desligado |
| botao-contorno | `botao('contorno' \| 'contorno-pequeno', …)` | parado: contorno e texto de ação, ao passar o mouse: contorno de 2px, fundo de ação claro, ao clicar: contorno de 1px, fundo de ação mais claro, com foco: contorno do navegador, sem poder mexer: fundo e texto apagados | os outros atos do lugar, ao lado do principal ou sozinhos | convites-recebidos · botão de contorno; minha-rede · «Resolver agora» |
| botao-discreto | `botao('discreto' \| 'discreto-pequeno', …)` | parado: texto na cor de ação, peso 600 (forma de link), ao passar o mouse: fundo cinza claro, cor de ação escura, ao clicar: fundo cinza, com foco: contorno do navegador | ato de menos peso numa linha ou cartão (editar, apagar, subir, descer), junto de outros botões | convites-recebidos · «Ignorar» (folga, raio, fundo ao passar o mouse e ao clicar); ajustes-interruptor-desligado · «link no texto» (a cor parada) |
| botao-icone | `botaoIcone(…)` | parado: só o ícone, cor média, ao passar o mouse: fundo cinza claro, ao clicar: fundo cinza, com foco: contorno do navegador | ato que o ícone diz sozinho (fechar, engrenagem de ajustes), sempre com nome para o leitor de tela | mensagens · «Ver mais opções» |
| link | `link(…)` | parado: texto na cor de ação, peso 600, ao passar o mouse: sublinhado, com foco: contorno do navegador | texto curto que leva a mais detalhe (saber mais); hoje só na folha de amostras | ajustes-interruptor-desligado · «link de saber mais» |
| interruptor | `interruptor({ ligado, palavra, rotulo, aoMudar, disabled, attrs })` | parado desligado: trilho com contorno, botão redondo escuro à esquerda, parado ligado: trilho verde, botão redondo branco à direita, com foco: contorno do navegador, ao passar o mouse e ao clicar: não medido nas cópias (a tela não muda nada), sem poder mexer: não medido nas cópias (a tela usa o fundo e a cor do botão desligado) | todo estado de dois valores (ligado e desligado, vale e não vale, sozinha e só quando você manda): o toque chama a mesma função que o botão de antes, com a mesma confirmação | ajustes-interruptor-ligado · «trilho do interruptor ligado»; ajustes-interruptor-desligado · «trilho do interruptor desligado» |
| linha-que-abre | `linhaQueAbre({ rotulo, valor, ic, attrs, onclick })` | parado: rótulo, valor de agora e a seta, ao passar o mouse: fundo cinza claro (o do item da coluna de gerenciar; na lista de ajustes não medido), ao clicar: fundo cinza, com foco: contorno do navegador | toda linha, cartão ou texto que leva a outro lugar da tela | ajustes-lista-a · «linha que abre (a linha inteira é o link)», «seta da linha que abre»; minha-rede · «item da coluna de gerenciar» (ao passar o mouse) |
| aba | `aba(…)` | parado: texto médio, ao passar o mouse: fundo cinza claro, ao clicar: fundo cinza, escolhido: texto verde com traço verde embaixo, com foco: contorno do navegador | trocar de vista dentro de uma área | minha-rede · «aba escolhida»; convites-recebidos · «aba escolhida «Recebidos»» |
| pilula | `pilula(…)` | parado: contorno cinza, ao passar o mouse: fundo cinza, contorno de 2px, ao clicar: fundo cinza mais escuro, escolhido: fundo verde, texto branco, com foco: contorno do navegador | filtro de uma lista | convites-recebidos · «pílula», «pílula escolhida» |
| pilula-de-conversas | `pilulaDeConversas(…)` | parado: contorno cinza, ao passar o mouse: fundo cinza claro, ao clicar: fundo cinza, escolhido: fundo verde, texto branco | filtro da caixa de conversas | mensagens · pílulas |
| item-da-barra | `itemDaBarra(…)` | parado: ícone e rótulo em cor média, ao passar o mouse: cor do texto, escolhido: traço preto embaixo | as áreas no alto da tela | minha-rede · «item da barra, parado (botão)», «item da barra, escolhido» |
| item-da-coluna | `itemDaColuna(…)` | parado: ícone e rótulo, ao passar o mouse: fundo cinza claro, ao clicar: fundo cinza, escolhido: verde com barra de 4px à esquerda | os itens da coluna de uma área (seções de Regras, campanhas) | minha-rede · «item da coluna de gerenciar»; configuracoes · «item escolhido» |
| item-da-conversa | `itemDaConversa(…)` | parado: foto, nome, hora e trecho, ao passar o mouse: fundo cinza claro, escolhido: fundo azul-claro e barra verde de 4px | uma conversa na lista de conversas | mensagens · item da lista |
| campo | `campoTexto(…)` | parado: borda, com foco: contorno do navegador, sem poder mexer: borda e texto apagados | texto de uma linha | conexoes · «campo «Pesquisar nome»» |
| campo-de-busca | `campoDeBusca(…) (e o campo do topo, em index.html)` | parado: fundo azul-claro (conversas) ou contorno redondo (topo), ao passar o mouse: contorno de 2px (conversas) | busca | minha-rede · «campo de busca global»; mensagens · campo de busca |
| area-de-texto | `areaDeTexto(…)` | parado: borda, com foco: contorno do navegador, sem poder mexer: borda e texto apagados | texto de várias linhas | conexoes · «campo «Pesquisar nome»» (a mesma borda e o mesmo raio) |
| caixa-de-escolha | `caixaDeEscolha(…)` | parado: borda e a seta para baixo, com foco: contorno do navegador, sem poder mexer: borda e texto apagados | escolha de uma opção numa lista | ajustes-caixa-de-escolha · «caixa de escolha»; conexoes · campo |
| caixa-de-marcar | `caixaDeMarcar(…)` | parado e marcado: a caixa do navegador, com foco: contorno do navegador | marcar itens de uma lista ou dias da semana, ou um sim e não DENTRO de um formulário que se grava com um botão; o que vale na hora é interruptor | busca-pessoas · caixa de seleção |
| arquivo-escondido | `arquivoEscondido(…)` | escondido: abre pelo botão que o chama | escolher um arquivo; quem se vê é o botão de contorno que o abre | imposta pelo navegador (o campo de arquivo não tem forma na referência; a forma é a do botão que o abre) |
| cartao | `cartao(…)` | parado | o bloco de uma área | minha-rede · «cartão da coluna de gerenciar» |
| cartao-de-ajustes | `cartaoDeAjustes(…)` | parado | um grupo de ajustes em Regras | configuracoes · «cartão 720»; ajustes-lista-a · «cartão do grupo de ajustes» |
| linha-de-ajuste | `linhaDeAjuste(tag, …)` | parado | uma linha de um grupo de ajustes, com rótulo e valor ou controle | configuracoes · «linha» |
| linha-de-lista | `linhaDeLista('convite' \| 'conexao' \| 'notificacao', tag, …)` | parado | um item de lista com foto (fila, contatos, avisos, registro) | convites-recebidos · linha de convite; conexoes · linha; notificacoes · linha |
| recado | `recado(erro, …)` | parado, erro: texto vermelho | o que acabou de acontecer, no alto da área | minha-rede · cartão; a cor de erro do selo |
| estado-vazio | `vazio(texto)` | parado | lista sem nada | minha-rede · cartão (folga e cor de apoio) |
| modal | `modal(…), por confirmar() e perguntarRascunho()` | aberto: caixa branca, fundo escuro atrás | confirmar um ato que a pessoa precisa ver antes | modal-confirmacao · caixa |
| selo | `selo(…)` | parado | quantos esperam a pessoa, sobre o ícone da barra (único lugar com 12px) | minha-rede · «selo vermelho do item da barra» |
| foto | `foto(nome, tamanho)` | parado | as iniciais da pessoa no lugar da foto | mensagens · círculo de seleção (o fundo); convites-recebidos · foto 72 |
| linha-de-informacao | `linhaDeInformacao(ic, rotulo, valor, …) (e linhaInfo)` | parado: ícone, rótulo e valor, sem seta | uma linha que só mostra o estado de agora e não leva a lugar nenhum (no mesmo cartão das linhas que abrem, a falta da seta diz que não se toca) | ajustes-lista-a · «linha que abre» (a mesma montagem, sem a seta) |
| notificacao-que-abre | `notificacaoQueAbre(attrs, …)` | parado: título, de quem, o que aconteceu em parágrafos, a hora, ao passar o mouse: fundo cinza claro (o do item da coluna de gerenciar; na notificação não medido), ao clicar: fundo cinza, com foco: contorno do navegador | um aviso: a linha inteira abre o lugar onde ele se resolve | notificacoes · linha (a linha inteira da notificação é o link); minha-rede · «item da coluna de gerenciar» (ao passar o mouse) |
| item-vazio | `itemVazio(texto, criar, attrs)` | parado: a foto de 48 como sombra (fundo cinza) e o link que cria o primeiro, no lugar do primeiro item, o link: os estados do link | a lista sem nada que a pessoa cria (campanhas, pessoas da campanha, regras de texto, agendas): no lugar exato do primeiro item, no mesmo desenho, um link que cria o primeiro (a lista que a pessoa não cria, como avisos e conversas, mostra uma linha curta) | secao-com-itens · «item da lista com imagem» e «imagem do item (48)» (a forma); ajustes-interruptor-desligado · «link de saber mais» (o link); a ideia, da D134 (a sombra com o mesmo desenho e o link no lugar do item) |

## Valores de estilo

| propriedade | valor | onde se usa (primeiro elemento) | de onde saiu (página · lugar) |
|---|---|---|---|
| borda | `1px solid rgba(0, 0, 0, 0.3)` | input | minha-rede · «campo de busca global»; mensagens · «divisa entre pílulas» |
| borda | `1px solid rgba(0, 0, 0, 0.75)` | input#pesquisar-contato.campo | conexoes · «campo «Pesquisar nome»»; perfil · select em (411, 3187) 323×32 |
| borda | `1px solid rgba(140, 140, 140, 0.2)` | header.topo | minha-rede · «divisa vertical da barra»; conexoes · «divisa do cabeçalho» |
| cor | `rgb(0, 65, 130)` | button#ok-fila.bt-azul | minha-rede · «botão contorno «Resolver agora»» (ao passar o mouse); convites-recebidos · «botão «Aceitar»» (ao passar o mouse) |
| cor | `rgb(0, 76, 51)` | button.aba | minha-rede · «aba escolhida» (ao passar o mouse); convites-recebidos · «aba escolhida «Recebidos»» (ao passar o mouse) |
| cor | `rgb(1, 117, 79)` | button.aba | minha-rede · «aba escolhida»; convites-recebidos · «aba escolhida «Recebidos»» |
| cor | `rgb(1, 55, 38)` | button.aba | minha-rede · «aba escolhida» (ao clicar); convites-recebidos · «aba escolhida «Recebidos»» (ao clicar) |
| cor | `rgb(10, 102, 194)` | div#marca.marca | minha-rede · «marca da barra (34px)»; convites-recebidos · «botão «Aceitar»» |
| cor | `rgb(102, 102, 102)` | p.via | notificacoes · «linha «Via Premium» (12px)»; inicio · p em (912, 173) 35×18 |
| cor | `rgb(203, 17, 45)` | span.selo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · span em (402, 4) 16×16 |
| cor | `rgb(237, 243, 248)` | input | mensagens · «campo «Pesquisar mensagens»»; inicio · div em (317, 2045) 550×70 |
| cor | `rgb(244, 242, 238)` | html | mensagens · «círculo de seleção 28»; configuracoes · «pilha de cartões» |
| cor | `rgb(255, 255, 255)` | header.topo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · «faixa das pílulas» |
| cor | `rgb(5, 118, 66)` | papel --cor-ligado | ajustes-interruptor-ligado · «trilho do interruptor ligado» |
| cor | `rgba(0, 0, 0, 0.08)` | button.msg-item | mensagens · div em (76, 172) 312×92 (ao passar o mouse) |
| cor | `rgba(0, 0, 0, 0.3)` | button#trazer-busca-contatos.bt-contorno.p14 | mensagens · «botão «Enviar» desligado»; inicio · figure em (317, 1495) 550×550 |
| cor | `rgba(0, 0, 0, 0.6)` | p.sobre | minha-rede · «item da coluna de gerenciar»; convites-recebidos · «linha de cima (12px)» |
| cor | `rgba(0, 0, 0, 0.75)` | button.menu-item | minha-rede · «item da barra, parado (botão)»; convites-recebidos · «aba «Enviados»» |
| cor | `rgba(0, 0, 0, 0.9)` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| cor | `rgba(0, 0, 0, 0)` | div#marca.marca | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| cor | `rgba(140, 140, 140, 0.1)` | button.bt-icone | minha-rede · «campo de busca global» (ao passar o mouse); convites-recebidos · «aba escolhida «Recebidos»» (ao passar o mouse) |
| cor | `rgba(140, 140, 140, 0.2)` | button.bt-icone | minha-rede · «campo de busca global» (ao clicar); convites-recebidos · «aba escolhida «Recebidos»» (ao clicar) |
| cor | `rgba(140, 140, 140, 0.3)` | button.pilula | convites-recebidos · «pílula» (ao passar o mouse); notificacoes · «pílula «Vagas»» (ao passar o mouse) |
| cor | `rgba(140, 140, 140, 0.4)` | button.pilula | convites-recebidos · «pílula» (ao clicar); notificacoes · «pílula «Vagas»» (ao clicar) |
| cor | `rgba(255, 255, 255, 0.6)` | button.pilula | convites-recebidos · «pílula escolhida» (ao clicar); mensagens · «pílula escolhida «Focadas»» (ao clicar) |
| cor | `rgba(255, 255, 255, 0)` | input | minha-rede · «campo de busca global»; convites-recebidos · «aba escolhida «Recebidos»» |
| cor | `rgba(55, 143, 233, 0.1)` | button#montar-fila.bt-contorno.p14 | minha-rede · «botão contorno «Resolver agora»» (ao passar o mouse); convites-recebidos · «botão «Aceitar»» (ao passar o mouse) |
| cor | `rgba(55, 143, 233, 0.2)` | button#montar-fila.bt-contorno.p14 | minha-rede · «botão contorno «Resolver agora»» (ao clicar); convites-recebidos · «botão «Aceitar»» (ao clicar) |
| entrelinha | `15px` | span.selo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · «linha de cima (12px)» |
| entrelinha | `16px` | button.msg-pilula | mensagens · «pílula «Vagas»» |
| entrelinha | `17.5px` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| entrelinha | `18px` | p.cinza | mensagens · «cargo na cabeça da conversa»; inicio · p em (912, 173) 35×18 |
| entrelinha | `20px` | button.aba | minha-rede · «título do cartão de gerenciar»; convites-recebidos · «rótulo da aba escolhida» |
| entrelinha | `21px` | papel --letra-linha-do-item | secao-com-itens · «segunda linha do item» |
| entrelinha | `22.5px` | h1.cartao-titulo-18 | convites-recebidos · «título «Gerenciar convites» (18px)»; conexoes · «título «N conexões» (18px)» |
| entrelinha | `24px` | h1 | mensagens · «cartão das mensagens» |
| entrelinha | `25px` | div.foto.f72 | notificacoes · «nome do perfil (20px)»; configuracoes · «título do cartão (20px)» |
| entrelinha | `37.5px` | div.config-titulo | configuracoes · «título «Configurações» (30px)» |
| espaco | `0px` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| espaco | `10px` | div.msg-rodape | mensagens · «rodapé» |
| espaco | `12px` | div#busca.busca | minha-rede · «campo de busca global»; convites-recebidos · «folga do cabeçalho» |
| espaco | `16px` | button.aba | minha-rede · «campo de busca global»; convites-recebidos · «folga do cabeçalho» |
| espaco | `18px` | div.foto.f56 | mensagens · item em y 172; foto 56 em y 190 |
| espaco | `1px` | div.msg-conversa-cabeca | mensagens · «campo «Pesquisar mensagens»»; configuracoes · «coluna lateral 240» |
| espaco | `20px` | header.topo | convites-recebidos · «folga do cabeçalho»; conexoes · «título «N conexões» (18px)» |
| espaco | `24px` | div.pagina | minha-rede · «título do cartão de gerenciar»; convites-recebidos · «faixa das pílulas» |
| espaco | `28px` | input | mensagens · «campo «Pesquisar mensagens»» |
| espaco | `32px` | input | conexoes · «campo «Pesquisar nome»»; mensagens · «campo «Pesquisar mensagens»» |
| espaco | `40px` | input | minha-rede · «campo de busca global»; convites-recebidos · input em (66, 9) 280×34 |
| espaco | `48px` | header.modal-cabeca | mensagens · «caixa de escrever»; busca-pessoas · «faixa da linha 12px» |
| espaco | `4px` | span.selo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · «linha do título» |
| espaco | `56px` | p.balao | mensagens · «balão de texto»; perfil · div em (972, 209) 106×40 |
| espaco | `6px` | button.menu-item | mensagens · «pílula escolhida «Focadas»» |
| espaco | `8px` | input | minha-rede · «campo de busca global»; convites-recebidos · «linha do título» |
| fonte | `system-ui, -apple-system, "system-ui", "Segoe UI", Roboto, Ubuntu, Oxygen, Cantarell, "Fira Sans", "Droid Sans", "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| peso | `400` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| peso | `600` | span.selo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · «rótulo da aba escolhida» |
| raio | `0px` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| raio | `12px` | span.selo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · span em (402, 4) 16×16 |
| raio | `16px` | button.pilula | convites-recebidos · «pílula escolhida»; notificacoes · «pílula escolhida «Todas»» |
| raio | `19.9px` | button.msg-pilula | mensagens · «pílula «Vagas»» |
| raio | `24px` | button#ok-fila.bt-azul | minha-rede · «botão contorno «Resolver agora»»; convites-recebidos · «botão «Aceitar»» |
| raio | `4px` | button.bt-fantasma | minha-rede · «botão «Exibir tudo»»; convites-recebidos · «botão «Ignorar»» |
| raio | `8px` | section.cartao | minha-rede · «cartão da coluna de gerenciar»; convites-enviados · «caixa da nota do convite» |
| raio | `999px` | input | minha-rede · «campo de busca global»; convites-recebidos · «botão por fora do «Ignorar»» |
| sombra | `none` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| sombra | `rgb(0, 65, 130) 0px 0px 0px 1px inset` | button#montar-fila.bt-contorno.p14 | minha-rede · «botão contorno «Resolver agora»» (ao clicar); convites-recebidos · «botão «Aceitar»» (ao clicar) |
| sombra | `rgb(0, 65, 130) 0px 0px 0px 2px inset` | button#montar-fila.bt-contorno.p14 | minha-rede · «botão contorno «Resolver agora»» (ao passar o mouse); convites-recebidos · «botão «Aceitar»» (ao passar o mouse) |
| sombra | `rgb(0, 76, 51) 0px 0px 0px 1px inset` | button.pilula | convites-recebidos · «pílula escolhida» (ao passar o mouse); notificacoes · «pílula escolhida «Todas»» (ao passar o mouse) |
| sombra | `rgb(1, 117, 79) 4px 0px 0px 0px inset` | button.msg-item | mensagens · div em (76, 172) 312×92 |
| sombra | `rgb(10, 102, 194) 0px 0px 0px 1px inset` | button#montar-fila.bt-contorno.p14 | minha-rede · «botão contorno «Resolver agora»»; convites-recebidos · «botão «Aceitar»» |
| sombra | `rgba(0, 0, 0, 0.3) 0px 0px 0px 1px inset` | button.pilula | convites-recebidos · «pílula»; mensagens · «pílula «Vagas»» |
| sombra | `rgba(0, 0, 0, 0.45) 0px 0px 0px 1px inset` | button.pilula | convites-recebidos · «pílula» (ao clicar); notificacoes · «pílula «Vagas»» (ao clicar) |
| sombra | `rgba(0, 0, 0, 0.45) 0px 0px 0px 2px inset` | button.pilula | convites-recebidos · «pílula» (ao passar o mouse); mensagens · «pílula «Vagas»» (ao passar o mouse) |
| sombra | `rgba(0, 0, 0, 0.6) 0px 0px 0px 1px inset` | papel --sombra-anel-da-opcao | ajustes-escolha-a · «anel da opção» |
| sombra | `rgba(0, 0, 0, 0.75) 0px 0px 0px 1px inset` | papel --sombra-trilho-desligado | ajustes-interruptor-desligado · «trilho do interruptor desligado» |
| sombra | `rgba(0, 0, 0, 0.9) 0px 0px 0px 2px inset` | papel --sombra-contorno-campo-sobre | mensagens · «campo «Pesquisar mensagens»» (ao passar o mouse) |
| sombra | `rgba(140, 140, 140, 0.2) 0px 0px 0px 1px` | section.cartao | minha-rede · «cartão da coluna de gerenciar»; convites-enviados · «caixa da nota do convite» |
| sombra | `rgba(140, 140, 140, 0.2) 0px 0px 0px 1px, rgba(0, 0, 0, 0.3) 0px 4px 4px 0px` | div#resultados-busca.resultados-busca | mensagens · «menu flutuante (sombra)» |
| sombra | `rgba(140, 140, 140, 0.2) 0px 0px 1px 0px, rgba(0, 0, 0, 0.3) 0px 4px 12px 0px` | dialog#modal.modal | modal-confirmacao · «caixa do modal (dialog)»; inicio · span em (819, 206) 32×32 |
| tamanho | `12px` | span.selo | minha-rede · «selo vermelho do item da barra»; convites-recebidos · «linha de cima (12px)» |
| tamanho | `14px` | html | minha-rede · «barra global»; convites-recebidos · «cartão do cabeçalho «Gerenciar convites»» |
| tamanho | `16px` | button.aba | minha-rede · «título do cartão de gerenciar»; convites-recebidos · «rótulo da aba escolhida» |
| tamanho | `18px` | h1.cartao-titulo-18 | convites-recebidos · «título «Gerenciar convites» (18px)»; conexoes · «título «N conexões» (18px)» |
| tamanho | `20px` | div.foto.f72 | notificacoes · «nome do perfil (20px)»; configuracoes · «título do cartão (20px)» |
| tamanho | `30px` | div.config-titulo | configuracoes · «título «Configurações» (30px)» |
| transicao | `0.216s cubic-bezier(0.34, 0, 0.21, 1)` | button.pilula | convites-recebidos · «pílula escolhida»; notificacoes · «pílula escolhida «Todas»» |
| transicao | `all 0.216s cubic-bezier(0.34, 0, 0.21, 1)` | papel --transicao-padrao | minha-rede · «botão contorno «Resolver agora»» (box-shadow 0.216s cubic-bezier(0.34, 0, 0.21, 1)) |
| transicao | `background-color 0.084s cubic-bezier(0.34, 0, 0.21, 1)` | papel --transicao-rapida | ajustes-interruptor-ligado · «trilho do interruptor ligado» |
| transicao | `background-color 0.167s cubic-bezier(0.4, 0, 0.2, 1)` | button.bt-icone | mensagens · «botão de ícone 40» |
| transicao | `background-color 0.216s cubic-bezier(0.34, 0, 0.21, 1)` | button.aba | minha-rede · «item da coluna de gerenciar»; convites-recebidos · «aba escolhida «Recebidos»» |
| transicao | `box-shadow 0.084s cubic-bezier(0.34, 0, 0.21, 1)` | input | mensagens · «campo «Pesquisar mensagens»» |
| transicao | `box-shadow 0.167s cubic-bezier(0.4, 0, 0.2, 1)` | button.bt-icone | mensagens · «botão de ícone 40» |
| transicao | `box-shadow 0.216s cubic-bezier(0.34, 0, 0.21, 1)` | button#montar-fila.bt-contorno.p14 | minha-rede · «botão contorno «Resolver agora»»; convites-recebidos · «botão «Aceitar»» |
| transicao | `color 0.167s cubic-bezier(0.4, 0, 0.2, 1)` | button.bt-icone | mensagens · «botão de ícone 40» |
| transicao | `color 0.216s cubic-bezier(0.34, 0, 0.21, 1)` | span.rotulo-menu | minha-rede · «rótulo do item da barra, parado»; convites-recebidos · span em (383, 30) 30×16 |
| transicao | `left 0.084s cubic-bezier(0.34, 0, 0.21, 1)` | papel --transicao-rapida | ajustes-interruptor-ligado · «trilho do interruptor ligado» |

## Medidas de caixa e posição

| o quê | valor | de onde saiu |
|---|---|---|
| traço embaixo da aba escolhida | 2px de altura, fundo rgb(1, 117, 79), largura da aba, embaixo | minha-rede · aba escolhida «Amplie sua rede», ::after (153,766×2, absolute, bottom 0px, left 0px) |
| traço embaixo do item escolhido da barra | 80px × 2px, fundo rgba(0, 0, 0, 0.9) | minha-rede · item da barra «Minha rede», ::after (80×2, absolute, bottom 0px, left 0px; transição transform 0.216s cubic-bezier(0.34, 0, 0.21, 1)) |
| barra à esquerda do item escolhido da coluna | 4px de largura, altura do item (64px), fundo rgb(1, 117, 79) | configuracoes · item escolhido «Preferências da conta», ::after (4×64, absolute, bottom 0px, left 0px) |
| lupa dentro do campo de busca global | left 16px, top 9px | minha-rede · lupa 16×16 em (82, 18); campo em (66, 9): 82−66 = 16; 18−9 = 9 |
| selo vermelho sobre o ícone do item da barra | left 44px, top 4px | minha-rede · selo 16×16 em (402, 4); item em (358, 0): 402−358 = 44 |
| lupa dentro do campo «Pesquisar mensagens» | left 9px, top 16px | mensagens · lupa em (204, 92); campo em (195, 84); faixa da cabeça em y 76: 204−195 = 9; 92−76 = 16 |
| lista que abre embaixo do campo de busca global | top 34px (logo abaixo do campo de 34px), largura 552px, sombra do menu flutuante | minha-rede e mensagens · campo de busca global 280×34; menu flutuante das mensagens (sombra rgba(140, 140, 140, 0.2) 0px 0px 0px 1px, rgba(0, 0, 0, 0.3) 0px 4px 4px 0px); largura da coluna 552 de notificações |
| altura do cartão das mensagens | 100vh − 76px | mensagens · cartão das mensagens em y 76 com 824 de altura na janela de 900: vai até o pé da janela |
| altura da coluna lateral das configurações | 100vh − 52px | configuracoes · coluna lateral 240 em y 52 com 848 de altura na janela de 900 |
| folga do alto da página | 24px | minha-rede · barra global até y 52; primeiro cartão em y 76: 76−52 = 24 |
| vão entre colunas | 24px | minha-rede · coluna de gerenciar de 76 a 388; coluna principal em 412: 412−388 = 24 |
| vão entre cartões da coluna estreita | 8px | inicio · cartão 216 até y 318; próximo em y 326 |
| vão entre cartões da coluna principal de «Minha rede» | 16px | minha-rede · cartão das abas até y 124; cartão de convites em y 140 |
| folga do alto da foto no item da lista de conversas | 18px | mensagens · item em y 172; foto 56 em y 190 |
| campo de busca global depois da marca | 12px | minha-rede · marca 34 de x 20 a 54; campo em x 66 |
| divisa vertical depois dos itens da barra | 8px | minha-rede · a lista de itens da barra começa com folga de 8px à esquerda; a divisa usa a mesma folga (a posição exata da divisa no LinkedIn depende do «Eu», que não existe aqui) |

## Ícones (desenho vetorial medido, sem mudança; `ui/icones.js` é gerado por `testes/gerar-icones.mjs`)

| ícone | de onde saiu |
|---|---|
| `magnifying-glass-outline-small` | medidas/linkedin-icones.json |
| `house-fill-medium` | medidas/linkedin-icones.json |
| `people-two-outline-medium` | medidas/linkedin-icones.json |
| `message-outline-medium` | medidas/linkedin-icones.json |
| `bell-outline-medium` | medidas/linkedin-icones.json |
| `chevron-right-outline-small` | medidas/linkedin-icones.json |
| `xmark-outline-small` | medidas/linkedin-icones.json |
| `video-outline-medium` | medidas/linkedin-icones.json |
| `paper-plane-diagonal-outline-feed-compact` | medidas/linkedin-icones.json |
| `plus-outline-small` | medidas/linkedin-icones.json |
| `square-info-outline-small` | medidas/linkedin-icones.json |
| `close-medium` | medidas/linkedin-icones.json |
| `bell-fill-medium` | medidas/linkedin-icones.json |
| `compose-medium` | medidas/linkedin-icones.json |
| `sales-navigator-medium` | medidas/linkedin-icones.json |
| `house-outline-medium` | medidas/linkedin-icones.json |
| `gear-outline-medium` | medidas/linkedin-icones.json |
| `clock-outline-small` | medidas/paginas/icones.json (cópia busca-pessoas) |
| `people-two-fill-medium` | medidas/paginas/icones.json (cópia conexoes) |
| `person-outline-medium` | medidas/paginas/icones.json (cópia configuracoes) |
| `newspaper-outline-medium` | medidas/paginas/icones.json (cópia configuracoes) |
| `eye-outline-medium` | medidas/paginas/icones.json (cópia configuracoes) |
| `arrow-right-outline-small` | medidas/paginas/icones.json (cópia configuracoes) |
| `lock-outline-medium` | medidas/paginas/icones.json (cópia configuracoes) |
| `shield-check-outline-medium` | medidas/paginas/icones.json (cópia minha-rede) |
| `arrow-left-outline-medium` | medidas/paginas/icones.json (cópia perfil-experiencia) |

## Como a tabela se faz e se confere

1. `node testes/medir-paginas.mjs <cópias> <pasta fora do repositório>` abre as dez cópias e mede tudo (com os textos; fica fora do repositório).
2. `node testes/recortar-medidas.mjs <pasta da medição> <cópias>` grava em `desenho/medidas/paginas/` só caixas e estilos dos lugares nomeados e o índice de valores, sem texto, e os ícones pelo id.
3. `PROSPECCAO_COLETAR=1 node testes/percorrer-telas.mjs` percorre as telas e grava em `desenho/telas/estilos-usados.json` todo valor computado.
4. Este gerador liga cada valor usado a uma página e um lugar onde o mesmo valor foi medido; o que não acha precisa estar em `desenho/excecoes.json`, com o porquê, ou o gerador falha.
5. `node testes/percorrer-telas.mjs` confere de novo todo estilo computado (parado, ao passar o mouse e ao clicar) contra «valores» e planta uma sombra e uma cor vermelha, que têm de ser pegas.

Limite dito: a ligação é por valor igual numa página medida; o «lugar» mostra onde o LinkedIn usa aquele valor, que nem sempre é o mesmo papel do elemento da tela (por exemplo, um espaço de 12px). A montagem de cada área está na tabela «Qual página cada área copia» e nos comentários de `ui/estilo.css`.
