import { automaticUpdates, snapshotFiles } from './updates.ts';
import {
  file,
  mergeFiles,
  quote,
  type BuildPlan,
  type DistroConfig,
  type OsFile,
  type Stage,
} from '@distrosmith/core';
import { hasDesktop, isOpenRc, resolve, type Context, type Resolution } from '@distrosmith/engine';
import {
  ISO_SHELL,
  KEEP_NAME,
  imageFileName,
  imageStages,
  installedOnly,
  installerFiles,
  supportFiles,
  volumeLabel,
} from '@distrosmith/iso';
import { INSTALL_PATHS, generateTheme, type ThemeOutput } from '@distrosmith/theme';
import { importTargets } from './imports.ts';
import { fromSource, nativePackages } from './backend.ts';
import { autologin, cosmicAutologin, createLiveUser, neverLock } from './live.ts';
import { nixosPlan } from './nixos.ts';
import { remasterPlan } from './remaster.ts';
import { backendFor, themeCaches, install, lines, userStage } from './stages.ts';
import {
  branding,
  customFiles,
  enableServices,
  loadShellStart,
  settings,
  terminalFiles,
  userScripts,
} from './system.ts';

const flatpaks = (resolution: Resolution): string => {
  const names = fromSource(resolution, 'flatpak').map(({ name }) => name);
  if (!names.length) return '';
  return `mkdir -p "$ROOT/usr/share/distrosmith"
if root_sh ${quote(`flatpak remote-add --system --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo && flatpak install --system --noninteractive flathub ${names.join(' ')}`)}; then : ; else
  note "Flatpak applications will be installed the first time the system starts"
  printf '%s\\n' ${names.join(' ')} > "$ROOT/usr/share/distrosmith/flatpaks"
fi`;
};

/** Files that only the live session has. Anything they replace is kept for the installer to put back. */
function liveFiles(context: Context, theme: ThemeOutput, configured: OsFile[]): OsFile[] {
  const live = [...autologin(context, themeText(theme, '/etc/greetd/config.toml')), ...neverLock(context)];
  const paths = new Set(live.map(({ path }) => path));
  const replaced = mergeFiles(theme.files, configured)
    .filter(({ path }) => paths.has(path))
    .map(installedOnly);
  return [
    ...live,
    ...replaced,
    file(
      '/usr/share/distrosmith/live-only',
      [...paths].filter((path) => !replaced.some((entry) => entry.path.endsWith(path))).join('\n') + '\n',
    ),
  ];
}

const themeText = ({ files }: ThemeOutput, path: string): string | undefined => {
  const content = files.find((entry) => entry.path === path)?.content;
  return typeof content === 'string' ? content : undefined;
};

/** A read-only system keeps its package database with the packages rather than in /var. */
const relocateDatabase = `database=$(. "$ROOT/usr/lib/distrosmith/distro.sh"; echo "$package_database")
if [ -n "$database" ] && [ ! -L "$ROOT$database" ]; then
  mkdir -p "$ROOT/usr/lib/sysimage"
  mv "$ROOT$database" "$ROOT/usr/lib/sysimage/$(basename "$database")"
  ln -s "/usr/lib/sysimage/$(basename "$database")" "$ROOT$database"
fi`;

/** Without these stamps systemd assumes an update and repeats slow work, such as rebuilding the linker cache, on every live start. */
const MARK_CURRENT = 'touch "$ROOT/usr" "$ROOT/etc/.updated" "$ROOT/var/.updated"';

/** Running anything inside the system leaves an empty resolv.conf behind, so this comes last. */
const resolverFile = ({ config, distro }: Context): string =>
  backendFor(distro.id).services?.includes('systemd-resolved') &&
  !config.system.disableServices.includes('systemd-resolved')
    ? 'ln -sfn ../run/systemd/resolve/stub-resolv.conf "$ROOT/etc/resolv.conf"'
    : '[ -L "${ROOT:?}/etc/resolv.conf" ] || rm -f "${ROOT:?}/etc/resolv.conf"';

/** Drivers compiled for the image are signed with a key made on the spot, which must not be shared by everyone who uses the image. */
const DRIVER_KEYS = [
  '/etc/pki/akmods/certs/*',
  '/etc/pki/akmods/private/*',
  '/var/lib/dkms/mok.*',
  '/var/lib/shim-signed/mok/MOK.*',
];

/** systemd fills an empty machine-id at the first start; D-Bus without systemd wants the file gone. */
const tidy = (
  context: Context,
): string => `rm -rf "\${ROOT:?}"/tmp/* "\${ROOT:?}"/var/tmp/* "\${ROOT:?}"/var/log/journal/* "\${ROOT:?}"/var/cache/ldconfig/aux-cache "\${ROOT:?}"/root/.cache "\${ROOT:?}"/root/.wget-hsts "\${ROOT:?}"/etc/ssh/ssh_host_*
find "$ROOT/var/log" -type f -exec truncate -s 0 {} +
${isOpenRc(context) ? 'rm -f "${ROOT:?}/etc/machine-id"' : ': > "$ROOT/etc/machine-id"'}
rm -f ${DRIVER_KEYS.map((path) => `"\${ROOT:?}"${path}`).join(' ')}
rm -f "\${ROOT:?}/var/lib/dbus/machine-id" "\${ROOT:?}/etc/.pwd.lock"
adapter package_list > "$WORK/packages"
mkdir -p "$ROOT/usr/share/distrosmith"; mv "$WORK/packages" "$ROOT/usr/share/distrosmith/packages"
${resolverFile(context)}`;

