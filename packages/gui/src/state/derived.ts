import { DEFAULT_CONFIG, type DistroConfig, type Path } from '@distrosmith/core';
import type { Distro } from '@distrosmith/catalog';
import {
  FIELDS,
  MODULES,
  compareResolutions,
  createContext,
  fieldForPath,
  isVisible,
  recommend,
  resolve,
  validate,
  type Context,
  type Field,
  type Issue,
  type ModuleId,
  type Resolution,
} from '@distrosmith/engine';
import { useEditor } from './editor.ts';

export interface Derived {
  config: DistroConfig;
  context: Context;
  resolution: Resolution;
  issues: Issue[];
  recommendations: ReturnType<typeof recommend>;
}

let remembered: { distros: Distro[]; entries: Map<DistroConfig, Derived> } | undefined;

/** Everything worked out from a configuration, kept for the states that undo can reach quickly. */
export function derive(config: DistroConfig, distros: Distro[]): Derived {
  if (remembered?.distros !== distros) remembered = { distros, entries: new Map() };
  const known = remembered.entries.get(config);
  if (known) return known;
  const context = createContext(config, distros);
  const resolution = resolve(config, context);
  const derived = {
    config,
    context,
    resolution,
    issues: validate(resolution),
    recommendations: recommend(context),
  };
  remembered.entries.set(config, derived);
  if (remembered.entries.size > 12) remembered.entries.delete(remembered.entries.keys().next().value!);
  return derived;
}

export function useDerived(): Derived {
  const config = useEditor(({ history }) => history.present.state);
  const distros = useEditor((state) => state.distros);
  return derive(config, distros);
}

/** What the most recent change did to the finished system. */
export function useLastChange() {
  const history = useEditor((state) => state.history);
  const distros = useEditor((state) => state.distros);
  const previous = history.past.at(-1);
  if (!previous) return undefined;
  return {
    label: history.present.label,
    ...compareResolutions(
      derive(previous.state, distros).resolution,
      derive(history.present.state, distros).resolution,
    ),
  };
}

const REMASTER_MODULES = new Set<ModuleId>(['base', 'studio', 'software', 'terminal', 'image', 'advanced']);
const REMASTER_HIDDEN = [
  'software.store',
  'software.flathub',
  'look.bootMenu',
  'look.splash',
  'image.live',
  'image.uefi',
  'image.bios',
  'image.label',
  'installer',
  'base.model',
];
export const isRemaster = ({ base }: DistroConfig): boolean => base.image !== '';

export const modulesFor = (config: DistroConfig) =>
  isRemaster(config) ? MODULES.filter(({ id }) => REMASTER_MODULES.has(id)) : MODULES;
export const fieldsFor = (module: ModuleId, context: Context): Field[] =>
  FIELDS.filter(
    (field) =>
      field.module === module &&
      isVisible(field, context) &&
      !(isRemaster(context.config) && REMASTER_HIDDEN.some((prefix) => field.path.startsWith(prefix))),
  );
export const moduleOf = (path: Path): ModuleId | undefined => fieldForPath(path)?.module;
export const pathsOf = (module: ModuleId): Path[] =>
  FIELDS.filter((field) => field.module === module).map(({ path }) => path);
export const defaultsFor = ({ base }: DistroConfig): DistroConfig => ({
  ...DEFAULT_CONFIG,
  base: { ...DEFAULT_CONFIG.base, distro: base.distro, release: base.release },
});
