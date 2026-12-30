import { actionCommand, parseBinding } from '../actions.ts';
import { file, type OsFile } from '@distrosmith/core';
import { pinnedFiles } from './desktops.ts';
import { cursorThemeName, iconThemeName, type Target, type Variant } from '../variant.ts';

const ANCHORS = { top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right' };
const text = JSON.stringify;
const colour = (hex: string) => `Some("${hex}FF")`;
const font = (family: string) => `(family: ${text(family)}, weight: Normal, stretch: Normal, style: Normal)`;

/** Corner sizes grow from COSMIC's smallest step to its largest, as in its own themes. */
function corners(radius: number): string {
  const steps = {
    radius_0: 0,
    radius_xs: radius / 3,
    radius_s: radius * 0.6,
    radius_m: radius,
    radius_l: radius * 2,
    radius_xl: radius ? 160 : 0,
  };
  return `(${Object.entries(steps)
    .map(([name, size]) => `${name}: (${Array(4).fill(size.toFixed(1)).join(', ')})`)
    .join(', ')})`;
}

const COSMIC_ACTIONS: Record<string, string> = {
  terminal: 'System(Terminal)',
  launcher: 'System(Launcher)',
  files: 'System(HomeFolder)',
  browser: 'System(WebBrowser)',
  lock: 'System(LockScreen)',
  screenshot: 'System(Screenshot)',
  close: 'Close',
  fullscreen: 'Fullscreen',
  float: 'ToggleWindowFloating',
  exit: 'System(LogOut)',
};
const COSMIC_MODIFIERS: Record<string, string> = { SUPER: 'Super', ALT: 'Alt', SHIFT: 'Shift', CTRL: 'Ctrl' };

function shortcuts(variant: Variant): string {
  const entries = variant.context.config.shell.keybindings
    .map(parseBinding)
    .map(({ modifiers, key, action }) => {
      const held = modifiers.map((name) => COSMIC_MODIFIERS[name] ?? name).join(', ');
      const pressed = text(key.length === 1 ? key.toLowerCase() : key);
      return `    (modifiers: [${held}], key: ${pressed}): ${COSMIC_ACTIONS[action] ?? `Spawn(${text(actionCommand(action, variant))})`},\n`;
    });
  return `{\n${entries.join('')}}\n`;
}

/** COSMIC works out its full theme from these few choices; `cosmic-theme.sh` has it do so while the system is built. */
export const cosmic: Target = (variant) => {
  const { look, dark, palette: p, fonts, wallpaper, context } = variant;
  if (!context.desktops.some(({ id }) => id === 'cosmic')) return {};
  const { shell } = context.config;
  const scheme = dark ? 'Dark' : 'Light';
  const settings = (component: string, values: Record<string, string>, version = 1): OsFile[] =>
    Object.entries(values).map(([key, value]) =>
      file(`.config/cosmic/com.system76.${component}/v${version}/${key}`, value),
    );
  const background = {
    'same-on-all': 'true',
    all: `(output: "all", source: Path(${text(wallpaper)}), filter_by_theme: false, rotation_frequency: 0, transition_duration: 500, filter_method: Lanczos, scaling_mode: Zoom, sampling_method: Alphanumeric)`,
  };
  const opacity = look.panelOpacity.toFixed(2);
  return {
    home: [
      ...settings('CosmicSettings.Shortcuts', { custom: shortcuts(variant) }),
      ...settings('CosmicTheme.Mode', { is_dark: String(dark), auto_switch: 'false' }),
      ...settings(
        `CosmicTheme.${scheme}.Builder`,
        {
          bg_color: colour(p.background),
          primary_container_bg: colour(p.surface),
          secondary_container_bg: colour(p.raised),
          neutral_tint: colour(p.muted),
          text_tint: colour(p.text),
          accent: colour(p.accent),
          success: colour(p.green),
          warning: colour(p.yellow),
          destructive: colour(p.red),
          window_hint: colour(p.accent),
          corner_radii: corners(look.radius),
          gaps: `(0, ${look.gaps})`,
          active_hint: String(look.borderWidth),
          icon_theme: text(iconThemeName(variant)),
          cursor_theme: `Some(${text(cursorThemeName(variant))})`,
          font: font(fonts.ui),
          mono_font: font(fonts.mono),
          ...Object.fromEntries(
            ['frosted_windows', 'frosted_system_interface', 'frosted_panel', 'frosted_applets'].map((key) => [
              key,
              String(look.blur > 0 && look.panelOpacity < 1),
            ]),
          ),
        },
        2,
      ),
      ...settings('CosmicTk', {
        apply_theme_global: 'false',
        show_minimize: String(look.buttonStyle !== 'none'),
        show_maximize: String(look.buttonStyle !== 'none'),
      }),
      ...['CosmicBackground', `CosmicBackground.${scheme}`].flatMap((component) =>
        settings(component, background),
      ),
      ...settings('CosmicPanel.Panel', { opacity, anchor: ANCHORS[shell.barPosition] }),
      ...settings('CosmicPanel.Dock', {
        opacity,
        anchor: ANCHORS[shell.dockPosition],
        autohide: shell.dockAutohide ? 'Always' : 'Never',
      }),
      ...settings('CosmicAppList', {
        favorites: `[${pinnedFiles(variant)
          .map((name) => text(name.replace(/\.desktop$/, '')))
          .join(', ')}]`,
      }),
    ],
  };
};
