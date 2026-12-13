/**
 * Ao tocar num campo de texto ou número, o valor fica todo selecionado: basta
 * escrever o novo valor, sem apagar o anterior. Exceções: campos de expressão
 * (classe "expr"), onde normalmente se edita só uma parte, e campos com
 * data-keep-caret.
 */
const TYPES = new Set(['text', 'number', 'search', 'tel', 'url', 'email', '']);

function wants(el: EventTarget | null): el is HTMLInputElement {
  return (
    el instanceof HTMLInputElement &&
    TYPES.has(el.type) &&
    !el.readOnly &&
    !el.disabled &&
    !el.classList.contains('expr') &&
    !('keepCaret' in el.dataset)
  );
}

function selectAll(el: HTMLInputElement) {
  if (document.activeElement !== el || !el.value) return;
  try {
    el.setSelectionRange(0, el.value.length);
  } catch {
    el.select();
  }
}

export function initSelectOnFocus() {
  let justFocused: HTMLInputElement | null = null;
  document.addEventListener('focusin', (e) => {
    if (!wants(e.target)) return;
    const el = e.target;
    justFocused = el;
    // depois do toque/clique (que poria o cursor no sítio tocado)
    setTimeout(() => selectAll(el), 0);
    setTimeout(() => { selectAll(el); if (justFocused === el) justFocused = null; }, 120);
  });
  // o mouseup a seguir ao foco colocaria o cursor e desfaria a seleção
  document.addEventListener('mouseup', (e) => {
    if (justFocused && e.target === justFocused) e.preventDefault();
  });
}
