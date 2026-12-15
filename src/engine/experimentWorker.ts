/// <reference lib="webworker" />
import type { Model, Scenario } from '../model/types';
import { runSimulation } from './runner';
import { setLang, type Lang } from '../i18n';
import { trimReport, type ExperimentResults } from '../run/experiment';

export type ExperimentWorkerIn = { runs: { scenario: Scenario; model: Model }[]; finalExpressions: { name: string; expression: string }[]; lang?: Lang };
export type ExperimentWorkerOut =
  | { type: 'progress'; scenario: number; scenarios: number; replication: number; replications: number; fraction: number }
  | { type: 'done'; results: ExperimentResults }
  | { type: 'error'; message: string; scenario?: string };

// Corre os cenários um a um, com as mesmas sementes (números aleatórios comuns).
self.onmessage = (e: MessageEvent<ExperimentWorkerIn>) => {
  const post = (m: ExperimentWorkerOut) => (self as unknown as Worker).postMessage(m);
  const { runs, finalExpressions } = e.data;
  if (e.data.lang) setLang(e.data.lang);
  const t0 = performance.now();
  let current = '';
  try {
    let last = 0;
    const scenarios = runs.map((run, i) => {
      current = run.scenario.name;
      const report = runSimulation(
        run.model,
        (p) => {
          const now = performance.now();
          if (now - last > 100 || p.fraction >= 1) {
            last = now;
            post({ type: 'progress', scenario: i + 1, scenarios: runs.length, replication: p.replication, replications: p.replications, fraction: (i + p.fraction) / runs.length });
          }
        },
        { series: false, finalExpressions },
      );
      return trimReport(run.scenario, report);
    });
    const s = runs[0]?.model.settings;
    post({ type: 'done', results: { scenarios, replications: s?.replications ?? 0, confidenceLevel: s?.confidenceLevel ?? 0.95, timeUnit: s?.timeUnit ?? '', elapsedMs: performance.now() - t0 } });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err), scenario: current });
  }
};
