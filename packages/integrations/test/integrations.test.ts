import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { strToU8, zipSync } from 'fflate';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  NotFoundError,
  PackageIndex,
  ThemeLibrary,
  download,
  downloadText,
  missingFromCommunity,
  parseAlpine,
  parseArch,
  parseDebian,
  parseNix,
  parseRpm,
  readArchive,
  resolveClosure,
} from '../src/index.ts';

const home = mkdtempSync(join(tmpdir(), 'distrosmith-themes-'));
afterAll(() => rmSync(home, { recursive: true }));

interface TarFile {
  path: string;
  content?: string;
  link?: string;
}
/** Writes a tar by hand, so that it can hold paths a normal tool refuses to write. */
const tar = (...files: TarFile[]): Buffer =>
  Buffer.concat([
    ...files.flatMap(({ path, content = '', link }) => {
      const header = Buffer.alloc(512);
      header.write(path, 0);
      header.write('0000644\0', 100);
      header.write(`${Buffer.byteLength(content).toString(8).padStart(11, '0')}\0`, 124);
      header.write(link === undefined ? '0' : '2', 156);
      header.write(link ?? '', 157);
      header.write('ustar\0', 257);
      const body = Buffer.alloc(Math.ceil(Buffer.byteLength(content) / 512) * 512);
      body.write(content);
      return [header, body];
    }),
    Buffer.alloc(1024),
  ]);

describe('archives', () => {
  it('leaves out paths and links that point elsewhere', () => {
    const found = readArchive(
      gzipSync(
        tar(
          { path: '../up', content: 'x' },
          { path: '/etc/passwd', content: 'x' },
          { path: 'a/../../up', content: 'x' },
          { path: 'a/out', link: '../../up' },
          { path: 'a/root', link: '/etc' },
          { path: './a/fine', content: 'x' },
          { path: 'a/near', link: 'fine' },
        ),
      ),
    );
    expect(found.map(({ path }) => path)).toEqual(['a/fine', 'a/near']);
  });
  it('reads zip files', () =>
    expect(readArchive(Buffer.from(zipSync({ 'theme/a.css': strToU8('b {}') })))).toMatchObject([
      { path: 'theme/a.css' },
    ]));
});

const CSS =
  '@define-color window_bg_color #101820; @define-color window_fg_color #f0f0f0; @define-color accent_bg_color #e07a5f; @define-color view_bg_color #182028; window { border-radius: 9px; }';

describe('importing themes', () => {
  const library = new ThemeLibrary(join(home, 'library'));
  it('reads names, colours and shape', () => {
    const [found] = library.fromFile(
      'repo-HEAD.tar.gz',
      gzipSync(
        tar(
          { path: 'repo-HEAD/index.theme', content: '[Desktop Entry]\nName=Harbour Light\n' },
          { path: 'repo-HEAD/gtk-3.0/gtk.css', content: CSS },
          { path: 'repo-HEAD/gtk-4.0/gtk.css', content: CSS },
        ),
      ),
    );
    expect(found).toMatchObject({
      theme: { name: 'Harbour Light', kind: 'gtk', directory: 'repo' },
      details: { radius: 9 },
    });
    expect((found!.palette!.dark ?? found!.palette!.light).accent).toBe('#e07a5f');
    expect(library.list()).toHaveLength(1);
    expect(existsSync(join(library.pathOf(found!.theme.id), 'gtk-3.0/gtk.css'))).toBe(true);
  });
  it('never writes outside its own folder, even through a link', () => {
    const before = readdirSync(home);
    library.fromFile(
      'deep.tar',
      tar(
        { path: 'a/b/c/Theme/index.theme', content: '[Desktop Entry]\nName=x\n' },
        { path: 'a/b/c/Theme/gtk-3.0/gtk.css', content: CSS },
        { path: 'a/b/c/Theme/way', link: '../../..' },
        { path: 'a/b/c/Theme/way/planted', content: 'x' },
      ),
    );
    expect(readdirSync(home)).toEqual(before);
    expect(readdirSync(join(home, 'library')).every((name) => name.startsWith('gtk-'))).toBe(true);
  });
  it('says what to do with source code', () =>
    expect(library.fromFile('source.tar', tar({ path: 'x/main.go', content: 'package main' }))).toEqual([]));
});

const DEBIAN = `Package: editor
Version: 1.0
Depends: libfoo (>= 2), mail-agent | postfix
Installed-Size: 100
Size: 2000
Description: An editor

Package: libfoo
Version: 2.1
Installed-Size: 10
Size: 300
Description: Library

Package: exim
Version: 4
Provides: mail-agent
Installed-Size: 50
Size: 900
Description: Mail server

Package: old-editor
Version: 1
Depends: editor
Description: transitional package
`;

