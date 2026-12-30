import { describe, expect, it } from 'vitest';
import {
  chooseExecution,
  createProgressReader,
  explain,
  HOST_ARCH,
  listUsbDrives,
  looksDrawn,
} from '../src/index.ts';

describe('progress', () => {
  it('never goes backwards', () => {
    const read = createProgressReader();
    const shares = [
      '(1/10) installing a',
      '(5/10) installing b',
      '(2/10) installing c',
      '(10/10) installing d',
    ].map((line) => read(line)?.share ?? 0);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares.at(-1)).toBe(1);
  });
});

describe('explaining failures', () => {
  it.each([
    [['E: Unable to locate package htpo'], 'htpo'],
    [['error: target not found: foo'], 'foo'],
    [['write error: No space left on device'], 'disk is full'],
    [['tar: ./usr/share: Cannot mkdir: Function not implemented', '::stage bootstrap failed'], 'emulator'],
  ])('%s', (lines, expected) =>
    expect(explain(lines, 'Installing')!.title.toLowerCase()).toContain(expected),
  );
});

describe('USB drives', () => {
  const device = (change: object) => ({
    path: '/dev/sdb',
    model: 'Stick',
    vendor: 'Acme',
    size: 8e9,
    type: 'disk',
    tran: 'usb',
    rm: true,
    ro: false,
    mountpoints: [null],
    ...change,
  });
  const list = (...blockdevices: object[]) => listUsbDrives(() => JSON.stringify({ blockdevices }));
  it('offers removable drives', () =>
    expect(list(device({}))).toMatchObject([{ path: '/dev/sdb', name: 'Acme Stick' }]));
  it('never offers the disk this computer runs from', () =>
    expect(
      list(
        device({ children: [device({ type: 'part', mountpoints: ['/'] })] }),
        device({ tran: 'nvme', rm: false }),
        device({ ro: true }),
      ),
    ).toEqual([]));
});

describe('screen test', () => {
  const picture = (pixel: (i: number) => number[]) =>
    Uint8Array.from(
      { length: 32 + 3 * 200_000 },
      (_, i) => pixel(Math.floor((i - 32) / 3))[(i - 32) % 3] ?? 0,
    );
  it('tells an empty screen from a desktop', () => {
    expect(looksDrawn(picture(() => [0, 0, 0]))).toBe(false);
    expect(looksDrawn(picture((i) => (i % 5 ? [0, 0, 0] : [200, 200, 200])))).toBe(false);
    expect(looksDrawn(picture((i) => [i % 256, (i >> 3) % 256, 90]))).toBe(true);
  });
});

describe('building for another processor', () => {
  const job = {
    directory: '/job',
    toolsImage: 'tools',
    arch: HOST_ARCH === 'x86_64' ? 'aarch64' : 'x86_64',
  } as const;
  it('never uses the tools of this computer', () =>
    expect(() => chooseExecution('native', { image: '', setup: '', commands: [] }, job, '/cache')).toThrow(
      /container|qemu-user-static/,
    ));
});
