/** Looks up every package the catalog names in the distributions' own package lists. Usage: npm run verify-catalog -- [distro[/release]]... */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DESKTOPS, DISTROS, allComponents, availability, packagesFor } from '@distrosmith/catalog';
import { DEFAULT_CONFIG, setPaths, type DistroId } from '@distrosmith/core';
import { parsePackage } from '@distrosmith/engine';
import { loadPackageIndex, missingFromCommunity } from '@distrosmith/integrations';

const wanted = process.argv.slice(2);
const targets = DISTROS.flatMap(({ id, name, releases }) =>
  releases.map(({ version }) => ({ id, name, version })),
).filter(({ id, version }) => !wanted.length || wanted.includes(id) || wanted.includes(`${id}/${version}`));

async function verify({
  id,
  name,
  version,
}: {
  id: DistroId;
  name: string;
  version: string;
}): Promise<number> {
  const config = setPaths(DEFAULT_CONFIG, [
    ['base.distro', id],
    ['base.release', version],
    ['base.mirror', process.env.DISTROSMITH_MIRROR ?? ''],
  ]);
  const options = {
    cache: process.env.DISTROSMITH_CACHE ?? join(homedir(), '.cache/distrosmith'),
    maxAgeMinutes: 1440,
  };
  const index = await loadPackageIndex(config, options);
  const requests = [...DESKTOPS, ...allComponents()]
    .filter((item) => availability(item, id, name, version).ok)
    .flatMap((item) => (packagesFor(item.pkg, id) ?? []).map((spec) => parsePackage(spec, item.id)));
  const absent = requests.filter(({ source, name: entry }) => source === 'repo' && !index.get(entry));
  const community = requests.filter(({ source }) => source !== 'repo' && source !== 'flatpak');
  const gone = await missingFromCommunity(community, { version, arch: config.base.arch }, options);
  const problems = [...absent, ...gone].map(
    ({ reason, source, origin, name: entry }) =>
      `  ${reason}: ${[source === 'repo' ? '' : source, origin, entry].filter(Boolean).join(':')}`,
  );
  console.log(
    `${name} ${version}: ${index.size} packages known, ${problems.length ? 'missing' : 'every catalog entry exists'}`,
  );
  if (problems.length) console.log(problems.join('\n'));
  return problems.length;
}

const results = await Promise.allSettled(targets.map(verify));
results.forEach((result, i) => {
  if (result.status === 'rejected')
    console.log(
      `${targets[i]!.name} ${targets[i]!.version}: could not be checked. ${(result.reason as Error).message}`,
    );
});
process.exitCode = results.some((result) => result.status === 'rejected' || result.value > 0) ? 1 : 0;
