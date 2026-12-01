# Teste da rotina «ler-respostas»

O teste desta rotina é o programa de ensaio do motor, contra o LinkedIn de mentira:

```
~/.cargo/bin/cargo run --locked --features mutantes --manifest-path motor/Cargo.toml --bin ensaio -- placar --so C60-01,C60-03,C72-11,C26-03,C24-01,C35-01,C71-01,C71-03,C34-01
```

(No Windows, `%USERPROFILE%\.cargo\bin\cargo.exe` no lugar de `~/.cargo/bin/cargo`.)

Casos que exercitam a rotina: C60-01, C60-03, C72-11, C26-03, C24-01, C35-01, C71-01, C71-03, C34-01, e o C60-02, no ensaio da tela. O C60-01 prova que ela se liga e desliga sozinha, sem mexer nas outras duas. O C60-03 e o C72-11 provam, nesta rotina, que desligá-la por comando vale e desliga só ela (o controle dos dois casos); ligar por comando, que a (am) do oitavo acréscimo à nota do gerente à D89 recusa nas três rotinas, os dois casos tentam na que envia, não nesta. O C26-03 liga as três rotinas e aciona a chave de parar tudo: depois dela, nada age no LinkedIn, nem a resposta da IA a Carla, que responde em B, em envio direto, um segundo depois (o mutante do caso estraga a rotina que envia). O C60-02 é desta rotina e se prova no ensaio da tela, não no placar do motor: o intervalo das rotinas escolhido na tela e a conversa com novidade aberta na mesma rodada em que a lista a mostra, depois da pausa entre ações (nota do gerente à D89, (m), e nono acréscimo, (ao)); a versão 19 dos casos acrescentou o ritmo medido nos intervalos sem abertura no meio, a rodada já marcada que não se remarca e a pausa que passa do intervalo (décimo acréscimo, (ar), (at) e (as)). O ensaio da tela roda com `node aplicativo/testes/percorrer-telas.mjs`, e só o C60-02 e os vizinhos dele com `PROSPECCAO_SO_JUNCAO15=1 PROSPECCAO_J16_SO=C60,C26,PARADAS` antes do comando; até a junção 16, ele media o C60-02 da versão 18. O C60-04 (a pausa maior que o intervalo), caso novo da versão 19, ainda não tem teste. A verificação na nuvem (`.github/workflows/motor.yml`) roda o placar inteiro no Mac e no Windows a cada mudança no motor ou nesta pasta.
