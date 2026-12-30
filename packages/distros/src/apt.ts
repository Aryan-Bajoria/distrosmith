import { debianArchive } from '@distrosmith/catalog';
import { file, quote, slug, type OsFile } from '@distrosmith/core';
import { systemThemeName } from '@distrosmith/theme';
import { isOpenRc, type Context, type Resolution } from '@distrosmith/engine';
import { KEEP_NAME } from '@distrosmith/iso';
import {
  SHARED_TOOLS,
  fromSource,
  graphicalInstaller,
  originsOf,
  storeKey,
  words,
  type Backend,
} from './backend.ts';
import { SHELL } from './shell.generated.ts';

const COMPONENTS = 'main restricted universe multiverse';
const KEYRING = '/usr/share/keyrings/ubuntu-archive-keyring.gpg';
/** Kept apart from the file Mint's own package installs, which is in a format apt does not read. */
const MINT_KEYRING = '/etc/apt/keyrings/linuxmint.gpg';
const MOZILLA_KEYRING = '/etc/apt/keyrings/mozilla.asc';
const MINT_FINGERPRINT = '302F0738F465C1535761F965A6616109451BBBF2';

const suiteOf = ({ release }: Context): string => release.parent ?? release.suite ?? release.codename!;
const architecture = ({ config }: Context): string => debianArchive(config.base.arch).architecture;
/** GRUB for the firmware this processor has: ARM computers have no BIOS. */
const grubFiles = ({ config }: Context): string =>
  config.base.arch === 'aarch64' ? 'grub-efi-arm64-bin' : 'grub-pc-bin grub-efi-amd64-bin';

function archive(context: Context): string {
  const { base } = context.config;
  if (base.snapshot) return `http://snapshot.ubuntu.com/ubuntu/${base.snapshot.replaceAll('-', '')}T000000Z`;
  if (base.mirror && context.distro.id === 'ubuntu') return base.mirror;
  return debianArchive(base.arch).url;
}

const source = (types: Record<string, string>): string =>
  Object.entries(types)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n') + '\n';

function sourceFiles(context: Context, resolution: Resolution): OsFile[] {
  const suite = suiteOf(context);
  const { config, release } = context;
  const wantsMozilla = fromSource(resolution, 'mozilla').length > 0;
  const mint = context.distro.id === 'mint';
  return [
    file('/etc/apt/sources.list', ''),
    file(
      '/etc/apt/sources.list.d/ubuntu.sources',
      source({
        Types: 'deb',
        URIs: archive(context),
        Suites: `${suite} ${suite}-updates ${suite}-security`,
        Components: COMPONENTS,
        'Signed-By': KEYRING,
      }),
    ),
    ...(mint
      ? [
          file(
            '/etc/apt/sources.list.d/mint.sources',
            source({
              Types: 'deb',
              URIs: mintArchive(context),
              Suites: release.suite!,
              Components: 'main upstream import backport',
              'Signed-By': MINT_KEYRING,
            }),
          ),
          file(
            '/etc/apt/preferences.d/mint',
            `Package: *\nPin: origin ${new URL(mintArchive(context)).hostname}\nPin-Priority: 700\n`,
          ),
        ]
      : []),
    ...(wantsMozilla
      ? [
          file(
            '/etc/apt/sources.list.d/mozilla.sources',
            source({
              Types: 'deb',
              URIs: 'https://packages.mozilla.org/apt',
              Suites: 'mozilla',
              Components: 'main',
              'Signed-By': MOZILLA_KEYRING,
            }),
          ),
          file(
            '/etc/apt/preferences.d/mozilla',
            'Package: *\nPin: origin packages.mozilla.org\nPin-Priority: 1000\n',
          ),
        ]
      : []),
    ...config.software.repos.map(({ name, url, key }) =>
      file(
        `/etc/apt/sources.list.d/${slug(name)}.list`,
        `deb ${key ? `[signed-by=/etc/apt/keyrings/${slug(name)}.asc] ` : ''}${url}\n`,
      ),
    ),
    file('/etc/apt/preferences.d/no-snap', 'Package: snapd\nPin: release a=*\nPin-Priority: -10\n'),
    file('/etc/apt/apt.conf.d/90-distro', 'APT::Install-Recommends "false";\nAcquire::Languages "none";\n'),
    // Rebuilding the initramfs once at the end saves several minutes.
    file('/etc/initramfs-tools/update-initramfs.conf', 'update_initramfs=no\n'),
    file('/etc/default/grub', grubDefaults(context)),
  ];
}

/** Shared by every distribution that boots an installed system with GRUB. */
export function grubDefaults({ config }: Context): string {
  const { look, identity, system } = config;
  const themed = look.bootMenu.layout !== 'text';
  return `GRUB_DEFAULT=0
GRUB_TIMEOUT=${look.bootMenu.timeout}
GRUB_TIMEOUT_STYLE=menu
GRUB_DISTRIBUTOR=${quote(identity.name)}
GRUB_CMDLINE_LINUX=""
GRUB_CMDLINE_LINUX_DEFAULT="${system.kernelParams.join(' ')}"
GRUB_DISABLE_OS_PROBER=false
${themed ? `GRUB_THEME=/usr/share/grub/themes/${systemThemeName(config.look, 'grub')}/theme.txt\nGRUB_GFXMODE=auto\n` : 'GRUB_TERMINAL=console\n'}`;
}

const mintArchive = ({ config }: Context): string => config.base.mirror || 'http://packages.linuxmint.com';

