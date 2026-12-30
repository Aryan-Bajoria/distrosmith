import { readTar, decompress } from './archive.ts';

export interface PackageRecord {
  name: string;
  version: string;
  description: string;
  /** Each entry is a list of alternatives. */
  depends: string[][];
  provides: string[];
  /** Bytes. */
  download: number;
  installed: number;
}

export class PackageIndex {
  private readonly byName = new Map<string, PackageRecord>();
  private readonly providers = new Map<string, string[]>();

  constructor(records: Iterable<PackageRecord>) {
    for (const record of records) {
      this.byName.set(record.name, record);
      for (const name of record.provides)
        this.providers.set(name, [...(this.providers.get(name) ?? []), record.name]);
    }
  }
  get size(): number {
    return this.byName.size;
  }
  get(name: string): PackageRecord | undefined {
    return this.byName.get(name) ?? this.byName.get(this.providers.get(name)?.[0] ?? '');
  }
  has(name: string): boolean {
    return this.byName.has(name);
  }
  providersOf(name: string): string[] {
    return this.providers.get(name) ?? [];
  }
  names(): string[] {
    return [...this.byName.keys()];
  }

  search(query: string, limit = 30): PackageRecord[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const score = ({ name, description }: PackageRecord): number => {
      const [id, about] = [name.toLowerCase(), description.toLowerCase()];
      if (!words.every((word) => id.includes(word) || about.includes(word))) return 0;
      return id === words[0] ? 4 : id.startsWith(words[0]!) ? 3 : id.includes(words[0]!) ? 2 : 1;
    };
    return [...this.byName.values()]
      .map((record) => ({ record, value: score(record) }))
      .filter(({ value }) => value > 0)
      .sort(
        (a, b) =>
          b.value - a.value ||
          a.record.name.length - b.record.name.length ||
          a.record.name.localeCompare(b.record.name),
      )
      .slice(0, limit)
      .map(({ record }) => record);
  }
}

