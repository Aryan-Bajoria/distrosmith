import { availability, desktopById, findComponent, type Kind } from '@distrosmith/catalog';
import { deepEqual, getPath, type DistroConfig, type Path } from '@distrosmith/core';
import type { Context } from './context.ts';

export interface Recommendation {
  id: string;
  title: string;
  why: string;
  changes: Array<[Path, unknown]>;
}

interface Rule {
  id: string;
  when: (context: Context) => boolean;
  title: string;
  why: string;
  needs?: Array<[string, Kind]>;
  changes: (config: DistroConfig) => Array<[Path, unknown]>;
}

const add = (list: string[], id: string): string[] => (list.includes(id) ? list : [...list, id]);
const isCompositor = ({ primary }: Context) =>
  primary.family === 'tiling' && primary.id !== 'none' && primary.session === 'wayland';

const RULES: Rule[] = [
  {
    id: 'caelestia',
    when: ({ primary, config }) => primary.id === 'hyprland' && config.shell.suite === 'none',
    needs: [['caelestia', 'suite']],
    title: 'Add the Caelestia shell',
    why: 'It gives Hyprland a bar, launcher, dashboard and lock screen that match.',
    changes: () => [['shell.suite', 'caelestia']],
  },
  {
    id: 'gnome-dock',
    when: ({ primary, slots }) => primary.id === 'gnome' && slots.dock === 'none',
    needs: [['dash-to-dock', 'dock']],
    title: 'Keep the dock visible',
    why: 'GNOME hides its dock until you open the overview.',
    changes: () => [['shell.dock', 'dash-to-dock']],
  },
  {
    id: 'osd',
    when: (context) => isCompositor(context) && context.slots.osd === 'none',
    needs: [['swayosd', 'osd']],
    title: 'Show volume and brightness changes',
    why: 'Compositors have no on-screen display of their own.',
    changes: () => [['shell.osd', 'swayosd']],
  },
  {
    id: 'swaync',
    when: (context) => isCompositor(context) && context.slots.notifications === 'mako',
    needs: [['swaync', 'notifications']],
    title: 'Use a notification centre',
    why: 'Mako shows notifications but keeps no list of missed ones.',
    changes: () => [['shell.notifications', 'swaync']],
  },
  {
    id: 'gaming',
    when: ({ config }) =>
      config.software.apps.some((id) => ['steam', 'lutris', 'heroic'].includes(id)) &&
      !config.software.apps.includes('gamemode'),
    needs: [['gamemode', 'app']],
    title: 'Add GameMode',
    why: 'It raises performance settings while a game is running.',
    changes: ({ software }) => [['software.apps', add(software.apps, 'gamemode')]],
  },
  {
    id: 'aur-helper',
    when: ({ config }) => config.base.distro === 'arch' && config.software.communityHelper === 'none',
    needs: [['paru', 'helper']],
    title: 'Include an AUR helper',
    why: 'Community packages will not update without one.',
    changes: () => [['software.communityHelper', 'paru']],
  },
  {
    id: 'distrobox',
    when: ({ config, primary }) =>
      config.base.model === 'immutable' &&
      primary.id !== 'none' &&
      !config.development.containers.includes('distrobox'),
    needs: [['distrobox', 'container']],
    title: 'Add Distrobox',
    why: 'It runs ordinary packages in a container, without changing the read-only system.',
    changes: ({ development }) => [['development.containers', add(development.containers, 'distrobox')]],
  },
];

export function recommend(context: Context): Recommendation[] {
  const { distro, release, config } = context;
  const offered = ([id, kind]: [string, Kind]) => {
    const component = findComponent(id, kind);
    return component !== undefined && availability(component, distro.id, distro.name, release.version).ok;
  };
  return RULES.filter((rule) => rule.when(context) && (rule.needs ?? []).every(offered))
    .map(({ id, title, why, changes }) => ({ id, title, why, changes: changes(config) }))
    .filter(({ changes }) => changes.some(([path, value]) => !deepEqual(getPath(config, path), value)));
}

export type Cell = { ok: boolean; reason?: string; community?: boolean };

/** Which desktops each base offers, for the compatibility table. */
export function desktopMatrix(
  distros: Context['distro'][],
  desktopIds: string[],
): Record<string, Record<string, Cell>> {
  return Object.fromEntries(
    distros.map((distro) => [
      distro.id,
      Object.fromEntries(
        desktopIds.map((id) => {
          const desktop = desktopById(id)!;
          const newest = distro.releases[0]!.version;
          return [
            id,
            { ...availability(desktop, distro.id, distro.name, newest), community: desktop.community },
          ];
        }),
      ),
    ]),
  );
}
