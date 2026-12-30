import type { ImportedTheme, Look, LookProfile } from '@distrosmith/core';
import { PATTERNS, SOUND_THEMES, extractColours, generatePalette, renderSound } from '@distrosmith/theme';
import { findComponent, type Kind } from '@distrosmith/catalog';
import { componentOptions, type Option } from '@distrosmith/engine';
import { Play, Shuffle } from '@phosphor-icons/react';
import { useRef, useState } from 'react';
import { Pointer, Wallpaper } from '../preview/canvas.tsx';
import { fontStack } from '../preview/scene.ts';
import { useDerived } from '../state/derived.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { Button, Picker, Problem, RadioList, Segmented, TextInput, useAction } from '../ui/controls.tsx';
import { readPicture, readPixels } from './images.ts';
import type { ViewProps } from './views.tsx';

const isAddress = (text: string) => /^https:\/\/\S+$/.test(text);
const importedOptions = (look: Look, kind: ImportedTheme['kind']): Option[] =>
  look.imported
    .filter((theme) => theme.kind === kind)
    .map(({ id, name, source }) => ({ value: id, label: name, summary: `Imported from ${source}` }));

export function ThemePicker({
  value,
  onChange,
  label,
  kind,
  imported,
  first,
}: ViewProps<string> & { kind?: Kind; imported: ImportedTheme['kind']; first: Option[] }) {
  const { config, context } = useDerived();
  return (
    <Picker
      label={label}
      value={value}
      onChange={onChange}
      options={[
        ...first,
        ...importedOptions(config.look, imported),
        ...(kind ? componentOptions(kind, context) : []),
      ]}
    />
  );
}

export function CursorView(props: ViewProps<string>) {
  const { config } = useDerived();
  const palette = config.look.palette[config.look.scheme === 'light' ? 'light' : 'dark'];
  return (
    <div className="stack">
      <ThemePicker
        {...props}
        kind="cursors"
        imported="cursors"
        first={[{ value: 'generated', label: 'From palette', summary: 'Drawn in your colours' }]}
      />
      {props.value === 'generated' && (
        <div className="pointers" style={{ background: palette.surface }}>
          {['default', 'pointer', 'text', 'wait', 'move', 'crosshair', 'not-allowed'].map((name) => (
            <Pointer key={name} name={name} size={config.look.cursorSize} palette={palette} />
          ))}
        </div>
      )}
    </div>
  );
}

export function FontView({
  value,
  onChange,
  label,
  category,
}: ViewProps<string> & { category: 'ui' | 'mono' }) {
  const { context } = useDerived();
  const options = componentOptions('font', context).filter(
    (option) => findComponent(option.value, 'font')?.category === category,
  );
  return (
    <div className="stack">
      <Picker label={label} value={value} onChange={onChange} options={options} />
      <p
        className="specimen"
        style={{ fontFamily: fontStack(value, category === 'mono' ? 'monospace' : 'sans-serif') }}
      >
        {category === 'mono'
          ? 'if (a != b && c >= 0) return "Il1O0";'
          : 'Five quick waltzing jugs, 0123456789'}
      </p>
    </div>
  );
}

