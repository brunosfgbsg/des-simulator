# Versões

Numeração vX.Y.Z: cada publicação incrementa Z; quando Z passaria de 9,
volta a 0 e incrementa Y (e o mesmo de Y para X). Ex.: v0.1.9 → v0.2.0.

## v0.8.6 (2026-12-17)
- Definições: a assinatura fica sempre em inglês ("Designed and Developed by
  Bruno S. Gonçalves"), seja qual for o idioma escolhido.

## v0.8.5 (2026-12-16)
- iPhone: as janelas (Definições, Modelos, Resultados...) já não ficam maiores
  do que o ecrã. O conteúdo desliza dentro da janela e o título com o ✕ fica
  sempre visível no topo.

## v0.8.4 (2026-12-16)
- Definições: assinatura no fundo do painel, "DES Simulator vX.Y.Z ·
  Concebido e desenvolvido por Bruno S. Gonçalves" (em inglês "Designed and
  Developed by").

## v0.8.3 (2026-12-16)
- A etiqueta do modo junto ao nome do modelo e na lista da janela Modelos
  passa a dizer "Planeamento de Acontecimentos" (em inglês "Event
  Scheduling"), em vez de "Acontecimentos"/"Events".

## v0.8.2 (2026-12-15)
- Janela Modelos reorganizada em duas partes, cada uma com uma breve
  descrição: "Um modelo: importar e exportar" e "Biblioteca: todos os modelos
  num só ficheiro".
- Sem referências ao iCloud: os botões passam a "Guardar biblioteca" e "Abrir
  biblioteca". A biblioteca pode ficar em qualquer lado; para a usar noutros
  dispositivos, basta uma pasta sincronizada na nuvem (iCloud Drive, OneDrive,
  Google Drive, Dropbox...).

## v0.8.1 (2026-12-15)
- iPhone/iPad: ao guardar no iCloud (ou exportar) pela folha de partilha, o
  iOS deixa de gravar um ficheiro .txt extra ao lado do .json (a app enviava
  também um título, que o iOS guardava como texto).

## v0.8.0 (2026-12-15)
- Modelos no iCloud a partir do computador (Chrome/Edge, também como app):
  "Guardar todos no iCloud" pergunta da primeira vez onde guardar (ex.: iCloud
  Drive) em vez de descarregar para Transferências. Depois grava sempre no
  mesmo ficheiro, substituindo-o, sem criar cópias; "Abrir do iCloud" lê esse
  mesmo ficheiro. "Escolher outro ficheiro…" muda o local.
- Ao gravar por cima do ficheiro, os modelos que só lá estão (vindos do outro
  dispositivo) mantêm-se, ficando sempre a versão mais recente de cada um.
- "Exportar atual" e a exportação de resultados/acontecimentos em CSV também
  perguntam onde guardar no computador.
- No iPhone/iPad continua a folha de partilha (o Safari não deixa a app gravar
  diretamente num ficheiro); a ajuda recomenda abrir antes de guardar.

## v0.7.9 (2026-12-15)
- A aplicação está agora também em inglês, toda ela (editor, blocos,
  propriedades, resultados, experiências, Verificar fluxo, ajuda e exemplos).
  O idioma escolhe-se em Definições › Idioma; ao mudar, a app recarrega.
- Funções nas expressões: aceitam-se sempre os nomes em português e em inglês
  (ex.: NEF ou NQ, NRL ou NFR, TMF ou AWQ, NAF ou NFE); o ƒx e os resumos
  mostram os nomes do idioma escolhido. Os modelos guardam-se sempre da mesma
  forma, por isso abrem nos dois idiomas.
- Os nomes escritos pelo utilizador não são traduzidos; só os nomes por omissão
  dos blocos novos (Fila_/Queue_, Recurso 1/Resource 1, ...).
- Planeamento de Acontecimentos: os "ficheiros de ativos" passam a chamar-se
  "ficheiros de recursos" (Resource em inglês). Os novos ficheiros chamam-se
  Recurso_<nome>; os modelos antigos com Ativo_<nome> são convertidos
  automaticamente (blocos e expressões). O Decidir do tipo "Ativo" passa a
  "Recurso (tem lugar livre?)".

## v0.7.8 (2026-12-14)
- Ligação automática: volta a ligar só quando há saídas livres (sem saídas
  livres não liga nem insere nada).
- O bloco Decidir passa a ser um losango (nos dois modos). O 1.º ramo sai
  pelo vértice da direita, o "senão"/"Não" pelo de baixo e o 2.º ramo pelo de
  cima. Modelo inicial e exemplos arrumados para o novo formato.
- iPhone: a folha de propriedades só abre com um toque simples num bloco,
  nunca ao arrastá-lo; tocar no fluxograma fora da folha fecha-a.

## v0.7.7 (2026-12-14)
- Ligação automática: se não houver saídas livres (o normal num modelo
  completo), o bloco novo é inserido a seguir ao bloco mais próximo, na
  ligação que sai dele. Antes, nesses modelos, não acontecia nada.
- Planeamento de Acontecimentos, entidade atual e retirada:
  - cada bloco mostra no canto com que entidade trabalha: A (atual),
    R (retirada), →R (Remover que cria a retirada) ou N (nova);
  - o Decidir (condição, Fila, Ativo) tem o campo "Entidade (para os
    atributos)";
  - a validação percorre cada caminho da rotina: erro ao usar a retirada antes
    de um Remover "a primeira" e ao planear, inserir ou eliminar uma entidade
    já eliminada;
  - Verificar rotinas: o cabeçalho mostra a atual e a retirada e o token leva
    "A3" e, depois de um Remover, a bolinha azul "R5";
  - Ajuda: secção "Entidade atual e entidade retirada".

## v0.7.6 (2026-12-14)
- Ligação automática: um bloco arrastado da paleta liga também a sua saída ao
  bloco mais próximo que ainda não tem ligação de entrada (para pôr um bloco
  antes de outro ou entre dois blocos desligados), além de ligar a entrada à
  saída livre mais próxima.

## v0.7.5 (2026-12-14)
- Definições › Editor (os dois modos): "Dois toques num bloco ou numa ligação
  apagam-no" e "Ligar automaticamente cada bloco novo" (à saída livre mais
  próxima; com um toque na paleta o bloco fica à direita desse bloco).
  Ambas desligadas por omissão.
