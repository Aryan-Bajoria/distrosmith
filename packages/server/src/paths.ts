import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Paths {
  projects: string;
  builds: string;
  cache: string;
  http: string;
  themes: string;
}

export function resolvePaths(environment = process.env): Paths {
  const data =
    environment.DISTROSMITH_DATA ??
    join(environment.XDG_DATA_HOME ?? join(homedir(), '.local/share'), 'distrosmith');
  const cache =
    environment.DISTROSMITH_CACHE ??
    join(environment.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'distrosmith');
  const paths = {
    projects: join(data, 'projects'),
    builds: join(data, 'builds'),
    themes: join(data, 'themes'),
    cache: join(cache, 'build'),
    http: join(cache, 'http'),
  };
  for (const directory of Object.values(paths)) mkdirSync(directory, { recursive: true });
  return paths;
}
