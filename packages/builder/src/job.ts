import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { setImmediate as breathe } from 'node:timers/promises';
import { quote, readContent, type Arch, type BuildPlan, type OsFile, type Stage } from '@distrosmith/core';
import { ISO_SHELL } from '@distrosmith/iso';
import { HOST_ARCH } from './executor.ts';
import { SHELL } from './shell.generated.ts';

export interface JobOptions {
  directory: string;
  /** Finds the unpacked directory of an imported theme. */
  importDirectory?: (id: string) => string;
  /** Any text. A new value makes the build fetch packages again. */
  freshness?: string;
  extraCertificate?: string;
}

export interface JobStage {
  id: string;
  title: string;
  weight: number;
  key: string;
  tree: Stage['tree'];
}
export interface Job {
  directory: string;
  stages: JobStage[];
  toolsImage: string;
  arch: Arch;
}
type Part = string | Uint8Array;

const sha256 = (...parts: Part[]): string => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(`${part.length}\0`).update(part);
  return hash.digest('hex');
};

const within = (directory: string, path: string): string => {
  const target = join(directory, normalize(`/${path}`));
  if (!target.startsWith(`${directory}/`)) throw new Error(`${path} is not a valid file path`);
  return target;
};

function writeStageFile(directory: string, entry: OsFile): Part[] {
  const target = within(directory, entry.path);
  const content = readContent(entry);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, { mode: entry.mode ?? 0o644 });
  return [entry.path, String(entry.mode ?? ''), content];
}

const sourceIdentity = (path?: string): string => {
  if (!path) return '';
  const { size, mtimeMs } = statSync(path);
  return `${path}:${size}:${mtimeMs}`;
};

const TOOLS_CERTIFICATE = '/etc/extra-ca.crt';
const CERTIFICATE_VARIABLES = ['SSL_CERT_FILE', 'CURL_CA_BUNDLE', 'NIX_SSL_CERT_FILE', 'GIT_SSL_CAINFO'];
const PLATFORMS: Record<Arch, string> = { x86_64: 'linux/amd64', aarch64: 'linux/arm64' };
const dockerfile = (
  {
    toolchain: { image, setup },
    config: {
      base: { arch },
    },
  }: BuildPlan,
  certificate: boolean,
): string =>
  [
    `FROM ${arch === HOST_ARCH ? '' : `--platform=${PLATFORMS[arch]} `}${image}`,
    ...(certificate
      ? [
          `COPY extra-ca.crt ${TOOLS_CERTIFICATE}`,
          `ENV ${CERTIFICATE_VARIABLES.map((name) => `${name}=${TOOLS_CERTIFICATE}`).join(' ')}`,
        ]
      : []),
    `RUN ${setup}`,
    '',
  ].join('\n');

/**
 * Writes everything the runner needs into one directory. Nothing here needs special rights.
 * Some files are drawn on the way, so other work gets a turn after each one.
 */
export async function writeJob(
  plan: BuildPlan,
  { directory, importDirectory, freshness = '', extraCertificate = '' }: JobOptions,
): Promise<Job> {
  mkdirSync(join(directory, 'tools'), { recursive: true });
  const { config, toolchain } = plan;
  const keys = {
    root: sha256(
      'root',
      ISO_SHELL['build-lib'],
      freshness,
      toolchain.image,
      config.base.arch,
      sourceIdentity(plan.source),
    ),
    image: '',
  };

  const stages: JobStage[] = [];
  for (const stage of plan.stages) {
    const home = join(directory, 'stages', stage.id);
    const files = join(home, 'files');
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, 'script.sh'), `${stage.script}\n`);
    const parts: Part[] = [stage.script];
    for (const entry of stage.files) {
      parts.push(...writeStageFile(files, entry));
      await breathe();
    }
    if (stage.id === plan.importStage) {
      for (const { id, target } of plan.imports) {
        if (!importDirectory) throw new Error('An imported theme is not on this computer. Import it again.');
        cpSync(importDirectory(id), within(files, target), { recursive: true });
        parts.push(id, target);
      }
    }
    // Image stages depend on the finished system as well as on each other.
    const key = sha256(keys.root, stage.tree === 'root' ? '' : keys.image, ...parts);
    keys[stage.tree === 'root' ? 'root' : 'image'] = key;
    stages.push({ id: stage.id, title: stage.title, weight: stage.weight, key, tree: stage.tree });
  }

  const environment = {
    BUILD_ID: directory.split('/').at(-1)!,
    FAMILY: `${config.base.distro}-${config.base.release}-${config.base.arch}`,
    FILE_NAME: plan.fileName,
    PACKAGE_CACHE: plan.packageCache,
    SOURCE_DATE_EPOCH: String(config.image.reproducible ? config.image.epoch : Math.floor(Date.now() / 1000)),
    SOURCE_IMAGE: plan.source ?? '',
    EXTRA_CA: extraCertificate && join(directory, 'tools', 'extra-ca.crt'),
  };
  const recipe = dockerfile(plan, Boolean(extraCertificate));
  const contents: Record<string, Part> = {
    ...(extraCertificate ? { 'tools/extra-ca.crt': readFileSync(extraCertificate) } : {}),
    'tools/Dockerfile': recipe,
    'env.sh': `${Object.entries(environment)
      .map(([name, value]) => `export ${name}=${quote(value)}`)
      .join('\n')}\n`,
    'stages.tsv': `${stages.map(({ id, tree, key }) => [id, tree, key].join('\t')).join('\n')}\n`,
    'build-lib.sh': ISO_SHELL['build-lib'],
    'runner.sh': SHELL.runner,
    'container.sh': SHELL.container,
    control: '',
  };
  for (const [name, content] of Object.entries(contents)) writeFileSync(join(directory, name), content);
  return {
    directory,
    stages,
    toolsImage: `distrosmith-tools:${sha256(recipe).slice(0, 12)}`,
    arch: config.base.arch,
  };
}
