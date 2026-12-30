# Ubuntu and Linux Mint.
# shellcheck shell=sh
export DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true
APT_OPTIONS='-y --no-install-recommends -o Dpkg::Options::=--force-confold -o APT::Color=0 -o Dpkg::Use-Pty=0 -o Acquire::Retries=3'

package_refresh() { apt-get update -q -o APT::Update::Error-Mode=any; }
# shellcheck disable=SC2086
package_install() { apt-get install $APT_OPTIONS "$@"; }
# shellcheck disable=SC2086
package_remove() { apt-get purge $APT_OPTIONS "$@" && apt-get autoremove $APT_OPTIONS; }
# shellcheck disable=SC2086
package_upgrade() { package_refresh && apt-get dist-upgrade $APT_OPTIONS; }
package_add() { package_refresh && package_install "$@"; }
package_list() { dpkg-query -W -f '${Package} ${Version} ${Architecture}\n'; }
package_database=/var/lib/dpkg

rebuild_initramfs() { update-initramfs -u -k all 2>/dev/null || update-initramfs -c -k all; }
live_initramfs() { rebuild_initramfs; }
# Removing live-boot would rebuild the startup image, and the installer does that itself right after.
# shellcheck disable=SC2086
prepare_installed() {
  local switch=/etc/initramfs-tools/update-initramfs.conf
  echo 'update_initramfs=no' > $switch
  apt-get purge $APT_OPTIONS live-boot live-boot-initramfs-tools
  echo 'update_initramfs=yes' > $switch
}

grub_install_command() { echo grub-install; }
write_grub_config() { update-grub; }
crypt_parameters() { echo "root=/dev/mapper/system"; }
install_systemd_boot() {
  bootctl --esp-path=/boot/efi install
  mkdir -p /etc/kernel; echo "$2" > /etc/kernel/cmdline
  for kernel in /boot/vmlinuz-*; do version=${kernel#/boot/vmlinuz-}; kernel-install add "$version" "$kernel" "/boot/initrd.img-$version"; done
}
