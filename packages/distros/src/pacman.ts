import { file, ini, quote, script, type OsFile } from '@distrosmith/core';
import type { Context, PackageRequest } from '@distrosmith/engine';
import { KEEP_NAME } from '@distrosmith/iso';
import { grubDefaults } from './apt.ts';
import { SHARED_TOOLS, graphicalInstaller, storeKey, words, type Backend } from './backend.ts';
import { SHELL } from './shell.generated.ts';

const currentMirror = ({ config: { base } }: Context): string =>
  base.mirror || 'https://geo.mirror.pkgbuild.com/$repo/os/$arch';

function mirror(context: Context): string {
  const { base } = context.config;
  if (base.snapshot)
    return `https://archive.archlinux.org/repos/${base.snapshot.replaceAll('-', '/')}/$repo/os/$arch`;
  return currentMirror(context);
}

const pacmanConfig = (context: Context): string => `[options]
HoldPkg = pacman glibc
Architecture = auto
ParallelDownloads = 8
DownloadUser = root
SigLevel = Required DatabaseOptional
LocalFileSigLevel = Optional

${['core', 'extra', 'multilib'].map((name) => `[${name}]\nInclude = /etc/pacman.d/mirrorlist`).join('\n\n')}
${context.config.software.repos.map(({ name, url, key }) => `\n[${name}]\n${key ? '' : 'SigLevel = Optional TrustAll\n'}Server = ${url}\n`).join('')}`;

const hooks = (live: boolean, splash: boolean): string => {
  const names = [
    'base',
    'udev',
    splash && 'plymouth',
    ...(live ? ['archiso', 'archiso_loop_mnt'] : []),
    'microcode',
    'modconf',
    'kms',
    'keyboard',
    'keymap',
    'consolefont',
    'block',
    'filesystems',
    !live && 'fsck',
  ];
  return `HOOKS=(${names.filter(Boolean).join(' ')})`;
};

const mkinitcpio = ({ config }: Context, live: boolean): OsFile =>
  file(
    `/etc/mkinitcpio.conf.d/${live ? 'zz-live' : 'system'}.conf`,
    `${hooks(live, config.look.splash.style !== 'none')}\nCOMPRESSION="zstd"\n`,
  );

const community = (requests: PackageRequest[]): string => {
  const names = requests.filter(({ source }) => source === 'aur').map(({ name }) => quote(name));
  if (!names.length) return '';
  return `adapter "package_install base-devel git"
root_sh 'id aurbuild >/dev/null 2>&1 || useradd -m aurbuild; printf "Defaults:aurbuild !env_reset\\naurbuild ALL=(ALL) NOPASSWD: ALL\\n" > /etc/sudoers.d/aurbuild'
cat > "$ROOT/home/aurbuild/build" <<'END_OF_BUILDER'
${SHELL['aur-build']}END_OF_BUILDER
chmod 755 "$ROOT/home/aurbuild/build"
in_root runuser -u aurbuild -- /home/aurbuild/build ${names.join(' ')}
root_sh 'userdel -r aurbuild 2>/dev/null; rm -f /etc/sudoers.d/aurbuild'`;
};

export const pacman: Backend = {
  packageCache: '/var/cache/pacman/pkg',
  adapter: SHELL.pacman,
  toolchain: (context) => ({
    image: 'docker.io/library/archlinux:latest',
    setup: `echo ${quote(`Server = ${currentMirror(context)}`)} > /etc/pacman.d/mirrorlist && pacman -Syu --noconfirm --needed arch-install-scripts squashfs-tools libisoburn mtools dosfstools grub curl fontconfig`,
    commands: ['pacstrap', 'mksquashfs', 'grub-mkrescue', 'xorriso', 'mformat', 'curl', 'pivot_root'],
  }),
  live: (label) => ({
    squashfs: 'arch/x86_64/airootfs.sfs',
    parameters: `archisobasedir=arch archisodevice=/dev/disk/by-label/${label} copytoram=n`,
  }),
  bootstrap: (context) => `mkdir -p "$CACHE/packages" "$WORK/pacman"
cat > "$WORK/pacman/mirrorlist" <<'END'
Server = ${mirror(context)}
END
cat > "$WORK/pacman/pacman.conf" <<'END'
${pacmanConfig(context)}END
sed -i "s|/etc/pacman.d/mirrorlist|$WORK/pacman/mirrorlist|; s|^\\[options\\]|&\\nCacheDir = $CACHE/packages|" "$WORK/pacman/pacman.conf"
retry pacstrap -C "$WORK/pacman/pacman.conf" -G -M "$ROOT" base sudo curl
in_root pacman-key --init; in_root pacman-key --populate archlinux
cp "$WORK/pacman/mirrorlist" "$ROOT/etc/pacman.d/mirrorlist"`,
  repositories: (context) => ({
    files: [
      file('/etc/pacman.conf', pacmanConfig(context)),
      file('/etc/default/grub', grubDefaults(context)),
      mkinitcpio(context, false),
    ],
    script: [
      ...context.config.software.repos
        .filter(({ key }) => key)
        .flatMap(({ key }) => [
          storeKey(key, '/tmp-key'),
          'in_root sh -c "pacman-key --add /tmp-key && pacman-key --lsign-key \\$(gpg --show-keys --with-colons /tmp-key | awk -F: \'\\$1==\\"fpr\\"{print \\$10; exit}\')"',
          'rm -f "${ROOT:?}/tmp-key"',
        ]),
      'retry adapter package_refresh',
    ].join('\n'),
  }),
  keepName: file(
    '/usr/share/libalpm/hooks/zz-distrosmith.hook',
    ini({
      Trigger: { Operation: 'Upgrade', Type: 'Package', Target: 'filesystem' },
      Action: { Description: 'Keeping the name of this system...', When: 'PostTransaction', Exec: KEEP_NAME },
    }),
  ),
  basePackages: (context) =>
    words(
      'mkinitcpio less bash-completion xdg-user-dirs fontconfig grub efibootmgr os-prober gptfdisk polkit',
      SHARED_TOOLS,
      graphicalInstaller(context),
    ),
  livePackages: ['mkinitcpio-archiso', 'mkinitcpio-nfs-utils', 'nbd', 'pv'],
  liveFiles: (context) => [
    mkinitcpio(context, true),
    script('/usr/share/distrosmith/first-boot.d/10-package-keys', SHELL['package-keys']),
  ],
  community,
  services: ['systemd-resolved', 'systemd-timesyncd'],
  finish: () => `in_root locale-gen
for preset in "$ROOT"/etc/mkinitcpio.d/*.preset; do sed -i "s/^PRESETS=.*/PRESETS=('default')/" "$preset"; done
rm -f "\${ROOT:?}"/boot/initramfs-*-fallback.img`,
  cleanup:
    'rm -rf "${ROOT:?}"/var/lib/pacman/sync/* "${ROOT:?}"/var/cache/pacman/pkg/* "${ROOT:?}"/etc/pacman.d/gnupg/S.* "${ROOT:?}"/etc/pacman.d/gnupg/private-keys-v1.d "${ROOT:?}"/etc/pacman.d/gnupg/openpgp-revocs.d',
};
