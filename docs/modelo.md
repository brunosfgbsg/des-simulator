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
próxima entidade da fila e planeia o seu seguimento. É o mesmo mecanismo da
classe BSF do VBA, mas montado automaticamente a partir dos blocos.

## Blocos

| Bloco | Tipo JSON | Para que serve | Propriedades principais |
|---|---|---|---|
| Criar | `create` | Chegada de entidades | `interarrival` (distribuição), `firstArrival`, `batchSize`, `maxArrivals` |
| Ocupar recurso | `seize` | Espera na fila do bloco até haver unidades livres e ocupa-as | `resourceId`, `quantity`, `queueDiscipline` (FIFO, LIFO, por atributo) |
| Libertar recurso | `release` | Devolve unidades e serve o próximo em espera | `resourceId`, `quantity` |
| Esperar | `delay` | Atraso com duração aleatória | `duration` (distribuição) |
| Atribuir | `assign` | Calcula variáveis globais e atributos da entidade | lista de `{ target, name, expression }` |
| Decidir | `decide` | Escolhe o caminho por probabilidade ou por condição | `mode`, `branches`, `elsePort` |
| Registar | `record` | Estatística do utilizador (tempo no sistema, contagem, expressão) | `statistic`, `kind`, `expression` |
| Eliminar | `dispose` | Saída do sistema | nenhuma |

Cada bloco **Ocupar recurso** tem a sua fila. Quando vários caminhos se juntam
no mesmo bloco (como no forno da pizaria), partilham essa fila.

## Estatísticas calculadas automaticamente

- Filas: comprimento médio, tempo médio de espera, máximo, número de entidades.
- Recursos: utilização percentual (média de unidades ocupadas / capacidade).
- Blocos Registar: média, desvio padrão, mínimo e máximo.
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
- **Expressões**: aritmética (`+ - * / ^`), comparações (`== != < <= > >=`),
  lógica (`and or not`), funções (`min`, `max`, `abs`, `floor`...) e `TNOW`
  (tempo atual). São avaliadas pelo motor (passo 3).

## Exemplo

O modelo de referência é a pizaria convertida do VBA:
[`src/model/examples/pizzaria.json`](../src/model/examples/pizzaria.json).
O atributo `entrega` substitui a variável global `flag_estafeta` do VBA, que
era partilhada por todos os pedidos e podia ser sobrescrita por outro pedido
antes de ser usada.
