import type { Model } from '../model/types';
import { runReplication, SimulationError, StopTrace, type EventSnapshot, type TraceEntry } from '../engine/simulator';

/** Um acontecimento executado: o que a rotina fez e o estado do sistema no fim. */
export interface EventStep {
  /** Estado no fim da rotina (ausente se a rotina parou com erro). */
  snap?: EventSnapshot;
  /** Instante, rotina e entidade (também quando não há snap). */
  t: number;
  routineId: string;
  entity: number;
  actions: TraceEntry[];
}

export interface EventsCheckResult {
  steps: EventStep[];
  error?: string;
  truncated: boolean;
}

/**
 * Verificar fluxo no Planeamento de Acontecimentos: corre uma replicação e
 * guarda, para os primeiros `maxSteps` acontecimentos, as ações de cada
 * rotina e a lista de acontecimentos futuros e os ficheiros no fim.
 */
export function runEventsCheck(model: Model, maxSteps = 150): EventsCheckResult {
  const steps: EventStep[] = [];
  let actions: TraceEntry[] = [];
  let truncated = false;
  let error: string | undefined;
  try {
    runReplication(model, 1, {
      maxEvents: 200_000,
      trace(e) {
        actions.push(e);
      },
      eventSnapshot(s) {
        steps.push({ snap: s, t: s.t, routineId: s.routineId, entity: s.entity, actions });
        actions = [];
        if (steps.length >= maxSteps) {
          truncated = true;
          throw new StopTrace();
        }
      },
    });
  } catch (e) {
    if (!(e instanceof StopTrace)) {
      error = e instanceof SimulationError || e instanceof Error ? e.message : String(e);
      // A rotina que falhou: as ações feitas até ao erro.
      const first = actions[0];
      if (first) steps.push({ t: first.t, routineId: first.blockId, entity: first.entity, actions });
    }
  }
  return { steps, error, truncated };
}