/** Removes version limits, architectures and build conditions. */
const bareName = (dependency: string): string =>
  dependency
    .trim()
    .split(/[\s<>=~(\[]/)[0]!
    .replace(/:(any|native|amd64|i386|arm64)$/, '');
const list = (value: string | undefined, separator: RegExp = /\s+/): string[] =>
  (value ?? '').split(separator).map(bareName).filter(Boolean);
const single = (names: string[]): string[][] => names.map((name) => [name]);

function* paragraphs(text: string): Generator<Record<string, string>> {
  for (const block of text.split('\n\n')) {
    const fields: Record<string, string> = {};
    for (const line of block.split('\n')) {
      const split = line.indexOf(':');
      if (split > 0 && line[0] !== ' ') fields[line.slice(0, split)] = line.slice(split + 1).trim();
    }
    if (Object.keys(fields).length) yield fields;
  }
}

export function* parseDebian(text: string): Generator<PackageRecord> {
  for (const fields of paragraphs(text)) {
    if (!fields.Package) continue;
    const depends = [fields['Pre-Depends'], fields.Depends]
      .flatMap((value) => (value ?? '').split(','))
      .filter((entry) => entry.trim())
      .map((entry) => entry.split('|').map(bareName));
    yield {
      name: fields.Package,
      version: fields.Version ?? '',
      description: fields.Description ?? '',
      depends,
      provides: list(fields.Provides, /,/),
      download: Number(fields.Size ?? 0),
      installed: Number(fields['Installed-Size'] ?? 0) * 1024,
    };
  }
}

export function* parseAlpine(index: Buffer): Generator<PackageRecord> {
  const text =
    readTar(decompress(index))
      .find(({ path }) => path === 'APKINDEX')
      ?.content.toString('utf8') ?? '';
  for (const fields of paragraphs(text)) {
    if (!fields.P) continue;
    const depends = (fields.D ?? '')
      .split(' ')
      .filter((entry) => entry && !entry.startsWith('!'))
      .map(bareName);
    yield {
      name: fields.P,
      version: fields.V ?? '',
      description: fields.T ?? '',
      depends: single(depends),
      provides: list(fields.p),
      download: Number(fields.S ?? 0),
      installed: Number(fields.I ?? 0),
    };
  }
}

export function* parseArch(database: Buffer): Generator<PackageRecord> {
  for (const { path, content } of readTar(decompress(database))) {
    if (!path.endsWith('/desc')) continue;
    const fields = new Map(
      content
        .toString('utf8')
        .split('\n\n')
        .map((block) => {
          const [name = '', ...values] = block.trim().split('\n');
          return [name.replaceAll('%', ''), values];
        }),
    );
    const one = (name: string) => fields.get(name)?.[0] ?? '';
    const names = (name: string) => (fields.get(name) ?? []).map(bareName);
    yield {
      name: one('NAME'),
      version: one('VERSION'),
      description: one('DESC'),
      depends: single(names('DEPENDS')),
      provides: [...names('PROVIDES'), ...names('GROUPS')],
      download: Number(one('CSIZE')),
      installed: Number(one('ISIZE')),
    };
  }
}

const attribute = (tag: string, name: string): string =>
  tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
const entities = (value: string): string =>
  value.replace(
    /&(lt|gt|quot|apos|amp);/g,
    (_, name: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]!,
  );

export function* parseRpm(primary: string): Generator<PackageRecord> {
  for (const [, block] of primary.matchAll(/<package type="rpm">([\s\S]*?)<\/package>/g)) {
    const entriesOf = (section: string) =>
      [
        ...(block!.match(new RegExp(`<rpm:${section}>([\\s\\S]*?)</rpm:${section}>`))?.[1] ?? '').matchAll(
          /<rpm:entry [^>]*>/g,
        ),
      ].map(([tag]) => entities(attribute(tag, 'name')));
    const element = (name: string) => block!.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? '';
    const size = block!.match(/<size [^>]*>/)?.[0] ?? '';
    const version = block!.match(/<version [^>]*>/)?.[0] ?? '';
    const files = [...block!.matchAll(/<file(?: [^>]*)?>([^<]+)<\/file>/g)].map(([, path]) => path!);
    yield {
      name: element('name'),
      version: `${attribute(version, 'ver')}-${attribute(version, 'rel')}`,
      description: entities(element('summary')),
      depends: single(entriesOf('requires').filter((name) => !name.startsWith('rpmlib('))),
      provides: [...entriesOf('provides'), ...files],
      download: Number(attribute(size, 'package')),
      installed: Number(attribute(size, 'installed')),
    };
  }
}

/** Nixpkgs lists Python libraries per interpreter version, while configurations use the unversioned set. */
const nixAlias = (name: string): string[] => {
  const library = name.match(/^python3\d+Packages\.(.+)$/)?.[1];
  return library ? [`python3Packages.${library}`] : [];
};

const NIX_PACKAGE_END = /"pname":"[^"]*","system":"[^"]*","version":"[^"]*"\}/g;
const NIX_LIST_START = '{"packages":{';
/** Reads the list one package at a time, because all of it is some 400 MB of text. */
export async function* parseNix(chunks: AsyncIterable<string>): AsyncGenerator<PackageRecord> {
  let text = '';
  for await (const chunk of chunks) {
    text += chunk;
    let start = 0;
    for (const { index, 0: ending } of text.matchAll(NIX_PACKAGE_END)) {
      const end = index + ending.length;
      yield* nixPackage(text.slice(start, end).replace(NIX_LIST_START, '').replace(/^,/, ''));
      start = end;
    }
    text = text.slice(start);
  }
}

function* nixPackage(entry: string): Generator<PackageRecord> {
  const packages: Record<string, { version: string; meta?: { description?: string } }> = JSON.parse(
    `{${entry}}`,
  );
  for (const [name, { version, meta }] of Object.entries(packages))
    yield {
      name,
      version,
      description: meta?.description ?? '',
      depends: [],
      provides: nixAlias(name),
      download: 0,
      installed: 0,
    };
}
