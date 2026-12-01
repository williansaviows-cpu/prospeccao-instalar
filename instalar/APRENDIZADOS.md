# Aprendizados das instalações

> Uma entrada por instalação de verdade (máquina de uma pessoa; a nuvem não conta), a mais nova embaixo.
> Data, máquina, o que se instalou, o que deu certo, o que surpreendeu. Sem nome de pessoa.

## 19/11/2026 14:09–14:10 (UTC-3) — Mac, Rust

- **Máquina:** macOS 27.0.1 (26A434), Apple M5 (arm64, 10 núcleos), 24 GB de memória, 140 GB livres.
  Já tinha as ferramentas de linha de comando da Apple (`xcode-select -p` →
  `/Library/Developer/CommandLineTools`).
- **Instalado:** Rust 1.100.0 pelo rustup 1.29.3, perfil minimal, só o alvo `aarch64-apple-darwin`,
  com `bash instalar/instalar.sh rust`.
- **Arquivo baixado:** `https://static.rust-lang.org/rustup/archive/1.29.3/aarch64-apple-darwin/rustup-init`,
  11.408.656 bytes. Soma calculada = publicada = gravada na lista:
  `63752a1919a3a4793173ec70f8f212621a7ce38ba6a246095984482f4de20f9f`.
- **Tempo:** 23 s do início do roteiro ao fim (download do instalador e de 3 componentes).
- **Espaço ocupado:** 473 MB (`~/.cargo` 11 MB, `~/.rustup` 451 MB, medido com `du`). A estimativa de
  «cerca de 1 GB» era para o perfil padrão; o mínimo ocupa metade.
- **Arquivos de perfil do terminal:** nenhum mudou. Datas de modificação antes e depois iguais
  (`~/.zshenv`, `~/.zshrc`, `~/.zprofile`; `~/.profile`, `~/.bash_profile` e `~/.bashrc` não existiam).
  Só `stat`, sem abrir os arquivos.
- **Conferido:** `~/.cargo/bin/cargo --version` → `cargo 1.100.0 (3acc79c0c 2026-11-05)`;
  `~/.cargo/bin/rustc --version` → `rustc 1.100.0 (0ef1bc386 2026-11-09)`; um programa de teste
  (`cargo new` + `cargo run`) compilou e rodou em menos de 1 s.
- **O que ensinou:**
  - O `rustup-init` aceita `--no-modify-path` (conferido no `--help` da versão 1.29.3, depois de conferir
    a soma); com ele o instalador só avisa que o PATH não foi configurado e sugere `. "$HOME/.cargo/env"`.
    Não seguir a sugestão: chamar pelo caminho inteiro.
  - O endereço de versão fixada (`/rustup/archive/<versão>/`) e o de «mais recente» (`/rustup/dist/`)
    publicavam a mesma soma no dia: a 1.29.3 era a mais recente.
  - O ensaio com a soma errada parou com a saída 3, antes de executar qualquer coisa, e `~/.cargo` não
    foi criado.
  - No Mac, `plutil -extract <caminho> raw` lê o JSON da lista sem precisar de Python: o roteiro não
    depende de nada instalado. Os roteiros evitam `/usr/bin/python3` e `git` porque, num Mac sem as
    ferramentas da Apple, eles são atalhos que pedem a instalação delas (comportamento conhecido do
    macOS, não medido nesta instalação: esta máquina já tinha as ferramentas).

## Revisões do guia (não são instalações: o que cada revisão ensinou)

### 20/11/2026 — guia posto em dia com o sistema de hoje (motor, aplicativo com tela, extensão 0.15.1)

Medido no Mac em que o guia foi revisto (o mesmo da instalação de 19/11), só lendo e compilando em
pasta de rascunho, sem instalar nada: reconhecimento novo com tudo presente (Chrome 157, os dois
programas de IA achados, a ponte compilada e registrada); aplicativo compilado em 22 s (241 peças, com as
bibliotecas já baixadas e sem rede, `--offline`), 1,0 GB na pasta de compilação; ponte em 18 s, 0,12 GB;
o aplicativo abriu escondido pela prova de abertura em 1,4 s, numa pasta de dados vazia.

