# Guia de instalação do sistema de prospecção

> Escrito para uma IA que nunca viu esta pasta e vai instalar o sistema na máquina de uma pessoa que
> não é técnica. Leia inteiro antes do primeiro comando. Tudo o que se instala, de onde vem e como se
> confere está em `dependencias.json`, nesta mesma pasta; este texto diz a ordem, as regras e o que a
> pessoa vê em cada passo. O que cada instalação de verdade ensinou está em `APRENDIZADOS.md`.
> Revisto em 20/11/2026 contra a casa daquele dia (motor, aplicativo com tela e extensão; a versão da extensão é a do `extensao/manifest.json`).
> No Mac, a instalação foi revista em 01/12/2026: termina com o aplicativo, a ponte e a extensão em lugares fixos do usuário, sem
> depender de onde a pasta da casa está (passos 6, 7 e 8).

## O que a pessoa terá no fim

- No Mac, o **aplicativo Prospecção instalado** na pasta de aplicativos dela (`Prospecção.app`): ele aparece na lista de
  aplicativos e abre com dois cliques, sem terminal, como qualquer outro; é construído a partir desta pasta, na própria
  máquina (passo 8). Só uma cópia dele trabalha por vez na mesma pasta de dados: abrir de novo traz a janela que já está
  aberta. **No Windows nada mudou:** o aplicativo abre pelo comando do passo 8, no terminal.
- A **extensão do Chrome** «Prospeccao - acesso ao LinkedIn», versão que está no campo `version` de `<casa>/extensao/manifest.json`, carregada no Chrome
  dela, e a **ponte** que liga a extensão ao aplicativo. É o único jeito de o sistema ler e agir no
  LinkedIn, com a conta da própria pessoa. No Mac, a ponte e uma cópia da extensão ficam num lugar fixo da pasta do usuário
  (`~/Library/Application Support/prospeccao-chrome`), postas pelo passo 8, e **a pasta recebida pode ir para a lixeira depois dele**
  (o passo 8 diz o que se perde). No Windows nada mudou: a ponte e a extensão seguem na pasta da casa, que precisa continuar onde está.
- A **IA do sistema** ligada pela **assinatura** dela (o programa do Claude ou o do Codex), nunca por
  chave de API.
- Se ela quiser, a **agenda** dela ligada (Google ou Microsoft), para o sistema propor horários livres
  e mandar o convite de agenda.
- O aplicativo **pronto para montar a primeira campanha**. Nenhuma campanha liga sozinha: tudo nasce
  desligado, e nada sai no LinkedIn sem a pessoa ligar e dar o «ok».
- O **LinkedIn da pessoa em português** (D90): nesta primeira versão o sistema acha os botões e os avisos da página pelos textos em português, e com o LinkedIn em outro idioma convites e mensagens não saem; se o dela estiver em outro idioma, ela muda para português nas configurações do LinkedIn antes de ligar o acesso.

Nesta revisão a casa é chamada de `<casa>`: é o caminho inteiro da pasta que tem `AGENTS.md`, `motor/`,
`aplicativo/`, `extensao/` e esta pasta `instalar/`. Troque `<casa>` por esse caminho em cada comando
(entre aspas se tiver espaço). Não use `cd`: os comandos levam o caminho inteiro.

## Dois usos, dois caminhos

- **Só usar o aplicativo pronto** (abrir um `.dmg` no Mac ou um `.exe` no Windows): **ainda não existe.**
  Não há pacote pronto, nem assinatura do aplicativo. Diga isso à pessoa e siga pelo outro caminho.
  Quando existir, entra em `dependencias.json` no item `aplicativo-prospeccao`, com fonte, soma e
  assinatura.
- **Construir a partir desta pasta, instalar e usar**: é o caminho deste guia hoje (no Mac, termina no aplicativo, na ponte e na
  extensão instalados em lugares fixos, e a pasta pode ir para a lixeira; no Windows, no aplicativo aberto pelo terminal). Leva o Rust, as ferramentas
  da Apple (ou da Microsoft, no Windows) e as bibliotecas que o próprio construtor baixa, conferidas
  pela soma. No Mac, medido nesta máquina: a primeira compilação do aplicativo leva cerca de 20 a 30
  segundos quando as bibliotecas já estão baixadas; quando não estão, precisa de internet e demora
  mais (não medido).

## Regras que nunca se quebram

1. **Só se instala o que está em `dependencias.json`, e só do endereço que está lá.** Nada de outro
   site, espelho, gerenciador de pacotes (Homebrew, winget, Chocolatey, npm) ou «versão mais nova» achada
   na busca. Se a lista não tem a dependência ou o sistema da pessoa, pare e diga isso a ela.
2. **Nada se executa antes de conferir.** Para o que tem soma publicada, a soma calculada do arquivo
   baixado tem de ser igual à publicada pela própria fonte **e** à gravada na lista. Para o que só tem
   assinatura (programas da Microsoft, do Google), a assinatura tem de ser válida e do fabricante. Os
   roteiros fazem isso sozinhos; se a soma não bater, eles param com a saída 3. **Não tente de novo por
   outro caminho:** diga à pessoa que o arquivo não confere e pare.
3. **Nunca peça senha, nunca digite senha, nunca use `sudo`.** O Rust se instala na pasta do usuário,
   sem administrador. Quando o próprio sistema mostra uma janela de aprovação (a janela da Apple das
   ferramentas de linha de comando; a aprovação de administrador do Windows), explique antes o que é e
   deixe a PESSOA clicar; a IA não preenche. A entrada em qualquer conta (Google, Microsoft, Anthropic,
   OpenAI, LinkedIn) é sempre a pessoa quem digita.
4. **Não mexa nos arquivos de perfil do terminal** (`~/.zshenv`, `~/.zshrc`, `~/.zprofile`,
   `~/.profile`, `~/.bash_profile`, `~/.bashrc` no Mac; o PATH do usuário e os perfis do PowerShell no
   Windows). Não leia nem edite: eles podem guardar configuração sensível da pessoa. O Rust é instalado
   com `--no-modify-path`, e os roteiros conferem a data de modificação antes e depois (saída 4 se mudou).
   Consequência: o comando `cargo` não fica «solto» no terminal; chame sempre pelo caminho inteiro.
5. **Versão fixada.** Instale a versão que está em `versao_fixada`. Não «atualize» por conta própria
   (`rustup update` não): a versão da casa muda por decisão, com a lista reescrita e o aprendizado anotado.
6. **Nenhuma chave de API para a IA do sistema.** O sistema só usa a IA pela assinatura ou plano da
   pessoa (o programa do Claude ou o do Codex), porque a chave de API cobra por uso, à parte da
   assinatura. Não peça, não receba, não guarde e não ponha no ambiente nenhuma chave de API ou token de
   IA. Se a pessoa oferecer uma, recuse e explique isso. (A agenda é outra coisa: o cadastro de
   aplicativo no Google ou na Microsoft não cobra por uso e continua; ver «Agenda».)
7. **Nunca leia nem imprima segredo.** Não abra arquivo de credencial (por exemplo `~/.codex/auth.json`,
   a pasta de configuração do Claude, o cofre do sistema), não mostre segredo na conversa, não o grave em
   arquivo. O identificador e o segredo do cadastro da agenda a pessoa copia da página do Google ou da
   Microsoft e cola **no aplicativo**, não na conversa com você.
