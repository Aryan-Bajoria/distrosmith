import { spawnSync } from 'node:child_process';
import { DEFAULT_CONFIG, setPath } from '@distrosmith/core';
import { FIELDS } from '@distrosmith/engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/state/password.ts';
import { browserProjects } from '../src/state/projects.ts';
import { bytes, duration } from '../src/ui/format.ts';

class MemoryStorage implements Storage {
  [name: string]: unknown;
  get length() {
    return Object.keys(this).length;
  }
  key = (index: number) => Object.keys(this)[index] ?? null;
  getItem = (key: string) => (this[key] as string | undefined) ?? null;
  setItem = (key: string, value: string) => {
    this[key] = value;
  };
  removeItem = (key: string) => {
    delete this[key];
  };
  clear = () => undefined;
}
vi.stubGlobal('localStorage', new MemoryStorage());
const { Editor } = await import('../src/state/editor.ts');
const { VIEWS } = await import('../src/controls/views.tsx');

const wait = (milliseconds: number) => new Promise((settled) => setTimeout(settled, milliseconds));
let saved: unknown[];
let fail: boolean;
const open = () =>
  new Editor(
    {
      ...browserProjects(new MemoryStorage()),
      write: async (_, config) => {
        if (fail) throw new Error('No space left');
        saved.push(config);
        return { updated: 1 };
      },
    },
    { id: 'one', config: DEFAULT_CONFIG },
    false,
  );
beforeEach(() => {
  saved = [];
  fail = false;
});

describe('editor', () => {
  it('saves by itself and undoes', async () => {
    const editor = open();
    editor.change([['look.radius', 3]]);
    expect(editor.get().save).toBe('saving');
    await wait(650);
    expect(editor.get().save).toBe('saved');
    expect(saved).toHaveLength(1);
    editor.undo();
    expect(editor.config.look.radius).toBe(DEFAULT_CONFIG.look.radius);
    editor.redo();
    expect(editor.config.look.radius).toBe(3);
  });
  it('keeps the work when saving fails, and saves it later', async () => {
    fail = true;
    const editor = open();
    editor.change([['identity.name', 'Harbor']]);
    await editor.flush();
    expect(editor.get()).toMatchObject({ save: 'failed', saveProblem: 'No space left' });
    expect(editor.config.identity.name).toBe('Harbor');
    fail = false;
    await editor.flush();
    expect(editor.get().save).toBe('saved');
  });
  it('opens a hidden option', () => {
    const editor = open();
    editor.reveal('system.sysctl');
    expect(editor.get()).toMatchObject({ module: 'system', everything: true, focus: 'system.sysctl' });
  });
  it('undoes one section only', () => {
    const editor = open();
    editor.change([['look.radius', 3]]);
    editor.change([['system.kernel', 'zen']]);
    editor.revert(['look'], DEFAULT_CONFIG, 'Undo look');
    expect(editor.config.look.radius).toBe(DEFAULT_CONFIG.look.radius);
    expect(editor.config.system.kernel).toBe('zen');
  });
});

describe('browser projects', () => {
  it('removes and brings back', async () => {
    const projects = browserProjects(new MemoryStorage());
    const { id } = await projects.create(setPath(DEFAULT_CONFIG, 'identity.name', 'Harbor'));
    await projects.remove(id);
    expect(await projects.list()).toHaveLength(0);
    expect((await projects.restore(id)).config.identity.name).toBe('Harbor');
  });
});

it('has a control for every option', () => {
  const missing = FIELDS.flatMap(({ control }) =>
    control.type === 'custom' && !VIEWS[control.view] ? [control.view] : [],
  );
  expect(missing).toEqual([]);
});

it.each(['a', 'hunter22', 'a much longer pass phrase, över sixty-four bytes long, so that it wraps around'])(
  'hashes passwords as OpenSSL does: %s',
  async (password) => {
    expect(await hashPassword(password, 'saltstring123456')).toBe(
      spawnSync('openssl', ['passwd', '-6', '-salt', 'saltstring123456', password], {
        encoding: 'utf8',
      }).stdout.trim(),
    );
  },
);

it('writes sizes and times for people', () => {
  expect([bytes(0), bytes(1_997_514_752), bytes(3.2e6), duration(59), duration(3900)]).toEqual([
    '0 bytes',
    '2.0 GB',
    '3.2 MB',
    '59 s',
    '1 h 5 min',
  ]);
});