- **O guia velho mentia por omissão:** dizia que não havia aplicativo, citava a extensão 0.9.0 e
  deixava o Tauri para «quando a parte que constrói decidir». Guia de instalação envelhece a cada
  parte construída; a revisão tem de ler os guias de cada pasta (`motor/`, `aplicativo/`, `extensao/`)
  e não só o próprio texto.
- **O Node não entra:** a documentação do Tauri só o pede para tela feita com estrutura de JavaScript;
  a tela da casa é JavaScript sem estrutura (`frontendDist: ui`). Só os ensaios usam Node.
- **O espaço pedido subiu de 2 GB para 4 GB:** o Rust sozinho ocupa 0,5 GB; o aplicativo compilado,
  mais 1 GB; as bibliotecas baixadas, mais 0,8 GB.
- **Conta Google pessoal vence em 7 dias** quando o cadastro é «Externo» e está «Em teste» (documentação
  do Google). O sistema diz «renova sozinho»; nessa conta, só por uma semana. Conta de empresa com
  público «Interno» não tem a regra.
- **Microsoft: o endereço de retorno `http://127.0.0.1`** não entra pela caixa de texto do portal para
  endereço com http (documentação da Microsoft); entra pelo manifesto (`publicClient.redirectUris`). E a
  conta pessoal pede o locatário `consumers`, não o «em branco» que a ajuda do campo sugere.
- **O programa do Claude pode pedir um código colado no terminal** na entrada (documentação do Claude),
  o que a entrada pela tela, sem terminal, não atende. Não medido.
- **O reconhecimento não roda os programas de IA nem o Chrome:** só olha se o arquivo existe e, no
  Chrome, a versão escrita no aplicativo. Rodar o programa de IA para «conferir» já seria tocar na conta
  da pessoa; quem pergunta a conta é o aplicativo.

### 21/11/2026 — o cadastro da agenda passa a morar no motor (junção 8)

- **Texto repetido em dois lugares diverge:** o passo a passo do cadastro estava na tela e neste guia, e
  os dois já diziam coisas diferentes na Microsoft (o tipo de conta e o campo do manifesto). Agora o
  texto mora só no motor (`motor/src/cadastro.rs`); a tela e o comando `prospeccao agenda cadastro` o
  mostram, e o guia aponta para os dois.
- **O campo do manifesto depende do formato que o portal mostra:** `replyUrlsWithType` (com o tipo
  `InstalledClient`) no formato Azure AD Graph, que os aplicativos registrados com conta pessoal da
  Microsoft continuam vendo, ou `publicClient › redirectUris` no formato Microsoft Graph (documentação da
  Microsoft, relida em 21/11/2026). A nota de 20/11 acima dava só o segundo.
- **O cliente Desktop app do Google não tem campo de endereço de retorno** (a página de criar o cliente
  só pede o nome; o retorno pela própria máquina vale sozinho).
- **A documentação não é a única fonte do programa:** a página de referência dos comandos do Claude não
  lista `--claudeai`, mas a ajuda do próprio programa (`claude auth login --help`, versão 2.1.319) a
  mostra como a entrada pela assinatura, a de partida. Ler a ajuda do programa (só a ajuda) desfaz a
  dúvida sem entrar em conta nenhuma.
- **A autorização do Google que vence em 7 dias agora aparece no aplicativo:** na linha da agenda e em
  Avisos, com «Autorizar de novo». Provado só com a agenda de mentira.

### 30/11/2026 — o aplicativo instalado no Mac (ordem `prospeccao-aplicativo-instalado-no-mac@1`, decisão D148)

Medido no Mac de desenvolvimento (macOS 27.0.1, Apple silicon), sempre em pasta de rascunho e com pasta de dados de rascunho; o
aplicativo aberto que a pessoa usa e a pasta de dados dela não foram tocados.

- **Até aqui o aplicativo só abria por `cargo run`:** `bundle.active` estava `false`, não havia ferramenta de empacotamento
  (`cargo tauri` não existe na máquina) e o ícone é um PNG de 256 por 256. Não precisou de ferramenta nova: o macOS já traz tudo
  o que monta um aplicativo (`sips` e `iconutil` para o ícone, `plutil` para o `Info.plist`, `codesign` para a assinatura local).