8. **Não rode o «entrar» de programa de IA pela pessoa.** Nem `claude auth login`, nem `codex login`,
   nem o primeiro `claude` ou `codex` interativo. Quem entra é a pessoa, pelo botão «Entrar» do
   aplicativo, que abre a página de entrada no navegador dela.
9. **Não aceite termos pela pessoa.** Termos de uso, política de dados, tela de consentimento: a IA
   mostra e explica; quem clica em «Concordo» é a pessoa.
10. **Não abra nem mexa no LinkedIn.** A instalação não precisa do LinkedIn. Tudo o que o sistema faz lá
    passa pela tela, com a pessoa ligando cada coisa.
11. **Anote.** Toda instalação de verdade (máquina de uma pessoa, não a nuvem) vira uma entrada em
    `APRENDIZADOS.md`: data, máquina (sistema, versão, processador, memória), o que se instalou, o que
    deu certo e o que surpreendeu. Sem nome da pessoa, sem conta, sem caminho que diga quem ela é.

## O que a IA pergunta à pessoa (e o que nunca pergunta)

Pergunta, cada coisa no seu passo:

- se pode instalar o que falta (passo 2 da Ordem), com o nome, para que serve, o tamanho, de onde vem e
  se vai aparecer janela de aprovação;
- se ela tem assinatura do Claude (Pro, Max, Ultra, Team ou Enterprise) ou do ChatGPT, para escolher a
  IA do sistema;
- se quer ligar a agenda, e qual: Google ou Microsoft; conta pessoal ou da empresa;
- se quer que a IA controle o navegador dela para fazer o cadastro da agenda (ela pode fazer sozinha,
  com o passo a passo);
- quem é o contato de teste (alguém que topou receber os testes, já conectado a ela no LinkedIn).

Nunca pergunta: senha de nada; chave de API ou token de IA; o valor do identificador, do segredo ou de
qualquer código da agenda; o código que um programa de IA mostre na entrada.

## Ordem

Cada passo diz o comando, o que a pessoa vê e o que fazer se der errado. Mac e Windows lado a lado; o
Windows foi escrito pela documentação oficial e **não foi testado em máquina Windows de verdade**.
**No Mac a ordem é 1 a 5, depois o 8** (que também compila, copia e registra a ponte e a extensão), **depois o 7** (os cliques da
pessoa no Chrome, com a pasta que o 8 imprimiu), o 9 e o 10; o passo 6 é só do Windows. No Windows a ordem é a de sempre.

### 1. Reconhecer a máquina

- Mac: `bash "<casa>/instalar/reconhecer-maquina.sh"` (ou com `--json`).
- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<casa>\instalar\reconhecer-maquina.ps1"`
  (ou com `-Json`).
- Não instala nada, não depende de nada instalado e não roda o Chrome nem os programas de IA (só olha se
  o arquivo existe). Diz o sistema, a versão, o processador, a memória, o espaço livre, o que já está
  instalado, `falta_para_construir` (ferramentas, Rust, espaço livre: no Mac, 3 GB, ou 5 GB quando as ferramentas da Apple faltam,
  que ocupam 1,8 GB; no Windows, 4 GB, número que não foi medido de novo), `falta_para_usar` (Chrome 120 ou
  mais novo; no Windows, o WebView2) e `avisos` (`sem-programa-de-ia` quando não acha o programa do
  Claude nem o do Codex).
- O que a pessoa vê: só o texto no terminal. Exemplo da saída num Mac pronto: «Para construir: nada
  falta.» e «Para usar: nada falta.».
- Se der errado: saída 2 no Mac quer dizer «não é Mac» (use o roteiro do Windows). Qualquer outra falha:
  copie a mensagem para a pessoa e pare.

### 2. Mostrar à pessoa o que falta e perguntar se pode instalar

Numa mensagem só, com o nome de cada item, para que serve (campo `para_que`), o tamanho, de onde vem e
se vai aparecer alguma janela para ela aprovar. Exemplo: «Falta o Rust (o construtor do programa; ~11 MB
de download, ~0,5 GB instalado, em ~/.cargo e ~/.rustup, de static.rust-lang.org, sem senha). Posso
instalar?» Sem o «sim» dela, nada se instala.

### 3. O que a PESSOA instala (os roteiros não instalam; `instalacao_automatica: false`)

- **Mac — ferramentas da Apple** (`xcode-clt`): a pessoa roda `xcode-select --install` e clica em
  «Instalar» na janela da Apple. Confere-se com `xcode-select -p` (mostra um caminho, por exemplo
  `/Library/Developer/CommandLineTools`). Se a janela disser que já estão instaladas, siga.
- **Windows — ferramentas C++ da Microsoft** (`msvc-build-tools`): a pessoa baixa de
  `https://aka.ms/vs/stable/vs_BuildTools.exe`; a IA confere a assinatura antes
  (`Get-AuthenticodeSignature <arquivo>`: `Status` = `Valid`, assinante Microsoft Corporation); a pessoa
  abre, marca «Desktop development with C++» e aprova a janela do Windows.
- **Windows — WebView2** (`webview2`): quase sempre já está (o reconhecimento diz). Se faltar, a pessoa
  baixa o «Evergreen Bootstrapper» pela página oficial da Microsoft (endereço na lista) e a IA confere a
  assinatura antes.
- **Google Chrome** (`google-chrome`), se faltar ou for anterior ao 120: a pessoa baixa e instala pela
  página oficial do Google (`https://www.google.com/chrome/`). A IA não instala navegador.
- **O programa do Claude ou o do Codex** (`programa-claude`, `programa-codex`), se a pessoa não tiver
  nenhum dos dois e quiser a IA do sistema: ela instala pela página oficial (comandos em
  `dependencias.json`; ver «A IA, pela assinatura», adiante). Muitas vezes a própria IA que está
  instalando já é um desses programas: aí ele já está na máquina.

### 4. Rust (a IA instala, com o «sim» da pessoa)

