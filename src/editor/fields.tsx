import { useEffect, useState, type ReactNode } from 'react';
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

/** Campo de expressão com verificação de sintaxe imediata. */
export function ExprInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  let error: string | null = null;
  if (value.trim()) {
    try {
      parseExpr(value);
    } catch (e) {
      error = e instanceof ExprError ? e.message : String(e);
    }
  }
  return (
    <>
      <input
        type="text"
        className={`expr ${error ? 'invalid' : ''}`}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <span className="field-error">{error}</span>}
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
