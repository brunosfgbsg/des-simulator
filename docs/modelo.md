# Formato do modelo e catálogo de blocos

O modelo é um ficheiro JSON que descreve um fluxograma de blocos. O editor
gráfico grava-o e lê-o, e os motores de simulação (TypeScript e, mais tarde,
Python no browser) executam-no. A definição exata está em
[`src/model/types.ts`](../src/model/types.ts) e a validação em
[`src/model/validate.ts`](../src/model/validate.ts).

## Como o fluxograma vira uma simulação

As entidades nascem nos blocos **Criar**, seguem as ligações e saem nos blocos
**Eliminar**. O motor usa a abordagem de **planeamento de acontecimentos**:
mantém uma lista de acontecimentos futuros ordenada por instante e cada bloco
gera os acontecimentos de que precisa. Por exemplo, **Criar** planeia a próxima
chegada, **Esperar** planeia o fim do atraso e **Libertar recurso** retira a
próxima entidade da fila e planeia o seu seguimento. O mecanismo de planeamento de
acontecimentos é montado automaticamente a partir dos blocos.

## Submodelos

Um submodelo (`model.submodels`) agrupa blocos numa só caixa do editor. Os
blocos continuam em `model.blocks`, com `parent` = id do submodelo. As portas
referem-se nas ligações pelo id do submodelo e pelo nome da porta: entradas
`in1`, `in2`, … e saídas `out1`, `out2`, …

- por fora: `A → (sub, in1)` e `(sub, out1) → D`
- por dentro: `(sub, in1) → B` e `C → (sub, out1)`

A ligação que continua uma porta é sempre a que sai de `(sub, porta)`. Antes
de validar ou simular, `flattenModel` (src/model/submodels.ts) troca cada
caminho através de portas por uma ligação direta entre blocos (mantendo o id
da primeira ligação). Um motor que leia o JSON só precisa de fazer o mesmo.

## Blocos

| Bloco | Tipo JSON | Para que serve | Propriedades principais |
|---|---|---|---|
| Criar | `create` | Chegada de entidades | `interarrival` (distribuição), `firstArrival`, `batchSize`, `maxArrivals` |
| Processo | `process` | Ocupa um recurso, espera e liberta-o, numa só caixa | `action` (ocupar-esperar-libertar, ocupar-esperar, esperar-libertar, só esperar), `resourceId`, `quantity`, `duration`, fila |
| Ocupar recurso | `seize` | Espera na fila do bloco até haver unidades livres e ocupa-as | `resourceId`, `quantity`, `queueName`, `queueDiscipline` (FIFO, LIFO, por atributo) |
| Libertar recurso | `release` | Devolve unidades e serve o próximo em espera | `resourceId`, `quantity` |
| Esperar | `delay` | Atraso com duração aleatória | `duration` (distribuição) |
| Atribuir | `assign` | Calcula variáveis globais e atributos da entidade | lista de `{ target, name, expression }` |
| Decidir | `decide` | Escolhe o caminho por probabilidade ou por condição | `mode`, `branches`, `elsePort` |
| Reter | `hold` | Modos `condition`, `signal` ou `time` (cada entidade sai quando passa `maxWait` desde a sua chegada, levando consigo as primeiras da fila até `releaseCount`). Em modo condição: retém as entidades numa fila própria até a condição ser verdadeira (testada à chegada e após cada acontecimento); nessa altura liberta até `releaseCount` entidades de uma vez (expressão, por omissão 1; limitado ao tamanho da fila) | `condition`, `releaseCount`, `queueName`, `queueDiscipline` |
| Sinal | `signal` | Envia o sinal `signal` (expressão); os Reter em modo sinal (`mode: 'signal'`, código `signal` avaliado à chegada) libertam as entidades que esperam por esse código, no máximo `limit` por Reter (vazio = todas). A entidade que envia continua primeiro | `signal`, `limit` |
| Sincronizar | `match` | 2 a 5 entradas (`inputs`), cada uma com fila `<queueName>_<i>`. Quando todas as filas têm uma entidade (com o mesmo valor de `attribute`, se `matchBy: 'attribute'`), sai uma de cada, pela saída `out<i>` correspondente à entrada `in<i>`. As ligações para este bloco indicam a entrada em `toPort`. Com `group: true` saem num grupo pela saída `out1` (a da entrada 1 leva as outras; `groupTemporary: false` → as outras saem do sistema) | `inputs`, `matchBy`, `attribute`, `group`, `groupTemporary`, `queueName` |
| Juntar | `batch` | As entidades esperam na fila `queueName` até haver `size` (expressão), com o mesmo valor de `attribute` se `groupBy: 'attribute'`. Seguem como uma só: a primeira leva as outras. `temporary: true` → o Separar devolve-as; `false` → as outras saem do sistema (contam como saídas). Um lote temporário que chega a um Eliminar leva as entidades com ele. Com `early: true` o lote forma-se também, com as que houver (até `size`), quando acontece primeiro: `earlyCondition` verdadeira (testada após cada acontecimento, com a 1.ª da fila), um Sinal com o código `earlySignal` (um lote por valor do atributo, até `limit` do Sinal) ou `maxWait` desde a chegada da 1.ª entidade do lote | `size`, `groupBy`, `attribute`, `temporary`, `early`, `earlyCondition`, `earlySignal`, `maxWait`, `queueName`, `queueDiscipline` |
| Separar | `separate` | `mode: 'split'` desfaz o lote (todas seguem por `out`, primeiro o representante); `mode: 'duplicate'` cria `copies` cópias (mesmos atributos e createTime) que saem por `dup`, a original por `out` | `mode`, `copies` |
| Registar | `record` | Estatística de observação: intervalo desde um instante guardado, tempo entre passagens, valor de expressão, contagem | `statistic`, `kind` (`interval`, `timeBetween`, `expression`, `count`), `since`, `expression` |
| Eliminar | `dispose` | Saída do sistema | nenhuma |

