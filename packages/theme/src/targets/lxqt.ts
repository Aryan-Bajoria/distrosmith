import { file, ini } from '@distrosmith/core';
import { actionCommand, isWindowAction } from '../actions.ts';
import { mix, rgba } from '../color.ts';
import {
  i3lockCommand,
  cursorThemeName,
  iconThemeName,
  qtFont,
  type Target,
  type Variant,
} from '../variant.ts';
import { pinnedFiles } from './desktops.ts';
import { bindingsOf } from './nativeKeys.ts';
import { openboxKeys, openboxTheme } from './sessions.ts';

const titleCase = (word: string): string => word[0]!.toUpperCase() + word.slice(1);
const corner = ({ look }: Variant): number => Math.round(look.radius * 0.6);

/** Rules every LXQt program shares: menus, lists, text boxes and buttons. */
const common = (variant: Variant): string => {
  const { palette: p } = variant;
  return `QToolTip, QMenu { background: ${p.raised}; color: ${p.text}; border: 1px solid ${p.border}; padding: 3px; }
QMenu::item { padding: 6px 28px 6px 24px; border-radius: ${corner(variant)}px; background: transparent; color: ${p.text}; }
QMenu::item:selected { background: ${p.accent}; color: ${p.accentText}; }
QMenu::item:disabled { color: ${p.muted}; }
QMenu::separator { background: ${p.border}; height: 1px; margin: 4px; }
QLineEdit { background: ${p.background}; color: ${p.text}; border: 1px solid ${p.border}; border-radius: ${corner(variant)}px; padding: 6px; selection-background-color: ${p.accent}; selection-color: ${p.accentText}; }
QLineEdit:focus { border-color: ${p.accent}; }
QListView, QTreeView, ActionView { background: transparent; color: ${p.text}; border: none; outline: none; }
QListView::item, QTreeView::item, ActionView::item { color: ${p.text}; padding: 5px; border-radius: ${corner(variant)}px; }
QListView::item:hover, ActionView::item:hover { background: ${p.raised}; }
QListView::item:selected, ActionView::item:selected { background: ${p.accent}; color: ${p.accentText}; }
QPushButton { background: ${p.raised}; color: ${p.text}; border: 1px solid ${p.border}; border-radius: ${corner(variant)}px; padding: 6px 14px; }
QPushButton:hover { border-color: ${p.accent}; }
QScrollBar { background: transparent; border: none; width: 10px; height: 10px; }
QScrollBar::handle { background: ${p.border}; border-radius: 4px; min-height: 32px; min-width: 32px; margin: 1px; }
QScrollBar::add-line, QScrollBar::sub-line { width: 0; height: 0; }
`;
};

const panelStyle = (variant: Variant): string => {
  const {
    palette: p,
    look,
    context: {
      config: { shell },
    },
  } = variant;
  const icon = Math.max(16, Math.min(28, shell.barHeight - 12));
  const popup = `background: ${p.surface}; color: ${p.text}; border: 1px solid ${p.border}; border-radius: ${corner(variant)}px;`;
  return `${common(variant)}LXQtPanel #BackgroundWidget { background: ${rgba(p.background, look.panelOpacity)}; }
Plugin, LXQtPanelPlugin { padding: 0; qproperty-moveMarkerColor: ${p.accent}; }
Plugin > QWidget, #Clock QLabel, #WorldClockContent { color: ${p.text}; background: transparent; }
Plugin QToolButton, LXQtPanelPlugin > QToolButton { margin: 2px; padding: 2px 6px; border: none; border-radius: ${corner(variant)}px; background: transparent; color: ${p.text}; qproperty-iconSize: ${icon}px; }
Plugin QToolButton:hover, LXQtPanelPlugin > QToolButton:hover { background: ${p.raised}; }
#DesktopSwitch QToolButton { color: ${p.muted}; }
#DesktopSwitch QToolButton:on { background: ${p.accent}; color: ${p.accentText}; }
#TaskBar QToolButton { text-align: left; }
#TaskBar QToolButton:on { background: ${p.raised}; border-bottom: 2px solid ${p.accent}; }
#TaskBar QToolButton[urgent="true"], #DesktopSwitch QToolButton[urgent="true"] { background: ${p.red}; color: ${p.background}; }
#MainMenu, #FancyMenu { qproperty-icon: url(mainmenu.svg); }
LXQtFancyMenuWindow, VolumePopup, #Backlight > SliderDialog, #LXQtMountPopup, #TaskBar LXQtGroupPopup { ${popup} padding: 4px; }
#WorldClockContent, #Clock QLabel { padding: 0 10px 0 4px; }
#FancyMenu QLabel, #LXQtMountPopup QLabel { color: ${p.text}; }
#FancyMenu QToolButton { border: none; background: transparent; padding: 6px; }
#FancyMenu QToolButton:hover, #FancyMenu QToolButton:focus { background: ${p.raised}; }
QSlider::groove:vertical { background: ${p.raised}; width: 6px; border-radius: 3px; }
QSlider::add-page:vertical { background: ${p.accent}; border-radius: 3px; }
QSlider::handle:vertical { background: ${p.accent}; height: 14px; margin: 0 -5px; border-radius: 7px; }
QCalendarWidget QWidget { background: ${p.surface}; color: ${p.text}; alternate-background-color: ${p.raised}; }
QCalendarWidget QAbstractItemView:enabled { selection-background-color: ${p.accent}; selection-color: ${p.accentText}; }
QCalendarWidget QAbstractItemView:disabled { color: ${p.muted}; }
`;
};

