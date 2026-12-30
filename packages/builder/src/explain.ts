export interface Explanation {
  title: string;
  advice: string;
  /** Setting where the fix is made. */ path?: string;
  retry?: boolean;
}

type Rule = [pattern: RegExp, explain: (match: RegExpMatchArray) => Explanation];

const missing = (name: string): Explanation => ({
  title: `There is no package called ${name}`,
  advice:
    'Check the spelling in your package list, or take it out. It may have a different name in this distribution.',
  path: 'software.packages',
});
const missingRule = (pattern: RegExp): Rule => [pattern, ([, name]) => missing(name!)];

/** Most specific first. */
const RULES: Rule[] = [
  ...[
    /Unable to locate package (\S+)/,
    /Package '?(\S+?)'? has no installation candidate/,
    /error: target not found: (\S+)/,
    /No match for argument: (\S+)/,
    /^\s*(\S+) \(no such package\)/,
    /attribute '([^']+)' missing/,
    /undefined variable '([^']+)'/,
  ].map(missingRule),
  [
    /No space left on device|exceeds free space on media/,
    () => ({
      title: 'The disk is full',
      advice: 'Delete old builds or free some space, then continue. Finished stages are kept.',
      retry: true,
    }),
  ],
  [
    /unmet dependencies|unable to satisfy dependencies|could not satisfy dependencies|conflicting requests|are in conflict/i,
    () => ({
      title: 'Two packages cannot be installed together',
      advice: 'The lines above name them. Take one out, or choose another option for that component.',
      path: 'software.packages',
    }),
  ],
  [
    /([\w.-]+\.\w+): (?:Temporary failure in name resolution|Name or service not known)|Temporary failure resolving '([^']+)'|Could not resolve host: (\S+)/,
    (match) => ({
      title: `${match[1] ?? match[2] ?? match[3]} could not be found on the network`,
      advice: 'Check the internet connection, then continue.',
      retry: true,
    }),
  ],
  [
    /403\s+Forbidden|error: 403|HTTP 403/,
    () => ({
      title: 'A download server refused the request',
      advice: 'The mirror or a network filter blocks it. Try another mirror.',
      path: 'base.mirror',
      retry: true,
    }),
  ],
  [
    /404\s+Not Found|error: 404|HTTP 404/,
    () => ({
      title: 'A file is no longer on the server',
      advice:
        'The mirror changed during the build, or the release name is wrong. Build again with newer packages.',
      path: 'base.mirror',
      retry: true,
    }),
  ],
  [
    /Connection (?:timed out|refused|reset)|Operation too slow|TLS connect error|timed out after/i,
    () => ({
      title: 'A download was interrupted',
      advice: 'Continue to pick up from this stage.',
      retry: true,
    }),
  ],
  [
    /NO_PUBKEY|signature is (?:invalid|unknown trust|marginal trust)|GPG check FAILED|UNTRUSTED signature|BAD signature/i,
    () => ({
      title: 'A package signature could not be verified',
      advice: 'Check the signing key of any extra repository.',
      path: 'software.repos',
    }),
  ],
  [
    /certificate (?:verify failed|has expired|is not trusted)|SSL certificate problem/i,
    () => ({
      title: 'A secure connection could not be verified',
      advice:
        'Check the date and time of this computer. On a filtered network, its certificate has to be added.',
      retry: true,
    }),
  ],
  [
    /Out of memory|\bKilled\b/,
    () => ({
      title: 'The computer ran out of memory',
      advice: 'Close other programs or choose lighter compression, then continue.',
      path: 'image.compression',
      retry: true,
    }),
  ],
  [
    /hash mismatch|Hash Sum mismatch|validity check/i,
    () => ({
      title: 'A download did not match its checksum',
      advice: 'The mirror was being updated. Try again in a few minutes.',
      retry: true,
    }),
  ],
  [
    /unknown filesystem type 'overlay'|could not mount its working files/,
    () => ({
      title: 'This computer cannot layer the build',
      advice: 'The cache must be on ext4, xfs or btrfs, and the overlay module must be available.',
    }),
  ],
  [
    /A failure occurred in (?:build|prepare|package)\(\)/,
    () => ({
      title: 'An AUR package did not compile',
      advice: 'AUR packages sometimes break after updates. Take it out or try again later.',
      path: 'software.packages',
    }),
  ],
  [
    /: Cannot (?:mkdir|open): Function not implemented/,
    () => ({
      title: 'The emulator for the other processor is too old',
      advice:
        'Install QEMU 10 or newer. With Docker, "docker run --privileged --rm tonistiigi/binfmt --install all" sets it up.',
      path: 'base.arch',
      retry: true,
    }),
  ],
  [
    /Unit (?:file )?(\S+?)(?:\.service)? (?:does not exist|not found)/,
    ([, name]) => ({
      title: `There is no service called ${name}`,
      advice: 'Correct the name in the list of services to start.',
      path: 'system.enableServices',
    }),
  ],
  [
    /Request dismissed|Not authorized|Error executing command as another user/,
    () => ({
      title: 'Permission was not given',
      advice:
        'Building needs administrator rights to create a filesystem. Start again and enter your password.',
      retry: true,
    }),
  ],
];

/** Finds the likeliest cause in the end of a log, newest lines first. */
export function explain(log: string[], stageTitle: string): Explanation {
  const recent = log.slice(-120).reverse();
  for (const [pattern, describe] of RULES) {
    const match = recent.map((line) => line.match(pattern)).find(Boolean);
    if (match) return describe(match);
  }
  const reported = recent.find((line) => line.startsWith('::error '))?.slice(8);
  return {
    title: reported ?? `“${stageTitle}” did not finish`,
    advice:
      'The last lines of the log show what went wrong. Finished stages are kept, so continuing starts here.',
    retry: true,
  };
}
