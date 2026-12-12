// Small form controls shared by the dashboard screens.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Plus, X } from "lucide-react";

export function Field({
  label, error, hint, children, className = "", id,
}: { label: ReactNode; error?: string; hint?: ReactNode; children: ReactNode; className?: string; id: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <p id={`${id}-err`} className="field-error">
        {error}
      </p>
    </div>
  );
}

/** Props for an input inside a Field. */
export const inputProps = (id: string, error?: string) => ({
  id,
  name: id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": `${id}-err`,
  className: "input",
});

/** One choice from a short list, as chips. Tapping the chosen chip again clears it. */
export function Chips<T extends string | number>({
  legend, options, value, onChange, error, clearable = true,
}: {
  legend: ReactNode;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (v: T | null) => void;
  error?: string;
  clearable?: boolean;
}) {
  return (
    <fieldset>
      <legend className="label mb-2">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            className="chip"
            aria-pressed={value === o.value}
            onClick={() => onChange(value === o.value && clearable ? null : o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      {error !== undefined && <p className="field-error">{error}</p>}
    </fieldset>
  );
}

export interface ComboOption {
  id: number;
  label: string;
  hint?: string;
  dim?: boolean;
}

/**
 * Type-ahead picker (ARIA combobox). Shows matches as you type; Enter picks
 * the first. With onCreate, offers "Add “text”" when nothing matches exactly.
 */
export function Combobox({
  id, label, options, value, onChange, onCreate, error, placeholder, disabled, createLabel = "Add", autoFocus,
}: {
  id: string;
  label: ReactNode;
  options: ComboOption[];
  value: number | null;
  onChange: (id: number | null) => void;
  onCreate?: (text: string) => Promise<number | null>;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
  createLabel?: string;
  autoFocus?: boolean;
}) {
  const selected = options.find((o) => o.id === value) ?? null;
  const [text, setText] = useState(selected?.label ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);

  // Keep the text in step when the value changes from outside.
  useEffect(() => {
    setText(selected?.label ?? "");
  }, [selected?.label]);

  const q = text.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q || (selected && selected.label.toLowerCase() === q)) return options.slice(0, 60);
    const starts = options.filter((o) => o.label.toLowerCase().startsWith(q));
    const contains = options.filter((o) => !o.label.toLowerCase().startsWith(q) && o.label.toLowerCase().includes(q));
    return [...starts, ...contains].slice(0, 60);
  }, [options, q, selected]);
  const exact = options.some((o) => o.label.toLowerCase() === q);
  const canCreate = !!onCreate && q.length > 0 && !exact;
  const total = matches.length + (canCreate ? 1 : 0);

  const choose = async (i: number) => {
    setCreateError("");
    if (i < matches.length) {
      onChange(matches[i].id);
      setText(matches[i].label);
      setOpen(false);
      return;
    }
    if (canCreate && onCreate) {
      setBusy(true);
      try {
        const newId = await onCreate(text.trim());
        if (newId != null) {
          onChange(newId);
          setOpen(false);
        }
      } catch (e) {
        setCreateError((e as Error).message);
      } finally {
        setBusy(false);
      }
    }
  };

  const err = error || createError;
  return (
    <div className="relative">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <input
          ref={input}
          id={id}
          name={id}
          type="text"
          role="combobox"
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          autoFocus={autoFocus}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && total ? `${listId}-${active}` : undefined}
          aria-invalid={err ? true : undefined}
          aria-describedby={`${id}-err`}
          placeholder={placeholder}
          disabled={disabled || busy}
          className="input pr-10"
          value={text}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => {
            // Leave the text matching the chosen value, unless it was cleared.
            setTimeout(() => {
              setOpen(false);
              if (!text.trim()) onChange(null);
              else setText(options.find((o) => o.id === value)?.label ?? "");
            }, 150);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(total - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && open && total) {
              e.preventDefault();
              void choose(active);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {text && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear"
            className="absolute top-0 right-0 grid size-11 place-items-center text-muted hover:text-ink"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setText("");
              onChange(null);
              setOpen(true);
              input.current?.focus();
            }}
          >
            <X className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
        )}
      </div>
      {open && total > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-(--z-dropdown) max-h-72 overflow-y-auto border border-ink bg-paper"
          onMouseDown={(e) => e.preventDefault()}
        >
          {matches.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.id === value}
              onClick={() => void choose(i)}
              onMouseEnter={() => setActive(i)}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 ${i === active ? "bg-paper-3" : ""} ${o.dim ? "text-muted" : ""}`}
            >
              <span>{o.label}</span>
              {o.hint && <span className="text-sm text-muted">{o.hint}</span>}
            </li>
          ))}
          {canCreate && (
            <li
              id={`${listId}-${matches.length}`}
              role="option"
              aria-selected={false}
              onClick={() => void choose(matches.length)}
              onMouseEnter={() => setActive(matches.length)}
              className={`flex min-h-11 cursor-pointer items-center gap-2 border-t border-rule px-3 font-medium ${active === matches.length ? "bg-paper-3" : ""}`}
            >
              <Plus className="size-4" strokeWidth={1.75} aria-hidden />
              {createLabel} “{text.trim()}”
            </li>
          )}
        </ul>
      )}
      <p id={`${id}-err`} className="field-error">
        {err}
      </p>
    </div>
  );
}

/** A modal dialog using <dialog>, so focus and Escape behave natively. Rendered in <body>, so it never nests inside another form. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink backdrop:bg-ink/50 sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-[36rem]"
    >
      {open && (
        <div className="flex flex-col">
          <div className="sticky top-0 z-(--z-raised) flex items-center justify-between gap-4 bg-paper px-4 py-3 sm:px-6">
            <h2 id={headingId} className="text-xl leading-none">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid size-11 place-items-center">
              <X className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          <div className="px-4 pb-6 sm:px-6">{children}</div>
        </div>
      )}
    </dialog>,
    document.body,
  );
}

/** Copies text and briefly says so. */
export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
    } catch {
      window.prompt("Copy this link", text);
    }
  };
  return { copied, copy };
}
