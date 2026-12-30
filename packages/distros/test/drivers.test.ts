import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { SHELL } from '../src/shell.generated.ts';

const TOOLS = `dnf() { echo dnf; }
akmods() { echo "akmods $*"; }
kernel_versions() { echo 7.1 7.2; }`;

it.each(['package_install driver', 'package_upgrade'])(
  'compiles Fedora drivers for every kernel during %s',
  (action) => {
    const { stdout } = spawnSync('sh', ['-euc', `${SHELL.dnf}\n${TOOLS}\n${action}`], { encoding: 'utf8' });
    expect(stdout.trim().split('\n')).toEqual(['dnf', 'akmods --kernels 7.1', 'akmods --kernels 7.2']);
  },
);
