import type { Path } from '@distrosmith/core';

/** An error stops the build, a warning deserves a look, and advice is shown only next to its option. */
export type Severity = 'error' | 'warning' | 'advice';

export interface Fix {
  label: string;
  changes: Array<[Path, unknown]>;
}

export interface Issue {
  id: string;
  severity: Severity;
  path: Path;
  title: string;
  detail: string;
  fix?: Fix;
}
