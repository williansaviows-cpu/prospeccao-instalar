# Teste da rotina «montar-fila»

O teste desta rotina é o programa de ensaio do motor, contra o LinkedIn de mentira:

```
~/.cargo/bin/cargo run --locked --features mutantes --manifest-path motor/Cargo.toml --bin ensaio -- placar --so C60-01,C60-03,C72-11,C26-03,C19-06,C20-03,C21-01,C22-01,C64-03
```

(No Windows, `%USERPROFILE%\.cargo\bin\cargo.exe` no lugar de `~/.cargo/bin/cargo`.)

Casos que exercitam a rotina: C60-01, C60-03, C72-11, C26-03, C19-06, C20-03, C21-01, C22-01, C64-03. O C60-01 prova que ela se liga e desliga sozinha, sem mexer nas outras duas. O C60-03 e o C72-11 conferem que ela fica como estava quando, por comando, a que envia é ligada (recusado) e a que lê respostas é desligada (aceito); nenhum dos dois tenta ligá-la ou desligá-la por comando: a recusa de ligar por comando vale nas três rotinas (oitavo acréscimo à nota do gerente à D89, (am)), e os casos a medem na que envia. O C26-03 tem as três rotinas ligadas quando a pessoa aciona a chave de parar tudo e confere que nada age no LinkedIn depois dela; esta rotina não toca o canal (cartão, «o_que_faz»), e o caso não diz se a fila do dia se monta depois da chave. A verificação na nuvem (`.github/workflows/motor.yml`) roda o placar inteiro no Mac e no Windows a cada mudança no motor ou nesta pasta.
