import type { DistroConfig } from '@distrosmith/core';
import type { BuildState } from './build.ts';
import type { VmResult } from './vm.ts';

export interface BuildReport {
  state: BuildState;
  config: DistroConfig;
  packages: string[];
  checksum: string;
  tests: VmResult[];
}

const size = (bytes = 0): string =>
  bytes > 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.round(bytes / 1e6)} MB`;
const duration = (seconds: number): string =>
  seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;

/** A record of one build that can be kept next to the image. */
export function markdownReport({ state, config, packages, checksum, tests }: BuildReport): string {
  const { identity, base, desktop, system, image } = config;
  const took = Math.round(((state.finishedAt ?? Date.now()) - state.startedAt) / 1000);
  const rows = (entries: Array<[string, string]>) =>
    entries.map(([name, value]) => `| ${name} | ${value} |`).join('\n');
  const notes = state.stages.flatMap(({ title, notes: found }) => found.map((note) => `- ${title}: ${note}`));
  return `# ${identity.name} ${identity.version}

${state.status === 'finished' ? 'The build finished.' : `The build ${state.status}.`} It took ${duration(took)} on ${new Date(state.startedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC.

| | |
|---|---|
${rows([
  ['File', state.fileName],
  ['Image size', size(state.metrics.iso)],
  ['Installed size', size(state.metrics.installed)],
  ['Checksum', `\`${checksum}\``],
  ['Base', `${base.distro} ${base.release}, ${base.arch}, ${base.model}`],
  ['Desktop', [desktop.primary, ...desktop.extra].join(', ')],
  ['Kernel, bootloader, filesystem', `${system.kernel}, ${system.bootloader}, ${system.filesystem}`],
  ['Compression', `${image.compression} ${image.compression === 'zstd' ? image.level : ''}`.trim()],
  [
    'Reproducible',
    image.reproducible
      ? `yes, dated ${new Date(image.epoch * 1000).toISOString().slice(0, 10)}${base.snapshot ? ` with packages from ${base.snapshot}` : ''}`
      : 'no',
  ],
])}

## Stages

| Stage | Result | Time |
|---|---|---|
${state.stages.map(({ title, status, seconds }) => `| ${title} | ${status === 'cached' ? 'reused' : status} | ${status === 'cached' ? '' : duration(seconds)} |`).join('\n')}

## Tests

${tests.length ? tests.map((test) => `- ${test.test === 'install' ? 'Installation' : 'Live session'}, ${test.firmware.toUpperCase()}: ${test.ok ? 'passed' : `failed. ${test.problem}`} (${duration(test.seconds)})${test.failedUnits.length ? `. Services that failed: ${test.failedUnits.join(', ')}` : ''}`).join('\n') : 'No tests were run on this image.'}
${notes.length ? `\n## Notes\n\n${notes.join('\n')}\n` : ''}
## Packages (${packages.length})

\`\`\`
${packages.join('\n')}
\`\`\`
`;
}
