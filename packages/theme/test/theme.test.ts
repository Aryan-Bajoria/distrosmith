import { DESKTOPS, PALETTES, PRESETS, applyPreset } from '@distrosmith/catalog';
import { DEFAULT_CONFIG, DEFAULT_PALETTE, readContent, setPaths } from '@distrosmith/core';
import { describe, expect, it } from 'vitest';
import {
  contrast,
  cursorFiles,
  detectThemes,
  encodePng,
  extractPalette,
  fromOklch,
  generatePalette,
  generateTheme,
  renderSound,
  renderWallpaper,
  toOklch,
} from '../src/index.ts';

const theme = (...changes: Array<[string, unknown]>) => {
  const { files } = generateTheme(setPaths(DEFAULT_CONFIG, changes));
  const read = (path: string) =>
    String(readContent(files.find((entry) => entry.path === path) ?? { path, content: `missing: ${path}` }));
  return { files, read };
};

describe('colour', () => {
  it('survives a round trip through OKLCH', () => {
    for (const hex of ['#5cc2b4', '#e58f78', '#10191c', '#ffffff']) expect(fromOklch(toOklch(hex))).toBe(hex);
  });
  it.each(['#ff0000', '#00ff88', '#3355ff', '#777777', '#ffee00'])(
    'generates readable palettes from %s',
    (seed) => {
      for (const palette of [generatePalette(seed).dark, generatePalette(seed).light]) {
        expect(contrast(palette.text, palette.surface)).toBeGreaterThanOrEqual(7);
        expect(contrast(palette.muted, palette.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(palette.accentText, palette.accent)).toBeGreaterThanOrEqual(4.4);
      }
    },
  );
  it.each(PALETTES)('$name keeps body text and buttons readable', ({ dark, light }) => {
    for (const palette of [dark, light]) {
      expect(contrast(palette.text, palette.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.accentText, palette.accent)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('assets', () => {
  it('writes valid image, cursor and sound headers', () => {
    const png = encodePng(renderWallpaper({ pattern: 'dunes', seed: 1 }, DEFAULT_PALETTE.dark, 32, 18));
    expect([...png.slice(1, 4)]).toEqual([80, 78, 71]);
    expect(String.fromCharCode(...cursorFiles(DEFAULT_PALETTE.dark)[0]!.content.slice(0, 4))).toBe('Xcur');
    expect(String.fromCharCode(...renderSound('generated-wood', 'bell').slice(0, 4))).toBe('RIFF');
  });
  it('renders the same wallpaper every time', () => {
    const render = () => renderWallpaper({ pattern: 'ridges', seed: 5 }, DEFAULT_PALETTE.dark, 64, 36).data;
    expect(render()).toEqual(render());
  });
});

describe('generated themes', () => {
  it.each([
    ['arch', 'rolling', 'greeter'],
    ['fedora', '45', 'greetd'],
    ['alpine', '3.25', 'greetd'],
    ['ubuntu', '26.04', '_greetd'],
  ])('runs the text login screen on %s %s as %s', (distro, release, account) => {
    const { read } = theme(['base.distro', distro], ['base.release', release], ['desktop.primary', 'sway']);
    expect(read('/etc/greetd/config.toml')).toContain(`user = "${account}"`);
  });
  it.each([
    ['mint', '22.3', /\[cursor\]\ncolor=/],
    ['ubuntu', '26.04', /\[colors\]\n(.+\n)*cursor=/],
    ['fedora', '45', /\[colors-dark\]\n(.+\n)*cursor=/],
  ])('writes foot settings that %s %s understands', (distro, release, expected) => {
    const { read } = theme(
      ['base.distro', distro],
      ['base.release', release],
      ['desktop.primary', 'sway'],
      ['shell.terminal', 'foot'],
    );
    expect(read('/usr/share/distrosmith/profiles/default-dark/home/.config/foot/foot.ini')).toMatch(expected);
  });
  it.each([
    ['mint', '22.3', false],
    ['ubuntu', '24.04', false],
    ['ubuntu', '26.04', true],
  ])('gives the launcher of %s %s only settings it knows', (distro, release, newer) => {
    const { read } = theme(
      ['base.distro', distro],
      ['base.release', release],
      ['desktop.primary', 'sway'],
      ['shell.launcher', 'fuzzel'],
    );
    const settings = read('/usr/share/distrosmith/profiles/default-dark/home/.config/fuzzel/fuzzel.ini');
    expect(/^(prompt|placeholder|input)=/m.test(settings)).toBe(newer);
  });
  it('gives i3 a launcher and compositor that also work in a virtual machine', () => {
    const home = '/usr/share/distrosmith/profiles/default-dark/home/.config';
    const { read } = theme(['desktop.primary', 'i3'], ['look.blur', 0]);
    for (const line of read(`${home}/rofi/config.rasi`).split('\n'))
      expect(line.split('"').length, line).toBeLessThanOrEqual(3);
    expect(read(`${home}/picom/picom.conf`)).toContain('backend = "xrender"');
    expect(read(`${home}/i3/config`)).toContain('--backend xrender');
  });
  it('makes Budgie use the generated theme for its panel and window frames', () => {
    const { read } = theme(['desktop.primary', 'budgie'], ['shell.barPosition', 'bottom']);
    const settings = read('/usr/share/distrosmith/profiles/default-dark/dconf.ini');
    expect(settings).toContain('builtin-theme=false');
    expect(settings).toMatch(/\[com\/solus-project\/budgie-panel\/panels\/{bar}\]\nlocation='bottom'/);
    const applets = settings
      .match(/applets=\[(.+)\]/)![1]!
      .replaceAll("'", '')
      .split(', ');
    for (const applet of applets) expect(settings).toContain(`budgie-panel/applets/{${applet}}]`);
    expect(read(`/usr/share/themes/${DEFAULT_CONFIG.identity.id}-dark/openbox-3/themerc`)).toContain(
      'window.active.title.bg',
    );
  });
  it.each(DESKTOPS.map(({ id }) => id))('writes no undefined values for %s', (id) => {
    const { files } = theme(
      ['desktop.primary', id],
      ['base.distro', 'arch'],
      ['base.release', 'rolling'],
      [
        'look.appRules',
        [{ app: 'mpv', opacity: 0.9, radius: 0, floating: true, workspace: 2, scheme: 'inherit' }],
      ],
    );
    for (const entry of files) {
      if (typeof entry.content !== 'string') continue;
      expect(entry.content, entry.path).not.toMatch(/undefined|NaN|\[object Object\]/);
      expect(entry.path).toMatch(/^\//);
    }
  });
  it('ships dark and light versions of every profile', () => {
    const { files } = theme(['profiles', [{ name: 'Night Shift', look: DEFAULT_CONFIG.look }]]);
    for (const name of ['default-dark', 'default-light', 'night-shift-dark', 'night-shift-light'])
      expect(
        files.some(({ path }) => path.startsWith(`/usr/share/distrosmith/profiles/${name}/`)),
        name,
      ).toBe(true);
  });
  it('carries look settings into Hyprland', () => {
    const { read } = theme(
      ['desktop.primary', 'hyprland'],
      ['look.radius', 17],
      ['look.gaps', 20],
      ['look.animation', 'none'],
    );
    const config = read('/etc/skel/.config/hypr/theme.conf');
    expect(config).toContain('rounding = 17');
    expect(config).toContain('gaps_out = 20');
    expect(config).toMatch(/animations \{\n  enabled = false/);
  });
  it('writes JSON that parses for Waybar', () => {
    const { read } = theme(['desktop.primary', 'sway']);
    expect(JSON.parse(read('/etc/skel/.config/waybar/config.jsonc'))['modules-center']).toEqual(['clock']);
  });
  it.each([
    ['fuzzel', "power-menu 'swaylock -f' fuzzel --dmenu"],
    ['wofi', "power-menu 'swaylock -f' wofi --dmenu"],
    ['ulauncher', 'swaylock -f'],
  ])('gives the power button a menu that %s can show', (launcher, command) => {
    const { read, files } = theme(['desktop.primary', 'sway'], ['shell.launcher', launcher]);
    const bar = JSON.parse(read('/etc/skel/.config/waybar/config.jsonc'));
    expect(bar['custom/power']['on-click']).toBe(command);
    expect(files.find(({ path }) => path === '/usr/bin/power-menu')?.mode).toBe(0o755);
  });
  it('lets KDE recolour the symbolic icons under the accent folders', () => {
    const { read } = theme(['look.folderColor', 'accent']);
    expect(read('/usr/share/icons/my-linux-dark/index.theme')).toContain('FollowsColorScheme=true');
  });
  it('works for every preset', () => {
    for (const preset of PRESETS) expect(generateTheme(applyPreset(preset)).files.length).toBeGreaterThan(60);
  });
});

describe('pinned applications', () => {
  const favourites = (...changes: Array<[string, unknown]>) =>
    theme(['desktop.primary', 'gnome'], ['shell.pinned', ['browser']], ...changes)
      .read('/etc/dconf/db/distro.d/10-look')
      .match(/favorite-apps=(.*)/)?.[1];

  it('uses the launcher name of each distribution', () => {
    expect(
      favourites(['base.distro', 'fedora'], ['base.release', '45'], ['software.apps', ['firefox']]),
    ).toBe("['org.mozilla.firefox.desktop']");
    expect(
      favourites(['base.distro', 'arch'], ['base.release', 'rolling'], ['software.apps', ['brave']]),
    ).toBe("['com.brave.Browser.desktop']");
  });
  it('leaves out what is not installed', () => expect(favourites(['software.apps', []])).toBe('[]'));
});

describe('Caelestia shell', () => {
  it('starts with the wallpaper, colours and fonts of the system', () => {
    const { files } = generateTheme(applyPreset(PRESETS.find(({ id }) => id === 'tiled')!));
    const read = (path: string) =>
      String(readContent(files.find((entry) => entry.path === `/etc/skel/${path}`)!));
    const scheme = JSON.parse(read('.local/state/caelestia/scheme.json'));
    expect(scheme.mode).toBe('dark');
    for (const colour of Object.values(scheme.colours)) expect(colour).toMatch(/^[0-9a-f]{6}$/i);
    for (const [text, surface] of [
      ['onSurface', 'surface'],
      ['onPrimary', 'primary'],
      ['onPrimaryContainer', 'primaryContainer'],
      ['onSurfaceVariant', 'surfaceContainer'],
      ['onErrorContainer', 'errorContainer'],
    ] as const) {
      expect(
        contrast(`#${scheme.colours[text]}`, `#${scheme.colours[surface]}`),
        `${text} on ${surface}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(files.map(({ path }) => path)).toContain(read('.local/state/caelestia/wallpaper/path.txt'));
    expect(JSON.parse(read('.config/caelestia/shell.json')).appearance.font.body.family).toBeTruthy();
  });
});

describe('Cinnamon and COSMIC', () => {
  it('gives Cinnamon its own stylesheet, panel and pinned apps', () => {
    const { read } = theme(
      ['desktop.primary', 'cinnamon'],
      ['shell.barPosition', 'top'],
      ['shell.pinned', ['files']],
    );
    const settings = read('/etc/dconf/db/distro.d/10-look');
    const name = settings.match(/\[org\/cinnamon\/theme\]\nname='([^']+)'/)?.[1];
    expect(read(`/usr/share/themes/${name}/cinnamon/cinnamon.css`)).toContain(DEFAULT_PALETTE.dark.accent);
    expect(settings).toContain("panels-enabled=['1:0:top']");
    expect(
      JSON.parse(read('/etc/skel/.config/cinnamon/spices/grouped-window-list@cinnamon.org/2.json'))[
        'pinned-apps'
      ].value,
    ).toEqual(['nemo.desktop']);
    const menu = JSON.parse(read('/etc/skel/.config/cinnamon/spices/menu@cinnamon.org/0.json'));
    expect(menu['menu-custom'].value).toBe(false);
  });
  it('gives COSMIC the choices it builds a theme from, for both schemes', () => {
    const { read } = theme(
      ['desktop.primary', 'cosmic'],
      ['look.radius', 0],
      ['look.blur', 0],
      ['shell.dockAutohide', true],
    );
    for (const [scheme, palette] of [
      ['Dark', DEFAULT_PALETTE.dark],
      ['Light', DEFAULT_PALETTE.light],
    ] as const) {
      const at = (path: string) =>
        read(
          `/usr/share/distrosmith/profiles/default-${scheme.toLowerCase()}/home/.config/cosmic/com.system76.${path}`,
        );
      expect(at(`CosmicTheme.${scheme}.Builder/v2/accent`)).toBe(`Some("${palette.accent}FF")`);
      expect(at(`CosmicTheme.${scheme}.Builder/v2/frosted_panel`)).toBe('false');
      expect(at(`CosmicTheme.${scheme}.Builder/v2/corner_radii`)).toContain(
        'radius_xl: (0.0, 0.0, 0.0, 0.0)',
      );
      expect(at(`CosmicBackground.${scheme}/v1/all`)).toContain(`-${scheme.toLowerCase()}.png`);
      expect(at('CosmicPanel.Dock/v1/autohide')).toBe('Always');
    }
  });
});

describe('MATE and LXQt', () => {
  it('gives MATE its own panel, window frames and shortcuts', () => {
    const { read } = theme(
      ['desktop.primary', 'mate'],
      ['shell.barPosition', 'top'],
      ['shell.pinned', ['files']],
      ['shell.keybindings', [{ keys: 'SUPER+Return', action: 'terminal' }]],
    );
    const settings = read('/etc/dconf/db/distro.d/10-look');
    expect(settings).toMatch(/\[org\/mate\/panel\/toplevels\/bar\]\n[^[]*orientation='top'/);
    expect(settings).toContain("launcher-location='/usr/share/applications/caja.desktop'");
    const objects = settings
      .match(/object-id-list=\[(.+)\]/)![1]!
      .replaceAll("'", '')
      .split(', ');
    for (const name of objects)
      expect(settings).toMatch(new RegExp(`\\[org/mate/panel/objects/${name}\\]\\n[^[]*toplevel-id='bar'`));
    const frames = settings.match(/\[org\/mate\/marco\/general\]\ntheme='([^']+)'/)?.[1];
    const xml = read(`/usr/share/themes/${frames}/metacity-1/metacity-theme-1.xml`);
    expect(xml).toContain(DEFAULT_PALETTE.dark.surface);
    const drawn = new Set([...xml.matchAll(/<draw_ops name="([^"]+)"/g)].map(([, name]) => name));
    expect(
      [...xml.matchAll(/draw_ops="([^"]+)"/g)].map(([, name]) => name).filter((name) => !drawn.has(name)),
    ).toEqual([]);
    expect(settings).toContain("action='mate-terminal'\nbinding='<Mod4>Return'");
  });
  it('gives LXQt a theme, a wallpaper and window frames for each scheme', () => {
    const { read } = theme(
      ['desktop.primary', 'lxqt'],
      ['shell.barPosition', 'left'],
      ['shell.keybindings', [{ keys: 'SUPER+E', action: 'files' }]],
    );
    for (const scheme of ['dark', 'light'] as const) {
      const home = `/usr/share/distrosmith/profiles/default-${scheme}/home`;
      const name = read(`${home}/.config/lxqt/lxqt.conf`).match(/^theme=(.+)$/m)?.[1];
      expect(read(`/usr/share/lxqt/themes/${name}/lxqt-panel.qss`)).toContain(DEFAULT_PALETTE[scheme].accent);
      expect(read(`${home}/.config/pcmanfm-qt/lxqt/settings.conf`)).toContain(`-${scheme}.png`);
      expect(read(`${home}/.themes/Distrosmith/openbox-3/themerc`)).toContain(
        DEFAULT_PALETTE[scheme].surface,
      );
    }
    expect(read('/etc/skel/.config/lxqt/panel.conf')).toContain('position=Left');
    expect(read('/etc/skel/.config/lxqt/globalkeyshortcuts.conf')).toContain(
      '[Meta%2BE.17]\nComment=Meta+E\nEnabled=true\nExec=sh, -c, "pcmanfm-qt"',
    );
    expect(read('/etc/environment.d/60-look.conf')).not.toContain('qt6ct');
  });
});

describe('import', () => {
  it('puts chosen imports in place of the generated themes', () => {
    const kinds = {
      gtk: 'look.gtkTheme',
      icons: 'look.iconTheme',
      cursors: 'look.cursorTheme',
      sddm: '',
      plasma: '',
      aurorae: '',
      kvantum: '',
    } as const;
    const imported = Object.keys(kinds).map((kind) => ({
      id: `id-${kind}`,
      name: kind,
      kind,
      source: '',
      url: '',
      sha256: '',
      directory: `Chosen-${kind}`,
    }));
    const { files } = theme(
      ['desktop.primary', 'kde'],
      ['desktop.also', []],
      ['system.displayManager', 'sddm'],
      ['look.qtTheme', 'kvantum'],
      ['look.imported', imported],
      ...Object.entries(kinds).flatMap(([kind, path]): Array<[string, unknown]> =>
        path ? [[path, `id-${kind}`]] : [],
      ),
      [
        'look.adopted',
        { sddm: 'id-sddm', plasma: 'id-plasma', aurorae: 'id-aurorae', kvantum: 'id-kvantum' },
      ],
    );
    const text = files
      .filter(({ path }) => /\/etc\/|index\.theme$/.test(path))
      .map((entry) => String(readContent(entry)))
      .join('\n');
    for (const kind of Object.keys(kinds)) expect(text).toContain(`Chosen-${kind}`);
  });

  it('recognises themes in an archive', () => {
    const kinds = detectThemes([
      'repo/Nordic/gtk-3.0/gtk.css',
      'repo/Nordic/index.theme',
      'repo/cursors-x/cursors/left_ptr',
      'repo/kde/Nordic.colors',
      'repo/preview.png',
    ]).map(({ kind, name }) => `${kind}:${name}`);
    expect(kinds).toEqual(['gtk:Nordic', 'cursors:cursors-x', 'color-scheme:Nordic']);
  });
  it.each([
    [
      'GTK',
      '@define-color bg #202030;\n@define-color theme_bg_color @bg;\n@define-color theme_fg_color #eeeeee;\n@define-color theme_selected_bg_color #ff8844;',
    ],
    [
      'KDE',
      '[Colors:Window]\nBackgroundNormal=32,32,48\nForegroundNormal=238,238,238\n[Colors:Selection]\nBackgroundNormal=255,136,68',
    ],
    ['base16', 'base00: "202030"\nbase05: "eeeeee"\nbase0D: "ff8844"'],
    ['kitty', 'background #202030\nforeground #eeeeee\ncolor4 #ff8844'],
  ])('extracts a palette from %s files', (_, text) => {
    const palette = extractPalette('Imported', [text], DEFAULT_PALETTE);
    expect(palette?.dark.background).toBe('#202030');
    expect(palette?.dark.accent).toBe('#ff8844');
    expect(palette?.light).toEqual(DEFAULT_PALETTE.light);
  });
});