describe('package indexes', () => {
  it('reads the NixOS list wherever its pieces are cut', async () => {
    const entry = (name: string) => ({
      meta: { description: `The "${name}", {tool}`, identifiers: { version: '9' } },
      pname: name,
      system: 'x86_64-linux',
      version: '1.0',
    });
    const list = JSON.stringify({
      packages: { hello: entry('hello'), 'python314Packages.six': entry('six') },
      version: '2',
    });
    for (const size of [1, 7, 100, list.length]) {
      const pieces = list.match(new RegExp(`.{1,${size}}`, 'g'))!;
      const records = await Array.fromAsync(parseNix(Readable.from(pieces)));
      expect(records.map(({ name, version, description }) => [name, version, description])).toEqual([
        ['hello', '1.0', 'The "hello", {tool}'],
        ['python314Packages.six', '1.0', 'The "six", {tool}'],
      ]);
    }
  });

  it('keeps a compressed list as the server stores it, also after a redirect', async () => {
    const list = gzipSync('Package: hello');
    const server = createServer(({ url }, response) =>
      url === '/list'
        ? response.writeHead(200, { 'content-encoding': 'gzip' }).end(list)
        : response.writeHead(302, { location: '/list' }).end(),
    );
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
    try {
      const { port } = server.address() as AddressInfo;
      expect(await download(`http://127.0.0.1:${port}/latest`)).toEqual(list);
    } finally {
      server.close();
    }
  });

  const answering = (...answers: (Response | Error)[]) => {
    const request = vi.fn(async () => {
      const answer = answers.shift()!;
      if (answer instanceof Error) throw answer;
      return answer;
    });
    return { request, options: { fetch: request as unknown as typeof fetch } };
  };

  it('asks again after a dropped connection, but not for a file that does not exist', async () => {
    const dropped = answering(new TypeError('socket closed'), new Response('list'));
    expect(await downloadText('https://example.org/list', dropped.options)).toBe('list');
    const absent = answering(new Response('', { status: 404 }));
    await expect(downloadText('https://example.org/list', absent.options)).rejects.toThrow(NotFoundError);
    expect(absent.request).toHaveBeenCalledOnce();
  });

  it('calls a community package missing only when its server says so', async () => {
    const yay = { source: 'aur', origin: '', name: 'yay-bin' };
    const release = { version: 'rolling', arch: 'x86_64' };
    const absent = answering(new Response('', { status: 404 }));
    expect(await missingFromCommunity([yay], release, absent.options)).toEqual([yay]);
    const refused = answering(new Response('', { status: 403 }));
    await expect(missingFromCommunity([yay], release, refused.options)).rejects.toThrow('error 403');
  });

  const index = new PackageIndex(parseDebian(DEBIAN));
  it('follows dependencies through virtual packages', () => {
    const closure = resolveClosure(index, ['editor']);
    expect(closure.packages.sort()).toEqual(['editor', 'exim', 'libfoo']);
    expect(closure.download).toBe(3200);
    expect(closure.because.libfoo).toBe('editor');
  });
  it('reports names that do not exist and packages that only point elsewhere', () => {
    const closure = resolveClosure(index, ['editr', 'old-editor']);
    expect(closure.missing).toMatchObject([
      { name: 'editr', suggestions: expect.arrayContaining(['editor']) },
    ]);
    expect(closure.transitional).toMatchObject([{ name: 'old-editor' }]);
  });
  it('reads the formats of the other distributions', () => {
    expect([
      ...parseAlpine(
        gzipSync(
          tar({ path: 'APKINDEX', content: 'P:musl\nV:1.2\nT:C library\nD:so:x !bad\nS:10\nI:20\n\n' }),
        ),
      ),
    ]).toMatchObject([{ name: 'musl', download: 10, installed: 20 }]);
    expect([
      ...parseArch(
        gzipSync(
          tar({
            path: 'vim-9/desc',
            content: '%NAME%\nvim\n\n%VERSION%\n9\n\n%DEPENDS%\nglibc>=2\n\n%CSIZE%\n5\n',
          }),
        ),
      ),
    ]).toMatchObject([{ name: 'vim', depends: [['glibc']] }]);
    expect([
      ...parseRpm(
        '<package type="rpm"><name>bash</name><version epoch="0" ver="5" rel="1"/><summary>A &amp; B</summary><size package="7" installed="9" archive="1"/><rpm:requires><rpm:entry name="glibc"/></rpm:requires></package>',
      ),
    ]).toMatchObject([
      { name: 'bash', version: '5-1', description: 'A & B', download: 7, depends: [['glibc']] },
    ]);
  });
});