- Planeamento de Acontecimentos: os blocos quadrados (Início, Acontecimento,
  Terminar acontecimento) passam a ter cerca de metade do tamanho.
- Verificar rotinas: no Terminar acontecimento o token salta para o separador
  do próximo acontecimento da lista, com a indicação "próximo: … · t = …", e a
  linha correspondente da lista de acontecimentos futuros pisca.
- Verificar rotinas: nova vista "Tabela", uma linha por acontecimento (TNOW,
  acontecimento, entidade, NEF de cada ficheiro, variáveis, lista de
  acontecimentos futuros), com exportação para Excel (CSV) e PDF.

## v0.7.4 (2026-12-14)
- Planeamento de Acontecimentos: os blocos de início das rotinas (Início e
  Acontecimento) e o Terminar acontecimento passam a ser quadrados, para se
  distinguirem logo dos outros.
- O botão Verificar fluxo chama-se "Verificar rotinas" neste modo.
- Os ficheiros de ativos novos chamam-se Ativo_1, Ativo_2… (antes Ativos_);
  o mesmo no modelo inicial e nos exemplos (Ativo_Servidor, Ativo_Caixas…).
- Sem a etiqueta "Rotinas" na faixa dos separadores.

## v0.7.3 (2026-12-14)
- O bloco "Fim de acontecimento" passa a chamar-se "Terminar acontecimento".
- Separadores das rotinas com cor própria, numa faixa "Rotinas" separada da
  barra de ferramentas: Início a azul, acontecimentos a laranja; o separador
  aberto fica preenchido.
- Verificar fluxo (acontecimentos): o botão ▶ reproduz seguido (o token
  percorre cada rotina e passa sozinho ao acontecimento seguinte); ▶| executa
  só o acontecimento seguinte, como no Fluxo do Processo.

## v0.7.2 (2026-12-14)
- Planeamento de Acontecimentos: novo bloco "Fim de acontecimento", sem
  saída, que termina a rotina e passa ao acontecimento seguinte. Todas as
  saídas têm de estar ligadas (uma saída solta é erro de validação).
- Decidir com mais dois tipos neste modo: "Fila" (escolhe a fila; condição
  por omissão: não está vazia) e "Ativo" (escolhe o ficheiro de ativos;
  condição por omissão: tem lugar livre). As condições podem ser editadas e
  as saídas chamam-se Sim e Não.
- Remover a primeira de um ficheiro vazio passa a dar erro (já não há a saída
  "Vazio"): verifica-se antes com um Decidir do tipo Fila.
