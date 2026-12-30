import { parseKeyboard, file, quote, type OsFile } from '@distrosmith/core';
import { hexAlpha } from '../color.ts';
import {
  MEDIA_KEYS,
  actionCommand,
  isWindowAction,
  sessionPrograms,
  type Binding,
  type WindowAction,
} from '../actions.ts';
import { hyprland } from './hyprland.ts';
import { bindingsOf } from './nativeKeys.ts';
import { cursorThemeName, type Target, type Variant } from '../variant.ts';

const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const workspaceKey = (workspace: number) => String(workspace % 10);
const titled = (modifier: string) =>
  ({ SUPER: 'Mod4', ALT: 'Mod1', CTRL: 'Ctrl', CONTROL: 'Ctrl', SHIFT: 'Shift' })[modifier] ?? modifier;

/** Openbox and labwc write shortcuts alike. */
export const openboxKeys = ({ modifiers, key }: Binding): string =>
  [
    ...modifiers.map((modifier) => ({ SUPER: 'W', ALT: 'A', SHIFT: 'S', CTRL: 'C' })[modifier] ?? ''),
    key,
  ].join('-');

/** Sway and i3 share their configuration language. */
function swayLike(variant: Variant, i3: boolean): OsFile[] {
  const {
    look,
    palette: p,
    fonts,
    context: { config },
  } = variant;
  const keyboard = parseKeyboard(config.identity.keyboard);
  const { shell } = config;
  const window: Record<WindowAction, string> = {
    close: 'kill',
    fullscreen: 'fullscreen toggle',
    float: 'floating toggle',
    exit: 'exit',
  };
  const rules = look.appRules.flatMap((rule) => {
    const match = `[${i3 ? 'class' : 'app_id'}="${rule.app.replace(/[^\w.\-|*]/g, '')}"]`;
    return [
      rule.floating && `for_window ${match} floating enable`,
      rule.workspace > 0 && `assign ${match} ${rule.workspace}`,
      !i3 && rule.opacity < 1 && `for_window ${match} opacity ${rule.opacity}`,
    ].filter(Boolean);
  });
  const colour = (name: string, border: string, background: string, text: string) =>
    `client.${name} ${border} ${background} ${text} ${p.accent} ${border}`;
  const lines = [
    `font pango:${fonts.ui} ${fonts.size}`,
    `default_border pixel ${look.borderWidth}`,
    `default_floating_border pixel ${look.borderWidth}`,
    `gaps inner ${look.gaps}`,
    `focus_follows_mouse ${shell.focusFollowsMouse ? 'yes' : 'no'}`,
    colour('focused', p.accent, p.accent, p.accentText),
    colour('focused_inactive', p.border, p.surface, p.text),
    colour('unfocused', p.border, p.background, p.muted),
    colour('urgent', p.red, p.red, p.background),
    'floating_modifier Mod4',
    '',
    ...(i3
      ? [`exec --no-startup-id setxkbmap -layout ${keyboard.layout} -variant '${keyboard.variant}'`]
      : [
          `input type:keyboard xkb_layout ${keyboard.layout}`,
          `input type:keyboard xkb_variant "${keyboard.variant}"`,
          `input type:touchpad {\n  tap enabled\n  natural_scroll ${shell.naturalScroll ? 'enabled' : 'disabled'}\n}`,
          `seat seat0 xcursor_theme ${cursorThemeName(variant)} ${look.cursorSize}`,
          'exec dbus-update-activation-environment --systemd WAYLAND_DISPLAY XDG_CURRENT_DESKTOP=sway',
        ]),
    ...sessionPrograms(variant).map((program) => `exec ${i3 ? '--no-startup-id ' : ''}${program}`),
    ...rules,
    '',
    ...bindingsOf(variant).map(
      ({ modifiers, key, action }) =>
        `bindsym ${[...modifiers.map(titled), key].join('+')} ${isWindowAction(action) ? window[action] : `exec ${actionCommand(action, variant)}`}`,
    ),
    ...['Left', 'Right', 'Up', 'Down'].flatMap((direction) => [
      `bindsym Mod4+${direction} focus ${direction.toLowerCase()}`,
      `bindsym Mod4+Shift+${direction} move ${direction.toLowerCase()}`,
    ]),
    ...range(shell.workspaces).flatMap((workspace) => [
      `bindsym Mod4+${workspaceKey(workspace)} workspace number ${workspace}`,
      `bindsym Mod4+Shift+${workspaceKey(workspace)} move container to workspace number ${workspace}`,
    ]),
    ...MEDIA_KEYS.map(([key, command]) => `bindsym ${key} exec ${command}`),
    'bindsym Mod4+r mode "resize"',
    'mode "resize" {\n  bindsym Left resize shrink width 20px\n  bindsym Right resize grow width 20px\n  bindsym Up resize shrink height 20px\n  bindsym Down resize grow height 20px\n  bindsym Escape mode "default"\n}',
    '',
  ];
  // Without a graphics card picom's glx backend stops updating the screen. Only blur needs it.
  // Its partial redraws leave holes where windows should be.
  const picom = `backend = "${look.blur > 0 ? 'glx' : 'xrender'}";\nuse-damage = false;\ncorner-radius = ${look.radius};\nshadow = ${look.shadow > 0};\nshadow-radius = ${look.shadow};\nfading = ${look.animation !== 'none'};\ninactive-opacity = ${look.windowOpacity};\nblur-method = "${look.blur > 0 ? 'dual_kawase' : 'none'}";\n`;
  return i3
    ? [file('.config/i3/config', lines.join('\n')), file('.config/picom/picom.conf', picom)]
    : [file('.config/sway/config', lines.join('\n'))];
}

