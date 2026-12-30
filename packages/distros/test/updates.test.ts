import { DEFAULT_CONFIG, setPaths, type DistroConfig, type Path } from '@distrosmith/core';
import { FIELDS, createContext, isVisible } from '@distrosmith/engine';
import { describe, expect, it } from 'vitest';
import { automaticUpdates, snapshotFiles } from '../src/updates.ts';

const systemOn = (distro: string, release: string, changes: Array<[Path, unknown]> = []): DistroConfig =>
  setPaths(DEFAULT_CONFIG, [['base.distro', distro], ['base.release', release], ...changes]);
const updates = (config: DistroConfig) => automaticUpdates(createContext(config));

describe('automatic updates', () => {
  it('uses the tool each base has for them', () => {
    expect(updates(systemOn('ubuntu', '26.04')).packages).toEqual(['unattended-upgrades']);
    expect(updates(systemOn('fedora', '45')).services).toEqual(['dnf5-automatic.timer']);
    expect(updates(systemOn('alpine', '3.25')).files[0]!.path).toMatch(/^\/etc\/periodic\/daily\//);
  });

  it('replaces a read-only system as a whole', () => {
    const { files } = updates(systemOn('arch', 'rolling', [['base.model', 'immutable']]));
    expect(files.map(({ content }) => content).join()).toContain('/usr/bin/system-update');
  });

  it('does nothing when turned off', () => {
    expect(updates(systemOn('fedora', '45', [['software.autoUpdates', 'off']])).files).toEqual([]);
  });

  it('is not offered on a changeable Arch system', () => {
    const field = FIELDS.find(({ path }) => path === 'software.autoUpdates')!;
    expect(isVisible(field, createContext(systemOn('arch', 'rolling')))).toBe(false);
  });
});

describe('snapshots', () => {
  const paths = (config: DistroConfig) => snapshotFiles(createContext(config)).map(({ path }) => path);

  it.each([
    ['ubuntu', '26.04'],
    ['fedora', '45'],
    ['arch', 'rolling'],
    ['alpine', '3.25'],
  ])('are taken by the package manager of %s', (distro, release) => {
    expect(paths(systemOn(distro, release))).toHaveLength(2);
  });

  it('need Btrfs and a system that can change', () => {
    expect(paths(systemOn('ubuntu', '26.04', [['system.filesystem', 'ext4']]))).toEqual([]);
    expect(paths(systemOn('ubuntu', '26.04', [['base.model', 'immutable']]))).toEqual([]);
  });
});
