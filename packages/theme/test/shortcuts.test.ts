import { DEFAULT_CONFIG, readContent, setPaths } from '@distrosmith/core';
import { describe, expect, it } from 'vitest';
import { generateTheme } from '../src/index.ts';

/** Everything generated for a desktop, one file after the other. */
const generated = (desktop: string, ...changes: Array<[string, unknown]>): string =>
  generateTheme(setPaths(DEFAULT_CONFIG, [['desktop.primary', desktop], ...changes]))
    .files.map(readContent)
    .filter((content): content is string => typeof content === 'string')
    .join('\n');

describe('chosen shortcuts', { timeout: 30_000 }, () => {
  it.each([
    ['gnome', "close=['<Alt>F4', '<Super>q']", "toggle-application-view=['<Super>a', '<Super>d']"],
    ['gnome', "toggle-message-tray=['<Super>m']", "show-screenshot-ui=['Print', '<Super><Shift>s']"],
    ['cinnamon', "screensaver=['<Control><Alt>l', 'XF86ScreenSaver', '<Super>l']", 'Super_L::<Super>d'],
    ['cinnamon', 'looking-glass-keybinding=@as []', 'show-desktop=@as []'],
    ['mate', "panel-main-menu='<Mod4>d'", "close='<Mod4>q'", 'DESKTOP_AUTOSTART_ID caja'],
    ['budgie', 'show-desktop=@as []', 'ActivateAction int32:2'],
    ['xfce', 'q" type="string" value="close_window_key', 'xfce4-popup-whiskermenu'],
    ['lxqt', '<keybind key="W-Q"><action name="Close"/>', 'Exec=screengrab, --region'],
    ['kde', 'Window Maximize=Meta+PgUp\\tMeta+V', 'spectacle --region'],
  ])('reach %s: %s', (desktop, ...expected) => {
    const text = generated(desktop);
    for (const part of expected) expect(text).toContain(part);
  });

  it('leave a desktop alone when none are chosen', () => {
    const text = generated('gnome', ['shell.keybindings', []]);
    expect(text).not.toContain('org/gnome/desktop/wm/keybindings');
    expect(text).not.toContain('custom-keybindings');
  });

  it('leave Cinnamon’s own menu key to the menu', () => {
    expect(generated('cinnamon')).not.toMatch(/command='true'|name='launcher'/);
  });

  it('go to the program picked in place of the desktop’s own', () => {
    const text = generated('gnome', ['shell.launcher', 'ulauncher']);
    expect(text).toContain("command='ulauncher-toggle'");
    expect(text).not.toContain('toggle-application-view');
  });
});
