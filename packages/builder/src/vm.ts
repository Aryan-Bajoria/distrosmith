import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { connect } from 'node:net';
import { cpus, tmpdir, totalmem } from 'node:os';
import { extname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Arch } from '@distrosmith/core';
import { accelerated } from './host.ts';
import { findCommand } from './executor.ts';

export type VmFirmware = 'uefi' | 'bios';
export type VmTest = 'live' | 'install';
export interface VmOptions {
  image: string;
  directory: string;
  firmware: VmFirmware;
  test: VmTest;
  arch?: Arch;
  memory?: number;
  timeoutSeconds?: number;
  onStep?: (text: string) => void;
  signal?: AbortSignal;
}
export interface VmResult {
  ok: boolean;
  test: VmTest;
  firmware: VmFirmware;
  seconds: number;
  steps: string[];
  greeter?: string;
  failedUnits: string[];
  problem?: string;
  screenshot?: string;
}

const FIRMWARE: Record<Arch, Array<[code: string, variables: string]>> = {
  x86_64: [
    ['/usr/share/OVMF/OVMF_CODE_4M.fd', '/usr/share/OVMF/OVMF_VARS_4M.fd'],
    ['/usr/share/edk2/x64/OVMF_CODE.4m.fd', '/usr/share/edk2/x64/OVMF_VARS.4m.fd'],
    ['/usr/share/edk2/ovmf/OVMF_CODE.fd', '/usr/share/edk2/ovmf/OVMF_VARS.fd'],
    ['/usr/share/OVMF/OVMF_CODE.fd', '/usr/share/OVMF/OVMF_VARS.fd'],
  ],
  aarch64: [
    ['/usr/share/AAVMF/AAVMF_CODE.fd', '/usr/share/AAVMF/AAVMF_VARS.fd'],
    ['/usr/share/edk2/aarch64/QEMU_EFI-pflash.raw', '/usr/share/edk2/aarch64/vars-template-pflash.raw'],
  ],
};
const DISK_GB = 40;
/** Mesa's software renderer crashes GNOME on QEMU's emulated AVX, so the emulated processor has none. */
const EMULATED_CPU: Record<Arch, string> = { x86_64: 'Nehalem', aarch64: 'max,pauth-impdef=on' };
/** ARM machines get a keyboard, and the same serial port and CD drive that PCs have built in. */
const HARDWARE: Record<
  Arch,
  { display: string; extra: string[]; serial: string[]; medium: (image: string) => string[] }
> = {
  x86_64: {
    display: 'virtio-vga',
    extra: [],
    serial: ['-serial', 'stdio'],
    medium: (image) => ['-cdrom', image, '-boot', 'd'],
  },
  aarch64: {
    display: 'virtio-gpu-pci',
    extra: ['-machine', 'virt', '-device', 'usb-kbd'],
    serial: ['-serial', 'none', '-chardev', 'stdio,id=console', '-device', 'pci-serial,chardev=console'],
    medium: (image) => [
      '-drive',
      `if=none,id=medium,format=raw,media=cdrom,readonly=on,file=${image}`,
      '-device',
      'usb-storage,drive=medium,bootindex=0',
    ],
  },
};

/** Command line shared by automatic tests and by trying an image in a window. */
export function vmCommand(
  {
    image,
    directory,
    firmware,
    arch = 'x86_64',
    memory,
  }: Pick<VmOptions, 'image' | 'directory' | 'firmware' | 'arch' | 'memory'>,
  bootFrom: 'image' | 'disk',
): string[] {
  const hardware = HARDWARE[arch];
  mkdirSync(directory, { recursive: true });
  const disk = join(directory, 'disk.qcow2');
  if (!existsSync(disk)) execFileSync('qemu-img', ['create', '-q', '-f', 'qcow2', disk, `${DISK_GB}G`]);
  const megabytes = memory ?? Math.max(2048, Math.min(4096, Math.floor(totalmem() / 1048576 / 2)));
  const command = [
    `qemu-system-${arch}`,
    '-name',
    'Distrosmith',
    '-m',
    String(megabytes),
    '-smp',
    String(Math.max(2, Math.min(4, cpus().length))),
    ...(accelerated(arch)
      ? ['-accel', 'kvm', '-cpu', 'host']
      : ['-accel', 'tcg,thread=multi', '-cpu', EMULATED_CPU[arch]]),
    '-device',
    hardware.display,
    '-device',
    'qemu-xhci',
    '-device',
    'usb-tablet',
    ...hardware.extra,
    '-nic',
    'user,model=virtio-net-pci',
    '-device',
    'virtio-rng-pci',
    '-drive',
    `file=${disk},if=virtio,format=qcow2,discard=unmap,cache=unsafe,werror=report,rerror=report`,
    ...(bootFrom === 'image' ? hardware.medium(image) : []),
  ];
  if (firmware === 'bios' && arch === 'x86_64') return command;
  const files = FIRMWARE[arch].find(([code]) => existsSync(code));
  if (!files)
    throw new Error(
      `UEFI firmware for virtual machines is not installed. Install the ${arch === 'aarch64' ? 'qemu-efi-aarch64 or edk2-aarch64' : 'OVMF or edk2-ovmf'} package.`,
    );
  const variables = join(directory, 'uefi-variables.fd');
  if (!existsSync(variables)) copyFileSync(files[1], variables);
  return [
    ...command,
    ...(arch === 'x86_64' ? ['-machine', 'q35'] : []),
    '-drive',
    `if=pflash,format=raw,readonly=on,file=${files[0]}`,
    '-drive',
    `if=pflash,format=raw,file=${variables}`,
  ];
}

