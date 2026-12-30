import { file } from '@distrosmith/core';
import { quoted, type Target, type Variant } from '../variant.ts';
import { pinnedFiles } from './desktops.ts';
import { customKeys, nativeKeys } from './nativeKeys.ts';
import { openboxTheme } from './sessions.ts';

const APPLETS = [
  ['Budgie Menu', 'budgiemenuapplet', 'start'],
  ['Icon Task List', 'icontasklistapplet', 'start'],
  ['System Tray', 'trayapplet', 'end'],
  ['Notifications', 'notificationsapplet', 'end'],
  ['Status Indicator', 'statusapplet', 'end'],
  ['Clock', 'clockapplet', 'end'],
  ['Raven Trigger', 'raventriggerapplet', 'end'],
] as const;

const PANEL = 'com/solus-project/budgie-panel';
const list = (values: string[]) => `[${values.map(quoted).join(', ')}]`;

/** Ordinary settings, because NixOS builds of Budgie look for a panel layout only in Budgie's own folder. */
function panel(variant: Variant): Record<string, string> {
  const { shell } = variant.context.config;
  const applets = APPLETS.map(([name, module, side], i) => ({
    id: module.replace('applet', ''),
    name,
    module,
    side,
    position: APPLETS.slice(0, i).filter(([, , other]) => other === side).length,
  }));
  return {
    [`${PANEL}/panels`]: list(['bar']),
    // Without this Budgie takes the panel for one made by an older release and adds to it.
    [`${PANEL}/migration-level`]: '1',
    [`${PANEL}/panels/{bar}/location`]: quoted(shell.barPosition),
    [`${PANEL}/panels/{bar}/size`]: String(shell.barHeight),
    [`${PANEL}/panels/{bar}/dock-mode`]: String(shell.barFloating),
    [`${PANEL}/panels/{bar}/applets`]: list(applets.map(({ id }) => id)),
    ...Object.fromEntries(
      applets.flatMap(({ id, name, module, side, position }) => [
        [`${PANEL}/applets/{${id}}/name`, quoted(name)],
        [`${PANEL}/applets/{${id}}/module`, quoted(`${module}.so`)],
        [`${PANEL}/applets/{${id}}/alignment`, quoted(side)],
        [`${PANEL}/applets/{${id}}/position`, String(position)],
      ]),
    ),
    [`${PANEL}/instance/icon-tasklist/{icontasklist}/pinned-launchers`]: list(pinnedFiles(variant)),
  };
}

export const budgie: Target = (variant) => {
  const { id, look, context } = variant;
  if (!context.desktops.some((desktop) => desktop.id === 'budgie')) return {};
  const { shell } = context.config;
  return {
    files: [
      // Budgie hands the name of the GTK theme to its window manager, which looks for frames beside it.
      ...(look.gtkTheme === 'generated'
        ? [file(`/usr/share/themes/${id}/openbox-3/themerc`, openboxTheme(variant))]
        : []),
    ],
    dconf: {
      ...panel(variant),
      [`${PANEL}/builtin-theme`]: 'false',
      [`${PANEL}/notification-position`]: quoted(
        `BUDGIE_NOTIFICATION_POSITION_${shell.notificationPosition.toUpperCase().replace('-', '_')}`,
      ),
      'org/gnome/desktop/peripherals/touchpad/natural-scroll': String(shell.naturalScroll),
      'org/gnome/desktop/wm/preferences/num-workspaces': String(shell.workspaces),
      ...nativeKeys(variant, 'budgie'),
      ...customKeys(
        variant,
        'budgie',
        'org/buddiesofbudgie/settings-daemon/plugins/media-keys',
        'custom-keybindings',
        (path) => `/${path}/`,
        quoted,
      ),
    },
  };
};
