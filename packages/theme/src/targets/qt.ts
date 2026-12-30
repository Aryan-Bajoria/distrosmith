import { file, ini, type OsFile } from '@distrosmith/core';
import { mix, rgbList } from '../color.ts';
import {
  qtFont,
  adoptedTheme,
  cursorThemeName,
  iconThemeName,
  quoted,
  type Target,
  type Variant,
} from '../variant.ts';

const ANIMATION_FACTOR = { none: 0, quick: 0.5, smooth: 1, springy: 1.2 };

function kdeColours({ palette: p, title }: Variant): string {
  const set = (background: string, alternate = background) => ({
    BackgroundNormal: rgbList(background),
    BackgroundAlternate: rgbList(alternate),
    ForegroundNormal: rgbList(p.text),
    ForegroundInactive: rgbList(p.muted),
    ForegroundActive: rgbList(p.accent),
    ForegroundLink: rgbList(p.blue),
    ForegroundVisited: rgbList(p.magenta),
    ForegroundNegative: rgbList(p.red),
    ForegroundNeutral: rgbList(p.yellow),
    ForegroundPositive: rgbList(p.green),
    DecorationFocus: rgbList(p.accent),
    DecorationHover: rgbList(p.accent),
  });
  return ini({
    General: { Name: title, ColorScheme: title.replaceAll(' ', ''), AccentColor: rgbList(p.accent) },
    'Colors:Window': set(p.background, p.surface),
    'Colors:View': set(p.surface, mix(p.surface, p.raised, 0.4)),
    'Colors:Button': set(p.raised),
    'Colors:Tooltip': set(p.raised),
    'Colors:Header': set(p.surface, p.background),
    'Colors:Complementary': set(p.background, p.surface),
    'Colors:Selection': {
      ...set(p.accent),
      ForegroundNormal: rgbList(p.accentText),
      ForegroundInactive: rgbList(p.accentText),
    },
    // Without this KDE tints the palette of every window that is not in front.
    'ColorEffects:Inactive': { Enable: false, ChangeSelectionColor: false },
    WM: {
      activeBackground: rgbList(p.surface),
      activeForeground: rgbList(p.text),
      inactiveBackground: rgbList(p.background),
      inactiveForeground: rgbList(p.muted),
    },
  });
}

/** Qt palette order used by qt5ct and qt6ct. */
function ctPalette({ palette: p }: Variant): string {
  const roles = (text: string) =>
    [
      text,
      p.raised,
      mix(p.raised, p.text, 0.15),
      mix(p.raised, p.text, 0.08),
      p.background,
      p.border,
      text,
      p.text,
      text,
      p.surface,
      p.background,
      '#000000',
      p.accent,
      p.accentText,
      p.blue,
      p.magenta,
      mix(p.surface, p.raised, 0.4),
      p.background,
      p.raised,
      p.text,
      p.muted,
      p.accent,
    ]
      .map((colour) => `#ff${colour.slice(1)}`)
      .join(', ');
  return ini({
    ColorScheme: {
      active_colors: roles(p.text),
      inactive_colors: roles(p.text),
      disabled_colors: roles(p.muted),
    },
  });
}

type Box = { id: string; fill: string; stroke: string };