- Modelo inicial e exemplos corrigidos: o Fim de serviço verifica se há fila
  antes de retirar, e todos os caminhos acabam num Fim de acontecimento.
- Inserir/Remover mostram só o nome do ficheiro.
- Verificar fluxo: um token do acontecimento percorre as ligações da rotina e
  os blocos acendem-se à medida que são executados; botão de reprodução
  automática.

## v0.7.1 (2026-12-14)
- Ajuda: novo separador "Acontecimentos" que explica o Planeamento de
  Acontecimentos (ciclo da simulação, entidade atual e retirada, ficheiros e
  ficheiros de ativos, o padrão de um servidor com fila); os blocos aparecem
  agrupados por modo; NAF nas funções
- Dois exemplos novos no modo Planeamento de Acontecimentos: Banco com 2
  caixas (M/M/2) e Oficina com inspeção e reparação (duas etapas em série).
  Os exemplos mostram o modo a que pertencem
- Documentação do formato do modelo com os blocos e ficheiros do novo modo

## v0.7.0 (2026-12-14)
- Planeamento de Acontecimentos: Verificar fluxo executa os acontecimentos um
  a um. Para cada um mostra o que a rotina fez (bloco a bloco), a lista de
  acontecimentos futuros por ordem (o próximo realçado) e as entidades em
  cada ficheiro, além das variáveis. O separador da rotina abre sozinho e os
  blocos executados ficam realçados

## v0.6.9 (2026-12-14)
- Planeamento de Acontecimentos: motor de simulação próprio. Retira da lista
  de acontecimentos futuros o mais próximo, avança TNOW e executa a rotina
  desse acontecimento bloco a bloco. Simular e Experiências já funcionam
  neste modo (Verificar fluxo chega numa próxima versão)
- Uma entidade nova planeada (ex.: próxima chegada) só nasce quando o
  acontecimento ocorre, por isso o tempo no sistema conta a partir daí
- Relatório: secções Ficheiros (tempo no ficheiro, comprimento, entradas) e
  Ficheiros de ativos (utilização = número médio no ficheiro ÷ capacidade)
- Erro com mensagem clara ao inserir num ficheiro de ativos cheio, ao usar a
  entidade retirada sem ter retirado nenhuma ou ao remover a entidade atual
  de um ficheiro onde não está
- Experiências: o atraso dos blocos Planear acontecimento pode variar
- Validação: M/M/1 e M/M/2 escritas com acontecimentos batem com a teoria e
  o modelo inicial dá os mesmos resultados nos dois modos

## v0.6.8 (2026-12-14)
- Planeamento de Acontecimentos: já se pode criar e desenhar modelos neste
  modo (simular chega numa próxima versão)
- Cada rotina tem o seu separador por baixo da barra de ferramentas: Início
  e um separador por acontecimento; "＋ Acontecimento" cria um novo tipo.
  Apagar um acontecimento apaga a sua rotina
- Blocos novos: Planear acontecimento (entidade atual, retirada ou nova),
  Inserir no ficheiro, Remover do ficheiro (a primeira, com saída "Vazio",
  ou a entidade do acontecimento) e Eliminar entidade. Decidir, Atribuir e
  Registar são comuns aos dois modos
- Ficheiros no painel do modelo: filas de espera e ficheiros de ativos com
  uma variável de capacidade; FIFO, LIFO ou por atributo. Mudar o nome de um
  ficheiro ou acontecimento atualiza blocos e expressões
- Nova função NAF(acontecimento): acontecimentos desse tipo planeados
- Modelo inicial do novo modo: o mesmo sistema do modelo por omissão
  (chegadas EXPO(1), um servidor, serviço TRIA(0.5, 1, 1.5))
- Validação própria do modo (rotinas, ficheiros, acontecimentos, ligações
  só dentro da mesma rotina; uma saída sem ligação termina a rotina)

## v0.6.7 (2026-12-14)
- Dois modos de simulação: o que existia passa a chamar-se "Fluxo do
  Processo" e prepara-se o novo modo "Planeamento de Acontecimentos"
- Novo modelo pergunta o modo de simulação; depois de criado o modelo fica
  sempre nesse modo. O modo aparece junto ao nome do modelo, no painel do
  modelo e na lista de modelos. Os modelos antigos são do Fluxo do Processo
- O Planeamento de Acontecimentos aparece na escolha como "em
  desenvolvimento" até o motor estar pronto

## v0.6.6 (2026-12-14)
- Reter: novo modo "Tempo máximo de espera", contado para cada entidade desde
  a sua chegada; com N entidades a libertar saem com ela as N − 1 primeiras da
  fila. Também disponível nas Experiências
