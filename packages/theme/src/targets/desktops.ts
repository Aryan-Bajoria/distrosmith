import { BROWSERS, findComponent, packagesFor, type PackageMap } from '@distrosmith/catalog';
import { file, type OsFile } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { buttonLayout } from './gtk.ts';
import { bindingsOf, customKeys, gtkKeys, nativeKeys } from './nativeKeys.ts';
import { menuKeys, plasmaShortcuts } from './plasmaShortcuts.ts';
import { actionCommand } from '../actions.ts';
import {
  cursorThemeName,
  gtkThemeName,
  iconThemeName,
  quoted,
  soundThemeName,
  type Target,
  type Variant,
} from '../variant.ts';
import { channel, xfceColour, xfconf, type Property } from '../xfconf.ts';

const PANEL_POSITION = { top: 6, bottom: 12, left: 4, right: 8 };

/** Launcher names, without `.desktop`, where they differ from the id. Checked against each distribution's file list. */
const LAUNCHERS: Record<string, PackageMap> = {
  firefox: { '*': 'firefox', fedora: 'org.mozilla.firefox' },
  chromium: { '*': 'chromium', fedora: 'chromium-browser' },
  thunderbird: { '*': 'thunderbird', arch: 'org.mozilla.Thunderbird', fedora: 'net.thunderbird.Thunderbird' },
  qbittorrent: 'org.qbittorrent.qBittorrent',
  keepassxc: 'org.keepassxc.KeePassXC',
  libreoffice: 'libreoffice-startcenter',
  evince: 'org.gnome.Evince',
  krita: 'org.kde.krita',
  inkscape: 'org.inkscape.Inkscape',
  kdenlive: 'org.kde.kdenlive',
  obs: 'com.obsproject.Studio',
  lutris: 'net.lutris.Lutris',
  retroarch: 'com.libretro.RetroArch',
  baobab: 'org.gnome.baobab',
  'file-roller': 'org.gnome.FileRoller',
  timeshift: 'timeshift-gtk',
  syncthing: { '*': 'syncthing-ui', arch: null },
  alacritty: 'Alacritty',
  ghostty: 'com.mitchellh.ghostty',
  konsole: 'org.kde.konsole',
  'gnome-console': 'org.gnome.Console',
  'gnome-terminal': 'org.gnome.Terminal',
  'cosmic-term': 'com.system76.CosmicTerm',
};
const NO_LAUNCHER = ['gamemode', 'mangohud'];
const SETTINGS: Record<string, string> = {
  gnome: 'org.gnome.Settings',
  kde: 'systemsettings',
  xfce: 'xfce-settings-manager',
  cosmic: 'com.system76.CosmicSettings',
  cinnamon: 'cinnamon-settings',
  mate: 'matecc',
  budgie: 'budgie-control-center',
  lxqt: 'lxqt-config',
};

export function launcher(
  id: string,
  { config: { software }, distro, primary, slots }: Context,
): string | undefined {
  const named = (name: string) => packagesFor(LAUNCHERS[name] ?? name, distro.id)?.[0];
  if (id === 'files') return primary.files || 'thunar';
  if (id === 'terminal') return named(slots.terminal);
  if (id === 'settings') return SETTINGS[primary.id];
  const app =
    id === 'browser'
      ? BROWSERS.find((browser) => software.apps.includes(browser))
      : software.apps.find((chosen) => chosen === id);
  if (!app || NO_LAUNCHER.includes(app)) return undefined;
  const flatpak = packagesFor(findComponent(app, 'app')?.pkg ?? app, distro.id)?.find((spec) =>
    spec.startsWith('flatpak:'),
  );
  return flatpak?.slice('flatpak:'.length) ?? named(app);
}

export const pinnedFiles = (variant: Variant): string[] =>
  variant.context.config.shell.pinned
    .flatMap((id) => launcher(id, variant.context) ?? [])
    .map((name) => `${name}.desktop`);

