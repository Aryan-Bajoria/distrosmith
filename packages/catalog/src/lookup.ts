import { inRange, type DistroId, type VersionRange } from '@distrosmith/core';
import { COMPONENTS } from './components.ts';
import { SOFTWARE } from './software.ts';
import type { Component, Kind, PackageMap } from './types.ts';

const byId = new Map<string, Component>();
for (const component of [...COMPONENTS, ...SOFTWARE])
  byId.set(`${component.kind}/${component.id}`, component);

export const componentsOf = (kind: Kind): Component[] =>
  [...byId.values()].filter((component) => component.kind === kind);
export const allComponents = (): Component[] => [...byId.values()];

export function findComponent(id: string, kind?: Kind): Component | undefined {
  if (kind) return byId.get(`${kind}/${id}`);
  return [...byId.values()].find((component) => component.id === id);
}

/** Package specs for a distribution, or `null` when it is not offered there. */
export function packagesFor(map: PackageMap, distro: DistroId): string[] | null {
  const value =
    typeof map === 'string'
      ? map
      : [map[distro], distro === 'mint' ? map.ubuntu : undefined, map['*']].find(
          (candidate) => candidate !== undefined,
        );
  if (value === null || value === undefined) return null;
  return value.split(' ').filter(Boolean);
}

export interface Availability {
  ok: boolean;
  reason?: string;
}

interface Offered {
  name: string;
  pkg: PackageMap;
  releases?: Partial<Record<DistroId, VersionRange>>;
}

export function availability(
  item: Offered,
  distro: DistroId,
  distroName: string,
  release: string,
): Availability {
  if (packagesFor(item.pkg, distro) === null)
    return { ok: false, reason: `${item.name} is not packaged for ${distroName}` };
  const range = item.releases?.[distro];
  if (range && !inRange(release, range)) {
    const bound = range.since
      ? `${distroName} ${range.since} or newer`
      : `${distroName} older than ${range.until}`;
    return { ok: false, reason: `${item.name} needs ${bound}` };
  }
  return { ok: true };
}

/** Ubuntu keeps ARM packages on a server of their own. */
export const debianArchive = (arch: string): { url: string; architecture: string } =>
  arch === 'aarch64'
    ? { url: 'http://ports.ubuntu.com/ubuntu-ports', architecture: 'arm64' }
    : { url: 'http://archive.ubuntu.com/ubuntu', architecture: 'amd64' };