- **A tela vai dentro do programa compilado** (`frontendDist: ui`, sem `devUrl`): o programa copiado sozinho para outra pasta, com a
  pasta de trabalho em `/` e o caminho de busca curto, abre e responde. Não lê nada da pasta da casa quando roda (os caminhos da
  casa que aparecem no arquivo são mensagens de erro gravadas na compilação). A compilação de entrega (`--release`) leva 49
  segundos e deixa o programa com 16 MB e a pasta de compilação com 0,9 GB; o aplicativo montado ocupa 15 MB. O interruptor
  `custom-protocol`, que o `tauri build` liga, entrou no `Cargo.toml` do aplicativo e o roteiro o liga.
- **O que o sistema entrega a um aplicativo aberto por `open`:** a pasta de trabalho é `/`; a pasta do usuário e o `TMPDIR` vêm;
  `LANG` não vem; o caminho de busca é o de quem chama: do Finder, do Dock ou do Spotlight é o curto do sistema
  (`/usr/bin:/bin:/usr/sbin:/sbin`), e a partir do terminal é o do terminal (por isso as provas chamam `open` por `env -i`). Com o
  caminho curto o programa do Claude, o do Codex, o `node` e o `cargo` não são achados. O motor já somava os lugares conhecidos
  ao procurar o programa de IA; só a agenda por comando passava adiante o caminho herdado, e agora usa o mesmo caminho com os
  lugares conhecidos (`formas_de_ia::caminho_de_busca_de_uso`).
- **O sistema abre o aplicativo com o nome escrito de outro jeito** («Prospecção» com as letras e os acentos separados), e o `ps`
  mostra esse caminho com os acentos trocados por códigos: comparar o texto do caminho para saber se o aplicativo está aberto
  não funciona. O roteiro compara pelo número do arquivo (`lsof` e `stat`), que não depende da escrita do nome.
- **Duas cópias abertas na mesma pasta de dados funcionavam as duas, sem aviso** (medido antes de mudar). Agora a primeira toma uma
  trava de arquivo na pasta de dados (`aplicativo.trava`, a trava do próprio sistema, que some sozinha quando o programa termina,
  inclusive encerrado à força) e a segunda pede a janela da primeira por uma porta só do próprio computador (`aplicativo.porta`) e
  sai. Sem biblioteca nova: a biblioteca padrão do Rust tem trava de arquivo desde a versão 1.89.
- **Armadilhas do bash que o roteiro pegou:** `«$NOME»` lê `$NOME»` como o nome da variável (escreva `«${NOME}»`); o Mac não tem
  `/usr/bin/realpath` (use `cd … && pwd -P`); as mensagens com acento precisam da variável entre chaves.
- **O que continua não medido:** a janela de permissão do macOS para o aplicativo usar as Chaves do sistema na primeira abertura (o
  aplicativo montado é outro programa que o instalado por `cargo run`; o teste do cofre não roda nas provas); o `LANG` ausente nos
  programas de IA (eles rodam com o ambiente limpo); o Finder de verdade (as provas usam `open`, que é o mesmo sistema de abertura);
  um segundo Mac e o Mac Intel.

### 01/12/2026 — o Mac instalado sem depender da pasta recebida (ordem `prospeccao-instalado-sem-a-pasta@1`, decisão D149)

Medido no Mac de desenvolvimento (macOS 27.0.1, Apple silicon), sempre em pastas de rascunho (o lugar fixo, a pasta do Chrome, o destino do
aplicativo, a lixeira e a pasta de dados); o Chrome, o aplicativo aberto e a pasta de dados da pessoa não foram tocados.

- **O que ainda prendia o sistema à pasta recebida:** só duas coisas, e as duas ficam fora da pasta do aplicativo. O registro da ponte
  (`com.prospeccao.ponte.json`) guarda o caminho inteiro do programa que rodou `registrar`, sem resolver links (rodado por um link, guarda o
  caminho do link); e o Chrome carrega a extensão da pasta que a pessoa escolheu, que era `<casa>/extensao`. Movida a pasta, o caminho
  registrado deixa de existir. O que o aplicativo, a ponte e a extensão leem quando rodam não é da pasta da casa: o aplicativo lê a
  pasta de dados; a ponte, a mesma pasta de dados e o registro; a extensão, só o `manifest.json`, o `sw.js` e o `pagina.js`.
