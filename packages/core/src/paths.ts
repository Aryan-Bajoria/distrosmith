export type Path = string;

export function getPath(source: unknown, path: Path): unknown {
  return path.split('.').reduce<any>((node, key) => node?.[key], source);
}

/** Returns a copy of `source` with one value replaced; untouched branches are shared. */
export function setPath<T>(source: T, path: Path, value: unknown): T {
  const [head, ...rest] = path.split('.') as [string, ...string[]];
  const node = source as any;
  const next = rest.length ? setPath(node?.[head] ?? {}, rest.join('.'), value) : value;
  if (Array.isArray(node)) return node.with(Number(head), next) as T;
  return { ...node, [head]: next };
}

export function setPaths<T>(source: T, changes: Array<[Path, unknown]>): T {
  return changes.reduce((result, [path, value]) => setPath(result, path, value), source);
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Fills missing keys in `partial` from `defaults`; arrays are replaced, never merged. */
export function mergeDefaults<T>(defaults: T, partial: unknown): T {
  if (partial === undefined || partial === null) return structuredClone(defaults);
  if (!isPlainObject(defaults) || !isPlainObject(partial)) return partial as T;
  const merged: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(defaults), ...Object.keys(partial)])) {
    merged[key] = mergeDefaults((defaults as Record<string, unknown>)[key], partial[key]);
  }
  return merged as T;
}

export const deepEqual = (a: unknown, b: unknown): boolean => stableStringify(a) === stableStringify(b);

/** JSON with sorted keys, so equal configurations always hash the same. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isPlainObject(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
