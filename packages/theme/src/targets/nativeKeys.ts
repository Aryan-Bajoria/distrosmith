import { actionCommand, isWindowAction, NO_COMMAND, parseBinding, type Binding } from '../actions.ts';
import { quoted, type Variant } from '../variant.ts';

interface NativeKeys {
  /** The setting that carries out an action. Other actions become shortcuts that run a command. */
  settings: Record<string, string>;
  /** The keys that settings start with. A chosen shortcut takes its keys away from them. */
  usual: Record<string, string[]>;
  /** Commands that differ from what a desktop without parts of its own would run. */
  commands?: Record<string, string>;
  /** MATE keeps one shortcut for each setting instead of a list, and does not know the name Super. */
  single?: boolean;
}

const wm = 'org/gnome/desktop/wm/keybindings';
const gnomeShell = 'org/gnome/shell/keybindings';
const cinnamon = 'org/cinnamon/desktop/keybindings';
const marco = 'org/mate/marco';

const WINDOW_KEYS = { close: ['<Alt>F4'], 'toggle-fullscreen': [], 'toggle-maximized': ['<Alt>F10'] };
const at = (base: string, keys: Record<string, string[]>) =>
  Object.fromEntries(Object.entries(keys).map(([key, value]) => [`${base}/${key}`, value]));
const windowSettings = (base: string) => ({
  close: `${base}/close`,
  fullscreen: `${base}/toggle-fullscreen`,
  float: `${base}/toggle-maximized`,
});

/** GNOME's settings daemon and Budgie's copy of it. */
const daemon = (base: string) => ({
  settings: { lock: `${base}/screensaver`, exit: `${base}/logout` },
  usual: at(base, { screensaver: ['<Super>l'], logout: ['<Control><Alt>Delete'] }),
});
const gnomeDaemon = daemon('org/gnome/settings-daemon/plugins/media-keys');
const budgieDaemon = daemon('org/buddiesofbudgie/settings-daemon/plugins/media-keys');

const NATIVE = {
  gnome: {
    settings: {
      ...windowSettings(wm),
      ...gnomeDaemon.settings,
      launcher: `${gnomeShell}/toggle-application-view`,
      screenshot: `${gnomeShell}/show-screenshot-ui`,
    },
    usual: {
      ...at(wm, {
        ...WINDOW_KEYS,
        'show-desktop': ['<Control><Alt>d', '<Super>d'],
        'switch-input-source': ['<Super>space', 'XF86Keyboard'],
      }),
      ...gnomeDaemon.usual,
      ...at(gnomeShell, {
        'toggle-application-view': ['<Super>a'],
        'show-screenshot-ui': ['Print'],
        'toggle-message-tray': ['<Super>v', '<Super>m'],
        'toggle-quick-settings': ['<Super>s'],
        'focus-active-notification': ['<Super>n'],
      }),
    },
  },
  budgie: {
    settings: {
      ...windowSettings(wm),
      ...budgieDaemon.settings,
      screenshot: 'com/solus-project/budgie-wm/take-region-screenshot',
    },
    usual: {
      ...at(wm, { ...WINDOW_KEYS, 'show-desktop': ['<Super>d'] }),
      ...budgieDaemon.usual,
      ...at('com/solus-project/budgie-wm', {
        'take-region-screenshot': ['<Control>Print'],
        'toggle-raven': ['<Super>a'],
        'toggle-notifications': ['<Super>n'],
        'clear-notifications': ['<Super>c'],
      }),
    },
    commands: {
      launcher:
        'dbus-send --type=method_call --dest=org.budgie_desktop.Panel /org/budgie_desktop/Panel org.budgie_desktop.Panel.ActivateAction int32:2',
    },
  },
  cinnamon: {
    settings: {
      ...windowSettings(`${cinnamon}/wm`),
      lock: `${cinnamon}/media-keys/screensaver`,
      exit: `${cinnamon}/media-keys/logout`,
      screenshot: `${cinnamon}/media-keys/area-screenshot`,
    },
    usual: {
      ...at(`${cinnamon}/wm`, { ...WINDOW_KEYS, 'show-desktop': ['<Super>d'] }),
      ...at(`${cinnamon}/media-keys`, {
        screensaver: ['<Control><Alt>l', 'XF86ScreenSaver'],
        logout: ['<Control><Alt>Delete'],
        'area-screenshot': ['<Shift>Print'],
        home: ['<Super>e', 'XF86Explorer'],
      }),
      ...at(cinnamon, { 'looking-glass-keybinding': ['<Super>l'], 'show-desklets': ['<Super>s'] }),
    },
  },
  mate: {
    single: true,
    settings: {
      ...windowSettings(`${marco}/window-keybindings`),
      launcher: `${marco}/global-keybindings/panel-main-menu`,
      lock: 'org/mate/settings-daemon/plugins/media-keys/screensaver',
      exit: 'org/mate/settings-daemon/plugins/media-keys/logout',
    },
    usual: {},
    commands: {
      // Started from MATE's shortcuts, Caja takes itself for part of the login and opens no window.
      files: 'env -u DESKTOP_AUTOSTART_ID caja',
      screenshot: 'mate-screenshot --area',
    },
  },
} satisfies Record<string, NativeKeys>;
export type NativeDesktop = keyof typeof NATIVE;

