/**
 * Modo tr('Verificar fluxo', 'Check flow'): anima as entidades a percorrer o fluxograma e mostra
 * um log do percurso de cada uma (blocos, ligações, recursos, tempos e o
 * resultado de cada verificação).
 *
 * O motor calcula primeiro o percurso de algumas dezenas de entidades; a
 * animação reproduz esse percurso com o relógio da simulação a avançar à
 * velocidade escolhida.
 */
import { ViewportPortal, useNodes, useViewport } from '@xyflow/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TraceEntry } from '../engine/simulator';
import type { Block, Model } from '../model/types';
import { blockQueueNames } from '../model/validate';
import type { FlowCheckResult } from './flowCheck';
import { tr } from '../i18n';

/** Velocidades: unidades de tempo simulado por segundo real. */
export const SPEEDS = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100];
const TYPE_COLORS = ['#2563eb', '#16a34a', '#db2777', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#4b5563'];

type Status = 'in' | 'queue' | 'delay' | 'gone' | 'batched';
interface EntityState {
  id: number;
  type: string;
  blockId: string;
  status: Status;
  until?: number;
  /** Índice do passo em que mudou de estado pela última vez. */
  changedAt: number;
}

export interface FlowPlayer {
  result: FlowCheckResult;
  cursor: number;
  clock: number;
  playing: boolean;
  speedIdx: number;
  moveMs: number;
  setPlaying: (p: boolean) => void;
  setSpeedIdx: (i: number) => void;
  step: (delta: number) => void;
  restart: () => void;
}

const moveMsFor = (speed: number) => Math.round(Math.min(600, Math.max(90, 600 / Math.sqrt(speed))));

const NO_STEPS: TraceEntry[] = [];

/** Estado da reprodução; recomeça quando `key` muda. Devolve null sem verificação ativa. */
export function useFlowPlayer(result: FlowCheckResult | null, key: number): FlowPlayer | null {
  const steps = result?.steps ?? NO_STEPS;
  const [cursor, setCursor] = useState(0);
  const [clock, setClock] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedIdx, setSpeedIdx] = useState(2);
  const speed = SPEEDS[speedIdx];
  const moveMs = moveMsFor(speed);
  const pos = useRef({ cursor: 0, clock: 0 });
  pos.current = { cursor, clock };
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) {
    // Nova verificação: recomeça do início (ajuste de estado durante o render).
    setLastKey(key);
    setCursor(0);
    setClock(0);
    setPlaying(true);
    pos.current = { cursor: 0, clock: 0 };
  }

  useEffect(() => {
    if (!playing || !result) return;
    let c = pos.current.cursor;
    let clk = pos.current.clock;
    let hold = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      let dt = Math.min(now - last, 250);
      last = now;
      while (dt > 0) {
        if (hold > 0) {
          const use = Math.min(hold, dt);
          hold -= use;
          dt -= use;
          continue;
        }
        if (c >= steps.length) break;
        const nextT = steps[c].t;
        if (nextT > clk) {
          const need = ((nextT - clk) / speed) * 1000;
          if (need > dt) {
            clk += (dt / 1000) * speed;
            dt = 0;
            break;
          }
          dt -= need;
          clk = nextT;
        }
        const s = steps[c++];
        if (s.kind === 'move' || s.kind === 'create') hold = moveMs;
      }
      setCursor(c);
      setClock(clk);
      if (c >= steps.length && hold <= 0) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, moveMs, steps, result]);

  if (!result) return null;
  return {
    result,
    cursor,
    clock,
    playing,
    speedIdx,
    moveMs,
    setPlaying: (p) => {
      if (p && pos.current.cursor >= steps.length) {
        setCursor(0);
        setClock(0);
        pos.current = { cursor: 0, clock: 0 };
      }
      setPlaying(p);
    },
    setSpeedIdx,
    step: (delta) => {
      setPlaying(false);
      const c = Math.max(0, Math.min(steps.length, pos.current.cursor + delta));
      setCursor(c);
      setClock(c > 0 ? steps[c - 1].t : 0);
    },
    restart: () => {
      setCursor(0);
      setClock(0);
      pos.current = { cursor: 0, clock: 0 };
      setPlaying(true);
    },
  };
}

