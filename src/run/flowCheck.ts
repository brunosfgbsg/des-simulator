import type { Model } from '../model/types';
import { runReplication, SimulationError, StopTrace, type TraceEntry } from '../engine/simulator';

export interface FlowCheckResult {
  steps: TraceEntry[];
  /** Erro encontrado durante a verificação (ex.: saída não ligada). */
  error?: string;
  /** A verificação parou por atingir o limite de passos. */
  truncated: boolean;
}

/**
 * Corre uma replicação curta registando o percurso de cada entidade.
 * Cria no máximo `maxEntities` entidades e guarda no máximo `maxSteps` passos.
 */
export function runFlowCheck(model: Model, maxEntities = 30, maxSteps = 6000): FlowCheckResult {
  const steps: TraceEntry[] = [];
  let truncated = false;
  let error: string | undefined;
  try {
    runReplication(model, 1, {
      maxEntities,
      maxEvents: 200_000,
      trace(e) {
        steps.push(e);
        if (steps.length >= maxSteps) {
          truncated = true;
          throw new StopTrace();
        }
      },
    });
  } catch (e) {
    if (!(e instanceof StopTrace)) error = e instanceof SimulationError || e instanceof Error ? e.message : String(e);
  }
  return { steps, error, truncated };
}
