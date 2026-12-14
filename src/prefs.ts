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

const DBL_DELETE_KEY = 'des-simulator:double-tap-delete';
const AUTO_CONNECT_KEY = 'des-simulator:auto-connect';

/** Editor: dois toques seguidos num bloco ou numa ligação apagam-no (por omissão, não). */
export function getDoubleTapDelete(): boolean {
  return localStorage.getItem(DBL_DELETE_KEY) === 'on';
}
export function setDoubleTapDelete(on: boolean) {
  localStorage.setItem(DBL_DELETE_KEY, on ? 'on' : 'off');
  window.dispatchEvent(new Event('des-prefs'));
}

/** Editor: um bloco novo liga-se ao bloco mais próximo com uma saída livre (por omissão, não). */
export function getAutoConnect(): boolean {
  return localStorage.getItem(AUTO_CONNECT_KEY) === 'on';
}
export function setAutoConnect(on: boolean) {
  localStorage.setItem(AUTO_CONNECT_KEY, on ? 'on' : 'off');
  window.dispatchEvent(new Event('des-prefs'));
}
