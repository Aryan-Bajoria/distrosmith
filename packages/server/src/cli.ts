import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  Build,
  imageConfig,
  inspectImage,
  testInVm,
  type VmFirmware,
  type VmTest,
} from '@distrosmith/builder';
import { loadConfig, readContent, type DistroConfig } from '@distrosmith/core';
import { createPlan } from '@distrosmith/distros';
import { resolve, validate } from '@distrosmith/engine';
import { ThemeLibrary, loadPackageIndex, resolveClosure } from '@distrosmith/integrations';
import { createApp } from './app.ts';
import { resolvePaths } from './paths.ts';

const USAGE = `distrosmith                         open the interface
distrosmith serve [--port N]        serve the interface without opening a browser
distrosmith check CONFIG            report problems, and look packages up in the real package list
distrosmith build CONFIG [--mode auto|container|native] [--fresh]
distrosmith test IMAGE [--install] [--firmware uefi|bios]
distrosmith inspect IMAGE           show what is in an image
distrosmith plan CONFIG [STAGE]     print the build stages, or one stage's script and files
`;

const readConfig = (path = ''): DistroConfig => loadConfig(JSON.parse(readFileSync(path, 'utf8')));
const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '0' },
    mode: { type: 'string', default: 'auto' },
    fresh: { type: 'boolean' },
    install: { type: 'boolean' },
    firmware: { type: 'string', default: 'uefi' },
    help: { type: 'boolean', short: 'h' },
    token: { type: 'string' },
  },
});
const [command = 'open', target, detail] = positionals;

async function serve(openBrowser: boolean): Promise<void> {
  const assets = join(dirname(fileURLToPath(import.meta.url)), 'gui');
  const { server, token } = createApp({ paths: resolvePaths(), assets, token: values.token });
  await new Promise<void>((ready) => server.listen(Number(values.port), '127.0.0.1', ready));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/?token=${token}`;
  console.log(`Distrosmith is running at ${address}`);
  if (openBrowser)
    spawn('xdg-open', [address], { stdio: 'ignore', detached: true })
      .once('error', () => console.log('Open that address in a browser.'))
      .unref();
}

const onInterrupt = (stop: () => void) => {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
};

async function build(): Promise<number> {
  const paths = resolvePaths();
  const themes = new ThemeLibrary(paths.themes);
  const running = await Build.start(createPlan(readConfig(target)), {
    builds: paths.builds,
    cache: paths.cache,
    mode: values.mode as 'auto',
    importDirectory: (id) => themes.pathOf(id),
    freshness: values.fresh ? String(Date.now()) : '',
    extraCertificate: process.env.DISTROSMITH_CA ?? process.env.NODE_EXTRA_CA_CERTS,
  });
  onInterrupt(() => running.cancel());
  let shown = '';
  return new Promise((done) =>
    running.on('state', (state) => {
      const stage = state.stages.find(({ status }) => status === 'running');
      const line = `${String(Math.round(state.progress * 100)).padStart(3)}%  ${stage?.title ?? state.status}`;
      if (line !== shown) console.log((shown = line));
      if (!['finished', 'failed', 'cancelled'].includes(state.status)) return;
      if (state.problem)
        console.log(
          `${state.problem.title}. ${state.problem.advice}\nLog: ${join(running.directory, 'log.txt')}`,
        );
      if (state.status === 'finished')
        console.log(
          `${join(running.directory, 'out', state.fileName)} (${megabytes(state.metrics.iso ?? 0)})`,
        );
      done(state.status === 'finished' ? 0 : 1);
    }),
  );
}

async function check(): Promise<number> {
  const config = readConfig(target);
  const resolution = resolve(config);
  const issues = validate(resolution);
  for (const { severity, title, detail: text } of issues) console.log(`${severity}: ${title}. ${text}`);
  const closure = resolveClosure(
    await loadPackageIndex(config, { cache: resolvePaths().http }),
    resolution.packages.filter(({ source }) => source === 'repo').map(({ name }) => name),
  );
  for (const { name, suggestions } of closure.missing)
    console.log(
      `error: ${name} is not in the package list${suggestions.length ? `. Similar: ${suggestions.join(', ')}` : ''}`,
    );
  for (const { name, use } of closure.transitional)
    console.log(`warning: ${name} is a transitional package. Use ${use.join(', ')}`);
  console.log(
    `${closure.packages.length} packages, ${megabytes(closure.download)} to download, ${megabytes(closure.installed)} installed`,
  );
  return closure.missing.length || issues.some(({ severity }) => severity === 'error') ? 1 : 0;
}

async function test(): Promise<number> {
  const directory = `${resolvePath(target!)}.test`;
  const interrupted = new AbortController();
  onInterrupt(() => interrupted.abort());
  const image = resolvePath(target!);
  const result = await testInVm({
    image,
    directory,
    arch: (await imageConfig(image))?.base.arch,
    test: (values.install ? 'install' : 'live') as VmTest,
    firmware: values.firmware as VmFirmware,
    onStep: console.log,
    signal: interrupted.signal,
  });
  console.log(result.ok ? `Passed in ${result.seconds} seconds` : `Failed: ${result.problem}`);
  if (result.failedUnits.length) console.log(`Services that failed: ${result.failedUnits.join(', ')}`);
  if (result.screenshot) console.log(`Screenshot: ${result.screenshot}`);
  return result.ok ? 0 : 1;
}

function plan(): number {
  const { stages } = createPlan(readConfig(target));
  const chosen = stages.find(({ id }) => id === detail);
  if (!chosen) {
    for (const { id, title, files } of stages)
      console.log(`${id.padEnd(16)} ${title} (${files.length} files)`);
    return 0;
  }
  console.log(chosen.script);
  for (const entry of chosen.files) {
    const content = readContent(entry);
    console.log(
      `\n### ${entry.path}\n${typeof content === 'string' ? content : `(${content.length} bytes)`}`,
    );
  }
  return 0;
}

const COMMANDS: Record<string, () => Promise<number | void> | number> = {
  open: () => serve(true),
  serve: () => serve(false),
  build,
  check,
  test,
  plan,
  inspect: async () => {
    const { files, ...info } = await inspectImage(resolvePath(target!));
    console.log(JSON.stringify(info, null, 2));
    for (const { size, path } of files.slice(0, 20)) console.log(`${megabytes(size).padStart(9)}  ${path}`);
  },
};

const run = values.help ? undefined : COMMANDS[command];
if (!run || (!['open', 'serve'].includes(command) && !target)) {
  process.stdout.write(USAGE);
  process.exitCode = values.help ? 0 : 2;
} else {
  Promise.resolve()
    .then(run)
    .then(
      (code) => {
        if (code) process.exitCode = code;
      },
      (error: Error) => {
        console.error(error.message);
        process.exitCode = 1;
      },
    );
}
