import type { Model } from '../model/types';
import { runReplication, SimulationError, StopTrace, type EventSnapshot, type TraceEntry } from '../engine/simulator';
import { getLang, tr } from '../i18n';
import { fnDisplayName } from '../model/expr';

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

/** Tabela de acontecimentos (como num exercício feito à mão): uma linha por acontecimento executado. */
export interface EventsTable {
  head: string[];
  rows: (string | number)[][];
}

export function eventsTable(result: EventsCheckResult, model: Model): EventsTable {
  const name = (id: string) => model.blocks.find((b) => b.id === id)?.name ?? '?';
  const files = (model.files ?? []).map((f) => f.name);
  const vars = model.variables.map((v) => v.name);
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(3)).toString());
  const head = [tr('N.º', '#'), 'TNOW', tr('Acontecimento', 'Event'), tr('Entidade', 'Entity'), ...files.map((f) => `${fnDisplayName('NEF')}(${f})`), ...vars, tr('Lista de acontecimentos futuros', 'Future event list')];
  const rows = result.steps.map((s, i) => {
    const isStart = model.blocks.find((b) => b.id === s.routineId)?.type === 'evStart';
    const fel = s.snap
      ? s.snap.fel.map((x) => `${fmt(x.t)} ${name(x.eventId)} (${x.newType !== undefined ? tr('nova', 'new') : x.entity ? tr(`n.º ${x.entity}`, `#${x.entity}`) : '—'})`).join(' · ')
      : tr('erro', 'error');
    return [
      i + 1,
      s.t,
      isStart ? tr('Início', 'Start') : name(s.routineId),
      s.entity ? s.entity : '—',
      ...files.map((f) => (s.snap ? s.snap.files[f]?.length ?? 0 : '')),
      ...vars.map((v) => (s.snap ? s.snap.variables[v] ?? '' : '')),
      fel,
    ];
  });
  return { head, rows };
}

/** CSV para o Excel: em português separador ";" e vírgula decimal; em inglês "," e ponto decimal. */
export function eventsTableCsv(t: EventsTable): string {
  const en = getLang() === 'en';
  const cell = (c: string | number) => {
    const s = typeof c === 'number' ? (en ? String(Number(c.toFixed(6))) : String(Number(c.toFixed(6))).replace('.', ',')) : c;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [t.head, ...t.rows].map((r) => r.map(cell).join(en ? ',' : ';')).join('\n');
}
