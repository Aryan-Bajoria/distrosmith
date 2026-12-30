import { execFileSync } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { Arch, Toolchain } from '@distrosmith/core';

export type ExecutionMode = 'auto' | 'container' | 'native';
export interface Execution {
  mode: 'container' | 'native';
  command: string[];
}

export const findCommand = (name: string): string | undefined =>
  [...(process.env.PATH ?? '').split(delimiter), '/usr/sbin', '/sbin']
    .map((directory) => join(directory, name))
    .find((path) => {
      try {
        accessSync(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });

export const HOST_ARCH: Arch = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
const ARCH_NAMES: Record<Arch, string> = { x86_64: 'x86-64', aarch64: 'ARM' };

export const isRoot = (): boolean => process.getuid?.() === 0;

/** Asks for administrator rights through the desktop's own dialog. */
export const elevated = (command: string[]): string[] =>
  isRoot() ? command : [findCommand('pkexec') ?? 'sudo', ...command];

const worksWithoutRoot = (engine: string): boolean => {
  try {
    execFileSync(engine, ['info'], { stdio: 'ignore', timeout: 8000 });
    return true;
  } catch {
    return false;
  }
};

export function chooseExecution(
  mode: ExecutionMode,
  toolchain: Toolchain,
  job: { directory: string; toolsImage: string; arch: Arch },
  cache: string,
): Execution {
  const foreign = job.arch !== HOST_ARCH;
  if (foreign && !existsSync(`/proc/sys/fs/binfmt_misc/qemu-${job.arch}`))
    throw new Error(
      `This computer cannot run ${ARCH_NAMES[job.arch]} programs yet. Install qemu-user-static, or build on ${ARCH_NAMES[job.arch]} hardware.`,
    );
  if (foreign && mode === 'native')
    throw new Error(
      `Systems for ${ARCH_NAMES[job.arch]} are built in a container on this computer. Choose the container mode.`,
    );
  const absent = toolchain.commands.filter((name) => !findCommand(name));
  if (mode === 'native' && absent.length)
    throw new Error(`These tools are not installed: ${absent.join(', ')}`);
  if (mode !== 'container' && !foreign && !absent.length)
    return {
      mode: 'native',
      command: elevated(['/bin/bash', join(job.directory, 'runner.sh'), job.directory, cache]),
    };

  const run = (engine: string) => [
    '/bin/bash',
    join(job.directory, 'container.sh'),
    engine,
    job.directory,
    cache,
    job.toolsImage,
  ];
  const docker = findCommand('docker');
  if (docker && worksWithoutRoot(docker)) return { mode: 'container', command: run(docker) };
  // Creating device files needs real root, so rootless Podman is not enough.
  const engine = findCommand('podman') ?? docker;
  if (!engine)
    throw new Error(`Install Podman or Docker, or these tools: ${absent.join(', ') || 'none are missing'}`);
  return { mode: 'container', command: elevated(run(engine)) };
}
