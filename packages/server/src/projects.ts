import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { loadConfig, type DistroConfig } from '@distrosmith/core';

export interface ProjectSummary {
  id: string;
  name: string;
  distro: string;
  release: string;
  desktop: string;
  updated: number;
}
export interface Project {
  id: string;
  config: DistroConfig;
  updated: number;
}

export class NotFound extends Error {}

/** One JSON file per project. The previous version is kept beside it. */
export class ProjectStore {
  constructor(private readonly directory: string) {}

  private path(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new NotFound('There is no such project');
    return join(this.directory, `${id}.json`);
  }

  list(): ProjectSummary[] {
    return readdirSync(this.directory)
      .filter((name) => name.endsWith('.json'))
      .flatMap((name) => {
        try {
          const { id, config, updated } = this.read(name.slice(0, -5));
          return [
            {
              id,
              name: config.identity.name,
              distro: config.base.distro,
              release: config.base.release,
              desktop: config.desktop.primary,
              updated,
            },
          ];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.updated - a.updated);
  }

  read(id: string): Project {
    const path = this.path(id);
    if (!existsSync(path)) throw new NotFound('There is no such project');
    const parse = (source: string) => loadConfig(JSON.parse(readFileSync(source, 'utf8')));
    let config: DistroConfig;
    try {
      config = parse(path);
    } catch {
      config = parse(`${path}.previous`);
    }
    return { id, config, updated: statSync(path).mtimeMs };
  }

  create(config: DistroConfig): Project {
    return this.write(randomUUID(), config);
  }

  write(id: string, config: DistroConfig): Project {
    const path = this.path(id);
    const next = `${path}.next`;
    writeFileSync(next, JSON.stringify(loadConfig(config), null, 2));
    if (existsSync(path)) renameSync(path, `${path}.previous`);
    renameSync(next, path);
    return this.read(id);
  }

  /** Moves the project aside so that a mistake can be undone. */
  remove(id: string): void {
    const trash = join(this.directory, 'removed');
    const path = this.path(id);
    if (!existsSync(path)) throw new NotFound('There is no such project');
    mkdirSync(trash, { recursive: true });
    renameSync(path, join(trash, `${id}.json`));
  }

  restore(id: string): Project {
    this.path(id);
    renameSync(join(this.directory, 'removed', `${id}.json`), this.path(id));
    return this.read(id);
  }
}
