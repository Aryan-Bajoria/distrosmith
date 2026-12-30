import { deepEqual, getPath, setPath, type Path } from './paths.ts';

export interface HistoryEntry<T> {
  state: T;
  label: string;
  path: Path;
  at: number;
}
export interface History<T> {
  past: HistoryEntry<T>[];
  present: HistoryEntry<T>;
  future: HistoryEntry<T>[];
}

const LIMIT = 200;
const COALESCE_MS = 800;

export const createHistory = <T>(state: T): History<T> => ({
  past: [],
  present: { state, label: 'Opened', path: '', at: 0 },
  future: [],
});

/** Records a state. Rapid edits of one path (a dragged slider) become a single step. */
export function record<T>(history: History<T>, state: T, label: string, path: Path, at: number): History<T> {
  const { past, present } = history;
  if (deepEqual(state, present.state)) return history;
  const entry = { state, label, path, at };
  const continues = path !== '' && path === present.path && at - present.at < COALESCE_MS;
  return { past: continues ? past : [...past, present].slice(-LIMIT), present: entry, future: [] };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: { ...previous, at: 0 },
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...future] = history.future;
  if (!next) return history;
  return { past: [...history.past, history.present], present: { ...next, at: 0 }, future };
}

/** Restores the given sections from `reference`, leaving everything else as it is. */
export const revertSections = <T>(state: T, reference: T, sections: Path[]): T =>
  sections.reduce((result, path) => setPath(result, path, getPath(reference, path)), state);
