import { file, ini, script, type OsFile } from '@distrosmith/core';
import { bare, hexAlpha, rgba } from '../color.ts';
import { powerCommand } from '../actions.ts';
import { SHELL } from '../shell.generated.ts';
import {
  iconThemeName,
  panelPadding,
  terminalCommand,
  ubuntuVersion,
  type Target,
  type Variant,
} from '../variant.ts';

const WORKSPACES: Record<string, string> = {
  hyprland: 'hyprland/workspaces',
  sway: 'sway/workspaces',
  niri: 'niri/workspaces',
  labwc: 'wlr/taskbar',
};
const TITLES: Record<string, string> = {
  hyprland: 'hyprland/window',
  sway: 'sway/window',
  niri: 'niri/window',
  labwc: 'custom/spacer',
};

const WAYBAR_MODULES: Record<string, [name: string, options: object]> = {
  clock: ['clock', { format: '{:%a %d %b  %H:%M}', 'tooltip-format': '<tt>{calendar}</tt>' }],
  tray: ['tray', { spacing: 8 }],
  volume: [
    'pulseaudio',
    {
      format: '{icon} {volume}%',
      'format-muted': '\uf6a9',
      'format-icons': { default: ['\uf026', '\uf027', '\uf028'] },
      'on-click': 'wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle',
    },
  ],
  network: [
    'network',
    { 'format-wifi': '\uf1eb {essid}', 'format-ethernet': '\uf796', 'format-disconnected': '\uf127' },
  ],
  battery: [
    'battery',
    {
      format: '{icon} {capacity}%',
      'format-icons': ['\uf244', '\uf243', '\uf242', '\uf241', '\uf240'],
      states: { critical: 15 },
    },
  ],
  cpu: ['cpu', { format: '\uf2db {usage}%' }],
  memory: ['memory', { format: '\uf538 {percentage}%' }],
  temperature: ['temperature', { format: '\uf2c9 {temperatureC}°' }],
  brightness: ['backlight', { format: '\uf185 {percent}%' }],
  media: ['mpris', { format: '{title} - {artist}', 'max-length': 40 }],
};

function waybar(variant: Variant): OsFile[] {
  const { palette: p, look, fonts, context } = variant;
  const { shell } = context.config;
  const vertical = shell.barPosition === 'left' || shell.barPosition === 'right';
  const settings: Record<string, object> = {};
  const place = (modules: string[]) =>
    modules.map((module) => {
      if (module === 'workspaces') return WORKSPACES[context.primary.id] ?? 'wlr/taskbar';
      if (module === 'title') return TITLES[context.primary.id] ?? 'custom/spacer';
      if (module === 'power') {
        settings['custom/power'] = {
          format: '\uf011',
          tooltip: false,
          'on-click': powerCommand(variant),
        };
        return 'custom/power';
      }
      const [name, options] = WAYBAR_MODULES[module]!;
      settings[name] = options;
      return name;
    });
  const margin = shell.barFloating ? look.gaps : 0;
  const config = {
    layer: 'top',
    position: shell.barPosition,
    [vertical ? 'width' : 'height']: shell.barHeight,
    spacing: 4,
    'margin-top': shell.barPosition === 'bottom' ? 0 : margin,
    'margin-bottom': shell.barPosition === 'top' ? 0 : margin,
    'margin-left': margin,
    'margin-right': margin,
    'modules-left': place(shell.barLeft),
    'modules-center': place(shell.barCenter),
    'modules-right': place(shell.barRight),
    ...settings,
  };
  const inner = Math.round(look.radius * 0.6);
  const css = `* { font-family: "${fonts.ui}", "Font Awesome 6 Free", "Font Awesome 7 Free", "Symbols Nerd Font"; font-size: ${fonts.size + 2}px; min-height: 0; }
window#waybar { background: ${rgba(p.background, look.panelOpacity)}; color: ${p.text}; ${shell.barFloating ? `border-radius: ${look.radius}px; border: 1px solid ${p.border};` : ''} }
#workspaces button, #taskbar button { color: ${p.muted}; padding: 0 9px; margin: 4px 2px; border-radius: ${inner}px; background: transparent; }
#workspaces button.active, #workspaces button.focused, #taskbar button.active { background: ${p.accent}; color: ${p.accentText}; }
#workspaces button.urgent, #battery.critical { background: ${p.red}; color: ${p.background}; }
#window, #clock, #tray, #pulseaudio, #network, #battery, #cpu, #memory, #temperature, #backlight, #mpris, #custom-power { padding: 0 ${panelPadding[look.density] + 3}px; }
#clock { font-weight: 600; }
#custom-power { color: ${p.red}; }
tooltip { background: ${p.raised}; border: 1px solid ${p.border}; border-radius: ${inner}px; color: ${p.text}; }
${look.css.bar}
`;
  return [
    file('.config/waybar/config.jsonc', JSON.stringify(config, null, 2)),
    file('.config/waybar/style.css', css),
  ];
}

