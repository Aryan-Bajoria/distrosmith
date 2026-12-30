import type { DistroId, VersionRange } from '@distrosmith/core';

export type Kind =
  | 'suite'
  | 'bar'
  | 'dock'
  | 'launcher'
  | 'notifications'
  | 'locker'
  | 'clipboard'
  | 'screenshot'
  | 'wallpaperTool'
  | 'osd'
  | 'widget'
  | 'kernel'
  | 'bootloader'
  | 'displayManager'
  | 'audio'
  | 'filesystem'
  | 'network'
  | 'firewall'
  | 'power'
  | 'gpu'
  | 'security'
  | 'terminal'
  | 'shell'
  | 'prompt'
  | 'editor'
  | 'fetch'
  | 'replacement'
  | 'app'
  | 'store'
  | 'toolchain'
  | 'container'
  | 'tool'
  | 'helper'
  | 'icons'
  | 'cursors'
  | 'font'
  | 'gtkTheme'
  | 'qtTheme'
  | 'support';

/**
 * Space-separated package specs. A bare name comes from the distribution's own repositories;
 * `aur:`, `copr:owner/project:`, `ppa:owner/name:` and `flatpak:` name another source.
 * `null` means the distribution does not offer it. Mint falls back to Ubuntu, then to `*`.
 */
export type PackageMap = string | ({ '*'?: string | null } & Partial<Record<DistroId, string | null>>);

export interface Component {
  id: string;
  kind: Kind;
  name: string;
  summary: string;
  pkg: PackageMap;
  /** Used instead of `pkg` on 64-bit ARM, where the names differ. */
  armPkg?: PackageMap;
  /** NixOS module lines, used in addition to `pkg.nixos`. */
  nixos?: string[];
  services?: string[];
  openrc?: string[];
  requires?: string[];
  recommends?: string[];
  conflicts?: string[];
  session?: 'wayland' | 'x11';
  /** Desktops this component works in. Omitted means all. */
  desktops?: string[];
  releases?: Partial<Record<DistroId, VersionRange>>;
  /** Left out without a message on releases that do not have it. */
  optional?: boolean;
  deprecated?: Partial<Record<DistroId, { since: string; use: string; note: string }>>;
  /** Approximate installed size in MB, used until the package index has been read. */
  size?: number;
  category?: string;
  nonfree?: boolean;
  community?: boolean;
}

export type DesktopFamily = 'full' | 'tiling';
export type Slot =
  | 'bar'
  | 'dock'
  | 'launcher'
  | 'notifications'
  | 'locker'
  | 'clipboard'
  | 'screenshot'
  | 'wallpaperTool'
  | 'osd'
  | 'displayManager'
  | 'terminal'
  | 'store';

export interface Desktop {
  id: string;
  name: string;
  summary: string;
  family: DesktopFamily;
  toolkit: 'gtk' | 'qt' | 'iced' | 'none';
  session: 'wayland' | 'x11';
  /** File name in wayland-sessions or xsessions, without `.desktop`. */
  sessionFile: string;
  pkg: PackageMap;
  nixos: string[];
  requires?: string[];
  releases?: Partial<Record<DistroId, VersionRange>>;
  /** What each slot resolves to when it is left on "auto". `builtin` means the desktop provides it. */
  defaults: Record<Slot, string>;
  files: string;
  /** Has its own Bluetooth settings, so no separate applet is added. */
  bluetooth?: boolean;
  size: number;
  community?: boolean;
  preview: 'topbar' | 'taskbar' | 'tiled';
}

export interface Release {
  version: string;
  name: string;
  codename?: string;
  /** Archive suite; for Mint, the Ubuntu suite it builds on is `parent`. */
  suite?: string;
  parent?: string;
  parentVersion?: string;
  supportedUntil?: string;
  lts?: boolean;
  status: 'current' | 'supported' | 'provisional' | 'ended';
}

export interface Distro {
  id: DistroId;
  name: string;
  summary: string;
  goodFor: string;
  packageManager: string;
  init: 'systemd' | 'openrc';
  libc: 'glibc' | 'musl';
  updates: 'rolling' | 'fixed';
  architectures: Array<'x86_64' | 'aarch64'>;
  /** Installed size of the base system without a desktop, in MB. */
  baseSize: number;
  immutable: string;
  releases: Release[];
}
