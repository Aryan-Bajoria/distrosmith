import { compareVersions, type DistroId } from '@distrosmith/core';
import type { Distro, Release } from './types.ts';

const SHARED_IMMUTABLE =
  'Read-only btrfs root. Updates are applied to a snapshot and take effect on restart, with rollback.';

export const DISTROS: Distro[] = [
  {
    id: 'arch',
    name: 'Arch Linux',
    summary: 'Newest packages, minimal starting point',
    goodFor: 'People who want every component current and little installed by default',
    packageManager: 'pacman',
    init: 'systemd',
    libc: 'glibc',
    updates: 'rolling',
    architectures: ['x86_64'],
    baseSize: 1150,
    immutable: SHARED_IMMUTABLE,
    releases: [{ version: 'rolling', name: 'Rolling', status: 'current' }],
  },
  {
    id: 'fedora',
    name: 'Fedora',
    summary: 'Recent packages with a six-month release cycle',
    goodFor: 'Current desktops with strong security defaults',
    packageManager: 'dnf',
    init: 'systemd',
    libc: 'glibc',
    updates: 'fixed',
    architectures: ['x86_64', 'aarch64'],
    baseSize: 1500,
    immutable: SHARED_IMMUTABLE,
    releases: [
      { version: '45', name: 'Fedora 45', status: 'current', supportedUntil: '2027-12' },
      { version: '44', name: 'Fedora 44', status: 'supported', supportedUntil: '2027-05' },
    ],
  },
  {
    id: 'mint',
    name: 'Linux Mint',
    summary: 'Conservative, familiar desktop on an Ubuntu LTS base',
    goodFor: 'People moving from Windows, and older hardware',
    packageManager: 'apt',
    init: 'systemd',
    libc: 'glibc',
    updates: 'fixed',
    architectures: ['x86_64'],
    baseSize: 1700,
    immutable: SHARED_IMMUTABLE,
    releases: [
      {
        version: '22.3',
        name: 'Mint 22.3 Zena',
        codename: 'zena',
        suite: 'zena',
        parent: 'noble',
        parentVersion: '24.04',
        status: 'current',
        supportedUntil: '2029-04',
        lts: true,
      },
    ],
  },
  {
    id: 'ubuntu',
    name: 'Ubuntu',
    summary: 'Wide hardware and software support',
    goodFor: 'A dependable base with long support',
    packageManager: 'apt',
    init: 'systemd',
    libc: 'glibc',
    updates: 'fixed',
    architectures: ['x86_64', 'aarch64'],
    baseSize: 1500,
    immutable: SHARED_IMMUTABLE,
    releases: [
      {
        version: '26.10',
        name: 'Ubuntu 26.10 Stonking Stingray',
        codename: 'stonking',
        suite: 'stonking',
        status: 'current',
        supportedUntil: '2027-07',
      },
      {
        version: '26.04',
        name: 'Ubuntu 26.04 LTS Resolute Raccoon',
        codename: 'resolute',
        suite: 'resolute',
        status: 'supported',
        supportedUntil: '2031-04',
        lts: true,
      },
      {
        version: '24.04',
        name: 'Ubuntu 24.04 LTS Noble Numbat',
        codename: 'noble',
        suite: 'noble',
        status: 'supported',
        supportedUntil: '2029-04',
        lts: true,
      },
    ],
  },
  {
    id: 'nixos',
    name: 'NixOS',
    summary: 'The whole system is described by one configuration',
    goodFor: 'Exact reproducibility and safe rollbacks',
    packageManager: 'nix',
    init: 'systemd',
    libc: 'glibc',
    updates: 'fixed',
    architectures: ['x86_64', 'aarch64'],
    baseSize: 1900,
    immutable:
      'NixOS generations with a read-only store, a read-only /etc and users defined only in the configuration.',
    releases: [
      {
        version: '26.11',
        name: 'NixOS 26.11 Zokor',
        codename: 'zokor',
        status: 'current',
        supportedUntil: '2027-06',
      },
      { version: '26.05', name: 'NixOS 26.05', status: 'supported', supportedUntil: '2026-12' },
    ],
  },
  {
    id: 'alpine',
    name: 'Alpine Linux',
    summary: 'Very small, uses musl and OpenRC',
    goodFor: 'Old or tiny machines, and minimal systems',
    packageManager: 'apk',
    init: 'openrc',
    libc: 'musl',
    updates: 'fixed',
    architectures: ['x86_64', 'aarch64'],
    baseSize: 260,
    immutable: SHARED_IMMUTABLE,
    releases: [
      { version: '3.25', name: 'Alpine 3.25', status: 'current', supportedUntil: '2028-11' },
      { version: '3.24', name: 'Alpine 3.24', status: 'supported', supportedUntil: '2028-05' },
    ],
  },
];

export const distroById = (id: DistroId): Distro => DISTROS.find((distro) => distro.id === id)!;

/** Newest first. Unknown releases inherit the newest older row, marked provisional. */
export function resolveRelease(distro: Distro, version: string): Release {
  const known = distro.releases.find((release) => release.version === version);
  if (known) return known;
  const nearest =
    [...distro.releases]
      .sort((a, b) => compareVersions(b.version, a.version))
      .find((release) => compareVersions(release.version, version) < 0) ?? distro.releases[0]!;
  return {
    ...nearest,
    version,
    name: `${distro.name} ${version}`,
    codename: undefined,
    suite: undefined,
    lts: false,
    supportedUntil: undefined,
    status: 'provisional',
  };
}

/** Merges what a project's own feed lists. Anything older than the catalog is out of scope. */
export function addDetectedReleases(
  distro: Distro,
  detected: Array<Pick<Release, 'version'> & Partial<Release>>,
): Distro {
  const oldest = distro.releases.at(-1)!.version;
  const additions = detected
    .filter(
      ({ version }) =>
        compareVersions(version, oldest) > 0 &&
        !distro.releases.some((release) => release.version === version),
    )
    .map((release) => ({
      ...resolveRelease(distro, release.version),
      ...release,
      status: 'provisional' as const,
    }));
  const releases = [...additions, ...distro.releases].sort((a, b) => compareVersions(b.version, a.version));
  return { ...distro, releases };
}