export function WallpaperView({ value, onChange, path }: ViewProps<Look['wallpaper']>) {
  const { config } = useDerived();
  const dark = config.look.scheme !== 'light';
  const palette = config.look.palette[dark ? 'dark' : 'light'];
  const file = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState(value.url);
  const usable = isAddress(address);
  const upload = useAction(async (chosen?: File) => {
    if (chosen) onChange({ ...value, kind: 'file', data: await readPicture(chosen) });
  });
  const match = useAction(async () => {
    const [seed] = extractColours(await readPixels(value.kind === 'file' ? value.data : value.url));
    if (seed)
      getEditor().change(
        [['look.palette', generatePalette(seed, 'complement', 0.5, 'From wallpaper')]],
        'Palette from wallpaper',
      );
  });
  return (
    <div className="stack">
      <Segmented
        label="Wallpaper source"
        value={value.kind}
        onChange={(kind) =>
          kind === 'file' && !value.data ? file.current?.click() : onChange({ ...value, kind })
        }
        options={[
          { value: 'generated', label: 'Drawn from palette' },
          { value: 'file', label: 'Your picture' },
          { value: 'url', label: 'Web address' },
        ]}
      />
      {value.kind === 'generated' && (
        <>
          <div className="patterns" role="radiogroup" aria-label="Pattern">
            {PATTERNS.map(({ id, name }) => (
              <label key={id}>
                <input
                  type="radio"
                  name={`${path}-pattern`}
                  checked={id === value.pattern}
                  onChange={() => onChange({ ...value, pattern: id })}
                />
                <Wallpaper wallpaper={{ ...value, pattern: id }} palette={palette} dark={dark} width={160} />
                <span>{name}</span>
              </label>
            ))}
          </div>
          <Button onClick={() => onChange({ ...value, seed: Math.floor(Math.random() * 1e6) })}>
            <Shuffle aria-hidden />
            Another variation
          </Button>
        </>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void upload.run(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {value.kind === 'file' && <Button onClick={() => file.current?.click()}>Choose another picture</Button>}
      {value.kind === 'url' && (
        <form
          className="entry"
          onSubmit={(event) => {
            event.preventDefault();
            if (usable) onChange({ ...value, url: address });
          }}
        >
          <TextInput
            mono
            value={address}
            onChange={setAddress}
            placeholder="https://"
            aria-label="Picture address"
          />
          <Button type="submit" disabled={!usable}>
            Use
          </Button>
        </form>
      )}
      {value.kind !== 'generated' && (value.data || value.url) && (
        <Button onClick={() => void match.run()} disabled={match.busy}>
          Match the palette to this picture
        </Button>
      )}
      <Problem>{upload.problem || match.problem}</Problem>
    </div>
  );
}

const TRIALS: Array<[event: string, label: string]> = [
  ['desktop-login', 'Sign in'],
  ['message-new-instant', 'Message'],
  ['dialog-error', 'Error'],
  ['device-added', 'Device'],
  ['complete', 'Finished'],
];
export function SoundsView(props: ViewProps<string>) {
  const { config } = useDerived();
  const { value, onChange, label } = props;
  const play = (event: string) => {
    const address = URL.createObjectURL(
      new Blob([new Uint8Array(renderSound(value, event))], { type: 'audio/wav' }),
    );
    const audio = new Audio(address);
    audio.onended = () => URL.revokeObjectURL(address);
    void audio.play();
  };
  return (
    <div className="stack">
      <RadioList
        label={label}
        value={value}
        onChange={onChange}
        options={[
          ...SOUND_THEMES.map(({ id, name, summary }) => ({ value: id, label: name, summary })),
          { value: 'freedesktop', label: 'Standard', summary: 'The sounds most distributions use' },
          ...importedOptions(config.look, 'sounds'),
        ]}
      />
      {value.startsWith('generated') && (
        <div className="row">
          {TRIALS.map(([event, name]) => (
            <Button key={event} small onClick={() => play(event)}>
              <Play aria-hidden weight="fill" />
              {name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfilesView({ value, onChange }: ViewProps<LookProfile[]>) {
  const look = useEditor(({ history }) => history.present.state.look);
  const [name, setName] = useState('');
  const taken = value.some((profile) => profile.name === name.trim());
  const add = () => {
    onChange([...value.filter((profile) => profile.name !== name.trim()), { name: name.trim(), look }]);
    setName('');
  };
  return (
    <div className="stack">
      {value.length > 0 && (
        <ul className="rows">
          {value.map((profile) => (
            <li key={profile.name}>
              <span>
                <b>{profile.name}</b>
                <small>
                  {profile.look.palette.name}, {profile.look.scheme}
                </small>
              </span>
              <span className="row">
                <Button
                  small
                  onClick={() => getEditor().change([['look', profile.look]], `Load ${profile.name}`)}
                >
                  Load
                </Button>
                <Button small onClick={() => onChange(value.filter((other) => other !== profile))}>
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="entry">
        <TextInput
          value={name}
          onChange={setName}
          placeholder="Name for the current look"
          aria-label="Profile name"
        />
        <Button onClick={add} disabled={!name.trim()}>
          {taken ? 'Replace' : 'Save look'}
        </Button>
      </div>
    </div>
  );
}