/** Panel and plugin entries carry both a value and children, which `xfconf` does not model. */
function xfcePanel(variant: Variant): OsFile {
  const {
    look,
    dark,
    context: {
      config: { shell },
    },
  } = variant;
  const pinned = pinnedFiles(variant);
  const plugins: Array<[string, Record<string, Property>]> = [
    ['whiskermenu', { favorites: pinned }],
    ...pinned.map((name): [string, Record<string, Property>] => ['launcher', { items: [name] }]),
    ['tasklist', { 'flat-buttons': true, 'show-labels': true, grouping: 1 }],
    ['separator', { expand: true, style: 0 }],
    ['pager', {}],
    ['systray', { 'square-icons': true }],
    ['pulseaudio', { 'enable-keyboard-shortcuts': true }],
    ['power-manager-plugin', {}],
    ['notification-plugin', {}],
    ['clock', { 'digital-layout': 3, 'digital-time-format': '%a %d %b  %H:%M' }],
  ];
  const panel = {
    position: `p=${PANEL_POSITION[shell.barPosition]};x=0;y=0`,
    'position-locked': true,
    length: 100,
    size: shell.barHeight,
    'icon-size': 0,
    mode: shell.barPosition === 'left' || shell.barPosition === 'right' ? 2 : 0,
    'enter-opacity': 100,
    'leave-opacity': Math.round(look.panelOpacity * 100),
    'plugin-ids': plugins.map((_, index) => index + 1),
  };
  const pluginEntries = plugins.map(
    ([name, options], index) =>
      `<property name="plugin-${index + 1}" type="string" value="${name}">${Object.entries(options)
        .map(([key, value]) => xfconf(key, value))
        .join('')}</property>`,
  );
  return file(
    '.config/xfce4/xfconf/xfce-perchannel-xml/xfce4-panel.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<channel name="xfce4-panel" version="1.0">
<property name="configver" type="int" value="2"/>
<property name="panels" type="array"><value type="int" value="1"/>${xfconf('dark-mode', dark)}${xfconf('panel-1', panel)}</property>
<property name="plugins" type="empty">${pluginEntries.join('')}</property>
</channel>
`,
  );
}

const XFCE_COMMANDS: Record<string, string> = {
  launcher: 'xfce4-popup-whiskermenu',
  lock: 'xflock4',
  screenshot: 'xfce4-screenshooter -r',
  exit: 'xfce4-session-logout',
};
const XFCE_WINDOW_KEYS: Record<string, string> = {
  close: 'close_window_key',
  fullscreen: 'fullscreen_key',
  float: 'maximize_window_key',
};

/** These join Xfce's own defaults, which it copies for each new user. */
function xfceShortcuts(variant: Variant) {
  const bindings = bindingsOf(variant).map((binding) => ({
    keys: gtkKeys(binding).replace('<Control>', '<Primary>'),
    action: binding.action,
  }));
  const windows = bindings.filter(({ action }) => XFCE_WINDOW_KEYS[action]);
  const commands = bindings.filter(({ action }) => !XFCE_WINDOW_KEYS[action]);
  return {
    commands: {
      default: Object.fromEntries(
        commands.map(({ keys, action }) => [keys, XFCE_COMMANDS[action] ?? actionCommand(action, variant)]),
      ),
    },
    xfwm4: {
      default: Object.fromEntries(windows.map(({ keys, action }) => [keys, XFCE_WINDOW_KEYS[action]!])),
    },
  };
}

function xfce(variant: Variant): OsFile[] {
  const {
    look,
    fonts,
    wallpaper,
    context: {
      config: { shell },
      slots,
    },
  } = variant;
  const backdrop = { 'last-image': wallpaper, 'image-style': 5, 'color-style': 0 };
  const monitors = [
    'monitor0',
    'monitorVirtual-1',
    'monitorVGA-1',
    'monitorHDMI-1',
    'monitorHDMI-A-1',
    'monitoreDP-1',
    'monitorDP-1',
    'monitorLVDS-1',
    'monitorscreen',
  ];
  return [
    channel('xsettings', {
      Net: {
        ThemeName: gtkThemeName(variant),
        IconThemeName: iconThemeName(variant),
        SoundThemeName: soundThemeName(variant),
        EnableEventSounds: true,
      },
      Gtk: {
        FontName: `${fonts.ui} ${fonts.size}`,
        MonospaceFontName: `${fonts.mono} ${fonts.size}`,
        CursorThemeName: cursorThemeName(variant),
        CursorThemeSize: look.cursorSize,
        DecorationLayout: buttonLayout(variant),
      },
      Xft: {
        Antialias: 1,
        HintStyle: `hint${look.fonts.hinting}`,
        RGBA: look.fonts.subpixel ? 'rgb' : 'none',
      },
    }),
    channel('xfwm4', {
      general: {
        theme: gtkThemeName(variant),
        button_layout: look.buttonStyle === 'none' ? '|' : look.buttonSide === 'left' ? 'CHM|' : '|HMC',
        title_font: `${fonts.ui} Bold ${fonts.size}`,
        use_compositing: true,
        frame_opacity: 100,
        inactive_opacity: Math.round(look.windowOpacity * 100),
        show_frame_shadow: look.shadow > 0,
        show_popup_shadow: look.shadow > 0,
        workspace_count: shell.workspaces,
        snap_to_windows: true,
      },
    }),
    channel('xfce4-desktop', {
      backdrop: {
        screen0: Object.fromEntries(monitors.map((monitor) => [monitor, { workspace0: backdrop }])),
        'single-workspace-mode': true,
      },
      'desktop-icons': {
        style: 2,
        'use-custom-label-text-color': true,
        'label-text-color': xfceColour(variant.palette.text),
        'file-icons': { 'show-filesystem': false, 'show-removable': true },
      },
    }),
    xfcePanel(variant),
    channel('xfce4-keyboard-shortcuts', xfceShortcuts(variant)),
    channel('xfce4-notifyd', {
      'notify-location': { 'top-left': 0, 'bottom-left': 1, 'top-right': 2, 'bottom-right': 3 }[
        shell.notificationPosition
      ],
    }),
    ...(slots.terminal
      ? [file('.config/xfce4/helpers.rc', `TerminalEmulator=${slots.terminal}\nFileManager=thunar\n`)]
      : []),
  ];
}
function plasma(variant: Variant): { files: OsFile[]; home: OsFile[] } {
  const {
    look,
    wallpaper,
    context: { config },
  } = variant;
  const { shell } = config;
  const launchers = pinnedFiles(variant).map((name) => `applications:${name}`);
  /** Plasma runs layout scripts once, on first login. */
  const layout = `var panel = new Panel;
panel.location = ${JSON.stringify(shell.barPosition)};
panel.height = ${shell.barHeight + 10};
panel.floating = ${shell.barFloating};
panel.opacity = ${look.panelOpacity < 1 ? '"translucent"' : '"opaque"'};
var menu = panel.addWidget("org.kde.plasma.kickoff");
menu.currentConfigGroup = ["Shortcuts"];
menu.writeConfig("global", ${JSON.stringify(menuKeys(variant))});
var tasks = panel.addWidget("org.kde.plasma.icontasks");
tasks.currentConfigGroup = ["General"];
tasks.writeConfig("launchers", ${JSON.stringify(launchers)});
panel.addWidget("org.kde.plasma.panelspacer");
panel.addWidget("org.kde.plasma.pager");
panel.addWidget("org.kde.plasma.systemtray");
panel.addWidget("org.kde.plasma.digitalclock");
desktops().forEach(function (desktop) {
  desktop.wallpaperPlugin = "org.kde.image";
  desktop.currentConfigGroup = ["Wallpaper", "org.kde.image", "General"];
  desktop.writeConfig("Image", ${JSON.stringify(`file://${wallpaper}`)});
});
`;
  const directory = `/usr/share/plasma/look-and-feel/${variant.id}`;
  return {
    files: [
      file(
        `${directory}/metadata.json`,
        JSON.stringify({
          KPackageStructure: 'Plasma/LookAndFeel',
          KPlugin: { Id: variant.id, Name: variant.title },
        }),
      ),
      file(`${directory}/contents/layouts/org.kde.plasma.desktop-layout.js`, layout),
      file(
        `${directory}/contents/defaults`,
        `[kdeglobals][General]\nColorScheme=${variant.title.replaceAll(' ', '')}\n\n[kdeglobals][Icons]\nTheme=${iconThemeName(variant)}\n\n[kcminputrc][Mouse]\ncursorTheme=${cursorThemeName(variant)}\n`,
      ),
    ],
    home: [
      file(
        '.config/dolphinrc',
        `[General]\nShowFullPath=true\n\n[IconsMode]\nPreviewSize=${{ small: 48, medium: 64, large: 96 }[look.fileManager.iconSize]}\n`,
      ),
    ],
  };
}

export const desktops: Target = (variant) => {
  const { look, context, palette } = variant;
  const { shell } = context.config;
  const has = (id: string) => context.desktops.some((desktop) => desktop.id === id);
  const favourites = `[${pinnedFiles(variant).map(quoted).join(', ')}]`;
  const dock = 'org/gnome/shell/extensions/dash-to-dock';
  const extensions = [
    look.gtkTheme === 'generated' && 'user-theme@gnome-shell-extensions.gcampax.github.com',
    context.slots.dock === 'dash-to-dock' &&
      (['ubuntu', 'mint'].includes(context.distro.id)
        ? 'ubuntu-dock@ubuntu.com'
        : 'dash-to-dock@micxgx.gmail.com'),
    ...look.imported.filter(({ kind }) => kind === 'gnome-extension').map(({ directory }) => directory),
  ].filter(Boolean) as string[];
  const kde = has('kde') ? [plasma(variant), plasmaShortcuts(variant)] : [];
  return {
    files: kde.flatMap(({ files }) => files),
    home: [...(has('xfce') ? xfce(variant) : []), ...kde.flatMap(({ home }) => home)],
    dconf: has('gnome')
      ? {
          'org/gnome/shell/enabled-extensions': `[${extensions.map(quoted).join(', ')}]`,
          'org/gnome/shell/favorite-apps': favourites,
          // GNOME offers its tour until this names a version at least as new as its own.
          'org/gnome/shell/welcome-dialog-last-shown-version': quoted('999'),
          'org/gnome/shell/disable-user-extensions': 'false',
          'org/gnome/shell/disable-extension-version-validation': 'true',
          [`${dock}/dock-position`]: quoted(shell.dockPosition.toUpperCase()),
          [`${dock}/dash-max-icon-size`]: String(shell.dockSize),
          [`${dock}/dock-fixed`]: String(!shell.dockAutohide),
          [`${dock}/extend-height`]: 'false',
          [`${dock}/transparency-mode`]: quoted('FIXED'),
          [`${dock}/background-opacity`]: String(look.panelOpacity),
          [`${dock}/custom-background-color`]: 'true',
          [`${dock}/background-color`]: quoted(palette.surface),
          'org/gnome/desktop/wm/preferences/num-workspaces': String(shell.workspaces),
          'org/gnome/desktop/peripherals/touchpad/natural-scroll': String(shell.naturalScroll),
          'org/gnome/desktop/peripherals/touchpad/tap-to-click': 'true',
          'org/gnome/desktop/input-sources/sources': `[('xkb', ${quoted(context.config.identity.keyboard.replace(':', '+'))})]`,
          'org/gnome/nautilus/preferences/default-folder-viewer': quoted(
            look.fileManager.view === 'list' ? 'list-view' : 'icon-view',
          ),
          'org/gnome/nautilus/icon-view/default-zoom-level': quoted(
            { small: 'small', medium: 'medium', large: 'large' }[look.fileManager.iconSize],
          ),
          'org/gtk/gtk4/settings/file-chooser/show-hidden': String(look.fileManager.hidden),
          'org/gnome/nautilus/preferences/click-policy': quoted(
            look.fileManager.singleClick ? 'single' : 'double',
          ),
          ...nativeKeys(variant, 'gnome'),
          ...customKeys(
            variant,
            'gnome',
            'org/gnome/settings-daemon/plugins/media-keys',
            'custom-keybindings',
            (path) => `/${path}/`,
            quoted,
          ),
        }
      : {},
  };
};