- Mac: `bash "<casa>/instalar/instalar.sh" rust`.
- Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File "<casa>\instalar\instalar.ps1" -Id rust`.
- O roteiro baixa o instalador oficial do processador da máquina, confere a soma, instala na pasta do
  usuário (`-y --no-modify-path --profile minimal --default-toolchain <versão fixada>`), confere os
  arquivos de perfil e roda `cargo --version`.
- O que a pessoa vê: linhas «baixando», «soma: confere (as três iguais)», o instalador baixando três
  componentes e, no fim, «OK: rust instalado e conferido». Medido num Mac: 23 segundos.
- Se der errado: a saída diz o que houve (tabela «Saídas dos roteiros», abaixo). Saída 3 (soma) e saída
  4 (perfil mudou): pare e avise a pessoa; não tente por outro caminho. Para só conferir a soma sem
  executar nada: `instalar.sh rust --so-conferir-soma` / `instalar.ps1 -Id rust -SoConferirSoma`.

### 5. Conferir de novo

Rode o reconhecimento outra vez: `falta_para_construir` e `falta_para_usar` têm de vir vazios. Se ainda
faltar algo, volte ao passo 3 ou 4 daquele item.

### 6. Compilar a ponte da extensão e registrá-la no Chrome (só no Windows; no Mac é o passo 8)

A ponte é o programa pequeno que o Chrome abre para a extensão falar com o aplicativo.

- **Mac: pule este passo.** O comando do passo 8 compila a ponte numa pasta própria, a põe num lugar fixo da pasta do usuário
  (`~/Library/Application Support/prospeccao-chrome/ponte/`) e a registra de lá. **Não registre a ponte de dentro de
  `<casa>/extensao/ligacao/target`:** o registro guarda o caminho inteiro do programa, e a pasta recebida poderia mudar de lugar ou
  ir para a lixeira (medido em 01/12/2026: com a pasta movida, o caminho registrado deixa de existir e o Chrome não acha a ponte).
- **Windows (nada mudou):** compilar:
  `& "$env:USERPROFILE\.cargo\bin\cargo.exe" build --locked --release --bins --manifest-path "<casa>\extensao\ligacao\Cargo.toml"`.
  Saem dois programas em `<casa>\extensao\ligacao\target\release\`: `prospeccao-ponte.exe` (a ponte) e `ensaio-extensao.exe` (só para
  teste). Na primeira vez numa máquina nova, o cargo baixa as bibliotecas da internet antes (linhas «Downloaded …»); `--locked`
  recusa qualquer uma cuja soma não seja a do `Cargo.lock`.
- **Windows:** registrar (sem administrador; muda só configuração do usuário):
  `"<casa>\extensao\ligacao\target\release\prospeccao-ponte.exe" registrar` grava o arquivo na pasta de dados
  (`%APPDATA%\prospeccao\`) e a chave do usuário `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.prospeccao.ponte`. Se a pasta da
  casa mudar de lugar, rode `registrar` de novo (o registro guarda o caminho inteiro): **no Windows a pasta da casa precisa continuar
  onde está.**
- Conferir (os dois): `prospeccao-ponte onde` (só lê) mostra, em uma linha, onde ficam o registro e o arquivo da ponte e o
  identificador da extensão aceita, `gpepjchohkmdfanpigmaoilcgcchhehf`. A ponte só aceita essa extensão (o identificador vem da
  chave pública do `extensao/manifest.json`).
- Se der errado: falha de compilação, copie as últimas linhas para a pessoa e pare (não mude código).

### 7. A pessoa carrega a extensão no Chrome

São cliques no Chrome dela; a IA explica, a pessoa faz. **Uma vez só:** o Chrome guarda a pasta de onde carregou a extensão.

- **Mac.** A pasta é a que o passo 8 imprimiu: `~/Library/Application Support/prospeccao-chrome/extensao` (a cópia da extensão que o
  roteiro pôs no lugar fixo; **não** a pasta `<casa>/extensao`). A pasta `~/Library` é oculta no Finder e nas janelas de escolher
  pasta, então a pessoa chega nela colando o caminho. A IA diz à pessoa: «No Chrome, abra uma aba nova com `chrome://extensions`;
  ligue “Modo do desenvolvedor”, na chave do canto de cima à direita; toque em “Carregar sem compactação”; na janela de escolher pasta
  que abrir, aperte Cmd+Shift+G, cole `~/Library/Application Support/prospeccao-chrome/extensao` e confirme com Return, e depois
  toque em “Selecionar”. Se já havia a extensão carregada de outra pasta, como a da pasta recebida, toque antes em “Remover” nesse
  cartão antigo: o mesmo identificador não pode estar carregado duas vezes.»
- **Windows (nada mudou).** A pasta é `<casa>\extensao` (a que tem o `manifest.json`): abrir `chrome://extensions`, ligar «Modo do
  desenvolvedor», «Carregar sem compactação» e escolher essa pasta.
- O que a pessoa vê (os dois): o cartão **«Prospeccao - acesso ao LinkedIn»**, versão igual à do campo `version` do `manifest.json`
  (no Mac, o da pasta copiada, que o roteiro conferiu igual ao de `<casa>/extensao/manifest.json`), com o identificador
  `gpepjchohkmdfanpigmaoilcgcchhehf`.
- Se der errado: identificador diferente quer dizer que a pasta escolhida não é a da extensão (remova e carregue de novo). Versão
  diferente da do `manifest.json`: a pasta é outra cópia, mais velha ou mais nova (no Mac, rode o passo 8 de novo). Já havia uma
  versão carregada da mesma pasta (o passo 8 rodado de novo troca os arquivos): basta tocar em «Recarregar» (a seta circular) no
  cartão. Se uma IA fizer este passo por teclado, a janela de escolher pasta precisa de um clique nela ANTES do atalho de digitar o
  caminho (Mac: Cmd+Shift+G): sem o clique, as teclas vão para a página (medido em 19/11/2026).

O que a extensão faz e o que nunca faz (permissões só `nativeMessaging`, `storage` e `alarms`; nenhuma de
cookie, senha, abas, rede ou depuração): `extensao/LEIA.md`.

### 8. Construir e instalar o aplicativo, a ponte e a extensão (Mac) · Construir e abrir (Windows)

**Mac: instalar o aplicativo, a ponte e a extensão, sem depender da pasta recebida.**

- Comando (um só, para instalar e para instalar de novo):
  `bash "<casa>/instalar/instalar-aplicativo.sh"`
  O roteiro (cartão: `instalar/instalar-aplicativo.cartao.md`) compila o aplicativo numa pasta própria
  (`<casa>/aplicativo/target-instalado`, que **não** é a pasta do ensaio da tela, `aplicativo/target`) e a ponte em outra
  (`<casa>/extensao/ligacao/target-instalado`, que **não** é `extensao/ligacao/target`, onde pode estar a ponte que já está em uso);
  monta `Prospecção.app` (nome, identificador e versão lidos de `aplicativo/tauri.conf.json`; ícone tirado de
  `aplicativo/icons/icon.png`; assinatura local, feita na própria máquina, sem conta de desenvolvedor), confere o que montou
  e o põe na pasta de aplicativos: `/Applications` quando o usuário consegue escrever lá sem senha, e senão `~/Applications`
  (criada). Depois põe a ponte e uma cópia da extensão (só os três arquivos que o Chrome carrega: `manifest.json`, `sw.js` e
  `pagina.js`) no **lugar fixo** `~/Library/Application Support/prospeccao-chrome` (`ponte/prospeccao-ponte` e `extensao/`),
  registra a ponte de lá no Chrome do usuário (o arquivo `com.prospeccao.ponte.json` em
  `~/Library/Application Support/Google/Chrome/NativeMessagingHosts`, sem administrador) e confere: o caminho registrado existe, não
  fica dentro da pasta da casa, a ponte responde ao comando `onde` e a versão da extensão copiada é a do manifest (se o manifest
  citar outros arquivos, como ícones, o roteiro recusa com a saída 2: ele copia só os três). Para outros
  lugares: `--destino "<pasta>"` (aplicativo), `--lugar-fixo "<pasta>"` (ponte e extensão) e `--pasta-chrome "<pasta>"` (a pasta do
  Chrome do usuário).
- O que a pessoa vê: as linhas «Compiling …» do Rust (a primeira vez baixa as bibliotecas e leva alguns minutos; já
  baixadas, cerca de 50 segundos para o aplicativo e 25 para a ponte, medido no Mac de desenvolvimento), e no fim «Aplicativo
  montado: Prospecção 0.1.0 …», «Instalado em: …», «Ponte e extensão em: …» e o que fazer no Chrome (passo 7).
- Como abrir depois: dois cliques em «Prospecção» na pasta Aplicativos (Finder › Aplicativos; ou Launchpad, ou a busca do
  Spotlight). Nenhum terminal fica ocupado. Fechar a janela encerra o aplicativo.
