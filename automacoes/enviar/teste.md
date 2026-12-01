# Teste da rotina «enviar»

O teste desta rotina é o programa de ensaio do motor, contra o LinkedIn de mentira:

```
~/.cargo/bin/cargo run --locked --features mutantes --manifest-path motor/Cargo.toml --bin ensaio -- placar --so C60-01,C60-03,C72-11,C26-03,C25-01,C25-02,C25-03,C25-04,C25-05,C25-06,C25-07,C25-08,C25-09,C43-01,C64-01
```

(No Windows, `%USERPROFILE%\.cargo\bin\cargo.exe` no lugar de `~/.cargo/bin/cargo`.)

Casos que exercitam a rotina: C60-01, C60-03, C72-11, C26-03, C25-01 a C25-09, C43-01, C64-01. O C60-01 prova que ela se liga e desliga sozinha, sem mexer nas outras duas. O C60-03 e o C72-11 provam, nesta rotina, que ligá-la por comando é recusado e nada muda (o C60-03 pelos dois caminhos, `prospeccao rotina ligar` e `prospeccao itens ligar --item rotina:enviar`, e também a chave de rodar sozinha), que desligá-la por comando vale (C60-03) e que na tela ligar vale: ligar é só da pessoa, na tela (oitavo acréscimo à nota do gerente à D89, (am)). A verificação na nuvem (`.github/workflows/motor.yml`) roda o placar inteiro no Mac e no Windows a cada mudança no motor ou nesta pasta.
