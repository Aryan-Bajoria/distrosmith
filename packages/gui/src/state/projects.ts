import { loadConfig, type DistroConfig } from '@distrosmith/core';
import type { Project, ProjectSummary } from '@distrosmith/server';
import { api } from './api.ts';

export interface ProjectSource {
  list: () => Promise<ProjectSummary[]>;
  read: (id: string) => Promise<Project>;
  create: (config: DistroConfig) => Promise<Project>;
  write: (id: string, config: DistroConfig) => Promise<{ updated: number }>;
  remove: (id: string) => Promise<unknown>;
  restore: (id: string) => Promise<Project>;
}

const PREFIX = 'distrosmith:project:';
const REMOVED = 'distrosmith:removed:';

/** Keeps projects in this browser when no build service is running. */
export function browserProjects(storage: Storage): ProjectSource {
  const read = (id: string, prefix = PREFIX): Project => {
    const saved = storage.getItem(prefix + id);
    if (!saved) throw new Error('There is no such project');
    const { config, updated } = JSON.parse(saved) as Project;
    return { id, config: loadConfig(config), updated };
  };
  const write = (id: string, config: DistroConfig): Project => {
    const project = { id, config, updated: Date.now() };
    try {
      storage.setItem(PREFIX + id, JSON.stringify(project));
    } catch {
      throw new Error('This browser has no space left. Use a smaller wallpaper file');
    }
    return project;
  };
  const move = (id: string, from: string, to: string) => {
    storage.setItem(to + id, storage.getItem(from + id)!);
    storage.removeItem(from + id);
  };
  return {
    list: async () =>
      Array.from({ length: storage.length }, (_, index) => storage.key(index)!)
        .filter((key) => key.startsWith(PREFIX))
        .flatMap((key) => {
          try {
            const { id, config, updated } = read(key.slice(PREFIX.length));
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
        .sort((a, b) => b.updated - a.updated),
    read: async (id) => read(id),
    create: async (config) => write(crypto.randomUUID(), config),
    write: async (id, config) => write(id, config),
    remove: async (id) => move(id, PREFIX, REMOVED),
    restore: async (id) => {
      move(id, REMOVED, PREFIX);
      return read(id);
    },
  };
}

export const serverProjects: ProjectSource = api.projects;
