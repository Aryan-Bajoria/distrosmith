import { file, ini } from '@distrosmith/core';
import { mix, rgba } from '../color.ts';
import { encodePng, circle, createImage, fill, line, paint, polygon, union, type Shape } from '../raster.ts';
import { parseHex } from '../color.ts';
import {
  cursorThemeName,
  gtkThemeName,
  iconThemeName,
  quoted,
  soundThemeName,
  panelPadding,
  type Target,
  type Variant,
} from '../variant.ts';

const colours = ({ palette: p }: Variant): string =>
  Object.entries({
    accent_color: p.accent,
    accent_bg_color: p.accent,
    accent_fg_color: p.accentText,
    destructive_color: p.red,
    destructive_bg_color: p.red,
    destructive_fg_color: p.background,
    success_color: p.green,
    warning_color: p.yellow,
    error_color: p.red,
    window_bg_color: p.background,
    window_fg_color: p.text,
    view_bg_color: p.surface,
    view_fg_color: p.text,
    headerbar_bg_color: p.surface,
    headerbar_fg_color: p.text,
    headerbar_border_color: p.border,
    headerbar_backdrop_color: p.background,
    sidebar_bg_color: mix(p.surface, p.raised, 0.5),
    sidebar_fg_color: p.text,
    sidebar_backdrop_color: p.background,
    secondary_sidebar_bg_color: p.surface,
    secondary_sidebar_fg_color: p.text,
    card_bg_color: p.raised,
    card_fg_color: p.text,
    dialog_bg_color: p.surface,
    dialog_fg_color: p.text,
    popover_bg_color: p.raised,
    popover_fg_color: p.text,
    shade_color: rgba('#000000', 0.2),
    borders: p.border,
    theme_bg_color: p.background,
    theme_fg_color: p.text,
    theme_base_color: p.surface,
    theme_text_color: p.text,
    theme_selected_bg_color: p.accent,
    theme_selected_fg_color: p.accentText,
    insensitive_fg_color: p.muted,
    insensitive_bg_color: p.background,
    theme_unfocused_bg_color: p.background,
    theme_unfocused_fg_color: p.muted,
    theme_unfocused_base_color: p.surface,
    unfocused_borders: p.border,
  })
    .map(([name, value]) => `@define-color ${name} ${value};`)
    .join('\n');

const windowShape = ({ look: { radius, density, buttonStyle }, palette }: Variant): string => {
  const inner = Math.max(0, Math.round(radius * 0.6));
  const dots = `windowcontrols > button.close, headerbar button.titlebutton.close { background: ${palette.red}; }
windowcontrols > button.minimize, headerbar button.titlebutton.minimize { background: ${palette.yellow}; }
windowcontrols > button.maximize, headerbar button.titlebutton.maximize { background: ${palette.green}; }
windowcontrols > button, headerbar button.titlebutton { min-width: 13px; min-height: 13px; padding: 0; margin: 0 4px; border-radius: 99px; color: transparent; -gtk-icon-size: 0; }`;
  return `button, entry, spinbutton, .card, menu, popover > contents { border-radius: ${inner}px; }
headerbar { min-height: ${32 + panelPadding[density] * 2}px; }
${buttonStyle === 'dots' ? dots : ''}`;
};

const gtk4 = (variant: Variant): string => `${colours(variant)}
window.csd { border-radius: ${variant.look.radius}px; }
${windowShape(variant)}
${variant.look.css.gtk}
`;

/** Adwaita restates its own colours for windows without focus, so every rule has to cover both. */
const rule = (selectors: string, declarations: Record<string, string>): string => {
  const everywhere = selectors
    .split(', ')
    .flatMap((selector) => [selector, `${selector}:backdrop`])
    .join(', ');
  return `${everywhere} { ${Object.entries(declarations)
    .map(([property, value]) => `${property}: ${value};`)
    .join(' ')} }`;
};