- Instalar de novo (versão nova da casa, ou para refazer): o mesmo comando. Troca o aplicativo, a ponte e a cópia da extensão no
  mesmo lugar (o que havia vai para a lixeira; a ponte pode estar rodando, trocar o arquivo não a derruba) e diz que a pessoa toque
  em «Recarregar» no cartão da extensão em `chrome://extensions`. Um registro antigo que apontava para dentro da pasta da casa é
  trocado pelo novo (o roteiro diz isso, e o registro antigo fica na lixeira). **Com o aplicativo aberto não troca nada:** diz «O
  aplicativo … está aberto …» e sai com 7; a pessoa fecha a janela e roda de novo.
- Desfazer: `bash "<casa>/instalar/instalar-aplicativo.sh" --desfazer` (acha o aplicativo onde ele está; ou
  `--destino "<pasta>"`). Manda o aplicativo, a ponte e a cópia da extensão para a lixeira e tira o registro da ponte (só se ele
  aponta para a ponte deste lugar fixo; um registro que aponta para outro lugar fica como está, e o roteiro diz isso). **Não toca nos
  dados.** Depois a pessoa toca em «Remover» no cartão da extensão em `chrome://extensions`.
- A primeira abertura pode mostrar uma janela do próprio macOS pedindo permissão para o aplicativo usar as Chaves do
  sistema (onde o sistema guarda os segredos da pessoa). Explique antes o que é e deixe a PESSOA clicar (regra 3). Não
  medido: esta janela não foi vista (o teste do cofre do sistema não roda nas provas).
- O aplicativo instalado é o programa compilado e assinado localmente, aberto sem terminal: o caminho de busca dele é o curto do
  sistema, e o motor soma ao caminho os lugares onde os instaladores costumam pôr os programas (`~/.local/bin`,
  `~/.npm-global/bin`, `/opt/homebrew/bin`, `/usr/local/bin`), para achar o programa do Claude ou do Codex e o comando da
  agenda. Um programa de IA instalado em outro lugar só se acha digitando o caminho inteiro dele na tela.
- **A pasta da casa pode ir para a lixeira depois do passo 8** (a recebida, ou a baixada do repositório). Medido em 01/12/2026, com o
  que o roteiro instalou e a pasta de origem movida e mandada para a lixeira: o caminho registrado da ponte continua existindo e a ponte
  responde; a cópia da extensão segue inteira. Nada do que roda lê nem executa coisa de dentro da pasta da casa. O que se perde com
  isso: as pastas de compilação (cerca de 1 GB e 0,1 GB, que só ocupam espaço) e o próprio roteiro, de modo que **instalar de novo,
  trocar de versão e desfazer pelo roteiro pedem ter a pasta de novo** (baixar outra vez, pelo `README.md` da cópia). Os dados não
  moram nela.
- Onde ficam os dados: na pasta de dados do usuário (`~/Library/Application Support/prospeccao`), nunca dentro da pasta da
  casa, e nunca dentro do aplicativo: instalar de novo ou desfazer não os toca. As pastas de compilação ocupam cerca de 1 GB
  (aplicativo) e 0,1 GB (ponte).
- Se der errado: a compilação falhou (saída 8): copie as últimas linhas e pare; «Blocking waiting for file lock» quer dizer
  que outra compilação está rodando: espere. O aplicativo montado, ou a ponte e a extensão montadas, não passaram na conferência
  (saída 5): nada foi posto no destino (a frase diz o que não passou); copie a frase e pare. Se a frase disser que o aplicativo foi
  instalado mas a ponte ou a extensão não, o aplicativo fica onde está e o roteiro rodado de novo refaz o resto.

**Mac, para quem está construindo o sistema (não faz parte da instalação):**
`~/.cargo/bin/cargo run --locked --manifest-path "<casa>/aplicativo/Cargo.toml"` compila na pasta de ensaio
(`aplicativo/target`) e abre o aplicativo, com o terminal ocupado. A regra de uma cópia só vale aqui também. Quem constrói pode
compilar a ponte na pasta de ensaio (`~/.cargo/bin/cargo build --locked --release --bins --manifest-path "<casa>/extensao/ligacao/Cargo.toml"`)
e registrá-la de lá (`"<casa>/extensao/ligacao/target/release/prospeccao-ponte" registrar`), sabendo que o registro passa a depender dessa
pasta; a instalação do passo 8 troca esse registro pelo do lugar fixo.

**Windows (nada mudou):**
`& "$env:USERPROFILE\.cargo\bin\cargo.exe" run --locked --manifest-path "<casa>\aplicativo\Cargo.toml"`.

- O que a pessoa vê no terminal (os dois): linhas «Compiling …» (241 peças no Mac medido), «Finished …» e «Running …».
  Depois abre a janela **«Prospecção»** (no mínimo 1024 por 640). No Mac a janela usa o motor de páginas que já vem no macOS; no
  Windows, o WebView2. Não precisa de Node.
- No Windows, o terminal fica ocupado enquanto o aplicativo está aberto. Fechar a janela encerra; abrir de novo é o mesmo
  comando.
- Prova de abertura sem pôr janela na frente (para a IA conferir sozinha): com `PROSPECCAO_PROVA_DE_ABERTURA=1` no ambiente e
  `PROSPECCAO_DADOS` numa pasta de rascunho, o aplicativo (instalado ou compilado) abre a janela escondida, sem ícone, escreve
  `PROVA: a tela pediu «estado» ao motor … ok=true acesso="desligado" …` e fecha. No Mac, depois de instalado:
  `open -n -g --env PROSPECCAO_DADOS=<pasta de rascunho> --env PROSPECCAO_PROVA_DE_ABERTURA=1 --stdout <arquivo> "<aplicativo>"`.
- Se der errado (Windows): falha de compilação, copie as últimas linhas e pare. «Blocking waiting for file lock» quer dizer que
  outra compilação está rodando: espere. Compilar com o aplicativo aberto pode falhar ao trocar o arquivo: feche a janela e
  rode de novo.

### 9. Conferir que a extensão responde

No aplicativo, em Regras › «Acesso ao LinkedIn e IA», a pessoa toca em «Ligar» na linha «Acesso ao
LinkedIn pela extensão do Chrome» (com o Chrome aberto). O aplicativo pergunta à extensão se ela está
aí, sem abrir nem mexer em página.

- Certo: aparece «A extensão respondeu às HH:MM.» e o botão «Testar a extensão» para perguntar de novo.
  Na pasta de dados aparece o arquivo `ponte-extensao.json`, que prova que o Chrome abriu a ponte.
- Errado: a tela diz o que conferir (abrir o Chrome com a extensão ligada e o LinkedIn entrado) e
  oferece «Testar de novo». Confira o registro da ponte (Mac: o roteiro do passo 8 já conferiu e disse; Windows:
  passo 6, `prospeccao-ponte onde`) e o passo 7 (o cartão com a versão do `manifest.json`, ligado).
- A chave «Acesso ao LinkedIn» nasce desligada toda vez que o aplicativo abre, de propósito. Para a
  conferência basta ligar e ver a resposta; ninguém é contatado só por ligar.

### 10. Anotar

Uma entrada em `APRENDIZADOS.md` (regra 11).

## Primeiros passos no aplicativo (na ordem da Ajuda dele)

