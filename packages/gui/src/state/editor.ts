import { DISTROS, PRESETS, addDetectedReleases, applyPreset, type Distro } from '@distrosmith/catalog';
import {
  createHistory,
  record,
  redo,
  revertSections,
  setPaths,
  undo,
  type DistroConfig,
  type History,
  type Path,
} from '@distrosmith/core';
import {
  adapt,
  fieldByPath,
  fieldForPath,
  isFoundation,
  rename,
  restoreWanted,
  type Adjustment,
  type ModuleId,
} from '@distrosmith/engine';
import { useSyncExternalStore } from 'react';
import type { HostInfo } from '@distrosmith/builder';
import type { ProjectSource } from './projects.ts';
import { storage } from './storage.ts';

export type Surface = 'boot' | 'splash' | 'login' | 'desktop' | 'lock' | 'disk' | 'contents';
export type SaveStatus = 'saved' | 'saving' | 'failed';
export type View = 'edit' | 'build';

export interface EditorState {
  projectId: string;
  /** The configuration as it was when the project was opened. */
  opened: DistroConfig;
  history: History<DistroConfig>;
  save: SaveStatus;
  saveProblem: string;
  module: ModuleId;
  surface: Surface;
  view: View;
  everything: boolean;
  focus?: Path;
  distros: Distro[];
  host?: HostInfo;
  /** Choices that had to give way to the current base or desktop. They come back when they work again. */
  adjusted: Adjustment[];
  /** What the last change adjusted, for as long as that change is the latest one. */
  notice?: { config: DistroConfig; adjustments: Adjustment[]; restored: string[] };
  /** Suggestions the person has turned down. */
  dismissed: string[];
  online: boolean;
}

const SAVE_DELAY = 500;
const LAST_PROJECT = 'distrosmith:last';
const LEVEL = 'distrosmith:everything';
const DISMISSED = 'distrosmith:dismissed';

const storedList = (key: string): string[] => {
  const stored = storage.getItem(key);
  return stored ? stored.split(' ') : [];
};

const MODULE_SURFACES: Partial<Record<ModuleId, Surface>> = {
  desktop: 'desktop',
  studio: 'desktop',
  shell: 'desktop',
  software: 'contents',
  development: 'contents',
  terminal: 'desktop',
  image: 'disk',
  base: 'desktop',
};
const PATH_SURFACES: Array<[prefix: string, surface: Surface]> = [
  ['look.bootMenu', 'boot'],
  ['system.bootloader', 'boot'],
  ['look.splash', 'splash'],
  ['look.greeter', 'login'],
  ['system.displayManager', 'login'],
  ['look.lock', 'lock'],
  ['shell.locker', 'lock'],
  ['system.filesystem', 'disk'],
  ['system.encryption', 'disk'],
  ['system.swap', 'disk'],
  ['base.model', 'disk'],
  ['installer', 'disk'],
  ['look', 'desktop'],
  ['shell', 'desktop'],
  ['desktop', 'desktop'],
  ['terminal', 'desktop'],
];
export const surfaceForPath = (path: Path): Surface | undefined =>
  PATH_SURFACES.find(([prefix]) => path.startsWith(prefix))?.[1];

/** Holds the open project. Components read it through `useEditor`. */
export class Editor {
  private state: EditorState;
  private readonly listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private writing?: Promise<void>;

  constructor(
    private readonly projects: ProjectSource,
    project: { id: string; config: DistroConfig },
    online: boolean,
  ) {
    this.state = {
      projectId: project.id,
      opened: project.config,
      history: createHistory(project.config),
      save: 'saved',
      saveProblem: '',
      module: 'base',
      surface: 'desktop',
      view: 'edit',
      everything: storage.getItem(LEVEL) === 'yes',
      distros: DISTROS,
      online,
      adjusted: [],
      dismissed: storedList(DISMISSED),
    };
  }

  static async open(projects: ProjectSource, online: boolean): Promise<Editor> {
    const saved = await projects.list();
    const last = storage.getItem(LAST_PROJECT);
    const id = saved.find((entry) => entry.id === last)?.id ?? saved[0]?.id;
    return new Editor(
      projects,
      id ? await projects.read(id) : await projects.create(applyPreset(PRESETS[0]!)),
      online,
    );
  }

  get = (): EditorState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  update(change: Partial<EditorState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  get config(): DistroConfig {
    return this.state.history.present.state;
  }

  private commit(history: History<DistroConfig>): void {
    if (history === this.state.history) return;
    this.update({ history, save: 'saving' });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY);
  }