const gtk3 = (variant: Variant): string => {
  const { palette: p, look, dark } = variant;
  return `@import url("resource:///org/gtk/libgtk/theme/Adwaita/gtk-contained${dark ? '-dark' : ''}.css");
${colours(variant)}
${rule('window, .background, messagedialog .dialog-action-area, menubar, toolbar, .primary-toolbar, statusbar, notebook > stack:not(:only-child), viewport.frame, stacksidebar', { 'background-color': p.background, color: p.text })}
${rule('.view, textview, textview.view, textview text, .view text, iconview, treeview.view, list, notebook > header, calendar', { 'background-color': p.surface, color: p.text })}
${rule('.sidebar, placessidebar list, .sidebar .view, .sidebar treeview.view, .sidebar iconview', { 'background-color': mix(p.surface, p.raised, 0.5), color: p.text })}
${rule('headerbar, .titlebar', { background: p.surface, 'border-color': p.border, color: p.text, 'box-shadow': 'none' })}
${rule('notebook > header, toolbar, menubar, frame > border, separator, treeview.view header button', { 'border-color': p.border })}
separator { background: ${p.border}; }
${rule('XfdesktopIconView.view, XfdesktopIconView.view .label', { background: 'transparent', color: p.text, 'text-shadow': `0 1px 3px ${p.background}` })}
decoration, .titlebar:not(headerbar), headerbar:first-child:last-child { border-radius: ${look.radius}px ${look.radius}px 0 0; }
${rule('button, .dialog-action-area button', { background: p.raised, color: p.text, border: `1px solid ${p.border}`, 'box-shadow': 'none', 'text-shadow': 'none' })}
${rule('button.flat, toolbar button, scrollbar button, treeview.view header button, calendar.button', { background: 'transparent', 'border-color': 'transparent' })}
button:hover { background: ${mix(p.raised, p.accent, 0.18)}; }
${rule('button:disabled, entry:disabled, spinbutton:disabled, label:disabled', { color: p.muted })}
${rule('button:disabled, button:disabled:checked, headerbar button:disabled, entry:disabled, spinbutton:disabled:not(.vertical), switch:disabled', { background: p.surface, 'border-color': p.border })}
${rule('button:checked, headerbar stackswitcher button:checked, headerbar button.toggle:checked, button.suggested-action', { background: p.accent, color: p.accentText, 'border-color': p.accent })}
${rule('button.destructive-action', { background: p.red, color: p.background, 'border-color': p.red })}
${rule('entry, spinbutton:not(.vertical)', { background: p.surface, color: p.text, border: `1px solid ${p.border}`, 'box-shadow': 'none' })}
entry:focus { border-color: ${p.accent}; box-shadow: none; }
${rule('menu, .menu, .context-menu, popover.background, tooltip.background', { background: p.raised, color: p.text, 'border-color': p.border })}
${rule('scrollbar, scrollbar trough', { 'background-color': 'transparent', 'border-color': 'transparent' })}
${rule('scrollbar slider', { 'background-color': mix(p.muted, p.background, 0.35) })}
${rule('scale trough, progressbar trough, levelbar trough, switch', { background: p.raised, 'border-color': p.border })}
${rule('switch:checked, scale highlight, progressbar progress, levelbar block.filled', { background: p.accent, 'border-color': p.accent })}
${rule('switch:disabled slider, scale slider:disabled, scale:disabled slider', { background: p.muted, 'border-color': p.border })}
${rule('switch slider, scale slider:not(:disabled)', { background: p.text, 'border-color': p.border })}
${rule('check, radio', { background: p.surface, 'border-color': p.muted, color: p.accentText })}
${rule('check:checked, radio:checked, check:indeterminate, radio:indeterminate', { background: p.accent, 'border-color': p.accent })}
${Object.entries({ top: '0 -3px', bottom: '0 3px', left: '-3px 0', right: '3px 0' })
  .map(([side, offset]) =>
    rule(`notebook > header.${side} > tabs > tab:checked`, {
      color: p.text,
      'box-shadow': `inset ${offset} ${p.accent}`,
    }),
  )
  .join('\n')}
${rule('*:link, link, button.link:link, button.link:link label', { color: p.accent })}
${rule('menuitem:hover, menubar > menuitem:hover, row:selected, .view:selected, iconview:selected, treeview.view:selected, .sidebar .view:selected, .sidebar treeview.view:selected, calendar:selected, text selection, entry selection, *:selected, selection', { 'background-color': p.accent, color: p.accentText })}
${windowShape(variant).replace(/-gtk-icon-size: 0;/g, '')}
${look.css.gtk}
`;
};

const gnomeShell = ({
  palette: p,
  look,
  fonts,
  dark,
}: Variant): string => `@import url("resource:///org/gnome/shell/theme/gnome-shell-${dark ? 'dark' : 'light'}.css");
stage { font-family: "${fonts.ui}"; font-size: ${fonts.size}pt; color: ${p.text}; }
#panel { background-color: ${rgba(p.background, look.panelOpacity)}; color: ${p.text}; }
#overviewGroup { background-color: ${mix(p.background, p.surface, 0.5)}; }
#panel .panel-button { color: ${p.text}; }
.popup-menu-content, .quick-settings, .candidate-popup-content, .modal-dialog, .notification-banner, .message {
  background-color: ${p.surface}; color: ${p.text}; border-radius: ${look.radius}px; }
.quick-toggle, .button, .message-list-clear-button { background-color: ${p.raised}; color: ${p.text}; border-radius: ${Math.round(look.radius * 0.75)}px; }
.quick-toggle:checked, .button:default, .calendar-day.calendar-today, .popup-menu-item:active { background-color: ${p.accent}; color: ${p.accentText}; }
.slider { -barlevel-active-background-color: ${p.accent}; }
#dash .dash-background, .workspace-background { background-color: ${rgba(p.surface, look.panelOpacity)}; border-radius: ${look.radius}px; }
.app-folder { background-color: ${p.raised}; }
.search-entry { background-color: ${p.raised}; border-radius: ${look.radius}px; color: ${p.text}; }
`;

