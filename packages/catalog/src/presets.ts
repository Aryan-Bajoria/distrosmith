import { DEFAULT_CONFIG, setPaths, type DistroConfig, type Path } from '@distrosmith/core';
import { paletteByName } from './palettes.ts';

export interface Preset {
  id: string;
  name: string;
  summary: string;
  minutes: number;
  changes: Array<[Path, unknown]>;
}

const identity = (name: string, id: string): Array<[Path, unknown]> => [
  ['identity.name', name],
  ['identity.id', id],
  ['identity.hostname', id],
];

const wallpaper = (pattern: string, seed: number): Array<[Path, unknown]> => [
  ['look.wallpaper.pattern', pattern],
  ['look.wallpaper.seed', seed],
];

export const PRESETS: Preset[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    summary: 'GNOME on Ubuntu LTS with office, media and printing',
    minutes: 10,
    changes: [
      ...identity('Everyday Linux', 'everyday'),
      ['software.apps', ['firefox', 'libreoffice', 'vlc', 'evince', 'file-roller']],
      ['system.printing', true],
      ['shell.dock', 'dash-to-dock'],
      ['installer.mode', 'graphical'],
    ],
  },
  {
    id: 'tiled',
    name: 'Tiled',
    summary: 'Hyprland on Arch with the Caelestia shell',
    minutes: 30,
    changes: [
      ...identity('Tiled Linux', 'tiled'),
      ['base.distro', 'arch'],
      ['base.release', 'rolling'],
      ['desktop.primary', 'hyprland'],
      ['shell.suite', 'caelestia'],
      ['look.palette', paletteByName('Rosé Pine')],
      ...wallpaper('ridges', 21),
      ['look.radius', 16],
      ['look.gaps', 10],
      ['look.animation', 'springy'],
      ['terminal.shell', 'fish'],
      ['terminal.prompt', 'starship'],
      ['terminal.fetch', 'fastfetch'],
      ['software.communityHelper', 'paru'],
      ['system.kernel', 'zen'],
    ],
  },
  {
    id: 'play',
    name: 'Play',
    summary: 'KDE Plasma on Fedora, set up for games',
    minutes: 20,
    changes: [
      ...identity('Play Linux', 'play'),
      ['base.distro', 'fedora'],
      ['base.release', '45'],
      ['desktop.primary', 'kde'],
      ['shell.barPosition', 'bottom'],
      ['look.palette', paletteByName('Harbour')],
      ...wallpaper('bands', 4),
      ['look.radius', 8],
      ['software.apps', ['firefox', 'steam', 'heroic', 'lutris', 'gamemode', 'mangohud', 'discord']],
      ['system.power', 'power-profiles'],
    ],
  },
  {
    id: 'familiar',
    name: 'Familiar',
    summary: 'Cinnamon on Linux Mint for people leaving Windows',
    minutes: 10,
    changes: [
      ...identity('Familiar Linux', 'familiar'),
      ['base.distro', 'mint'],
      ['base.release', '22.3'],
      ['desktop.primary', 'cinnamon'],
      ['look.scheme', 'light'],
      ['look.palette', paletteByName('Orchard')],
      ...wallpaper('dunes', 12),
      ['look.radius', 6],
      ['software.apps', ['firefox', 'thunderbird', 'libreoffice', 'vlc', 'timeshift']],
      ['software.store', 'mintinstall'],
      ['system.printing', true],
      ['shell.pinned', ['files', 'browser', 'terminal']],
      ['shell.barPosition', 'bottom'],
    ],
  },
  {
    id: 'featherweight',
    name: 'Featherweight',
    summary: 'Xfce on Alpine for old or small machines',
    minutes: 15,
    changes: [
      ...identity('Featherweight Linux', 'featherweight'),
      ['base.distro', 'alpine'],
      ['base.release', '3.25'],
      ['desktop.primary', 'xfce'],
      ['look.palette', paletteByName('Nord')],
      ...wallpaper('plain', 1),
      ['look.animation', 'none'],
      ['look.blur', 0],
      ['look.panelOpacity', 1],
      ['look.iconTheme', 'adwaita'],
      ['look.shadow', 0],
      ['system.filesystem', 'ext4'],
      ['system.bluetooth', false],
      ['software.flathub', false],
      ['look.fonts.ui', 'inter'],
      ['image.compression', 'xz'],
      ['image.level', 9],
    ],
  },
  {
    id: 'declared',
    name: 'Declared',
    summary: 'NixOS workstation for developers, defined by one flake',
    minutes: 45,
    changes: [
      ...identity('Declared Linux', 'declared'),
      ['base.distro', 'nixos'],
      ['base.release', '26.11'],
      ['base.model', 'immutable'],
      ['desktop.primary', 'niri'],
      ['look.palette', paletteByName('Everforest')],
      ...wallpaper('contours', 9),
      ['development.toolchains', ['rust', 'node', 'python', 'go']],
      ['development.containers', ['podman', 'distrobox']],
      ['development.tools', ['git', 'gh', 'lazygit', 'zed']],
      ['terminal.shell', 'fish'],
      ['terminal.prompt', 'starship'],
      ['terminal.replacements', ['eza', 'bat', 'ripgrep', 'fd', 'zoxide', 'fzf']],
      ['terminal.editor', 'helix'],
      ['system.bootloader', 'systemd-boot'],
      ['image.bios', false],
    ],
  },
  {
    id: 'sturdy',
    name: 'Sturdy',
    summary: 'Read-only system with rollback for shared computers',
    minutes: 15,
    changes: [
      ...identity('Sturdy Linux', 'sturdy'),
      ['base.model', 'immutable'],
      ['desktop.primary', 'gnome'],
      ['look.scheme', 'light'],
      ['look.palette', paletteByName('Brickwork')],
      ...wallpaper('ridges', 3),
      ['software.autoUpdates', 'all'],
      ['software.apps', ['firefox', 'libreoffice', 'vlc']],
      ['shell.dock', 'dash-to-dock'],
    ],
  },
];

export const applyPreset = (preset: Preset, base: DistroConfig = DEFAULT_CONFIG): DistroConfig =>
  setPaths(base, preset.changes);
