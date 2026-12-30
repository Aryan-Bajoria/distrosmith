import { file, ini, quote, slug } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { KEEP_NAME } from '@distrosmith/iso';
import { grubDefaults } from './apt.ts';
import {
  SHARED_TOOLS,
  extraCertificate,
  fromSource,
  graphicalInstaller,
  originsOf,
  words,
  type Backend,
} from './backend.ts';
import { SHELL } from './shell.generated.ts';

const TREES = {
  fedora: 'releases/$releasever/Everything/$basearch/os/',
  updates: 'updates/$releasever/Everything/$basearch/',
};
const METALINKS = { fedora: 'fedora-$releasever', updates: 'updates-released-f$releasever' };

const sourceOf = ({ config: { base } }: Context, id: keyof typeof TREES): Record<string, string> =>
  base.mirror
    ? { baseurl: `${base.mirror}/${TREES[id]}` }
    : { metalink: `https://mirrors.fedoraproject.org/metalink?repo=${METALINKS[id]}&arch=$basearch` };

const bootstrapRepositories = (context: Context): string => {
  const key = { gpgcheck: 1, gpgkey: `file://KEYS/RPM-GPG-KEY-fedora-${context.release.version}-$basearch` };
  return ini({
    fedora: { name: 'Fedora', enabled: 1, ...sourceOf(context, 'fedora'), ...key },
    updates: { name: 'Fedora updates', enabled: 1, ...sourceOf(context, 'updates'), ...key },
  });
};

const RPM_FUSION = 'https://download1.rpmfusion.org';

/** RPM Fusion's own server, for people who chose a mirror because others are out of reach. */
const fusionMirrors = (kind: string): Array<[string, Record<string, string>]> => {
  const base = `${RPM_FUSION}/${kind}/fedora`;
  return [
    [`rpmfusion-${kind}`, { baseurl: `${base}/releases/$releasever/Everything/$basearch/os/`, metalink: '' }],
    [`rpmfusion-${kind}-updates`, { baseurl: `${base}/updates/$releasever/$basearch/`, metalink: '' }],
  ];
};

/** Points Fedora's own repositories at the chosen mirror; the codec repository exists only at Cisco. */
const MIRROR_FILE = '/etc/dnf/repos.override.d/50-mirror.repo';
const mirrorOverride = (context: Context): string =>
  ini({
    ...Object.fromEntries(
      (['fedora', 'updates'] as const).map((id) => [id, { ...sourceOf(context, id), metalink: '' }]),
    ),
    'fedora-cisco-openh264': { skip_if_unavailable: 1 },
    ...Object.fromEntries(['free', 'nonfree'].flatMap(fusionMirrors)),
  });

const fusion = (kind: string) =>
  `${RPM_FUSION}/${kind}/fedora/rpmfusion-${kind}-release-$(. "$ROOT/etc/os-release"; echo "$VERSION_ID").noarch.rpm`;