A área «Ajuda» do aplicativo (último item da barra do topo) traz os passos de montar e ligar uma
campanha, com a explicação de cada campo; cada campo também tem a explicação embaixo dele. Este trecho
leva a pessoa até o ponto de montar a primeira campanha. O texto entre aspas é o que a IA pode dizer
à pessoa.

### Passo 1 da Ajuda: o acesso ao LinkedIn e a IA

**O acesso** já foi conferido no passo 9 da Ordem.

**A IA, pela assinatura.** «A IA do sistema escreve as notas e as mensagens que você deixar para ela,
lê as respostas e diz o tipo de cada uma. Ela usa a SUA assinatura do Claude ou do ChatGPT, por um
programa instalado no seu computador: o programa do Claude ou o do Codex. Nunca por chave de API, que
cobra à parte, por uso. Sem IA, o sistema funciona com os textos que você mesma escrever.»

- Instalar o programa, se a pessoa não tiver nenhum (ato da pessoa, pela página oficial):
  - programa do Claude (pede Claude Pro, Max, Ultra, Team ou Enterprise; o plano grátis não serve):
    Mac `curl -fsSL https://claude.ai/install.sh | bash`; Windows, no PowerShell, sem administrador,
    `irm https://claude.ai/install.ps1 | iex`. Confere-se com `claude --version` numa janela nova do
    terminal.
  - programa do Codex (pede a conta do ChatGPT): Mac `curl -fsSL https://chatgpt.com/codex/install.sh | sh`;
    Windows, numa janela nova do PowerShell,
    `powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"`.
  - Não li se esses instaladores mexem nos arquivos de perfil do terminal (regra 4): por isso o ato é da
    pessoa, e o aplicativo procura o programa também fora do caminho de busca (`~/.local/bin`,
    `~/.npm-global/bin`, `~/.bun/bin`, `~/.volta/bin`, `/opt/homebrew/bin`, `/usr/local/bin`; no
    Windows, `%APPDATA%\npm`).
- Entrar e ligar, no aplicativo, em Regras › «Acesso ao LinkedIn e IA»: a pessoa escolhe «O programa do
  Claude» ou «O programa do Codex»; o aplicativo pergunta ao próprio programa se há conta entrada e diz
  em frase simples (não instalado; instalado sem conta; pronto pela sua assinatura; entrado por chave de
  API, por um token guardado fora do programa ou por um provedor de nuvem, que o sistema não usa; ou «não
  consegui saber»). Com «Entrar», o PROGRAMA abre a página de entrada no navegador da pessoa; ela entra
  com a conta da assinatura; o aplicativo mostra o andamento e «Cancelar». Pronto pela assinatura, «Usar
  esta IA» liga, e «Testar a IA» faz um pedido de teste sem dado de ninguém; enquanto o programa
  responde, a tela mostra o andamento e continua atendendo. Cada botão tem a explicação logo embaixo.
- A tela é a única forma de ligar a IA: não configure IA por fora dela e não use chave de API.
- O «Entrar» do programa do Claude é a entrada pela assinatura: `claude auth login --claudeai`. A ajuda
  do próprio programa diz `--claudeai  Use Claude subscription (default)` e `--console  Use Anthropic
  Console (API usage billing)` (`claude auth login --help`, versão 2.1.319, lida em 21/11/2026). A
  página de referência dos comandos lista só `--email`, `--sso` e `--console`; a opção da assinatura
  existe mesmo assim, e é a de partida. O sistema nunca usa `--console`.
- Se der errado: «entrado por chave de API» → a pessoa toca em «Sair» e depois em «Entrar» com a conta
  da assinatura. A entrada que não termina em 5 minutos cai no prazo: «Entrar» de novo. Se a página de
  entrada mostrar um código para colar no terminal em vez de voltar sozinha (a documentação do Claude diz
  que isso pode acontecer), a entrada pela tela não termina: anote em `APRENDIZADOS.md` e avise que o
  caso ainda não está coberto (ver «O que este guia ainda NÃO cobre»).

### Passo 2 da Ajuda: diga quem você é

Em Regras › «Sobre você». «Escreva uma vez como você se apresenta: quem é e o que oferece. O sistema
usa isso em todo pedido à IA, de toda campanha. O que for só de uma campanha vai na própria campanha.»

### Passo 3 da Ajuda: ligue a sua agenda (só se quiser)

Em Regras › «Agenda». Só é preciso para mandar o seu link de agendamento, propor horários livres ou
mandar o convite de agenda sozinho. As formas, todas na tela: o link de agendamento que a pessoa cola; o
endereço de agenda publicada (Google ou Outlook); a ligação por API (Google ou Microsoft); o comando de
um programa da máquina.

**A ligação por API, pelo navegador (o caminho preferido, mais seguro que colar código).** Cada pessoa
faz o seu próprio cadastro de aplicativo no Google ou na Microsoft: é ele que diz ao Google ou à
Microsoft que o aplicativo Prospecção, na máquina dela, pode ler os horários livres e criar o
compromisso com convite. O cadastro não cobra por uso. Feito o cadastro:

1. Em Regras › «Agenda», forma «Ligação por API», a pessoa escolhe Google ou Microsoft.
2. Cola nos campos o que o cadastro deu. O que vai em cada campo (inclusive o locatário da Microsoft,
   que muda com o tipo de conta) é o último passo do cadastro na tela, e a ajuda de cada campo repete.
3. Toca em «Autorizar no navegador». A página do Google ou da Microsoft abre no navegador padrão; ela
   entra (se precisar) e autoriza. Enquanto o aplicativo espera, a tela mostra o endereço da página, com
   «Copiar o endereço»: se a página abriu num navegador em que a conta da agenda não está entrada (o
   navegador padrão do sistema pode ser outro), ela copia e cola no navegador certo. O endereço leva o
   identificador do aplicativo, que não é segredo (RFC 6749, seção 2.2: «The client identifier is not a
   secret»), e nunca o segredo nem código.
4. O que ela vê no aplicativo: a frase de agenda ligada (no Google, ela lembra que o aplicativo em teste
   faz a autorização vencer em 7 dias) e a agenda na lista, «autorizada pelo navegador». Enquanto espera,
   «Cancelar» desiste sem guardar nada; terminado sem ligar, a frase diz o porquê e há «Tentar de novo».
5. Se der errado: «a página recusou o pedido» quase sempre é o tipo do aplicativo (tem de ser «de
   computador», App para computador (Desktop app)) ou o endereço de retorno `http://127.0.0.1` que falta
   no cadastro da Microsoft. «O prazo acabou»: comece de novo (o prazo é de 5 minutos). No Google, se
   ficou sem marcar uma das duas permissões, a agenda não liga e a frase diz qual faltou: «Tentar de
   novo», e na página de permissão marque as duas.

**O que a página de verdade mostra e o passo a passo diz** (o cadastro foi feito de verdade uma vez, na
construção do sistema, em 23/11/2026, com uma conta Google pessoal e uma conta Microsoft de trabalho;
cada ponto diz de onde vem):

- Google, os nomes: o console abre no idioma da conta, e o passo a passo dá o nome em português com o
  inglês ao lado: Biblioteca (Library), Ativar (Enable), Vamos começar (Get Started), Público-alvo
  (Audience), Externo (External), Acesso a dados (Data Access), Clientes (Clients), Criar (Create), App
  para computador (Desktop app). [medida de 23/11/2026; a documentação em português, lida em
  23/11/2026, diz os mesmos nomes, salvo «Começar» no lugar de «Vamos começar»]
