import { findComponent } from '@distrosmith/catalog';
import {
  SCRIPT_POINTS,
  type AppRule,
  type CommandSpec,
  type KeyBinding,
  type OsFileSpec,
  type RepoSpec,
  type ScriptPoint,
  type ScriptSpec,
} from '@distrosmith/core';
import { componentOptions } from '@distrosmith/engine';
import { COMMAND_ACTIONS, WINDOW_ACTIONS } from '@distrosmith/theme';
import { CaretRight, X } from '@phosphor-icons/react';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { api, type PackageHit } from '../state/api.ts';
import { useDerived } from '../state/derived.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import {
  Button,
  IconButton,
  ListInput,
  NumberInput,
  Problem,
  SearchInput,
  Segmented,
  TextArea,
  TextInput,
  Toggle,
  useAction,
} from '../ui/controls.tsx';
import { megabytes } from '../ui/format.ts';
import type { ViewProps } from './views.tsx';

interface RecordsProps<T> {
  value: T[];
  onChange: (value: T[]) => void;
  blank: () => T;
  title: (item: T) => string;
  detail?: (item: T) => string;
  add: string;
  children: (item: T, set: (change: Partial<T>) => void) => ReactNode;
}

/** An editable list whose entries open one at a time. */
function Records<T extends object>({
  value,
  onChange,
  blank,
  title,
  detail,
  add,
  children,
}: RecordsProps<T>) {
  const [open, setOpen] = useState<number>();
  const replace = (index: number, change: Partial<T>) =>
    onChange(value.map((item, i) => (i === index ? { ...item, ...change } : item)));
  return (
    <div className="stack">
      {value.length > 0 && (
        <ul className="records">
          {value.map((item, i) => (
            <li key={i}>
              <div className="record-line">
                <button
                  type="button"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? undefined : i)}
                >
                  <CaretRight aria-hidden />
                  <b>{title(item) || 'Unnamed'}</b>
                  {detail && <small>{detail(item)}</small>}
                </button>
                <IconButton
                  label={`Remove ${title(item)}`}
                  onClick={() => {
                    onChange(value.filter((_, other) => other !== i));
                    setOpen(undefined);
                  }}
                >
                  <X />
                </IconButton>
              </div>
              {open === i && (
                <div className="stack record-body">{children(item, (change) => replace(i, change))}</div>
              )}
            </li>
          ))}
        </ul>
      )}
      <Button
        onClick={() => {
          onChange([...value, blank()]);
          setOpen(value.length);
        }}
      >
        {add}
      </Button>
    </div>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="line">
    <span>{label}</span>
    {children}
  </div>
);