- **O identificador da extensão não muda com a pasta:** vem da chave do `manifest.json` (os 16 primeiros bytes da soma da chave, em letras de
  a a p), e o roteiro o recalcula para conferir que a ponte aceita a extensão do manifest. Por isso a ponte registrada de um lugar serve à
  extensão carregada de outro. Mas o mesmo identificador não pode estar carregado duas vezes: trocar a pasta da extensão no Chrome é
  «Remover» e «Carregar sem compactação» de novo.
- **Lugar fixo escolhido:** `~/Library/Application Support/prospeccao-chrome` (`ponte/` e `extensao/`). Não serve `Prospecção.app` por dentro
  (o lugar do aplicativo varia entre `/Applications` e `~/Applications`, trocar o aplicativo troca a pasta de baixo da extensão, e
  desfazer o aplicativo quebraria a extensão); não serve a pasta de dados (`.../prospeccao`: mistura código com dados que só saem com o
  pedido da pessoa, e o macOS não diferencia maiúscula de minúscula, então um nome só com a inicial maiúscula colide); não serve a pasta
  do Chrome (`.../Google/Chrome`: é do Chrome, que a reorganiza); `~/Applications` pode nem existir (o roteiro só a cria quando
  `/Applications` não aceita escrita sem senha) e põe uma pasta que não é aplicativo entre os aplicativos; Documentos, Mesa e Downloads
  são pastas que o macOS protege com pedido de permissão (deduzido, não medido). O contra do lugar escolhido: `~/Library` é oculta
  (`ls -O` mostra `hidden`), então a janela de escolher pasta do Chrome só chega nele colando o caminho (Cmd+Shift+G); o Chrome de
  verdade não foi aberto aqui.
- **Trocar o arquivo da ponte com ela rodando é seguro se for por troca de lugar do arquivo, não por escrita por cima:** o roteiro move a
  ponte anterior para a lixeira e põe a nova; a ponte que estava rodando (aberta como o Chrome a abre, com a entrada presa) seguiu viva
  e fechou sozinha, apagando o arquivo da porta, quando a entrada fechou.
- **Armadilha do `sed` do Mac (BSD):** o `i\` (inserir linha) com duas expressões `-e` apaga o arquivo inteiro sem acusar erro; os
  defeitos plantados dos testes usam troca simples (`s|…|…|`) e o teste recusa roteiro vazio ou com erro de sintaxe. E, no `bash` do Mac
  (3.2), `«$VARIAVEL»` lê a variável com o acento junto: escreva `«${VARIAVEL}»` (de novo).
- **O espaço pedido para construir (antes, 4 GB) não contava as ferramentas da Apple.** Medido em 01/12/2026: Rust 0,44 GB, bibliotecas
  baixadas (pasta nova, `cargo fetch --locked` do aplicativo e da ponte) 0,78 GB, aplicativo compilado 0,92 GB, ponte compilada 0,11 GB:
  2,26 GB; as ferramentas da Apple, quando faltam, mais 1,82 GB. O roteiro de reconhecimento passou a pedir 3 GB (5 GB sem as
  ferramentas), com folga de 0,7 GB sobre o medido.
- **A cópia para quem chega por um endereço:** o `README.md` (só com `--repositorio`) diz à IA como baixar o arquivo do ramo principal
  sem o git e onde descompactar. O endereço de entrega traz o nome do dono do repositório, que pode estar no arquivo de termos proibidos:
  a busca tira o endereço dado do `README.md` e só dele; o mesmo nome em outro lugar da cópia segue barrando.
- **Não medido:** o Chrome de verdade (carregar a extensão da pasta fixa, o seletor de pasta, o que a extensão guarda em
  `chrome.storage.local` ao ser removida e recarregada de outra pasta, a ponte nova aberta por ele); o download contra um repositório de
  verdade no GitHub; um segundo Mac e o Mac Intel; o Windows (nada mudou).