export function packagePlan(config: DistroConfig, resolution: Resolution): BuildPlan {
  const { context } = resolution;
  const { distro, primary } = context;
  const backend = backendFor(distro.id);
  const label = volumeLabel(config);
  const layout = backend.live(label);
  const theme = generateTheme(config, context);
  const repositories = backend.repositories(context, resolution);
  const configured = mergeFiles(
    branding(context),
    settings(context),
    terminalFiles(context),
    userScripts(context),
    customFiles(context),
  );
  const remove = config.software.remove;
  const community = lines(
    backend.community?.(resolution.packages.filter(({ source }) => source !== 'repo')),
    flatpaks(resolution),
  );
  const immutable = config.base.model === 'immutable';
  const updates = automaticUpdates(context);
  const libraries = supportFiles(context, backend.adapter, resolution.estimate.installed);

  const stages: Stage[] = [
    {
      id: 'bootstrap',
      title: `Fetching the ${distro.name} base`,
      tree: 'root',
      weight: 8,
      network: true,
      files: [],
      script: backend.bootstrap(context),
    },
    {
      id: 'repositories',
      title: 'Setting up software sources',
      tree: 'root',
      weight: 2,
      network: true,
      files: [...repositories.files, file('/usr/lib/distrosmith/distro.sh', backend.adapter)],
      script: repositories.script,
    },
    {
      id: 'base',
      title: 'Installing the kernel and base system',
      tree: 'root',
      weight: 16,
      network: true,
      files: [],
      script: install([
        ...new Set([
          ...backend.basePackages(context),
          ...updates.packages,
          ...nativePackages(resolution, 'base'),
        ]),
      ]),
    },
    ...userStage(context, 'after-base', 'Running your scripts after the base system'),
    ...(hasDesktop(context)
      ? [
          {
            id: 'desktop',
            title: `Installing ${primary.name}`,
            tree: 'root' as const,
            weight: 20,
            network: true,
            files: [],
            script: install(nativePackages(resolution, 'desktop')),
          },
        ]
      : []),
    {
      id: 'apps',
      title: 'Installing applications',
      tree: 'root',
      weight: 10,
      network: true,
      files: [],
      script: install(nativePackages(resolution, 'apps')),
    },
    ...(community
      ? [
          {
            id: 'community',
            title: 'Adding community packages',
            tree: 'root' as const,
            weight: 12,
            network: true,
            files: [],
            script: community,
          },
        ]
      : []),
    ...(remove.length
      ? [
          {
            id: 'remove',
            title: 'Taking out unwanted packages',
            tree: 'root' as const,
            weight: 1,
            files: [],
            script: `adapter "package_remove ${remove.map(quote).join(' ')}"`,
          },
        ]
      : []),
    ...userStage(context, 'after-packages', 'Running your scripts after the packages'),
    {
      id: 'theme',
      title: 'Applying the look',
      tree: 'root',
      weight: 4,
      files: theme.files,
      script: themeCaches(config),
    },
    {
      id: 'settings',
      title: 'Applying settings',
      tree: 'root',
      weight: 2,
      files: [...libraries, backend.keepName, ...snapshotFiles(context), ...updates.files, ...configured],
      script: lines(
        `in_root ${KEEP_NAME}`,
        loadShellStart(context),
        `ln -sf /usr/share/zoneinfo/${config.identity.timezone} "$ROOT/etc/localtime"; echo ${config.identity.timezone} > "$ROOT/etc/timezone"`,
        `root_bash ${quote(enableServices(context, resolution, [...(backend.services ?? []), ...updates.services]))}`,
        hasDesktop(context) && !isOpenRc(context) && 'in_root systemctl set-default graphical.target',
        backend.finish?.(context),
      ),
    },
    ...userStage(context, 'before-image', 'Running your final scripts'),
    {
      id: 'live',
      title: 'Preparing the live system and installer',
      tree: 'root',
      weight: 9,
      network: true,
      files: [
        ...installerFiles(context),
        ...backend.liveFiles(context),
        ...liveFiles(context, theme, configured),
      ],
      script: lines(
        install(backend.livePackages),
        'progress 30 "Creating the live user"',
        `root_bash ${quote(lines(createLiveUser(context), cosmicAutologin(context)))}`,
        immutable && relocateDatabase,
        'progress 45 "Building the startup image"',
        'adapter live_initramfs',
        tidy(context),
        backend.cleanup,
        MARK_CURRENT,
      ),
    },
    ...imageStages(context, layout, theme.active.fonts.ui),
  ];

  return {
    name: config.identity.id,
    title: `${config.identity.name} ${config.identity.version}`,
    fileName: imageFileName(config),
    volume: label,
    config,
    stages: stages.filter(({ script, files }) => script || files.length),
    toolchain: backend.toolchain(context),
    packageCache: backend.packageCache,
    imports: importTargets(config, INSTALL_PATHS),
    importStage: 'theme',
  };
}

export function createPlan(config: DistroConfig, resolution: Resolution = resolve(config)): BuildPlan {
  if (config.base.image) return remasterPlan(config, resolution);
  return config.base.distro === 'nixos'
    ? nixosPlan(config, resolution, ISO_SHELL['test-agent'])
    : packagePlan(config, resolution);
}
