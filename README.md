# DES Simulator

Aplicação web de **simulação de eventos discretos** com um editor gráfico de
blocos. Funciona **offline** no browser (PWA instalável): não há servidor e os
modelos ficam guardados localmente, com exportação e importação em JSON.

## Estado

| Passo | Conteúdo | Estado |
|---|---|---|
| 1 | Fundações: formato JSON do modelo, catálogo de blocos, modelo da pizaria, projeto base | feito |
| 2 | Editor gráfico: paleta, ligações, painel de propriedades, validação, guardar/abrir | a seguir |
| 3 | Motor de simulação (planeamento de acontecimentos), replicações, warm-up, IC 95% | |
| 4 | Correr a partir do editor, relatório de resultados, versão de demonstração | |
| 5 | (opcional) Motor alternativo em Python via Pyodide | |

## Desenvolvimento

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm test         # testes
npm run build    # versão de produção em dist/ (com service worker offline)
```

Documentação do formato do modelo: [docs/modelo.md](docs/modelo.md).
