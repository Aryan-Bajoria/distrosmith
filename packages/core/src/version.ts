/** Compares dotted versions numerically. "rolling" is newer than any numbered release. */
export function compareVersions(a: string, b: string): number {
  if (a === b) return 0;
  if (a === 'rolling') return 1;
  if (b === 'rolling') return -1;
  const parse = (version: string) => version.split(/[.\-+~]/).map((part) => parseInt(part, 10) || 0);
  const [left, right] = [parse(a), parse(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export interface VersionRange {
  since?: string;
  until?: string;
}

export const inRange = (version: string, { since, until }: VersionRange): boolean =>
  (!since || compareVersions(version, since) >= 0) && (!until || compareVersions(version, until) < 0);