function polybar(variant: Variant): OsFile {
  const {
    palette: p,
    look,
    fonts,
    context: {
      config: { shell },
    },
  } = variant;
  const names: Record<string, string> = {
    workspaces: 'i3',
    title: 'xwindow',
    clock: 'date',
    volume: 'pulseaudio',
    cpu: 'cpu',
    memory: 'memory',
    battery: 'battery',
    tray: 'tray',
    network: 'network',
    brightness: 'backlight',
    temperature: 'temperature',
    power: 'power',
  };
  const place = (modules: string[]) =>
    modules
      .map((module) => names[module])
      .filter(Boolean)
      .join(' ');
  return file(
    '.config/polybar/config.ini',
    ini({
      'bar/main': {
        width: '100%',
        height: `${shell.barHeight}px`,
        bottom: shell.barPosition === 'bottom',
        radius: shell.barFloating ? look.radius : 0,
        background: `#${hexAlpha(p.background, look.panelOpacity).replace(/^(.{6})(..)$/, '$2$1')}`,
        foreground: p.text,
        'padding-left': 1,
        'padding-right': 2,
        'module-margin': 2,
        'font-0': `${fonts.ui}:size=${fonts.size};3`,
        'modules-left': place(shell.barLeft),
        'modules-center': place(shell.barCenter),
        'modules-right': place(shell.barRight),
        'enable-ipc': true,
      },
      'module/i3': {
        type: 'internal/i3',
        'label-focused': '%index%',
        'label-focused-background': p.accent,
        'label-focused-foreground': p.accentText,
        'label-focused-padding': 2,
        'label-unfocused': '%index%',
        'label-unfocused-padding': 2,
        'label-visible': '%index%',
        'label-visible-padding': 2,
        'label-urgent': '%index%',
        'label-urgent-background': p.red,
        'label-urgent-padding': 2,
      },
      'module/xwindow': { type: 'internal/xwindow', label: '%title:0:60:...%' },
      'module/date': { type: 'internal/date', date: '%a %d %b  %H:%M', label: '%date%' },
      'module/pulseaudio': {
        type: 'internal/pulseaudio',
        'format-volume': '<label-volume>',
        'label-volume': 'Volume %percentage%%',
        'label-muted': 'Muted',
      },
      'module/cpu': { type: 'internal/cpu', label: 'CPU %percentage%%' },
      'module/memory': { type: 'internal/memory', label: 'RAM %percentage_used%%' },
      'module/battery': {
        type: 'internal/battery',
        'label-charging': 'Charging %percentage%%',
        'label-discharging': 'Battery %percentage%%',
      },
      'module/tray': { type: 'internal/tray' },
      'module/network': {
        type: 'internal/network',
        'interface-type': 'wireless',
        'label-connected': '%essid%',
      },
      'module/backlight': { type: 'internal/backlight', label: 'Light %percentage%%' },
      'module/temperature': { type: 'internal/temperature' },
      'module/power': { type: 'custom/text', label: 'Power', 'click-left': powerCommand(variant) },
    }),
  );
}

