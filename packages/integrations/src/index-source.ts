import { Readable } from 'node:stream';
import { createBrotliDecompress } from 'node:zlib';
import type { DistroConfig } from '@distrosmith/core';
import { debianArchive, distroById, resolveRelease, type Release } from '@distrosmith/catalog';
import { decompress } from './archive.ts';
import { download, downloadText, type HttpOptions } from './http.ts';
import {
  PackageIndex,
  parseAlpine,
  parseArch,
  parseDebian,
  parseNix,
  parseRpm,
  type PackageRecord,
} from './package-index.ts';

type Loader = (config: DistroConfig, release: Release, options: HttpOptions) => Promise<PackageRecord[]>;

const MINT = 'http://packages.linuxmint.com';
const FEDORA = 'https://dl.fedoraproject.org/pub/fedora/linux';

const debian = async (
  base: string,
  suite: string,
  components: string[],
  arch: string,
  options: HttpOptions,
): Promise<PackageRecord[]> =>
  (
    await Promise.all(
      components.map(async (component) => [
        ...parseDebian(
          decompress(
            await download(
              `${base}/dists/${suite}/${component}/binary-${debianArchive(arch).architecture}/Packages.gz`,
              options,
            ),
          ).toString('utf8'),
        ),
      ]),
    )
  ).flat();

export async function rpmPackages(tree: string, options: HttpOptions): Promise<PackageRecord[]> {
  const metadata = await downloadText(`${tree}/repodata/repomd.xml`, options);
  const location = metadata.match(/<data type="primary">[\s\S]*?<location href="([^"]+)"/)?.[1];
  return location
    ? [
        ...parseRpm(
          decompress(await download(`${tree}/${location}`, { ...options, maxAgeMinutes: Infinity })).toString(
            'utf8',
          ),
        ),
      ]
    : [];
}

const ubuntu = (suite: string, arch: string, options: HttpOptions) =>
  Promise.all(
    [suite, `${suite}-updates`].map((pocket) =>
      debian(
        debianArchive(arch).url,
        pocket,
        ['main', 'universe', 'restricted', 'multiverse'],
        arch,
        options,
      ),
    ),
  ).then((pockets) => pockets.flat());

/** Later records win, so updates are listed after the release they update. */
const LOADERS: Record<DistroConfig['base']['distro'], Loader> = {
  ubuntu: ({ base }, { suite }, options) => ubuntu(suite!, base.arch, options),
  mint: async ({ base }, { suite, parent }, options) => [
    ...(await ubuntu(parent!, base.arch, options)),
    ...(await debian(
      base.mirror || MINT,
      suite!,
      ['main', 'upstream', 'import', 'backport'],
      base.arch,
      options,
    )),
  ],
  arch: async ({ base }, _, options) =>
    (
      await Promise.all(
        ['core', 'extra', 'multilib'].map(async (name) => [
          ...parseArch(
            await download(
              `${(base.mirror || 'https://geo.mirror.pkgbuild.com/$repo/os/$arch').replace('$repo', name).replace('$arch', 'x86_64')}/${name}.db`,
              options,
            ),
          ),
        ]),
      )
    ).flat(),
  alpine: async ({ base }, { version }, options) =>
    (
      await Promise.all(
        ['main', 'community'].map(async (name) => [
          ...parseAlpine(
            await download(
              `${base.mirror || 'https://dl-cdn.alpinelinux.org/alpine'}/v${version}/${name}/${base.arch}/APKINDEX.tar.gz`,
              options,
            ),
          ),
        ]),
      )
    ).flat(),
  fedora: async ({ base }, { version }, options) =>
    (
      await Promise.all(
        [
          `${base.mirror || FEDORA}/releases/${version}/Everything/${base.arch}/os`,
          `${base.mirror || FEDORA}/updates/${version}/Everything/${base.arch}`,
        ].map((tree) => rpmPackages(tree, options)),
      )
    ).flat(),
  nixos: async (_, { version }, options) => {
    const list = await download(`https://channels.nixos.org/nixos-${version}/packages.json.br`, options);
    return Array.fromAsync(
      parseNix(Readable.from([list]).pipe(createBrotliDecompress()).setEncoding('utf8')),
    );
  },
};

const loaded = new Map<string, Promise<PackageIndex>>();

/** The real package list of a release, downloaded once and kept for some hours. */
export function loadPackageIndex(config: DistroConfig, options: HttpOptions = {}): Promise<PackageIndex> {
  const release = resolveRelease(distroById(config.base.distro), config.base.release);
  const key = `${config.base.distro}/${release.version}/${config.base.mirror}/${config.base.arch}`;
  const existing = loaded.get(key);
  if (existing) return existing;
  const loading = LOADERS[config.base.distro](config, release, options).then(
    (records) => new PackageIndex(records),
  );
  loaded.set(key, loading);
  loading.catch(() => loaded.delete(key));
  return loading;
}
