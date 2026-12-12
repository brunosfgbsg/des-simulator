# DES Simulator

Aplicação web de **simulação de eventos discretos** com um editor gráfico de
blocos. Funciona **offline** no browser (PWA instalável): não há servidor e os
modelos ficam guardados localmente, com exportação e importação em JSON.

## Estado

| Passo | Conteúdo | Estado |
|---|---|---|
| 1 | Fundações: formato JSON do modelo, catálogo de blocos, modelo da pizaria, projeto base | feito |
| 2 | Editor gráfico: paleta, ligações, painel de propriedades, validação, guardar/abrir | feito |
| 3 | Motor de simulação (planeamento de acontecimentos), replicações, warm-up, IC 95% | feito ([docs/motor.md](docs/motor.md)) |
| 4 | Correr a partir do editor, relatório de resultados, versão de demonstração | |
| 5 | (opcional) Motor alternativo em Python via Pyodide | |
| futuro | Versão com blocos de planeamento de acontecimentos (planear acontecimento, inserir/remover da fila), útil para ensino | ideia |

## Desenvolvimento

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm test         # testes
npm run build    # versão de produção em dist/ (com service worker offline)
```

## Como usar o editor

- Arraste um bloco da paleta para o fluxograma (ou clique nele).
- Ligue a saída (direita) de um bloco à entrada (esquerda) de outro.
- Clique num bloco para editar as propriedades; clique numa zona vazia para
  editar recursos, variáveis, atributos e definições da simulação.
- Delete apaga a seleção; Ctrl+Z / Ctrl+Y desfazem e refazem.
- O modelo é guardado automaticamente no browser. Use Exportar/Abrir para
  ficheiros JSON.

Documentação do formato do modelo: [docs/modelo.md](docs/modelo.md).
