import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ExprHelper, type Snippet } from './ExprHelper';
import { ExprError, exprForDisplay, exprForStorage, parseExpr } from '../model/expr';
import { tr } from '../i18n';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Campo numérico que aceita texto temporariamente inválido enquanto se escreve. */
export function NumberInput({ value, onChange, onClear, min, step, integer }: {
  value: number | undefined;
  onChange: (v: number) => void;
  /** Campo opcional: chamado quando a caixa fica vazia (ex.: "sem limite"). */
  onClear?: () => void;
  min?: number;
  step?: number;
  integer?: boolean;
}) {
  const [text, setText] = useState(value === undefined || Number.isNaN(value) ? '' : String(value));
  useEffect(() => {
    if (Number(text.replace(',', '.')) !== value) setText(value === undefined || Number.isNaN(value) ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      data-min={min}
      data-step={step}
      onChange={(e) => {
        setText(e.target.value);
        const v = Number(e.target.value.replace(',', '.'));
        if (e.target.value.trim() === '') onClear?.();
        else if (Number.isFinite(v)) onChange(integer ? Math.round(v) : v);
      }}
    />
  );
}

export function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

function exprError(value: string): string | null {
  if (!value.trim()) return null;
  try {
    parseExpr(value);
    return null;
  } catch (e) {
    return e instanceof ExprError ? e.message : String(e);
  }
}

/**
 * Campo de expressão com verificação de sintaxe imediata. O botão ƒx abre o
 * ajudante numa janela centrada no ecrã (não altera o tamanho do painel) que
 * fecha com "Concluído".
 */
export function ExprInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  // Os modelos guardam os nomes das funções em português; em inglês o campo
  // mostra e aceita os nomes ingleses (NQ, NR...).
  return <ExprInputShown value={exprForDisplay(value)} onChange={(v) => onChange(exprForStorage(v))} placeholder={placeholder} />;
}

function ExprInputShown({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [helper, setHelper] = useState(false);
  const error = exprError(value);
  return (
    <>
      <div className="expr-wrap">
        <input
          type="text"
          className={`expr ${error ? 'invalid' : ''}`}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className={`fx-btn ${helper ? 'active' : ''}`} title={tr('Ajudante de expressões', 'Expression builder')} onClick={() => setHelper(true)}>
          ƒx
        </button>
      </div>
      {error && <span className="field-error">{error}</span>}
      {helper && <ExprDialog value={value} onChange={onChange} placeholder={placeholder} onClose={() => setHelper(false)} />}
    </>
  );
}

function ExprDialog({ value, onChange, placeholder, onClose }: { value: string; onChange: (v: string) => void; placeholder?: string; onClose: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  // Última posição do cursor no campo; os elementos são inseridos aí sem
  // focar o campo (no iPad/iPhone isso abriria o teclado e mexeria no ecrã).
  const sel = useRef<[number, number]>([value.length, value.length]);
  const error = exprError(value);
  const remember = () => {
    const el = ref.current;
    if (el) sel.current = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
  };
  const insert = (s: Snippet) => {
    const [start, end] = sel.current;
    const a = Math.min(start, value.length);
    const b = Math.min(end, value.length);
    const next = value.slice(0, a) + s.text + value.slice(b);
    onChange(next);
    const pos = a + (s.cursor ?? s.text.length);
    sel.current = [pos, pos];
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el && document.activeElement === el) el.setSelectionRange(pos, pos);
    });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="modal-backdrop expr-backdrop" onClick={onClose}>
      <div className="modal expr-dialog" role="dialog" aria-label={tr('Ajudante de expressões', 'Expression builder')} onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          <span className="fx-title">ƒx</span> {tr('Construir expressão', 'Build expression')}
          <button className="primary-btn expr-done" onClick={onClose}>{tr('Concluído', 'Done')}</button>
        </div>
        <div className="expr-preview">
          <input
            ref={ref}
            type="text"
            className={`expr ${error ? 'invalid' : ''}`}
            value={value}
            placeholder={placeholder}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => { onChange(e.target.value); remember(); }}
            onSelect={remember}
            onKeyUp={remember}
            onClick={remember}
          />
          <button type="button" className="icon-btn" title={tr('Apagar tudo', 'Clear all')} onClick={() => { onChange(''); sel.current = [0, 0]; }}>⌫</button>
        </div>
        {error ? <span className="field-error">{error}</span> : <span className="field-hint">{value.trim() ? tr('Expressão válida.', 'Valid expression.') : tr('Toque nos elementos abaixo para construir a expressão.', 'Tap the items below to build the expression.')}</span>}
        <div className="expr-dialog-body">
          <ExprHelper onInsert={insert} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Select<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}
