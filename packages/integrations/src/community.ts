import { downloadText, NotFoundError, type HttpOptions } from './http.ts';
import { rpmPackages } from './index-source.ts';
import { PackageIndex } from './package-index.ts';

export interface CommunityPackage {
  source: string;
  origin: string;
  name: string;
}

const COPR = 'https://download.copr.fedorainfracloud.org/results';
const RPM_FUSION = 'https://download1.rpmfusion.org';

/** The repositories that hold a package from outside Fedora's own. */
function treesOf({ source, origin }: CommunityPackage, version: string, arch: string): string[] {
  if (source === 'copr') return [`${COPR}/${origin}/fedora-${version}-${arch}`];
  const fusion = source.match(/^rpmfusion-(free|nonfree)$/)?.[1];
  if (!fusion) return [];
  const base = `${RPM_FUSION}/${fusion}/fedora`;
  return [`${base}/releases/${version}/Everything/${arch}/os`, `${base}/updates/${version}/${arch}`];
}

const absentAs =
  <T>(empty: T) =>
  (error: unknown): T => {
    if (error instanceof NotFoundError) return empty;
    throw error;
  };

const inAur = (name: string, options: HttpOptions): Promise<boolean> =>
  downloadText(`https://raw.githubusercontent.com/archlinux/aur/${name}/PKGBUILD`, options).then(
    () => true,
    absentAs(false),
  );

/** Community packages that their project no longer offers for this release. Unknown sources are not judged. */
export async function missingFromCommunity<T extends CommunityPackage>(
  packages: T[],
  { version, arch }: { version: string; arch: string },
  options: HttpOptions,
): Promise<T[]> {
  const indexes = new Map<string, Promise<PackageIndex>>();
  const indexOf = (tree: string) => {
    const known =
      indexes.get(tree) ??
      rpmPackages(tree, options)
        .catch(absentAs([]))
        .then((records) => new PackageIndex(records));
    indexes.set(tree, known);
    return known;
  };
  const offered = async (request: CommunityPackage): Promise<boolean> => {
    if (request.source === 'aur') return inAur(request.name, options);
    const trees = treesOf(request, version, arch);
    if (!trees.length) return true;
    const found = await Promise.all(trees.map(indexOf));
    return found.some((index) => index.get(request.name));
  };
  const answers = await Promise.all(packages.map(offered));
  return packages.filter((_, i) => !answers[i]);
}