function niri(variant: Variant): OsFile[] {
  const {
    look,
    palette: p,
    context: { config },
  } = variant;
  const keyboard = parseKeyboard(config.identity.keyboard);
  const window: Record<WindowAction, string> = {
    close: 'close-window',
    fullscreen: 'fullscreen-window',
    float: 'toggle-window-floating',
    exit: 'quit',
  };
  const text = (value: string) => JSON.stringify(value);
  const key = ({ modifiers, key: name }: Binding) =>
    [
      ...modifiers.map(
        (modifier) => ({ SUPER: 'Super', ALT: 'Alt', SHIFT: 'Shift', CTRL: 'Ctrl' })[modifier] ?? modifier,
      ),
      name,
    ].join('+');
  const spawn = (command: string) => `spawn "sh" "-c" ${text(command)};`;
  const rules = look.appRules.map(
    (rule) =>
      `window-rule {\n    match app-id=${text(rule.app)}\n${rule.opacity < 1 ? `    opacity ${rule.opacity}\n` : ''}${rule.floating ? '    open-floating true\n' : ''}${rule.radius >= 0 ? `    geometry-corner-radius ${rule.radius}\n` : ''}}`,
  );
  return [
    file(
      '.config/niri/config.kdl',
      `input {
    keyboard { xkb { layout ${text(keyboard.layout)}; variant ${text(keyboard.variant)}; }; }
    touchpad { tap; ${config.shell.naturalScroll ? 'natural-scroll;' : ''} }
    ${config.shell.focusFollowsMouse ? 'focus-follows-mouse' : ''}
}
cursor { xcursor-theme ${text(cursorThemeName(variant))}; xcursor-size ${look.cursorSize}; }
layout {
    gaps ${look.gaps}
    focus-ring { ${look.borderWidth ? `width ${look.borderWidth}; active-color ${text(p.accent)}; inactive-color ${text(p.border)};` : 'off;'} }
    border { off; }
    shadow { ${look.shadow ? `on; softness ${look.shadow}; color "#00000066";` : 'off;'} }
}
prefer-no-csd
hotkey-overlay { skip-at-startup; }
animations { ${look.animation === 'none' ? 'off;' : `slowdown ${{ quick: 0.6, smooth: 1, springy: 1.2 }[look.animation]};`} }
window-rule {
    geometry-corner-radius ${look.radius}
    clip-to-geometry true
    ${look.windowOpacity < 1 ? `opacity ${look.windowOpacity}` : ''}
}
${rules.join('\n')}
environment { QT_QPA_PLATFORMTHEME "qt6ct"; }
${sessionPrograms(variant)
  .map((program) => `spawn-at-startup "sh" "-c" ${text(program)}`)
  .join('\n')}
binds {
${bindingsOf(variant)
  .map(({ action, ...keys }) =>
    isWindowAction(action)
      ? `    ${key({ action, ...keys })} { ${window[action]}; }`
      : `    ${key({ action, ...keys })} hotkey-overlay-title=${text(action[0]!.toUpperCase() + action.slice(1))} { ${spawn(actionCommand(action, variant))} }`,
  )
  .join('\n')}
    Super+Shift+Slash { show-hotkey-overlay; }
    Super+Left { focus-column-left; }
    Super+Right { focus-column-right; }
    Super+Up { focus-window-or-workspace-up; }
    Super+Down { focus-window-or-workspace-down; }
    Super+Shift+Left { move-column-left; }
    Super+Shift+Right { move-column-right; }
    Super+R { switch-preset-column-width; }
${range(Math.min(9, config.shell.workspaces))
  .map(
    (workspace) =>
      `    Super+${workspace} { focus-workspace ${workspace}; }\n    Super+Shift+${workspace} { move-column-to-workspace ${workspace}; }`,
  )
  .join('\n')}
${MEDIA_KEYS.map(([name, command]) => `    ${name} allow-when-locked=true { ${spawn(command)} }`).join('\n')}
}
`,
    ),
  ];
}

