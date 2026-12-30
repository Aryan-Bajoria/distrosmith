import { DESKTOPS, DISTROS, availability } from '@distrosmith/catalog';
import { DEFAULT_CONFIG, setPaths } from '@distrosmith/core';
import { resolve } from '@distrosmith/engine';
import { describe, expect, it } from 'vitest';

/** Packages that are only recommended elsewhere, and that builds therefore have to ask for. */
const ESSENTIALS: Record<string, RegExp[]> = {
  kde: [/systemsettings/, /^kio-extras$/, /^plasma-systemmonitor$/, /desktop-portal-kde/, /spectacle$/],
  cinnamon: [/^gnome-screenshot$/],
  mate: [/^mate-(utils|desktop-environment)$/],
  xfce: [/^xfce4-screenshooter$/],
  lxqt: [/^i3lock$/, /^screengrab$/, /^(lxqt|lxqt-powermanagement)$/],
  budgie: [/^gtklock$/],
};
const SHARED = [/^gnome-keyring$/, /desktop-portal/, /^gvfs/];

const SYSTEMS = DISTROS.filter(({ id }) => id !== 'nixos').flatMap(({ id, name, releases }) =>
  releases.flatMap(({ version }) =>
    DESKTOPS.filter((desktop) => desktop.id !== 'none' && availability(desktop, id, name, version).ok).map(
      (desktop) => ({ distro: id, release: version, desktop: desktop.id }),
    ),
  ),
);

const packagesOf = ({ distro, release, desktop }: (typeof SYSTEMS)[number]): string[] =>
  resolve(
    setPaths(DEFAULT_CONFIG, [
      ['base.distro', distro],
      ['base.release', release],
      ['desktop.primary', desktop],
    ]),
  ).packages.map(({ name }) => name);

describe('what a desktop needs besides itself', () => {
  it.each(SYSTEMS)('$desktop on $distro $release', (system) => {
    const packages = packagesOf(system);
    const wanted = [...(system.desktop === 'kde' ? [] : SHARED), ...(ESSENTIALS[system.desktop] ?? [])];
    expect(wanted.filter((pattern) => !packages.some((name) => pattern.test(name)))).toEqual([]);
  });

  it.each([
    { distro: 'mint', release: '22.3', desktop: 'kde', part: 'kwin-x11' },
    { distro: 'ubuntu', release: '24.04', desktop: 'kde', part: 'kwin-x11' },
    { distro: 'ubuntu', release: '26.04', desktop: 'kde', part: 'plasma-session-wayland' },
    { distro: 'ubuntu', release: '26.04', desktop: 'kde', part: 'xserver-xorg' },
    { distro: 'fedora', release: '45', desktop: 'cinnamon', part: 'cinnamon-settings-daemon' },
    { distro: 'fedora', release: '45', desktop: 'lxqt', part: 'lxqt-x11-session' },
    { distro: 'fedora', release: '45', desktop: 'budgie', part: 'dbus-tools' },
    { distro: 'ubuntu', release: '26.04', desktop: 'budgie', part: 'labwc' },
    { distro: 'alpine', release: '3.25', desktop: 'cosmic', part: 'seatd' },
  ] as const)('$desktop on $distro $release cannot start without $part', ({ part, ...system }) => {
    expect(packagesOf(system)).toContain(part);
  });
});