/** Kvantum looks elements up by name: an interior and eight frame pieces per state. */
function kvantumSvg({ palette: p, look }: Variant): string {
  const states = (prefix: string, normal: string, stroke = p.border): Box[] => [
    { id: `${prefix}-normal`, fill: normal, stroke },
    { id: `${prefix}-focused`, fill: mix(normal, p.accent, 0.18), stroke: p.accent },
    { id: `${prefix}-pressed`, fill: mix(normal, p.accent, 0.4), stroke: p.accent },
    { id: `${prefix}-toggled`, fill: p.accent, stroke: p.accent },
    { id: `${prefix}-disabled`, fill: mix(normal, p.background, 0.5), stroke: p.border },
  ];
  const boxes = [
    ...states('button', p.raised),
    ...states('lineedit', p.surface),
    ...states('combo', p.raised),
    ...states('tab', p.surface),
    ...states('itemview', p.surface, 'none'),
    ...states('menuitem', p.raised, 'none'),
    ...states('scrollbarslider', p.border, 'none'),
    ...states('progress', p.raised),
    ...states('progress-pattern', p.accent, p.accent),
    ...states('slidercursor', p.accent, p.accent),
    ...states('group', p.surface),
    ...states('header', p.surface),
    ...states('toolbar', p.surface, 'none'),
    { id: 'menu-normal', fill: p.raised, stroke: p.border },
    { id: 'tooltip-normal', fill: p.raised, stroke: p.border },
    { id: 'window-normal', fill: p.background, stroke: 'none' },
    { id: 'common-normal', fill: p.surface, stroke: p.border },
  ];
  const r = Math.max(2, Math.min(12, Math.round(look.radius * 0.6)));
  const arc = (id: string, x: number, y: number, box: Box) =>
    `<path id="${box.id}-${id}" fill="${box.fill}" stroke="${box.stroke}" d="M${x} ${y}m0 ${r}a${r} ${r} 0 0 1 ${r} -${r}v${r}z"/>`;
  const piece = (box: Box, index: number) => {
    const [x, y] = [(index % 12) * 60, Math.floor(index / 12) * 60];
    const rect = (name: string, dx: number, dy: number, w: number, h: number) =>
      `<rect id="${box.id}${name && `-${name}`}" x="${x + dx}" y="${y + dy}" width="${w}" height="${h}" fill="${box.fill}"/>`;
    const rotate = (name: string, dx: number, dy: number, angle: number) =>
      `<g transform="rotate(${angle} ${x + dx + r / 2} ${y + dy + r / 2})">${arc(name, x + dx, y + dy, box)}</g>`;
    return [
      rect('', r, r, 30, 30),
      rect('top', r, 0, 30, r),
      rect('bottom', r, 30 + r, 30, r),
      rect('left', 0, r, r, 30),
      rect('right', 30 + r, r, r, 30),
      arc('topleft', x, y, box),
      rotate('topright', 30 + r, 0, 90),
      rotate('bottomright', 30 + r, 30 + r, 180),
      rotate('bottomleft', 0, 30 + r, 270),
    ].join('');
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="${Math.ceil(boxes.length / 12) * 60}">${boxes.map(piece).join('\n')}</svg>\n`;
}

function kvantumConfig({ palette: p, look, title }: Variant): string {
  const r = Math.max(2, Math.min(12, Math.round(look.radius * 0.6)));
  const frame = (element: string, text = p.text) => ({
    frame: true,
    'frame.element': element,
    'frame.top': r,
    'frame.bottom': r,
    'frame.left': r,
    'frame.right': r,
    interior: true,
    'interior.element': element,
    'text.normal.color': text,
    'text.focus.color': p.text,
    'text.press.color': p.text,
    'text.toggle.color': p.accentText,
  });
  return ini({
    '%General': {
      author: 'Distrosmith',
      comment: title,
      translucent_windows: look.windowOpacity < 1,
      reduce_window_opacity: Math.round((1 - look.windowOpacity) * 100),
      blurring: look.blur > 0,
      popup_blurring: look.blur > 0,
      composite: true,
      animate_states: look.animation !== 'none',
      layout_spacing: { compact: 3, normal: 5, roomy: 8 }[look.density],
    },
    GeneralColors: {
      'window.color': p.background,
      'base.color': p.surface,
      'alt.base.color': mix(p.surface, p.raised, 0.4),
      'button.color': p.raised,
      'light.color': mix(p.raised, p.text, 0.15),
      'mid.light.color': p.raised,
      'dark.color': p.background,
      'mid.color': p.border,
      'highlight.color': p.accent,
      'inactive.highlight.color': mix(p.accent, p.background, 0.4),
      'text.color': p.text,
      'window.text.color': p.text,
      'button.text.color': p.text,
      'disabled.text.color': p.muted,
      'tooltip.text.color': p.text,
      'highlight.text.color': p.accentText,
      'link.color': p.blue,
      'link.visited.color': p.magenta,
    },
    PanelButtonCommand: frame('button'),
    ComboBox: frame('combo'),
    LineEdit: frame('lineedit'),
    Tab: frame('tab'),
    GroupBox: frame('group'),
    ItemView: frame('itemview'),
    MenuItem: frame('menuitem'),
    Menu: frame('menu'),
    ToolTip: frame('tooltip'),
    ScrollbarSlider: frame('scrollbarslider'),
    Progressbar: frame('progress'),
    ProgressbarContents: frame('progress-pattern'),
    SliderCursor: frame('slidercursor'),
    HeaderSection: frame('header'),
    Toolbar: frame('toolbar'),
    Window: { interior: true, 'interior.element': 'window' },
  });
}

export const qt: Target = (variant) => {
  const { look, id, title, fonts, dark, context, palette: p, wallpaper } = variant;
  if (look.qtTheme === 'system') return {};
  const kde = context.desktops.some(({ id: desktop }) => desktop === 'kde');
  const kvantum = look.qtTheme === 'kvantum';
  const uiFont = qtFont(fonts.ui, fonts.size);
  const monoFont = qtFont(fonts.mono, fonts.size);
  const scheme = title.replaceAll(' ', '');
  const style = kvantum ? `kvantum${dark ? '-dark' : ''}` : kde ? 'Breeze' : 'Fusion';
  const buttons = { left: ['XIA', 'M'], right: ['M', 'IAX'] }[look.buttonSide];
  const files: OsFile[] = [
    file(`/usr/share/color-schemes/${scheme}.colors`, kdeColours(variant)),
    file(`/usr/share/qt6ct/colors/${id}.conf`, ctPalette(variant)),
    ...(kvantum
      ? [
          file(`/usr/share/Kvantum/${id}/${id}.kvconfig`, kvantumConfig(variant)),
          file(`/usr/share/Kvantum/${id}/${id}.svg`, kvantumSvg(variant)),
        ]
      : []),
  ];
  const home: OsFile[] = [
    file(
      '.config/qt6ct/qt6ct.conf',
      ini({
        Appearance: {
          color_scheme_path: `/usr/share/qt6ct/colors/${id}.conf`,
          custom_palette: true,
          icon_theme: iconThemeName(variant),
          style,
          standard_dialogs: 'xdgdesktopportal',
        },
        Fonts: { fixed: `"${monoFont}"`, general: `"${uiFont}"` },
      }),
    ),
    ...(kvantum
      ? [
          file(
            '.config/Kvantum/kvantum.kvconfig',
            ini({ General: { theme: adoptedTheme(look, 'kvantum') ?? id } }),
          ),
        ]
      : []),
  ];
  if (kde) {
    const aurorae = adoptedTheme(look, 'aurorae');
    home.push(
      file(
        '.config/kdeglobals',
        `${kdeColours(variant)}\n${ini({
          KDE: {
            LookAndFeelPackage: id,
            widgetStyle: style,
            AnimationDurationFactor: ANIMATION_FACTOR[look.animation],
            SingleClick: look.fileManager.singleClick,
            contrast: 4,
          },
          Icons: { Theme: iconThemeName(variant) },
          Sounds: { Theme: context.config.identity.id, Enable: true },
          WM: { activeFont: uiFont },
        })}`.replace(
          /\[General\]\n/,
          `[General]\nfont=${uiFont}\nfixed=${monoFont}\nmenuFont=${uiFont}\ntoolBarFont=${uiFont}\nsmallestReadableFont=${uiFont}\n`,
        ),
      ),
      file(
        '.config/kwinrc',
        ini({
          'org.kde.kdecoration2': {
            ...(aurorae
              ? { library: 'org.kde.kwin.aurorae', theme: `__aurorae__svg__${aurorae}` }
              : { library: 'org.kde.breeze', theme: 'Breeze' }),
            ButtonsOnLeft: look.buttonStyle === 'none' ? '' : buttons[0]!,
            ButtonsOnRight: look.buttonStyle === 'none' ? '' : buttons[1]!,
            BorderSizeAuto: false,
            BorderSize: look.borderWidth === 0 ? 'None' : look.borderWidth < 3 ? 'Tiny' : 'Normal',
          },
          Plugins: {
            blurEnabled: look.blur > 0,
            contrastEnabled: look.blur > 0,
            wobblywindowsEnabled: look.animation === 'springy',
          },
          'Effect-blur': {
            BlurStrength: Math.min(15, Math.max(1, Math.round(look.blur * 0.7))),
            NoiseStrength: 2,
          },
          Desktops: { Number: context.config.shell.workspaces, Rows: 1 },
        }),
      ),
      file(
        '.config/breezerc',
        ini({
          Common: {
            ShadowSize:
              look.shadow === 0
                ? 'ShadowNone'
                : look.shadow < 20
                  ? 'ShadowSmall'
                  : look.shadow < 40
                    ? 'ShadowMedium'
                    : 'ShadowLarge',
          },
          Windeco: {
            ButtonSize: { compact: 'ButtonSmall', normal: 'ButtonDefault', roomy: 'ButtonLarge' }[
              look.density
            ],
            TitleAlignment: 'AlignCenter',
          },
        }),
      ),
      file(
        '.config/kcminputrc',
        ini({ Mouse: { cursorTheme: cursorThemeName(variant), cursorSize: look.cursorSize } }),
      ),
      file('.config/plasmarc', ini({ Theme: { name: adoptedTheme(look, 'plasma') ?? 'default' } })),
      file(
        '.config/kscreenlockerrc',
        `[Greeter]\nTheme=org.kde.breeze.desktop\n\n[Greeter][Wallpaper][org.kde.image][General]\nImage=file://${wallpaper}\n`,
      ),
    );
  }
  return {
    files,
    home,
    dconf: { 'org/gnome/desktop/interface/accent-color': quoted(nearestGnomeAccent(p.accent)) },
  };
};

const GNOME_ACCENTS = {
  blue: '#3584e4',
  teal: '#2190a4',
  green: '#3a944a',
  yellow: '#c88800',
  orange: '#ed5b00',
  red: '#e62d42',
  pink: '#d56199',
  purple: '#9141ac',
  slate: '#6f8396',
};
export function nearestGnomeAccent(colour: string): string {
  const parts = rgbList(colour).split(',').map(Number);
  const distance = (hex: string) =>
    Math.hypot(
      ...rgbList(hex)
        .split(',')
        .map((value, i) => Number(value) - parts[i]!),
    );
  return Object.entries(GNOME_ACCENTS).sort(([, a], [, b]) => distance(a) - distance(b))[0]![0];
}
