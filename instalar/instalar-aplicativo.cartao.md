# Cartão: `instalar/instalar-aplicativo.sh`

> Cartão do roteiro. Conferido em 30/11/2026 contra o roteiro rodado de verdade (compilação e montagem num rascunho) e
> contra `instalar/testes/aplicativo-instalado.sh`; revisto em 01/12/2026 (ponte e extensão em lugar fixo) contra o roteiro rodado de
> verdade em rascunho e contra `instalar/testes/instalado-sem-a-pasta.sh`. Ordens `prospeccao-aplicativo-instalado-no-mac@1` (decisão
> D148) e `prospeccao-instalado-sem-a-pasta@1` (decisão D149).

- **O que faz.** No Mac, instala o sistema de modo que nada que roda more na pasta da casa: monta o aplicativo «Prospecção»
  (`Prospecção.app`) a partir dela e o põe na pasta de aplicativos, para a pessoa abri-lo com dois cliques, sem terminal; e compila a
  ponte da extensão do Chrome numa pasta própria (`<casa>/extensao/ligacao/target-instalado`, que não é `extensao/ligacao/target`),
  a põe, com uma cópia da extensão (só o que o Chrome carrega: `manifest.json`, `sw.js` e `pagina.js`), no lugar fixo
  `~/Library/Application Support/prospeccao-chrome` (`ponte/` e `extensao/`), registra a ponte de lá no Chrome do usuário
  (`NativeMessagingHosts/com.prospeccao.ponte.json`) e confere (o caminho registrado existe, não fica dentro da pasta da casa, a ponte
  responde ao `onde` com o identificador da extensão, e a versão copiada é a do manifest). Rodado de novo, troca tudo e diz para
  tocar em «Recarregar» no cartão da extensão; um registro antigo que aponta para dentro da pasta da casa é trocado pelo novo. Um
  manifest que cita arquivos que o roteiro não copia (ícones, página de opções e afins) é recusado (saída 2): ele leva só o
  `manifest.json`, o service worker e os scripts de página.
  O resto, sobre o aplicativo: Compila o aplicativo no perfil de entrega, com a tela dentro
  do programa (`--features custom-protocol`), numa pasta de compilação própria (`<casa>/aplicativo/target-instalado`, que não é a
  do ensaio da tela, `aplicativo/target`); monta o pacote (programa, `Info.plist`, ícone `.icns`) com o nome, o identificador e a
  versão de `aplicativo/tauri.conf.json` e o ícone de `aplicativo/icons/icon.png`; assina com a assinatura local (`codesign
  --sign -`, sem conta de desenvolvedor); confere o que montou (`plutil -lint`, identificador, versão, ícone, `codesign --verify
  --deep --strict`) **antes** de pôr no destino; troca a versão anterior no mesmo lugar (a anterior vai para a lixeira).
- **Comandos.**
  - Instalar (e instalar de novo): `bash <casa>/instalar/instalar-aplicativo.sh [--destino <pasta>] [--compilacao <pasta>]`.
  - Desfazer: `bash <casa>/instalar/instalar-aplicativo.sh --desfazer [--destino <pasta>]` (manda o aplicativo, a ponte e a cópia da
    extensão para a lixeira e tira o registro da ponte, só se ele aponta para a ponte do lugar fixo; não toca nos dados nem nas pastas
    de compilação).
  - Lugares (também por parâmetro, para o ensaio): `--lugar-fixo <pasta>` (ponte e extensão), `--pasta-chrome <pasta>` (a pasta do
    Chrome do usuário, que leva `NativeMessagingHosts/`), `--compilacao-ponte <pasta>`.
  - Ensaio: `--binario <programa>` e `--ponte-binario <programa>` usam programas já compilados e não compilam (os testes usam).
- **Destino.** O aplicativo vai para o de `--destino`; sem ele, `/Applications` quando o usuário escreve lá sem senha, e senão
  `~/Applications` (criada). A ponte e a extensão, para o de `--lugar-fixo`; sem ele, `~/Library/Application Support/prospeccao-chrome`.
  No desfazer sem `--destino`, onde o aplicativo estiver (a pasta do sistema primeiro, depois a do usuário).
- **Entradas.** `aplicativo/tauri.conf.json` (`productName`, `identifier`, `version`, `bundle.icon[0]`), `aplicativo/Cargo.toml`
  (`default-run`: o nome do programa) e o ícone. Variáveis só do ensaio: `INSTALAR_APLICATIVOS_DO_SISTEMA` (outra pasta no lugar
  de `/Applications`) e `INSTALAR_LIXEIRA_DE_ENSAIO` (uma pasta no lugar da lixeira do sistema).
- **O que usa.** O que todo Mac traz (`bash`, `plutil`, `sips`, `iconutil`, `codesign`, `ps`, `lsof`, `awk`, `trash`) e o Rust do
  guia (`~/.cargo/bin/cargo`, passo 4). Não usa `sudo`, não pede senha, não mexe em arquivo de perfil do terminal e não baixa nada
  além do que o próprio `cargo` baixa para a pasta de compilação (bibliotecas travadas por `--locked`).
- **Saídas.** 0 feito; 2 uso errado ou falta pré-requisito (o Rust, uma ferramenta do Mac, destino sem escrita); 5 montou, mas a
  conferência do aplicativo montado, ou da ponte e da extensão montadas, falhou (nada foi posto no destino), ou a conferência final
  depois de pôr falhou (a frase diz o que ficou); 7 o aplicativo está aberto (nada foi trocado nem desfeito); 8 a compilação (do
  aplicativo ou da ponte) falhou; 9 não achei nada instalado (ao desfazer). A última linha de uma instalação diz onde
  pôs, como abrir e como desfazer.
- **Classe do ato.** Escreve só no destino, no lugar fixo, no registro da ponte (um arquivo na pasta do Chrome do usuário) e nas
  pastas de compilação; o que sai do lugar vai para a lixeira, nunca é apagado (o registro antigo fica guardado na lixeira).
  Nunca toca na pasta de dados da pessoa, nem no Chrome além do arquivo do registro (não abre o Chrome nem lê o perfil dele). Com o aplicativo aberto (confere pelo arquivo do programa que está rodando, não pelo
  texto do caminho), não troca nem desfaz.
- **Quem roda.** A IA da pessoa, no passo 8 do guia (`instalar/INSTALAR.md`), ou a própria pessoa. Windows: não há roteiro (nada mudou).
- **Testes.** `instalar/testes/aplicativo-instalado.sh` (casas de mentira e a pasta de rascunho; os defeitos plantados `M-AI-00` a
  `M-AI-12` mudam uma cópia do roteiro), `instalar/testes/instalado-sem-a-pasta.sh` (a ponte e a extensão em lugar fixo, o registro,
  a pasta de origem movida ou na lixeira, instalar de novo com a ponte rodando, desfazer; defeitos plantados `M-FP-00` a `M-FP-16`) e
  `aplicativo/testes/uma-copia.sh` (uma cópia só por pasta de dados).
