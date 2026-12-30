import { getPath, type ImportedTheme, type Path } from '@distrosmith/core';
import type { ImportResult, StoreItem } from '@distrosmith/integrations';
import { useRef, useState } from 'react';
import { api } from '../state/api.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { Button, Problem, SearchInput, Segmented, TextInput, useAction } from '../ui/controls.tsx';
import { count } from '../ui/format.ts';
import type { ViewProps } from './views.tsx';

type Change = [Path, unknown];

const KINDS: Record<string, string> = {
  gtk: 'GTK themes',
  icons: 'Icons',
  cursors: 'Pointers',
  kvantum: 'Kvantum themes',
  'color-scheme': 'KDE colour schemes',
  plasma: 'Plasma themes',
  aurorae: 'KDE window frames',
  wallpaper: 'Wallpapers',
  grub: 'Boot menus',
  plymouth: 'Startup animations',
  sddm: 'Login screens',
  sounds: 'Sounds',
};
const KIND_NAMES: Record<string, string> = {
  ...KINDS,
  'gnome-extension': 'GNOME extension',
  palette: 'Colours',
};
/** The option that starts using an imported theme of each kind. */
const USES: Partial<Record<ImportedTheme['kind'], string>> = {
  gtk: 'look.gtkTheme',
  icons: 'look.iconTheme',
  cursors: 'look.cursorTheme',
  sounds: 'look.soundTheme',
};
/** Kinds whose imported theme replaces the generated one without an option of its own. */
const ADOPTS: ReadonlySet<ImportedTheme['kind']> = new Set([
  'kvantum',
  'plasma',
  'aurorae',
  'grub',
  'plymouth',
  'sddm',
]);
const STORES = [
  { value: 'pling', label: 'KDE Store and Pling' },
  { value: 'github', label: 'GitHub' },
  { value: 'gnome-extensions', label: 'GNOME Extensions' },
];

const isAddress = (text: string) => /^https:\/\/\S+$/.test(text);

/** Marks a theme as the one in use for its kind, or takes the mark away. */
function adoption({ kind, id }: ImportedTheme, on: boolean): Change {
  const { adopted } = getEditor().config.look;
  const others = Object.fromEntries(Object.entries(adopted).filter(([, used]) => used !== id));
  return ['look.adopted', on ? { ...adopted, [kind]: id } : others];
}

function include(theme: ImportedTheme) {
  const { imported } = getEditor().config.look;
  const use = USES[theme.kind];
  const changes: Change[] = [['look.imported', [...imported.filter(({ id }) => id !== theme.id), theme]]];
  if (use) changes.push([use, theme.id]);
  if (ADOPTS.has(theme.kind)) changes.push(adoption(theme, true));
  getEditor().change(changes, `Import ${theme.name}`);
}

const DEFAULTS: Record<Path, string> = { 'look.iconTheme': 'papirus', 'look.soundTheme': 'generated-soft' };

function remove(theme: ImportedTheme) {
  const { look } = getEditor().config;
  const inUse = Object.values(USES).filter((path) => getPath(getEditor().config, path) === theme.id);
  getEditor().change(
    [
      ['look.imported', look.imported.filter(({ id }) => id !== theme.id)],
      adoption(theme, false),
      ...inUse.map((path): Change => [path, DEFAULTS[path] ?? 'generated']),
    ],
    `Remove ${theme.name}`,
  );
}

function applyColours({ theme, palette, details }: ImportResult) {
  const changes: Change[] = [['look.palette', palette]];
  if (details.radius !== undefined) changes.push(['look.radius', details.radius]);
  getEditor().change(changes, `Colours of ${theme.name}`);
}

