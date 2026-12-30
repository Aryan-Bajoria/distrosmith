import { findComponent, desktopById, type Distro } from '@distrosmith/catalog';
import { deepEqual, getPath, setPaths, slug, type DistroConfig, type Path } from '@distrosmith/core';
import { createContext, type Context } from './context.ts';
import { fieldForPath } from './fields.ts';
import { resolve } from './resolve.ts';
import type { Issue } from './issues.ts';
import { validate } from './validate.ts';

/** A choice that was changed because it cannot work with the new base or desktop. */
export interface Adjustment {
  path: Path;
  /** What the person had chosen, so that it can come back when it works again. */
  wanted: unknown;
  given: unknown;
  title: string;
  reason: string;
}

/** Choices that many others depend on. After changing one, the rest should follow by themselves. */
const FOUNDATIONS = ['base.', 'desktop.primary'];
export const isFoundation = (path: Path): boolean => FOUNDATIONS.some((prefix) => path.startsWith(prefix));

const MOST_ADJUSTMENTS = 40;

const errorsOf = (config: DistroConfig, distros?: Distro[]): Issue[] =>
  validate(resolve(config, createContext(config, distros))).filter(({ severity }) => severity === 'error');

const nameOf = (id: string): string => findComponent(id)?.name ?? desktopById(id)?.name ?? id;

function describe(path: Path, wanted: unknown, given: unknown, context: Context): string {
  if (Array.isArray(wanted) && Array.isArray(given)) {
    const removed = wanted.filter((entry) => !given.includes(entry));
    return `${removed.map(nameOf).join(', ')} left out`;
  }
  if (given === 'auto' || given === 'none') return `${nameOf(String(wanted))} left out`;
  const field = fieldForPath(path);
  const control = field?.control;
  const option =
    control?.type === 'choice'
      ? control.options(context).find(({ value }) => value === given)?.label
      : typeof given === 'boolean'
        ? given
          ? 'on'
          : 'off'
        : nameOf(String(given));
  return `${field?.label ?? path} is now ${option ?? nameOf(String(given))}`;
}

/** Where each desktop has its panel when nobody has moved it. Everything else has it at the top. */
const PANEL_AT_BOTTOM = new Set(['kde', 'cinnamon', 'budgie', 'lxqt']);
const usualPanel = (desktop: string) => (PANEL_AT_BOTTOM.has(desktop) ? 'bottom' : 'top');

/** Moves the panel to where the new desktop usually has it, unless it was placed by hand. */
function movePanel(before: DistroConfig, after: DistroConfig): DistroConfig {
  const unmoved = before.shell.barPosition === usualPanel(before.desktop.primary);
  const same = after.shell.barPosition === before.shell.barPosition;
  if (!unmoved || !same) return after;
  return setPaths(after, [['shell.barPosition', usualPanel(after.desktop.primary)]]);
}

/** A short name for files and the network: "Harbour Linux" becomes "harbour". */
function shortName(name: string): string {
  const short = slug(name.replace(/\s+(gnu\/linux|linux|os)$/i, ''));
  return (short.length > 2 ? short : slug(name)).slice(0, 31);
}

/** Lets the identifier and the computer name follow the name, until someone edits them. */
export function rename(config: DistroConfig, name: string): Array<[Path, unknown]> {
  const { identity } = config;
  const before = shortName(identity.name);
  const after = shortName(name);
  const changes: Array<[Path, unknown]> = [['identity.name', name]];
  if (!/^[a-z]/.test(after)) return changes;
  if (identity.id === before) changes.push(['identity.id', after]);
  if (identity.hostname === before) changes.push(['identity.hostname', after]);
  return changes;
}

/** Applies the fixes for problems that a change caused elsewhere, one at a time until none are left. */
export function adapt(
  before: DistroConfig,
  after: DistroConfig,
  changed: Path[],
  distros?: Distro[],
): { config: DistroConfig; adjustments: Adjustment[] } {
  const known = new Set(errorsOf(before, distros).map(({ id }) => id));
  const reasons = new Map<Path, string>();
  let config = movePanel(before, after);
  for (let round = 0; round < MOST_ADJUSTMENTS; round++) {
    const issue = errorsOf(config, distros).find(
      ({ id, fix, path }) => fix && !known.has(id) && !changed.includes(path),
    );
    if (!issue) break;
    const next = setPaths(config, issue.fix!.changes);
    if (deepEqual(next, config)) break;
    for (const [path] of issue.fix!.changes) if (!reasons.has(path)) reasons.set(path, issue.title);
    config = next;
  }
  const context = createContext(config, distros);
  const adjustments = [...reasons].flatMap(([path, reason]) => {
    const wanted = getPath(after, path);
    const given = getPath(config, path);
    if (deepEqual(wanted, given)) return [];
    return [{ path, wanted, given, reason, title: describe(path, wanted, given, context) }];
  });
  return { config, adjustments };
}

/** Puts back choices that were adjusted earlier and that nobody has touched since. */
export const restoreWanted = (config: DistroConfig, adjusted: Adjustment[]): DistroConfig =>
  setPaths(
    config,
    adjusted
      .filter(({ path, given }) => deepEqual(getPath(config, path), given))
      .map(({ path, wanted }): [Path, unknown] => [path, wanted]),
  );