function launcher(variant: Variant): OsFile[] {
  const { palette: p, look, fonts, context } = variant;
  const panel = hexAlpha(p.surface, Math.max(0.6, look.panelOpacity));
  const solid = (colour: string) => `${bare(colour)}ff`;
  switch (context.slots.launcher) {
    case 'fuzzel':
      return [
        file(
          '.config/fuzzel/fuzzel.ini',
          ini({
            main: {
              font: `${fonts.ui}:size=${fonts.size + 1}`,
              'icon-theme': iconThemeName(variant),
              terminal: terminalCommand(variant),
              width: 38,
              lines: 9,
              'horizontal-pad': 22,
              'vertical-pad': 18,
              'inner-pad': 10,
            },
            colors: {
              background: panel,
              text: solid(p.text),
              match: solid(p.accent),
              selection: solid(p.accent),
              'selection-text': solid(p.accentText),
              'selection-match': solid(p.accentText),
              border: solid(p.border),
              // Ubuntu 24.04's version refuses to start when it meets these.
              ...(ubuntuVersion(context) === '24.04'
                ? {}
                : { prompt: solid(p.accent), placeholder: solid(p.muted), input: solid(p.text) }),
            },
            border: { width: look.borderWidth, radius: look.radius },
          }),
        ),
      ];
    case 'rofi':
      return [
        // Rofi reads text up to the last quote on a line, so each setting needs its own.
        file(
          '.config/rofi/config.rasi',
          `configuration {
  modi: "drun,run,window";
  show-icons: true;
  icon-theme: "${iconThemeName(variant)}";
  terminal: "${terminalCommand(variant)}";
  drun-display-format: "{name}";
}
@theme "theme"
`,
        ),
        file(
          '.config/rofi/theme.rasi',
          `* { font: "${fonts.ui} ${fonts.size + 1}"; background-color: transparent; text-color: ${p.text}; }
window { width: 36em; background-color: #${panel}; border: ${look.borderWidth}px; border-color: ${p.border}; border-radius: ${look.radius}px; padding: 14px; }
inputbar { children: [ entry ]; padding: 10px 12px; background-color: ${p.raised}; border-radius: ${Math.round(look.radius * 0.6)}px; }
entry { placeholder: "Search"; placeholder-color: ${p.muted}; }
listview { lines: 8; margin: 10px 0 0; spacing: 2px; }
element { padding: 8px 12px; spacing: 10px; border-radius: ${Math.round(look.radius * 0.6)}px; }
element selected { background-color: ${p.accent}; text-color: ${p.accentText}; }
element-text, element-icon { text-color: inherit; vertical-align: 0.5; }
element-icon { size: 1.4em; }
`,
        ),
      ];
    case 'wofi':
      return [
        file(
          '.config/wofi/style.css',
          `window { background-color: ${rgba(p.surface, look.panelOpacity)}; border: ${look.borderWidth}px solid ${p.border}; border-radius: ${look.radius}px; font-family: "${fonts.ui}"; font-size: ${fonts.size}pt; color: ${p.text}; }
#input { margin: 12px; background: ${p.raised}; color: ${p.text}; border: none; border-radius: ${Math.round(look.radius * 0.6)}px; }
#entry { padding: 8px 14px; } #entry:selected { background: ${p.accent}; } #entry:selected #text { color: ${p.accentText}; }
`,
        ),
      ];
    default:
      return [];
  }
}

function notifications(variant: Variant): OsFile[] {
  const { palette: p, look, fonts, context } = variant;
  const [vertical, horizontal] = context.config.shell.notificationPosition.split('-') as [string, string];
  const width = Math.max(1, look.borderWidth);
  switch (context.slots.notifications) {
    case 'mako':
      return [
        file(
          '.config/mako/config',
          `font=${fonts.ui} ${fonts.size}\nbackground-color=${p.surface}\ntext-color=${p.text}\nborder-color=${p.border}\nborder-size=${width}\nborder-radius=${look.radius}\npadding=14\nmargin=${look.gaps + 4}\nanchor=${vertical}-${horizontal}\ndefault-timeout=6000\nicon-path=/usr/share/icons/${iconThemeName(variant)}\n\n[urgency=critical]\nborder-color=${p.red}\ndefault-timeout=0\n`,
        ),
      ];
    case 'dunst':
      return [
        file(
          '.config/dunst/dunstrc',
          ini(
            {
              global: {
                font: `"${fonts.ui} ${fonts.size}"`,
                origin: context.config.shell.notificationPosition,
                offset: `(${look.gaps + 4}, ${look.gaps + 4})`,
                width: 360,
                corner_radius: look.radius,
                frame_width: width,
                frame_color: `"${p.border}"`,
                padding: 14,
                horizontal_padding: 16,
                icon_theme: `"${iconThemeName(variant)}"`,
                enable_recursive_icon_lookup: true,
                highlight: `"${p.accent}"`,
              },
              ...Object.fromEntries(
                [
                  ['low', p.surface, p.muted, p.border],
                  ['normal', p.surface, p.text, p.border],
                  ['critical', p.surface, p.text, p.red],
                ].map(([level, background, foreground, frame]) => [
                  `urgency_${level}`,
                  {
                    background: `"${background}"`,
                    foreground: `"${foreground}"`,
                    frame_color: `"${frame}"`,
                    timeout: level === 'critical' ? 0 : 6,
                  },
                ]),
              ),
            },
            ' = ',
          ),
        ),
      ];
    case 'swaync':
      return [
        file(
          '.config/swaync/config.json',
          JSON.stringify(
            {
              positionX: horizontal,
              positionY: vertical,
              'control-center-margin-top': look.gaps,
              'control-center-margin-right': look.gaps,
              'notification-icon-size': 48,
              timeout: 6,
              'fit-to-screen': false,
              'control-center-height': 640,
              widgets: ['title', 'dnd', 'volume', 'mpris', 'notifications'],
            },
            null,
            2,
          ),
        ),
        file(
          '.config/swaync/style.css',
          `* { font-family: "${fonts.ui}"; font-size: ${fonts.size}pt; }
.notification, .control-center { background: ${p.surface}; color: ${p.text}; border: ${width}px solid ${p.border}; border-radius: ${look.radius}px; }
.notification.critical { border-color: ${p.red}; } .summary { font-weight: 600; } .body { color: ${p.muted}; }
.widget-title button, .close-button { background: ${p.raised}; color: ${p.text}; border-radius: ${Math.round(look.radius * 0.6)}px; }
.widget-dnd switch:checked { background: ${p.accent}; }
`,
        ),
      ];
    default:
      return [];
  }
}

