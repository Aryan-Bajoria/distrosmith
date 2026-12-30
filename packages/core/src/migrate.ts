import { DEFAULT_CONFIG, SCHEMA_VERSION, type DistroConfig } from './config.ts';
import { mergeDefaults } from './paths.ts';

type Migration = (config: any) => any;

/** `migrations[n]` upgrades a schema `n` document to `n + 1`. */
const migrations: Record<number, Migration> = {};

export class ConfigError extends Error {}

export function loadConfig(input: unknown): DistroConfig {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ConfigError('This file is not a Distrosmith configuration.');
  }
  let document: any = structuredClone(input);
  const version = document.schema ?? SCHEMA_VERSION;
  if (version > SCHEMA_VERSION) {
    throw new ConfigError(`This configuration needs a newer version of Distrosmith (format ${version}).`);
  }
  for (let v = version; v < SCHEMA_VERSION; v++) document = migrations[v]?.(document) ?? document;
  return { ...mergeDefaults(DEFAULT_CONFIG, document), schema: SCHEMA_VERSION };
}
