import { chmodSync } from 'node:fs';
import { build as bundle } from 'esbuild';
import { build as buildInterface } from 'vite';

// Some libraries still call require, which modules do not have.
const REQUIRE =
  "import { createRequire as createRequireHere } from 'node:module'; const require = createRequireHere(import.meta.url);";
const NODE = { bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'none' };

await Promise.all([
  buildInterface({ configFile: 'packages/gui/vite.config.ts', logLevel: 'warn' }),
  bundle({
    ...NODE,
    entryPoints: ['packages/server/src/cli.ts'],
    outfile: 'dist/distrosmith.mjs',
    banner: { js: `#!/usr/bin/env node\n${REQUIRE}` },
  }),
  bundle({
    ...NODE,
    entryPoints: ['packages/desktop/src/main.ts'],
    outfile: 'dist/desktop/main.mjs',
    external: ['electron'],
    banner: { js: REQUIRE },
  }),
]);
chmodSync('dist/distrosmith.mjs', 0o755);
