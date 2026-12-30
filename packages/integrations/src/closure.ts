import type { PackageIndex } from './package-index.ts';

export interface Missing {
  name: string;
  suggestions: string[];
}
export interface Transitional {
  name: string;
  use: string[];
}
export interface Closure {
  packages: string[];
  /** Bytes. */
  download: number;
  installed: number;
  missing: Missing[];
  transitional: Transitional[];
  /** Direct request that first brought each package in. */
  because: Record<string, string>;
}

const TRANSITIONAL = /transitional|dummy package|obsolete package/i;

/** Every package that installing `wanted` brings in, following virtual packages and alternatives. */
export function resolveClosure(index: PackageIndex, wanted: string[]): Closure {
  const because = new Map<string, string>();
  const missing: Missing[] = [];
  const queue: Array<[name: string, origin: string]> = [];
  for (const name of new Set(wanted)) {
    if (index.get(name)) queue.push([name, name]);
    else missing.push({ name, suggestions: similar(index, name) });
  }
  while (queue.length) {
    const [name, origin] = queue.shift()!;
    const record = index.get(name);
    if (!record || because.has(record.name)) continue;
    because.set(record.name, origin);
    for (const alternatives of record.depends) {
      if (
        alternatives.some((option) => {
          const found = index.get(option);
          return found && because.has(found.name);
        })
      )
        continue;
      const chosen =
        alternatives.find((option) => index.has(option)) ?? alternatives.find((option) => index.get(option));
      if (chosen) queue.push([chosen, origin]);
    }
  }
  const records = [...because.keys()].map((name) => index.get(name)!);
  const sum = (key: 'download' | 'installed') => records.reduce((total, record) => total + record[key], 0);
  return {
    packages: records.map(({ name }) => name).sort(),
    download: sum('download'),
    installed: sum('installed'),
    missing,
    because: Object.fromEntries(because),
    transitional: wanted.flatMap((name) => {
      const record = index.get(name);
      return record && TRANSITIONAL.test(record.description)
        ? [{ name, use: record.depends.map(([first]) => first!).slice(0, 3) }]
        : [];
    }),
  };
}

function similar(index: PackageIndex, name: string): string[] {
  const stem = name.replace(/^(python3?|qt[56]|lib|gnome-shell-extension)-?/, '').replace(/[-_.\d]+$/, '');
  if (stem.length < 3) return [];
  return index
    .names()
    .filter((candidate) => candidate.includes(stem) || distance(candidate, name) <= 2)
    .sort((a, b) => distance(a, name) - distance(b, name))
    .slice(0, 4);
}

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1)
      row[j] = Math.min(
        previous[j]! + 1,
        row[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    previous = row;
  }
  return previous[b.length]!;
}
