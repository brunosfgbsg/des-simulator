import type { Model } from '../model/types';
import type { SimulationReport } from '../engine/runner';

/**
 * Últimos resultados de cada modelo, guardados no dispositivo, para os poder
 * consultar sem voltar a simular.
 */
const KEY = (modelId: string) => `des-simulator:results:${modelId}`;

export interface StoredResults {
  report: SimulationReport;
  /** Impressão digital do modelo no momento da simulação. */
  fingerprint: string;
  savedAt: number;
}

/**
 * Impressão digital do que influencia os resultados: ignora o nome e a
 * descrição do modelo, as posições dos blocos e opções só de visualização.
 */
export function modelFingerprint(m: Model): string {
  const relevant = {
    settings: { ...m.settings, showStreams: undefined },
    resources: m.resources,
    variables: m.variables,
    attributes: m.attributes,
    timeStatistics: m.timeStatistics ?? [],
    blocks: m.blocks.map((b) => ({ ...b, position: undefined })),
    connections: m.connections.map((c) => ({ from: c.from, fromPort: c.fromPort, to: c.to })),
  };
  const s = JSON.stringify(relevant);
  // FNV-1a de 32 bits, duas passagens com sementes diferentes (64 bits no total)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function saveResults(modelId: string, model: Model, report: SimulationReport) {
  const data: StoredResults = { report, fingerprint: modelFingerprint(model), savedAt: Date.now() };
  try {
    localStorage.setItem(KEY(modelId), JSON.stringify(data));
  } catch {
    // Sem espaço: guarda sem os valores brutos de cada replicação.
    try {
      localStorage.setItem(KEY(modelId), JSON.stringify({ ...data, report: { ...report, raw: [] } }));
    } catch {
      /* desiste em silêncio: os resultados continuam visíveis nesta sessão */
    }
  }
}

export function loadResults(modelId: string): StoredResults | null {
  try {
    const raw = localStorage.getItem(KEY(modelId));
    return raw ? (JSON.parse(raw) as StoredResults) : null;
  } catch {
    return null;
  }
}

export function deleteResults(modelId: string) {
  localStorage.removeItem(KEY(modelId));
}
