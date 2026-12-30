import { file } from '@distrosmith/core';
import { ansi } from './terminals.ts';
import {
  cursorThemeName,
  gtkThemeName,
  iconThemeName,
  panelPadding,
  quoted,
  type Target,
  type Variant,
} from '../variant.ts';
import { pinnedFiles } from './desktops.ts';
import { customShortcuts, nativeKeys } from './nativeKeys.ts';
import { buttonLayout } from './gtk.ts';

/** Marco draws its frames from this description. Only what differs between states is spelled out. */
function frames({ palette: p, look, title }: Variant): string {
  const states = {
    normal: { fill: p.surface, text: p.text, edge: p.accent },
    inactive: { fill: p.background, text: p.muted, edge: p.border },
  };
  const glyphs: Record<string, string> = {
    close:
      '<line color="C" x1="width/2-4" y1="height/2-4" x2="width/2+4" y2="height/2+4" width="2"/><line color="C" x1="width/2-4" y1="height/2+4" x2="width/2+4" y2="height/2-4" width="2"/>',
    maximize: '<rectangle color="C" x="width/2-4" y="height/2-4" width="8" height="8"/>',
    minimize: '<line color="C" x1="width/2-4" y1="height/2+3" x2="width/2+4" y2="height/2+3" width="2"/>',
    menu: [-3, 0, 3]
      .map(
        (y) =>
          `<line color="C" x1="width/2-5" y1="height/2${y < 0 ? y : `+${y}`}" x2="width/2+5" y2="height/2${y < 0 ? y : `+${y}`}"/>`,
      )
      .join(''),
  };
  const dots: Record<string, string> = { close: p.red, maximize: p.green, minimize: p.yellow, menu: p.muted };
  const circle = (colour: string, size: number) =>
    `<arc color="${colour}" filled="true" x="(width-${size})/2" y="(height-${size})/2" width="${size}" height="${size}" start_angle="0" extent_angle="360"/>`;
  const button = (name: string, state: 'normal' | 'inactive' | 'prelight') => {
    if (look.buttonStyle === 'dots') return circle(state === 'inactive' ? p.border : dots[name]!, 12);
    return `${state === 'prelight' ? circle(name === 'close' ? p.red : p.raised, 20) : ''}${glyphs[name]!.replaceAll('"C"', `"${state === 'inactive' ? p.muted : p.text}"`)}`;
  };
  const border = Math.max(1, look.borderWidth);
  const ops = Object.entries(states).flatMap(([state, { fill, text, edge }]) => [
    `<draw_ops name="frame_${state}"><rectangle color="${fill}" filled="true" x="0" y="0" width="width" height="height"/><rectangle color="${edge}" x="0" y="0" width="width-1" height="height-1"/></draw_ops>`,
    `<draw_ops name="title_${state}"><title color="${text}" x="((width-title_width)/2) \`max\` 4" y="(height-title_height)/2"/></draw_ops>`,
  ]);
  const buttonOps = Object.keys(glyphs).flatMap((name) =>
    (['normal', 'inactive', 'prelight'] as const).map(
      (state) => `<draw_ops name="${name}_${state}">${button(name, state)}</draw_ops>`,
    ),
  );
  const style = (
    state: string,
  ) => `<frame_style name="${state}" geometry="normal"><piece position="entire_background" draw_ops="frame_${state}"/><piece position="title" draw_ops="title_${state}"/>
${Object.keys(glyphs)
  .flatMap((name) =>
    (['normal', 'pressed', 'prelight'] as const).map(
      (press) =>
        `<button function="${name}" state="${press}" draw_ops="${name}_${press !== 'normal' ? 'prelight' : state}"/>`,
    ),
  )
  .join('\n')}
</frame_style>`;
  const height = 6 + panelPadding[look.density];
  return `<?xml version="1.0"?>
<metacity_theme>
<info><name>${title.replace(/[&<>]/g, ' ')}</name><author>Distrosmith</author><copyright>None</copyright><date>None</date><description>Generated</description></info>
<frame_geometry name="normal" rounded_top_left="${look.radius > 0}" rounded_top_right="${look.radius > 0}">
<distance name="left_width" value="${border}"/><distance name="right_width" value="${border}"/><distance name="bottom_height" value="${border}"/>
<distance name="left_titlebar_edge" value="6"/><distance name="right_titlebar_edge" value="6"/><distance name="title_vertical_pad" value="${height}"/>
<distance name="button_width" value="24"/><distance name="button_height" value="24"/>
<border name="title_border" left="4" right="4" top="0" bottom="0"/><border name="button_border" left="1" right="1" top="2" bottom="2"/>
</frame_geometry>
${[...ops, ...buttonOps].join('\n')}
${Object.keys(states).map(style).join('\n')}
<frame_style_set name="all">
<frame focus="yes" state="normal" resize="both" style="normal"/><frame focus="no" state="normal" resize="both" style="inactive"/>
${['maximized', 'shaded', 'maximized_and_shaded'].flatMap((state) => ['yes', 'no'].map((focus) => `<frame focus="${focus}" state="${state}" style="${focus === 'yes' ? 'normal' : 'inactive'}"/>`)).join('\n')}
</frame_style_set>
${['normal', 'dialog', 'modal_dialog', 'menu', 'utility', 'border'].map((type) => `<window type="${type}" style_set="all"/>`).join('\n')}
</metacity_theme>
`;
}