function Included({ themes }: { themes: ImportedTheme[] }) {
  const adopted = useEditor(({ history }) => history.present.state.look.adopted);
  if (!themes.length) return null;
  return (
    <ul className="rows">
      {themes.map((theme) => {
        const used = adopted[theme.kind] === theme.id;
        return (
          <li key={theme.id}>
            <span>
              <b>{theme.name}</b>
              <small>
                {KIND_NAMES[theme.kind]} from {theme.source}
              </small>
            </span>
            <span className="row">
              {ADOPTS.has(theme.kind) && (
                <Button
                  small
                  onClick={() =>
                    getEditor().change(
                      [adoption(theme, !used)],
                      `${used ? 'Stop using' : 'Use'} ${theme.name}`,
                    )
                  }
                >
                  {used ? 'Stop using' : 'Use'}
                </Button>
              )}
              <Button small onClick={() => remove(theme)}>
                Remove
              </Button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Found({ results, included }: { results: ImportResult[]; included: ImportedTheme[] }) {
  if (!results.length) return null;
  return (
    <section className="found">
      <h4>Found {count(results.length, 'theme')}</h4>
      <ul className="rows">
        {results.map((result) => {
          const { theme, files, pictures, palette } = result;
          const present = included.some(({ id }) => id === theme.id);
          const usable = Boolean(USES[theme.kind]) || ADOPTS.has(theme.kind);
          return (
            <li key={theme.id}>
              <span>
                <b>{theme.name}</b>
                <small>
                  {KIND_NAMES[theme.kind]}, {count(files, 'file')}
                </small>
                {pictures.length > 0 && (
                  <span className="pictures">
                    {pictures.slice(0, 6).map((picture) => (
                      <img key={picture.slice(-40)} src={picture} alt="" />
                    ))}
                  </span>
                )}
              </span>
              <span className="row">
                {palette && (
                  <Button small onClick={() => applyColours(result)}>
                    Use its colours
                  </Button>
                )}
                {theme.kind !== 'palette' && (
                  <Button small kind="primary" disabled={present} onClick={() => include(theme)}>
                    {present ? 'Included' : usable ? 'Use' : 'Include'}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Finds themes in the public theme stores. */
function StoreSearch({ busy, onImport }: { busy: boolean; onImport: (address: string) => void }) {
  const [store, setStore] = useState('pling');
  const [kind, setKind] = useState('gtk');
  const [text, setText] = useState('');
  const [items, setItems] = useState<StoreItem[]>();
  const search = useAction(async () => setItems(await api.themes.search({ store, kind, text })));
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void search.run();
        }}
      >
        <Segmented
          label="Where to search"
          value={store}
          onChange={(next) => {
            setStore(next);
            setItems(undefined);
          }}
          options={STORES}
        />
        <div className="entry">
          {store !== 'gnome-extensions' && (
            <select
              className="input"
              aria-label="Kind of theme"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {Object.entries(KINDS).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <SearchInput label="Search themes" value={text} onChange={setText} />
          <Button type="submit" disabled={search.busy}>
            Search
          </Button>
        </div>
      </form>
      <Problem>{search.problem}</Problem>
      {items?.length === 0 && <p className="note">Nothing matches “{text}”.</p>}
      {items && items.length > 0 && (
        <ul className="store">
          {items.map((item) => (
            <li key={item.url}>
              {item.preview ? (
                <img src={item.preview} alt="" loading="lazy" />
              ) : (
                <span className="no-picture">No picture</span>
              )}
              <b>{item.title}</b>
              <small>{item.author}</small>
              <Button small disabled={busy} onClick={() => onImport(item.url)}>
                Import
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Importer({ included }: { included: ImportedTheme[] }) {
  const [address, setAddress] = useState('');
  const [results, setResults] = useState<ImportResult[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const bring = useAction(async (source: string | File) =>
    setResults(
      typeof source === 'string' ? await api.themes.fromAddress(source) : await api.themes.fromFile(source),
    ),
  );
  const importable = !bring.busy && isAddress(address);
  return (
    <>
      <form
        className="entry"
        onSubmit={(event) => {
          event.preventDefault();
          if (importable) void bring.run(address);
        }}
      >
        <TextInput
          mono
          value={address}
          onChange={setAddress}
          placeholder="https://github.com/…"
          aria-label="Theme address"
        />
        <Button type="submit" disabled={!importable}>
          Import
        </Button>
        <Button onClick={() => file.current?.click()} disabled={bring.busy}>
          From file
        </Button>
      </form>
      <input
        ref={file}
        type="file"
        accept=".zip,.gz,.xz,.tgz,.tar,.bz2,.zst"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) void bring.run(chosen);
          event.target.value = '';
        }}
      />
      {bring.busy && (
        <p className="note" role="status">
          Downloading and reading the theme
        </p>
      )}
      <Problem>{bring.problem}</Problem>
      <Found results={results} included={included} />
      <StoreSearch
        busy={bring.busy}
        onImport={(chosen) => {
          setAddress(chosen);
          void bring.run(chosen);
        }}
      />
    </>
  );
}

export function ImportView({ value }: ViewProps<ImportedTheme[]>) {
  const online = useEditor((state) => state.online);
  if (!online)
    return (
      <p className="note">
        Importing needs the Distrosmith application, because a web page cannot download from theme sites. You
        can still paste a theme file under Palette, From a file.
      </p>
    );
  return (
    <div className="stack">
      <Included themes={value} />
      <Importer included={value} />
    </div>
  );
}
