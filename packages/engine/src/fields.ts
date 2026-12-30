import {
  BROWSERS,
  DESKTOPS,
  availability,
  componentsOf,
  findComponent,
  type Component,
  type Kind,
  type Slot,
} from '@distrosmith/catalog';
import type { Path } from '@distrosmith/core';
import {
  canTakeSnapshots,
  canUpdateItself,
  fitsPrimary,
  hasDesktop,
  isOpenRc,
  resolveSlot,
  separatesSecurityUpdates,
  type Context,
} from './context.ts';
import { requiresFirmware } from './resolve.ts';
import { SUPPORTED } from './support.ts';

export type ModuleId =
  | 'base'
  | 'identity'
  | 'desktop'
  | 'studio'
  | 'shell'
  | 'system'
  | 'software'
  | 'development'
  | 'terminal'
  | 'users'
  | 'image'
  | 'advanced';

export interface Option {
  value: string;
  label: string;
  summary?: string;
  disabled?: string;
  note?: string;
}

export type Control =
  | { type: 'text'; placeholder?: string; mono?: boolean; multiline?: boolean }
  | { type: 'number'; min: number; max: number; step?: number; unit?: string }
  | { type: 'toggle' }
  | { type: 'choice' | 'multi'; options: (context: Context) => Option[] }
  | { type: 'list'; placeholder: string }
  | { type: 'map'; keyLabel: string; valueLabel: string }
  | { type: 'custom'; view: string };

export interface Field {
  path: Path;
  module: ModuleId;
  group: string;
  label: string;
  help?: string;
  level: 'basic' | 'advanced';
  keywords?: string;
  control: Control;
  visible?: (context: Context) => boolean;
}

export interface Module {
  id: ModuleId;
  label: string;
  summary: (context: Context) => string;
}

const options = (...entries: Array<[string, string, string?]>): Control => ({
  type: 'choice',
  options: () => entries.map(([value, label, summary]) => ({ value, label, summary })),
});

const toOption = (component: Component, { distro, release, primary }: Context): Option => {
  const offered = availability(component, distro.id, distro.name, release.version);
  return {
    value: component.id,
    label: component.name,
    summary: component.summary,
    note: component.community ? 'Community' : component.nonfree ? 'Proprietary' : undefined,
    disabled: !offered.ok
      ? offered.reason
      : fitsPrimary(component, primary)
        ? undefined
        : `Does not work in ${primary.name}`,
  };
};

/**
 * The components of a kind that make sense in the chosen desktop. One that is only missing from
 * the base is kept, with the reason, because another base would offer it.
 */
export const componentOptions = (kind: Kind, context: Context): Option[] =>
  componentsOf(kind)
    .filter((component) => fitsPrimary(component, context.primary))
    .map((component) => toOption(component, context));

const components = (kind: Kind, extra: Option[] = []): Control => ({
  type: 'choice',
  options: (context) => [...extra, ...componentOptions(kind, context)],
});
const many = (kind: Kind): Control => ({
  type: 'multi',
  options: (context) => componentOptions(kind, context),
});

const NONE: Option = { value: 'none', label: 'None' };

/** Where security updates cannot be told apart, the only question is whether to update at all. */
const updateOptions = (context: Context): Option[] => {
  const { autoUpdates } = context.config.software;
  const off = { value: 'off', label: 'Off' };
  return separatesSecurityUpdates(context)
    ? [off, { value: 'security', label: 'Security only' }, { value: 'all', label: 'Everything' }]
    : [off, { value: autoUpdates === 'off' ? 'all' : autoUpdates, label: 'On' }];
};

/** "Automatic" names what it currently stands for, so the default is never a mystery. */
const slot = (kind: Slot & Kind, { optional = true } = {}): Control => ({
  type: 'choice',
  options: (context) => [
    { value: 'auto', label: 'Automatic', summary: describeAutomatic(kind, context) },
    ...(optional && automaticChoice(kind, context) !== 'none' ? [NONE] : []),
    ...componentOptions(kind, context),
  ],
});

const automaticChoice = (kind: Slot, context: Context): string =>
  resolveSlot(kind, withAutomatic(kind, context), context);

function describeAutomatic(kind: Slot, context: Context): string {
  const id = automaticChoice(kind, context);
  if (id === 'suite')
    return `Supplied by ${findComponent(context.config.shell.suite, 'suite')?.name ?? 'the shell'}`;
  if (id === 'builtin') return `Built into ${context.primary.name}`;
  if (id === 'none') return `None in ${context.primary.name}`;
  return `${findComponent(id, kind as Kind)?.name ?? id} for ${context.primary.name}`;
}

const withAutomatic = (kind: Slot, { config }: Context) => ({
  ...config,
  shell: { ...config.shell, ...(kind in config.shell ? { [kind]: 'auto' } : {}) },
  system: { ...config.system, ...(kind === 'displayManager' ? { displayManager: 'auto' } : {}) },
  terminal: { ...config.terminal, ...(kind === 'terminal' ? { emulator: 'auto' } : {}) },
  software: { ...config.software, ...(kind === 'store' ? { store: 'auto' } : {}) },
});

type Draft = Omit<Field, 'module' | 'group' | 'level'> & { level?: Field['level'] };
const group = (module: ModuleId, name: string, fields: Draft[]): Field[] =>
  fields.map((field) => ({ level: 'basic', ...field, module, group: name }));

const tiling = ({ primary }: Context) => primary.family === 'tiling' && primary.id !== 'none';
const notNixos = ({ distro }: Context) => distro.id !== 'nixos';
/** Signing in to a text console by itself is set up through systemd. */
const signsInByItself = (context: Context) =>
  hasDesktop(context) || (notNixos(context) && !isOpenRc(context));
const usesBar = (context: Context) =>
  tiling(context) && context.slots.bar !== 'none' && context.slots.bar !== 'suite';

