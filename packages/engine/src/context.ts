import {
  availability,
  distroById,
  desktopById,
  findComponent,
  resolveRelease,
  type Component,
  type Desktop,
  type Distro,
  type Kind,
  type Release,
  type Slot,
} from '@distrosmith/catalog';
import type { DistroConfig } from '@distrosmith/core';

export interface Context {
  config: DistroConfig;
  distro: Distro;
  release: Release;
  primary: Desktop;
  desktops: Desktop[];
  /** Slots with "auto" replaced by what the primary desktop supplies. */
  slots: Record<Slot, string>;
}

const SLOT_VALUES: Record<Slot, (config: DistroConfig) => string> = {
  bar: ({ shell }) => shell.bar,
  dock: ({ shell }) => shell.dock,
  launcher: ({ shell }) => shell.launcher,
  notifications: ({ shell }) => shell.notifications,
  locker: ({ shell }) => shell.locker,
  clipboard: ({ shell }) => shell.clipboard,
  screenshot: ({ shell }) => shell.screenshot,
  wallpaperTool: ({ shell }) => shell.wallpaperTool,
  osd: ({ shell }) => shell.osd,
  displayManager: ({ system }) => system.displayManager,
  terminal: ({ terminal }) => terminal.emulator,
  store: ({ software }) => software.store,
};

/** A desktop shell suite provides these itself. */
export const SUITE_SLOTS: Slot[] = ['bar', 'launcher', 'notifications', 'locker', 'osd', 'wallpaperTool'];

/** What an automatic choice falls back to on a release that does not have the desktop's usual part. */
const FALLBACKS: Partial<Record<Slot, string>> = {
  displayManager: 'lightdm',
  locker: 'swaylock',
  wallpaperTool: 'swaybg',
};

export function resolveSlot(
  slot: Slot,
  config: DistroConfig,
  { primary, distro, release }: Pick<Context, 'primary' | 'distro' | 'release'>,
): string {
  const value = SLOT_VALUES[slot](config);
  if (value !== 'auto') return value;
  if (config.shell.suite !== 'none' && SUITE_SLOTS.includes(slot)) return 'suite';
  if (slot === 'store' && config.base.distro === 'mint' && primary.id !== 'none') return 'mintinstall';
  const usual = primary.defaults[slot];
  const component = findComponent(usual, slot as Kind);
  return component && !availability(component, distro.id, distro.name, release.version).ok
    ? (FALLBACKS[slot] ?? 'none')
    : usual;
}

export function createContext(config: DistroConfig, distros?: Distro[]): Context {
  const distro = distros?.find(({ id }) => id === config.base.distro) ?? distroById(config.base.distro);
  const primary = desktopById(config.desktop.primary) ?? desktopById('none')!;
  const extra = config.desktop.extra
    .filter((id) => id !== primary.id)
    .map(desktopById)
    .filter((desktop) => desktop !== undefined);
  const release = resolveRelease(distro, config.base.release);
  const slots = Object.fromEntries(
    (Object.keys(SLOT_VALUES) as Slot[]).map((slot) => [
      slot,
      resolveSlot(slot, config, { primary, distro, release }),
    ]),
  ) as Record<Slot, string>;
  return { config, distro, release, primary, desktops: [primary, ...extra], slots };
}

export const slotComponent = (context: Context, slot: Slot): Component | undefined =>
  findComponent(context.slots[slot], slot as Kind);

export const isOpenRc = ({ distro }: Context): boolean => distro.init === 'openrc';
/** Virtual terminal for the login screen. OpenRC systems run text logins on the first six. */
export const loginTerminal = (context: Context): number => (isOpenRc(context) ? 7 : 1);
const LAUNCHERS: Record<string, string> = {
  hyprland: 'start-hyprland',
  niri: 'niri-session',
  cosmic: 'start-cosmic',
  none: '/bin/sh',
};
/** The command that starts the primary desktop. Without systemd nothing else provides a session bus. */
export const sessionCommand = (context: Context): string => {
  const { id, sessionFile } = context.primary;
  if (!isOpenRc(context)) return LAUNCHERS[id] ?? sessionFile;
  return `dbus-run-session ${id === 'niri' ? 'niri --session' : (LAUNCHERS[id] ?? sessionFile)}`;
};
/** Read-only systems keep earlier versions by themselves, and NixOS keeps generations. */
export const canTakeSnapshots = ({ config: { base, system } }: Context): boolean =>
  base.model === 'mutable' && base.distro !== 'nixos' && system.filesystem === 'btrfs';
export const takesSnapshots = (context: Context): boolean =>
  context.config.system.snapshots && canTakeSnapshots(context);

/** Only these mark which of their updates fix security problems. */
export const separatesSecurityUpdates = ({ config: { base } }: Context): boolean =>
  base.model === 'mutable' && ['ubuntu', 'mint', 'fedora'].includes(base.distro);
/** Arch asks people to read its news before updating, so nothing there updates by itself unless it can be undone. */
export const canUpdateItself = ({ config: { base } }: Context): boolean =>
  base.distro !== 'arch' || base.model === 'immutable';

export const hasDesktop = ({ primary }: Context): boolean => primary.id !== 'none';

export const fitsPrimary = (component: Component, primary: Desktop): boolean =>
  (!component.desktops || component.desktops.includes(primary.id)) &&
  (!component.session || component.session === primary.session);
