import { DESKTOPS, DISTROS, PRESETS, applyPreset, availability } from '@distrosmith/catalog';
import { DEFAULT_CONFIG, setPaths, type DistroConfig, type Path } from '@distrosmith/core';
import { describe, expect, it } from 'vitest';
import { adapt, rename, resolve, restoreWanted, validate } from '../src/index.ts';

const errors = (config: DistroConfig) =>
  validate(resolve(config))
    .filter(({ severity }) => severity === 'error')
    .map(({ title }) => title);

const change = (config: DistroConfig, changes: Array<[Path, unknown]>) =>
  adapt(
    config,
    setPaths(config, changes),
    changes.map(([path]) => path),
  );

const TARGETS = DISTROS.flatMap((distro) =>
  DESKTOPS.filter(
    (desktop) => availability(desktop, distro.id, distro.name, distro.releases[0]!.version).ok,
  ).map(({ id }): Array<[Path, unknown]> => [
    ['base.distro', distro.id],
    ['base.release', distro.releases[0]!.version],
    ['desktop.primary', id],
  ]),
);

describe('changing the base or the desktop', () => {
  it.each(PRESETS)('never leaves $name with a problem the person did not cause', (preset) => {
    const config = applyPreset(preset);
    for (const target of TARGETS) expect(errors(change(config, target).config), String(target)).toEqual([]);
  });

  it('turns off a dock that only works in GNOME, and says why', () => {
    const gnome = setPaths(DEFAULT_CONFIG, [['shell.dock', 'dash-to-dock']]);
    const { config, adjustments } = change(gnome, [['desktop.primary', 'kde']]);
    expect(config.shell.dock).toBe('auto');
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]).toMatchObject({
      title: 'Dash to Dock left out',
      reason: 'Dash to Dock does not work in KDE Plasma',
    });
  });

  it('brings the choice back with the desktop it belongs to', () => {
    const gnome = setPaths(DEFAULT_CONFIG, [['shell.dock', 'dash-to-dock']]);
    const { config, adjustments } = change(gnome, [['desktop.primary', 'kde']]);
    const back = restoreWanted(setPaths(config, [['desktop.primary', 'gnome']]), adjustments);
    expect(adapt(config, back, ['desktop.primary']).config).toEqual(gnome);
  });

  it('puts the panel where the new desktop usually has it, unless it was moved by hand', () => {
    const kde = change(DEFAULT_CONFIG, [['desktop.primary', 'kde']]).config;
    expect(kde.shell.barPosition).toBe('bottom');
    expect(change(kde, [['desktop.primary', 'gnome']]).config).toEqual(DEFAULT_CONFIG);
    const moved = setPaths(kde, [['shell.barPosition', 'left']]);
    expect(change(moved, [['desktop.primary', 'xfce']]).config.shell.barPosition).toBe('left');
  });

  it('does not bring back a choice that was changed since', () => {
    const gnome = setPaths(DEFAULT_CONFIG, [['shell.dock', 'dash-to-dock']]);
    const { config, adjustments } = change(gnome, [['desktop.primary', 'xfce']]);
    const edited = setPaths(config, [['shell.dock', 'plank']]);
    expect(restoreWanted(edited, adjustments).shell.dock).toBe('plank');
  });

  it('keeps problems that were there before', () => {
    const broken = setPaths(DEFAULT_CONFIG, [['identity.hostname', 'not valid']]);
    expect(errors(change(broken, [['desktop.primary', 'kde']]).config)).toEqual([
      'The computer name is not valid',
    ]);
  });
});

describe('naming the distribution', () => {
  it('lets the identifier and computer name follow', () => {
    const { identity } = setPaths(DEFAULT_CONFIG, rename(DEFAULT_CONFIG, 'Harbour Linux'));
    expect(identity).toMatchObject({ name: 'Harbour Linux', id: 'harbour', hostname: 'harbour' });
  });

  it('leaves ones that were edited alone', () => {
    const edited = setPaths(DEFAULT_CONFIG, [['identity.id', 'mine']]);
    expect(setPaths(edited, rename(edited, 'Harbour Linux')).identity.id).toBe('mine');
  });
});
