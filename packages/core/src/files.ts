export type FileContent = string | Uint8Array;
/** `content` may be a function so that costly images are only rendered when a build needs them. */
export interface OsFile {
  path: string;
  content: FileContent | (() => FileContent);
  mode?: number;
}

export const file = (path: string, content: OsFile['content'], mode?: number): OsFile => ({
  path,
  content,
  mode,
});
export const script = (path: string, content: string): OsFile => ({ path, content, mode: 0o755 });
export const readContent = ({ content }: OsFile): FileContent =>
  typeof content === 'function' ? content() : content;

/** Later files win, so user files placed last override generated ones. */
export const mergeFiles = (...groups: OsFile[][]): OsFile[] => [
  ...new Map(groups.flat().map((entry) => [entry.path, entry])).values(),
];

export const slug = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unnamed';

type IniValue = string | number | boolean;
export const ini = (sections: Record<string, Record<string, IniValue>>, separator = '='): string =>
  Object.entries(sections)
    .map(([name, values]) =>
      [name && `[${name}]`, ...Object.entries(values).map(([key, value]) => `${key}${separator}${value}`)]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n') + '\n';

export const xmlEscape = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
