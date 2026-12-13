/**
 * Preferências simples da app, guardadas no dispositivo e aplicadas como
 * atributos no <html> (o CSS trata do resto).
 */
const FLOW_HIGHLIGHT_KEY = 'des-simulator:flow-highlight';

/** Verificar fluxo: realçar os blocos com entidades e o bloco ativo (por omissão, sim). */
export function getFlowHighlight(): boolean {
  return localStorage.getItem(FLOW_HIGHLIGHT_KEY) !== 'off';
}

export function setFlowHighlight(on: boolean) {
  localStorage.setItem(FLOW_HIGHLIGHT_KEY, on ? 'on' : 'off');
  applyPrefs();
}

export function applyPrefs() {
  document.documentElement.dataset.flowHighlight = getFlowHighlight() ? 'on' : 'off';
}
