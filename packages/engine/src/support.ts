import type { Context } from './context.ts';

type Condition = (context: Context) => boolean;

const on =
  (...ids: string[]): Condition =>
  ({ primary }) =>
    ids.includes(primary.id);
const notOn =
  (...ids: string[]): Condition =>
  ({ primary }) =>
    primary.id !== 'none' && !ids.includes(primary.id);
const loginScreen =
  (...ids: string[]): Condition =>
  ({ slots, distro, primary }) =>
    primary.id !== 'none' &&
    ids.includes(slots.displayManager) &&
    // NixOS keeps the login screen's settings to itself, except for SDDM.
    (distro.id !== 'nixos' || slots.displayManager === 'sddm');
const lockScreen =
  (...ids: string[]): Condition =>
  ({ slots }) =>
    ids.includes(slots.locker);

/** Budgie on NixOS keeps its own panel layout. */
const panel =
  (...ids: string[]): Condition =>
  ({ primary, distro }) =>
    ids.includes(primary.id) && !(primary.id === 'budgie' && distro.id === 'nixos');
const WINDOW_MANAGERS = ['hyprland', 'sway', 'niri', 'labwc', 'i3'];

/**
 * Where an option has an effect. An option that would change nothing is not shown, and
 * distros/test/options.test.ts compares this list with what really ends up in the system.
 */
export const SUPPORTED = {
  borders: notOn('gnome', 'xfce', 'cinnamon'),
  shadows: on('kde', 'xfce', 'mate', 'hyprland', 'niri', 'labwc', 'i3'),
  blur: on('kde', 'hyprland', 'cosmic', 'lxqt', 'i3'),
  windowOpacity: notOn('gnome', 'cosmic', 'cinnamon', 'mate', 'budgie'),
  panelOpacity: notOn('mate'),
  panelPosition: panel('kde', 'xfce', 'cosmic', 'cinnamon', 'mate', 'budgie', 'lxqt', ...WINDOW_MANAGERS),
  panelHeight: panel('kde', 'xfce', 'cinnamon', 'mate', 'budgie', 'lxqt', ...WINDOW_MANAGERS),
  floatingPanel: panel('kde', 'budgie', ...WINDOW_MANAGERS),
  notificationCorner: on('xfce', 'budgie', 'lxqt', ...WINDOW_MANAGERS),
  gaps: on('cosmic', ...WINDOW_MANAGERS),
  dock: notOn('kde', 'cosmic', 'budgie'),
  dockSize: notOn('cosmic'),
  pinned: on('gnome', 'kde', 'xfce', 'cosmic', 'cinnamon', 'mate', 'budgie', 'lxqt'),
  appRules: on('hyprland', 'sway', 'niri', 'i3'),
  tilingLayout: on('hyprland'),
  workspaces: notOn('cosmic', 'lxqt'),
  naturalScroll: notOn('kde', 'cosmic'),
  folderView: notOn('kde', 'cosmic'),
  folderIconSize: notOn('cosmic'),
  loginLayout: loginScreen('sddm', 'lightdm'),
  loginBackground: loginScreen('sddm', 'lightdm', 'gdm'),
  loginClock: loginScreen('sddm', 'lightdm', 'greetd'),
  loginUsers: loginScreen('sddm', 'lightdm', 'gdm', 'greetd'),
  lockClock: lockScreen('hyprlock', 'gtklock'),
  lockBackground: lockScreen('hyprlock', 'swaylock', 'gtklock'),
  lockDetails: lockScreen('hyprlock'),
} satisfies Record<string, Condition>;