const MODIFIERS: Record<string, string> = {
  SUPER: '<Super>',
  ALT: '<Alt>',
  SHIFT: '<Shift>',
  CTRL: '<Control>',
};

export const gtkKeys = ({ modifiers, key }: Binding): string =>
  `${modifiers.map((modifier) => MODIFIERS[modifier] ?? '').join('')}${key.length === 1 ? key.toLowerCase() : key}`;

export const bindingsOf = (variant: Variant): Binding[] =>
  variant.context.config.shell.keybindings.map(parseBinding);

/** Whether a program was chosen for something the desktop could do itself. */
function isReplaced(action: string, { context: { slots } }: Variant): boolean {
  const program = { launcher: slots.launcher, screenshot: slots.screenshot }[action];
  return program !== undefined && !['builtin', 'none'].includes(program);
}

function split(variant: Variant, desktop: NativeDesktop) {
  const native: NativeKeys = NATIVE[desktop];
  const bindings = bindingsOf(variant).map((binding) => {
    const keys = gtkKeys(binding);
    return {
      action: binding.action,
      keys: native.single ? keys.replace('<Super>', '<Mod4>') : keys,
      setting: isReplaced(binding.action, variant) ? undefined : native.settings[binding.action],
    };
  });
  return { native, bindings };
}

/** The chosen shortcuts for things the desktop does itself, such as closing a window. */
export function nativeKeys(variant: Variant, desktop: NativeDesktop): Record<string, string> {
  const { native, bindings } = split(variant, desktop);
  const chosen = new Map<string, string[]>();
  for (const { setting, keys } of bindings) {
    if (setting) chosen.set(setting, [...(chosen.get(setting) ?? []), keys]);
  }
  if (native.single) {
    return Object.fromEntries([...chosen].map(([setting, [keys]]) => [setting, quoted(keys!)]));
  }
  const taken = new Set(bindings.map(({ keys }) => keys));
  const settings = new Set([...Object.keys(native.usual), ...chosen.keys()]);
  return Object.fromEntries(
    [...settings].flatMap((setting) => {
      const usual = native.usual[setting] ?? [];
      const kept = usual.filter((keys) => !taken.has(keys));
      const own = chosen.get(setting) ?? [];
      if (!own.length && kept.length === usual.length) return [];
      const keys = [...kept, ...own];
      return [[setting, keys.length ? `[${keys.map(quoted).join(', ')}]` : '@as []']];
    }),
  );
}

/** The other chosen shortcuts, each of which starts a program. */
export function customShortcuts(variant: Variant, desktop: NativeDesktop) {
  const { native, bindings } = split(variant, desktop);
  return bindings
    .filter(({ action, setting }) => !setting && !isWindowAction(action))
    .map(({ action, keys }) => ({
      name: action,
      command: (!isReplaced(action, variant) && native.commands?.[action]) || actionCommand(action, variant),
      binding: keys,
    }))
    .filter(({ command }) => command !== NO_COMMAND);
}

/** GNOME, Budgie and Cinnamon store shortcuts alike: a list of names, and a folder for each. */
export function customKeys(
  variant: Variant,
  desktop: NativeDesktop,
  base: string,
  list: string,
  listed: (path: string) => string,
  bound: (binding: string) => string,
): Record<string, string> {
  const custom = customShortcuts(variant, desktop);
  if (!custom.length) return {};
  const paths = custom.map((_, i) => `${base}/custom-keybindings/custom${i}`);
  return {
    [`${base}/${list}`]: `[${paths.map((path) => quoted(listed(path))).join(', ')}]`,
    ...Object.fromEntries(
      custom.flatMap(({ name, command, binding }, i) => [
        [`${paths[i]}/name`, quoted(name)],
        [`${paths[i]}/command`, quoted(command)],
        [`${paths[i]}/binding`, bound(binding)],
      ]),
    ),
  };
}
