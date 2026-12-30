import { quote, type KeyBinding } from '@distrosmith/core';
import { isOpenRc } from '@distrosmith/engine';
import { i3lockCommand, terminalCommand, type Variant } from './variant.ts';

export const WINDOW_ACTIONS = ['close', 'fullscreen', 'float', 'exit'] as const;
export const COMMAND_ACTIONS = [
  'terminal',
  'launcher',
  'files',
  'browser',
  'lock',
  'screenshot',
  'clipboard',
  'settings',
  'theme',
] as const;
export type WindowAction = (typeof WINDOW_ACTIONS)[number];

const LAUNCHERS: Record<string, string> = {
  fuzzel: 'fuzzel',
  rofi: 'rofi -show drun',
  wofi: 'wofi --show drun',
  walker: 'walker',
  ulauncher: 'ulauncher-toggle',
};
/** Launchers that can also show a list of choices. */
const LISTS: Record<string, string> = {
  fuzzel: 'fuzzel --dmenu',
  rofi: 'rofi -dmenu',
  wofi: 'wofi --dmenu',
  walker: 'walker --dmenu',
};
const SUITE_LAUNCHERS: Record<string, string> = {
  caelestia: 'caelestia shell drawers toggle launcher',
  noctalia: 'noctalia-shell ipc call launcher toggle',
  dms: 'dms ipc call spotlight toggle',
};
const SUITE_LOCKS: Record<string, string> = {
  caelestia: 'caelestia shell lock lock',
  noctalia: 'noctalia-shell ipc call lockScreen lock',
  dms: 'dms ipc call lock lock',
};
export const SUITE_START: Record<string, string> = {
  caelestia: 'caelestia shell -d',
  noctalia: 'noctalia-shell',
  dms: 'dms run',
};

/** Stands in for an action that no chosen program carries out. */
export const NO_COMMAND = 'true';

function lockCommand(variant: Variant): string {
  const { slots, config } = variant.context;
  const commands: Record<string, string | undefined> = {
    suite: SUITE_LOCKS[config.shell.suite],
    swaylock: 'swaylock -f',
    i3lock: i3lockCommand(variant),
    builtin: 'loginctl lock-session',
    none: NO_COMMAND,
  };
  return commands[slots.locker] ?? slots.locker;
}

/** What the power button of a bar runs. */
export function powerCommand(variant: Variant): string {
  const list = LISTS[variant.context.slots.launcher];
  const lock = lockCommand(variant);
  return list ? `power-menu ${quote(lock)} ${list}` : lock;
}

export function actionCommand(action: string, variant: Variant): string {
  const { context } = variant;
  const { slots, config, primary } = context;
  const { suite } = config.shell;
  const terminal = terminalCommand(variant);
  switch (action) {
    case 'terminal':
      return terminal;
    case 'launcher':
      return slots.launcher === 'suite' ? SUITE_LAUNCHERS[suite]! : (LAUNCHERS[slots.launcher] ?? NO_COMMAND);
    case 'files':
      return (
        { 'org.gnome.Nautilus': 'nautilus', 'org.kde.dolphin': 'dolphin' }[primary.files] ??
        (primary.files || 'thunar')
      );
    case 'browser':
      return 'xdg-open https://';
    case 'lock':
      return lockCommand(variant);
    case 'screenshot':
      return slots.screenshot === 'flameshot'
        ? 'flameshot gui'
        : `sh -c 'mkdir -p ~/Pictures && grim -g "$(slurp)" ~/Pictures/screenshot-$(date +%s).png'`;
    case 'clipboard':
      return slots.clipboard === 'copyq'
        ? 'copyq toggle'
        : `sh -c 'cliphist list | ${LISTS[slots.launcher] ?? LISTS.fuzzel} | cliphist decode | wl-copy'`;
    case 'settings':
      return (
        {
          gnome: 'gnome-control-center',
          kde: 'systemsettings',
          xfce: 'xfce4-settings-manager',
          cosmic: 'cosmic-settings',
          cinnamon: 'cinnamon-settings',
          lxqt: 'lxqt-config',
          mate: 'mate-control-center',
        }[primary.id] ?? terminal
      );
    case 'theme':
      return 'theme-mode toggle';
    default:
      return action.replace(/^run:/, '');
  }
}

