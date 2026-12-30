import { CaretDown, Check, MagnifyingGlass, X } from '@phosphor-icons/react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { Option } from '@distrosmith/engine';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'primary' | 'plain' | 'quiet' | 'danger';
  small?: boolean;
};
export const Button = ({ kind = 'plain', small, className = '', ...rest }: ButtonProps) => (
  <button type="button" className={`button ${kind} ${small ? 'small' : ''} ${className}`} {...rest} />
);

export const IconButton = ({
  label,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button type="button" className="icon-button" aria-label={label} title={label} {...rest}>
    {children}
  </button>
);

interface Editable<T> {
  value: T;
  onChange: (value: T) => void;
}

type TextProps = Editable<string> & { ref?: Ref<HTMLInputElement> } & Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'value' | 'onChange'
  > & { mono?: boolean };
export const TextInput = ({ value, onChange, mono, className = '', ...rest }: TextProps) => (
  <input
    className={`input ${mono ? 'mono' : ''} ${className}`}
    spellCheck={!mono}
    autoComplete="off"
    value={value}
    onChange={(event) => onChange(event.target.value)}
    {...rest}
  />
);

export function TextArea({
  value,
  onChange,
  mono,
  placeholder,
  label,
  rows = 3,
}: Editable<string> & { mono?: boolean; placeholder?: string; label?: string; rows?: number }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = area.current!;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight + 2, 420)}px`;
  }, [value]);
  return (
    <textarea
      ref={area}
      className={`input area ${mono ? 'mono' : ''}`}
      rows={rows}
      spellCheck={!mono}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = '',
  label,
}: Editable<number> & { min: number; max: number; step?: number; unit?: string; label: string }) {
  const [draft, setDraft] = useState<string>();
  const asPercent = max === 1;
  const shown = asPercent ? Math.round(value * 100) : value;
  const commit = () => {
    const typed = Number(draft);
    if (draft !== undefined && draft !== '' && Number.isFinite(typed))
      onChange(Math.min(max, Math.max(min, asPercent ? typed / 100 : typed)));
    setDraft(undefined);
  };
  return (
    <div className="number">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--share': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <label className="number-value">
        <input
          className="input"
          inputMode="decimal"
          aria-label={`${label}, exact value`}
          value={draft ?? shown}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => event.key === 'Enter' && commit()}
        />
        <span>{asPercent ? '%' : unit}</span>
      </label>
    </div>
  );
}

export const Toggle = ({
  value,
  onChange,
  label,
  labelledBy,
}: Editable<boolean> & { label?: string; labelledBy?: string }) => (
  <button
    type="button"
    role="switch"
    className="toggle"
    aria-checked={value}
    aria-label={label}
    aria-labelledby={labelledBy}
    onClick={() => onChange(!value)}
  >
    <span />
  </button>
);

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: Editable<T> & { options: Array<{ value: T; label: string; disabled?: string }>; label: string }) {
  const name = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} title={option.disabled}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={Boolean(option.disabled)}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

const OptionText = ({ option }: { option: Option }) => (
  <span className="option-text">
    <span className="option-label">
      {option.label}
      {option.note && <span className="option-note">{option.note}</span>}
    </span>
    {(option.disabled ?? option.summary) && (
      <span className="option-summary">{option.disabled ?? option.summary}</span>
    )}
  </span>
);

/** Options that work come first; the rest stay visible with the reason they do not. */
const usableFirst = (options: Option[]): Option[] =>
  [...options].sort((a, b) => Number(Boolean(a.disabled)) - Number(Boolean(b.disabled)));

export function RadioList({
  value,
  onChange,
  options,
  label,
}: Editable<string> & { options: Option[]; label: string }) {
  const name = useId();
  return (
    <div className="options" role="radiogroup" aria-label={label}>
      {usableFirst(options).map((option) => (
        <label key={option.value} className="option">
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={Boolean(option.disabled) && option.value !== value}
            onChange={() => onChange(option.value)}
          />
          <OptionText option={option} />
        </label>
      ))}
    </div>
  );
}

export function CheckList({
  value,
  onChange,
  options,
  label,
}: Editable<string[]> & { options: Option[]; label: string }) {
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((entry) => entry !== id) : [...value, id]);
  return (
    <div className="options" role="group" aria-label={label}>
      {usableFirst(options).map((option) => (
        <label key={option.value} className="option">
          <input
            type="checkbox"
            checked={value.includes(option.value)}
            disabled={Boolean(option.disabled) && !value.includes(option.value)}
            onChange={() => toggle(option.value)}
          />
          <OptionText option={option} />
        </label>
      ))}
    </div>
  );
}

/** A long choice that shows its current value and opens in place. */
export function Picker({
  value,
  onChange,
  options,
  label,
}: Editable<string> & { options: Option[]; label: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.value === value) ?? { value, label: value };
  useEffect(() => {
    if (open)
      (
        list.current?.querySelector<HTMLElement>('input:checked') ??
        list.current?.querySelector<HTMLElement>('input')
      )?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <div
      className="picker"
      onKeyDown={(event) => {
        if (open && (event.key === 'Escape' || event.key === 'Enter')) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="picker-button"
        aria-expanded={open}
        aria-label={`${label}: ${current.label}`}
        onClick={() => setOpen(!open)}
      >
        <OptionText option={current} />
        <CaretDown aria-hidden />
      </button>
      {open && (
        <div ref={list} className="picker-list">
          <RadioList {...{ value, onChange, options, label }} />
        </div>
      )}
    </div>
  );
}

/** Text field with suggestions, for time zones, languages and other long lists. */
export function Combobox({
  value,
  onChange,
  options,
  label,
  limit = 60,
}: Editable<string> & { options: Option[]; label: string; limit?: number }) {
  const id = useId();
  const [query, setQuery] = useState<string>();
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const wanted = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const matches = options
    .filter((option) => {
      const text = `${option.label} ${option.value}`.toLowerCase();
      return wanted.every((word) => text.includes(word));
    })
    .slice(0, limit);
  const open = query !== undefined;
  const choose = (option?: Option) => {
    if (option) onChange(option.value);
    setQuery(undefined);
  };
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setQuery(undefined);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(matches[active]);
    }
    const move = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!move) return;
    event.preventDefault();
    if (open) setActive((active + move + matches.length) % Math.max(1, matches.length));
    else setQuery('');
  };
  return (
    <div className="combobox">
      <input
        className="input"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        value={query ?? options.find((option) => option.value === value)?.label ?? value}
        onFocus={(event) => event.target.select()}
        onBlur={() => setQuery(undefined)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onClick={() => !open && setQuery('')}
        onKeyDown={onKeyDown}
      />
      <CaretDown aria-hidden />
      {open && (
        <ul id={id} ref={list} role="listbox" aria-label={label}>
          {matches.map((option, i) => (
            <li
              key={option.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={option.value === value}
              data-active={i === active || undefined}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
            >
              <span>{option.label}</span>
              {option.summary && <span className="option-summary">{option.summary}</span>}
              {option.value === value && <Check aria-hidden />}
            </li>
          ))}
          {matches.length === 0 && <li className="empty">Nothing matches “{query}”</li>}
        </ul>
      )}
    </div>
  );
}

export function SearchInput({ value, onChange, label, ...rest }: TextProps & { label: string }) {
  return (
    <div className="search-input">
      <MagnifyingGlass aria-hidden />
      <TextInput
        value={value}
        onChange={onChange}
        aria-label={label}
        placeholder={label}
        type="search"
        {...rest}
      />
    </div>
  );
}

export function ListInput({
  value,
  onChange,
  placeholder,
  label,
}: Editable<string[]> & { placeholder: string; label: string }) {
  const [draft, setDraft] = useState('');
  const entry = useRef<HTMLInputElement>(null);
  const add = () => {
    const added = draft
      .split(placeholder.includes(' ') ? /\n/ : /[\s,]+/)
      .map((part) => part.trim())
      .filter((part) => part && !value.includes(part));
    if (added.length) onChange([...value, ...added]);
    setDraft('');
  };
  const remove = (item: string) => {
    onChange(value.filter((other) => other !== item));
    entry.current?.focus();
  };
  return (
    <div className="list-input">
      {value.length > 0 && (
        <ul>
          {value.map((item) => (
            <li key={item}>
              <code>{item}</code>
              <IconButton label={`Remove ${item}`} onClick={() => remove(item)}>
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <div className="entry">
        <TextInput
          ref={entry}
          mono
          value={draft}
          onChange={setDraft}
          placeholder={placeholder}
          aria-label={`Add to ${label}`}
          onKeyDown={(event) => event.key === 'Enter' && add()}
        />
        <Button onClick={add} disabled={!draft.trim()}>
          Add
        </Button>
      </div>
    </div>
  );
}

export function MapInput({
  value,
  onChange,
  keyLabel,
  valueLabel,
  label,
}: Editable<Record<string, string>> & { keyLabel: string; valueLabel: string; label: string }) {
  const [key, setKey] = useState('');
  const [text, setText] = useState('');
  const add = () => {
    if (!key.trim()) return;
    onChange({ ...value, [key.trim()]: text });
    setKey('');
    setText('');
  };
  const remove = (name: string) =>
    onChange(Object.fromEntries(Object.entries(value).filter(([other]) => other !== name)));
  return (
    <div className="map-input">
      {Object.entries(value).map(([name, content]) => (
        <div className="pair" key={name}>
          <code>{name}</code>
          <TextInput
            mono
            aria-label={name}
            value={content}
            onChange={(next) => onChange({ ...value, [name]: next })}
          />
          <IconButton label={`Remove ${name}`} onClick={() => remove(name)}>
            <X />
          </IconButton>
        </div>
      ))}
      <div className="pair">
        <TextInput
          mono
          value={key}
          onChange={setKey}
          placeholder={keyLabel}
          aria-label={`New name in ${label}`}
        />
        <TextInput
          mono
          value={text}
          onChange={setText}
          placeholder={valueLabel}
          aria-label={`New value in ${label}`}
          onKeyDown={(event) => event.key === 'Enter' && add()}
        />
        <Button onClick={add} disabled={!key.trim()}>
          Add
        </Button>
      </div>
    </div>
  );
}

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}
/** Native modal: focus is held inside and returns to whatever opened it. */
export function Dialog({ title, onClose, children, wide }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [origin] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (origin?.isConnected) origin.focus();
    };
  }, [origin]);
  return (
    <dialog
      ref={dialog}
      className={wide ? 'dialog wide' : 'dialog'}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === dialog.current && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Runs an action, keeping track of whether it is under way and what went wrong. */
export function useAction<A extends unknown[]>(action: (...parameters: A) => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async (...parameters: A) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      await action(...parameters);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, problem };
}

export const Problem = ({ children }: { children?: ReactNode }) =>
  children ? (
    <p className="problem" role="alert">
      {children}
    </p>
  ) : null;