/** Opens the image in a QEMU window. */
export function openInWindow(
  options: Pick<VmOptions, 'image' | 'directory' | 'firmware' | 'arch'>,
): ChildProcess {
  const [program, ...parameters] = vmCommand(options, 'image');
  return spawn(program!, parameters, { stdio: 'ignore', detached: true });
}

/** Runs commands on QEMU's control socket, one after another. */
const control = (
  socket: string,
  commands: Array<{ execute: string; arguments?: object }>,
): Promise<boolean> =>
  new Promise((resolve) => {
    const connection = connect(socket);
    const give = (result: boolean) => {
      connection.destroy();
      resolve(result);
    };
    connection.setTimeout(8000, () => give(false)).once('error', () => give(false));
    const waiting = [{ execute: 'qmp_capabilities' }, ...commands];
    createInterface({ input: connection })
      .once('error', () => give(false))
      .on('line', (line) => {
        if ('event' in JSON.parse(line)) return;
        const next = waiting.shift();
        if (next) connection.write(`${JSON.stringify(next)}\n`);
        else give(true);
      });
  });

/** Takes a picture of the screen, as PNG or PPM by file name. */
const takeScreenshot = async (socket: string, target: string): Promise<boolean> =>
  (await control(socket, [
    { execute: 'screendump', arguments: { filename: target, format: extname(target).slice(1) } },
  ])) &&
  existsSync(target) &&
  statSync(target).size > 0;

/** The passphrase the test agent encrypts its disk with. */
const TEST_PASSPHRASE = 'distrosmith';
const typePassphrase = (socket: string) =>
  control(
    socket,
    [...TEST_PASSPHRASE, 'ret'].map((data) => ({
      execute: 'send-key',
      arguments: { keys: [{ type: 'qcode', data }] },
    })),
  );

const DRAWN_COLOURS = 40;
/** A desktop or login screen has many colours; a console or a dead display has a handful. */
export function looksDrawn(ppm: Uint8Array): boolean {
  const colours = new Set<number>();
  for (let i = 32; i + 2 < ppm.length; i += 3 * 97)
    colours.add((ppm[i]! << 16) | (ppm[i + 1]! << 8) | ppm[i + 2]!);
  return colours.size >= DRAWN_COLOURS;
}

const pause = (milliseconds: number) => new Promise((settled) => setTimeout(settled, milliseconds));

/**
 * Waits until something is drawn and still there a little later, then keeps a picture of it. The last frame
 * of the startup animation can stay behind, so a screen that never changed needs longer to be believed.
 */
async function photograph(socket: string, target: string, fast: boolean): Promise<boolean> {
  const raw = `${target}.ppm`;
  const capture = async (delay: number) => {
    await pause(delay);
    return (await takeScreenshot(socket, raw)) ? readFileSync(raw) : Buffer.alloc(0);
  };
  const [settle, patience, limit] = fast ? [4000, 20_000, 60_000] : [25_000, 240_000, 420_000];
  const started = Date.now();
  const first = await capture(0);
  let settled = false;
  while (!settled && Date.now() - started < limit) {
    const alive = !(await capture(5000)).equals(first) || Date.now() - started > patience;
    settled = alive && looksDrawn(await capture(settle));
  }
  rmSync(raw, { force: true });
  await takeScreenshot(socket, target);
  return settled;
}

interface Boot {
  ready?: { where: string; root: string; greeter: string; encrypted: boolean; failed: string[] };
  installed: boolean;
  encrypted: boolean;
  problem?: string;
}