export const isWindowAction = (action: string): action is WindowAction =>
  (WINDOW_ACTIONS as readonly string[]).includes(action);

/** Programs a compositor starts itself, because no desktop session does it. */
export function sessionPrograms(variant: Variant): string[] {
  const { context, wallpaper } = variant;
  const { slots, config } = context;
  const { suite } = config.shell;
  const x11 = context.primary.session === 'x11';
  const programs: Array<string | false> = [
    'xdg-user-dirs-update',
    suite !== 'none' && SUITE_START[suite]!,
    config.system.audio === 'pipewire' && isOpenRc(context) && 'pipewire',
    slots.wallpaperTool === 'swaybg' && `swaybg -m fill -i ${wallpaper}`,
    slots.wallpaperTool === 'hyprpaper' && 'hyprpaper',
    slots.wallpaperTool === 'awww' && `sh -c 'awww-daemon & sleep 1; awww img ${wallpaper}'`,
    x11 && `feh --no-fehbg --bg-fill ${wallpaper}`,
    x11 && 'picom --daemon $(grep -qs hypervisor /proc/cpuinfo && echo --backend xrender)',
    slots.bar === 'polybar' && 'polybar main',
    slots.bar === 'waybar' && 'waybar',
    slots.bar === 'ironbar' && 'ironbar',
    slots.notifications === 'mako' && 'mako',
    slots.notifications === 'dunst' && 'dunst',
    slots.notifications === 'swaync' && 'swaync',
    slots.osd === 'swayosd' && 'swayosd-server',
    slots.dock === 'nwg-dock' &&
      `nwg-dock-hyprland -i ${config.shell.dockSize} -p ${config.shell.dockPosition}${config.shell.dockAutohide ? ' -d' : ''}`,
    slots.dock === 'plank' && 'plank',
    slots.clipboard === 'cliphist' && 'wl-paste --watch cliphist store',
    slots.clipboard === 'copyq' && 'copyq --start-server hide',
    config.system.network === 'networkmanager' && suite === 'none' && 'nm-applet --indicator',
    config.system.bluetooth && suite === 'none' && 'blueman-applet',
    'distrosmith-polkit-agent',
    !x11 &&
      slots.locker !== 'none' &&
      suite !== 'caelestia' &&
      `swayidle -w timeout 600 "${actionCommand('lock', variant)}" before-sleep "${actionCommand('lock', variant)}"`,
    config.shell.widgets.includes('conky') && 'conky -d',
    config.shell.widgets.includes('gammastep') && 'gammastep-indicator',
    ...config.shell.autostart,
  ];
  return programs.filter((program): program is string => Boolean(program));
}

export interface Binding {
  modifiers: string[];
  key: string;
  action: string;
}
export const parseBinding = ({ keys, action }: KeyBinding): Binding => {
  const parts = keys
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);
  return { modifiers: parts.slice(0, -1).map((part) => part.toUpperCase()), key: parts.at(-1) ?? '', action };
};

export const MEDIA_KEYS: Array<[key: string, command: string]> = [
  ['XF86AudioRaiseVolume', 'wpctl set-volume -l 1 @DEFAULT_AUDIO_SINK@ 5%+'],
  ['XF86AudioLowerVolume', 'wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%-'],
  ['XF86AudioMute', 'wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle'],
  ['XF86AudioPlay', 'playerctl play-pause'],
  ['XF86AudioNext', 'playerctl next'],
  ['XF86AudioPrev', 'playerctl previous'],
  ['XF86MonBrightnessUp', 'brightnessctl set 5%+'],
  ['XF86MonBrightnessDown', 'brightnessctl set 5%-'],
];