/**
 * One bar with the menu, pinned programs, windows, workspaces, tray and clock. These are ordinary settings
 * because MATE looks for layout files only in its own folder, which NixOS keeps read-only.
 */
function panel(variant: Variant): Record<string, string> {
  const { shell } = variant.context.config;
  const applet = (iid: string) => ({ 'object-type': quoted('applet'), 'applet-iid': quoted(iid) });
  const start = {
    menu: { 'object-type': quoted('menu'), 'use-menu-path': 'false', 'has-arrow': 'false' },
    ...Object.fromEntries(
      pinnedFiles(variant).map((path, i) => [
        `launcher-${i}`,
        {
          'object-type': quoted('launcher'),
          'launcher-location': quoted(`/usr/share/applications/${path}`),
        },
      ]),
    ),
    'window-list': applet('WnckletFactory::WindowListApplet'),
  };
  const end = {
    clock: applet('ClockAppletFactory::ClockApplet'),
    'notification-area': applet('NotificationAreaAppletFactory::NotificationArea'),
    workspaces: applet('WnckletFactory::WorkspaceSwitcherApplet'),
  };
  const place = (objects: Record<string, Record<string, string>>, atEnd: boolean) =>
    Object.entries(objects).flatMap(([name, settings], i) =>
      Object.entries({
        ...settings,
        'toplevel-id': quoted('bar'),
        position: String(i * 10),
        'panel-right-stick': String(atEnd),
        locked: 'true',
      }).map(([key, value]) => [`org/mate/panel/objects/${name}/${key}`, value]),
    );
  const names = Object.keys({ ...start, ...end });
  return {
    'org/mate/panel/general/toplevel-id-list': `[${quoted('bar')}]`,
    'org/mate/panel/general/object-id-list': `[${names.map(quoted).join(', ')}]`,
    'org/mate/panel/toplevels/bar/expand': 'true',
    'org/mate/panel/toplevels/bar/orientation': quoted(shell.barPosition),
    'org/mate/panel/toplevels/bar/size': String(shell.barHeight),
    ...Object.fromEntries([...place(start, false), ...place(end, true)]),
  };
}

export const mate: Target = (variant) => {
  const { id, look, fonts, palette: p, wallpaper, context } = variant;
  if (!context.desktops.some((desktop) => desktop.id === 'mate')) return {};
  const { shell } = context.config;
  const generated = look.gtkTheme === 'generated';
  const terminal = 'org/mate/terminal/profiles/default';
  const font = quoted(`${fonts.ui} ${fonts.size}`);
  return {
    files: [
      ...(generated
        ? [file(`/usr/share/themes/${id}/metacity-1/metacity-theme-1.xml`, frames(variant))]
        : []),
    ],
    dconf: {
      'org/mate/desktop/interface/gtk-theme': quoted(gtkThemeName(variant)),
      'org/mate/desktop/interface/icon-theme': quoted(iconThemeName(variant)),
      'org/mate/desktop/interface/font-name': font,
      'org/mate/desktop/interface/document-font-name': font,
      'org/mate/desktop/interface/monospace-font-name': quoted(`${fonts.mono} ${fonts.size}`),
      'org/mate/caja/desktop/font': font,
      'org/mate/desktop/peripherals/mouse/cursor-theme': quoted(cursorThemeName(variant)),
      'org/mate/desktop/peripherals/mouse/cursor-size': String(look.cursorSize),
      'org/mate/desktop/background/picture-filename': quoted(wallpaper),
      'org/mate/desktop/background/picture-options': quoted('zoom'),
      ...(generated ? { 'org/mate/marco/general/theme': quoted(id) } : {}),
      'org/mate/marco/general/button-layout': quoted(buttonLayout(variant)),
      'org/mate/marco/general/titlebar-font': quoted(`${fonts.ui} Bold ${fonts.size}`),
      'org/mate/marco/general/num-workspaces': String(shell.workspaces),
      'org/mate/marco/general/compositing-manager': String(look.shadow > 0),
      ...panel(variant),
      'org/mate/desktop/peripherals/touchpad/natural-scroll': String(shell.naturalScroll),
      [`${terminal}/use-theme-colors`]: 'false',
      [`${terminal}/background-color`]: quoted(p.background),
      [`${terminal}/foreground-color`]: quoted(p.text),
      [`${terminal}/bold-color`]: quoted(p.text),
      [`${terminal}/palette`]: quoted(ansi(p).join(':')),
      [`${terminal}/use-system-font`]: 'false',
      [`${terminal}/font`]: quoted(`${fonts.mono} ${fonts.size}`),
      [`${terminal}/default-show-menubar`]: 'false',
      ...nativeKeys(variant, 'mate'),
      ...Object.fromEntries(
        customShortcuts(variant, 'mate').flatMap(({ name, command, binding }, i) =>
          Object.entries({ name, action: command, binding }).map(([key, value]) => [
            `org/mate/desktop/keybindings/custom${i}/${key}`,
            quoted(value),
          ]),
        ),
      ),
    },
  };
};
