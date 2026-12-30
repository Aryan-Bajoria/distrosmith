import {
  DESKTOPS,
  DISTROS,
  PRESETS,
  allComponents,
  applyPreset,
  findComponent,
  packagesFor,
} from '@distrosmith/catalog';
import { DEFAULT_CONFIG, getPath, setPath, setPaths } from '@distrosmith/core';
import { describe, expect, it } from 'vitest';
import {
  FIELDS,
  compareResolutions,
  createContext,
  recommend,
  resolve,
  search,
  validate,
} from '../src/index.ts';

const check = (changes: Array<[string, unknown]>) => validate(resolve(setPaths(DEFAULT_CONFIG, changes)));
const errors = (changes: Array<[string, unknown]>) =>
  check(changes).filter(({ severity }) => severity === 'error');

describe('fields', () => {
  it('point at existing configuration values, each once', () => {
    for (const { path } of FIELDS) expect(getPath(DEFAULT_CONFIG, path), path).not.toBeUndefined();
    expect(new Set(FIELDS.map(({ path }) => path)).size).toBe(FIELDS.length);
  });

  it('offer the default value among their choices', () => {
    const context = createContext(DEFAULT_CONFIG);
    for (const { path, control } of FIELDS) {
      if (control.type === 'choice')
        expect(
          control.options(context).map(({ value }) => value),
          path,
        ).toContain(getPath(DEFAULT_CONFIG, path));
    }
  });
});

describe('catalog', () => {
  it('only refers to components that exist', () => {
    for (const component of allComponents())
      for (const id of [...(component.requires ?? []), ...(component.conflicts ?? [])])
        expect(findComponent(id), id).toBeDefined();
    for (const desktop of DESKTOPS)
      for (const id of Object.values(desktop.defaults))
        if (!['none', 'builtin'].includes(id))
          expect(findComponent(id), `${desktop.id}: ${id}`).toBeDefined();
  });
  it('covers every base for each desktop entry', () => {
    for (const desktop of DESKTOPS)
      for (const { id } of DISTROS)
        expect(packagesFor(desktop.pkg, id), `${desktop.id} ${id}`).not.toBeUndefined();
  });
});

describe('presets', () => {
  it.each(PRESETS)('$name builds without errors', (preset) => {
    expect(validate(resolve(applyPreset(preset))).filter(({ severity }) => severity === 'error')).toEqual([]);
  });
});

describe('validation', () => {
  it('accepts the defaults', () => expect(errors([])).toEqual([]));

  it.each([
    ['COSMIC on Ubuntu', [['desktop.primary', 'cosmic']], 'unavailable-cosmic'],
    [
      'Hyprland on an older release',
      [
        ['base.release', '24.04'],
        ['desktop.primary', 'hyprland'],
      ],
      'unavailable-hyprland',
    ],
    [
      'a Wayland bar on i3',
      [
        ['desktop.primary', 'i3'],
        ['shell.bar', 'waybar'],
      ],
      'fit-bar-waybar',
    ],
    [
      'read-only on ext4',
      [
        ['base.model', 'immutable'],
        ['system.filesystem', 'ext4'],
      ],
      'immutable-fs',
    ],
    ['shell injection in the name', [['identity.name', '$(reboot)']], 'format-identity.name'],
    ['unattended without answers', [['installer.mode', 'unattended']], 'unattended-answers'],
  ] as Array<[string, Array<[string, unknown]>, string]>)(
    'rejects %s, and the fix clears it',
    (_, changes, id) => {
      const found = errors(changes).find((entry) => entry.id === id);
      expect(found).toBeDefined();
      if (found!.fix)
        expect(errors([...changes, ...found!.fix.changes]).map((entry) => entry.id)).not.toContain(id);
    },
  );

  it('flags deprecated components only on affected releases', () => {
    const ids = (release: string) =>
      check([
        ['base.release', release],
        ['system.kernel', 'lowlatency'],
      ]).map(({ id }) => id);
    expect(ids('26.04')).toContain('deprecated-lowlatency');
    expect(ids('24.04')).not.toContain('deprecated-lowlatency');
  });

  it('accepts an unknown future release as provisional', () => {
    const issues = check([['base.release', '28.04']]);
    expect(issues.map(({ id }) => id)).toContain('release-provisional');
    expect(issues.filter(({ severity }) => severity === 'error')).toEqual([]);
  });
});

describe('resolution', () => {
  const chosen = (suite: string) =>
    resolve(setPath(applyPreset(PRESETS.find(({ id }) => id === 'tiled')!), 'shell.suite', suite)).selections;

  it('pulls in what a component needs and says why', () => {
    const selections = chosen('dms');
    expect(selections.find(({ component }) => component.id === 'quickshell')?.reason).toBe(
      'Needed by DankMaterialShell',
    );
    expect(selections.some(({ component }) => component.id === 'waybar')).toBe(false);
  });

  it.each(['caelestia', 'noctalia'])('does not add Quickshell to %s, which brings its own', (suite) => {
    expect(chosen(suite).map(({ component }) => component.id)).toContain(suite);
    expect(chosen(suite).some(({ component }) => component.id === 'quickshell')).toBe(false);
  });

  it('reports what a change adds and removes', () => {
    const before = resolve(DEFAULT_CONFIG);
    const change = compareResolutions(before, resolve(setPath(DEFAULT_CONFIG, 'software.apps', ['gimp'])));
    expect(change.added).toContain('gimp');
    expect(change.removed).toContain('firefox');
  });

  it('only recommends changes that create no errors', () => {
    for (const preset of PRESETS) {
      const config = applyPreset(preset);
      for (const { id, changes } of recommend(createContext(config))) {
        expect(
          validate(resolve(setPaths(config, changes))).filter(({ severity }) => severity === 'error'),
          `${preset.id}: ${id}`,
        ).toEqual([]);
      }
    }
  });
});

describe('search', () => {
  const context = createContext(DEFAULT_CONFIG);
  it.each([
    ['blur', 'look.blur'],
    ['plymouth', 'look.splash.style'],
    ['immutable', 'base.model'],
    ['sysctl', 'system.sysctl'],
    ['btrfs', 'system.filesystem'],
  ])('finds %s', (query, path) => {
    expect(search(query, context).map((hit) => hit.path)).toContain(path);
  });
});