async function boot(
  options: VmOptions,
  from: 'image' | 'disk',
  steps: string[],
  unlock = false,
): Promise<Boot> {
  const { directory, test, arch = 'x86_64', onStep, signal } = options;
  const fast = accelerated(arch);
  const { timeoutSeconds = fast ? 600 : 3600 } = options;
  // Socket paths may be no longer than 107 bytes, so this one does not go in the build folder.
  const socketDirectory = mkdtempSync(join(tmpdir(), 'distrosmith-'));
  const socket = join(socketDirectory, 'qmp');
  const serial = createWriteStream(join(directory, `${from}.log`));
  const [program, ...parameters] = vmCommand(options, from);
  const vm = spawn(
    program!,
    [
      ...parameters,
      '-display',
      'none',
      ...HARDWARE[arch].serial,
      '-no-reboot',
      '-qmp',
      `unix:${socket},server=on,wait=off`,
      '-smbios',
      `type=1,serial=distrosmith-${test}`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], signal },
  );
  const outcome: Boot = { installed: false, encrypted: false };
  const recent: string[] = [];
  const crashes: string[] = [];
  const step = (text: string) => {
    steps.push(text);
    onStep?.(text);
  };

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      outcome.problem = `Nothing was reported within ${Math.round(timeoutSeconds / 60)} minutes`;
      vm.kill();
    }, timeoutSeconds * 1000);
    // The question for the passphrase is only on the screen, so it is answered at intervals until the system reports.
    const typing = unlock ? setInterval(() => void typePassphrase(socket), fast ? 5000 : 20_000) : undefined;
    const read = async (raw: string) => {
      const line = raw.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim();
      serial.write(`${line}\n`);
      if (line) recent.push(line);
      if (/Kernel panic|not syncing/.test(line)) {
        outcome.problem = line;
        vm.kill();
        return;
      }
      const [, event, rest = ''] = line.match(/DISTROSMITH ([\w-]+) ?(.*)$/) ?? [];
      if (event === 'installing') step('Installing to an empty disk');
      if (event === 'step') step(rest);
      if (event === 'crash') crashes.push(rest);
      if (event === 'installed') {
        outcome.installed = true;
        outcome.encrypted = rest === 'encrypted';
        step(outcome.encrypted ? 'Installed on an encrypted disk' : 'Installed');
      }
      if (event === 'install-failed') {
        outcome.problem = `The installation stopped. ${recent.slice(-8, -1).join(' / ')}`;
        vm.kill();
      }
      if (event !== 'ready') return;
      const values = Object.fromEntries(
        [...rest.matchAll(/(\w+)=(\S*)/g)].map(([, key, value]) => [key, value]),
      );
      outcome.ready = {
        where: rest.split(' ')[0]!,
        root: values.root ?? '',
        greeter: values.greeter ?? 'none',
        encrypted: values.encrypted === 'yes',
        failed: String(values.failed ?? '')
          .split(',')
          .filter((unit: string) => unit && unit !== 'none'),
      };
      clearInterval(typing);
      if (unlock && !outcome.ready.encrypted) {
        outcome.problem = 'The installed system is not encrypted';
        vm.kill();
        return;
      }
      step(
        from === 'disk'
          ? `The installed system started${unlock ? ' after its passphrase was typed' : ''}`
          : 'The live system started',
      );
      if (outcome.ready.greeter === 'missing') {
        outcome.problem = 'The system started, but its login screen did not';
        vm.kill();
        return;
      }
      if (values.names === 'no') {
        outcome.problem = 'The system is on the network, but it cannot look up names';
        vm.kill();
        return;
      }
      const picture = join(directory, `${from}.png`);
      if (outcome.ready.greeter === 'none') await takeScreenshot(socket, picture);
      else if (await photograph(socket, picture, fast)) step('The screen shows a picture');
      else
        outcome.problem = ['The system started, but its screen stayed empty', crashes[0]]
          .filter(Boolean)
          .join('. ');
      vm.kill();
    };
    for (const input of [vm.stdout!, vm.stderr!])
      createInterface({ input }).on('line', (line) => void read(line));
    vm.once('error', ({ message }) => {
      outcome.problem = message;
    });
    vm.once('close', (code, killed) => {
      clearTimeout(timer);
      clearInterval(typing);
      serial.end();
      rmSync(socketDirectory, { recursive: true, force: true });
      if (!outcome.problem && !outcome.ready && !outcome.installed)
        outcome.problem =
          killed === 'SIGKILL'
            ? 'The virtual machine was stopped from outside, most likely because this computer ran out of memory. Close other programs and try again.'
            : `The virtual machine stopped early${code ? ` (${code})` : ''}. ${recent.slice(-3).join(' / ')}`;
      resolve(outcome);
    });
  });
}

/** Starts the image without a window, waits for it to report, and optionally installs it and starts the result. */
export async function testInVm(options: VmOptions): Promise<VmResult> {
  if (!findCommand(`qemu-system-${options.arch ?? 'x86_64'}`)) throw new Error('QEMU is not installed');
  const started = Date.now();
  const steps: string[] = [];
  rmSync(join(options.directory, 'disk.qcow2'), { force: true });
  rmSync(join(options.directory, 'uefi-variables.fd'), { force: true });
  const first = await boot(options, 'image', steps);
  const last =
    options.test === 'install' && first.installed
      ? await boot(options, 'disk', steps, first.encrypted)
      : first;
  const screenshot = join(options.directory, `${last === first ? 'image' : 'disk'}.png`);
  const ok = !last.problem && last.ready?.where === (options.test === 'install' ? 'disk' : 'live');
  return {
    ok,
    test: options.test,
    firmware: options.firmware,
    seconds: Math.round((Date.now() - started) / 1000),
    steps,
    greeter: last.ready?.greeter,
    failedUnits: last.ready?.failed ?? [],
    problem: ok ? undefined : (last.problem ?? 'The system did not report that it was ready'),
    ...(existsSync(screenshot) ? { screenshot } : {}),
  };
}
