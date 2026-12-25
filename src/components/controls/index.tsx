import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import type { IconType } from 'react-icons';
import {
  LuChevronDown,
  LuChevronRight,
  LuCircleAlert,
  LuCircleCheck,
  LuInfo,
  LuRotateCcw,
  LuTriangleAlert,
  LuX,
} from 'react-icons/lu';
import { clampTo, isHex } from '../../presets/ranges';
import { cx } from '../../utils/cx';

/* ── buttons ────────────────────────────────────────────────────────────── */

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'default' | 'primary' | 'gradient' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: IconType;
};

export function Button({ variant = 'default', size = 'md', icon: Icon, children, className, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx('btn', variant !== 'default' && `btn-${variant}`, size === 'sm' && 'btn-sm', className)}
      {...rest}
    >
      {Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden="true" />}
      {children}
    </button>
  );
}

type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: IconType;
  label: string;
  active?: boolean;
  size?: number;
};

export function IconButton({ icon: Icon, label, active, size = 17, className, title, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      className={cx('icon-btn', className)}
      aria-label={label}
      title={title ?? label}
      aria-pressed={active}
      {...rest}
    >
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

/* ── layout helpers ─────────────────────────────────────────────────────── */

export function PanelHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="panel-head">
      <h2>{title}</h2>
      {children}
    </header>
  );
}

export function Group({
  title,
  children,
  action,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section className="group" data-open={open || undefined}>
      <div className="group-head">
        <button
          type="button"
          className="group-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
        >
          <LuChevronRight size={14} className="chev" aria-hidden="true" />
          <span>{title}</span>
        </button>
        {action}
      </div>
      <div className="group-body" id={bodyId} inert={!open}>
        <div className="group-inner">{children}</div>
      </div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <span className="field-label" id={id}>
        {label}
      </span>
      <div role="group" aria-labelledby={id}>
        {children}
      </div>
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export function Notice({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'warn' | 'error' | 'success';
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon = tone === 'error' ? LuCircleAlert : tone === 'warn' ? LuTriangleAlert : tone === 'success' ? LuCircleCheck : LuInfo;
  return (
    <div className="notice" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={16} aria-hidden="true" />
      <div className="notice-body">{children}</div>
      {action}
    </div>
  );
}

/* ── inputs ─────────────────────────────────────────────────────────────── */

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  disabled?: boolean;
  hint?: string;
  onChange: (value: number) => void;
}

export function Slider({ label, value, min, max, step = 1, unit = '', defaultValue, disabled, hint, onChange }: SliderProps) {
  const id = useId();
  const decimals = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
  const [text, setText] = useState<string | null>(null);
  const cancelled = useRef(false);
  const shown = value.toFixed(decimals);
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const changed = defaultValue !== undefined && Math.abs(value - defaultValue) > step / 2;

  const commit = (raw: string) => {
    setText(null);
    const n = Number(raw.replace(',', '.'));
    if (Number.isFinite(n)) onChange(clampTo(n, { min, max, step }));
  };

  return (
    <div className="slider" data-disabled={disabled || undefined}>
      <div className="slider-head">
        <label
          className="field-label"
          htmlFor={id}
          title={defaultValue !== undefined ? 'Double-click to reset' : undefined}
          onDoubleClick={() => defaultValue !== undefined && !disabled && onChange(defaultValue)}
        >
          {label}
        </label>
        <div className="slider-value">
          {changed && !disabled && (
            <button
              type="button"
              className="slider-reset"
              aria-label={`Reset ${label}`}
              title="Reset to default"
              onClick={() => onChange(defaultValue!)}
            >
              <LuRotateCcw size={12} aria-hidden="true" />
            </button>
          )}
          <input
            className="num"
            inputMode="decimal"
            aria-label={`${label} value`}
            value={text ?? shown}
            disabled={disabled}
            onFocus={(e) => {
              cancelled.current = false;
              setText(shown);
              e.currentTarget.select();
            }}
            onChange={(e) => setText(e.target.value)}
            onBlur={(e) => {
              if (text !== null && !cancelled.current) commit(e.target.value);
              else setText(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                cancelled.current = true;
                e.currentTarget.blur();
              }
            }}
          />
          {unit && <span className="unit">{unit}</span>}
        </div>
      </div>
      <input
        id={id}
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--pct': `${pct}%` } as CSSProperties}
        aria-valuetext={`${shown}${unit}`}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export function Switch({
  label,
  checked,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="switch-row" data-disabled={disabled || undefined}>
      <div className="switch-text" onClick={() => !disabled && onChange(!checked)}>
        <span id={id} className="switch-label">
          {label}
        </span>
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        disabled={disabled}
        className="switch"
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

export interface SegOption<T extends string | number> {
  value: T;
  label?: string;
  icon?: IconType;
  title?: string;
  disabled?: boolean;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: SegOption<T>[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={cx('seg', className)} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className="seg-btn"
          aria-pressed={o.value === value}
          aria-label={o.label ? undefined : o.title}
          title={o.title ?? o.label}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <o.icon size={15} aria-hidden="true" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  label,
}: {
  value: T;
  tabs: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          className="tab"
          aria-selected={t.value === value}
          tabIndex={t.value === value ? 0 : -1}
          onClick={() => onChange(t.value)}
          onKeyDown={(e) => {
            const i = tabs.findIndex((x) => x.value === value);
            if (e.key === 'ArrowRight') onChange(tabs[(i + 1) % tabs.length]!.value);
            if (e.key === 'ArrowLeft') onChange(tabs[(i - 1 + tabs.length) % tabs.length]!.value);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="select">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <LuChevronDown size={15} aria-hidden="true" />
      </div>
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  return (
    <div className="field color-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="color-input">
        <span className="swatch" style={{ background: value }}>
          <input id={id} type="color" value={value} aria-label={label} onChange={(e) => onChange(e.target.value.toLowerCase())} />
        </span>
        <input
          className="hex"
          value={text ?? value.toUpperCase()}
          maxLength={7}
          spellCheck={false}
          aria-label={`${label}, hex value`}
          onFocus={(e) => {
            setText(value.toUpperCase());
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const raw = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
            setText(raw);
            if (isHex(raw)) onChange(raw.toLowerCase());
          }}
          onBlur={() => setText(null)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  hint,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  hint?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="text-input"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

/* ── progress ───────────────────────────────────────────────────────────── */

export function ProgressBar({ value, label, tone = 'violet' }: { value: number | null; label: string; tone?: 'violet' | 'rec' | 'cyan' }) {
  return (
    <div
      className="progress"
      data-tone={tone}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.round(value * 100)}
    >
      <div
        className="progress-bar"
        data-indeterminate={value === null || undefined}
        style={{ '--p': `${Math.max(0, Math.min(1, value ?? 0)) * 100}%` } as CSSProperties}
      />
    </div>
  );
}

/* ── dialog ─────────────────────────────────────────────────────────────── */

export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current;
    root?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== 'Tab' || !root) return;
      const items = [
        ...root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="dialog"
        data-wide={wide || undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={ref}
      >
        <header className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <IconButton icon={LuX} label="Close" onClick={onClose} />
        </header>
        {children}
      </div>
    </div>
  );
}
