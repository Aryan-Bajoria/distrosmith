import { PALETTES } from '@distrosmith/catalog';
import { DEFAULT_PALETTE, PALETTE_KEYS, type PaletteKey, type PalettePair } from '@distrosmith/core';
import {
  contrast,
  ensureContrast,
  extractColours,
  extractPalette,
  generatePalette,
  renderWallpaper,
  type Harmony,
} from '@distrosmith/theme';
import { useState } from 'react';
import { getEditor, useEditor } from '../state/editor.ts';
import { Button, NumberInput, Segmented, TextArea, TextInput } from '../ui/controls.tsx';
import { readPixels } from './images.ts';
import type { ViewProps } from './views.tsx';

const NAMES: Record<PaletteKey, string> = {
  background: 'Background',
  surface: 'Surface',
  raised: 'Raised surface',
  text: 'Text',
  muted: 'Quiet text',
  border: 'Border',
  accent: 'Accent',
  accentText: 'Text on accent',
  secondary: 'Second accent',
  red: 'Red',
  green: 'Green',
  yellow: 'Yellow',
  blue: 'Blue',
  magenta: 'Magenta',
  cyan: 'Cyan',
};
const PAIRS: Array<[text: PaletteKey, on: PaletteKey]> = [
  ['text', 'background'],
  ['muted', 'surface'],
  ['accentText', 'accent'],
];
const MINIMUM = 4.5;
const STRIP: PaletteKey[] = ['background', 'raised', 'text', 'accent', 'secondary', 'green', 'blue'];

const Strip = ({ palette, dark }: { palette: PalettePair; dark: boolean }) => (
  <span className="strip" aria-hidden>
    {STRIP.map((key) => (
      <i key={key} style={{ background: palette[dark ? 'dark' : 'light'][key] }} />
    ))}
  </span>
);

type Tab = 'ready' | 'make' | 'edit' | 'paste';

function Make({
  onChange,
  current,
}: {
  onChange: (palette: PalettePair, label: string) => void;
  current: PalettePair;
}) {
  const wallpaper = useEditor(({ history }) => history.present.state.look.wallpaper);
  const [seed, setSeed] = useState(current.dark.accent);
  const [harmony, setHarmony] = useState<Harmony>('complement');
  const [tint, setTint] = useState(0.5);
  const [found, setFound] = useState<string[]>([]);
  const make = (next: Partial<{ seed: string; harmony: Harmony; tint: number }>) => {
    const settings = { seed, harmony, tint, ...next };
    setSeed(settings.seed);
    setHarmony(settings.harmony);
    setTint(settings.tint);
    onChange(generatePalette(settings.seed, settings.harmony, settings.tint), 'Generated palette');
  };
  const read = async () =>
    setFound(
      extractColours(
        wallpaper.kind === 'generated'
          ? renderWallpaper(wallpaper, current.dark, 160, 100).data
          : await readPixels(wallpaper.data || wallpaper.url),
      ),
    );
  return (
    <div className="stack">
      <label className="line">
        <span>Start from</span>
        <input
          type="color"
          value={seed}
          aria-label="Colour to start from"
          onChange={(event) => make({ seed: event.target.value })}
        />
      </label>
      <div className="line">
        <span>From the wallpaper</span>
        {found.length ? (
          <span className="swatches">
            {found.map((colour) => (
              <button
                key={colour}
                type="button"
                style={{ background: colour }}
                aria-label={`Use ${colour}`}
                onClick={() => make({ seed: colour })}
              />
            ))}
          </span>
        ) : (
          <Button small onClick={() => void read()}>
            Find colours
          </Button>
        )}
      </div>
      <div className="line">
        <span>Second accent</span>
        <Segmented
          label="Second accent"
          value={harmony}
          onChange={(value) => make({ harmony: value })}
          options={[
            { value: 'complement', label: 'Opposite' },
            { value: 'triad', label: 'Third' },
            { value: 'analogous', label: 'Close' },
            { value: 'single', label: 'Same' },
          ]}
        />
      </div>
      <div className="line">
        <span>Tint of greys</span>
        <NumberInput
          label="Tint of greys"
          min={0}
          max={1}
          step={0.05}
          value={tint}
          onChange={(value) => make({ tint: value })}
        />
      </div>
    </div>
  );
}