const mintKey = (context: Context): string => `keyring=$(mktemp -d "$WORK/mint.XXXX")
retry curl -fsSL ${mintArchive(context)}/pool/main/l/linuxmint-keyring/linuxmint-keyring_2022.06.21_all.deb -o "$keyring/keyring.deb"
dpkg-deb -x "$keyring/keyring.deb" "$keyring/content"
key="$keyring/content/etc/apt/trusted.gpg.d/linuxmint-keyring.gpg"
gpg --show-keys --with-colons "$key" | grep -q ${MINT_FINGERPRINT} || fail "Linux Mint's signing key is not the expected one"
cp "$key" "$ROOT${MINT_KEYRING}"`;

export const apt: Backend = {
  packageCache: '/var/cache/apt/archives',
  adapter: SHELL.apt,
  toolchain: (context) => ({
    image: 'docker.io/library/ubuntu:26.04',
    setup: `apt-get update && apt-get install -y --no-install-recommends mmdebstrap ubuntu-keyring squashfs-tools xorriso mtools dosfstools grub-common ${grubFiles(context)} curl ca-certificates gpg zstd fontconfig util-linux-extra`,
    commands: [
      'mmdebstrap',
      'mksquashfs',
      'grub-mkrescue',
      'xorriso',
      'mformat',
      'gpg',
      'curl',
      'pivot_root',
    ],
  }),
  live: () => ({ squashfs: 'live/filesystem.squashfs', parameters: 'boot=live components=none noeject' }),
  bootstrap: (context) => `mkdir -p "$CACHE/bootstrap"
mmdebstrap --variant=minbase --architectures=${architecture(context)} --include=apt,ca-certificates,curl,gpgv,mount,ubuntu-keyring --components=${COMPONENTS.replaceAll(' ', ',')} \\
  --aptopt='Acquire::Retries "3"' --skip=cleanup/apt/lists --skip=check/empty \\
  --setup-hook='mkdir -p "$1/var/cache/apt/archives" && cp -a "'"$CACHE"'"/bootstrap/. "$1/var/cache/apt/archives/"' \\
  --customize-hook='cp -a "$1"/var/cache/apt/archives/*.deb "'"$CACHE"'"/bootstrap/ 2>/dev/null || true' \\
  ${suiteOf(context)} "$ROOT" ${quote(archive(context))} 2>&1`,
  repositories: (context, resolution) => {
    const keys = [
      ...(context.distro.id === 'mint' ? [mintKey(context)] : []),
      ...(fromSource(resolution, 'mozilla').length
        ? [`retry ${storeKey('https://packages.mozilla.org/apt/repo-signing-key.gpg', MOZILLA_KEYRING)}`]
        : []),
      ...context.config.software.repos
        .filter(({ key }) => key)
        .map(({ name, key }) => storeKey(key, `/etc/apt/keyrings/${slug(name)}.asc`)),
    ];
    const ppas = originsOf(resolution, 'ppa').map((origin) => `in_root add-apt-repository -y ppa:${origin}`);
    return {
      files: sourceFiles(context, resolution),
      script: [
        'mkdir -p "$ROOT/etc/apt/keyrings"',
        ...keys,
        'retry adapter package_refresh',
        ...(ppas.length ? ['adapter "package_install software-properties-common"', ...ppas] : []),
        ...(context.distro.id === 'mint' ? ['adapter package_upgrade'] : []),
      ].join('\n'),
    };
  },
  keepName: file('/etc/apt/apt.conf.d/90distrosmith', `DPkg::Post-Invoke { "${KEEP_NAME}"; };\n`),
  basePackages: (context) =>
    words(
      'systemd-sysv systemd-resolved systemd-timesyncd libpam-systemd dbus-user-session polkitd sudo locales tzdata kmod udev initramfs-tools zstd fdisk gdisk less iproute2 iputils-ping bash-completion',
      `console-setup keyboard-configuration xdg-user-dirs fontconfig grub2-common ${grubFiles(context)} efibootmgr os-prober`,
      SHARED_TOOLS,
      graphicalInstaller(context),
    ),
  livePackages: ['live-boot', 'live-boot-initramfs-tools'],
  liveFiles: () => [],
  services: ['systemd-resolved', 'systemd-timesyncd'],
  finish: (context) => {
    const splash = `/usr/share/plymouth/themes/${systemThemeName(context.config.look, 'plymouth')}`;
    return `rm -f "\${ROOT:?}/etc/initramfs-tools/update-initramfs.conf"
root_sh 'locale-gen; dpkg-reconfigure -f noninteractive keyboard-configuration 2>/dev/null || true'
for theme in "$ROOT${splash}"/*.plymouth; do
  in_root update-alternatives --install /usr/share/plymouth/themes/default.plymouth default.plymouth "\${theme#"$ROOT"}" 200
done
${isOpenRc(context) || context.config.system.network !== 'networkmanager' ? '' : `mkdir -p "$ROOT/etc/netplan"; printf 'network:\\n  version: 2\\n  renderer: NetworkManager\\n' > "$ROOT/etc/netplan/01-network-manager-all.yaml"; chmod 600 "$ROOT/etc/netplan/01-network-manager-all.yaml"`}`;
  },
  cleanup:
    'rm -rf "${ROOT:?}"/var/lib/apt/lists/* "${ROOT:?}"/var/cache/apt/*.bin "${ROOT:?}"/var/cache/debconf/*-old "${ROOT:?}"/var/lib/dpkg/*-old',
};
