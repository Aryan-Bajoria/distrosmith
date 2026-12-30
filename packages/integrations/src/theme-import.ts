import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_PALETTE, slug, type ImportedTheme, type PalettePair } from '@distrosmith/core';
import { detectThemes, extractDetails, extractPalette, type DetectedTheme } from '@distrosmith/theme';
import { readArchive, staysInside, type ArchiveEntry } from './archive.ts';
import { download, SourceError, type HttpOptions } from './http.ts';
import { candidatesFor } from './theme-stores.ts';

export interface ImportResult {
  theme: ImportedTheme;
  files: number;
  size: number;
  palette?: PalettePair;
  details: { radius?: number; font?: string };
  /** Small pictures found in the theme, as data URLs. */
  pictures: string[];
}

const TEXT = /\.(css|scss|kvconfig|colors|conf|toml|ya?ml|json|ini|theme|rasi|txt|Xresources|itermcolors)$/i;
const PICTURE = /\.(png|jpe?g|webp|svg)$/i;
const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};
const PICTURE_LIMIT = 300_000;

/** Files most likely to define a theme's colours come first. */
const colourFirst = (path: string): number =>
  ['gtk-4.0/gtk.css', 'gtk-3.0/gtk.css', '.colors', '.kvconfig', 'colors', 'palette'].findIndex(
    (name) => path.endsWith(name) || path.includes(name),
  ) >>> 0;

const filesOf = (entries: ArchiveEntry[], { kind, root }: DetectedTheme): ArchiveEntry[] =>
  entries
    .filter(({ path }) => path === root || path.startsWith(`${root}/`))
    .map((entry) => ({
      ...entry,
      path:
        kind === 'color-scheme' || kind === 'wallpaper'
          ? entry.path.split('/').at(-1)!
          : entry.path.slice(root.length + 1),
    }))
    .filter(staysInside);

const extensionIn = (entries: ArchiveEntry[]): string | undefined => {
  if (!entries.some(({ path }) => path === 'extension.js')) return undefined;
  const uuid = JSON.parse(
    entries.find(({ path }) => path === 'metadata.json')?.content.toString('utf8') ?? '{}',
  ).uuid as unknown;
  return typeof uuid === 'string' && /^[\w.@-]+$/.test(uuid) ? uuid : undefined;
};

/** The name its author gave it, which says more than a folder called `gtk`. */
const givenName = (entries: ArchiveEntry[]): string | undefined =>
  entries
    .find(({ path }) => path === 'index.theme')
    ?.content.toString('utf8')
    .match(/^Name=(.+)$/m)?.[1]!
    .trim();

const describe = (entries: ArchiveEntry[], name: string) => {
  const texts = entries
    .filter(({ path, content }) => TEXT.test(path) && content.length < 1_500_000)
    .sort((a, b) => colourFirst(a.path) - colourFirst(b.path))
    .slice(0, 12)
    .map(({ content }) => content.toString('utf8'));
  const pictures = entries
    .filter(
      ({ path, content }) => PICTURE.test(path) && content.length > 400 && content.length < PICTURE_LIMIT,
    )
    .sort(
      (a, b) =>
        Number(/preview|screenshot|thumbnail/i.test(b.path)) -
        Number(/preview|screenshot|thumbnail/i.test(a.path)),
    )
    .slice(0, 6)
    .map(
      ({ path, content }) =>
        `data:${MIME[path.split('.').at(-1)!.toLowerCase()]};base64,${content.toString('base64')}`,
    );
  return {
    palette: extractPalette(name, texts, DEFAULT_PALETTE),
    details: texts.reduce<ImportResult['details']>(
      (found, text) => ({ ...extractDetails(text), ...found }),
      {},
    ),
    pictures,
  };
};

interface Origin {
  source: string;
  sha256: string;
}
const MOST_RESULTS = 60;

/** Terminal and editor colour schemes have no theme structure: each readable file is a palette. */
const paletteFiles = (entries: ArchiveEntry[], title: string, { source, sha256 }: Origin): ImportResult[] =>
  entries
    .filter(({ path }) => TEXT.test(path))
    .slice(0, 400)
    .flatMap(({ path, content }) => {
      const file = path.split('/').at(-1)!.replace(TEXT, '');
      const name =
        file.toLowerCase().includes(title.toLowerCase()) || title.includes('.') ? file : `${title} ${file}`;
      const text = content.toString('utf8');
      const palette = extractPalette(name, [text], DEFAULT_PALETTE);
      return palette
        ? [
            {
              theme: {
                id: slug(`${path}-${sha256.slice(0, 8)}`),
                name,
                kind: 'palette' as const,
                source: sourceName(source),
                url: source,
                sha256,
                directory: '',
              },
              files: 1,
              size: content.length,
              palette,
              details: extractDetails(text),
              pictures: [],
            },
          ]
        : [];
    })
    .slice(0, MOST_RESULTS);