export const AppRulesView = ({ value, onChange }: ViewProps<AppRule[]>) => (
  <Records
    value={value}
    onChange={onChange}
    add="Add a rule"
    title={({ app }) => app}
    detail={({ opacity }) => (opacity < 1 ? `${Math.round(opacity * 100)}% opaque` : '')}
    blank={(): AppRule => ({
      app: '',
      opacity: 1,
      radius: 12,
      floating: false,
      workspace: 0,
      scheme: 'inherit',
    })}
  >
    {(rule, set) => (
      <>
        <Line label="Application">
          <TextInput
            mono
            value={rule.app}
            onChange={(app) => set({ app })}
            placeholder="kitty"
            aria-label="Application window name"
          />
        </Line>
        <Line label="Opacity">
          <NumberInput
            label="Opacity"
            min={0.3}
            max={1}
            step={0.01}
            value={rule.opacity}
            onChange={(opacity) => set({ opacity })}
          />
        </Line>
        <Line label="Corner radius">
          <NumberInput
            label="Corner radius"
            min={0}
            max={28}
            unit="px"
            value={rule.radius}
            onChange={(radius) => set({ radius })}
          />
        </Line>
        <Line label="Open on workspace">
          <NumberInput
            label="Workspace, 0 for any"
            min={0}
            max={10}
            value={rule.workspace}
            onChange={(workspace) => set({ workspace })}
          />
        </Line>
        <Line label="Always floating">
          <Toggle label="Always floating" value={rule.floating} onChange={(floating) => set({ floating })} />
        </Line>
        <Line label="Dark or light">
          <Segmented
            label="Dark or light"
            value={rule.scheme}
            onChange={(scheme) => set({ scheme })}
            options={[
              { value: 'inherit', label: 'As the system' },
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
          />
        </Line>
      </>
    )}
  </Records>
);

export const CommandsView = ({ value, onChange }: ViewProps<CommandSpec[]>) => (
  <Records
    value={value}
    onChange={onChange}
    add="Add a command"
    title={({ name }) => name}
    detail={({ description }) => description}
    blank={(): CommandSpec => ({ name: 'my-command', description: '', body: '' })}
  >
    {(command, set) => (
      <>
        <Line label="Name to type">
          <TextInput mono value={command.name} onChange={(name) => set({ name })} aria-label="Name to type" />
        </Line>
        <Line label="Description">
          <TextInput
            value={command.description}
            onChange={(description) => set({ description })}
            aria-label="Description"
          />
        </Line>
        <TextArea
          mono
          rows={5}
          label={`What ${command.name} runs`}
          value={command.body}
          onChange={(body) => set({ body })}
          placeholder={'echo "Backing up"\nrsync -a ~/Documents /mnt/backup/'}
        />
      </>
    )}
  </Records>
);

export const FilesView = ({ value, onChange }: ViewProps<OsFileSpec[]>) => (
  <Records
    value={value}
    onChange={onChange}
    add="Add a file"
    title={({ path }) => path}
    detail={({ mode }) => mode}
    blank={(): OsFileSpec => ({ path: '/etc/', content: '', mode: '0644' })}
  >
    {(entry, set) => (
      <>
        <Line label="Path">
          <TextInput mono value={entry.path} onChange={(path) => set({ path })} aria-label="Path" />
        </Line>
        <Line label="Permissions">
          <Segmented
            label="Permissions"
            value={entry.mode}
            onChange={(mode) => set({ mode })}
            options={[
              { value: '0644', label: 'Everyone reads' },
              { value: '0755', label: 'Program' },
              { value: '0600', label: 'Root only' },
            ]}
          />
        </Line>
        <TextArea
          mono
          rows={6}
          label={`Contents of ${entry.path}`}
          value={entry.content}
          onChange={(content) => set({ content })}
        />
      </>
    )}
  </Records>
);

export const ScriptsView = ({ value, onChange }: ViewProps<ScriptSpec[]>) => (
  <Records
    value={value}
    onChange={onChange}
    add="Add a script"
    title={({ name }) => name}
    detail={({ when }) => SCRIPT_POINTS[when]}
    blank={(): ScriptSpec => ({ name: 'My script', when: 'after-packages', body: '' })}
  >
    {(entry, set) => (
      <>
        <Line label="Name">
          <TextInput value={entry.name} onChange={(name) => set({ name })} aria-label="Script name" />
        </Line>
        <Line label="Runs">
          <select
            className="input"
            aria-label="When it runs"
            value={entry.when}
            onChange={(event) => set({ when: event.target.value as ScriptPoint })}
          >
            {Object.entries(SCRIPT_POINTS).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Line>
        <TextArea
          mono
          rows={6}
          label={`Contents of ${entry.name}`}
          value={entry.body}
          onChange={(body) => set({ body })}
          placeholder="systemctl enable my-service"
        />
      </>
    )}
  </Records>
);

export const ReposView = ({ value, onChange }: ViewProps<RepoSpec[]>) => (
  <Records
    value={value}
    onChange={onChange}
    add="Add a repository"
    title={({ name }) => name}
    detail={({ url }) => url}
    blank={(): RepoSpec => ({ name: 'extra', url: 'https://', key: '' })}
  >
    {(entry, set) => (
      <>
        <Line label="Name">
          <TextInput
            mono
            value={entry.name}
            onChange={(name) => set({ name })}
            aria-label="Repository name"
          />
        </Line>
        <Line label="Address">
          <TextInput
            mono
            value={entry.url}
            onChange={(url) => set({ url })}
            aria-label="Repository address"
          />
        </Line>
        <Line label="Signing key">
          <TextInput
            mono
            value={entry.key}
            onChange={(key) => set({ key })}
            placeholder="Address or fingerprint"
            aria-label="Signing key"
          />
        </Line>
      </>
    )}
  </Records>
);

const ACTION_NAMES: Record<string, string> = {
  terminal: 'Open the terminal',
  launcher: 'Open the launcher',
  files: 'Open files',
  browser: 'Open the browser',
  lock: 'Lock the screen',
  screenshot: 'Take a screenshot',
  clipboard: 'Clipboard history',
  settings: 'Open settings',
  theme: 'Switch dark and light',
  close: 'Close the window',
  fullscreen: 'Full screen',
  float: 'Float or maximize the window',
  exit: 'Sign out',
};
const MODIFIERS: Array<[keyof KeyboardEvent & string, string]> = [
  ['metaKey', 'SUPER'],
  ['ctrlKey', 'CTRL'],
  ['altKey', 'ALT'],
  ['shiftKey', 'SHIFT'],
];
const KEY_NAMES: Record<string, string> = {
  ' ': 'space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Enter: 'Return',
};

function KeyField({ binding, onChange }: { binding: KeyBinding; onChange: (keys: string) => void }) {
  const capture = (event: KeyboardEvent<HTMLInputElement>) => {
    if (
      ['Tab', 'Meta', 'Control', 'Alt', 'Shift', 'Escape', 'Backspace'].includes(event.key) ||
      !MODIFIERS.some(([held]) => event[held])
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    onChange(
      [
        ...MODIFIERS.filter(([held]) => event[held]).map(([, name]) => name),
        KEY_NAMES[event.key] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key),
      ].join('+'),
    );
  };
  return (
    <TextInput
      mono
      className="keys"
      aria-label={`Keys for ${ACTION_NAMES[binding.action] ?? binding.action}`}
      value={binding.keys}
      onChange={onChange}
      onKeyDown={capture}
    />
  );
}

export function KeybindingsView({ value, onChange }: ViewProps<KeyBinding[]>) {
  const actions = [...COMMAND_ACTIONS, ...WINDOW_ACTIONS];
  const set = (index: number, change: Partial<KeyBinding>) =>
    onChange(value.map((binding, i) => (i === index ? { ...binding, ...change } : binding)));
  const unused = actions.find((action) => !value.some((binding) => binding.action === action));
  return (
    <div className="stack">
      <p className="note">Press the keys in a field, or type them, such as SUPER+SHIFT+S.</p>
      <ul className="bindings">
        {value.map((binding, i) => {
          const custom = binding.action.startsWith('run:');
          const repeated = value.some(
            (other, j) => j < i && other.keys.toLowerCase() === binding.keys.toLowerCase(),
          );
          return (
            <li key={i} data-repeated={repeated || undefined}>
              <KeyField binding={binding} onChange={(keys) => set(i, { keys })} />
              <select
                className="input"
                aria-label={`Action for ${binding.keys}`}
                value={custom ? 'run:' : binding.action}
                onChange={(event) => set(i, { action: event.target.value })}
              >
                {actions.map((action) => (
                  <option key={action} value={action}>
                    {ACTION_NAMES[action]}
                  </option>
                ))}
                <option value="run:">Run a command</option>
              </select>
              <IconButton
                label={`Remove ${binding.keys}`}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <X />
              </IconButton>
              {custom && (
                <TextInput
                  mono
                  className="command"
                  aria-label={`Command for ${binding.keys}`}
                  placeholder="Command"
                  value={binding.action.slice(4)}
                  onChange={(text) => set(i, { action: `run:${text}` })}
                />
              )}
              {repeated && <small>These keys are already used above</small>}
            </li>
          );
        })}
      </ul>
      <Button onClick={() => onChange([...value, { keys: 'SUPER+', action: unused ?? 'run:' }])}>
        Add a shortcut
      </Button>
    </div>
  );
}

export function AppsView({ value, onChange }: ViewProps<string[]>) {
  const { context } = useDerived();
  const [query, setQuery] = useState('');
  const offered = componentOptions('app', context).map((option) => {
    const app = findComponent(option.value, 'app');
    return { option, category: app?.category ?? 'Other', size: app?.size };
  });
  const wanted = query.toLowerCase();
  const shown = offered.filter(({ option, category }) =>
    `${option.label} ${option.summary} ${category}`.toLowerCase().includes(wanted),
  );
  const categories = [...new Set(shown.map(({ category }) => category))];
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((other) => other !== id) : [...value, id]);
  return (
    <div className="stack">
      <SearchInput label="Filter applications" value={query} onChange={setQuery} />
      {categories.map((category) => (
        <fieldset key={category} className="category">
          <legend>{category}</legend>
          <div className="options two">
            {shown
              .filter((entry) => entry.category === category)
              .map(({ option, size }) => (
                <label key={option.value} className="option">
                  <input
                    type="checkbox"
                    checked={value.includes(option.value)}
                    disabled={Boolean(option.disabled) && !value.includes(option.value)}
                    onChange={() => toggle(option.value)}
                  />
                  <span className="option-text">
                    <span className="option-label">
                      {option.label}
                      {option.note && <span className="option-note">{option.note}</span>}
                    </span>
                    <span className="option-summary">
                      {option.disabled ?? option.summary}
                      {!option.disabled && size ? `, ${megabytes(size)}` : ''}
                    </span>
                  </span>
                </label>
              ))}
          </div>
        </fieldset>
      ))}
      {categories.length === 0 && (
        <p className="note">
          No application here matches “{query}”.{' '}
          <Button small onClick={() => getEditor().reveal('software.packages')}>
            Search all packages
          </Button>
        </p>
      )}
    </div>
  );
}

/** Package names with a search of the distribution's real package list. */
export function PackagesView({ value, onChange }: ViewProps<string[]>) {
  const online = useEditor((state) => state.online);
  const [text, setText] = useState('');
  const [hits, setHits] = useState<PackageHit[]>();
  const search = useAction(async () => setHits(await api.packages.search(getEditor().config, text)));
  return (
    <div className="stack">
      <ListInput label="More packages" placeholder="htop" value={value} onChange={onChange} />
      {online && (
        <form
          className="entry"
          onSubmit={(event) => {
            event.preventDefault();
            void search.run();
          }}
        >
          <SearchInput label="Search all packages" value={text} onChange={setText} />
          <Button type="submit" disabled={search.busy || text.trim().length < 2}>
            {search.busy ? 'Searching' : 'Search'}
          </Button>
        </form>
      )}
      <Problem>{search.problem}</Problem>
      {hits &&
        (hits.length ? (
          <ul className="rows hits">
            {hits.map((hit) => (
              <li key={hit.name}>
                <span>
                  <b>{hit.name}</b>
                  <small>{hit.description}</small>
                </span>
                <Button
                  small
                  disabled={value.includes(hit.name)}
                  onClick={() => onChange([...value, hit.name])}
                >
                  {value.includes(hit.name) ? 'Added' : 'Add'}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">No package matches “{text}”.</p>
        ))}
    </div>
  );
}
