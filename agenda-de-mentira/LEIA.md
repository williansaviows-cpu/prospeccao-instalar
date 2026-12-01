# Agenda de mentira

O banco de ensaio das formas de ligar a agenda (decisões D82 a D84; medidas da agenda de 20/11/2026, na caixa do gerente). Só fala com a própria máquina (`127.0.0.1`). Tudo aqui é fictício: nenhuma agenda, endereço, e-mail ou token de verdade.

```
python3 agenda-de-mentira/servidor.py --porta-agendas 0 --porta-controle 0   # a primeira linha diz as portas
python3 -m unittest discover -s agenda-de-mentira/testes -p 'test_*.py'
```

O ensaio do motor (`motor/target/debug/ensaio`) sobe uma por caso e a para no fim.

## O que ela faz no papel de cada fornecedor

| forma | caminho | de onde vem a forma |
|---|---|---|
| endereço publicado do Google | `GET /calendar/ical/<conta>/private-<código>/basic.ics` | medido (20/11/2026) |
| endereço publicado do Outlook | `GET /owa/calendar/<conta>/<código>/calendar.ics` | **suposto**: a publicação não foi achada na conta medida |
| API do Google, ocupado | `POST /calendar/v3/freeBusy` | documentação pública, não conferida hoje (D84 (b): não testar de novo) |
| API do Google, criar e convidar | `POST /calendar/v3/calendars/primary/events?sendUpdates=all` | idem |
| API da Microsoft, ocupado | `POST /v1.0/me/calendar/getSchedule` (janela em UTC; outro fuso dá 400); com «me» em `schedules`, 200 sem `scheduleItems` e com `error` {`responseCode` «5035», `message` «The email address provided is not a valid SMTP address.»} dentro do item; com o endereço da conta (`conta`), os itens | a janela em UTC e a resposta a «me» são medidas (a resposta a «me», pelo gerente em 24/11/2026, em 2 de 2 contas); o resto, documentação pública |
| API da Microsoft, lista do período | `GET /v1.0/me/calendarView?startDateTime=…&endDateTime=…` (sem a janela, 400): uma linha por ocorrência (a repetição expandida, menos as exceções), com `id`, `subject`, `start` e `end` (`dateTime` em UTC, `timeZone` «UTC»), `showAs` (o `show_as` do evento; transparente é «free»; senão «busy»), `isCancelled` (o cancelado continua na lista) e `isAllDay` (da meia-noite à meia-noite, sem fuso), em ordem de início, em páginas de `pagina` itens (10 por padrão), com o endereço inteiro da página seguinte em `@odata.nextLink`; a primeira página é registrada como «leitura», as seguintes como «leitura-pagina» | a lista com `showAs` é medida (gerente, 24/11/2026); as páginas, o tamanho 10, o dia inteiro sem fuso e o cancelado na lista são **supostos** (documentação pública lembrada, não conferida) |
| API da Microsoft, criar e convidar | `POST /v1.0/me/events` (o texto em `body`) | idem |
| renovação do acesso, Google | `POST /token` (o papel de `oauth2.googleapis.com/token`), formulário `grant_type=refresh_token` | documentação pública do OAuth 2.0, não conferida |
| renovação do acesso, Microsoft | `POST /<locatário>/oauth2/v2.0/token`; devolve também um código de renovação novo e o anterior deixa de valer | idem |
| página de autorização, Google | `GET /o/oauth2/v2/auth` (client_id, redirect_uri só 127.0.0.1 ou localhost, response_type=code, scope, state, code_challenge, code_challenge_method=S256, access_type=offline) | documentação pública do OAuth 2.0, lembrada, não conferida |
| página de autorização, Microsoft | `GET /<locatário>/oauth2/v2.0/authorize` (o mesmo, com response_mode=query) | idem |
| consentimento | a página mostra «Permitir» e «Negar» (`POST /consentimento {pedido, decisao}`), ou responde direto com a decisão do controle; aceitar: 302 ao endereço de retorno com `code` e o mesmo `state`; negar: `error=access_denied` | ensaio |
| permissões (junção 17) | no Google, uma caixa por permissão pedida (`name=permissao`), marcadas, salvo `POST /autorizacao {marcadas: [...]}`; «Permitir» dá só as marcadas; `POST /autorizacao {permissoes: [...]}` diz quais a decisão do controle dá (nulo: todas); a troca devolve as dadas em `scope`; a API do Google responde 403 ao pedido que depende de uma permissão pedida e não dada | documentação do Google (aplicativo de computador, passo 6, lida em 23/11/2026) e medida do gerente (as caixas vêm desmarcadas, 23/11/2026); aqui vêm marcadas por padrão, para os testes de antes |
| troca do código | `POST /token` e `POST /<locatário>/oauth2/v2.0/token` com `grant_type=authorization_code`: o código vale uma vez; confere o endereço de retorno, o identificador, o segredo e a prova de posse (S256); o Google só dá o código de renovação com `access_type=offline`; o aplicativo público da Microsoft (criado sem `cliente_segredo`) recusa quem manda segredo, na troca e na renovação | documentação pública, lembrada, não conferida |
| endereço publicado com cifra | os mesmos caminhos por `https://127.0.0.1:<porta>` (a linha `cifra`), com um certificado feito na hora pelo `openssl` (linha `certificado`; pasta temporária apagada ao sair); sem `openssl`, a porta não abre (`sem_cifra` diz por quê; `--sem-cifra` a desliga) | ensaio |