  /** Writes unsaved work now. A failed save keeps the change on screen and can be tried again. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    await this.writing;
    if (this.state.save === 'saved') return;
    const { projectId } = this.state;
    const { config } = this;
    this.writing = this.projects.write(projectId, config).then(
      () => this.update(this.config === config ? { save: 'saved', saveProblem: '' } : {}),
      (error: Error) => this.update({ save: 'failed', saveProblem: error.message }),
    );
    await this.writing;
  }

  change(changes: Array<[Path, unknown]>, label?: string): void {
    const [path = ''] = changes[0] ?? [];
    const before = this.config;
    if (path === 'identity.name') changes = rename(before, String(changes[0]![1]));
    const paths = changes.map(([changed]) => changed);
    const next = paths.some(isFoundation) ? this.follow(before, setPaths(before, changes), paths) : undefined;
    this.commit(
      record(
        this.state.history,
        next?.config ?? setPaths(before, changes),
        label ?? fieldForPath(path)?.label ?? 'Change',
        changes.length === 1 || path === 'identity.name' ? path : '',
        Date.now(),
      ),
    );
    if (next) this.update({ adjusted: next.adjustments, notice: next });
    const surface = surfaceForPath(path);
    if (surface && this.state.surface !== 'contents') this.update({ surface });
  }

  /** Lets other choices follow a new base or desktop, and brings back ones that fit again. */
  private follow(before: DistroConfig, after: DistroConfig, paths: Path[]) {
    const { adjusted, distros } = this.state;
    const { config, adjustments } = adapt(before, restoreWanted(after, adjusted), paths, distros);
    const pending = new Set(adjustments.map(({ path }) => path));
    return {
      config,
      adjustments,
      restored: adjusted
        .filter(({ path }) => !pending.has(path) && !paths.includes(path))
        .map(({ path }) => fieldForPath(path)?.label ?? path),
    };
  }

  dismiss(id: string): void {
    const dismissed = [...this.state.dismissed, id];
    storage.setItem(DISMISSED, dismissed.join(' '));
    this.update({ dismissed });
  }

  replace(config: DistroConfig, label: string): void {
    this.commit(record(this.state.history, config, label, '', Date.now()));
  }
  revert(sections: Path[], reference: DistroConfig, label: string): void {
    this.replace(revertSections(this.config, reference, sections), label);
  }
  undo = (): void => this.commit(undo(this.state.history));
  redo = (): void => this.commit(redo(this.state.history));
  /** Steps back (negative) or forward through the list of changes. */
  jump(steps: number): void {
    let { history } = this.state;
    for (let i = 0; i < Math.abs(steps); i++) history = steps < 0 ? undo(history) : redo(history);
    this.commit(history);
  }

  goTo(module: ModuleId): void {
    this.update({
      module,
      view: 'edit',
      focus: undefined,
      notice: undefined,
      surface: MODULE_SURFACES[module] ?? this.state.surface,
    });
  }
  /** Opens the option at a path and moves the keyboard to it. */
  reveal(path: Path): void {
    const field = fieldByPath(path) ?? fieldForPath(path);
    if (!field) return;
    this.update({
      module: field.module,
      view: 'edit',
      focus: field.path,
      surface: surfaceForPath(path) ?? this.state.surface,
      everything: this.state.everything || field.level === 'advanced',
    });
  }
  setEverything(everything: boolean): void {
    storage.setItem(LEVEL, everything ? 'yes' : 'no');
    this.update({ everything });
  }

  addReleases(detected: Array<{ distro: string; releases: Array<{ version: string }> }>): void {
    this.update({
      distros: DISTROS.map((distro) =>
        addDetectedReleases(distro, detected.find((entry) => entry.distro === distro.id)?.releases ?? []),
      ),
    });
  }

  list = () => this.projects.list();
  async open(id: string): Promise<void> {
    await this.flush();
    const { config } = await this.projects.read(id);
    storage.setItem(LAST_PROJECT, id);
    this.update({
      projectId: id,
      opened: config,
      history: createHistory(config),
      adjusted: [],
      notice: undefined,
      save: 'saved',
      view: 'edit',
      focus: undefined,
    });
  }
  async create(config: DistroConfig): Promise<void> {
    await this.open((await this.projects.create(config)).id);
  }
  async remove(id: string): Promise<void> {
    await this.projects.remove(id);
    if (id !== this.state.projectId) return;
    this.update({ save: 'saved' });
    const [next] = await this.projects.list();
    await (next ? this.open(next.id) : this.create(applyPreset(PRESETS[0]!)));
  }
  restore = (id: string) => this.projects.restore(id);
}

let editor: Editor;
export const setEditor = (value: Editor): void => {
  editor = value;
};
export const useEditor = <T>(select: (state: EditorState) => T): T =>
  useSyncExternalStore(editor.subscribe, () => select(editor.get()));
export const useConfig = (): DistroConfig => useEditor(({ history }) => history.present.state);
export const getEditor = (): Editor => editor;
