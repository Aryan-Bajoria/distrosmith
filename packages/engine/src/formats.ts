import { getPath, type DistroConfig, type Path } from '@distrosmith/core';
import type { Issue } from './issues.ts';

/** What a text option has to look like, because it ends up in a file name, a script or a system file. */
const FORMATS: Array<{ path: Path; pattern: RegExp; title: string; detail: string }> = [
  {
    path: 'identity.name',
    pattern: /^[^"'`$\\\n]{1,48}$/,
    title: 'Give the distribution a name',
    detail: 'Up to 48 characters, without quotes, backslashes or $.',
  },
  {
    path: 'identity.id',
    pattern: /^[a-z][a-z0-9_-]{1,30}$/,
    title: 'The identifier needs a different form',
    detail: 'Lowercase letters, numbers, - and _, starting with a letter.',
  },
  {
    path: 'identity.hostname',
    pattern: /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i,
    title: 'The computer name is not valid',
    detail: 'Letters, numbers and hyphens, up to 63 characters.',
  },
  {
    path: 'identity.version',
    pattern: /^[a-z0-9._-]{1,20}$/i,
    title: 'The version is not valid',
    detail: 'Letters, numbers, dots, - and _.',
  },
  {
    path: 'identity.locale',
    pattern: /^[a-z]{2,3}_[A-Z]{2}\.UTF-8$/,
    title: 'The language code is not valid',
    detail: 'For example en_US.UTF-8.',
  },
  {
    path: 'identity.timezone',
    pattern: /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/,
    title: 'The time zone is not valid',
    detail: 'For example Europe/Berlin.',
  },
  {
    path: 'identity.keyboard',
    pattern: /^[a-z]{2,8}(:[a-z0-9_-]+)?$/,
    title: 'The keyboard layout is not valid',
    detail: 'For example us, de or us:dvorak.',
  },
  {
    path: 'users.live',
    pattern: /^[a-z_][a-z0-9_-]{0,30}$/,
    title: 'The live user name is not valid',
    detail: 'Lowercase letters, numbers, - and _.',
  },
  {
    path: 'installer.disk',
    pattern: /^(\/dev\/[a-z0-9]+)?$/,
    title: 'The disk path is not valid',
    detail: 'For example /dev/sda or /dev/nvme0n1.',
  },
  {
    path: 'installer.user',
    pattern: /^([a-z_][a-z0-9_-]{0,30})?$/,
    title: 'The user name is not valid',
    detail: 'Lowercase letters, numbers, - and _.',
  },
  {
    path: 'base.mirror',
    pattern: /^(https?:\/\/[^\s'"]+)?$/,
    title: 'The mirror address is not valid',
    detail: 'It must start with http:// or https://.',
  },
  {
    path: 'image.label',
    pattern: /^[A-Z0-9_]{0,32}$/,
    title: 'The disk label is not valid',
    detail: 'Up to 32 capital letters, numbers and underscores.',
  },
];

const PACKAGE_NAME = /^[A-Za-z0-9@][\w@.+:/-]*$/;
const COMMAND_NAME = /^[\w.-]+$/;
const VARIABLE_NAME = /^[A-Za-z_]\w*$/;
const isFullPath = (path: string) => /^\/[^\0\n]+$/.test(path) && !path.split('/').includes('..');

const badName = (path: Path, name: string, use: string, detail: string): Issue => ({
  id: `${path}-${name}`,
  severity: 'error',
  path,
  title: `"${name}" ${use}`,
  detail,
});

export function checkFormats(config: DistroConfig): Issue[] {
  const { software, advanced, terminal } = config;
  const letters = 'Use letters, numbers, dots, - and _.';
  const texts = FORMATS.filter(({ path, pattern }) => !pattern.test(String(getPath(config, path)))).map(
    ({ path, title, detail }): Issue => ({ id: `format-${path}`, severity: 'error', path, title, detail }),
  );
  const packages = software.packages
    .filter((name) => !PACKAGE_NAME.test(name))
    .map((name) => ({
      ...badName(
        'software.packages',
        name,
        'is not a package name',
        'Use the exact name from the package manager, one per line.',
      ),
      fix: {
        label: 'Remove it',
        changes: [['software.packages', software.packages.filter((other) => other !== name)]] as Array<
          [Path, unknown]
        >,
      },
    }));
  const files = advanced.files
    .filter(({ path }) => !isFullPath(path))
    .map(({ path }) =>
      badName(
        'advanced.files',
        path,
        'is not a full path',
        'File paths start with / and cannot contain "..".',
      ),
    );
  const commands = terminal.commands
    .filter(({ name }) => !COMMAND_NAME.test(name))
    .map(({ name }) => badName('terminal.commands', name, 'cannot be used as a command name', letters));
  const aliases = Object.keys(terminal.aliases)
    .filter((name) => !COMMAND_NAME.test(name))
    .map((name) => badName('terminal.aliases', name, 'cannot be used as a shortcut name', letters));
  const variables = Object.keys(terminal.env)
    .filter((name) => !VARIABLE_NAME.test(name))
    .map((name) =>
      badName(
        'terminal.env',
        name,
        'cannot be used as a variable name',
        'Use letters, numbers and underscores.',
      ),
    );
  return [...texts, ...packages, ...files, ...commands, ...aliases, ...variables];
}