Cada bloco que ocupa recursos (**Ocupar recurso**, ou **Processo** com ação de
ocupar) tem a sua fila. O nome da fila (`queueName`) é automático e deriva do nome do
bloco: `Fila_` seguido do nome sem acentos e com `_` no lugar dos espaços
("Cozer piza" → `Fila_Cozer_piza`). Não se edita: ao mudar o nome do bloco,
a fila e as expressões `NEF(...)` que a usam são atualizadas. Por isso os nomes
de bloco têm de ser únicos. Quando vários caminhos
se juntam no mesmo bloco (como no forno da pizaria), partilham essa fila.
Os blocos **Ocupar** e **Libertar** separados servem para quando a entidade
segura o recurso durante vários passos.

## Estatísticas calculadas automaticamente

- Filas: comprimento médio, tempo médio de espera, máximo, número de entidades.
- Recursos: utilização percentual (média de unidades ocupadas / capacidade).
- Blocos Registar: média, desvio padrão, mínimo, máximo e número de observações.
  - `interval`: TNOW − valor de um atributo/variável (`since`). Com `createTime`
    dá o tempo no sistema; com um atributo marcado antes (`inicio = TNOW` num
    Atribuir) dá o tempo entre dois pontos do fluxograma.
  - `timeBetween`: tempo entre passagens consecutivas (tempo de ciclo).
- Blocos Registar usam a média aritmética das observações.
- Estatísticas contínuas (`timeStatistics`): estado do sistema ao longo do
  tempo, com média no tempo (cada valor pesa o tempo que durou),
  mínimo e máximo, ex.: `NEF(Fila_Cozer_piza) + NRO(forno)`. O comprimento
  das filas e a utilização dos recursos usam o mesmo cálculo.
- Com várias replicações: média entre replicações e intervalo de confiança
  (t de Student, nível em `settings.confidenceLevel`, 95% por omissão).
- O warm-up (`settings.warmUp`) reinicia as estatísticas nesse instante.

## Distribuições

| Tipo | Parâmetros | Notação |
|---|---|---|
| `constant` | `value` | 5 |
| `uniform` | `min`, `max` | UNIF(min, max) |
| `exponential` | `mean` | EXPO(média) |
| `normal` | `mean`, `sd` | NORM(média, dp) |
| `lognormal` | `mean`, `sd` | LOGN(média, dp) |
| `triangular` | `min`, `mode`, `max` | TRIA(min, moda, max) |
| `erlang` | `mean`, `k` | ERLA(média, k) |
| `weibull` | `shape`, `scale` | WEIB(forma, escala) |
| `discrete` | `values: [{ value, prob }]` | DISC(...) |
| `expression` | `expr` | expressão livre |

Cada distribuição pode indicar um `stream` (fluxo de números aleatórios), o
equivalente às sementes separadas do VBA.

## Variáveis, atributos e expressões

