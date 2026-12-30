import { execFileSync } from 'node:child_process';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { SourceError } from './http.ts';

export interface ArchiveEntry {
  path: string;
  content: Buffer;
  link?: string;
  executable: boolean;
}

const LIMIT = 800 * 1024 * 1024;
const BLOCK = 512;
const startsWith = (data: Buffer, ...bytes: number[]) => bytes.every((byte, index) => data[index] === byte);

const withTool = (tool: string, input: Buffer): Buffer => {
  try {
    return execFileSync(tool, ['-dc'], { input, maxBuffer: LIMIT });
  } catch {
    throw new SourceError(`This archive needs the ${tool} program, or it is damaged`);
  }
};

/** Undoes compression, recognised from the first bytes rather than the file name. */
export function decompress(data: Buffer): Buffer {
  if (startsWith(data, 0x1f, 0x8b)) return gunzipSync(data, { maxOutputLength: LIMIT });
  if (startsWith(data, 0x28, 0xb5, 0x2f, 0xfd)) return zstdDecompressSync(data, { maxOutputLength: LIMIT });
  if (startsWith(data, 0xfd, 0x37, 0x7a, 0x58)) return withTool('xz', data);
  if (startsWith(data, 0x42, 0x5a, 0x68)) return withTool('bzip2', data);
  return data;
}

/** Drops leading `./` and refuses anything that would leave the directory it is unpacked in. */
export function safePath(path: string): string | undefined {
  const parts = path
    .replaceAll('\\', '/')
    .split('/')
    .filter((part) => part && part !== '.');
  return parts.length && !path.startsWith('/') && !parts.includes('..') && !path.includes('\0')
    ? parts.join('/')
    : undefined;
}

const text = (block: Buffer, start: number, length: number): string => {
  const field = block.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.subarray(0, end < 0 ? length : end).toString('utf8');
};
/** Sizes above 8 GB use a binary form; nothing read here is that large. */
const octal = (block: Buffer, start: number, length: number): number =>
  parseInt(text(block, start, length).trim() || '0', 8);

const paxValues = (content: Buffer): Record<string, string> =>
  Object.fromEntries(
    [...content.toString('utf8').matchAll(/\d+ ([^=\n]+)=([^\n]*)\n/g)].map(([, key, value]) => [
      key!,
      value!,
    ]),
  );

export function readTar(data: Buffer): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  let next: Record<string, string> = {};
  for (let offset = 0; offset + BLOCK <= data.length;) {
    const header = data.subarray(offset, offset + BLOCK);
    if (header[0] === 0) {
      offset += BLOCK;
      continue;
    }
    const size = octal(header, 124, 12);
    if (Number.isNaN(size)) throw new SourceError('The archive is damaged');
    const content = data.subarray(offset + BLOCK, offset + BLOCK + size);
    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    const type = String.fromCharCode(header[156]!);
    if (type === 'x') {
      next = { ...next, ...paxValues(content) };
      continue;
    }
    if (type === 'L') {
      next.path = text(content, 0, size);
      continue;
    }
    if (type === 'K') {
      next.linkpath = text(content, 0, size);
      continue;
    }
    const prefix = text(header, 257, 5) === 'ustar' ? text(header, 345, 155) : '';
    const path = next.path ?? [prefix, text(header, 0, 100)].filter(Boolean).join('/');
    const link = next.linkpath ?? text(header, 157, 100);
    next = {};
    if (type === '0' || type === '\0')
      entries.push({ path, content, executable: (octal(header, 100, 8) & 0o100) !== 0 });
    else if (type === '2') entries.push({ path, content: Buffer.alloc(0), link, executable: false });
  }
  return entries;
}

/** Reads tar (with any common compression) and zip archives, leaving out unsafe paths and links. */
export function readArchive(data: Buffer): ArchiveEntry[] {
  const entries: ArchiveEntry[] = startsWith(data, 0x50, 0x4b, 3, 4)
    ? Object.entries(unzipSync(data))
        .filter(([path]) => !path.endsWith('/'))
        .map(([path, content]) => ({ path, content: Buffer.from(content), executable: false }))
    : readTar(decompress(data));
  return entries
    .flatMap((entry: ArchiveEntry) => {
      const path = safePath(entry.path);
      return path ? [{ ...entry, path }] : [];
    })
    .filter(staysInside);
}

/** Whether a link points into the folder its own path starts from. Check again after moving entries to another folder. */
export function staysInside({ path, link }: ArchiveEntry): boolean {
  if (link === undefined) return true;
  if (link.startsWith('/')) return false;
  let depth = path.split('/').length - 1;
  for (const part of link.split('/')) {
    if (part === '..') depth -= 1;
    else if (part && part !== '.') depth += 1;
    if (depth < 0) return false;
  }
  return true;
}
