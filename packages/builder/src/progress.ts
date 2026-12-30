/** Turns the output of package managers into a share of the work done. */
interface Pattern {
  total?: RegExp;
  step?: RegExp;
  from: number;
  to: number;
  label: string;
}

const PATTERNS: Pattern[] = [
  { total: /(\d+) newly installed/, from: 0, to: 0, label: '' },
  { step: /^Get:\d+ \S+ \S+ \S+ (\S+)/, from: 0, to: 0.4, label: 'Downloading' },
  { step: /^Unpacking ([^\s:]+)/, from: 0.4, to: 0.7, label: 'Unpacking' },
  { step: /^Setting up ([^\s:]+)/, from: 0.7, to: 1, label: 'Setting up' },
  { total: /^Packages? \((\d+)\)/, from: 0, to: 0, label: '' },
  { step: /^\s*(\S+) downloading\.\.\./, from: 0, to: 0.4, label: 'Downloading' },
];
/** Tools that print their own `(3/120)` counters. */
const COUNTER = /^\s*[([]\s*(\d+)\/(\d+)[)\]]\s+(.+?)(?:\s{2,}|\.\.\.|$)/;

export interface StageProgress {
  share: number;
  text: string;
}

export function createProgressReader(): (line: string) => StageProgress | undefined {
  let total = 0;
  let share = 0;
  const counts = new Map<string, number>();
  const advance = (next: number, text: string): StageProgress => ({
    share: (share = Math.max(share, Math.min(next, 1))),
    text,
  });

  return (line) => {
    const counter = line.match(COUNTER);
    if (counter) return advance(Number(counter[1]) / Number(counter[2]), counter[3]!.trim());
    for (const { total: totalPattern, step, from, to, label } of PATTERNS) {
      const found = totalPattern && line.match(totalPattern);
      if (found) {
        total = Number(found[1]);
        counts.clear();
        return undefined;
      }
      const match = step && line.match(step);
      if (!match) continue;
      const count = (counts.get(label) ?? 0) + 1;
      counts.set(label, count);
      return advance(total ? from + (to - from) * Math.min(count / total, 1) : share, `${label} ${match[1]}`);
    }
    return undefined;
  };
}
