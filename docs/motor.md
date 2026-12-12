# Motor de simulação

Código em [`src/engine/`](../src/engine/). Corre num Web Worker, no próprio
browser, sem servidor.

## Planeamento de acontecimentos

O fluxograma é traduzido em acontecimentos guardados numa lista de
acontecimentos futuros (heap ordenado por instante e, em caso de empate, por
ordem de planeamento):

| Acontecimento | Origem | O que faz |
|---|---|---|
| Chegada | bloco Criar | cria a(s) entidade(s) e planeia a chegada seguinte |
| Fim de atraso | Esperar, Processo | a entidade continua a partir do bloco |
| Fim do warm-up | definições | reinicia todas as estatísticas |
| Fim da simulação | definições | termina a replicação |

Entre acontecimentos, cada entidade avança pelos blocos instantâneos (Atribuir,
Decidir, Registar, Libertar, Ocupar com recurso livre) até ficar numa fila, num
atraso ou sair. Ao libertar um recurso, é servida a entidade que espera há mais
tempo entre as filas desse recurso (respeitando a disciplina de cada fila).

## Números aleatórios

Gerador xoshiro128** com um fluxo independente por distribuição (o `stream`
indicado ou um automático), semeado por (semente, replicação, fluxo). Mesma
semente → mesmos resultados.

## Estatísticas

- Observações (média aritmética, desvio padrão, mín., máx., n): tempo no
  sistema, tempo de espera nas filas (inclui as esperas de 0), blocos Registar.
- Contínuas no tempo (média no tempo, mín., máx.): comprimento das filas,
  unidades ocupadas e utilização dos recursos, número de entidades no sistema,
  estatísticas contínuas do utilizador.
- Entre replicações: média, desvio padrão e semi-amplitude do intervalo de
  confiança com a t de Student (n − 1 graus de liberdade).

## Validação

Os testes em [`src/engine/engine.test.ts`](../src/engine/engine.test.ts)
comparam com a teoria das filas (10 replicações de 200 000 min, warm-up 5 000):

| Modelo | Métrica | Teoria | Simulação (IC 95%) |
|---|---|---|---|
| M/M/1, ρ = 0,8 | Wq | 32,0 | 31,15 ± 1,97 |
| M/M/1, ρ = 0,8 | Lq | 3,20 | 3,11 ± 0,20 |
| M/M/1, ρ = 0,8 | Utilização | 80% | 79,4% ± 0,5 |
| M/M/2, ρ = 0,8 | Wq | 14,22 | 14,17 ± 0,53 |
| M/M/2, ρ = 0,8 | Lq | 2,844 | 2,831 ± 0,109 |
