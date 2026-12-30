import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DESKTOPS, DISTROS, PRESETS, applyPreset, availability } from '@distrosmith/catalog';
import {
  DEFAULT_CONFIG,
  readContent,
  setPaths,
  type BuildPlan,
  type DistroConfig,
  type Path,
} from '@distrosmith/core';
import { resolve, validate } from '@distrosmith/engine';
import { describe, expect, it } from 'vitest';
import { createPlan } from '../src/index.ts';

const configure = (...changes: Array<[Path, unknown]>): DistroConfig => setPaths(DEFAULT_CONFIG, changes);
const text = (content: string | Uint8Array) => (typeof content === 'string' ? content : '');

/** Checks every generated shell script in one go, because starting bash once per script is slow. */
function shellProblems(plan: BuildPlan): string {
  const directory = mkdtempSync(join(tmpdir(), 'distrosmith-scripts-'));
  const scripts = plan.stages.flatMap(({ id, script, files }) => [
    { name: id, body: script },
    ...files
      .filter(({ mode }) => mode === 0o755)
      .map((entry) => ({ name: `${id}${entry.path}`, body: text(readContent(entry)) }))
      .filter(({ body }) => /^#!\/(usr\/)?bin\/(env )?(ba)?sh/.test(body)),
  ]);
  const paths = scripts.map(({ body }, i) => {
    const path = join(directory, `${i}.sh`);
    writeFileSync(path, body);
    return path;
  });
  const { stderr } = spawnSync(
    'bash',
    ['-c', 'for path; do bash -n "$path" || true; done', 'check', ...paths],
    { encoding: 'utf8' },
  );
  rmSync(directory, { recursive: true });
  return stderr.replace(/\S*\/(\d+)\.sh/g, (_, i: string) => scripts[Number(i)]!.name);
}

const COMBINATIONS = DISTROS.flatMap((distro) =>
  DESKTOPS.filter(
    (desktop) => availability(desktop, distro.id, distro.name, distro.releases[0]!.version).ok,
  ).map((desktop) => ({ distro: distro.id, release: distro.releases[0]!.version, desktop: desktop.id })),
);

const HELPERS = /\/usr\/lib\/distrosmith\/[a-z-]+\.(?:sh|cfg)\b/g;

describe('build plans', () => {
  it.each(
    DISTROS.filter(({ id }) => id !== 'nixos').flatMap(({ id, releases }) =>
      (['mutable', 'immutable'] as const).map((model) => ({ id, model, release: releases[0]!.version })),
    ),
  )(
    '$model $id ships every helper it calls',
    ({ id, model, release }) => {
      const { stages } = createPlan(
        configure(['base.distro', id], ['base.release', release], ['base.model', model]),
      );
      const files = stages.flatMap((stage) => stage.files);
      const shipped = new Set(files.map(({ path }) => path));
      const called = [
        ...stages.map(({ script }) => script),
        ...files.map((entry) => text(readContent(entry))),
      ].flatMap((body) => body.match(HELPERS) ?? []);
      expect([...new Set(called)].filter((path) => !shipped.has(path))).toEqual([]);
    },
    20_000,
  );

  it('adds to the shell start-up of the distribution instead of replacing it', () => {
    const { stages } = createPlan(configure(['base.distro', 'fedora'], ['base.release', '45']));
    const { files, script } = stages.find(({ id }) => id === 'settings')!;
    expect(files.map(({ path }) => path)).not.toContain('/etc/skel/.bashrc');
    const root = mkdtempSync(join(tmpdir(), 'distrosmith-root-'));
    const own = join(root, 'etc/skel/.bashrc');
    mkdirSync(join(root, 'etc/skel'), { recursive: true });
    writeFileSync(own, '. /etc/bashrc\n');
    const load = script.split('\n').find((line) => line.includes('bashrc'))!;
    spawnSync('bash', ['-c', `${load}\n${load}`], { env: { ...process.env, ROOT: root } });
    expect(readFileSync(own, 'utf8')).toBe('. /etc/bashrc\n. /usr/share/distrosmith/bashrc\n');
    rmSync(root, { recursive: true });
  });

  it.each(COMBINATIONS)(
    '$desktop on $distro is complete and its scripts parse',
    ({ distro, release, desktop }) => {
      const plan = createPlan(
        configure(['base.distro', distro], ['base.release', release], ['desktop.primary', desktop]),
      );
      expect(shellProblems(plan)).toBe('');
      expect(new Set(plan.stages.map(({ id }) => id)).size).toBe(plan.stages.length);
      expect(plan.stages.some(({ id }) => id === plan.importStage)).toBe(true);
      expect(plan.stages.some(({ tree }) => tree === 'output')).toBe(true);
      for (const { script, files } of plan.stages) {
        expect(script).not.toMatch(/\bundefined\b|\[object Object\]|\bNaN\b/);
        for (const { path } of files) expect(path).toMatch(/^\/[^\s]*[^/\s]$/);
        expect(new Set(files.map(({ path }) => path)).size).toBe(files.length);
      }
    },
  );

  it.each(PRESETS)('the $name preset has no errors and can be planned', (preset) => {
    const config = applyPreset(preset);
    expect(validate(resolve(config)).filter(({ severity }) => severity === 'error')).toEqual([]);
    expect(shellProblems(createPlan(config))).toBe('');
  });

  it.each(DISTROS.map(({ id, releases }) => ({ id, release: releases[0]!.version })))(
    '$id supports a read-only system',
    ({ id, release }) => {
      const plan = createPlan(
        configure(
          ['base.distro', id],
          ['base.release', release],
          ['base.model', 'immutable'],
          ['system.filesystem', 'btrfs'],
        ),
      );
      expect(shellProblems(plan)).toBe('');
    },
  );

  it.each(['ubuntu', 'arch', 'fedora'])('%s can look up names after the clean-up', (id) => {
    const release = DISTROS.find((distro) => distro.id === id)!.releases[0]!.version;
    const link = 'ln -sfn ../run/systemd/resolve/stub-resolv.conf "$ROOT/etc/resolv.conf"';
    const script = createPlan(configure(['base.distro', id], ['base.release', release]))
      .stages.map((stage) => stage.script)
      .find((text) => text.includes(link));
    expect(script).toBeDefined();
    expect(script!.lastIndexOf('adapter package_list')).toBeLessThan(script!.indexOf(link));
  });

  it('gives the same plan for the same configuration', () => {
    const outline = () =>
      JSON.stringify(
        createPlan(DEFAULT_CONFIG).stages.map(({ script, files }) => [
          script,
          files.map((entry) => [entry.path, typeof entry.content === 'function' ? '' : text(entry.content)]),
        ]),
      );
    expect(outline()).toBe(outline());
  });

  it('quotes values that reach a shell', () => {
    const hostile = "x'; touch /tmp/owned; '";
    const plan = createPlan(
      configure(
        ['software.packages', [hostile]],
        ['software.remove', [hostile]],
        ['terminal.aliases', { ll: hostile }],
        ['terminal.env', { A: hostile }],
        ['installer.user', 'sam'],
      ),
    );
    expect(shellProblems(plan)).toBe('');
    for (const { script } of plan.stages)
      expect(script).not.toMatch(/(^|[^'\\])'; touch \/tmp\/owned; '($|[^'\\])/m);
  });

  it('gives Alpine sessions the bus, sound and screen that systemd provides elsewhere', () => {
    const files = createPlan(
      configure(['base.distro', 'alpine'], ['base.release', '3.25'], ['desktop.primary', 'sway']),
    ).stages.flatMap((stage) => stage.files);
    const greeter = files
      .filter(({ path }) => path === '/etc/greetd/config.toml')
      .map((entry) => text(readContent(entry)))
      .join('');
    expect(greeter).toContain('vt = 7');
    expect(greeter).toContain('user = "greetd"');
    expect(greeter).toContain('command = "dbus-run-session sway"');
    expect(files.some(({ path }) => path === '/etc/pipewire/pipewire.conf.d/10-session.conf')).toBe(true);
  });

  it('starts Wayland sessions on Alpine through a command without arguments, as SDDM needs', () => {
    const files = createPlan(
      configure(['base.distro', 'alpine'], ['base.release', '3.25'], ['desktop.primary', 'kde']),
    ).stages.flatMap((stage) => stage.files);
    const read = (wanted: string) => text(readContent(files.find(({ path }) => path === wanted)!));
    const command = read('/etc/sddm.conf.d/05-session.conf').match(/\[Wayland\]\nSessionCommand=(.*)/)?.[1];
    expect(read(command!)).toContain('/usr/share/sddm/scripts/wayland-session "$@"');
  });

  it('changes an existing image without touching how it starts', () => {
    const plan = createPlan(
      configure(
        ['base.image', '/images/other.iso'],
        ['base.imageSystem', '/casper/filesystem.squashfs'],
        ['software.packages', ['htop']],
        ['software.remove', ['nano']],
      ),
    );
    expect(plan.source).toBe('/images/other.iso');
    expect(shellProblems(plan)).toBe('');
    expect(plan.stages.find(({ id }) => id === 'packages')!.script).toContain('htop');
    expect(plan.stages.at(-1)!.script).toContain('-boot_image any replay');
  });
});

describe('ARM systems', () => {
  const armDistros = DISTROS.filter(
    ({ id, architectures }) => id !== 'nixos' && architectures.includes('aarch64'),
  );
  it.each(armDistros)('$name never asks for a PC bootloader', ({ id, releases }) => {
    const config = configure(
      ['base.distro', id],
      ['base.release', releases[0]!.version],
      ['base.arch', 'aarch64'],
      ['image.bios', false],
    );
    const resolution = resolve(config);
    const { toolchain, stages } = createPlan(config);
    const requested = [
      toolchain.setup,
      ...resolution.packages.map(({ name }) => name),
      ...stages.map(({ script }) => script),
    ].join('\n');
    expect(requested).not.toMatch(/grub-bios|grub-pc-bin|grub-efi-amd64|grub2-pc|grub2-efi-x64|shim-x64/);
  });
});
