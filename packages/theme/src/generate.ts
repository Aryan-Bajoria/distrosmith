import { file, mergeFiles, script, slug, type DistroConfig, type Look, type OsFile } from '@distrosmith/core';
import { createContext, type Context } from '@distrosmith/engine';
import { SHELL } from './shell.generated.ts';
import { fonts, icons, sounds, wallpaper } from './targets/assets.ts';
import { boot } from './targets/boot.ts';
import { budgie } from './targets/budgie.ts';
import { cinnamon } from './targets/cinnamon.ts';
import { cosmic } from './targets/cosmic.ts';
import { desktops } from './targets/desktops.ts';
import { fileManagers } from './targets/fileManagers.ts';
import { gtk } from './targets/gtk.ts';
import { lxqt } from './targets/lxqt.ts';
import { mate } from './targets/mate.ts';
import { parts } from './targets/parts.ts';
import { qt } from './targets/qt.ts';
import { sessions } from './targets/sessions.ts';
import { suites } from './targets/suites.ts';
import { terminals } from './targets/terminals.ts';
import { createVariant, type Target, type TargetOutput, type Variant } from './variant.ts';

const SWITCHABLE: Target[] = [
  gtk,
  qt,
  wallpaper,
  icons,
  terminals,
  parts,
  sessions,
  desktops,
  cinnamon,
  cosmic,
  lxqt,
  mate,
  budgie,
  fileManagers,
  suites,
];
const SYSTEM: Target[] = [sounds, fonts, boot];
export const PROFILE_DIRECTORY = '/usr/share/distrosmith/profiles';

const run = (targets: Target[], variant: Variant): Required<TargetOutput> => {
  const outputs = targets.map((target) => target(variant));
  return {
    files: outputs.flatMap(({ files }) => files ?? []),
    home: mergeFiles(outputs.flatMap(({ home }) => home ?? [])),
    dconf: Object.assign({}, ...outputs.map(({ dconf }) => dconf ?? {})),
  };
};

export const prefersDark = (look: Look): boolean => look.scheme !== 'light';

/** Groups `a/b/key` entries into the section files dconf compiles. */
function dconfFile(values: Record<string, string>): string {
  const sections = new Map<string, string[]>();
  for (const [path, value] of Object.entries(values)) {
    const split = path.lastIndexOf('/');
    const section = path.slice(0, split);
    sections.set(section, [...(sections.get(section) ?? []), `${path.slice(split + 1)}=${value}`]);
  }
  return [...sections].map(([name, lines]) => `[${name}]\n${lines.join('\n')}\n`).join('\n');
}

function profileFiles(name: string, { home, dconf }: Required<TargetOutput>): OsFile[] {
  const directory = `${PROFILE_DIRECTORY}/${name}`;
  return [
    ...home.map((entry) => ({ ...entry, path: `${directory}/home/${entry.path}` })),
    file(`${directory}/dconf.ini`, dconfFile(dconf)),
  ];
}

export interface ThemeOutput {
  files: OsFile[];
  active: Variant;
  variants: Variant[];
}

export function generateTheme(config: DistroConfig, context: Context = createContext(config)): ThemeOutput {
  const profiles = [
    { name: 'default', look: config.look },
    ...config.profiles.filter(({ name }) => slug(name) !== 'default'),
  ];
  const variants = profiles.flatMap(({ name, look }) =>
    [true, false].map((dark) => ({
      name: `${slug(name)}-${dark ? 'dark' : 'light'}`,
      variant: createVariant(context, look, name, dark),
    })),
  );
  const rendered = variants.map(({ name, variant }) => ({ name, variant, output: run(SWITCHABLE, variant) }));
  const activeName = `default-${prefersDark(config.look) ? 'dark' : 'light'}`;
  const active = rendered.find(({ name }) => name === activeName)!;

  const files = mergeFiles(
    rendered.flatMap(({ output }) => output.files),
    run(SYSTEM, active.variant).files,
    rendered.flatMap(({ name, output }) => profileFiles(name, output)),
    active.output.home.map((entry) => ({ ...entry, path: `/etc/skel/${entry.path}` })),
    [
      file(`${PROFILE_DIRECTORY}/default`, `${activeName}\n`),
      script('/usr/bin/theme-profile', SHELL['theme-switcher']),
      script('/usr/bin/theme-mode', SHELL['theme-switcher']),
      file(
        '/usr/share/applications/theme-mode.desktop',
        '[Desktop Entry]\nType=Application\nName=Switch dark and light\nExec=theme-mode toggle\nIcon=preferences-desktop-theme\nCategories=Settings;\n',
      ),
      ...config.profiles.map(({ name }) =>
        file(
          `/usr/share/applications/theme-${slug(name)}.desktop`,
          `[Desktop Entry]\nType=Application\nName=Theme: ${name.replace(/[\n\\]/g, ' ')}\nExec=theme-profile ${slug(name)}\nIcon=preferences-desktop-theme\nCategories=Settings;\n`,
        ),
      ),
      file('/etc/dconf/profile/user', 'user-db:user\nsystem-db:distro\n'),
      file('/etc/dconf/db/distro.d/10-look', dconfFile(active.output.dconf)),
      file(
        '/etc/environment.d/60-look.conf',
        `XCURSOR_SIZE=${config.look.cursorSize}\n${context.desktops.some(({ id }) => id === 'kde' || id === 'lxqt') || config.look.qtTheme === 'system' ? '' : 'QT_QPA_PLATFORMTHEME=qt6ct\n'}`,
      ),
      ...(config.look.scheme === 'auto'
        ? [
            file(
              '/etc/xdg/autostart/theme-mode-auto.desktop',
              '[Desktop Entry]\nType=Application\nName=Dark and light by time of day\nExec=sh -c "while theme-mode auto; do sleep 600; done"\nNoDisplay=true\n',
            ),
          ]
        : []),
    ],
  );
  return { files, active: active.variant, variants: variants.map(({ variant }) => variant) };
}