/** Window frame and menu colours in the form Openbox and labwc share. */
export const openboxColours = ({ look, palette: p }: Variant): string =>
  `border.width: ${look.borderWidth}\nwindow.active.border.color: ${p.accent}\nwindow.inactive.border.color: ${p.border}\nwindow.active.title.bg.color: ${p.surface}\nwindow.inactive.title.bg.color: ${p.background}\nwindow.active.label.text.color: ${p.text}\nwindow.inactive.label.text.color: ${p.muted}\nmenu.items.bg.color: ${p.raised}\nmenu.items.text.color: ${p.text}\nmenu.items.active.bg.color: ${p.accent}\nmenu.items.active.text.color: ${p.accentText}\nosd.bg.color: #${hexAlpha(p.surface, 1).slice(0, 6)}\nwindow.active.button.unpressed.image.color: ${p.text}\nwindow.active.button.hover.image.color: ${p.accent}\nwindow.inactive.button.unpressed.image.color: ${p.muted}\n`;

export const openboxTheme = (variant: Variant): string => {
  const { palette: p } = variant;
  return `${openboxColours(variant)}window.active.title.bg: flat solid
window.inactive.title.bg: flat solid
window.active.label.bg: parentrelative
window.inactive.label.bg: parentrelative
window.*.button.*.bg: parentrelative
window.client.padding.width: 0
window.handle.width: 0
padding.width: 8
padding.height: 6
menu.items.bg: flat solid
menu.items.active.bg: flat solid
menu.title.bg: flat solid
menu.title.bg.color: ${p.surface}
menu.title.text.color: ${p.text}
osd.bg: flat solid
osd.label.text.color: ${p.text}
`;
};

function labwc(variant: Variant): OsFile[] {
  const {
    look,
    fonts,
    id,
    context: { config },
  } = variant;
  const keyboard = parseKeyboard(config.identity.keyboard);
  const window: Record<WindowAction, string> = {
    close: 'Close',
    fullscreen: 'ToggleFullscreen',
    float: 'ToggleMaximize',
    exit: 'Exit',
  };
  const escape = (value: string) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const keybind = (name: string, action: string) => `    <keybind key="${name}">${action}</keybind>`;
  return [
    file(
      '.config/labwc/rc.xml',
      `<?xml version="1.0"?>
<labwc_config>
  <theme><name>${id}</name><cornerRadius>${look.radius}</cornerRadius><dropShadows>${look.shadow > 0 ? 'yes' : 'no'}</dropShadows><font><name>${fonts.ui}</name><size>${fonts.size}</size></font></theme>
  <desktops number="${config.shell.workspaces}"/>
  <focus><followMouse>${config.shell.focusFollowsMouse ? 'yes' : 'no'}</followMouse></focus>
  <keyboard>
    <default/>
${bindingsOf(variant)
  .map((binding) =>
    keybind(
      openboxKeys(binding),
      isWindowAction(binding.action)
        ? `<action name="${window[binding.action]}"/>`
        : `<action name="Execute" command="${escape(actionCommand(binding.action, variant))}"/>`,
    ),
  )
  .join('\n')}
${MEDIA_KEYS.map(([name, command]) => keybind(name, `<action name="Execute" command="${escape(command)}"/>`)).join('\n')}
  </keyboard>
  <libinput>
    <device category="touchpad"><naturalScroll>${config.shell.naturalScroll ? 'yes' : 'no'}</naturalScroll><tap>yes</tap></device>
  </libinput>
</labwc_config>
`,
    ),
    file(
      '.config/labwc/autostart',
      sessionPrograms(variant)
        .map((program) => `${program} >/dev/null 2>&1 &`)
        .join('\n') + '\n',
    ),
    file(
      '.config/labwc/environment',
      `XKB_DEFAULT_LAYOUT=${quote(keyboard.layout)}\nXKB_DEFAULT_VARIANT=${keyboard.variant}\nXCURSOR_THEME=${cursorThemeName(variant)}\nXCURSOR_SIZE=${look.cursorSize}\nQT_QPA_PLATFORMTHEME=qt6ct\n`,
    ),
    file('.config/labwc/themerc-override', openboxColours(variant)),
  ];
}

const WRITERS: Record<string, (variant: Variant) => OsFile[]> = {
  hyprland,
  niri,
  labwc,
  sway: (variant) => swayLike(variant, false),
  i3: (variant) => swayLike(variant, true),
};

export const sessions: Target = (variant) => ({
  home: variant.context.desktops.flatMap(({ id }) => WRITERS[id]?.(variant) ?? []),
});