function locker(variant: Variant): OsFile[] {
  const { palette: p, look, fonts, wallpaper, context } = variant;
  const { lock } = look;
  const colour = (hex: string, alpha = 'ff') => `rgba(${bare(hex)}${alpha})`;
  const background =
    lock.background === 'wallpaper'
      ? `path = ${wallpaper}\n  blur_passes = ${Math.ceil(lock.blur / 6)}\n  blur_size = ${Math.min(12, lock.blur)}\n  brightness = 0.75`
      : `color = ${colour(p.background)}`;
  const label = (text: string, size: number, y: number) =>
    `label {\n  text = ${text}\n  color = ${colour(p.text)}\n  font_family = ${fonts.ui}\n  font_size = ${size}\n  position = 0, ${y}\n  halign = center\n  valign = center\n}`;
  switch (context.slots.locker) {
    case 'hyprlock':
      return [
        file(
          '.config/hypr/hyprlock.conf',
          [
            `background {\n  ${background}\n}`,
            ...(lock.clock === 'none' ? [] : [label('$TIME', lock.clock === 'large' ? 110 : 40, 150)]),
            ...(lock.message ? [label(lock.message.replaceAll('#', '##'), 16, 60)] : []),
            `input-field {\n  size = 300, 52\n  position = 0, -60\n  halign = center\n  valign = center\n  rounding = ${look.radius}\n  outline_thickness = ${Math.max(1, look.borderWidth)}\n  outer_color = ${colour(p.border)}\n  inner_color = ${colour(p.surface)}\n  font_color = ${colour(p.text)}\n  check_color = ${colour(p.accent)}\n  fail_color = ${colour(p.red)}\n  placeholder_text = Password\n}`,
            '',
          ].join('\n\n'),
        ),
      ];
    case 'swaylock':
      return [
        file(
          '.config/swaylock/config',
          [
            lock.background === 'wallpaper' ? `image=${wallpaper}\nscaling=fill` : '',
            `color=${bare(p.background)}`,
            `font=${fonts.ui}`,
            `inside-color=${bare(p.surface)}`,
            `ring-color=${bare(p.border)}`,
            `key-hl-color=${bare(p.accent)}`,
            `text-color=${bare(p.text)}`,
            `inside-ver-color=${bare(p.surface)}`,
            `ring-ver-color=${bare(p.accent)}`,
            `text-ver-color=${bare(p.text)}`,
            `inside-wrong-color=${bare(p.surface)}`,
            `ring-wrong-color=${bare(p.red)}`,
            `text-wrong-color=${bare(p.red)}`,
            'indicator-radius=90',
            'indicator-thickness=8',
            'line-uses-inside',
            '',
          ]
            .filter((entry, index, all) => entry || index === all.length - 1)
            .join('\n'),
        ),
      ];
    case 'gtklock':
      return [
        file(
          '.config/gtklock/style.css',
          `window { ${lock.background === 'wallpaper' ? `background-image: url("${wallpaper}"); background-size: cover;` : ''} background-color: ${p.background}; color: ${p.text}; font-family: "${fonts.ui}"; }\n#clock-label { font-size: ${lock.clock === 'large' ? 90 : lock.clock === 'small' ? 32 : 0}px; }\nentry { background: ${p.surface}; color: ${p.text}; border-radius: ${look.radius}px; border: 1px solid ${p.border}; }\n`,
        ),
      ];
    default:
      return [];
  }
}

export const parts: Target = (variant) => {
  const { slots } = variant.context;
  const bar = slots.bar === 'waybar' ? waybar(variant) : slots.bar === 'polybar' ? [polybar(variant)] : [];
  return {
    files: bar.length ? [script('/usr/bin/power-menu', SHELL['power-menu'])] : [],
    home: [...bar, ...launcher(variant), ...notifications(variant), ...locker(variant)],
  };
};
