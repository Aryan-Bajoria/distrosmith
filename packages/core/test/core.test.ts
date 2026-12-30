import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  DEFAULT_CONFIG,
  compareVersions,
  createHistory,
  loadConfig,
  quote,
  record,
  redo,
  revertSections,
  setPath,
  stableStringify,
  undo,
} from '../src/index.ts';

describe('history', () => {
  const edit =
    (path: string, value: unknown, at: number) =>
    (history: ReturnType<typeof createHistory<typeof DEFAULT_CONFIG>>) =>
      record(history, setPath(history.present.state, path, value), path, path, at);

  it('undoes and redoes', () => {
    const changed = edit('look.radius', 4, 1000)(createHistory(DEFAULT_CONFIG));
    expect(undo(changed).present.state.look.radius).toBe(12);
    expect(redo(undo(changed)).present.state.look.radius).toBe(4);
  });
  it('joins a dragged slider into one step', () => {
    let history = createHistory(DEFAULT_CONFIG);
    for (let i = 0; i < 10; i++) history = edit('look.radius', i, 1000 + i * 50)(history);
    expect(history.past).toHaveLength(1);
  });
  it('reverts one section only', () => {
    const changed = setPath(setPath(DEFAULT_CONFIG, 'look.radius', 0), 'identity.name', 'Other');
    const reverted = revertSections(changed, DEFAULT_CONFIG, ['look']);
    expect([reverted.look.radius, reverted.identity.name]).toEqual([12, 'Other']);
  });
});

describe('loading', () => {
  it('fills in options added since the file was saved', () => {
    expect(loadConfig({ identity: { name: 'Old' } }).look).toEqual(DEFAULT_CONFIG.look);
  });
  it('refuses files from a newer version and non-configurations', () => {
    expect(() => loadConfig({ schema: 99 })).toThrow(ConfigError);
    expect(() => loadConfig([])).toThrow(ConfigError);
  });
});

it('compares versions numerically', () => {
  expect(['3.9', '3.25', 'rolling', '3.10'].sort(compareVersions)).toEqual([
    '3.9',
    '3.10',
    '3.25',
    'rolling',
  ]);
});
it('quotes shell values', () => {
  expect(quote("it's $HOME")).toBe(`'it'\\''s $HOME'`);
  expect(quote('plain-1.0')).toBe('plain-1.0');
});
it('serialises independent of key order', () =>
  expect(stableStringify({ b: 1, a: [2] })).toBe(stableStringify({ a: [2], b: 1 })));
