# Validação do motor

Bateria de testes em `src/engine/validation.test.ts`, que corre em cada publicação
(`npm test` no workflow do GitHub Pages: se algum falhar, a versão não é publicada).

Critério: nos casos estocásticos, o valor teórico tem de ficar dentro de 2 × a
semi-amplitude do IC a 95% entre replicações (10 replicações, 150 000 a 400 000 min,
warm-up 5 000 a 10 000 min). Nos casos determinísticos, o valor tem de ser exato.

Para regenerar esta tabela: `VALIDATION_REPORT=/tmp/v.json npx vitest run src/engine/validation.test.ts`.

| Caso | Métrica | Teoria | Simulado | ± IC 95% | |
|---|---|---:|---:|---:|---|
| M/M/1 ρ=0.50 | Wq (tempo de espera) | 10 | 9,6235 | 0,4286 | ✓ |
| M/M/1 ρ=0.50 | Lq (comprimento da fila) | 0,5 | 0,4783 | 0,0229 | ✓ |
| M/M/1 ρ=0.50 | W (tempo no sistema) | 20 | 19,5352 | 0,4875 | ✓ |
| M/M/1 ρ=0.50 | L (número no sistema) | 1 | 0,9708 | 0,0275 | ✓ |
| M/M/1 ρ=0.50 | Utilização | 0,5 | 0,4925 | 0,0054 | ✓ |
| M/M/1 ρ=0.80 | Wq (tempo de espera) | 40 | 37,7567 | 3,2552 | ✓ |
| M/M/1 ρ=0.80 | Lq (comprimento da fila) | 3,2 | 3,0114 | 0,2684 | ✓ |
| M/M/1 ρ=0.80 | W (tempo no sistema) | 50 | 47,6629 | 3,2961 | ✓ |
| M/M/1 ρ=0.80 | L (número no sistema) | 4 | 3,801 | 0,2749 | ✓ |
| M/M/1 ρ=0.80 | Utilização | 0,8 | 0,7896 | 0,0079 | ✓ |
| M/M/1 ρ=0.90 | Wq (tempo de espera) | 90 | 87,2695 | 13,5608 | ✓ |
| M/M/1 ρ=0.90 | Lq (comprimento da fila) | 8,1 | 7,8591 | 1,2462 | ✓ |
| M/M/1 ρ=0.90 | W (tempo no sistema) | 100 | 97,1952 | 13,5841 | ✓ |
| M/M/1 ρ=0.90 | L (número no sistema) | 9 | 8,7521 | 1,2517 | ✓ |
| M/M/1 ρ=0.90 | Utilização | 0,9 | 0,893 | 0,0074 | ✓ |
| M/M/2 ρ=0.80 | Wq (tempo de espera) | 17,7778 | 17,4646 | 1,0822 | ✓ |
| M/M/2 ρ=0.80 | Lq (comprimento da fila) | 2,8444 | 2,7932 | 0,1817 | ✓ |
| M/M/2 ρ=0.80 | W (tempo no sistema) | 27,7778 | 27,4027 | 1,1069 | ✓ |
| M/M/2 ρ=0.80 | L (número no sistema) | 4,4444 | 4,3818 | 0,1909 | ✓ |
| M/M/2 ρ=0.80 | Utilização | 0,8 | 0,7943 | 0,0061 | ✓ |
| M/M/3 ρ=0.80 | Wq (tempo de espera) | 10,7865 | 10,7106 | 0,3756 | ✓ |
| M/M/3 ρ=0.80 | Lq (comprimento da fila) | 2,5888 | 2,5667 | 0,0919 | ✓ |
| M/M/3 ρ=0.80 | W (tempo no sistema) | 20,7865 | 20,6789 | 0,3942 | ✓ |
| M/M/3 ρ=0.80 | L (número no sistema) | 4,9888 | 4,9554 | 0,0978 | ✓ |
| M/M/3 ρ=0.80 | Utilização | 0,8 | 0,7962 | 0,0032 | ✓ |
| M/D/1 ρ=0.8 | Lq (comprimento da fila) | 1,6 | 1,5773 | 0,0521 | ✓ |
| M/D/1 ρ=0.8 | Wq (tempo de espera) | 16 | 15,7831 | 0,4848 | ✓ |
| M/U/1 ρ=0.8 (UNIF(4,12)) | Lq (comprimento da fila) | 1,7333 | 1,7255 | 0,0527 | ✓ |
| M/U/1 ρ=0.8 (UNIF(4,12)) | Wq (tempo de espera) | 17,3333 | 17,2684 | 0,4853 | ✓ |
| M/T/1 ρ=0.7 (TRIA(4,6,11)) | Lq (comprimento da fila) | 0,8528 | 0,8524 | 0,0202 | ✓ |
| M/T/1 ρ=0.7 (TRIA(4,6,11)) | Wq (tempo de espera) | 8,5278 | 8,5317 | 0,18 | ✓ |
| M/E3/1 ρ=0.8 (ERLA(8,3)) | Lq (comprimento da fila) | 2,1333 | 2,1507 | 0,1373 | ✓ |
| M/E3/1 ρ=0.8 (ERLA(8,3)) | Wq (tempo de espera) | 21,3333 | 21,515 | 1,3284 | ✓ |
| Série M/M/1 → M/M/1 | Wq posto 1 | 9 | 8,9443 | 0,3892 | ✓ |
| Série M/M/1 → M/M/1 | Wq posto 2 | 32 | 30,6647 | 1,5565 | ✓ |
| Série M/M/1 → M/M/1 | W total | 55 | 53,5591 | 1,82 | ✓ |
| Decidir 30%/70% → 2 × M/M/1 | Wq ramo A (λ = 0,06, ρ = 0,6) | 15 | 14,9757 | 0,7724 | ✓ |
| Decidir 30%/70% → 2 × M/M/1 | Wq ramo B (λ = 0,14, ρ = 0,7) | 11,6667 | 11,5667 | 0,3073 | ✓ |
| M/M/1/5 (desiste se NEF ≥ 4) | Lq (comprimento da fila) | 1,1394 | 1,1349 | 0,0233 | ✓ |
| M/M/1/5 (desiste se NEF ≥ 4) | Utilização | 0,7289 | 0,7275 | 0,0043 | ✓ |
| M/M/1/5 (desiste se NEF ≥ 4) | Fração que desiste | 0,0888 | 0,0883 | 0,0034 | ✓ |
| Lei de Little (M/T/2) | Lq − λ·Wq (erro relativo < 1% em todas) | 0 | 0 |  | ✓ |
| Processo vs Ocupar+Esperar+Libertar | Wq e W iguais em todas as replicações | 0 | 0 |  | ✓ |
| D/D/1 (10, 7) | Wq | 0 | 0 |  | ✓ |
| D/D/1 (10, 7) | Utilização | 0,7 | 0,7 |  | ✓ |
| D/D/1 (10, 7) | Saídas | 100 | 100 |  | ✓ |
| Lote de 4, serviço 5 | Wq média | 7,5 | 7,5 |  | ✓ |
| Lote de 4, serviço 5 | Wq máxima | 15 | 15 |  | ✓ |
| Lote de 4, serviço 5 | Lq média no tempo | 0,3 | 0,3 |  | ✓ |
| Lote de 2 em t=90, serviço 10, fim em 100 | Wq média | 5 | 5 |  | ✓ |
| Lote de 2 em t=90, serviço 10, fim em 100 | Wq máxima | 10 | 10 |  | ✓ |
| D/D/1 com warm-up 500 | Saídas depois do warm-up | 50 | 50 |  | ✓ |
| D/D/1 com warm-up 500 | Utilização | 0,7 | 0,7 |  | ✓ |
| Fila por menor atributo | Ordem de serviço (0, 1, 2, 3) | 3210 | 3210 |  | ✓ |
| Cobertura do IC 95% (100 experiências) | Fração de IC que contêm ρ = 0,5 | 0,95 | 0,95 |  | ✓ |

Resultado (v0.4.0): todos os casos passam.
