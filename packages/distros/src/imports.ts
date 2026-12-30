import type { BuildPlan, DistroConfig } from '@distrosmith/core';
import { INSTALL_PATHS } from '@distrosmith/theme';

/** Where each imported theme goes, for every look profile. */
export const importTargets = (
  { look, profiles }: DistroConfig,
  paths: typeof INSTALL_PATHS,
): BuildPlan['imports'] =>
  [look, ...profiles.map((profile) => profile.look)]
    .flatMap(({ imported }) => imported)
    .flatMap(({ id, kind, directory }) =>
      kind === 'palette' ? [] : [{ id, target: `${paths[kind]}/${directory}` }],
    );
