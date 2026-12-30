import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import {
  Build,
  SHELL,
  elevated,
  markdownReport,
  openInWindow,
  testInVm,
  type BuildState,
  type ExecutionMode,
  type VmFirmware,
  type VmResult,
  type VmTest,
} from '@distrosmith/builder';
import { loadConfig, type BuildPlan, type DistroConfig } from '@distrosmith/core';
import type { Paths } from './paths.ts';
import { NotFound } from './projects.ts';
import { RequestError } from './http.ts';

export interface TaskState {
  kind: 'vm' | 'usb';
  status: 'running' | 'finished' | 'failed';
  progress: number;
  steps: string[];
  problem?: string;
  result?: VmResult;
}
type BuildEvents = { state: [BuildState]; log: [string]; task: [TaskState] };

const LOG_LINES = 2000;
const readJson = <T>(path: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
};

export class BuildManager {
  private readonly running = new Map<string, Build>();
  private readonly listeners = new Map<string, EventEmitter<BuildEvents>>();
  private readonly tasks = new Map<string, TaskState>();
  private readonly stops = new Map<string, () => void>();
  private preparing = false;

  constructor(
    private readonly paths: Paths,
    private readonly importDirectory: (id: string) => string,
  ) {}

  private directory(id: string): string {
    const directory = join(this.paths.builds, id);
    if (!/^[\w.-]+$/.test(id) || id.startsWith('.') || !existsSync(directory))
      throw new NotFound('There is no such build');
    return directory;
  }

  events(id: string): EventEmitter<BuildEvents> {
    const emitter = this.listeners.get(id) ?? new EventEmitter<BuildEvents>().setMaxListeners(50);
    this.listeners.set(id, emitter);
    return emitter;
  }

  async start(plan: BuildPlan, options: { mode?: ExecutionMode; fresh?: boolean }): Promise<BuildState> {
    if (this.preparing) throw new RequestError(409, 'Another build is being prepared');
    const active = [...this.running.values()].find(
      ({ state }) => state.status === 'running' || state.status === 'paused',
    );
    if (active) throw new RequestError(409, `${active.state.title} is still being built`);
    const freshnessPath = join(this.paths.cache, `freshness-${plan.config.base.distro}`);
    if (options.fresh) writeFileSync(freshnessPath, String(Date.now()));
    this.preparing = true;
    const build = await Build.start(plan, {
      builds: this.paths.builds,
      cache: this.paths.cache,
      mode: options.mode,
      importDirectory: this.importDirectory,
      freshness: readJson(freshnessPath, 0).toString(),
      extraCertificate: process.env.DISTROSMITH_CA ?? process.env.NODE_EXTRA_CA_CERTS,
    }).finally(() => {
      this.preparing = false;
    });
    const { id } = build.state;
    this.running.set(id, build);
    build.on('state', (state) => {
      this.events(id).emit('state', state);
      if (state.status === 'finished') this.writeReport(id);
    });
    build.on('log', (line) => this.events(id).emit('log', line));
    return build.state;
  }

  state(id: string): BuildState {
    const live = this.running.get(id)?.state;
    if (live) return live;
    const saved = readJson<BuildState | undefined>(join(this.directory(id), 'state.json'), undefined);
    if (!saved) throw new NotFound('This build was interrupted before it saved anything');
    return saved;
  }

  list(): BuildState[] {
    return readdirSync(this.paths.builds)
      .sort()
      .reverse()
      .flatMap((id) => {
        try {
          return [this.state(id)];
        } catch {
          return [];
        }
      });
  }

  control(id: string, action: 'pause' | 'resume' | 'cancel' | 'retry'): BuildState {
    const build = this.running.get(id);
    if (!build)
      throw new NotFound('This build is no longer running. Start it again to continue from finished stages.');
    build[action]();
    return build.state;
  }

  log(id: string): string[] {
    return readFileSync(join(this.directory(id), 'log.txt'), 'utf8')
      .split('\n')
      .slice(-LOG_LINES);
  }
  file(id: string, name: string): string {
    const path = join(this.directory(id), 'out', name);
    if (!/^[\w.-]+$/.test(name) || !existsSync(path)) throw new NotFound('There is no such file');
    return path;
  }
  config(id: string): DistroConfig {
    return loadConfig(readJson(join(this.directory(id), 'config.json'), {}));
  }
  image(id: string): string {
    return this.file(id, this.state(id).fileName);
  }