export const dnf: Backend = {
  packageCache: '/var/cache/libdnf5',
  adapter: SHELL.dnf,
  toolchain: (context) => ({
    image: `docker.io/library/fedora:${context.release.version}`,
    setup: `${context.config.base.mirror ? `mkdir -p /etc/dnf/repos.override.d && printf %b ${quote(mirrorOverride(context).replaceAll('\n', '\\n'))} > ${MIRROR_FILE} && ` : ''}dnf -y install squashfs-tools xorriso mtools dosfstools grub2-tools-extra grub2-tools ${context.config.base.arch === 'x86_64' ? 'grub2-pc-modules grub2-efi-x64-modules' : 'grub2-efi-aa64-modules'} curl fontconfig util-linux policycoreutils fedora-gpg-keys`,
    commands: ['dnf', 'mksquashfs', 'grub2-mkrescue', 'xorriso', 'mformat', 'curl', 'pivot_root'],
  }),
  live: (label) => ({
    squashfs: 'LiveOS/squashfs.img',
    parameters: `root=live:CDLABEL=${label} rd.live.image rd.live.overlay.overlayfs=1 rd.live.dir=LiveOS enforcing=0`,
  }),
  bootstrap: (context) => `mkdir -p "$WORK/repos" "$CACHE/packages"
cat > "$WORK/repos/fedora.repo" <<'END'
${bootstrapRepositories(context)}END
# Fedora 45 moved the signing keys out of /etc.
for keys in /usr/share/pki/rpm-gpg /etc/pki/rpm-gpg; do [ ! -e "$keys/RPM-GPG-KEY-fedora-${context.release.version}-primary" ] || break; done
sed -i "s|KEYS|$keys|" "$WORK/repos/fedora.repo"
${extraCertificate}
retry dnf -y --installroot="$ROOT" --use-host-config --releasever=${context.release.version} --setopt=reposdir="$WORK/repos" --setopt=cachedir="$CACHE/packages" --setopt=keepcache=1 --setopt=install_weak_deps=False \\
  install fedora-release-common fedora-release-identity-basic fedora-repos fedora-gpg-keys bash coreutils dnf5 systemd glibc-langpack-en`,
  repositories: (context, resolution) => ({
    files: [
      ...(context.config.base.mirror ? [file(MIRROR_FILE, mirrorOverride(context))] : []),
      file(
        '/etc/dnf/dnf.conf',
        ini({ main: { install_weak_deps: 'False', keepcache: 1, max_parallel_downloads: 8 } }),
      ),
      ...context.config.software.repos.map(({ name, url, key }) =>
        file(
          `/etc/yum.repos.d/${slug(name)}.repo`,
          ini({
            [slug(name)]: {
              name,
              baseurl: url,
              enabled: 1,
              gpgcheck: key ? 1 : 0,
              ...(key ? { gpgkey: key } : {}),
            },
          }),
        ),
      ),
      ...originsOf(resolution, 'copr').map((origin) =>
        file(
          `/etc/yum.repos.d/copr-${slug(origin)}.repo`,
          ini({
            [`copr-${slug(origin)}`]: {
              name: `COPR ${origin}`,
              baseurl: `https://download.copr.fedorainfracloud.org/results/${origin}/fedora-$releasever-$basearch/`,
              gpgcheck: 1,
              gpgkey: `https://download.copr.fedorainfracloud.org/results/${origin}/pubkey.gpg`,
              enabled: 1,
            },
          }),
        ),
      ),
      file('/etc/default/grub', `${grubDefaults(context)}GRUB_ENABLE_BLSCFG=false\n`),
      file('/etc/dracut.conf.d/live.conf', 'hostonly="no"\ncompress="zstd"\n'),
      file('/etc/kernel/install.conf', 'layout=other\ninitrd_generator=none\n'),
      file(
        '/etc/selinux/config',
        `SELINUX=${context.config.system.security === 'none' || context.config.base.model === 'immutable' ? 'permissive' : 'enforcing'}\nSELINUXTYPE=targeted\n`,
      ),
    ],
    script: [
      ...(context.config.software.codecs || fromSource(resolution, 'rpmfusion-nonfree').length
        ? [`in_root dnf -y install "${fusion('free')}" "${fusion('nonfree')}"`]
        : []),
      'retry adapter package_refresh',
    ].join('\n'),
  }),
  keepName: file(
    '/etc/dnf/libdnf5-plugins/actions.d/distrosmith.actions',
    `post_transaction::::${KEEP_NAME}\n`,
  ),
  basePackages: (context) =>
    words(
      'libdnf5-plugin-actions systemd-pam systemd-udev systemd-resolved sudo dracut dracut-config-generic less iproute iputils bash-completion kbd xdg-user-dirs fontconfig polkit gdisk util-linux passwd shadow-utils grub2-tools grub2-tools-extra os-prober selinux-policy-targeted policycoreutils kernel-modules-extra',
      SHARED_TOOLS,
      graphicalInstaller(context),
    ),
  livePackages: ['dracut-live'],
  liveFiles: () => [],
  services: ['systemd-resolved', 'systemd-timesyncd'],
  finish: () => 'rm -f "${ROOT:?}/etc/kernel/install.conf"',
  cleanup: `if [ -x "$ROOT/usr/sbin/setfiles" ]; then adapter label_files || note "Labels will be written at the first start"; fi
rm -rf "\${ROOT:?}"/var/lib/dnf/repos "\${ROOT:?}"/var/cache/libdnf5/* "\${ROOT:?}"/var/log/dnf*`,
};