const menuMark = ({ palette: p }: Variant): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="${p.accent}">${[4, 14].flatMap((x) => [4, 14].map((y) => `<rect x="${x}" y="${y}" width="6" height="6" rx="1.5"/>`)).join('')}</g></svg>\n`;

const panel = (variant: Variant): string => {
  const {
    config: { shell },
  } = variant.context;
  const plugins = [
    'fancymenu',
    'desktopswitch',
    'quicklaunch',
    'taskbar',
    'statusnotifier',
    'tray',
    'mount',
    'volume',
    'worldclock',
  ];
  const pinned = pinnedFiles(variant);
  const atStart = new Set(['fancymenu', 'desktopswitch', 'quicklaunch', 'taskbar']);
  return ini({
    General: { __userfile__: true, panels: 'panel1' },
    panel1: {
      plugins: plugins.join(', '),
      position: titleCase(shell.barPosition),
      desktop: 0,
      panelSize: shell.barHeight,
      iconSize: Math.max(16, shell.barHeight - 14),
    },
    ...Object.fromEntries(
      plugins.map((type) => [type, { type, alignment: atStart.has(type) ? 'Left' : 'Right' }]),
    ),
    taskbar: {
      type: 'taskbar',
      alignment: 'Left',
      buttonWidth: 220,
      closeOnMiddleClick: true,
      groupingEnabled: false,
    },
    ...(pinned.length
      ? {
          quicklaunch: {
            type: 'quicklaunch',
            alignment: 'Left',
            ...Object.fromEntries(
              pinned.map((name, i) => [`apps\\${i + 1}\\desktop`, `/usr/share/applications/${name}`]),
            ),
            'apps\\size': pinned.length,
          },
        }
      : {}),
  });
};

const PANEL = 'path=/panel';
/** Asks the panel itself: the shortcut service can miss the menu, which registers while the service still starts. */
const OPEN_MENU =
  'Exec=dbus-send, --type=method_call, --dest=org.kde.StatusNotifierWatcher, /global_key_shortcuts/panel/fancymenu/show_hide, org.lxqt.global_key_shortcuts.client.activated';
const DEFAULT_SHORTCUTS: Record<string, string> = {
  'Alt+F2': 'path=/runner/show_hide_dialog',
  Print: 'Exec=screengrab, -f',
  XF86AudioLowerVolume: `${PANEL}/volume/down`,
  XF86AudioMute: `${PANEL}/volume/mute`,
  XF86AudioRaiseVolume: `${PANEL}/volume/up`,
  XF86Display: 'Exec=lxqt-config-monitor',
  XF86Eject: `${PANEL}/mount/eject`,
  XF86MonBrightnessDown: 'Exec=lxqt-config-brightness, -d',
  XF86MonBrightnessUp: 'Exec=lxqt-config-brightness, -i',
  XF86PowerOff: 'path=/powermanager/keypoweroff',
  XF86Sleep: 'path=/powermanager/keyhibernate',
  XF86Suspend: 'path=/powermanager/keysuspend',
  ...Object.fromEntries(
    [1, 2, 3, 4].map((number) => [`Control+F${number}`, `${PANEL}/desktopswitch/desktop_${number}`]),
  ),
};

/** LXQt reads one list, its own or the user's, so its usual shortcuts are repeated here. */
function shortcuts(variant: Variant): string {
  const modifier: Record<string, string> = { SUPER: 'Meta', ALT: 'Alt', SHIFT: 'Shift', CTRL: 'Control' };
  const builtin: Record<string, string> = {
    launcher: OPEN_MENU,
    lock: 'Exec=lxqt-leave, --lockscreen',
    screenshot: 'Exec=screengrab, --region',
    exit: 'Exec=lxqt-leave, --logout',
  };
  const command = (action: string) =>
    `Exec=sh, -c, "${actionCommand(action, variant).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
  const chosen = bindingsOf(variant)
    .filter(({ action }) => action === 'exit' || !isWindowAction(action))
    .map(({ modifiers, key, action }) => [
      [...modifiers.map((name) => modifier[name] ?? name), key.length === 1 ? key.toUpperCase() : key].join(
        '+',
      ),
      builtin[action] ?? command(action),
    ]);
  return Object.entries({ ...DEFAULT_SHORTCUTS, ...Object.fromEntries(chosen) })
    .map(
      ([keys, target], i) =>
        `[${keys.replaceAll('+', '%2B')}.${i + 1}]\nComment=${keys}\nEnabled=true\n${target}\n`,
    )
    .join('\n');
}