const solid = (width: number, height: number, colour: string) => () =>
  encodePng(fill(createImage(width, height), parseHex(colour)));

/** Xfwm4 draws its frame from images, so they are rendered here. */
const xfwm = (variant: Variant) => {
  const { palette: p, look, id } = variant;
  const height = 24 + panelPadding[look.density];
  const border = Math.max(1, look.borderWidth);
  const at = (name: string) => `/usr/share/themes/${id}/xfwm4/${name}`;
  const glyphs: Record<string, Shape> = {
    close: union(line(6, 6, 14, 14, 1.8), line(14, 6, 6, 14, 1.8)),
    hide: line(5.5, 12, 14.5, 12, 1.8),
    maximize: (x, y) =>
      Math.abs(
        polygon([
          [6, 6],
          [14, 6],
          [14, 14],
          [6, 14],
        ])(x, y),
      ) - 0.8,
    menu: union(...[6, 10, 14].map((y) => line(5, y, 15, y, 1.6))),
  };
  const dotColours: Record<string, string> = {
    close: p.red,
    hide: p.yellow,
    maximize: p.green,
    menu: p.muted,
  };
  const button = (name: string, state: string) => () => {
    const image = createImage(24, height);
    const offset =
      (shape: Shape): Shape =>
      (x, y) =>
        shape(x - 2, y - (height - 20) / 2);
    const colour = state === 'inactive' ? p.muted : p.text;
    if (look.buttonStyle === 'none') return encodePng(image);
    if (look.buttonStyle === 'dots')
      return encodePng(
        paint(
          image,
          offset(circle(10, 10, 6)),
          parseHex(state === 'inactive' ? p.border : dotColours[name]!),
        ),
      );
    if (state === 'prelight' || state === 'pressed')
      paint(image, offset(circle(10, 10, 9.5)), parseHex(name === 'close' ? p.red : p.raised));
    return encodePng(paint(image, offset(glyphs[name]!), parseHex(colour)));
  };
  const corner = (side: 'left' | 'right', active: boolean) => () => {
    const size = Math.max(border, Math.min(look.radius, height));
    const image = createImage(size, height);
    const [cx, direction] = side === 'left' ? [size, 1] : [0, -1];
    const inside: Shape = (x, y) =>
      y < size && (cx - x) * direction > 0 ? Math.hypot(x - cx, y - size) - size : -1;
    return encodePng(paint(image, inside, parseHex(active ? p.surface : p.background)));
  };
  const states = [
    ['active', p.accent],
    ['inactive', p.border],
  ] as const;
  return [
    file(
      at('themerc'),
      ini({
        '': {
          active_text_color: p.text,
          inactive_text_color: p.muted,
          title_shadow_active: false,
          title_shadow_inactive: false,
          full_width_title: true,
          title_vertical_offset_active: 0,
          button_offset: 4,
          button_spacing: 2,
          shadow_delta_height: 2,
          shadow_delta_width: 0,
          shadow_opacity: look.shadow > 0 ? 45 : 0,
          title_alignment: 'center',
        },
      }),
    ),
    ...states.flatMap(([state, edge]) => [
      ...[1, 2, 3, 4, 5].map((part) =>
        file(
          at(`title-${part}-${state}.png`),
          solid(4, height, state === 'active' ? p.surface : p.background),
        ),
      ),
      file(at(`top-left-${state}.png`), corner('left', state === 'active')),
      file(at(`top-right-${state}.png`), corner('right', state === 'active')),
      file(at(`left-${state}.png`), solid(border, 4, edge)),
      file(at(`right-${state}.png`), solid(border, 4, edge)),
      file(at(`bottom-${state}.png`), solid(4, border, edge)),
      file(at(`bottom-left-${state}.png`), solid(border, border, edge)),
      file(at(`bottom-right-${state}.png`), solid(border, border, edge)),
    ]),
    ...Object.keys(glyphs).flatMap((name) =>
      ['active', 'inactive', 'prelight', 'pressed'].map((state) =>
        file(at(`${name}-${state}.png`), button(name, state)),
      ),
    ),
  ];
};

export const buttonLayout = ({ look: { buttonSide, buttonStyle } }: Variant): string =>
  buttonStyle === 'none'
    ? ':'
    : buttonSide === 'left'
      ? 'close,minimize,maximize:'
      : ':minimize,maximize,close';