- **Variáveis globais** (`variables`): partilhadas por todo o modelo.
- **Atributos** (`attributes`): cada entidade tem a sua cópia. Existem sempre
  `createTime` (instante de criação) e `entityType`.
- **Expressões** ([`src/model/expr.ts`](../src/model/expr.ts)): aritmética
  (`+ - * / % ^`), comparações (`== != < <= > >=`, também `=` e `<>`), lógica
  (`and or not`), funções (`min max abs floor ceil round sqrt exp ln log10
  if(c,a,b)`), `TNOW` (tempo atual) e números aleatórios (`UNIF EXPO NORM TRIA`).
- **Ajudante de expressões**: o botão ƒx ao lado de cada campo de expressão
  mostra operadores (incluindo `<=`, `>=`, `and`, `or`, `not`), atributos,
  variáveis, filas, recursos e funções, e insere-os onde está o cursor.
- **Estado do sistema** (siglas em português):
  `NEF(fila)` Número de Entidades na Fila, `NRO(recurso)` Número de Recursos
  Ocupados, `NRL(recurso)` Número de Recursos Livres e `CR(recurso)`
  Capacidade do Recurso. Ex.: `NEF(Fila_Processo_1) >= 5`. Os nomes
  antigos (NQ, NR, livres, MR) são convertidos automaticamente.
  Estatísticas acumuladas (desde o início ou desde o fim do warm-up até ao
  instante atual): filas `TMF` tempo médio na fila (média aritmética das
  esperas já terminadas), `TXF` tempo máximo na fila, `NMF` número médio na
  fila (média no tempo), `NXF` número máximo na fila, `NTF` número total que
  entrou na fila; recursos `NMO` número médio ocupados (média no tempo), `NXO`
  número máximo ocupados, `TUR` taxa de utilização (NMO / CR).

## Modelo por omissão

Ao abrir a app pela primeira vez, ou ao criar um modelo novo, aparece um
modelo base: Criar (EXPO(1)) → Processo (Recurso 1, capacidade 1, quantidade
1, TRIA(0.5, 1, 1.5)) → Eliminar, com duração 1440 e 10 replicações
(`defaultModel` em `src/model/factory.ts`).

O modelo da pizaria (`src/model/examples/pizzaria.json`) já não vem na app;
fica apenas como modelo de referência para os testes do motor.

## Modo Planeamento de Acontecimentos

O campo `mode` do modelo indica o modo de simulação: `"process"` (Fluxo do
Processo, por omissão nos modelos antigos) ou `"events"` (Planeamento de
Acontecimentos). O modo escolhe-se ao criar o modelo e não muda depois.

No modo `events` o modelo é um conjunto de rotinas. Cada bloco tem o campo
`routine` com o id do bloco que começa a sua rotina (`evStart` ou `evEvent`);
o editor mostra cada rotina num separador. As ligações só podem unir blocos da
mesma rotina e todas as saídas têm de estar ligadas: cada caminho termina num
bloco Terminar acontecimento (`evEnd`).

| Bloco | `type` | Campos |
| --- | --- | --- |
| Início | `evStart` | executado uma vez, em t = 0 |
| Acontecimento | `evEvent` | o nome é o nome do acontecimento (NAF usa o identificador) |
| Planear acontecimento | `evSchedule` | `eventId`, `delay` (distribuição), `entity` (`current`, `removed`, `new`), `entityType` |
| Inserir no ficheiro | `evInsert` | `file`, `entity` (`current`, `removed`) |
| Remover do ficheiro | `evRemove` | `file`, `which` (`first`: erro se o ficheiro estiver vazio; `current`) |
| Eliminar entidade | `evDispose` | `entity` |
| Terminar acontecimento | `evEnd` | sem saídas; termina a rotina |

Decidir, Atribuir e Registar são comuns aos dois modos (Atribuir e Registar
têm também `entity`). Neste modo o Decidir tem mais dois tipos, `mode: "queue"`
e `mode: "active"`, com o campo `file`: um ramo "Sim" com a condição por
omissão `NEF(fila) > 0` ou `NEF(ativos) < capacidade` (editável) e o senão "Não". Os ficheiros declaram-se em `files`:
`{ name, discipline, priorityAttribute?, capacity? }`, onde `capacity` é o
nome de uma variável global; com capacidade, o ficheiro é um ficheiro de ativos
(utilização no relatório; inserir com o ficheiro cheio dá erro).