const OPENBOX_ACTIONS: Record<string, string> = {
  close: 'Close',
  fullscreen: 'ToggleFullscreen',
  float: 'ToggleMaximize',
};

/** Shortcuts for windows belong to Openbox. */
const windowShortcuts = (variant: Variant): string =>
  bindingsOf(variant)
    .filter(({ action }) => OPENBOX_ACTIONS[action])
    .map(
      (binding) =>
        `  <keybind key="${openboxKeys(binding)}"><action name="${OPENBOX_ACTIONS[binding.action]}"/></keybind>\n`,
    )
    .join('');

export const lxqt: Target = (variant) => {
  const { id, look, fonts, palette: p, wallpaper, context } = variant;
  if (!context.desktops.some((desktop) => desktop.id === 'lxqt')) return {};
  const { fileManager } = look;
  const font = `"${qtFont(fonts.ui, fonts.size)}"`;
  const theme = `/usr/share/lxqt/themes/${id}`;
  const alternate = mix(p.surface, p.raised, 0.4);
  return {
    files: [
      file(`${theme}/lxqt-panel.qss`, panelStyle(variant)),
      file(`${theme}/mainmenu.svg`, menuMark(variant)),
      file(
        `${theme}/lxqt-runner.qss`,
        `${common(variant)}QDialog, #panel { background: ${p.surface}; color: ${p.text}; border: 1px solid ${p.border}; }\n`,
      ),
      file(
        `${theme}/lxqt-notificationd.qss`,
        `${common(variant)}#NotificationArea { background: transparent; }\nNotification { background: ${p.surface}; color: ${p.text}; border: 1px solid ${p.border}; border-radius: ${look.radius}px; }\nNotification QLabel { color: ${p.text}; }\n`,
      ),
      file('/usr/share/distrosmith/openbox-shortcuts.xml', windowShortcuts(variant)),
    ],
    home: [
      file(
        '.config/lxqt/lxqt.conf',
        ini({
          General: {
            __userfile__: true,
            theme: id,
            icon_theme: iconThemeName(variant),
            single_click_activate: fileManager.singleClick,
            palette_override: true,
          },
          Palette: {
            window_color: p.background,
            window_text_color: p.text,
            base_color: p.surface,
            alternate_base_color: alternate,
            text_color: p.text,
            button_color: p.raised,
            button_text_color: p.text,
            highlight_color: p.accent,
            highlighted_text_color: p.accentText,
            link_color: p.blue,
            link_visited_color: p.magenta,
            tooltip_base_color: p.raised,
            tooltip_text_color: p.text,
          },
          Qt: {
            font,
            fixedFont: `"${qtFont(fonts.mono, fonts.size)}"`,
            style: look.qtTheme === 'kvantum' ? 'kvantum' : 'Fusion',
          },
          Screensaver: { lock_command: i3lockCommand(variant) },
        }),
      ),
      file('.config/lxqt/panel.conf', panel(variant)),
      file('.config/lxqt/globalkeyshortcuts.conf', shortcuts(variant)),
      file(
        '.config/lxqt/session.conf',
        ini({
          General: {
            __userfile__: true,
            window_manager: 'openbox',
            lock_screen_before_power_actions: true,
          },
          Mouse: { cursor_theme: cursorThemeName(variant), cursor_size: look.cursorSize },
        }),
      ),
      file(
        '.config/lxqt/notifications.conf',
        ini({ General: { __userfile__: true, placement: context.config.shell.notificationPosition } }),
      ),
      file(
        '.config/pcmanfm-qt/lxqt/settings.conf',
        ini({
          System: { IconThemeName: iconThemeName(variant), FallbackIconThemeName: 'hicolor' },
          Behavior: { SingleClick: fileManager.singleClick },
          Desktop: {
            Wallpaper: wallpaper,
            WallpaperMode: 'zoom',
            BgColor: p.background,
            FgColor: p.text,
            ShadowColor: p.background,
            Font: font,
          },
          FolderView: {
            Mode: fileManager.view === 'list' ? 'detailed' : 'icon',
            ShowHidden: fileManager.hidden,
            BigIconSize: { small: 32, medium: 48, large: 96 }[fileManager.iconSize],
          },
        }),
      ),
      // Openbox looks here first, so each profile brings its own window frames under one name.
      file('.themes/Distrosmith/openbox-3/themerc', openboxTheme(variant)),
    ],
  };
};