function Edit({
  value,
  onChange,
}: {
  value: PalettePair;
  onChange: (palette: PalettePair, label: string) => void;
}) {
  const [side, setSide] = useState<'dark' | 'light'>('dark');
  const palette = value[side];
  const set = (key: PaletteKey, colour: string) =>
    onChange({ ...value, name: 'Custom', [side]: { ...palette, [key]: colour } }, NAMES[key]);
  const weak = PAIRS.filter(([text, on]) => contrast(palette[text], palette[on]) < MINIMUM);
  return (
    <div className="stack">
      <Segmented
        label="Version to edit"
        value={side}
        onChange={setSide}
        options={[
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
        ]}
      />
      <div className="colours">
        {PALETTE_KEYS.map((key) => (
          <label key={key}>
            <input
              type="color"
              value={palette[key]}
              onChange={(event) => set(key, event.target.value)}
              aria-label={NAMES[key]}
            />
            <span>{NAMES[key]}</span>
            <TextInput
              mono
              aria-label={`${NAMES[key]}, code`}
              value={palette[key]}
              onChange={(text) => /^#[0-9a-f]{6}$/i.test(text) && set(key, text.toLowerCase())}
            />
          </label>
        ))}
      </div>
      {weak.map(([text, on]) => (
        <p key={text} className="note">
          {NAMES[text]} is hard to read on {NAMES[on].toLowerCase()} (
          {contrast(palette[text], palette[on]).toFixed(1)}, needs {MINIMUM}).{' '}
          <Button small onClick={() => set(text, ensureContrast(palette[text], palette[on], MINIMUM))}>
            Make readable
          </Button>
        </p>
      ))}
    </div>
  );
}

function Paste({ onChange }: { onChange: (palette: PalettePair, label: string) => void }) {
  const [text, setText] = useState('');
  const palette = text.trim() ? extractPalette('Pasted', [text], DEFAULT_PALETTE) : undefined;
  return (
    <div className="stack">
      <TextArea
        mono
        rows={6}
        value={text}
        onChange={setText}
        label="Theme file"
        placeholder={
          'Paste a theme file: GTK CSS, a KDE colour scheme,\nor a kitty, Alacritty or Xresources file'
        }
      />
      {text.trim() &&
        (palette ? (
          <div className="line">
            <Strip palette={palette} dark />
            <Button kind="primary" onClick={() => onChange(palette, 'Pasted palette')}>
              Use these colours
            </Button>
          </div>
        ) : (
          <p className="note">No background and text colours were found in this text.</p>
        ))}
    </div>
  );
}

export function PaletteView({ value, path }: ViewProps<PalettePair>) {
  const scheme = useEditor(({ history }) => history.present.state.look.scheme);
  const [tab, setTab] = useState<Tab>('ready');
  const change = (palette: PalettePair, label: string) => getEditor().change([[path, palette]], label);
  const options = PALETTES.some(({ name }) => name === value.name) ? PALETTES : [value, ...PALETTES];
  return (
    <div className="stack">
      <Segmented<Tab>
        label="How to choose colours"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'ready', label: 'Ready-made' },
          { value: 'make', label: 'From a colour' },
          { value: 'edit', label: 'Each colour' },
          { value: 'paste', label: 'From a file' },
        ]}
      />
      {tab === 'ready' && (
        <div className="palettes" role="radiogroup" aria-label="Palette">
          {options.map((palette) => (
            <label key={palette.name}>
              <input
                type="radio"
                name="palette"
                checked={palette.name === value.name}
                onChange={() => change(palette, `Palette ${palette.name}`)}
              />
              <Strip palette={palette} dark={scheme !== 'light'} />
              <span>{palette.name}</span>
            </label>
          ))}
        </div>
      )}
      {tab === 'make' && <Make onChange={change} current={value} />}
      {tab === 'edit' && <Edit value={value} onChange={change} />}
      {tab === 'paste' && <Paste onChange={change} />}
    </div>
  );
}
