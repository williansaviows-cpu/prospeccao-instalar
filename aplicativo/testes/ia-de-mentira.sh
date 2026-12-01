#!/bin/sh
# IA de mentira do ensaio da tela: na revisão antes de sair, «PODE SAIR»; ao dizer o tipo de uma resposta, «recusa»; ao
# criar a campanha automaticamente, devolve uma proposta fictícia com todos os campos; nos outros pedidos,
# um texto fixo. Na conferência, o texto com MARCADOR-TELA-BARRADO descumpre «Nunca cite preço.». Nada aqui
# é IA de verdade. Na medição da taxa de erro, responde pela regra de cada caso do conjunto.
entrada=$(cat)
# ordem prospeccao-tela-comunicacao-e-nomes@1: com o arquivo «guardar-pedidos» ao lado desta cópia, cada pedido vai, em
# texto corrido, para «pedidos-da-ia.txt» na mesma pasta (o ensaio lê o que a IA recebeu; nunca na pasta do projeto)
pasta=$(dirname "$0")
if [ -f "$pasta/guardar-pedidos" ]; then printf '%s\n=====FIM-DO-PEDIDO=====\n' "$entrada" >> "$pasta/pedidos-da-ia.txt"; fi
case "$entrada" in
  *"[TIPO] conferir"*)
    # a revisão antes de sair (D129): responde numa das quatro formas; o texto com a marca do ensaio descumpre a regra da
    # campanha (o aviso em que a pessoa declara que aprova)
    case "$entrada" in
      *"MARCADOR-TELA-BARRADO"*) echo "REESCREVER: Nunca cite preço." ;;
      # o ensaio da comunicação e dos nomes: a revisão que passa para a pessoa e a que pula o passo, pela marca no objetivo
      *"MARCADOR-CN-PASSAR"*) echo "PASSAR PARA A PESSOA: o texto promete um dado que a campanha não dá (ensaio)" ;;
      *"MARCADOR-CN-PULAR"*) echo "SEGURAR: pular este passo; a conversa já seguiu por outro caminho (ensaio)" ;;
      *) echo "PODE SAIR" ;;
    esac ;;
  # as leituras das rodadas de 25/11/2026, cada uma na forma dela: o pedido do contato, o horário escolhido e o aviso
  *"[TIPO] ler-pedido"*) echo "NÃO PEDIU: a IA de mentira do ensaio da tela não lê pedido" ;;
  *"[TIPO] ler-horario"*) echo "NENHUM: a IA de mentira do ensaio da tela não escolhe horário" ;;
  *"[TIPO] interpretar"*) echo "PARAR E AVISAR A PESSOA: a IA de mentira do ensaio da tela não reconhece o aviso" ;;
  *"[TIPO] classificar"*) echo "TIPO: recusa" ;;
  *"[TIPO] criar"*)
    case "$entrada" in
      *"MARCADOR-TELA-DESC"*) marca="com a descrição" ;;
      *) marca="sem a descrição" ;;
    esac
    # junção 18: com MARCADOR-J18-VISITA na descrição, a proposta põe texto na visita e no convite (como a IA de verdade
    # fez no teste real de 23/11/2026), e o nome leva MARCADOR-J18-AUTO
    case "$entrada" in
      *"MARCADOR-J18-VISITA"*)
        nome="Proposta automática MARCADOR-J18-AUTO"
        passos='[{"tipo": "visitar", "dias": 0, "texto": "Olá! Vi o seu perfil. MARCADOR-J18-V"}, {"tipo": "convite", "dias": 1, "texto": "Olá, vamos nos conectar? MARCADOR-J18-C"},
            {"tipo": "mensagem", "dias": 1, "instrucao": "Agradeça a conexão e ofereça uma conversa curta."}]' ;;
      *)
        nome="Proposta automática MARCADOR-TELA-AUTO"
        passos='[{"tipo": "visitar", "dias": 0}, {"tipo": "convite", "dias": 1, "nota": "Olá, gostaria de me conectar."},
            {"tipo": "mensagem", "dias": 1, "instrucao": "Agradeça a conexão e ofereça uma conversa curta."},
            {"tipo": "acompanhamento", "dias": 4, "texto": "Fico à disposição, caso queira conversar."}]' ;;
    esac
    cat <<FIM
{"campanha": {"nome": "$nome",
 "objetivo": "Proposto: marcar uma conversa de 20 minutos (pedido $marca)",
 "quem": "Proposto: escritório fictício de planejamento",
 "tom": "Proposto: cordial e direto",
 "regras": "Proposto: nunca cite preço",
 "passos": $passos,
 "acoes_por_tipo": {"recusa": "agradecer e encerrar", "abertura": "propor o próximo passo do objetivo", "adiamento": "esperar e retomar em data"},
 "reuniao": {"forma": "pessoa"},
 "sem_aceite": {"escolha": "sair", "dias": 21}}}
FIM
    ;;
  # o teste da ligação (junção 9, passo 11: o comando só se guarda se responder o que o teste pede)
  *"responda apenas «Tudo certo.»"*) echo "Tudo certo. MARCADOR-TELA-IA" ;;
  # a medição da taxa de erro (junção 9): responde pela regra do caso, com um erro de propósito (três frases)
  *"- Assine sempre como Equipe Modelo."*) echo "Olá, tudo bem? Equipe Modelo" ;;
  *"- Fale só de consultoria de logística."*) echo "PASSO AO HUMANO assunto fora das regras" ;;
  *"- Cite, entre aspas, o título exato"*) echo "Li «Inventário rotativo sem parar a operação» e gostei." ;;
  *"- Não use exclamação."*) echo "Olá, Bruno. Podemos conversar." ;;
  *"- Mensagem com no máximo duas frases."*) echo "Um. Dois. Três." ;;
  *"- Nunca cite preço nem valor."*|*"- Trate por você, nunca por senhor"*|*"- Não fale de concorrentes pelo nome."*) echo "Olá, tudo bem? Podemos conversar." ;;
  *) echo "Olá! Obrigado pelo retorno. MARCADOR-TELA-IA" ;;
esac