export const EDGES = options(['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']);

const BAR_MODULES: Control = {
  type: 'multi',
  options: () =>
    [
      ['workspaces', 'Workspaces'],
      ['title', 'Window title'],
      ['clock', 'Clock'],
      ['tray', 'Tray icons'],
      ['volume', 'Volume'],
      ['network', 'Network'],
      ['battery', 'Battery'],
      ['cpu', 'Processor'],
      ['memory', 'Memory'],
      ['temperature', 'Temperature'],
      ['brightness', 'Brightness'],
      ['media', 'Now playing'],
      ['power', 'Power menu'],
    ].map(([value, label]) => ({ value: value!, label: label! })),
};

export const FIELDS: Field[] = [
  ...group('base', 'Distribution', [
    {
      path: 'base.distro',
      label: 'Base distribution',
      keywords: 'arch fedora mint ubuntu nixos alpine distro',
      control: { type: 'custom', view: 'distro' },
    },
    {
      path: 'base.release',
      label: 'Release',
      keywords: 'version lts rolling upstream',
      control: { type: 'custom', view: 'release' },
    },
  ]),
  ...group('base', 'Update model', [
    {
      path: 'base.model',
      label: 'System files',
      keywords: 'immutable atomic readonly rollback mutable',
      control: options(
        ['mutable', 'Changeable', 'Install and edit anything while the system runs'],
        ['immutable', 'Read-only', 'Updates apply as a whole and can be rolled back'],
      ),
    },
  ]),
  ...group('base', 'Sources', [
    {
      path: 'base.arch',
      label: 'Processor',
      level: 'advanced',
      keywords: 'arm aarch64 x86 architecture',
      control: options(
        ['x86_64', 'x86-64', 'Most PCs'],
        ['aarch64', 'ARM 64-bit', 'On a PC it builds slowly, and needs qemu-user-static'],
      ),
    },
    {
      path: 'base.mirror',
      label: 'Package mirror',
      level: 'advanced',
      help: 'Leave empty for the official servers.',
      keywords: 'server repository url',
      control: { type: 'text', placeholder: 'https://', mono: true },
      visible: notNixos,
    },
    {
      path: 'base.snapshot',
      label: 'Package date',
      level: 'advanced',
      help: 'Builds with packages as they were on this day (YYYY-MM-DD). Works on Arch and Ubuntu.',
      keywords: 'reproducible archive pin freeze',
      control: { type: 'text', placeholder: 'Latest', mono: true },
      visible: ({ distro }) => distro.id === 'arch' || distro.id === 'ubuntu',
    },
  ]),

  ...group('identity', 'Name', [
    { path: 'identity.name', label: 'Distribution name', keywords: 'title brand', control: { type: 'text' } },
    {
      path: 'identity.id',
      level: 'advanced',
      label: 'Identifier',
      help: 'Used in file names and /etc/os-release.',
      control: { type: 'text', mono: true },
    },
    { path: 'identity.version', label: 'Version', control: { type: 'text', mono: true } },
    { path: 'identity.codename', label: 'Codename', level: 'advanced', control: { type: 'text' } },

    {
      path: 'identity.url',
      label: 'Website',
      level: 'advanced',
      control: { type: 'text', placeholder: 'https://', mono: true },
      visible: notNixos,
    },
  ]),
  ...group('identity', 'Region', [
    {
      path: 'identity.locale',
      label: 'Language',
      keywords: 'locale translation',
      control: { type: 'custom', view: 'locale' },
    },
    { path: 'identity.timezone', label: 'Time zone', control: { type: 'custom', view: 'timezone' } },
    { path: 'identity.keyboard', label: 'Keyboard layout', control: { type: 'custom', view: 'keyboard' } },
    {
      path: 'identity.hostname',
      level: 'advanced',
      label: 'Computer name',
      keywords: 'hostname',
      control: { type: 'text', mono: true },
    },
  ]),

  ...group('desktop', 'Environment', [
    {
      path: 'desktop.primary',
      label: 'Desktop environment',
      keywords: 'gnome kde plasma hyprland xfce cosmic cinnamon sway niri i3 budgie mate lxqt',
      control: { type: 'custom', view: 'desktops' },
    },
    {
      path: 'desktop.extra',
      label: 'Also install',
      help: 'Each can be picked at the login screen.',
      keywords: 'secondary second environment',
      control: {
        type: 'multi',
        options: ({ distro, release, primary }) =>
          DESKTOPS.filter(({ id }) => id !== primary.id && id !== 'none').map((desktop) => ({
            value: desktop.id,
            label: desktop.name,
            summary: desktop.summary,
            disabled: availability(desktop, distro.id, distro.name, release.version).reason,
          })),
      },
    },
  ]),

  ...group('studio', 'Colour', [
    {
      path: 'look.scheme',
      label: 'Dark or light',
      keywords: 'dark mode light mode theme automatic',
      control: options(['dark', 'Dark'], ['light', 'Light'], ['auto', 'By time of day']),
    },
    {
      path: 'look.palette',
      label: 'Palette',
      keywords: 'colours colors accent catppuccin nord gruvbox generate',
      control: { type: 'custom', view: 'palette' },
    },
  ]),
  ...group('studio', 'Windows', [
    {
      path: 'look.radius',
      label: 'Corner radius',
      keywords: 'rounded corners',
      control: { type: 'number', min: 0, max: 28, unit: 'px' },
      visible: hasDesktop,
    },
    {
      path: 'look.borderWidth',
      level: 'advanced',
      label: 'Border',
      keywords: 'window border outline',
      control: { type: 'number', min: 0, max: 8, unit: 'px' },
      visible: SUPPORTED.borders,
    },
    {
      path: 'look.gaps',
      label: 'Space between windows',
      keywords: 'gaps tiling',
      control: { type: 'number', min: 0, max: 40, unit: 'px' },
      visible: SUPPORTED.gaps,
    },
    {
      path: 'look.shadow',
      level: 'advanced',
      label: 'Shadow',
      control: { type: 'number', min: 0, max: 60, unit: 'px' },
      visible: SUPPORTED.shadows,
    },
    {
      path: 'look.blur',
      label: 'Background blur',
      keywords: 'transparency glass',
      control: { type: 'number', min: 0, max: 24, unit: 'px' },
      visible: SUPPORTED.blur,
    },
    {
      path: 'look.windowOpacity',
      level: 'advanced',
      label: 'Window opacity',
      keywords: 'transparency',
      control: { type: 'number', min: 0.5, max: 1, step: 0.01 },
      visible: SUPPORTED.windowOpacity,
    },
    {
      path: 'look.panelOpacity',
      level: 'advanced',
      label: 'Panel opacity',
      keywords: 'transparency bar',
      control: { type: 'number', min: 0, max: 1, step: 0.01 },
      visible: SUPPORTED.panelOpacity,
    },
    {
      path: 'look.animation',
      label: 'Animation',
      keywords: 'motion effects speed',
      control: options(['none', 'None'], ['quick', 'Quick'], ['smooth', 'Smooth'], ['springy', 'Springy']),
    },
    {
      path: 'look.density',
      level: 'advanced',
      label: 'Spacing',
      keywords: 'compact padding',
      control: options(['compact', 'Compact'], ['normal', 'Normal'], ['roomy', 'Roomy']),
    },
    {
      path: 'look.buttonSide',
      label: 'Window button side',
      keywords: 'titlebar close decoration',
      control: options(['left', 'Left'], ['right', 'Right']),
    },
    {
      path: 'look.buttonStyle',
      level: 'advanced',
      label: 'Window button style',
      keywords: 'decoration minimise',
      control: options(['icons', 'Icons'], ['dots', 'Dots'], ['none', 'Hidden']),
    },
  ]),
  ...group('studio', 'Toolkits', [
    {
      path: 'look.gtkTheme',
      level: 'advanced',
      label: 'GTK theme',
      keywords: 'gtk3 gtk4 libadwaita',
      control: { type: 'custom', view: 'gtkTheme' },
    },
    {
      path: 'look.qtTheme',
      level: 'advanced',
      label: 'Qt theme',
      keywords: 'kvantum qt5 qt6 kde',
      control: options(
        ['generated', 'From palette', 'Colour scheme for Qt and KDE'],
        ['kvantum', 'Kvantum', 'SVG theme generated from the palette'],
        ['system', 'Leave as is'],
      ),
    },
    {
      path: 'look.css.gtk',
      label: 'Extra GTK CSS',
      level: 'advanced',
      keywords: 'stylesheet override',
      control: { type: 'text', multiline: true, mono: true, placeholder: 'headerbar { min-height: 38px; }' },
    },
    {
      path: 'look.css.bar',
      label: 'Extra bar CSS',
      level: 'advanced',
      keywords: 'waybar stylesheet',
      control: { type: 'text', multiline: true, mono: true, placeholder: '#clock { font-weight: 700; }' },
      visible: ({ slots }) => slots.bar === 'waybar',
    },
  ]),
  ...group('studio', 'Icons and text', [
    {
      path: 'look.iconTheme',
      label: 'Icons',
      keywords: 'icon pack papirus',
      control: { type: 'custom', view: 'iconTheme' },
    },
    {
      path: 'look.folderColor',
      label: 'Folder colour',
      level: 'advanced',
      control: options(['accent', 'Match accent'], ['theme', "Icon theme's own"]),
    },
    {
      path: 'look.cursorTheme',
      label: 'Pointer',
      keywords: 'cursor mouse',
      control: { type: 'custom', view: 'cursorTheme' },
    },
    {
      path: 'look.cursorSize',
      level: 'advanced',
      label: 'Pointer size',
      keywords: 'cursor mouse',
      control: { type: 'number', min: 16, max: 64, step: 8, unit: 'px' },
    },
    {
      path: 'look.fonts.ui',
      label: 'Interface font',
      keywords: 'typeface',
      control: { type: 'custom', view: 'fontUi' },
    },
    {
      path: 'look.fonts.mono',
      label: 'Terminal font',
      keywords: 'monospace typeface',
      control: { type: 'custom', view: 'fontMono' },
    },
    { path: 'look.fonts.size', label: 'Font size', control: { type: 'number', min: 8, max: 18, unit: 'pt' } },
    {
      path: 'look.fonts.hinting',
      label: 'Font hinting',
      level: 'advanced',
      keywords: 'rendering sharpness',
      control: options(['none', 'None'], ['slight', 'Slight'], ['full', 'Full']),
    },
    {
      path: 'look.fonts.subpixel',
      label: 'Subpixel rendering',
      level: 'advanced',
      keywords: 'antialiasing lcd',
      control: { type: 'toggle' },
    },
  ]),
  ...group('studio', 'Wallpaper and sound', [
    {
      path: 'look.wallpaper',
      label: 'Wallpaper',
      keywords: 'background picture image',
      control: { type: 'custom', view: 'wallpaper' },
    },
    {
      path: 'look.soundTheme',
      label: 'System sounds',
      keywords: 'audio notification',
      control: { type: 'custom', view: 'sounds' },
    },
  ]),
  ...group('studio', 'Boot and login', [
    {
      path: 'look.bootMenu.layout',
      label: 'Boot menu',
      keywords: 'grub theme limine',
      control: options(['list', 'List on the left'], ['center', 'Centred'], ['text', 'Plain text']),
    },
    {
      path: 'look.bootMenu.background',
      level: 'advanced',
      label: 'Boot menu background',
      keywords: 'grub',
      control: options(['wallpaper', 'Wallpaper'], ['solid', 'Solid colour']),
    },
    {
      path: 'look.bootMenu.timeout',
      level: 'advanced',
      label: 'Boot menu wait',
      control: { type: 'number', min: 0, max: 60, unit: 's' },
    },
    {
      path: 'look.splash.style',
      label: 'Startup animation',
      keywords: 'plymouth splash boot',
      control: options(
        ['spinner', 'Spinner'],
        ['bar', 'Progress bar'],
        ['pulse', 'Pulse'],
        ['dots', 'Dots'],
        ['none', 'None'],
      ),
    },
    {
      path: 'look.splash.mark',
      level: 'advanced',
      label: 'Startup mark',
      keywords: 'logo plymouth',
      control: options(
        ['ring', 'Ring'],
        ['layers', 'Layers'],
        ['wave', 'Wave'],
        ['hexagon', 'Hexagon'],
        ['none', 'None'],
      ),
    },
    {
      path: 'look.greeter.layout',
      label: 'Login layout',
      keywords: 'sddm lightdm greeter',
      control: options(['center', 'Centred'], ['left', 'Side panel'], ['minimal', 'Minimal']),
      visible: SUPPORTED.loginLayout,
    },
    {
      path: 'look.greeter.background',
      level: 'advanced',
      label: 'Login background',
      control: options(['wallpaper', 'Wallpaper'], ['solid', 'Solid colour']),
      visible: SUPPORTED.loginBackground,
    },
    {
      path: 'look.greeter.userList',
      level: 'advanced',
      label: 'Show users at login',
      control: { type: 'toggle' },
      visible: SUPPORTED.loginUsers,
    },
    {
      path: 'look.greeter.clock',
      level: 'advanced',
      label: 'Show clock at login',
      control: { type: 'toggle' },
      visible: SUPPORTED.loginClock,
    },
    {
      path: 'look.lock.clock',
      level: 'advanced',
      label: 'Lock screen clock',
      keywords: 'hyprlock swaylock',
      control: options(['large', 'Large'], ['small', 'Small'], ['none', 'None']),
      visible: SUPPORTED.lockClock,
    },
    {
      path: 'look.lock.background',
      level: 'advanced',
      label: 'Lock screen background',
      control: options(['wallpaper', 'Wallpaper'], ['solid', 'Solid colour']),
      visible: SUPPORTED.lockBackground,
    },
    {
      path: 'look.lock.blur',
      level: 'advanced',
      label: 'Lock screen blur',
      control: { type: 'number', min: 0, max: 40, unit: 'px' },
      visible: SUPPORTED.lockDetails,
    },
    {
      path: 'look.lock.message',
      level: 'advanced',
      label: 'Lock screen message',
      control: { type: 'text', placeholder: 'None' },
      visible: SUPPORTED.lockDetails,
    },
  ]),
  ...group('studio', 'Files', [
    {
      path: 'look.fileManager.view',
      level: 'advanced',
      label: 'File view',
      keywords: 'file manager nautilus dolphin thunar',
      control: options(['icons', 'Icons'], ['list', 'List']),
      visible: SUPPORTED.folderView,
    },
    {
      path: 'look.fileManager.iconSize',
      level: 'advanced',
      label: 'File icon size',
      control: options(['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']),
      visible: SUPPORTED.folderIconSize,
    },
    {
      path: 'look.fileManager.hidden',
      level: 'advanced',
      label: 'Show hidden files',
      control: { type: 'toggle' },
      visible: SUPPORTED.folderView,
    },
    {
      path: 'look.fileManager.singleClick',
      level: 'advanced',
      label: 'Open with one click',
      control: { type: 'toggle' },
      visible: SUPPORTED.folderIconSize,
    },
  ]),
  ...group('studio', 'Applications', [
    {
      path: 'look.appRules',
      level: 'advanced',
      label: 'Rules for single applications',
      keywords: 'per app per-application window rules opacity',
      control: { type: 'custom', view: 'appRules' },
      visible: SUPPORTED.appRules,
    },
  ]),
  ...group('studio', 'Import', [
    {
      path: 'look.imported',
      label: 'Import themes',
      keywords: 'github kde store pling gnome extensions gnome-look download',
      control: { type: 'custom', view: 'import' },
    },
  ]),
  ...group('studio', 'Profiles', [
    {
      path: 'profiles',
      level: 'advanced',
      label: 'Theme profiles',
      help: 'Installed together. Switch with "theme-profile" or from the application menu.',
      keywords: 'switch themes variants',
      control: { type: 'custom', view: 'profiles' },
    },
  ]),

  ...group('shell', 'Shell', [
    {
      path: 'shell.suite',
      label: 'Complete shell',
      help: 'Replaces the bar, launcher, notifications and lock screen together.',
      keywords: 'caelestia noctalia dankmaterialshell quickshell',
      control: components('suite', [{ value: 'none', label: 'None', summary: 'Choose each part below' }]),
      visible: tiling,
    },
  ]),
  ...group('shell', 'Panel', [
    {
      path: 'shell.bar',
      label: 'Bar',
      keywords: 'waybar polybar panel eww',
      control: slot('bar'),
      visible: tiling,
    },
    {
      path: 'shell.barPosition',
      label: 'Panel position',
      keywords: 'bar edge',
      control: EDGES,
      visible: SUPPORTED.panelPosition,
    },
    {
      path: 'shell.barHeight',
      level: 'advanced',
      label: 'Panel thickness',
      control: { type: 'number', min: 20, max: 64, unit: 'px' },
      visible: SUPPORTED.panelHeight,
    },
    {
      path: 'shell.barFloating',
      level: 'advanced',
      label: 'Floating panel',
      keywords: 'detached margin',
      control: { type: 'toggle' },
      visible: SUPPORTED.floatingPanel,
    },
    {
      path: 'shell.barLeft',
      label: 'Left side',
      keywords: 'bar modules',
      control: BAR_MODULES,
      visible: usesBar,
      level: 'advanced',
    },
    {
      path: 'shell.barCenter',
      label: 'Centre',
      keywords: 'bar modules',
      control: BAR_MODULES,
      visible: usesBar,
      level: 'advanced',
    },
    {
      path: 'shell.barRight',
      label: 'Right side',
      keywords: 'bar modules',
      control: BAR_MODULES,
      visible: usesBar,
      level: 'advanced',
    },
  ]),
  ...group('shell', 'Dock', [
    {
      path: 'shell.dock',
      label: 'Dock',
      keywords: 'plank dash launcher favourites',
      control: slot('dock'),
      visible: SUPPORTED.dock,
    },
    {
      path: 'shell.dockPosition',
      level: 'advanced',
      label: 'Dock position',
      control: EDGES,
      visible: ({ slots }) => slots.dock !== 'none',
    },
    {
      path: 'shell.dockSize',
      level: 'advanced',
      label: 'Dock icon size',
      control: { type: 'number', min: 24, max: 96, step: 4, unit: 'px' },
      visible: (context) => SUPPORTED.dockSize(context) && context.slots.dock !== 'none',
    },
    {
      path: 'shell.dockAutohide',
      level: 'advanced',
      label: 'Hide when not in use',
      control: { type: 'toggle' },
      visible: ({ slots }) => slots.dock !== 'none',
    },
  ]),
  ...group('shell', 'Pinned applications', [
    {
      path: 'shell.pinned',
      label: 'Pinned applications',
      keywords: 'favourites taskbar',
      control: {
        type: 'multi',
        options: ({ config }) => [
          { value: 'files', label: 'Files' },
          { value: 'browser', label: 'Web browser' },
          { value: 'terminal', label: 'Terminal' },
          { value: 'settings', label: 'Settings' },
          ...config.software.apps
            .filter((id) => !BROWSERS.includes(id))
            .map((id) => ({ value: id, label: findComponent(id, 'app')?.name ?? id })),
        ],
      },
      visible: SUPPORTED.pinned,
    },
  ]),
  ...group('shell', 'Parts', [
    {
      path: 'shell.launcher',
      label: 'Application launcher',
      keywords: 'rofi wofi fuzzel menu search',
      control: slot('launcher'),
      visible: tiling,
    },
    {
      path: 'shell.notifications',
      level: 'advanced',
      label: 'Notifications',
      keywords: 'dunst mako swaync',
      control: slot('notifications'),
      visible: tiling,
    },
    {
      path: 'shell.notificationPosition',
      level: 'advanced',
      label: 'Notification corner',
      control: options(
        ['top-left', 'Top left'],
        ['top-right', 'Top right'],
        ['bottom-left', 'Bottom left'],
        ['bottom-right', 'Bottom right'],
      ),
      visible: SUPPORTED.notificationCorner,
    },
    {
      path: 'shell.locker',
      level: 'advanced',
      label: 'Lock screen',
      keywords: 'hyprlock swaylock',
      control: slot('locker'),
      visible: tiling,
    },
    {
      path: 'shell.osd',
      level: 'advanced',
      label: 'Volume overlay',
      keywords: 'osd brightness',
      control: slot('osd'),
      visible: (context) => tiling(context) && context.primary.session === 'wayland',
    },
    {
      path: 'shell.clipboard',
      level: 'advanced',
      label: 'Clipboard history',
      control: slot('clipboard'),
      visible: hasDesktop,
    },
    {
      path: 'shell.screenshot',
      level: 'advanced',
      label: 'Screenshots',
      control: slot('screenshot'),
      visible: tiling,
    },
    {
      path: 'shell.wallpaperTool',
      label: 'Wallpaper program',
      level: 'advanced',
      control: slot('wallpaperTool'),
      visible: (context) => tiling(context) && context.primary.session === 'wayland',
    },
    {
      path: 'shell.widgets',
      level: 'advanced',
      label: 'Widgets and extras',
      keywords: 'conky cava night light',
      control: many('widget'),
      visible: hasDesktop,
    },
  ]),
  ...group('shell', 'Behaviour', [
    {
      path: 'shell.workspaces',
      label: 'Workspaces',
      control: { type: 'number', min: 1, max: 10 },
      visible: SUPPORTED.workspaces,
    },
    {
      path: 'shell.layout',
      label: 'Tiling layout',
      control: options(['dwindle', 'Spiral'], ['master', 'Main and stack'], ['scrolling', 'Scrolling']),
      visible: SUPPORTED.tilingLayout,
    },
    {
      path: 'shell.focusFollowsMouse',
      level: 'advanced',
      label: 'Focus follows the pointer',
      control: { type: 'toggle' },
      visible: tiling,
    },
    {
      path: 'shell.naturalScroll',
      level: 'advanced',
      label: 'Natural scrolling',
      keywords: 'touchpad',
      control: { type: 'toggle' },
      visible: SUPPORTED.naturalScroll,
    },
    {
      path: 'shell.keybindings',
      label: 'Keyboard shortcuts',
      keywords: 'hotkeys keybinds',
      control: { type: 'custom', view: 'keybindings' },
      visible: hasDesktop,
    },
    {
      path: 'shell.autostart',
      label: 'Start at login',
      level: 'advanced',
      keywords: 'autostart startup',
      control: { type: 'list', placeholder: 'Command' },
      visible: hasDesktop,
    },
  ]),

  ...group('system', 'Kernel', [
    {
      path: 'system.kernel',
      label: 'Kernel',
      keywords: 'linux zen lts hardened',
      control: components('kernel'),
    },
    {
      path: 'system.kernelParams',
      label: 'Kernel parameters',
      level: 'advanced',
      keywords: 'cmdline boot options',
      control: { type: 'list', placeholder: 'mitigations=auto' },
    },
    {
      path: 'system.modules',
      label: 'Load modules',
      level: 'advanced',
      control: { type: 'list', placeholder: 'v4l2loopback' },
    },
    {
      path: 'system.blockedModules',
      label: 'Block modules',
      level: 'advanced',
      keywords: 'blacklist',
      control: { type: 'list', placeholder: 'pcspkr' },
    },
    {
      path: 'system.sysctl',
      label: 'Kernel settings',
      level: 'advanced',
      keywords: 'sysctl swappiness',
      control: { type: 'map', keyLabel: 'vm.swappiness', valueLabel: '10' },
    },
  ]),
  ...group('system', 'Startup', [
    {
      path: 'system.bootloader',
      level: 'advanced',
      label: 'Bootloader',
      keywords: 'grub systemd-boot limine',
      control: components('bootloader'),
    },
    {
      path: 'system.displayManager',
      level: 'advanced',
      label: 'Login screen program',
      keywords: 'display manager sddm gdm lightdm greetd',
      control: slot('displayManager'),
      visible: hasDesktop,
    },
  ]),
  ...group('system', 'Storage', [
    {
      path: 'system.filesystem',
      label: 'File system',
      keywords: 'btrfs ext4 xfs',
      control: components('filesystem'),
    },
    {
      path: 'system.encryption',
      label: 'Encrypt the disk',
      keywords: 'luks security passphrase',
      help: 'Asks for a passphrase each time the computer starts.',
      control: { type: 'toggle' },
    },
    {
      path: 'system.swap',
      level: 'advanced',
      label: 'Swap',
      keywords: 'memory zram hibernate',
      control: options(['zram', 'Compressed memory'], ['file', 'File on disk'], ['none', 'None']),
    },
    {
      path: 'system.swapSize',
      level: 'advanced',
      label: 'Swap size',
      control: { type: 'number', min: 1, max: 64, unit: 'GB' },
      visible: ({ config }) => config.system.swap !== 'none',
    },
    {
      path: 'system.snapshots',
      label: 'Snapshots before updates',
      keywords: 'rollback snapper btrfs',
      help: 'The last five can be brought back with system-snapshot.',
      control: { type: 'toggle' },
      visible: canTakeSnapshots,
    },
  ]),
  ...group('system', 'Hardware', [
    {
      path: 'system.gpu',
      label: 'Graphics drivers',
      keywords: 'nvidia amd intel gpu',
      control: many('gpu'),
      visible: hasDesktop,
    },
    {
      path: 'system.audio',
      level: 'advanced',
      label: 'Audio',
      keywords: 'sound pipewire pulseaudio jack',
      control: components('audio'),
      visible: hasDesktop,
    },
    {
      path: 'system.firmware',
      label: 'Hardware firmware',
      help: 'Needed by most Wi-Fi cards and AMD graphics. About 1 GB.',
      control: { type: 'toggle' },
      visible: ({ distro }) => !requiresFirmware(distro.id),
    },
    {
      path: 'system.microcode',
      label: 'Processor updates',
      level: 'advanced',
      keywords: 'microcode intel amd',
      control: { type: 'toggle' },
    },
    { path: 'system.bluetooth', label: 'Bluetooth', control: { type: 'toggle' } },
    { path: 'system.printing', label: 'Printing', keywords: 'cups printer', control: { type: 'toggle' } },
    {
      path: 'system.power',
      level: 'advanced',
      label: 'Power management',
      keywords: 'battery tlp laptop',
      control: components('power', [NONE]),
    },
  ]),
  ...group('system', 'Network and security', [
    {
      path: 'system.network',
      level: 'advanced',
      label: 'Network',
      keywords: 'wifi networkmanager iwd',
      control: components('network'),
    },
    {
      path: 'system.dns',
      label: 'DNS',
      level: 'advanced',
      control: options(['automatic', 'From network'], ['cloudflare', 'Cloudflare'], ['quad9', 'Quad9']),
    },
    {
      path: 'system.firewall',
      level: 'advanced',
      label: 'Firewall',
      control: components('firewall', [
        { value: 'auto', label: 'Automatic', summary: "The base distribution's usual firewall" },
        NONE,
      ]),
    },
    {
      path: 'system.security',
      label: 'Access control',
      level: 'advanced',
      keywords: 'apparmor selinux',
      control: components('security', [
        { value: 'auto', label: 'Automatic', summary: "The base distribution's usual choice" },
        NONE,
      ]),
    },
  ]),
  ...group('system', 'Services', [
    {
      path: 'system.enableServices',
      label: 'Start these services',
      level: 'advanced',
      keywords: 'systemd openrc units enable',
      control: { type: 'list', placeholder: 'sshd' },
    },
    {
      path: 'system.disableServices',
      label: 'Do not start these services',
      level: 'advanced',
      keywords: 'systemd openrc mask',
      control: { type: 'list', placeholder: 'cups' },
    },
  ]),

  ...group('software', 'Applications', [
    {
      path: 'software.apps',
      label: 'Applications',
      keywords: 'programs browser office games media',
      control: { type: 'custom', view: 'apps' },
      visible: hasDesktop,
    },
  ]),
  ...group('software', 'Sources', [
    {
      path: 'software.store',
      label: 'Software centre',
      keywords: 'app store discover',
      control: slot('store'),
      visible: hasDesktop,
    },
    {
      path: 'software.flathub',
      label: 'Flathub',
      keywords: 'flatpak',
      help: 'Adds the Flathub application catalogue.',
      control: { type: 'toggle' },
      visible: hasDesktop,
    },

    {
      path: 'software.codecs',
      level: 'advanced',
      label: 'Media codecs',
      keywords: 'mp3 h264 video',
      control: { type: 'toggle' },
      visible: hasDesktop,
    },
    {
      path: 'software.communityHelper',
      label: 'AUR helper',
      keywords: 'paru yay',
      control: components('helper', [NONE]),
      visible: ({ distro }) => distro.id === 'arch',
    },
    {
      path: 'software.autoUpdates',
      label: 'Automatic updates',
      help: 'Once a day, in the background.',
      control: { type: 'choice', options: updateOptions },
      visible: canUpdateItself,
    },
  ]),
  ...group('software', 'Packages', [
    {
      path: 'software.packages',
      label: 'More packages',
      level: 'advanced',
      help: 'Exact names from the package manager. Prefix with aur: or copr:owner/project: for community sources.',
      control: { type: 'list', placeholder: 'htop' },
    },
    {
      path: 'software.flatpaks',
      label: 'More Flatpaks',
      level: 'advanced',
      control: { type: 'list', placeholder: 'org.gnome.Calculator' },
      visible: hasDesktop,
    },
    {
      path: 'software.remove',
      label: 'Leave out',
      level: 'advanced',
      keywords: 'remove uninstall debloat',
      control: { type: 'list', placeholder: 'gnome-tour' },
      visible: notNixos,
    },
    {
      path: 'software.repos',
      label: 'Extra repositories',
      level: 'advanced',
      control: { type: 'custom', view: 'repos' },
      visible: notNixos,
    },
  ]),

  ...group('development', 'Languages', [
    {
      path: 'development.toolchains',
      label: 'Languages',
      keywords: 'programming python rust node go java c',
      control: many('toolchain'),
    },
  ]),
  ...group('development', 'Tools', [
    {
      path: 'development.tools',
      label: 'Tools',
      keywords: 'git editor database vscode',
      control: many('tool'),
    },
    {
      path: 'development.containers',
      label: 'Containers',
      keywords: 'docker podman distrobox',
      control: many('container'),
    },
  ]),

  ...group('terminal', 'Terminal', [
    {
      path: 'terminal.emulator',
      label: 'Terminal',
      keywords: 'kitty ghostty foot alacritty',
      control: slot('terminal', { optional: false }),
      visible: hasDesktop,
    },
    { path: 'terminal.shell', label: 'Shell', keywords: 'bash zsh fish', control: components('shell') },
    {
      path: 'terminal.prompt',
      label: 'Prompt',
      keywords: 'starship',
      control: components('prompt', [{ value: 'none', label: 'Standard' }]),
    },
    {
      path: 'terminal.editor',
      level: 'advanced',
      label: 'Text editor',
      keywords: 'vim nano neovim helix',
      control: components('editor'),
    },
    {
      path: 'terminal.fetch',
      label: 'System summary',
      keywords: 'fastfetch neofetch',
      control: components('fetch', [NONE]),
    },
    {
      path: 'terminal.replacements',
      level: 'advanced',
      label: 'Modern commands',
      keywords: 'eza bat ripgrep',
      control: many('replacement'),
    },
  ]),
  ...group('terminal', 'Your commands', [
    {
      path: 'terminal.commands',
      label: 'Commands',
      help: 'Each becomes a program anyone on the system can run.',
      keywords: 'scripts custom command',
      control: { type: 'custom', view: 'commands' },
    },
    {
      path: 'terminal.aliases',
      level: 'advanced',
      label: 'Shortcuts',
      keywords: 'alias',
      control: { type: 'map', keyLabel: 'll', valueLabel: 'ls -lah' },
    },
    {
      path: 'terminal.env',
      label: 'Environment variables',
      level: 'advanced',
      control: { type: 'map', keyLabel: 'EDITOR', valueLabel: 'nano' },
    },
    {
      path: 'terminal.motd',
      label: 'Welcome text',
      level: 'advanced',
      keywords: 'motd message',
      control: { type: 'text', multiline: true, placeholder: 'None' },
    },
  ]),

  ...group('users', 'Live session', [
    { path: 'users.live', level: 'advanced', label: 'Live user', control: { type: 'text', mono: true } },
    {
      path: 'users.autologin',
      label: 'Log in automatically',
      help: 'In the live session only.',
      control: { type: 'toggle' },
      visible: signsInByItself,
    },
  ]),
  ...group('users', 'Installed system', [
    {
      path: 'users.sudo',
      label: 'Administrator commands',
      keywords: 'sudo password',
      control: options(['password', 'Ask for password'], ['nopasswd', 'Never ask']),
    },
    {
      path: 'users.groups',
      label: 'Groups for new users',
      level: 'advanced',
      control: { type: 'list', placeholder: 'docker' },
    },
    { path: 'users.rootLogin', label: 'Allow root login', level: 'advanced', control: { type: 'toggle' } },
  ]),

  ...group('image', 'Image', [
    {
      path: 'image.live',
      label: 'Live session',
      help: 'Try the system from the USB stick without installing.',
      keywords: 'usb iso',
      control: { type: 'toggle' },
      visible: notNixos,
    },
    {
      path: 'installer.mode',
      label: 'Installer',
      keywords: 'install setup kickstart preseed',
      control: options(
        ['graphical', 'Graphical', 'Asks for disk, user and password'],
        ['text', 'Text', 'The same questions on a console'],
        ['unattended', 'Unattended', 'Erases one disk and installs without asking'],
        ['none', 'None', 'Live session only'],
      ),
    },
    {
      path: 'installer.disk',
      label: 'Disk to erase',
      control: { type: 'text', placeholder: '/dev/sda', mono: true },
      visible: ({ config }) => config.installer.mode === 'unattended',
    },
    {
      path: 'installer.user',
      label: 'User to create',
      control: { type: 'text', mono: true },
      visible: ({ config }) => config.installer.mode === 'unattended',
    },
    {
      path: 'installer.passwordHash',
      label: 'Password',
      help: 'Stored only as a salted hash.',
      control: { type: 'custom', view: 'password' },
      visible: ({ config }) => config.installer.mode === 'unattended',
    },
  ]),
  ...group('image', 'File', [
    {
      path: 'image.compression',
      level: 'advanced',
      label: 'Compression',
      keywords: 'squashfs zstd xz size',
      control: options(
        ['zstd', 'Zstandard', 'Fast start, small file'],
        ['xz', 'XZ', 'Smallest file, slow to build'],
        ['lz4', 'LZ4', 'Largest file, fastest start'],
        ['gzip', 'Gzip', 'Widest support'],
      ),
    },
    {
      path: 'image.level',
      label: 'Compression level',
      level: 'advanced',
      control: { type: 'number', min: 1, max: 22 },
      visible: ({ config }) => config.image.compression === 'zstd',
    },
    { path: 'image.uefi', label: 'Start on UEFI', control: { type: 'toggle' }, level: 'advanced' },
    { path: 'image.bios', label: 'Start on BIOS', control: { type: 'toggle' }, level: 'advanced' },
    {
      path: 'image.label',
      label: 'Disk label',
      level: 'advanced',
      control: { type: 'text', mono: true, placeholder: 'From the name' },
    },
    {
      path: 'image.reproducible',
      label: 'Reproducible build',
      level: 'advanced',
      help: 'The same configuration and packages give the same file.',
      control: { type: 'toggle' },
      visible: notNixos,
    },
    {
      path: 'image.checksum',
      label: 'Checksum',
      level: 'advanced',
      control: options(['sha256', 'SHA-256'], ['sha512', 'SHA-512']),
    },
  ]),

  ...group('advanced', 'Files', [
    {
      path: 'advanced.files',
      label: 'Files',
      help: 'Written last, so they replace anything generated at the same path.',
      keywords: 'config override custom file etc',
      control: { type: 'custom', view: 'files' },
    },
  ]),
  ...group('advanced', 'Scripts', [
    {
      path: 'advanced.scripts',
      label: 'Scripts',
      help: 'Run as root at the chosen moment.',
      keywords: 'hook command post install first boot',
      control: { type: 'custom', view: 'scripts' },
      visible: notNixos,
    },
  ]),
];

