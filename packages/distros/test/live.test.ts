import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_CONFIG, setPaths } from '@distrosmith/core';
import { createContext } from '@distrosmith/engine';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cosmicAutologin, neverLock } from '../src/live.ts';
import { SHELL } from '../src/shell.generated.ts';

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'distrosmith-live-'));
});
afterEach(() => rmSync(root, { recursive: true }));

const cosmic = (distro: string, release: string) =>
  createContext(
    setPaths(DEFAULT_CONFIG, [
      ['base.distro', distro],
      ['base.release', release],
      ['desktop.primary', 'cosmic'],
      ['system.displayManager', 'cosmic-greeter'],
    ]),
  );

describe('signing in to COSMIC', () => {
  const OWN = '[terminal]\nvt = "1"\n\n[general]\nservice = "login"\n';

  it.each([
    { distro: 'arch', release: 'rolling', terminal: 1 },
    { distro: 'alpine', release: '3.25', terminal: 7 },
  ])('keeps the settings that $distro ships', ({ distro, release, terminal }) => {
    const settings = join(root, 'etc/greetd/cosmic-greeter.toml');
    mkdirSync(join(root, 'etc/greetd'), { recursive: true });
    writeFileSync(settings, OWN);
    const script = cosmicAutologin(cosmic(distro, release))
      .replaceAll('/etc/greetd', `${root}/etc/greetd`)
      .replaceAll('/usr/share/distrosmith/installed' + root, `${root}/installed`);
    const { status, stderr } = spawnSync('bash', ['-ec', script], { encoding: 'utf8' });
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });

    const installed = OWN.replace('"1"', `"${terminal}"`);
    expect(readFileSync(join(root, 'installed/etc/greetd/cosmic-greeter.toml'), 'utf8')).toBe(installed);
    const live = readFileSync(settings, 'utf8');
    expect(live.startsWith(installed)).toBe(true);
    expect(live.slice(installed.length)).toMatch(/^\n\[initial_session\]\ncommand = ".+"\nuser = "live"\n$/);
  });
});

describe('Budgie on labwc', () => {
  it('starts from its own settings without the warning about empty shortcuts', () => {
    const settings = join(root, 'rc.xml');
    writeFileSync(settings, '<labwc_config version="1">\n\t<desktops number="4" />\n</labwc_config>\n');
    spawnSync('sh', ['-c', SHELL['budgie-theme'], 'budgie-theme', settings, root]);
    expect(readFileSync(join(root, '.config/budgie-desktop/labwc/rc.xml'), 'utf8')).toBe(
      '<labwc_config version="1">\n<core><errorCommand>true</errorCommand></core>\n\t<desktops number="4" />\n</labwc_config>\n',
    );
  });
});

describe('locking in the live session', () => {
  it('is off on every desktop', () => {
    const files = neverLock(cosmic('arch', 'rolling'));
    expect(files.map(({ path }) => path)).toContain('/usr/local/bin/swayidle');
    const text = createContext(setPaths(DEFAULT_CONFIG, [['desktop.primary', 'none']]));
    expect(neverLock(text)).toEqual([]);
  });
});