/** Estado de cada entidade depois de aplicar os primeiros `cursor` passos. */
function entityStates(
  steps: TraceEntry[],
  cursor: number,
): { list: EntityState[]; queues: Map<string, number[]>; types: string[]; busy: Map<string, number> } {
  const ents = new Map<number, EntityState>();
  const busy = new Map<string, number>();
  const queues = new Map<string, number[]>();
  const types: string[] = [];
  const leaveQueue = (e: EntityState) => {
    const q = queues.get(e.blockId);
    if (q) queues.set(e.blockId, q.filter((x) => x !== e.id));
  };
  for (let i = 0; i < cursor; i++) {
    const s = steps[i];
    if (s.resId !== undefined) busy.set(s.resId, s.busy ?? 0);
    if (!types.includes(s.entityType)) types.push(s.entityType);
    let e = ents.get(s.entity);
    if (!e) {
      e = { id: s.entity, type: s.entityType, blockId: s.blockId, status: 'in', changedAt: i };
      ents.set(s.entity, e);
    }
    switch (s.kind) {
      case 'move':
        e.blockId = s.to!;
        e.status = 'in';
        e.changedAt = i;
        break;
      case 'queue':
        e.status = 'queue';
        e.changedAt = i;
        queues.set(s.blockId, [...(queues.get(s.blockId) ?? []), e.id]);
        break;
      case 'leaveQueue':
        leaveQueue(e);
        e.status = 'in';
        e.changedAt = i;
        break;
      case 'delay':
        e.status = 'delay';
        e.until = s.until;
        e.changedAt = i;
        break;
      case 'unbatch':
        e.blockId = s.blockId;
        e.status = 'in';
        e.changedAt = i;
        break;
      case 'delayEnd':
        e.status = 'in';
        e.changedAt = i;
        break;
      case 'batch':
        leaveQueue(e);
        e.status = 'batched';
        e.changedAt = i;
        break;
      case 'dispose':
        e.status = 'gone';
        e.changedAt = i;
        break;
    }
  }
  return { list: [...ents.values()], queues, types, busy };
}

/** Blocos com entidades neste momento (os outros aparecem esbatidos). */
export function activeBlockIds(player: FlowPlayer): Set<string> {
  const { list } = entityStates(player.result.steps, player.cursor);
  const ids = new Set(list.filter((e) => e.status !== 'gone' && e.status !== 'batched').map((e) => e.blockId));
  const cur = player.cursor > 0 ? player.result.steps[player.cursor - 1] : undefined;
  if (cur) ids.add(cur.kind === 'move' ? cur.to! : cur.blockId);
  return ids;
}

/** Recurso usado pelo bloco (para mostrar ocupados / capacidade). */
function blockResource(b: Block): string | undefined {
  if (b.type === 'seize' || b.type === 'release') return b.resourceId;
  if (b.type === 'process' && b.action !== 'delay') return b.resourceId;
  return undefined;
}

/** Traçado SVG da ligação, tal como desenhado no fluxograma (coordenadas do fluxograma). */
export function edgePath(connId: string): string | null {
  const el = document.querySelector(`.react-flow__edge[data-id="${CSS.escape(connId)}"] path.react-flow__edge-path`);
  return el?.getAttribute('d') ?? null;
}

const colorOf = (types: string[], type: string) => TYPE_COLORS[Math.max(0, types.indexOf(type)) % TYPE_COLORS.length];

// ---------------------------------------------------------------------------
// Camada sobre o fluxograma
// ---------------------------------------------------------------------------