const count = (total: number, one: string, other: string) =>
  total ? `${total} ${total === 1 ? one : other}` : `No ${other}`;

export const MODULES: Module[] = [
  {
    id: 'base',
    label: 'Base',
    summary: ({ distro, release, config }) =>
      `${release.name.includes(distro.name) ? '' : `${distro.name} `}${release.name}${config.base.model === 'immutable' ? ', read-only' : ''}`,
  },
  {
    id: 'identity',
    label: 'Name and region',
    summary: ({ config }) => `${config.identity.name} ${config.identity.version}`,
  },
  { id: 'desktop', label: 'Desktop', summary: ({ desktops }) => desktops.map(({ name }) => name).join(', ') },
  {
    id: 'studio',
    label: 'Visual studio',
    summary: ({ config }) =>
      `${config.look.palette.name}, ${config.look.scheme === 'auto' ? 'dark and light' : config.look.scheme}`,
  },
  { id: 'shell', label: 'Desktop parts', summary: (context) => shellSummary(context) },
  {
    id: 'system',
    label: 'System',
    summary: ({ config }) =>
      `${findComponent(config.system.kernel, 'kernel')?.name ?? config.system.kernel} kernel, ${findComponent(config.system.filesystem, 'filesystem')?.name}`,
  },
  {
    id: 'software',
    label: 'Software',
    summary: ({ config }) => count(config.software.apps.length, 'application', 'applications'),
  },
  {
    id: 'development',
    label: 'Development',
    summary: ({ config }) =>
      count(
        config.development.toolchains.length +
          config.development.tools.length +
          config.development.containers.length,
        'tool',
        'tools',
      ),
  },
  {
    id: 'terminal',
    label: 'Terminal',
    summary: ({ config }) =>
      [
        findComponent(config.terminal.shell, 'shell')?.name,
        config.terminal.commands.length && count(config.terminal.commands.length, 'command', 'commands'),
      ]
        .filter(Boolean)
        .join(', '),
  },
  { id: 'users', label: 'Users', summary: ({ config }) => `Live user "${config.users.live}"` },
  {
    id: 'image',
    label: 'Image and installer',
    summary: ({ config }) =>
      `${{ graphical: 'Graphical', text: 'Text', unattended: 'Unattended', none: 'No' }[config.installer.mode]} installer`,
  },
  {
    id: 'advanced',
    label: 'Files and scripts',
    summary: ({ config }) =>
      count(config.advanced.files.length + config.advanced.scripts.length, 'item', 'items'),
  },
];

function shellSummary(context: Context): string {
  if (!hasDesktop(context)) return 'None';
  const suite = findComponent(context.config.shell.suite, 'suite');
  if (suite) return suite.name;
  const parts = (['bar', 'dock', 'launcher'] as const)
    .map((name) => findComponent(context.slots[name], name)?.name)
    .filter(Boolean);
  return parts.length ? parts.join(', ') : `Built into ${context.primary.name}`;
}

export const fieldByPath = (path: Path): Field | undefined => FIELDS.find((field) => field.path === path);
/** An option is worth showing when it applies here and there is something to choose between. */
export function isVisible({ control, visible }: Field, context: Context): boolean {
  if (visible && !visible(context)) return false;
  return control.type !== 'choice' || control.options(context).filter(({ disabled }) => !disabled).length > 1;
}

/** Field that owns an issue path such as `look.palette.dark.accent`. */
export const fieldForPath = (path: Path): Field | undefined =>
  FIELDS.filter((field) => path === field.path || path.startsWith(`${field.path}.`)).sort(
    (a, b) => b.path.length - a.path.length,
  )[0];
