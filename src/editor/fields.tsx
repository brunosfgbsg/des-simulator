import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ExprHelper, type Snippet } from './ExprHelper';
import { ExprError, parseExpr } from '../model/expr';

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
export function NumberInput({ value, onChange, min, step, integer }: {
  value: number | undefined;
  onChange: (v: number) => void;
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
        if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(integer ? Math.round(v) : v);
      }}
    />
  );
}

export function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

/** Campo de expressão com verificação de sintaxe imediata e ajudante (botão ƒx). */
export function ExprInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [helper, setHelper] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  let error: string | null = null;
  if (value.trim()) {
    try {
      parseExpr(value);
    } catch (e) {
      error = e instanceof ExprError ? e.message : String(e);
    }
  }
  const insert = (s: Snippet) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + s.text + value.slice(end);
    onChange(next);
    const pos = start + (s.cursor ?? s.text.length);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };
  return (
    <>
      <div className="expr-wrap">
        <input
          ref={ref}
          type="text"
          className={`expr ${error ? 'invalid' : ''}`}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className={`fx-btn ${helper ? 'active' : ''}`}
          title="Ajudante de expressões"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setHelper((h) => !h)}
        >
          ƒx
        </button>
      </div>
      {error && <span className="field-error">{error}</span>}
      {helper && <ExprHelper onInsert={insert} />}
    </>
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
