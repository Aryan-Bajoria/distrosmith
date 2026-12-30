import { file, quote, script } from '@distrosmith/core';
import { hasDesktop, type Context } from '@distrosmith/engine';
import { ISO_SHELL, KEEP_NAME } from '@distrosmith/iso';
import { grubDefaults } from './apt.ts';
import {
  SHARED_TOOLS,
  extraCertificate,
  graphicalInstaller,
  storeKey,
  words,
  type Backend,
} from './backend.ts';
import { SHELL } from './shell.generated.ts';

/** GRUB for the firmware this processor has: ARM computers have no BIOS. */
const grubPackages = ({ config }: Context): string =>
  config.base.arch === 'x86_64' ? 'grub grub-bios grub-efi' : 'grub grub-efi';

const officialRepositories = ({ config, release }: Context): string[] =>
  ['main', 'community'].map(
    (name) => `${config.base.mirror || 'https://dl-cdn.alpinelinux.org/alpine'}/v${release.version}/${name}`,
  );

function repositories(context: Context): string {
  return (
    [...officialRepositories(context), ...context.config.software.repos.map(({ url }) => url)].join('\n') +
    '\n'
  );
}

export const apk: Backend = {
  packageCache: '/etc/apk/cache',
  adapter: SHELL.apk,
  toolchain: (context) => ({
    image: `docker.io/library/alpine:${context.release.version}`,
    setup: `printf '%s\\n' ${officialRepositories(context).map(quote).join(' ')} > /etc/apk/repositories && apk add bash coreutils util-linux tar findutils grep sed gawk squashfs-tools xorriso mtools dosfstools ${grubPackages(context)} curl fontconfig`,
    commands: ['apk', 'mksquashfs', 'grub-mkrescue', 'xorriso', 'mformat'],
  }),
  live: (label) => ({ squashfs: 'live/filesystem.squashfs', parameters: `live.label=${label}` }),
  bootstrap: (context) => `mkdir -p "$ROOT/etc/apk" "$CACHE/packages"
cp -r /etc/apk/keys "$ROOT/etc/apk/"
printf '%s' '${repositories(context)}' > "$ROOT/etc/apk/repositories"
${extraCertificate}
retry apk --root "$ROOT" --initdb --arch ${context.config.base.arch} --cache-dir "$CACHE/packages" --update-cache add alpine-base bash ca-certificates`,
  repositories: (context) => ({
    files: [
      file('/etc/apk/repositories', repositories(context)),
      file('/etc/update-grub.conf', 'disable_trigger=1\n'),
      file(
        '/etc/default/grub',
        `${grubDefaults(context)}GRUB_CMDLINE_LINUX="modules=sd-mod,usb-storage,ext4,btrfs"\n`,
      ),
    ],
    script: [
      ...context.config.software.repos
        .filter(({ key }) => key)
        .map(({ name, key }) => storeKey(key, `/etc/apk/keys/${name}.rsa.pub`)),
      'retry adapter package_refresh',
    ].join('\n'),
  }),
  keepName: script(
    '/etc/apk/commit_hooks.d/distrosmith',
    `#!/bin/sh\n[ "$1" != post-commit ] || ${KEEP_NAME}\n`,
  ),
  basePackages: (context) =>
    words(
      'bash coreutils util-linux findutils grep sed gawk tar shadow sudo tzdata musl-locales kbd-bkeymaps mkinitfs kmod eudev udev-init-scripts udev-init-scripts-openrc openrc dbus dbus-openrc elogind elogind-openrc polkit polkit-elogind polkit-openrc chrony chrony-openrc sfdisk lsblk blkid findmnt wipefs partx fontconfig xdg-user-dirs',
      `${grubPackages(context)} efibootmgr acpid openssh-client`,
      SHARED_TOOLS,
      graphicalInstaller(context),
      hasDesktop(context) ? 'gsettings-desktop-schemas' : '',
    ),
  livePackages: [],
  liveFiles: () => [script('/usr/lib/distrosmith/live-init.sh', ISO_SHELL['live-init'])],
  services: ['dbus', 'elogind', 'polkit', 'acpid', 'chronyd'],
  finish: () => `root_sh '. /etc/default/keyboard
map=/usr/share/bkeymaps/$XKBLAYOUT/$XKBLAYOUT\${XKBVARIANT:+-$XKBVARIANT}.bmap.gz
if [ -f "$map" ]; then install -D "$map" "/etc/keymap/\${map##*/}"; echo "KEYMAP=/etc/keymap/\${map##*/}" > /etc/conf.d/loadkmap; rc-update add loadkmap boot; fi
for service in devfs dmesg udev udev-trigger; do rc-update add $service sysinit; done
rc-update add udev-settle sysinit || true
for service in modules sysctl hostname bootmisc syslog hwclock localmount fsck root; do rc-update add $service boot; done
for service in mount-ro killprocs savecache; do rc-update add $service shutdown; done
rc-update add udev-postmount default || true' >/dev/null 2>&1 || true`,
  cleanup: 'rm -rf "${ROOT:?}"/var/cache/apk/* "${ROOT:?}"/etc/apk/cache/*',
};
