import { DESKTOPS, DISTROS, PALETTES, availability } from '@distrosmith/catalog';
import {
  DEFAULT_CONFIG,
  getPath,
  readContent,
  setPaths,
  type DistroConfig,
  type Path,
} from '@distrosmith/core';
import { FIELDS, createContext, isVisible, type Context, type Field } from '@distrosmith/engine';
import { describe, expect, it } from 'vitest';
import { createPlan } from '../src/index.ts';

/** These only change pictures, which are drawn when the image is built. */
const PICTURES = new Set(['look.bootMenu.background', 'look.splash.mark']);

/** Another value for each option that has a control of its own. */
const SAMPLES: Record<Path, unknown> = {
  'identity.locale': 'de_DE.UTF-8',
  'identity.timezone': 'Europe/Berlin',
  'identity.keyboard': 'de',
  'look.palette': PALETTES[3],
  'look.gtkTheme': 'system',
  'look.iconTheme': 'adwaita',
  'look.cursorTheme': 'adwaita',
  'look.fonts.ui': 'noto',
  'look.fonts.mono': 'fira-code',
  'look.soundTheme': 'none',
  'look.appRules': [{ app: 'mpv', opacity: 0.9, radius: 0, floating: true, workspace: 2, scheme: 'inherit' }],
  'shell.keybindings': [{ keys: 'SUPER+T', action: 'terminal' }],
  'software.apps': ['vlc'],
  'software.repos': [{ name: 'extra', url: 'https://example.com', key: '' }],
  'terminal.commands': [{ name: 'hello', description: 'Says hello', body: 'echo hello' }],
  'advanced.files': [{ path: '/etc/example', content: 'example', mode: '644' }],
  'advanced.scripts': [{ name: 'example', when: 'first-boot', body: 'true' }],
};

/** Every script and text file of a build, without the copy of the configuration kept in the image. */
function outcome(config: DistroConfig): string {
  const stages = createPlan(config).stages.map(({ script, files }) => [
    script,
    ...files
      .filter(({ path, content }) => typeof content === 'string' && !path.endsWith('/config.json'))
      .map((entry) => `${entry.path} ${readContent(entry)}`),
  ]);
  return JSON.stringify(stages);
}

/** Other values an option can take, or none when it is not a simple choice. */
function alternatives({ control, path }: Field, current: any, context: Context): unknown[] {
  switch (control.type) {
    case 'toggle':
      return [!current];
    case 'number':
      return [control.min, control.max].filter((value) => value !== current);
    case 'text':
      return ['changed'];
    case 'list':
      return [[...current, 'changed']];
    case 'choice':
      return control
        .options(context)
        .filter(({ value, disabled }) => !disabled && value !== current)
        .map(({ value }) => value);
    case 'multi':
      return control
        .options(context)
        .filter(({ value, disabled }) => !disabled && !current.includes(value))
        .slice(0, 1)
        .map(({ value }) => [...current, value]);
    default:
      return path in SAMPLES ? [SAMPLES[path]] : [];
  }
}

const SYSTEMS = DISTROS.filter(({ id }) => id !== 'mint').flatMap((distro) =>
  DESKTOPS.filter(
    (desktop) => availability(desktop, distro.id, distro.name, distro.releases[0]!.version).ok,
  ).map((desktop) => ({ distro: distro.id, release: distro.releases[0]!.version, desktop: desktop.id })),
);

describe('options', () => {
  it.each(SYSTEMS)('all change something for $desktop on $distro', ({ distro, release, desktop }) => {
    const config = setPaths(DEFAULT_CONFIG, [
      ['base.distro', distro],
      ['base.release', release],
      ['desktop.primary', desktop],
    ]);
    const context = createContext(config);
    const before = outcome(config);
    const changes = (path: Path, value: unknown) => outcome(setPaths(config, [[path, value]])) !== before;
    const idle = FIELDS.filter((field) => isVisible(field, context) && !PICTURES.has(field.path)).filter(
      (field) => {
        const values = alternatives(field, getPath(config, field.path), context);
        return values.length > 0 && !values.some((value) => changes(field.path, value));
      },
    );
    expect(idle.map(({ path }) => path)).toEqual([]);
  });
});