export const gtk: Target = (variant) => {
  const { id, look, dark, fonts, context, wallpaper } = variant;
  const generated = look.gtkTheme === 'generated';
  const theme = gtkThemeName(variant);
  const settings = ini({
    Settings: {
      'gtk-theme-name': theme,
      'gtk-icon-theme-name': iconThemeName(variant),
      'gtk-cursor-theme-name': cursorThemeName(variant),
      'gtk-cursor-theme-size': look.cursorSize,
      'gtk-font-name': `${fonts.ui} ${fonts.size}`,
      'gtk-application-prefer-dark-theme': dark ? 1 : 0,
      'gtk-decoration-layout': buttonLayout(variant),
      'gtk-sound-theme-name': soundThemeName(variant),
      'gtk-enable-animations': look.animation === 'none' ? 0 : 1,
      'gtk-xft-hinting': look.fonts.hinting === 'none' ? 0 : 1,
      'gtk-xft-hintstyle': `hint${look.fonts.hinting}`,
      'gtk-xft-rgba': look.fonts.subpixel ? 'rgb' : 'none',
    },
  });
  const directory = `/usr/share/themes/${id}`;
  const iface = 'org/gnome/desktop/interface';
  const scheme = quoted(dark ? 'prefer-dark' : 'prefer-light');
  return {
    files: generated
      ? [
          file(
            `${directory}/index.theme`,
            ini({
              'Desktop Entry': { Type: 'X-GNOME-Metatheme', Name: variant.title, Encoding: 'UTF-8' },
              'X-GNOME-Metatheme': {
                GtkTheme: id,
                MetacityTheme: id,
                IconTheme: iconThemeName(variant),
                CursorTheme: cursorThemeName(variant),
              },
            }),
          ),
          file(`${directory}/gtk-3.0/gtk.css`, gtk3(variant)),
          file(`${directory}/gtk-4.0/gtk.css`, gtk4(variant)),
          ...(context.desktops.some(({ id: desktop }) => desktop === 'gnome')
            ? [file(`${directory}/gnome-shell/gnome-shell.css`, gnomeShell(variant))]
            : []),
          ...(context.desktops.some(({ id: desktop }) => desktop === 'xfce') ? xfwm(variant) : []),
        ]
      : [],
    home: [
      file('.config/gtk-3.0/settings.ini', settings),
      file('.config/gtk-4.0/settings.ini', settings),
      ...(generated ? [file('.config/gtk-4.0/gtk.css', gtk4(variant))] : []),
    ],
    dconf: {
      [`${iface}/gtk-theme`]: quoted(theme),
      [`${iface}/icon-theme`]: quoted(iconThemeName(variant)),
      [`${iface}/cursor-theme`]: quoted(cursorThemeName(variant)),
      [`${iface}/cursor-size`]: String(look.cursorSize),
      [`${iface}/color-scheme`]: scheme,
      'org/x/apps/portal/color-scheme': scheme,
      [`${iface}/font-name`]: quoted(`${fonts.ui} ${fonts.size}`),
      [`${iface}/document-font-name`]: quoted(`${fonts.ui} ${fonts.size}`),
      [`${iface}/monospace-font-name`]: quoted(`${fonts.mono} ${fonts.size}`),
      [`${iface}/font-hinting`]: quoted(look.fonts.hinting),
      [`${iface}/font-antialiasing`]: quoted(look.fonts.subpixel ? 'rgba' : 'grayscale'),
      [`${iface}/enable-animations`]: String(look.animation !== 'none'),
      'org/gnome/desktop/wm/preferences/button-layout': quoted(buttonLayout(variant)),
      'org/gnome/desktop/wm/preferences/titlebar-font': quoted(`${fonts.ui} Bold ${fonts.size}`),
      'org/gnome/desktop/sound/theme-name': quoted(soundThemeName(variant)),
      'org/gnome/desktop/sound/event-sounds': 'true',
      'org/gnome/desktop/background/picture-uri': quoted(`file://${wallpaper}`),
      'org/gnome/desktop/background/picture-uri-dark': quoted(`file://${wallpaper}`),
      'org/gnome/desktop/screensaver/picture-uri': quoted(`file://${wallpaper}`),
      ...(generated ? { 'org/gnome/shell/extensions/user-theme/name': quoted(id) } : {}),
      'org/cinnamon/desktop/interface/gtk-theme': quoted(theme),
      'org/cinnamon/desktop/interface/icon-theme': quoted(iconThemeName(variant)),
      'org/cinnamon/desktop/interface/cursor-theme': quoted(cursorThemeName(variant)),
      'org/cinnamon/desktop/interface/font-name': quoted(`${fonts.ui} ${fonts.size}`),
      'org/cinnamon/desktop/background/picture-uri': quoted(`file://${wallpaper}`),
      'org/cinnamon/desktop/wm/preferences/button-layout': quoted(buttonLayout(variant)),
    },
  };
};