const isWallpaper = ({ path, content }: ArchiveEntry, only: boolean): boolean =>
  only || (content.length > 60_000 && !/preview|screenshot|thumbnail|logo|icon/i.test(path));
const sourceName = (source: string): string => {
  try {
    return new URL(source).host;
  } catch {
    return 'file';
  }
};

/** Unpacked themes on this computer, one directory each. */
export class ThemeLibrary {
  constructor(
    private readonly directory: string,
    private readonly http: HttpOptions = {},
  ) {}

  pathOf(id: string): string {
    const path = join(this.directory, slug(id), 'files');
    if (!existsSync(path))
      throw new SourceError('An imported theme is not on this computer. Import it again.');
    return path;
  }

  list(): ImportResult[] {
    if (!existsSync(this.directory)) return [];
    return readdirSync(this.directory).flatMap((id) => {
      try {
        return [JSON.parse(readFileSync(join(this.directory, id, 'theme.json'), 'utf8')) as ImportResult];
      } catch {
        return [];
      }
    });
  }

  async fromAddress(address: string): Promise<ImportResult[]> {
    let problem: unknown;
    for (const candidate of await candidatesFor(address, this.http)) {
      try {
        const found = this.fromFile(
          candidate.name,
          await download(candidate.url, { ...this.http, maxBytes: 300 * 1024 * 1024 }),
          address,
        );
        if (found.length) return found;
      } catch (error) {
        problem = error;
      }
    }
    throw problem instanceof SourceError
      ? problem
      : new SourceError(
          'No finished theme was found there. Source code has to be compiled first, so look for a finished file on its download or releases page and paste that address.',
        );
  }

  fromFile(name: string, data: Buffer, source = 'This computer'): ImportResult[] {
    const entries = PICTURE.test(name)
      ? [{ path: name.replaceAll('/', '-'), content: data, executable: false }]
      : readArchive(data);
    const sha256 = createHash('sha256').update(data).digest('hex');
    const title = name.replace(/\.(zip|tar(\.\w+)?|tgz|txz|shell-extension)+$/, '');
    const extension = extensionIn(entries);
    const detected: DetectedTheme[] = extension
      ? [{ kind: 'gnome-extension', name: extension, root: '' }]
      : detectThemes(entries.map(({ path }) => path));
    const themes = detected.filter(({ kind }) => kind !== 'wallpaper');
    const palettes = themes.length ? [] : paletteFiles(entries, title, { source, sha256 });
    if (palettes.length) return palettes;
    const pictures = detected.filter(
      ({ kind, root }) =>
        kind === 'wallpaper' &&
        isWallpaper(
          entries.find(({ path }) => path === root)!,
          entries.length === 1,
        ),
    );
    return (themes.length ? themes : pictures)
      .slice(0, MOST_RESULTS)
      .map((theme) => this.store(theme, theme.root ? filesOf(entries, theme) : entries, { source, sha256 }));
  }

  private store(detected: DetectedTheme, files: ArchiveEntry[], { source, sha256 }: Origin): ImportResult {
    const { kind } = detected;
    const name = detected.name.replace(/-(HEAD|main|master)$/, '');
    const title = givenName(files) ?? name;
    const single = kind === 'color-scheme' || kind === 'wallpaper';
    const id = slug(`${kind}-${name}-${sha256.slice(0, 8)}`);
    const home = join(this.directory, id);
    if (existsSync(home)) rmSync(home, { recursive: true });
    for (const { path, content, link } of files) {
      const target = join(home, 'files', path);
      mkdirSync(dirname(target), { recursive: true });
      if (link === undefined) writeFileSync(target, content);
      else if (!existsSync(target)) symlinkSync(link, target);
    }
    const theme: ImportedTheme = {
      id,
      name: title,
      kind,
      source: sourceName(source),
      url: source,
      sha256,
      directory: single ? '' : name,
    };
    const result = {
      theme,
      files: files.length,
      size: files.reduce((sum, { content }) => sum + content.length, 0),
      ...describe(files, title),
    };
    writeFileSync(join(home, 'theme.json'), JSON.stringify(result));
    return result;
  }
}
