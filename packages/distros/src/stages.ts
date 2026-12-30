import { systemThemeName } from '@distrosmith/theme';
import {
  quote,
  script as executable,
  slug,
  type DistroConfig,
  type DistroId,
  type ScriptPoint,
  type Stage,
} from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { apk } from './apk.ts';
import { apt } from './apt.ts';
import type { Backend } from './backend.ts';
import { dnf } from './dnf.ts';
import { pacman } from './pacman.ts';
import { SHELL } from './shell.generated.ts';

const BACKENDS: Record<Exclude<DistroId, 'nixos'>, Backend> = {
  ubuntu: apt,
  mint: apt,
  arch: pacman,
  fedora: dnf,
  alpine: apk,
};

export const backendFor = (id: DistroId): Backend => {
  if (id === 'nixos')
    throw new Error('NixOS images are changed through their configuration, not by unpacking them');
  return BACKENDS[id];
};

export const install = (names: string[]): string =>
  names.length ? `retry adapter "package_install ${names.map(quote).join(' ')}"` : '';

export const lines = (...parts: Array<string | false | undefined>): string =>
  parts.filter(Boolean).join('\n');

/** Scripts the user attached to a point during the build, run inside the new system. */
export const userStage = ({ config }: Context, when: ScriptPoint, title: string): Stage[] => {
  const scripts = config.advanced.scripts.filter((entry) => entry.when === when);
  if (!scripts.length) return [];
  const path = (index: number, name: string) => `/var/tmp/distro-scripts/${index}-${slug(name)}`;
  return [
    {
      id: `scripts-${when}`,
      title,
      tree: 'root',
      weight: 2,
      network: true,
      files: scripts.map(({ name, body }, index) =>
        executable(path(index, name), body.startsWith('#!') ? body : `#!/bin/bash\nset -e\n${body}\n`),
      ),
      script: lines(
        ...scripts.map(({ name }, index) => `note ${quote(`Running ${name}`)}\nin_root ${path(index, name)}`),
        'rm -rf "${ROOT:?}/var/tmp/distro-scripts"',
      ),
    },
  ];
};

/** Desktops whose own tools or system files need a hand once their packages are in place. */
const THEME_SCRIPTS = {
  budgie: SHELL['budgie-theme'],
  cosmic: SHELL['cosmic-theme'],
  lxqt: SHELL['lxqt-theme'],
};

export const themeScripts = ({ desktop }: DistroConfig): Array<[desktop: string, body: string]> =>
  Object.entries(THEME_SCRIPTS).filter(([id]) => [desktop.primary, ...desktop.extra].includes(id));

export const themeCaches = (config: DistroConfig): string => `${themeScripts(config)
  .map(([, body]) => `root_sh ${quote(body)}\n`)
  .join('')}root_sh '
[ ! -x "$(command -v dconf)" ] || dconf update
[ ! -x "$(command -v fc-cache)" ] || fc-cache -f
if command -v gtk-update-icon-cache >/dev/null; then for theme in /usr/share/icons/*/index.theme; do gtk-update-icon-cache -qf "\${theme%/index.theme}" 2>/dev/null || true; done; fi
[ ! -d /usr/share/glib-2.0/schemas ] || glib-compile-schemas /usr/share/glib-2.0/schemas 2>/dev/null || true
if [ -d /usr/share/plymouth/themes/${systemThemeName(config.look, 'plymouth')} ]; then mkdir -p /etc/plymouth; printf "[Daemon]\\nTheme=${systemThemeName(config.look, 'plymouth')}\\nShowDelay=0\\n" > /etc/plymouth/plymouthd.conf; fi
'`;