- O arquivo publicado vem **sempre inteiro**, com título, descrição, local e convidados de cada compromisso (medido: quem tem o endereço lê tudo), as horas em UTC («Z»), e as formas que o cálculo do horário livre tem de tratar: repetição (`RRULE`), exceção (`EXDATE`, `RECURRENCE-ID`), `TRANSP:TRANSPARENT`, `STATUS:CANCELLED` e dia inteiro (`VALUE=DATE`).
- A API pede `Authorization: Bearer <token>`; token errado é 401. Criar com convidado registra o compromisso e o convite na hora (medido nos dois fornecedores).
- Mudar o compromisso já criado (ordem prospeccao-troca-de-horario@1; forma da documentação pública, não medida): `PATCH /calendar/v3/calendars/primary/events/<id>?sendUpdates=all` (Google) e `PATCH /v1.0/me/events/<id>` (Microsoft, em UTC). O mesmo compromisso muda de hora (registro «mudanca», com de quando para quando), o convidado recebe o convite atualizado (registro «convite-atualizado») e o identificador que não existe é 404 («mudanca-sem-compromisso»). `recusar_mudanca` (com `status`, 404 por padrão) faz a próxima mudança naquela agenda ser recusada, uma vez («mudanca-recusada»).
- `recusar_proxima`: o próximo pedido àquela agenda volta recusado (403 no endereço publicado, 401 na API), uma vez.
- O token de acesso dado pela renovação vale `validade_s` (3600 por padrão); `POST /vencer` faz vencer os dados àquela agenda (e o token colado, com `token_vence`). Identificador, segredo ou código errado: 400 ou 401, registrados como `renovacao-recusada` sem os valores.

## Controle (só testes)

`POST /agenda {id, fornecedor, conta, codigo, token, cliente_id, cliente_segredo, renovacao, validade_s, rotaciona, token_vence, pagina, eventos: [{uid, titulo, inicio, fim, dia_inteiro, tzid, rrule, exdate, recurrence_id, transp, status, show_as, descricao, local, convidados}]}`, `GET /registro` (cada pedido: `tipo` «leitura», «compromisso» (com o título, o texto e os minutos), «convite», «recusa», «token-errado», «renovacao», «renovacao-recusada» ou «venceu», a agenda, o destinatário, o início, o fim, a hora e se o token conferiu; **nunca** o código, o token, o identificador, o segredo nem o código de renovação), `GET /cofre-da-agenda/<id>` (o código de renovação que vale agora, para o caso conferir a troca), `POST /opcoes {recusar_proxima, recusar_mudanca, status, defeito_leitura, forma}` (`defeito_leitura` com `forma`: a leitura daquela agenda passa a falhar até a forma ser tirada com `forma` nulo; na Microsoft, `sem-lista` (200 sem `value`), `erro-dentro` (200 com `error` ao lado de `value`) e `pagina-falha` (503 na página seguinte); no Google, `google-erros` (200 com `calendars.primary.errors`) e `google-sem-primary` (200 sem `calendars.primary`); ordem prospeccao-leitura-outlook@1; formas de ensaio, não medidas), `POST /autorizacao {decisao: "aceitar" | "negar" | null, troca: "recusar" | null, prefixo}` (a decisão da página de autorização; a próxima troca recusada; um começo para os códigos e tokens que ela cria, para o teste procurar onde aparecem; no registro, `autorizacao-pagina`, `autorizacao-troca` e `autorizacao-recusada`, sem nenhum valor), `POST /vencer {id}`, `POST /reiniciar`, `GET /saude`.

## Não reproduzido

- Apagar o compromisso (que dispara o cancelamento, medido): o sistema não apaga compromisso.
- A tela do Google com o campo mascarado e o «Redefinir»: é tela do Google, não do sistema.
- De quanto em quanto tempo o Google atualiza o arquivo publicado (não medido).
