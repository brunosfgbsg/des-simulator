/// <reference lib="webworker" />
import type { Model } from '../model/types';
import { runSimulation } from './runner';
import { setLang, type Lang } from '../i18n';

export type WorkerIn = { model: Model; lang?: Lang };
export type WorkerOut =
  | { type: 'progress'; replication: number; replications: number; fraction: number }
  | { type: 'done'; report: ReturnType<typeof runSimulation> }
  | { type: 'error'; message: string };

// A simulação corre num Web Worker para não bloquear o ecrã.
self.onmessage = (e: MessageEvent<WorkerIn>) => {
  const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);
  if (e.data.lang) setLang(e.data.lang);
  try {
    let last = 0;
    const report = runSimulation(e.data.model, (p) => {
      const now = performance.now();
      if (now - last > 100 || p.fraction >= 1) {
        last = now;
        post({ type: 'progress', ...p });
      }
    });
    post({ type: 'done', report });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
