import { accessSync, constants, existsSync, readFileSync, statfsSync } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { findCommand, HOST_ARCH } from './executor.ts';
import { parseOsRelease } from './image.ts';
import type { Arch } from '@distrosmith/core';

export interface HostInfo {
  system: string;
  arch: string;
  processors: number;
  memory: number;
  freeMemory: number;
  freeDisk: number;
  kvm: boolean;
  uefi: boolean;
  gpu: string[];
  battery: boolean;
  tools: Record<string, boolean>;
}

const TOOLS = [
  'podman',
  'docker',
  'mmdebstrap',
  'pacstrap',
  'dnf',
  'apk',
  'nix',
  'mksquashfs',
  'xorriso',
  'grub-mkrescue',
  'grub2-mkrescue',
  'qemu-system-x86_64',
  'pkexec',
  'unsquashfs',
];
const PCI_VENDORS: Record<string, string> = {
  '0x10de': 'nvidia',
  '0x1002': 'amd',
  '0x8086': 'intel',
  '0x1af4': 'virtio',
};

const read = (path: string): string => {
  try {
    return readFileSync(path, 'utf8').trim();
  } catch {
    return '';
  }
};

export const accelerated = (arch: Arch = HOST_ARCH): boolean => {
  if (arch !== HOST_ARCH) return false;
  try {
    accessSync('/dev/kvm', constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

export function detectHost(workDirectory: string): HostInfo {
  const { bavail, bsize } = statfsSync(workDirectory);
  return {
    system: parseOsRelease(read('/etc/os-release')).PRETTY_NAME ?? 'Linux',
    arch: HOST_ARCH,
    processors: cpus().length,
    memory: totalmem(),
    freeMemory: freemem(),
    freeDisk: bavail * bsize,
    kvm: accelerated(),
    uefi: existsSync('/sys/firmware/efi'),
    gpu: [0, 1, 2].flatMap((card) => PCI_VENDORS[read(`/sys/class/drm/card${card}/device/vendor`)] ?? []),
    battery: existsSync('/sys/class/power_supply/BAT0') || existsSync('/sys/class/power_supply/BAT1'),
    tools: Object.fromEntries(TOOLS.map((name) => [name, Boolean(findCommand(name))])),
  };
}