- Sincronizar: "Juntar" passa a "Modo de sincronização"; nova opção "Juntar
  num grupo" (temporário ou permanente) em que as entidades sincronizadas saem
  juntas pela saída 1 e o Separar desfaz o grupo temporário

## v0.6.5 (2026-12-14)
- Arrastar um submodelo sem ligações por fora para cima de uma ligação
  insere-o no meio dela, como os outros blocos (entra pela Entrada 1 e sai
  pela Saída 1)

## v0.6.4 (2026-12-14)
- Verificar fluxo › Por entidade: a lista mostra só as entidades já criadas
  (com o instante de criação); ao tocar numa, aparece todo o seu percurso,
  da criação até ser eliminada (os passos que a animação ainda não mostrou
  aparecem esbatidos). O separador Tudo fica como estava

## v0.6.3 (2026-12-14)
- Retiradas as referências a entidades externas nos textos de ajuda, no
  painel do modelo, na documentação e nos comentários do código

## v0.6.2 (2026-12-13)
- iPhone ao alto: mais espaço no topo para a faixa translúcida do iOS não
  tapar a barra de botões
- A página fica presa ao ecrã: ao rodar o iPhone de horizontal para vertical
  já não fica deslocada para cima (barra por baixo da barra de estado)

## v0.6.1 (2026-12-13)
- Definições › Verificar fluxo: opção "Realçar os blocos durante a
  verificação". Ativa (por omissão) mantém a moldura amarela no bloco ativo
  e esbate os blocos sem entidades; desativa deixa o fluxograma com o
  aspeto normal

## v0.6.0 (2026-12-13)
- AHP: a escala de Saaty passa a ter só 1, 5 e 9. Cada par de indicadores
  tem cinco botões (9 · 5 · 1 · 5 · 9): à esquerda favorece o primeiro, à
  direita o segundo. Comparações antigas com 3 ou 7 são arredondadas para o
  valor mais próximo

## v0.5.9 (2026-12-13)
- Experiências: novo separador "7 AHP". Os indicadores escolhidos no
  separador Decisão comparam-se dois a dois na escala de Saaty (1 a 9),
  com um cursor por par; a app calcula os pesos (vetor próprio principal)
  e a razão de consistência (aceitável abaixo de 10%)
- Os cenários são comparados em cada indicador a partir dos resultados
  simulados (melhor contra pior = 9); ranking pela prioridade global, com a
  contribuição de cada indicador e a % de replicações em 1.º lugar
- Botão para usar os pesos do AHP no separador Decisão
- iPad ao alto: nomes curtos dos separadores, para caberem todos

