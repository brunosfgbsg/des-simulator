# Versões

Numeração vX.Y.Z: cada publicação incrementa Z; quando Z passaria de 9,
volta a 0 e incrementa Y (e o mesmo de Y para X). Ex.: v0.1.9 → v0.2.0.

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