  contents(id: string): Array<{ path: string; size: number }> {
    return readFileSync(this.file(id, `${this.state(id).fileName}.contents`), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [size, path] = line.split('\t');
        return { path: path!, size: Number(size) };
      });
  }

  packages(id: string): string[] {
    try {
      return readFileSync(this.file(id, `${this.state(id).fileName}.packages`), 'utf8')
        .split('\n')
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  remove(id: string): void {
    const directory = this.directory(id);
    const status = this.running.get(id)?.state.status;
    if (status === 'running' || status === 'paused')
      throw new RequestError(409, 'Cancel the build before removing it');
    this.running.delete(id);
    rmSync(directory, { recursive: true });
  }

  private tests(id: string): VmResult[] {
    return readJson(join(this.directory(id), 'tests.json'), []);
  }

  writeReport(id: string): string {
    const state = this.state(id);
    const checksumFile = state.files.find(({ name }) => /\.sha(256|512)$/.test(name));
    const checksum = checksumFile
      ? readFileSync(this.file(id, checksumFile.name), 'utf8').split(' ')[0]!
      : '';
    const report = markdownReport({
      state,
      config: this.config(id),
      packages: this.packages(id),
      checksum,
      tests: this.tests(id),
    });
    writeFileSync(join(this.directory(id), 'out', `${state.fileName}.report.md`), report);
    return report;
  }

  task(id: string): TaskState | undefined {
    return this.tasks.get(id);
  }
  stopTask(id: string): void {
    this.stops.get(id)?.();
  }

  private startTask(
    id: string,
    kind: TaskState['kind'],
    work: (update: (change: Partial<TaskState>) => void) => Promise<Partial<TaskState>>,
  ): TaskState {
    if (this.tasks.get(id)?.status === 'running')
      throw new RequestError(409, 'Wait for the current test or copy to finish');
    const task: TaskState = { kind, status: 'running', progress: 0, steps: [] };
    const update = (change: Partial<TaskState>) => {
      Object.assign(task, change);
      this.events(id).emit('task', task);
    };
    this.tasks.set(id, task);
    work(update)
      .then(
        (change) => update({ status: 'finished', progress: 1, ...change }),
        (error: Error) => update({ status: 'failed', problem: error.message }),
      )
      .finally(() => this.stops.delete(id));
    return task;
  }

  testInVm(id: string, test: VmTest, firmware: VmFirmware): TaskState {
    const image = this.image(id);
    return this.startTask(id, 'vm', async (update) => {
      const abort = new AbortController();
      this.stops.set(id, () => abort.abort());
      const steps: string[] = [];
      const result = await testInVm({
        image,
        test,
        firmware,
        arch: this.config(id).base.arch,
        directory: join(this.directory(id), 'vm'),
        signal: abort.signal,
        onStep: (text) => {
          steps.push(text);
          update({ steps: [...steps] });
        },
      });
      writeFileSync(
        join(this.directory(id), 'tests.json'),
        JSON.stringify([
          ...this.tests(id).filter((earlier) => earlier.test !== test || earlier.firmware !== firmware),
          result,
        ]),
      );
      this.writeReport(id);
      return { result, status: result.ok ? 'finished' : 'failed', problem: result.problem };
    });
  }

  screenshot(id: string): string {
    const path = this.tests(id).at(-1)?.screenshot;
    if (!path || !existsSync(path)) throw new NotFound('There is no picture of this test');
    return path;
  }

  openInWindow(id: string, firmware: VmFirmware): void {
    openInWindow({
      image: this.image(id),
      directory: join(this.directory(id), 'try'),
      firmware,
      arch: this.config(id).base.arch,
    }).unref();
  }

  writeToUsb(id: string, device: string): TaskState {
    const image = this.image(id);
    const program = join(this.directory(id), 'usb.sh');
    writeFileSync(program, SHELL.usb, { mode: 0o755 });
    return this.startTask(
      id,
      'usb',
      (update) =>
        new Promise((resolve, reject) => {
          const [command, ...parameters] = elevated(['/bin/bash', program, image, device]);
          const child = spawn(command!, parameters, { stdio: ['ignore', 'pipe', 'pipe'] });
          let problem = 'The drive could not be written';
          createInterface({ input: child.stdout }).on('line', (line) => {
            const [, share, text] = line.match(/^::progress (\d+) (.*)$/) ?? [];
            if (share) update({ progress: Number(share) / 100, steps: [text!] });
            if (line.startsWith('::error ')) problem = line.slice(8);
          });
          child.once('error', reject);
          child.once('close', (code) =>
            code === 0
              ? resolve({ steps: ['The drive is ready and matches the image'] })
              : reject(new Error(problem)),
          );
        }),
    );
  }
}