export function FlowOverlay({
  player,
  model,
  nodeOf = (id) => id,
  selected,
  onSelect,
}: {
  player: FlowPlayer;
  /** Modelo sem submodelos (achatado). */
  model: Model;
  /** Nó visível que mostra o bloco (o próprio ou o submodelo onde está); null se não está à vista. */
  nodeOf?: (blockId: string) => string | null;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const nodes = useNodes();
  const { zoom } = useViewport();
  /** Com pouco zoom as entidades crescem um pouco para continuarem visíveis. */
  const k = Math.min(1.6, Math.max(1, 0.8 / zoom));
  const steps = player.result.steps;
  const { list, queues, types, busy } = useMemo(() => entityStates(steps, player.cursor), [steps, player.cursor]);
  /** Quantas entidades cabem numa fila desenhada por cima do bloco (o contador fica à direita). */
  const fitOver = (w: number) => Math.max(1, Math.floor((w - 8 - 64 * k) / (16 * k)));
  const geom = useMemo(() => new Map(nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, w: n.measured?.width ?? 190, h: n.measured?.height ?? 60 }])), [nodes]);
  const current = player.cursor > 0 ? steps[player.cursor - 1] : undefined;

  const delayIdx = new Map<string, number>();
  const inIdx = new Map<string, number>();
  const dots = list
    .filter((e) => (e.status !== 'gone' && e.status !== 'batched') || e.changedAt === player.cursor - 1)
    .map((e) => {
      const node = nodeOf(e.blockId);
      const g = node ? geom.get(node) : undefined;
      if (!g || !node) return null;
      let x = g.x + g.w / 2;
      let y = g.y + g.h / 2;
      if (node !== e.blockId && (e.status === 'queue' || e.status === 'delay')) {
        // Dentro de um submodelo fechado: as entidades ficam em fila no fundo da caixa.
        const i = delayIdx.get(node) ?? 0;
        delayIdx.set(node, i + 1);
        if (i >= Math.floor((g.w - 8) / (16 * k))) return null;
        x = g.x + 4 + 8 * k + i * 16 * k;
        y = g.y + g.h - 9 * k;
      } else if (e.status === 'queue') {
        // Só se desenham as que cabem por cima do bloco; o contador mostra o total.
        const i = (queues.get(e.blockId) ?? []).indexOf(e.id);
        if (i >= fitOver(g.w)) return null;
        x = g.x + 4 + 8 * k + i * 16 * k;
        y = g.y - 11 * k;
      } else if (e.status === 'delay') {
        const i = delayIdx.get(e.blockId) ?? 0;
        delayIdx.set(e.blockId, i + 1);
        // Em processamento: dentro do bloco, junto ao fundo.
        if (i >= Math.floor((g.w - 8) / (16 * k))) return null;
        x = g.x + 4 + 8 * k + i * 16 * k;
        y = g.y + g.h - 9 * k;
      } else {
        // Acabou de passar por uma ligação: segue o traçado da seta.
        const st = steps[e.changedAt];
        const conn = st.kind === 'move' ? model.connections.find((c) => c.from === st.blockId && c.fromPort === (st.port ?? 'out') && c.to === st.to) : undefined;
        const d = conn ? edgePath(conn.id) : null;
        if (d) {
          return (
            <div
              key={`${e.id}-m${e.changedAt}`}
              className={`flow-dot moving ${selected === e.id ? 'selected' : ''}`}
              style={{
                offsetPath: `path('${d}')`,
                transform: `scale(${k})`,
                background: colorOf(types, e.type),
                animationDuration: `${player.playing ? player.moveMs : 350}ms`,
              }}
              title={tr(`${e.type} n.º ${e.id}`, `${e.type} #${e.id}`)}
              onClick={(ev) => {
                ev.stopPropagation();
                onSelect(e.id);
              }}
            >
              {e.id}
            </div>
          );
        }
        const i = inIdx.get(node) ?? 0;
        inIdx.set(node, i + 1);
        x += i * 6;
        y += i * 6;
      }
      return (
        <div
          key={e.id}
          className={`flow-dot ${e.status} ${selected === e.id ? 'selected' : ''}`}
          style={{ transform: `translate(${x - 8}px, ${y - 8}px) scale(${k})`, background: colorOf(types, e.type), transitionDuration: `${player.playing ? player.moveMs : 150}ms` }}
          title={tr(`${e.type} n.º ${e.id}`, `${e.type} #${e.id}`)}
          onClick={(ev) => {
            ev.stopPropagation();
            onSelect(e.id);
          }}
        >
          {e.id}
        </div>
      );
    });

  // Contadores: tamanho da fila (por cima, à direita) e recurso ocupado / capacidade ou entidades em curso (por baixo, à direita).
  const inDelay = new Map<string, number>();
  for (const e of list) if (e.status === 'delay') inDelay.set(e.blockId, (inDelay.get(e.blockId) ?? 0) + 1);
  const inSub = new Map<string, number>();
  for (const e of list) {
    if (e.status === 'gone' || e.status === 'batched') continue;
    const node = nodeOf(e.blockId);
    if (node && node !== e.blockId) inSub.set(node, (inSub.get(node) ?? 0) + 1);
  }
  const subBadges = [...inSub].map(([node, n]) => {
    const bg = geom.get(node);
    return bg ? (
      <div key={`s-${node}`} className="flow-badge res busy" style={{ transform: `translate(${bg.x + bg.w}px, ${bg.y + bg.h + 3 * k}px) translate(-100%, 0) scale(${k})`, ['--pct' as string]: '0%' }} title={tr(`${n} entidade(s) dentro do submodelo`, `${n} entity(ies) inside the submodel`)}>
        {tr('lá dentro', 'inside')} {n}
      </div>
    ) : null;
  });
  const badges = model.blocks.flatMap((b) => {
    const bg = nodeOf(b.id) === b.id ? geom.get(b.id) : undefined;
    if (!bg) return [];
    const out = [];
    const qn = blockQueueNames(b).join(', ');
    if (qn) {
      const n = queues.get(b.id)?.length ?? 0;
      out.push(
        <div key={`q-${b.id}`} className={`flow-badge queue ${n ? 'busy' : ''}`} style={{ transform: `translate(${bg.x + bg.w}px, ${bg.y - 3 * k}px) translate(-100%, -100%) scale(${k})` }} title={tr(`${qn}: ${n} entidade(s) na fila`, `${qn}: ${n} entity(ies) in queue`)}>
          fila {n}
        </div>,
      );
    }
    const rid = blockResource(b);
    const res = rid ? model.resources.find((r) => r.id === rid) : undefined;
    if (res) {
      const used = busy.get(res.id) ?? 0;
      const pct = Math.round((100 * used) / Math.max(1, res.capacity));
      out.push(
        <div
          key={`r-${b.id}`}
          className={`flow-badge res ${used >= res.capacity ? 'full' : ''}`}
          style={{ transform: `translate(${bg.x + bg.w}px, ${bg.y + bg.h + 3 * k}px) translate(-100%, 0) scale(${k})`, ['--pct' as string]: `${pct}%` }}
          title={tr(`${res.name}: ${used} ocupados de ${res.capacity}`, `${res.name}: ${used} busy of ${res.capacity}`)}
        >
          {res.name} {used}/{res.capacity}
        </div>,
      );
    } else if ((inDelay.get(b.id) ?? 0) > 0) {
      out.push(
        <div key={`d-${b.id}`} className="flow-badge res" style={{ transform: `translate(${bg.x + bg.w}px, ${bg.y + bg.h + 3 * k}px) translate(-100%, 0) scale(${k})`, ['--pct' as string]: '0%' }}>
          {tr('em curso', 'in progress')} {inDelay.get(b.id)}
        </div>,
      );
    }
    return out;
  });

  const activeNode = current ? nodeOf(current.kind === 'move' ? current.to! : current.blockId) : null;
  const g = activeNode ? geom.get(activeNode) : undefined;
  return (
    <ViewportPortal>
      {badges}
      {subBadges}
      {g && <div className="flow-active" style={{ transform: `translate(${g.x - 6}px, ${g.y - 6}px)`, width: g.w + 12, height: g.h + 12 }} />}
      {dots}
    </ViewportPortal>
  );
}

