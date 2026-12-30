import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { BuildPlan } from '@distrosmith/core';
import { chooseExecution, type Execution, type ExecutionMode } from './executor.ts';
import { explain, type Explanation } from './explain.ts';
import { writeJob, type Job, type JobOptions } from './job.ts';
import { createProgressReader, type StageProgress } from './progress.ts';

export type StageStatus = 'waiting' | 'running' | 'cached' | 'done' | 'failed';
export type BuildStatus = 'running' | 'paused' | 'finished' | 'failed' | 'cancelled';

export interface StageState {
  id: string;
  title: string;
  weight: number;
  status: StageStatus;
  progress: number;
  text: string;
  seconds: number;
  startedAt?: number;
  notes: string[];
}

export interface BuildState {
  id: string;
  title: string;
  fileName: string;
  status: BuildStatus;
  mode: Execution['mode'];
  startedAt: number;
  finishedAt?: number;
  progress: number;
  /** Seconds left, going by how long each stage took before. */
  remaining?: number;
  stages: StageState[];
  metrics: Record<string, number>;
  problem?: Explanation;
  files: Array<{ name: string; size: number }>;
}

export interface StartOptions extends Omit<JobOptions, 'directory'> {
  builds: string;
  cache: string;
  mode?: ExecutionMode;
}

const readJson = <T>(path: string, fallback: T): T => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
};
const waiting = (id: string, title: string, weight: number): StageState => ({
  id,
  title,
  weight,
  status: 'waiting',
  progress: 0,
  text: '',
  seconds: 0,
  notes: [],
});

/** Seconds per unit of stage weight on a typical computer, until real timings exist. */
const SECONDS_PER_WEIGHT = 12;
const RECENT_LINES = 400;

/** One build. Emits `state` after every change and `log` for every line of output. */
export class Build extends EventEmitter<{ state: [BuildState]; log: [string] }> {
  readonly directory: string;
  readonly state: BuildState;
  private recent: string[] = [];
  private reader = createProgressReader();
  private readonly timings: Record<string, number>;
  private lastPublished = 0;

  private constructor(
    private readonly plan: BuildPlan,
    private readonly job: Job,
    private readonly options: StartOptions,
  ) {
    super();
    this.directory = job.directory;
    this.timings = readJson(this.timingsPath, {});
    this.state = {
      id: basename(job.directory),
      title: plan.title,
      fileName: plan.fileName,
      status: 'running',
      mode: 'native',
      startedAt: Date.now(),
      progress: 0,
      metrics: {},
      files: [],
      stages: job.stages.map(({ id, title, weight }) =>
        waiting(id, title, this.timings[this.timingKey(id)] ?? weight * SECONDS_PER_WEIGHT),
      ),
    };
  }

  static async start(plan: BuildPlan, options: StartOptions): Promise<Build> {
    const id = `${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${plan.name}`;
    const directory = join(options.builds, id);
    mkdirSync(options.cache, { recursive: true });
    const build = new Build(plan, await writeJob(plan, { ...options, directory }), options);
    writeFileSync(join(directory, 'config.json'), JSON.stringify(plan.config, null, 2));
    build.run();
    return build;
  }

  private get timingsPath(): string {
    return join(this.options.cache, 'timings.json');
  }
  private timingKey(id: string): string {
    return `${this.plan.config.base.distro}/${id}`;
  }
  private get current(): StageState | undefined {
    return this.state.stages.find(({ status }) => status === 'running');
  }

  private run(): void {
    const {
      mode,
      command: [program, ...parameters],
    } = chooseExecution(this.options.mode ?? 'auto', this.plan.toolchain, this.job, this.options.cache);
    Object.assign(this.state, { status: 'running', mode, problem: undefined, finishedAt: undefined });
    this.control('');
    const child = spawn(program!, parameters, { stdio: ['ignore', 'pipe', 'pipe'], cwd: '/' });
    const drained = [child.stdout, child.stderr].map(
      (input) =>
        new Promise((resolve) => {
          createInterface({ input })
            .on('line', (line) => this.read(line))
            .once('close', resolve);
        }),
    );
    child.once('error', ({ message }) => this.read(`::error ${message}`));
    child.once('close', (code) => void Promise.all(drained).then(() => this.finish(code)));
    this.publish();
  }