## v0.5.8 (2026-12-13)
- Experiências: novo separador "6 Decisão" (suporte à decisão). Escolhem-se
  os indicadores que contam, o peso de cada um (soma 100%, com "Pesos
  iguais" e "Ajustar para 100%") e se é melhor menos ou mais
- Cada indicador é convertido numa nota de 0 a 1 entre os cenários (melhor =
  1, pior = 0); a pontuação (0–100) é a soma das notas × pesos e dá o
  ranking dos cenários, com os pontos de cada indicador
- Robustez: o cálculo repete-se em cada replicação (mesmas sementes) e
  mostra em que % das replicações cada cenário fica em 1.º lugar

## v0.5.7 (2026-12-13)
- Experiências: o título e a barra dos separadores ficam sempre visíveis no
  topo da janela
- Comparação: indica um único melhor cenário por indicador (★ Melhor); os
  outros ficam "≈ Empatado" (sem diferença significativa para o melhor) ou
  "▼ Pior"; resumo "Melhor cenário por indicador" no topo
- Evoluções gráficas: barras verticais, com o IC e o valor de cada cenário
- Resultados (normais e das Experiências): as colunas têm a mesma largura em
  todas as secções e o deslocamento horizontal de uma secção é seguido pelas
  outras

## v0.5.6 (2026-12-13)
- Modelos › iCloud: instruções mais claras para não acumular cópias (o
  ficheiro tem sempre o mesmo nome; escolher Substituir quando o iOS
  perguntar; apagar cópias "… 2.json" na app Ficheiros). Ao abrir pode
  escolher-se vários ficheiros e fica a versão mais recente de cada modelo

## v0.5.5 (2026-12-13)
- Submodelos: selecione blocos e toque em "▦ Agrupar" para os juntar numa
  só caixa, com entradas à esquerda e saídas à direita (criadas a partir das
  ligações que entravam e saíam do grupo). Sem seleção, o botão cria um
  submodelo vazio
- "Abrir" (ou dois toques na caixa) mostra o conteúdo; a barra no topo indica
  o caminho e "‹ Voltar" sobe um nível. Pode haver submodelos dentro de
  submodelos
- Painel do submodelo: nome, descrição, nomes das entradas e saídas, + / −
  portas, lista dos blocos lá dentro, Desagrupar e Apagar
- Copiar, colar, duplicar, desfazer e Alinhar funcionam com submodelos
- A simulação, o Verificar fluxo (as entidades dentro de um submodelo
  fechado aparecem na caixa, com o contador "lá dentro"), as filas, as
  expressões e as Experiências (parâmetros com o caminho, ex.:
  "Linha A › Montar") funcionam como se os blocos estivessem no modelo
  principal: os resultados são iguais
- Ajuda: explicação dos submodelos

## v0.5.4 (2026-12-13)
- Ao tocar num campo, o valor fica todo selecionado: basta escrever o novo
  valor, sem apagar o anterior (exceto nos campos de expressão)

## v0.5.3 (2026-12-13)
- Experiências: as linhas dos cenários (incluindo a Base) podem ser
  reordenadas com ↑ ↓; os resultados, os gráficos e a comparação seguem
  sempre a ordem e os nomes atuais, sem ser preciso simular de novo

## v0.5.2 (2026-12-13)
- Botão Experiências em roxo, no mesmo estilo de Simular e Verificar fluxo
- A janela de Experiências (tal como a de resultados) bloqueia toques e
  deslocamentos no resto da app, também no iPhone

## v0.5.1 (2026-12-13)
- Experiências: também se podem variar o tempo máximo de espera do Juntar
  flexível, o número de cópias do Separar (duplicar) e as entidades a
  libertar do Reter

## v0.5.0 (2026-12-13)
- Novo botão "Experiências" (ao lado de Verificar fluxo), com 5 separadores:
  1. Parâmetros: capacidades dos recursos, durações, tempos entre chegadas,
     quantidades, probabilidades dos Decidir, tamanho dos lotes e valores
     iniciais das variáveis e atributos, cada um com caixa para escolher
  2. Cenários: uma linha por cenário (a Base usa os valores do modelo);
     acrescentar, duplicar, ordenar e apagar cenários; "Simular cenários"
  3. Resultados: média ± IC de todos os indicadores, uma coluna por cenário
  4. Evoluções gráficas: barras por cenário com o IC; "+ Indicador" junta
     qualquer valor do relatório ou uma expressão calculada no fim de cada
     replicação (ex.: TMF(fila) * 60)
  5. Comparação: números aleatórios comuns (mesmas sementes em todos os
     cenários), IC da diferença com t emparelhado e correção de Bonferroni;
     ▲ melhor, ▼ pior, = sem diferença significativa
- Cenários, parâmetros e indicadores ficam guardados no modelo; os últimos
  resultados dos cenários ficam no dispositivo
- iPhone: barra de cima mais compacta (o estado do modelo mostra só ✓)

## v0.4.9 (2026-12-13)
- Com a janela de resultados aberta, o resto da app deixa de responder a
  toques e a deslocamentos (o fundo escurecido cobre a app toda); a janela
  continua centrada na área de modelação

## v0.4.8 (2026-12-13)
- Juntar: a lista "Formar o lote" passa a ser uma caixa "Flexível"; só
  quando está marcada aparecem a condição, o sinal e o tempo máximo de espera

## v0.4.7 (2026-12-13)
- Corrigido: ao mudar o Separar para Duplicar, a saída "Cópias" não aceitava
  ligações. O editor volta a medir os pontos de ligação sempre que as portas
  de um bloco mudam (também nas entradas do Sincronizar e nos ramos do Decidir)

## v0.4.6 (2026-12-13)
- Juntar: opção "Completo ou antes" — o lote forma-se também com as
  entidades que estiverem à espera quando acontecer primeiro: uma condição
  verdadeira, um sinal de um bloco Sinal, ou o tempo máximo de espera desde a
  chegada da primeira entidade do lote
- Construtor de expressões: separador "Sinais" com os códigos usados no
  modelo (onde são enviados e esperados)

## v0.4.5 (2026-12-13)
- Novo bloco Juntar (Batch): forma lotes de N entidades (número ou
  expressão), opcionalmente só com o mesmo valor de um atributo. O lote segue
  como uma só entidade (a primeira da fila leva as outras). Temporário: o
  Separar devolve as originais; permanente: as outras saem do sistema
- Novo bloco Separar: desfaz um lote temporário ou duplica a entidade (as
  cópias saem pela saída "Cópias", a original pela "Original")
- Verificar fluxo mostra as entidades que estão dentro de um lote

## v0.4.4 (2026-12-13)
- Novo bloco Sincronizar (Match): 2 a 5 entradas, cada uma com a sua fila
  (Fila_<nome>_1, _2, …). Quando há uma entidade em cada fila saem todas ao
  mesmo tempo, cada uma pela saída com o número da sua entrada. Modo "mesmo
  valor de atributo" para juntar só entidades do mesmo pedido/encomenda
- Ligações com entrada escolhida (entradas numeradas no bloco); verificar
  fluxo explica a espera e a sincronização; ajuda do bloco
- Mudar o nome de um bloco atualiza também TMF/TXF/NMF/NXF/NTF nas expressões
  (antes só NEF)

## v0.4.3 (2026-12-13)
- Modelos: secção iCloud para passar os modelos entre o iPad e o iPhone.
  "Guardar todos no iCloud" cria o ficheiro "DES Simulator - modelos.json"
  (Guardar em Ficheiros › iCloud Drive); "Abrir do iCloud" junta os modelos
  desse ficheiro aos do dispositivo, ficando a versão mais recente de cada um
  (nada é apagado). Mostra a data da última cópia e quantos modelos mudaram
- Importar ficheiro aceita também o ficheiro com todos os modelos
- Gravar um modelo sem alterações já não muda a sua data

## v0.4.2 (2026-12-13)
- Resultados com separadores Tabelas e Gráficos. Os gráficos mostram ao longo
  do tempo o número em cada fila, as unidades ocupadas de cada recurso e as
  entidades no sistema (média das replicações, opcionalmente cada replicação),
  com a média móvel de Welch (janela w ajustável) e o warm-up atual marcado
- Ajuda integrada (botão "? Ajuda"): primeiros passos, todos os blocos, todas
  as funções das expressões (NEF, TMF, NRO, TUR, ...), leitura dos resultados
  e método de Welch
- Três modelos de exemplo para demonstrações, abertos a partir da Ajuda:
  Banco com 2 caixas (M/M/2 com valores teóricos), Oficina com urgências
  (prioridades) e Call center com desistências (condição com NEF)

## v0.4.1 (2026-12-13)
- Bloco Reter: opção "Esperar por" Condição ou Sinal. Em modo sinal, a
  entidade fica retida até receber o código de sinal indicado (número ou
  expressão, pode usar atributos)
- Novo bloco Sinal: envia um código de sinal e liberta as entidades que
  esperam por ele nos Reter (máximo por Reter opcional; vazio = todas)

## v0.4.0 (2026-12-13)
- Bateria de validação do motor (src/engine/validation.test.ts), que corre em
  cada publicação: M/M/1 (ρ = 0,5, 0,8, 0,9), M/M/2, M/M/3, M/D/1, M/U/1,
  M/T/1, M/E3/1 (Pollaczek-Khinchine), filas em série, encaminhamento por
  probabilidade, M/M/1/K com desistência por NEF, lei de Little, equivalência
  Processo = Ocupar+Esperar+Libertar, casos determinísticos (lotes, instante
  final, warm-up, prioridade por atributo) e cobertura dos IC a 95%
- Resultados em docs/validacao.md

## v0.3.9 (2026-12-13)
- Motor: guarda a evolução no tempo (200 intervalos, incluindo o warm-up) do
  comprimento de cada fila, das unidades ocupadas de cada recurso e do número
  de entidades no sistema, em cada replicação (base do separador Gráficos e
  do método de Welch)

## v0.3.8 (2026-12-13)
- Correção: a caixa "Máximo de chegadas" do bloco Criar pode voltar a ficar
  vazia (sem limite). Antes, ao apagar o número, o valor antigo mantinha-se
- O mesmo para o campo opcional "Fluxo aleatório" das distribuições

## v0.3.7 (2026-12-13)
- Atribuir: cada atribuição num cartão, com tipo e nome numa linha e o novo
  valor a toda a largura na linha seguinte (sem o sinal =)

## v0.3.6 (2026-12-13)
- Largar um bloco sem ligações (novo da paleta ou já existente) em cima de
  uma ligação insere-o no meio: A → bloco → B, com espaço aberto à direita;
  a ligação fica realçada a laranja enquanto se arrasta

## v0.3.5 (2026-12-12)
- Sem placeholders nas caixas de texto: o construtor de expressões e os
  campos começam vazios (saíram os exemplos da pizaria)
- Exemplos nas ajudas passam a usar o modelo base (Recurso_1, Fila_Processo_1)

## v0.3.4 (2026-12-12)
- Bloco Reter: novo parâmetro "Entidades a libertar" (número ou expressão,
  por omissão 1). Quando a condição é verdadeira saem até esse número de
  entidades de uma vez, por ordem da fila; se a fila tiver menos, saem todas

## v0.3.3 (2026-12-12)
- Botão Verificar fluxo em amarelo torrado suave

## v0.3.2 (2026-12-12)
- Correção no motor: os acontecimentos que ocorrem exatamente no instante
  final (ex.: um fim de serviço em t = duração, que tira a entidade seguinte
  da fila) passam a ser processados antes do fim da simulação. Antes, o fim
  era processado primeiro e a espera dessa entidade não era registada

## v0.3.1 (2026-12-12)
- Janela dos resultados centrada sobre a área do fluxograma (iPad e
  computador)

## v0.3.0 (2026-12-12)
- O modelo da pizaria deixa de vir na app (sai o botão "Exemplo da pizaria")
- Modelo por omissão (ao abrir pela primeira vez e em "Novo modelo"): Criar
  EXPO(1) → Processo (Recurso 1, capacidade 1, quantidade 1,
  TRIA(0.5, 1, 1.5)) → Eliminar; duração 1440, 10 replicações

## v0.2.9 (2026-12-12)
- O identificador dos recursos passa a ser gerado a partir do nome (sem
  espaços nem acentos, ex.: "Forno a lenha" → Forno_a_lenha) e deixa de ser
  editável; ao mudar o nome, os blocos e as expressões (NRO, NRL, CR, NMO,
  NXO, TUR) são atualizados automaticamente
- Os modelos existentes são convertidos ao abrir

## v0.2.8 (2026-12-12)
- iPhone: a paleta de blocos volta a deslizar (ao alto para os lados, deitado
  para cima e para baixo); arrastar um bloco é o gesto na outra direção

## v0.2.7 (2026-12-12)
- iPhone ao alto: janelas em ecrã quase inteiro e sempre dentro do ecrã;
  barra de cima numa só linha
- iPhone deitado: barra de cima compacta, paleta só com ícones à esquerda e
  painel como gaveta à direita; janelas cabem na altura
- Altura da app acompanha as barras do Safari (100dvh) e o entalhe
- Verificar fluxo no iPhone: esconde a paleta para dar espaço

## v0.2.6 (2026-12-12)
- Verificar fluxo: as entidades deslocam-se ao longo do traçado das
  ligações/setas (incluindo as curvas), em vez de em linha reta

## v0.2.5 (2026-12-12)
- Ajudante de expressões: teclas 0 a 9 e ponto decimal junto aos operadores

## v0.2.4 (2026-12-12)
- Ajudante de expressões (ƒx) abre numa janela centrada, com a expressão em
  cima e botão Concluído; já não estica o painel nem sai do ecrã

## v0.2.3 (2026-12-12)
- Novas funções de estatística nas expressões (acumuladas desde o início ou
  o fim do warm-up): filas TMF (tempo médio), TXF (tempo máximo), NMF (número
  médio, média no tempo), NXF (número máximo), NTF (total que entrou);
  recursos NMO (número médio ocupados), NXO (máximo ocupados), TUR (taxa de
  utilização)
- Ajudante de expressões agrupa as funções em "Filas de espera" e
  "Recursos" e explica a função escolhida

## v0.2.2 (2026-12-12)
- Ajudante de expressões: em "Estado do sistema" a função NEF vem escolhida
  à partida, para a lista de filas aparecer logo; NEF, NRO, NRL e CR também
  aparecem no separador "Funções"

## v0.2.1 (2026-12-12)
- Verificar fluxo: as filas acumulam por cima do bloco respetivo, só até à
  largura do bloco, com um contador do tamanho da fila em tempo real
- Recursos ocupados / capacidade por baixo de cada bloco que usa recursos
  (barra que enche; fica vermelho quando está tudo ocupado)
- Entidades em processamento aparecem dentro do bloco
- Os blocos sem entidades ficam esbatidos durante a verificação

## v0.2.0 (2026-12-12)
- Botão "Verificar fluxo" ao lado de Simular: as entidades percorrem o
  fluxograma animadas, com relógio da simulação, pausa, passo a passo e
  regulador de velocidade (0,25 a 100 unidades de tempo por segundo)
- Log organizado por entidade (ou tudo em ordem cronológica): blocos e
  ligações percorridos, recursos ocupados e libertados, tempos sorteados,
  filas e motivo da espera, e em cada Decidir a condição testada com os
  valores e o resultado (VERDADEIRO/FALSO) ou o número sorteado
- Se o percurso encontrar um problema (ex.: saída não ligada) mostra-o
- Novo bloco Reter: retém as entidades numa fila própria até uma condição ser
  verdadeira e deixa-as passar uma de cada vez
- A janela de resultados fecha ao tocar fora dela

## v0.1.9 (2026-12-12)
- Bloco "Resultados" na paleta (secção Análise, não se arrasta): abre os
  últimos resultados do modelo sem voltar a simular
- Os resultados ficam guardados por modelo no dispositivo
- Aviso quando o modelo foi alterado depois da última simulação, com botão
  para simular de novo (mover blocos ou mudar o nome não conta como alteração)

## v0.1.8 (2026-12-12)
- Definições → Aspeto: modo Claro, Escuro ou Automático (segue o iPad/iPhone)

## v0.1.7 (2026-12-12)
- "Fluxo aleatório" escondido nas distribuições; pode ser ativado nas
  definições do modelo (Avançado: mostrar fluxos aleatórios)

## v0.1.6 (2026-12-12)
- Funções de estado com siglas em português: NEF (Número de Entidades na
  Fila), NRO (Número de Recursos Ocupados), NRL (Número de Recursos Livres),
  CR (Capacidade do Recurso). Os nomes antigos são convertidos sozinhos.
- Ajudante de expressões modular: separador "Estado do sistema" onde se
  escolhe primeiro a função e depois a fila ou o recurso

## v0.1.5 (2026-12-12)
- iPad (app instalada): barra superior desce para baixo da faixa translúcida
  do iPadOS
- Fluxograma sempre com fundo claro, mesmo com o modo escuro do iPad

## v0.1.4 (2026-12-12)
- iPad: espaço reservado no topo e à esquerda da barra superior, para não
  ficar tapada pela barra de estado nem pelos botões de janela

## v0.1.3 (2026-12-12)
- Grelha do fluxograma muito mais esbatida

## v0.1.2 (2026-12-12)
- Arrastar blocos da paleta para o fluxograma também com o dedo (iPhone/iPad);
  tocar continua a pôr o bloco no centro
- Filas com nome automático: Fila_<nome do bloco>, não editável; ao mudar o
  nome do bloco, as expressões NQ(...) são atualizadas. Nomes de bloco únicos
- Ferramentas do fluxograma: seleção múltipla, selecionar tudo, duplicar,
  copiar/colar, apagar, alinhamento automático, grelha magnética
- Ligações: pegas maiores ao toque, etiquetas com a percentagem/condição nas
  saídas do Decidir
- Blocos com aviso de problemas, lista de problemas no painel do bloco,
  indicação da fila; separadores Bloco/Modelo no painel lateral
- Painel do modelo com a lista de filas de espera
- Vários modelos guardados no dispositivo (Modelos: novo, abrir, duplicar,
  apagar, importar, exportar com a folha de partilha do iOS)
- Barra de cima já não fica tapada pela barra de estado do iPad

## v0.1.1 (2026-12-12)
- Motor de simulação por planeamento de acontecimentos, num Web Worker
- Botão Simular: replicações, warm-up, intervalos de confiança (t de Student)
- Relatório: entidades, filas, recursos, registos, estatísticas contínuas e
  variáveis; valores por replicação; exportação CSV
- Validado contra as filas M/M/1 e M/M/2 (docs/motor.md)

## v0.1.0 (2026-12-12)
- Editor gráfico de blocos (Criar, Processo, Decidir, Atribuir, Ocupar,
  Libertar, Esperar, Registar, Eliminar), adaptado a iPad e iPhone
- Ajudante de expressões (ƒx) com operadores, atributos, variáveis, filas,
  recursos e funções
- Registar: intervalo desde atributo/variável, tempo entre passagens,
  expressão, contagem; estatísticas contínuas no tempo
- App offline instalável (PWA) publicada no GitHub Pages
- Definições com versão instalada e botão "Procurar atualizações"