- Google, o segredo: ele aparece uma vez só, na caixa «Cliente OAuth criado» que abre ao criar o
  cliente; fechada a caixa, não se vê mais, e é preciso criar outro cliente. Por isso a caixa fica aberta
  até a pessoa colar os dois valores. [medida de 23/11/2026; documentação «Manage OAuth Clients»,
  support.google.com/cloud/answer/15549257, lida em 23/11/2026: «it will not be visible or accessible
  again»]
- Google, a página de permissão: as duas permissões vêm desmarcadas, e a pessoa marque as duas (ou
  «Selecionar tudo»). [medida de 23/11/2026; a documentação das permissões granulares, lida em
  23/11/2026, diz que a pessoa escolhe quais aprova, «Users can select which permissions they want to
  approve», e não diz se vêm marcadas]
- Microsoft, a conta: se o navegador estiver entrado em mais de uma conta, a ativa pode não ser a da
  agenda, e a página diz «You do not have access»; troca-se pelo menu de conta. [medida de 23/11/2026;
  a documentação lida, «Register an application», 2026-06-05, fala só de trocar de diretório pelo ícone
  de Settings, «use the Settings icon in the top menu to switch to the tenant»]
- Microsoft, o «Register»: o botão traz o aceite das políticas da plataforma da Microsoft («By
  proceeding, you agree…»); pela regra 9 deste guia, é clique da pessoa, e o texto para a IA manda a IA
  parar antes dele. [medida de 23/11/2026; a documentação lida diz só «Select Register to complete the
  app registration»]
- Microsoft, o endereço de retorno: `http://127.0.0.1` entrou pelo formulário, em Authentication
  (Preview) › Add Redirect URI › Mobile and desktop applications, sem manifesto. Se a página não
  aceitar, vale o manifesto. [medida de 23/11/2026; a documentação «How to add a redirect URI»,
  2026-05-14, dá o caminho «Add Redirect URI» › «Mobile and desktop applications», com «Custom redirect
  URIs»; a documentação «Redirect URI restrictions», 2025-05-14, diz o contrário: «To add a redirect URI
  that uses the http scheme with the 127.0.0.1 loopback address, you must currently modify the
  replyUrlsWithType attribute in the application manifest». As duas ficam ditas; a medida é a mais nova]
- Microsoft, o locatário: o Directory (tenant) ID está na própria página Overview do aplicativo, ao lado
  do Application (client) ID. [medida de 23/11/2026; documentação «Desktop app that calls web APIs: App
  registration», 2025-09-11: «Record the following values from the application Overview page»]
- Microsoft, a caixa «Consent on behalf of your organization»: aparece na página de permissão para quem
  administra o diretório; fica desmarcada. [medida de 23/11/2026; documentação «Microsoft Entra
  application consent experiences», 2025-02-27: «The control is defaulted to off, so only when admins
  explicitly check the box is consent granted on behalf of the entire tenant»]

**Fato a dizer à pessoa da conta Google pessoal:** o cadastro de público Externo (External) em teste
(Testing) faz a autorização vencer em 7 dias (documentação do Google; a nota está no próprio cadastro).
Quando vence, a agenda diz isso na linha dela («Vencida») e em Avisos, com «Autorizar de novo»; a
autorização nova entra no lugar da vencida. A conta de empresa (Google Workspace) com público Internal
não tem essa regra. Se a pessoa não quiser que vença, ela publica o aplicativo em Público-alvo
(Audience), pelo botão Publish app, e ele passa a em produção (In production): pela documentação do
Google («Manage App Audience», support.google.com/cloud/answer/15549945, lida em 23/11/2026), o
vencimento em 7 dias é do estado de teste («Authorizations by a test user will expire seven days from the
time of consent»), e um aplicativo em produção, de uso próprio, ficou 23 dias autorizado na construção do
sistema. Ele continua não verificado: a autorização segue mostrando «O Google não verificou este app», e
a pessoa toca em Continuar (a mesma documentação: o Google mostra esse aviso enquanto o aplicativo pede
permissão sensível sem ter passado pela verificação). A escolha é da pessoa.

**A IA da pessoa pode fazer o cadastro controlando o navegador dela** (D87). Diga isso à pessoa e
pergunte se ela quer; se quiser, ela copia o texto pronto da tela (ver «O cadastro da agenda e o texto pronto», mais abaixo) e o entrega à IA
dela. Se não quiser, ela segue o mesmo passo a passo sozinha.

**Colar os valores** continua possível, recolhido embaixo do autorizar («Colar os valores em vez de
autorizar»), com o aviso de que não é a forma ideal.

### Passo 4 da Ajuda: o que vale para todas as campanhas

Em Regras: os limites do dia (convites, mensagens, visitas), o horário de trabalho, a pausa entre
ações, o tipo de conta e a conta entrada no LinkedIn, as regras de texto, quem nunca contatar e as
escolhas do sistema. Tudo começa num padrão do sistema, dito embaixo de cada campo; a pessoa troca o
que quiser.

### Passo 7 da Ajuda, adiantado: o contato de teste

Em Regras › «Contato de teste». «Indique uma pessoa que topou receber os testes, já conectada a você.
Ela nunca entra numa campanha comum. É nela que o sistema confere um envio antes de valer.» Escolha na
lista ou cole o endereço do perfil (`https://www.linkedin.com/in/…`). O passo de criar a campanha de
teste só com ela vem depois que houver uma campanha.

### Daqui em diante: a primeira campanha

Passo 5 da Ajuda, em Campanhas › «Nova campanha»: pela IA (descrição, público e região) ou campo por
campo. A campanha nasce desligada; o topo dela diz o que falta para ligar. Os passos seguintes (pôr as
pessoas, testar no contato de teste, ligar, deixar rodar e dar o «ok» na Fila do dia) estão na Ajuda do
aplicativo. A instalação termina aqui.

## O cadastro da agenda e o texto pronto para a IA da pessoa (D87): onde estão

O passo a passo do cadastro do aplicativo no Google ou na Microsoft e o texto pronto para a IA da pessoa
moram num lugar só: o motor (`<casa>/motor/src/cadastro.rs`), por serviço (Google, Microsoft) e por tipo
de conta (pessoal, da empresa), com o endereço de retorno e as permissões que o aplicativo pede e as
páginas oficiais de onde vem cada passo. Este guia não repete o texto: aponta para os dois lugares que o
mostram.

- **Na tela** (o caminho da pessoa): Regras › «Agenda», forma «Ligação por API», «De onde é a agenda»
  (Google ou Microsoft), «Tipo de conta da agenda» (pessoal ou da empresa), e o botão «Como criar o
  aplicativo no Google» (ou «na Microsoft»). Abre o passo a passo, as notas, o endereço de retorno, as
  permissões e o «Texto para entregar à sua IA», com «Copiar o texto». O texto já vem na voz de quem o
  entrega à própria IA («o meu e-mail», «a minha agenda»).
- **Pelo comando** (para a IA que instala ler antes de ajudar a pessoa), sem abrir o banco de ninguém:

  ```
  ~/.cargo/bin/cargo run --locked --manifest-path <casa>/motor/Cargo.toml --bin prospeccao -- agenda cadastro --servico google --conta pessoal
  ```

  No Windows, `%USERPROFILE%\.cargo\bin\cargo.exe` no lugar de `~/.cargo/bin/cargo`. `--servico` é
  `google` ou `microsoft`; `--conta` é `pessoal` ou `empresa`. Imprime o mesmo texto que a tela mostra.