  /** Runs again from the stage that failed. */
  retry(): void {
    if (this.state.status === 'running' || this.state.status === 'paused') return;
    for (const stage of this.state.stages)
      if (stage.status !== 'done' && stage.status !== 'cached')
        Object.assign(stage, { status: 'waiting', progress: 0, text: '' });
    this.run();
  }

  private control(command: string): void {
    writeFileSync(join(this.directory, 'control'), command);
  }
  pause(): void {
    this.control('pause');
  }
  resume(): void {
    this.control('resume');
  }
  cancel(): void {
    this.control('cancel');
  }

  private stage(id: string): StageState {
    const known = this.state.stages.find((stage) => stage.id === id);
    if (known) return known;
    const tools = waiting(id, 'Preparing build tools', 90);
    this.state.stages.unshift(tools);
    return tools;
  }

  private read(line: string): void {
    this.recent.push(line);
    if (this.recent.length > RECENT_LINES) this.recent.shift();
    appendFileSync(join(this.directory, 'log.txt'), `${line}\n`);
    this.emit('log', line);
    const [, name, rest = ''] = line.match(/^::(\w+) ?(.*)$/) ?? [];
    if (!name) {
      const progress = this.reader(line);
      if (progress) this.advance(progress);
      return;
    }
    const [first = '', ...others] = rest.split(' ');
    const setStatus = (status: BuildStatus) => () => {
      this.state.status = status;
    };
    const handlers: Record<string, () => void> = {
      stage: () => this.changeStage(first, others[0] as StageStatus),
      note: () => this.current?.notes.push(rest),
      progress: () => this.advance({ share: Number(first) / 100, text: others.join(' ') }),
      metric: () => {
        this.state.metrics[first] = Number(others[0]);
      },
      paused: setStatus('paused'),
      resumed: setStatus('running'),
      cancelled: setStatus('cancelled'),
    };
    handlers[name]?.();
    this.publish();
  }

  private changeStage(id: string, status: StageStatus): void {
    const stage = this.stage(id);
    if (status === 'running') {
      stage.startedAt = Date.now();
      this.reader = createProgressReader();
    }
    if (status === 'done' && stage.startedAt) {
      stage.seconds = Math.round((Date.now() - stage.startedAt) / 1000);
      this.timings[this.timingKey(id)] = Math.max(1, stage.seconds);
    }
    Object.assign(stage, { status, progress: status === 'done' || status === 'cached' ? 1 : 0, text: '' });
  }

  private advance({ share, text }: StageProgress): void {
    const stage = this.current;
    if (!stage) return;
    stage.progress = Math.max(stage.progress, Math.min(share, 1));
    stage.text = text;
    if (Date.now() - this.lastPublished > 200) this.publish();
  }

  private publish(): void {
    this.lastPublished = Date.now();
    const counted = this.state.stages.filter(({ status }) => status !== 'cached');
    const total = counted.reduce((sum, { weight }) => sum + weight, 0) || 1;
    const completed = counted.reduce((sum, { weight, progress }) => sum + weight * progress, 0);
    this.state.progress = completed / total;
    this.state.remaining = this.state.status === 'running' ? Math.round(total - completed) : undefined;
    this.emit('state', this.state);
  }

  private finish(code: number | null): void {
    const { state } = this;
    state.finishedAt = Date.now();
    if (code === 0) state.status = 'finished';
    else if (state.status !== 'cancelled') {
      state.status = 'failed';
      const failed = state.stages.find(({ status }) => status === 'failed' || status === 'running');
      if (failed) failed.status = 'failed';
      state.problem = explain(this.recent, failed?.title ?? 'Starting');
    }
    state.files = listFiles(join(this.directory, 'out'));
    writeFileSync(this.timingsPath, JSON.stringify(this.timings));
    writeFileSync(join(this.directory, 'state.json'), JSON.stringify(state, null, 2));
    this.publish();
  }
}

const listFiles = (directory: string): BuildState['files'] =>
  existsSync(directory)
    ? readdirSync(directory)
        .sort()
        .map((name) => ({ name, size: statSync(join(directory, name)).size }))
    : [];
