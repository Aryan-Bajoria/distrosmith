import {
  availability,
  componentsOf,
  desktopById,
  findComponent,
  type Component,
  type Kind,
} from '@distrosmith/catalog';
import { compareVersions, type DistroConfig, type Path } from '@distrosmith/core';
import { fitsPrimary, type Context } from './context.ts';
import { checkFormats } from './formats.ts';
import type { Fix, Issue, Severity } from './issues.ts';
import { checkRules } from './rules.ts';
import type { Resolution } from './resolve.ts';

type Check = (resolution: Resolution) => Issue[];

const issue = (
  id: string,
  severity: Severity,
  path: Path,
  title: string,
  detail: string,
  fix?: Fix,
): Issue => ({ id, severity, path, title, detail, fix });

const without = (list: string[], id: string) => list.filter((entry) => entry !== id);
const LIST_PATHS: Partial<Record<Kind, (config: DistroConfig) => string[]>> = {
  app: ({ software }) => software.apps,
  widget: ({ shell }) => shell.widgets,
  gpu: ({ system }) => system.gpu,
  toolchain: ({ development }) => development.toolchains,
  container: ({ development }) => development.containers,
  tool: ({ development }) => development.tools,
  replacement: ({ terminal }) => terminal.replacements,
};
const NEUTRAL: Partial<Record<Kind, string>> = {
  suite: 'none',
  kernel: 'default',
  bootloader: 'grub',
  icons: 'adwaita',
  cursors: 'generated',
  prompt: 'none',
  fetch: 'none',
  helper: 'none',
  font: 'noto',
  editor: 'nano',
  security: 'auto',
  firewall: 'auto',
  power: 'power-profiles',
  audio: 'pipewire',
};

/** The change that takes a component out again: drop it from its list, or reset its slot. */
function removalFix(component: Component, path: Path, context: Context): Fix {
  const list = LIST_PATHS[component.kind]?.(context.config);
  if (list) return { label: `Remove ${component.name}`, changes: [[path, without(list, component.id)]] };
  const substitute = componentsOf(component.kind).find(
    (other) =>
      other.id !== component.id &&
      fitsPrimary(other, context.primary) &&
      availability(other, context.distro.id, context.distro.name, context.release.version).ok,
  );
  const value =
    path.startsWith('shell.') && component.kind !== 'suite'
      ? 'auto'
      : (NEUTRAL[component.kind] ?? substitute?.id ?? 'auto');
  const name = findComponent(value, component.kind)?.name;
  return {
    label: name ? `Use ${name}` : value === 'none' ? `Remove ${component.name}` : 'Use the default',
    changes: [[path, value]],
  };
}

const unavailableChecks: Check = ({ unavailable, context }) =>
  unavailable.map(({ component, path, reason }) => {
    if (!('kind' in component)) {
      const fix: Fix =
        path === 'desktop.extra'
          ? {
              label: `Remove ${component.name}`,
              changes: [[path, without(context.config.desktop.extra, component.id)]],
            }
          : { label: 'Use GNOME', changes: [[path, 'gnome']] };
      return issue(
        `unavailable-${component.id}`,
        'error',
        path,
        reason,
        `Choose another desktop, or another base that packages ${component.name}.`,
        fix,
      );
    }
    return issue(
      `unavailable-${component.kind}-${component.id}`,
      'error',
      path,
      reason,
      'It would be missing from the finished system.',
      removalFix(component, path, context),
    );
  });

const fitChecks: Check = ({ selections, context }) =>
  selections
    .filter(({ component }) => !fitsPrimary(component, context.primary))
    .map(({ component, path }) => {
      const wrongSession = component.session && component.session !== context.primary.session;
      return issue(
        `fit-${component.kind}-${component.id}`,
        'error',
        path,
        `${component.name} does not work in ${context.primary.name}`,
        wrongSession
          ? `${component.name} needs ${component.session === 'wayland' ? 'Wayland' : 'X11'}, and ${context.primary.name} runs on ${context.primary.session === 'wayland' ? 'Wayland' : 'X11'}.`
          : `It is made for ${component.desktops!.map((id) => desktopById(id)?.name ?? id).join(', ')}.`,
        removalFix(component, path, context),
      );
    });

const conflictChecks: Check = ({ selections, context }) => {
  const present = new Map(selections.map((selection) => [selection.component.id, selection]));
  return selections.flatMap(({ component, path }) =>
    (component.conflicts ?? [])
      .filter((id) => present.has(id) && component.id < id)
      .map((id) =>
        issue(
          `conflict-${component.id}-${id}`,
          'error',
          path,
          `${component.name} and ${present.get(id)!.component.name} cannot run together`,
          'They control the same part of the system.',
          removalFix(component, path, context),
        ),
      ),
  );
};

const deprecationChecks: Check = ({ selections, context: { distro, release, ...rest } }) =>
  selections.flatMap(({ component, path }) => {
    const notice = component.deprecated?.[distro.id];
    if (!notice || compareVersions(release.version, notice.since) < 0) return [];
    const replacement = findComponent(notice.use, component.kind);
    return issue(
      `deprecated-${component.id}`,
      'warning',
      path,
      `${component.name} is deprecated on ${distro.name} ${release.version}`,
      notice.note,
      replacement
        ? { label: `Use ${replacement.name}`, changes: [[path, replacement.id]] }
        : removalFix(component, path, { distro, release, ...rest }),
    );
  });

const COMMUNITY_SOURCES = new Set(['aur', 'copr', 'ppa']);

const sourceChecks: Check = ({ packages, context: { config, distro } }) => {
  const community = packages.filter(({ source }) => COMMUNITY_SOURCES.has(source));
  const needsFlathub = packages.some(({ source }) => source === 'flatpak') && !config.software.flathub;
  return [
    ...(community.length
      ? [
          issue(
            'community',
            'advice',
            'software.packages',
            `${community.length} ${community.length > 1 ? 'packages come' : 'package comes'} from community sources`,
            `${community.map(({ name }) => name).join(', ')}. ${distro.name} does not review these.`,
          ),
        ]
      : []),
    ...(needsFlathub
      ? [
          issue(
            'flathub',
            'error',
            'software.flathub',
            'Some applications come from Flathub, which is off',
            'Turn it on to include them.',
            { label: 'Turn on Flathub', changes: [['software.flathub', true]] },
          ),
        ]
      : []),
  ];
};

const CHECKS: Check[] = [
  ({ context }) => checkFormats(context.config),
  unavailableChecks,
  fitChecks,
  conflictChecks,
  ({ context }) => checkRules(context),
  sourceChecks,
  deprecationChecks,
];
const ORDER: Record<Severity, number> = { error: 0, warning: 1, advice: 2 };

export const validate = (resolution: Resolution): Issue[] =>
  CHECKS.flatMap((check) => check(resolution)).sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
