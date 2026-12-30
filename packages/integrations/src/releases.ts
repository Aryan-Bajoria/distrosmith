import type { DistroId } from '@distrosmith/core';
import type { Release } from '@distrosmith/catalog';
import { downloadJson, downloadText, type HttpOptions } from './http.ts';

export type DetectedRelease = Pick<Release, 'version' | 'name'> & Partial<Release>;
type Detector = (options: HttpOptions) => Promise<DetectedRelease[]>;

const parseMeta = (text: string): Array<Record<string, string>> =>
  text
    .split('\n\n')
    .map((block) =>
      Object.fromEntries(
        block
          .split('\n')
          .map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]),
      ),
    );

/** Each project's own list of releases, so that new ones appear without an app update. */
export const DETECTORS: Record<DistroId, Detector> = {
  ubuntu: async (options) =>
    parseMeta(await downloadText('https://changelogs.ubuntu.com/meta-release', options))
      .filter(({ Dist, Supported }) => Dist && Supported === '1')
      .map(({ Dist, Name, Version }) => ({
        version: Version!.replace(/ LTS$/, '').split('.').slice(0, 2).join('.'),
        name: `Ubuntu ${Version} ${Name}`,
        codename: Dist,
        suite: Dist,
        lts: Version!.includes('LTS'),
      })),
  nixos: async (options) =>
    [
      ...(
        await downloadText('https://nix-channels.s3.amazonaws.com/?delimiter=/&prefix=nixos-', options)
      ).matchAll(/<Key>nixos-(\d\d\.\d\d)<\/Key>/g),
    ].map(([, version]) => ({ version: version!, name: `NixOS ${version}` })),
  fedora: async (options) => {
    const images = await downloadJson<Array<{ version: string }>>(
      'https://fedoraproject.org/releases.json',
      options,
    );
    return [...new Set(images.map(({ version }) => version))]
      .filter((version) => /^\d+$/.test(version))
      .map((version) => ({ version, name: `Fedora ${version}` }));
  },
  alpine: async (options) => {
    const { release_branches: branches } = await downloadJson<{
      release_branches: Array<{ rel_branch: string; eol_date?: string }>;
    }>('https://www.alpinelinux.org/releases.json', options);
    return branches
      .filter(
        ({ rel_branch: name, eol_date: end }) => name !== 'edge' && (!end || Date.parse(end) > Date.now()),
      )
      .map(({ rel_branch: name, eol_date: end }) => ({
        version: name.slice(1),
        name: `Alpine ${name.slice(1)}`,
        supportedUntil: end?.slice(0, 7),
      }));
  },
  mint: async (options) => {
    const versions = [
      ...(await downloadText('https://mirrors.edge.kernel.org/linuxmint/stable/', options)).matchAll(
        /href="(\d+(?:\.\d+)?)\/"/g,
      ),
    ].map(([, version]) => version!);
    return versions.map((version) => ({ version, name: `Linux Mint ${version}` }));
  },
  arch: async () => [],
};

export interface Detection {
  distro: DistroId;
  releases: DetectedRelease[];
  problem?: string;
}

export const detectReleases = (options: HttpOptions = {}): Promise<Detection[]> =>
  Promise.all(
    (Object.entries(DETECTORS) as Array<[DistroId, Detector]>).map(async ([distro, detect]) => {
      try {
        return { distro, releases: await detect(options) };
      } catch (error) {
        return { distro, releases: [], problem: (error as Error).message };
      }
    }),
  );
