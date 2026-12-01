# Sistema de prospecção

Um aplicativo para prospectar pelo LinkedIn (o LinkedIn é o primeiro canal). Roda na máquina de quem o instala, no Mac ou no
Windows, uma instalação por pessoa: contatos, conversas e estado ficam num banco local, só na máquina dela, e não há servidor
central. Tudo nasce desligado, e nada sai no LinkedIn sem a pessoa ligar e dar o «ok» naquele ato.

Esta pasta é uma cópia congelada do sistema, montada para ser instalada pela IA da pessoa. Não traz banco, configuração nem
dado de quem a montou.

## Se você é a pessoa que vai usar

Escreva esta frase à sua IA (o Claude, por exemplo), no seu Mac:

> Instale o sistema de prospecção que está em https://github.com/williansaviows-cpu/prospeccao-instalar: baixe o arquivo, leia o README.md e siga o guia de instalação.

A IA faz o resto e pede o seu «sim» antes de instalar qualquer coisa. Você só faz o que ela disser que é seu: a janela da Apple
que aprova as ferramentas de linha de comando, a entrada nas suas contas e os cliques no Chrome. Não precisa escolher onde
salvar nada: o aplicativo vai para a pasta de aplicativos e o resto para um lugar fixo da sua pasta de usuário, e a pasta
baixada pode ir para a lixeira depois.

## Se você é a IA que está instalando

1. **Baixe sem o git**, só com o `curl` e o `unzip` que todo Mac traz, numa pasta nova da pasta do usuário:

   ```bash
   mkdir -p "$HOME/prospeccao-baixada"
   curl -fL -o "$HOME/prospeccao-baixada/prospeccao.zip" "https://github.com/williansaviows-cpu/prospeccao-instalar/archive/refs/heads/main.zip"
   unzip -q "$HOME/prospeccao-baixada/prospeccao.zip" -d "$HOME/prospeccao-baixada"
   ```

   O arquivo é o do ramo principal do repositório `https://github.com/williansaviows-cpu/prospeccao-instalar`. A pasta descompactada é
   `$HOME/prospeccao-baixada/prospeccao-instalar-main`: ela é a `<casa>` do guia.

2. **Comece pelo `AGENTS.md` dessa pasta** e depois leia `instalar/INSTALAR.md` inteiro, antes do primeiro comando. O guia diz a
   ordem, as regras que nunca se quebram (nada de senha, de chave de API, de entrar em conta pela pessoa) e o que a pessoa vê em
   cada passo.

3. **Depois de instalar**, nada do que roda mora nessa pasta: o aplicativo fica na pasta de aplicativos, e a ponte e a cópia da
   extensão do Chrome ficam em `~/Library/Application Support/prospeccao-chrome`. A pasta baixada pode ir para a lixeira
   (`trash`, nunca `rm`); o guia diz o que se perde com isso (as compilações e a possibilidade de instalar de novo sem baixar
   outra vez). Os dados da pessoa não moram nela.

4. **Windows:** este caminho de download não foi medido no Windows (o `curl.exe` e o `tar` do Windows 10 em diante não foram
   provados aqui). O guia tem o caminho do Windows para o resto.

Versão nova do sistema chega como outra cópia deste repositório; esta pasta não se atualiza sozinha.