// ---------------------------------------------------------------------------
// Painel com controlos e log
// ---------------------------------------------------------------------------

const KIND_ICON: Record<TraceEntry['kind'], string> = {
  create: '✦',
  move: '→',
  assign: '=',
  decide: '◇',
  seize: '⏸',
  queue: '⋯',
  leaveQueue: '↦',
  delay: '⏱',
  delayEnd: '✓',
  release: '⏏',
  record: '✎',
  signal: '📣',
  batch: '📦',
  unbatch: '✂',
  dispose: '■',
  end: '⏹',
};

const fmtT = (t: number) => (Number.isInteger(t) ? String(t) : t.toFixed(2));

export function FlowCheckPanel({
  player,
  model,
  selected,
  onSelect,
  onClose,
}: {
  player: FlowPlayer;
  model: Model;
  selected: number | null;
  onSelect: (id: number | null) => void;
  onClose: () => void;
}) {
  const { result, cursor, clock } = player;
  const steps = result.steps;
  const unit = model.settings.timeUnit;
  const blockName = (id?: string) => model.blocks.find((b) => b.id === id)?.name ?? '?';
  const [view, setView] = useState<'entity' | 'all'>('entity');
  const { list, types } = useMemo(() => entityStates(steps, cursor), [steps, cursor]);
  const current = cursor > 0 ? steps[cursor - 1] : undefined;
  const shown = selected ?? current?.entity ?? null;
  const inSystem = list.filter((e) => e.status !== 'gone').length;
  const finished = cursor >= steps.length;

  // Entidades já criadas (até ao passo atual), pela ordem de criação.
  const created = useMemo(() => {
    const out: { id: number; t: number }[] = [];
    for (let i = 0; i < cursor; i++) if (steps[i].kind === 'create') out.push({ id: steps[i].entity, t: steps[i].t });
    return out;
  }, [steps, cursor]);
  const stateOf = useMemo(() => new Map(list.map((e) => [e.id, e])), [list]);

  const rows = useMemo(() => {
    const idx: number[] = [];
    if (view === 'all') {
      for (let i = Math.max(0, cursor - 300); i < cursor; i++) idx.push(i);
    } else if (selected !== null) {
      // percurso completo da entidade, da criação até sair (inclui o que ainda vai acontecer)
      for (let i = 0; i < steps.length; i++) if (steps[i].entity === selected) idx.push(i);
    }
    return idx;
  }, [view, selected, cursor, steps]);
  const endStep = view === 'entity' && rows.length ? steps[rows[rows.length - 1]] : undefined;

  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el && view === 'all') el.scrollTop = el.scrollHeight;
  }, [rows.length, view]);
  useEffect(() => {
    const el = logRef.current;
    if (el && view === 'entity') el.scrollTop = 0;
  }, [selected, view]);

  const statusLabel = (e: EntityState) =>
    e.status === 'gone' ? tr('saiu', 'left') : e.status === 'batched' ? tr('dentro de um lote', 'inside a batch') : e.status === 'queue' ? tr(`na fila em ${blockName(e.blockId)}`, `in queue at ${blockName(e.blockId)}`) : e.status === 'delay' ? tr(`em ${blockName(e.blockId)} até t = ${fmtT(e.until ?? 0)}`, `at ${blockName(e.blockId)} until t = ${fmtT(e.until ?? 0)}`) : tr(`em ${blockName(e.blockId)}`, `at ${blockName(e.blockId)}`);

  return (
    <section className="flow-panel" aria-label={tr('Verificar fluxo', 'Check flow')}>
      <div className="flow-controls">
        <strong className="flow-title">🔍 {tr('Verificar fluxo', 'Check flow')}</strong>
        <button onClick={player.restart} title={tr('Recomeçar', 'Restart')}>⏮</button>
        <button onClick={() => player.step(-1)} disabled={cursor === 0} title={tr('Passo anterior', 'Previous step')}>◀︎</button>
        <button className="flow-play" onClick={() => player.setPlaying(!player.playing)} title={player.playing ? tr('Pausa', 'Pause') : tr('Reproduzir', 'Play')}>
          {player.playing ? '⏸' : '▶︎'}
        </button>
        <button onClick={() => player.step(1)} disabled={finished} title={tr('Passo seguinte', 'Next step')}>▶︎|</button>
        <label className="flow-speed" title={tr('Velocidade: unidades de tempo simulado por segundo', 'Speed: simulated time units per second')}>
          <span>🐢</span>
          <input type="range" min={0} max={SPEEDS.length - 1} step={1} value={player.speedIdx} onChange={(e) => player.setSpeedIdx(Number(e.target.value))} />
          <span>🐇</span>
          <span className="flow-speed-val">
            {tr(String(SPEEDS[player.speedIdx]).replace('.', ','), String(SPEEDS[player.speedIdx]))} {unit}/s
          </span>
        </label>
        <span className="flow-clock">
          t = {fmtT(clock)} {unit} · {tr(`${inSystem} no sistema · passo ${cursor}/${steps.length}`, `${inSystem} in system · step ${cursor}/${steps.length}`)}
        </span>
        <button className="icon-btn flow-close" onClick={onClose} title={tr('Fechar a verificação', 'Close the check')}>✕</button>
      </div>
      {result.error && (
        <div className="flow-error">
          ⚠ {tr('A verificação encontrou um problema:', 'The check found a problem:')} {result.error}
          {steps.length > 0 && tr(' (veja os últimos passos no log)', ' (see the last steps in the log)')}
        </div>
      )}
      {result.truncated && finished && <div className="flow-note">{tr(`A verificação parou ao fim de ${steps.length} passos.`, `The check stopped after ${steps.length} steps.`)}</div>}
      <div className="flow-body">
        <div className="flow-entities">
          <div className="flow-view">
            <button className={view === 'entity' ? 'active' : ''} onClick={() => setView('entity')}>{tr('Por entidade', 'By entity')}</button>
            <button className={view === 'all' ? 'active' : ''} onClick={() => setView('all')}>{tr('Tudo', 'All')}</button>
          </div>
          {view === 'all' && list.length === 0 && <div className="flow-empty">{tr('Ainda nenhuma entidade foi criada.', 'No entity has been created yet.')}</div>}
          {view === 'all' &&
            list.map((e) => (
              <button
                key={e.id}
                className={`flow-ent ${e.status} ${shown === e.id ? 'active' : ''}`}
                onClick={() => {
                  onSelect(e.id);
                  setView('entity');
                }}
                title={statusLabel(e)}
              >
                <i style={{ background: colorOf(types, e.type) }}>{e.id}</i>
                <span>
                  {e.type} · {statusLabel(e)}
                </span>
              </button>
            ))}
          {view === 'entity' && created.length === 0 && <div className="flow-empty">{tr('Ainda nenhuma entidade foi criada.', 'No entity has been created yet.')}</div>}
          {view === 'entity' &&
            created.map(({ id, t }) => {
              const e = stateOf.get(id);
              return (
                <button
                  key={id}
                  className={`flow-ent ${e?.status ?? ''} ${selected === id ? 'active' : ''}`}
                  onClick={() => onSelect(selected === id ? null : id)}
                  title={tr('Ver o percurso desta entidade', 'See the path of this entity')}
                >
                  <i style={{ background: colorOf(types, e?.type ?? '') }}>{id}</i>
                  <span>
                    {e?.type ?? tr('Entidade', 'Entity')} · {tr('criada em', 'created at')} t = {fmtT(t)}
                  </span>
                </button>
              );
            })}
        </div>
        <div className="flow-log" ref={logRef}>
          {view === 'entity' && selected !== null && (
            <div className="flow-log-head">
              {tr(`Percurso da entidade n.º ${selected}`, `Path of entity #${selected}`)}
              {endStep?.kind === 'dispose'
                ? tr(`: eliminada em t = ${fmtT(endStep.t)}`, `: disposed at t = ${fmtT(endStep.t)}`)
                : endStep?.kind === 'batch'
                  ? tr(`: entrou num lote em t = ${fmtT(endStep.t)}`, `: joined a batch at t = ${fmtT(endStep.t)}`)
                  : tr(': ainda estava no sistema quando a verificação terminou', ': still in the system when the check ended')}
            </div>
          )}
          {view === 'entity' && selected === null && created.length > 0 && <div className="flow-empty">{tr('Toque numa entidade para ver todo o seu percurso, desde que é criada até ser eliminada.', 'Tap an entity to see its whole path, from creation to disposal.')}</div>}
          {rows.length === 0 && (view === 'all' || created.length === 0) && <div className="flow-empty">{tr('Carregue em ▶︎ ou em ▶︎| para avançar.', 'Press ▶︎ or ▶︎| to advance.')}</div>}
          {rows.map((i) => {
            const s = steps[i];
            return (
              <div key={i} className={`flow-row k-${s.kind} ${i === cursor - 1 ? 'current' : ''} ${i >= cursor ? 'future' : ''} ${s.kind === 'decide' && s.result === false ? 'false' : ''}`}>
                <span className="flow-t">{fmtT(s.t)}</span>
                <span className="flow-k">{KIND_ICON[s.kind]}</span>
                <div className="flow-txt">
                  {view === 'all' && <b className="flow-who">{tr('n.º', '#')}{tr(' ', '')}{s.entity} · </b>}
                  {s.kind === 'move' ? (
                    <>
                      {tr('ligação', 'connection')} <b>{blockName(s.blockId)}</b>
                      {s.port && s.port !== 'out' ? ` (${tr('saída', 'exit')} ${model.blocks.find((b) => b.id === s.blockId && b.type === 'decide') ? portName(model, s.blockId, s.port) : s.port})` : ''} → <b>{blockName(s.to)}</b>
                    </>
                  ) : (
                    <>
                      <b>{blockName(s.blockId)}</b>: {s.text}
                    </>
                  )}
                  {s.details && s.details.length > 0 && (
                    <ul>
                      {s.details.map((d, k) => (
                        <li key={k}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function portName(model: Model, blockId: string, port: string): string {
  const b = model.blocks.find((x) => x.id === blockId);
  if (!b || b.type !== 'decide') return port;
  return b.branches.find((br) => br.port === port)?.label ?? tr('Senão', 'Else');
}
