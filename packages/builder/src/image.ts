import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { DistroConfig } from '@distrosmith/core';

const run = promisify(execFile);
const SECTOR = 2048;
const OPTIONS = { maxBuffer: 64 * 1024 * 1024 };

export interface ImageInfo {
  volume: string;
  files: Array<{ path: string; size: number }>;
  bios: boolean;
  uefi: boolean;
  /** Present when Distrosmith made the image. */
  config?: DistroConfig;
  /** The compressed system inside, and what it says about itself. */
  system?: { path: string; release: Record<string, string> };
}

const xorriso = async (image: string, ...commands: string[]): Promise<string> =>
  (await run('xorriso', ['-indev', image, ...commands], { ...OPTIONS, env: { ...process.env, LC_ALL: 'C' } }))
    .stdout;

async function extractText(image: string, path: string): Promise<string | undefined> {
  const directory = mkdtempSync(join(tmpdir(), 'distrosmith-'));
  try {
    await xorriso(image, '-osirrox', 'on', '-extract', path, join(directory, 'file'));
    return readFileSync(join(directory, 'file'), 'utf8');
  } catch {
    return undefined;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export const parseListing = (listing: string): ImageInfo['files'] =>
  listing.split('\n').flatMap((line) => {
    const match = line.match(/^-\S+\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\w+\s+\d+\s+[\d:]+\s+'(.*)'$/);
    return match ? [{ size: Number(match[1]), path: match[2]! }] : [];
  });

export const parseOsRelease = (text: string): Record<string, string> =>
  Object.fromEntries([...text.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map(([, key, value]) => [key!, value!]));

/** Reads a file from a squashfs inside an image without unpacking either. */
async function readFromSystem(image: string, squashfs: string, path: string): Promise<string | undefined> {
  const report = await xorriso(image, '-find', squashfs, '-exec', 'report_lba', '--');
  const sector = report.match(/File data lba:\s*\d+\s*,\s*(\d+)/)?.[1];
  if (!sector) return undefined;
  try {
    return (await run('unsquashfs', ['-o', String(Number(sector) * SECTOR), '-cat', image, path], OPTIONS))
      .stdout;
  } catch {
    return undefined;
  }
}

/** The choices an image was built from, if this app built it. */
export async function imageConfig(image: string): Promise<DistroConfig | undefined> {
  const saved = await extractText(image, '/.distrosmith/config.json');
  return saved ? (JSON.parse(saved) as DistroConfig) : undefined;
}

export async function inspectImage(image: string): Promise<ImageInfo> {
  const [volumeText, boot, listing, config] = await Promise.all([
    xorriso(image, '-pvd_info'),
    xorriso(image, '-report_el_torito', 'plain'),
    xorriso(image, '-find', '/', '-type', 'f', '-exec', 'lsdl', '--'),
    imageConfig(image),
  ]);
  const files = parseListing(listing).sort((a, b) => b.size - a.size);
  const system = files.find(({ path }) => /\.(squashfs|sfs)$|squashfs\.img$/.test(path));
  const release =
    system &&
    ((await readFromSystem(image, system.path, 'usr/lib/os-release')) ??
      (await readFromSystem(image, system.path, 'etc/os-release')));
  return {
    volume: volumeText.match(/Volume Id\s*:\s*'?([^'\n]*)/)?.[1]?.trim() ?? '',
    files,
    bios: /BIOS/.test(boot),
    uefi: /UEFI/.test(boot),
    ...(config ? { config } : {}),
    ...(system ? { system: { path: system.path, release: parseOsRelease(release ?? '') } } : {}),
  };
}
