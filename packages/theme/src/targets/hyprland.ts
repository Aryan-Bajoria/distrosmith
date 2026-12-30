import { parseKeyboard, file, type OsFile } from '@distrosmith/core';
import { bare } from '../color.ts';
import {
  MEDIA_KEYS,
  actionCommand,
  isWindowAction,
  parseBinding,
  sessionPrograms,
  type WindowAction,
} from '../actions.ts';
import { cursorThemeName, type Variant } from '../variant.ts';

/**
 * Hyprland reads hyprland.lua since 0.55 and ignores hyprland.conf since 0.57. Bases ship versions on
 * both sides, and the Lua file wins wherever it is understood, so every image gets both.
 */
type Options = { [key: string]: string | number | boolean | Options };
type Dialect = 'conf' | 'lua';
interface Statement {
  conf: string;
  lua: string;
}

const lua = JSON.stringify;
const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

const confOptions = (options: Options, indent = ''): string =>
  Object.entries(options)
    .map(([key, value]) =>
      typeof value === 'object'
        ? `${indent}${key} {\n${confOptions(value, `${indent}  `)}\n${indent}}`
        : `${indent}${key} = ${value}`,
    )
    .join('\n');
const luaOptions = (options: Options, indent = '  '): string =>
  `{\n${Object.entries(options)
    .map(
      ([key, value]) =>
        `${indent}${key} = ${typeof value === 'object' ? luaOptions(value, `${indent}  `) : lua(value)},`,
    )
    .join('\n')}\n${indent.slice(2)}}`;

const options = (values: Options): Statement => ({
  conf: confOptions(values),
  lua: `hl.config(${luaOptions(values)})`,
});
const environment = (name: string, value: string | number): Statement => ({
  conf: `env = ${name},${value}`,
  lua: `hl.env(${lua(name)}, ${lua(String(value))})`,
});

const EXECUTE = (command: string): Statement => ({
  conf: `exec, ${command}`,
  lua: `hl.dsp.exec_cmd(${lua(command)})`,
});
const WINDOW: Record<WindowAction, Statement> = {
  close: { conf: 'killactive,', lua: 'hl.dsp.window.close()' },
  fullscreen: { conf: 'fullscreen, 0', lua: 'hl.dsp.window.fullscreen()' },
  float: { conf: 'togglefloating,', lua: 'hl.dsp.window.float({ action = "toggle" })' },
  exit: { conf: 'exit,', lua: 'hl.dsp.exit()' },
};
const focus = (direction: string): Statement => ({
  conf: `movefocus, ${direction[0]}`,
  lua: `hl.dsp.focus({ direction = ${lua(direction)} })`,
});
const move = (direction: string): Statement => ({
  conf: `movewindow, ${direction[0]}`,
  lua: `hl.dsp.window.move({ direction = ${lua(direction)} })`,
});
const openWorkspace = (workspace: number): Statement => ({
  conf: `workspace, ${workspace}`,
  lua: `hl.dsp.focus({ workspace = ${workspace} })`,
});
const sendToWorkspace = (workspace: number): Statement => ({
  conf: `movetoworkspace, ${workspace}`,
  lua: `hl.dsp.window.move({ workspace = ${workspace} })`,
});

const FLAGS = { bind: '', bindel: ', { locked = true, repeating = true }', bindm: ', { mouse = true }' };
const bind = (
  modifiers: string[],
  key: string,
  action: Statement,
  kind: keyof typeof FLAGS = 'bind',
): Statement => ({
  conf: `${kind} = ${modifiers.join(' ')}, ${key}, ${action.conf}`,
  lua: `hl.bind(${lua([...modifiers, key].join(' + '))}, ${action.lua}${FLAGS[kind]})`,
});

const SPEED = { none: 0, quick: 2, smooth: 4, springy: 5 };

