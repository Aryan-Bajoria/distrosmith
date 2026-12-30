import { file, ini, slug, type OsFile } from '@distrosmith/core';
import { isWindowAction, parseBinding, actionCommand } from '../actions.ts';
import type { Variant } from '../variant.ts';

const MODIFIERS: Record<string, string> = { SUPER: 'Meta', ALT: 'Alt', SHIFT: 'Shift', CTRL: 'Ctrl' };

/** Shortcuts Plasma has a setting of its own for: the group, the key, its default and its name. */
const BUILT_IN: Record<string, [group: string, key: string, fallback: string, title: string]> = {
  lock: ['ksmserver', 'Lock Session', 'Meta+L\tScreensaver', 'Lock Session'],
  close: ['kwin', 'Window Close', 'Alt+F4', 'Close Window'],
  fullscreen: ['kwin', 'Window Fullscreen', 'none', 'Make Window Fullscreen'],
  float: ['kwin', 'Window Maximize', 'Meta+PgUp', 'Maximize Window'],
  exit: ['ksmserver', 'Log Out', 'Ctrl+Alt+Del', 'Show Logout Screen'],
};

/** Plasma's own shortcuts that would answer to the same keys. */
const IN_THE_WAY: Record<string, [group: string, key: string, title: string]> = {
  'Meta+D': ['kwin', 'Show Desktop', 'Peek at Desktop'],
  'Meta+Q': ['plasmashell', 'manage activities', 'Show Activity Switcher'],
  'Meta+B': ['org_kde_powerdevil', 'powerProfile', 'Switch Power Profile'],
};

const bindingsOf = (variant: Variant) =>
  variant.context.config.shell.keybindings.map(parseBinding).map((binding) => ({
    ...binding,
    keys: [...binding.modifiers.map((name) => MODIFIERS[name] ?? name), binding.key].join('+'),
  }));

/** The menu keeps its shortcut with its button in the panel. Super on its own opens it as well. */
export const menuKeys = (variant: Variant): string =>
  bindingsOf(variant).find(({ action }) => action === 'launcher')?.keys ?? 'Alt+F1';

export function plasmaShortcuts(variant: Variant): { files: OsFile[]; home: OsFile[] } {
  const bindings = bindingsOf(variant);
  const settings: Record<string, Record<string, string>> = {};
  const set = (group: string, key: string, value: string) => {
    settings[group] = { ...settings[group], [key]: value.replaceAll('\t', '\\t') };
  };
  for (const { keys } of bindings) {
    const [group, key, title] = IN_THE_WAY[keys] ?? [];
    if (group && key) set(group, key, `none,${keys},${title}`);
  }
  for (const { keys, action } of bindings) {
    const [group, key, fallback, title] = BUILT_IN[action] ?? [];
    if (!group || !key || !fallback) continue;
    const usual = fallback === 'none' ? [] : fallback.split('\t').filter((other) => other !== keys);
    set(group, key, `${[...usual, keys].join('\t')},${fallback},${title}`);
  }
  const programs = bindings.filter(
    ({ action }) => !BUILT_IN[action] && !isWindowAction(action) && action !== 'launcher',
  );
  return {
    home: [file('.config/kglobalshortcutsrc', ini(settings))],
    files: programs.map(({ keys, action }) =>
      file(
        `/usr/share/kglobalaccel/distrosmith-${slug(action)}.desktop`,
        ini({
          'Desktop Entry': {
            Type: 'Application',
            Name: action,
            Exec: action === 'screenshot' ? 'spectacle --region' : actionCommand(action, variant),
            'X-KDE-GlobalAccel-CommandShortcut': true,
            'X-KDE-Shortcuts': keys,
          },
        }),
      ),
    ),
  };
}
