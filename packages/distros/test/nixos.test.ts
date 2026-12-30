import { DEFAULT_CONFIG, readContent, setPaths, type Path } from '@distrosmith/core';
import { resolve } from '@distrosmith/engine';
import { describe, expect, it } from 'vitest';
import { nixosFlake } from '../src/nixos.ts';

const flake = (...changes: Array<[Path, unknown]>) => {
  const config = setPaths(DEFAULT_CONFIG, [['base.distro', 'nixos'], ['base.release', '26.11'], ...changes]);
  return nixosFlake(config, resolve(config), '');
};
const fileOf = (files: ReturnType<typeof flake>, name: string) => files.find(({ path }) => path === name);

describe('NixOS', () => {
  it.each([true, false])('lets the firmware choice (%s) win over the module for live images', (firmware) => {
    const configuration = fileOf(flake(['system.firmware', firmware]), '/configuration.nix')!;
    expect(readContent(configuration)).toMatch(
      new RegExp(`enableRedistributableFirmware"? = \\(?lib\\.mkForce ${firmware}\\b`),
    );
  });

  it('prepares window settings for Budgie only', () => {
    expect(fileOf(flake(['desktop.primary', 'budgie']), '/budgie-theme.sh')).toBeDefined();
    expect(fileOf(flake(['desktop.primary', 'gnome']), '/budgie-theme.sh')).toBeUndefined();
  });

  it('fills a new home before the desktop can write its own settings there', () => {
    const configuration = String(readContent(fileOf(flake(), '/configuration.nix')!));
    const service = configuration.slice(configuration.indexOf('services.home-defaults'));
    expect(service).toMatch(/before = \[ "basic\.target" \];\s+unitConfig\.DefaultDependencies = false;/);
  });

  it.each(['cosmic', 'lxqt'])('prepares the theme of %s with its own script', (desktop) => {
    expect(fileOf(flake(['desktop.primary', desktop]), `/${desktop}-theme.sh`)).toBeDefined();
  });

  it('themes the login screen of GNOME', () => {
    const files = flake(['desktop.primary', 'gnome'], ['system.displayManager', 'gdm']);
    expect(String(readContent(fileOf(files, '/configuration.nix')!))).toContain('share/dconf-db/gdm');
    expect(fileOf(files, '/look/share/dconf-keys/gdm/10-distrosmith')).toBeDefined();
    expect(fileOf(files, '/look/libexec/distrosmith-greeter-theme')).toBeDefined();
  });
});