O que a IA que instala faz com ele: pergunta à pessoa o serviço e o tipo de conta, mostra onde está o
texto na tela e lembra as regras deste guia (a pessoa entra e aceita os termos; nenhum valor do
cadastro passa pela conversa nem vai a arquivo; quem cola os valores no aplicativo é a pessoa).

O que continua sem medida: o cadastro foi feito de verdade uma vez, em 23/11/2026, na construção do
sistema, controlando o navegador, com uma conta Google pessoal e uma conta Microsoft de trabalho (os
pontos que a página mostrou diferente do texto de antes estão em «O que a página de verdade mostra»,
acima, e entraram no passo a passo); ninguém o fez ainda com uma conta pessoal da Microsoft nem com uma
conta Google de empresa; não foi lido se uma conta pessoal da Microsoft abre o Microsoft Entra admin
center sem uma assinatura do Azure (a documentação pede a conta do Azure, que pode ser criada de graça);
o nome em português do público Internal e do botão Publish app não foi medido.

## Como usar o Rust depois

O PATH não foi alterado, de propósito. Chame pelo caminho inteiro:

- Mac: `~/.cargo/bin/cargo build --locked --manifest-path "<casa>/<pasta>/Cargo.toml"`
- Windows: `& "$env:USERPROFILE\.cargo\bin\cargo.exe" build --locked --manifest-path "<casa>\<pasta>\Cargo.toml"`

O modo local (a mesma tela num navegador da própria máquina, com o banco de verdade) e os ensaios estão
em `aplicativo/LEIA.md`; não fazem parte da instalação.

## Desfazer

- Tudo o que a instalação do Mac pôs (passo 8): `bash "<casa>/instalar/instalar-aplicativo.sh" --desfazer` manda `Prospecção.app`,
  a ponte e a cópia da extensão (`~/Library/Application Support/prospeccao-chrome`) para a lixeira, tira o registro da ponte do Chrome
  (só se ele aponta para a ponte do lugar fixo) e não toca nos dados. Depois a pessoa clica em «Remover» no cartão da extensão em
  `chrome://extensions`. As pastas de compilação, `<casa>/aplicativo/target-instalado` e
  `<casa>/extensao/ligacao/target-instalado`, também vão para a lixeira se a pessoa quiser o espaço de volta. Se a pasta da casa já foi
  para a lixeira, baixe-a de novo para rodar o `--desfazer` (ele acha o que instalou pelos lugares fixos, não pelo lugar da pasta).
- Extensão e ponte no Windows: `prospeccao-ponte desregistrar`, e a pessoa clica em «Remover» no cartão da extensão em
  `chrome://extensions`.
- Aplicativo e ponte compilados para ensaio (quem constrói): as pastas `<casa>/aplicativo/target` e
  `<casa>/extensao/ligacao/target` vão para a lixeira (no Mac, `trash`; nunca `rm`).
- Dados do sistema (contatos, campanhas, conversas): a pasta de dados do usuário (Mac
  `~/Library/Application Support/prospeccao`, Windows `%APPDATA%\prospeccao`). Só com o pedido expresso
  da pessoa, e pela lixeira.
- Cadastro da agenda: a pessoa apaga o projeto no Google Cloud ou o registro no Microsoft Entra.
- Rust: `~/.cargo/bin/rustup self uninstall -y` (Mac) ou
  `& "$env:USERPROFILE\.cargo\bin\rustup.exe" self uninstall -y` (Windows). Apaga `~/.cargo` e
  `~/.rustup`.
- As ferramentas da Apple e da Microsoft, o WebView2, o Chrome e os programas de IA não se desinstalam
  por este guia.

## Saídas dos roteiros de instalação

0 instalado ou conferido · 2 uso errado, item fora da lista, sem fonte para este sistema, sem instalação
automática ou falta pré-requisito · 3 a soma não bate (nada foi executado) · 4 arquivo de perfil ou PATH
mudou · 5 instalou, mas a conferência final falhou · 6 falha de download.

O roteiro do aplicativo (`instalar-aplicativo.sh`) usa: 0 feito · 2 uso errado ou falta pré-requisito (o Rust, ou uma
ferramenta do Mac) · 5 montou, mas o aplicativo montado, ou a ponte e a extensão montadas, não passaram na conferência (nada
foi posto no destino), ou a conferência final depois de pôr falhou (a frase diz o que ficou) · 7 o aplicativo está aberto (nada
foi trocado nem desfeito) · 8 a compilação (do aplicativo ou da ponte) falhou · 9 não achei nada instalado (ao desfazer: nem o
aplicativo, nem a ponte e a extensão).

## Como pôr uma dependência nova ou trocar uma versão

Leia a documentação oficial do fabricante (não blog, não resposta de fórum). Grave em
`dependencias.json`: endereço do arquivo, endereço da soma publicada pela própria fonte (ou o tipo de
assinatura), a soma, o comando que instala, o que confere e o que desinstala, o tamanho, e em
`documentacao` o endereço, o trecho copiado e a data em que foi lido. Prefira o endereço de versão
fixada (arquivo de versão), não o «mais recente». Rode o ensaio da soma errada antes de usar. O que
não achar na documentação, escreva «não achei», nunca de memória.

## Fontes lidas

Todas lidas em 20/11/2026, no navegador, na página oficial, salvo a linha da ajuda do programa do
Claude (21/11/2026). As fontes de cada passo do cadastro da agenda moram no motor, junto do texto
(`motor/src/cadastro.rs`, `FONTES`, relidas em 21/11/2026 e, as da junção 17, em 23/11/2026). As de 19/11/2026 que continuam valendo
(rustup, Visual C++ Build Tools, WebView2) estão em `dependencias.json`, com o trecho.