function look(variant: Variant): Statement[] {
  const { look, palette: p } = variant;
  const speed = SPEED[look.animation];
  const [x1, y1, x2, y2] = look.animation === 'springy' ? [0.34, 1.4, 0.64, 1] : [0.2, 0.9, 0.3, 1];
  const animation = (leaf: string, style?: string): Statement => ({
    conf: `animation = ${leaf}, 1, ${speed || 1}, main${style ? `, ${style}` : ''}`,
    lua: `hl.animation({ leaf = ${lua(leaf)}, enabled = true, speed = ${speed || 1}, bezier = "main"${style ? `, style = ${lua(style)}` : ''} })`,
  });
  const colours = {
    active_border: `rgba(${bare(p.accent)}ff)`,
    inactive_border: `rgba(${bare(p.border)}ff)`,
  };
  const shared = { gaps_in: Math.round(look.gaps / 2), gaps_out: look.gaps, border_size: look.borderWidth };
  const general: Statement = {
    conf: confOptions({
      general: {
        ...shared,
        'col.active_border': colours.active_border,
        'col.inactive_border': colours.inactive_border,
      },
    }),
    lua: options({ general: { ...shared, col: colours } }).lua,
  };
  return [
    general,
    options({
      decoration: {
        rounding: look.radius,
        active_opacity: look.windowOpacity,
        inactive_opacity: Number(Math.max(0.3, look.windowOpacity - 0.04).toFixed(2)),
        blur: {
          enabled: look.blur > 0,
          size: Math.max(1, Math.round(look.blur / 2)),
          passes: look.blur > 10 ? 3 : 2,
        },
        shadow: { enabled: look.shadow > 0, range: look.shadow, color: 'rgba(00000066)' },
      },
      animations: { enabled: speed > 0 },
    }),
    {
      conf: `bezier = main, ${x1}, ${y1}, ${x2}, ${y2}`,
      lua: `hl.curve("main", { type = "bezier", points = { { ${x1}, ${y1} }, { ${x2}, ${y2} } } })`,
    },
    animation('windows', 'popin 88%'),
    animation('fade'),
    animation('workspaces', 'slide'),
    environment('XCURSOR_THEME', cursorThemeName(variant)),
    environment('XCURSOR_SIZE', look.cursorSize),
    ...look.appRules.flatMap((rule) => {
      const name = `^(${rule.app.replace(/[^\w.\-|*]/g, '')})$`;
      const effects: Array<[boolean, string, string | number | boolean]> = [
        [rule.opacity < 1, 'opacity', String(rule.opacity)],
        [rule.radius >= 0, 'rounding', rule.radius],
        [rule.floating, 'float', true],
        [rule.workspace > 0, 'workspace', String(rule.workspace)],
      ];
      return effects
        .filter(([applies]) => applies)
        .map(([, effect, value]) => ({
          conf: `windowrule = ${effect} ${value === true ? 'on' : value}, match:class ${name}`,
          lua: `hl.window_rule({ match = { class = ${lua(name)} }, ${effect} = ${lua(value)} })`,
        }));
    }),
  ];
}

function behaviour(variant: Variant): Statement[] {
  const {
    context: { config },
  } = variant;
  const { shell } = config;
  const keyboard = parseKeyboard(config.identity.keyboard);
  const programs = sessionPrograms(variant);
  return [
    { conf: 'source = ~/.config/hypr/theme.conf', lua: 'require("theme")' },
    {
      conf: 'monitor = , preferred, auto, 1',
      lua: 'hl.monitor({ output = "", mode = "preferred", position = "auto", scale = 1 })',
    },
    environment('QT_QPA_PLATFORMTHEME', 'qt6ct'),
    {
      conf: programs.map((program) => `exec-once = ${program}`).join('\n'),
      lua: `hl.on("hyprland.start", function()\n${programs.map((program) => `  hl.exec_cmd(${lua(program)})`).join('\n')}\nend)`,
    },
    options({
      input: {
        kb_layout: keyboard.layout,
        kb_variant: keyboard.variant,
        follow_mouse: shell.focusFollowsMouse ? 1 : 2,
        touchpad: { natural_scroll: shell.naturalScroll },
      },
      general: {
        layout: shell.layout === 'dwindle' || shell.layout === 'master' ? shell.layout : 'scrolling',
      },
      misc: { disable_hyprland_logo: true, disable_splash_rendering: true },
    }),
    ...shell.keybindings
      .map(parseBinding)
      .map(({ modifiers, key, action }) =>
        bind(
          modifiers,
          key,
          isWindowAction(action) ? WINDOW[action] : EXECUTE(actionCommand(action, variant)),
        ),
      ),
    ...['left', 'right', 'up', 'down'].flatMap((direction) => [
      bind(['SUPER'], direction, focus(direction)),
      bind(['SUPER', 'SHIFT'], direction, move(direction)),
    ]),
    ...range(shell.workspaces).flatMap((workspace) => {
      const key = String(workspace % 10);
      return [
        bind(['SUPER'], key, openWorkspace(workspace)),
        bind(['SUPER', 'SHIFT'], key, sendToWorkspace(workspace)),
      ];
    }),
    ...MEDIA_KEYS.map(([key, command]) => bind([], key, EXECUTE(command), 'bindel')),
    bind(['SUPER'], 'mouse:272', { conf: 'movewindow', lua: 'hl.dsp.window.drag()' }, 'bindm'),
    bind(['SUPER'], 'mouse:273', { conf: 'resizewindow', lua: 'hl.dsp.window.resize()' }, 'bindm'),
  ];
}

export function hyprland(variant: Variant): OsFile[] {
  const parts = { theme: look(variant), hyprland: behaviour(variant) };
  const write = (dialect: Dialect) =>
    Object.entries(parts).map(([name, statements]) =>
      file(
        `.config/hypr/${name}.${dialect}`,
        `${statements.map((statement) => statement[dialect]).join('\n')}\n`,
      ),
    );
  const wallpaper = `splash = false\nwallpaper {\n  monitor =\n  path = ${variant.wallpaper}\n  fit_mode = cover\n}\n`;
  return [
    ...write('conf'),
    ...write('lua'),
    ...(variant.context.slots.wallpaperTool === 'hyprpaper'
      ? [file('.config/hypr/hyprpaper.conf', wallpaper)]
      : []),
  ];
}