| assunto | endereço | trecho |
|---|---|---|
| Tauri, sistemas | https://v2.tauri.app/start/prerequisites/ | «macOS Catalina (10.15) and later» / «Windows 7 and later» |
| Tauri, Mac | https://v2.tauri.app/start/prerequisites/ | «If you're only planning to develop desktop apps and not targeting iOS then you can install Xcode Command Line Tools instead: xcode-select --install» |
| Tauri, Windows | https://v2.tauri.app/start/prerequisites/ | «Tauri uses the Microsoft C++ Build Tools for development as well as Microsoft Edge WebView2. These are both required for development on Windows.» |
| Tauri, WebView2 | https://v2.tauri.app/start/prerequisites/ | «WebView 2 is already installed on Windows 10 (from version 1803 onward) and later versions of Windows.» |
| Tauri, Node | https://v2.tauri.app/start/prerequisites/ | «Only if you intend to use a JavaScript frontend framework» |
| Claude, instalar | https://code.claude.com/docs/en/setup | «curl -fsSL https://claude.ai/install.sh \| bash» e, no Windows PowerShell, «irm https://claude.ai/install.ps1 \| iex» |
| Claude, conta | https://code.claude.com/docs/en/setup | «Claude Code requires a Pro, Max, Ultra, Team, Enterprise, or Console account. The free claude.ai plan does not include Claude Code access.» |
| Claude, sistemas | https://code.claude.com/docs/en/setup | «macOS 13.0+» / «Windows 10 1809+ or Windows Server 2019+» |
| Claude, entrar | https://code.claude.com/docs/en/cli-reference | «claude auth login: Sign in to your Anthropic account. […] --console to sign in with Anthropic Console for API usage billing instead of a Claude subscription.» |
| Claude, entrar pela assinatura (21/11/2026) | ajuda do próprio programa: `claude auth login --help`, versão 2.1.319 | «--claudeai Use Claude subscription (default)» |
| Claude, estado | https://code.claude.com/docs/en/cli-reference | «The JSON's authMethod field is one of none, claude.ai, oauth_token, api_key, api_key_helper, or third_party.» |
| Claude, código na entrada | https://code.claude.com/docs/en/authentication | «If your browser shows a login code instead of redirecting back after you sign in, paste it into the terminal at the Paste code here if prompted prompt.» |
| Codex, instalar | https://learn.chatgpt.com/docs/codex/cli (aberto por https://developers.openai.com/codex/cli) | «curl -fsSL https://chatgpt.com/codex/install.sh \| sh» e «powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 \| iex"» |
| Codex, entrar | https://learn.chatgpt.com/docs/auth?surface=cli | «Run codex login, then complete the browser flow.» |
| Codex, chave cobra à parte | https://learn.chatgpt.com/docs/auth?surface=cli | «When you sign in with an API key, Codex uses standard API pricing instead of included ChatGPT plan credits.» |
| Google, acessos | https://developers.google.com/workspace/calendar/api/auth | «calendar.freebusy View your availability in your calendars.» / «calendar.events View and edit events on all your calendars.» |
| Google, 7 dias | https://developers.google.com/identity/protocols/oauth2 | «… an external user type and a publishing status of "Testing" is issued a refresh token expiring in 7 days …» |
| Microsoft, locatário | https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols | «The allowed values are **common** for both Microsoft accounts and work or school accounts, **organizations** for work or school accounts only, **consumers** for Microsoft accounts only, and **tenant identifiers** such as the tenant ID or domain name.» |
| Microsoft, permissão | https://learn.microsoft.com/en-us/graph/permissions-reference | «The Calendars.ReadWrite delegated permission is available for consent in personal Microsoft accounts.» |
| Chrome, carregar | https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world | «Enable Developer Mode by clicking the toggle switch next to Developer mode. Click the Load unpacked button and select the extension directory.» |
| Chrome, ponte | https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging | «the user-level native messaging hosts are looked up in the NativeMessagingHosts/ subdirectory of the user profile directory» |
| Chrome, baixar | https://support.google.com/chrome/answer/95346?hl=en | «You can download and install the Chrome web browser at no charge» (o passo a passo fica recolhido na página: não achei o texto dele) |

## O que este guia ainda NÃO cobre

- **O pacote pronto para quem só usa:** não existe `.dmg` nem `.exe`. Hoje o aplicativo se usa
  construído a partir da pasta, com o Rust e as ferramentas instaladas (no Mac, o roteiro do passo 8 deixa o aplicativo
  instalado; ele não vira arquivo para baixar).
- **A assinatura de desenvolvedor do aplicativo:** o aplicativo instalado no Mac leva só a assinatura local (feita na
  própria máquina); não é assinado com conta de desenvolvedor nem notarizado, e não há caminho para o aviso do Gatekeeper (Mac)
  ou do SmartScreen (Windows) de um pacote baixado. Construído na própria máquina, ele abre sem aviso no Mac medido.
- **Abrir sozinho quando o Mac liga:** o aplicativo instalado não abre sozinho; a pessoa o abre.
- **O aplicativo instalado em um segundo Mac:** o roteiro foi rodado e provado só no Mac de desenvolvimento (macOS 27, Apple
  silicon); Mac Intel e outras versões do macOS não foram medidos.
- **A janela do macOS da primeira abertura (Chaves do sistema)** e o aviso «Chrome sem janela»: não medidos.
- **Windows de verdade:** a parte do Windows foi escrita pela documentação oficial e só rodou na nuvem
  (Windows Server, reconhecimento e conferência da soma). Não testado em máquina Windows de verdade: nem
  o Rust, nem a ponte, nem o aplicativo, nem o reconhecimento novo (o desta revisão nem rodou: não há
  PowerShell no Mac em que foi escrito).
- **Como a pasta chega à pessoa:** o guia começa com a pasta já na máquina dela. Pela cópia montada com o endereço do repositório de
  distribuição, o `README.md` dela diz à IA como baixar sem o git (`curl` e `unzip`); isso foi provado só com um arquivo local no
  formato do GitHub e com endereço fictício, **não contra um repositório de verdade no GitHub** (a pasta que o GitHub põe dentro do
  arquivo, `<repositório>-main`, é o que a documentação do GitHub diz, não foi baixada aqui). No Windows o download não foi medido.
- **A pasta da extensão no seletor do Chrome:** o Chrome de verdade não foi aberto nesta revisão. A pasta fixa fica em `~/Library`, que
  o macOS marca como oculta; a pessoa chega nela colando o caminho (Cmd+Shift+G), como a medida de 19/11/2026 já usava. Que o
  seletor do Chrome aceite esse atalho e carregue a extensão dessa pasta não foi medido de novo, e o que a extensão guarda no
  Chrome (`chrome.storage.local`) se perde ao remover o cartão e carregar de outra pasta: não medido.
- **O «Entrar» e o «Sair» de verdade de cada programa de IA pela tela:** não medidos (o programa pode
  pedir um código colado no terminal; ver o passo 1 dos primeiros passos). A pergunta de estado, «Usar
  esta IA» e «Testar a IA» com o programa de verdade do Claude foram vistos uma vez, em 20/11/2026.
- **O cadastro da agenda feito de verdade:** feito uma vez, em 23/11/2026, controlando o navegador,
  com uma conta Google pessoal e uma conta Microsoft de trabalho; a conta pessoal da Microsoft e a conta
  Google de empresa não foram feitas.
- **O vencimento de 7 dias do Google** com uma conta de verdade: o aplicativo diz a autorização vencida
  na linha da agenda e em Avisos quando o Google recusa a renovação; isso foi provado só com a agenda de
  mentira.
- **O primeiro uso com o LinkedIn de verdade** por uma pessoa num Chrome de verdade (carregar a extensão
  já foi feito uma vez, em 19/11/2026; o resto não).
- **Link do WebView2:** o endereço exato do «Evergreen Bootstrapper» não foi lido (a página oficial o
  monta por programa); até ser lido, a pessoa baixa pela página oficial.
- **Ferramentas da Microsoft e da Apple, Chrome e programas de IA:** sem soma publicada conferida aqui;
  a conferência é pela assinatura, e a instalação é ato da pessoa. A conferência da assinatura no
  Windows não está automatizada no roteiro. O instalador do Codex não tem soma nem assinatura descrita
  na documentação lida.
- **Mac Intel e Windows ARM:** fontes e somas do Rust gravadas, nenhuma instalação medida.
- **Origem da soma:** a soma do Rust vem do mesmo servidor do arquivo (é o que a fonte publica); a lista
  repete a soma lida em 19/11/2026 para que uma troca no servidor também pare o roteiro. Não há
  assinatura criptográfica do `rustup-init` conferida aqui.
- **A primeira compilação numa máquina sem as bibliotecas baixadas:** tempo e tamanho do download não
  medidos.
- **Arquivos temporários:** o instalador baixado fica numa pasta temporária do sistema; os roteiros não
  a apagam.
