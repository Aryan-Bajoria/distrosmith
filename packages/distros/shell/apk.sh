# Alpine Linux.
# shellcheck shell=sh
package_refresh() { apk update; }
package_install() { apk add "$@"; }
package_remove() { apk del "$@"; }
package_upgrade() { apk upgrade --available --update-cache; }
package_add() { package_refresh && package_install "$@"; }
package_list() { apk list --installed 2>/dev/null | sort; }
package_database=

kernel_versions() { ls /lib/modules; }
LIVE_FEATURES='ata base cdrom ext4 keymap kms mmc nvme raid scsi squashfs usb virtio'
rebuild_initramfs() { for version in $(kernel_versions); do mkinitfs -o "/boot/initramfs-${version##*-}" "$version"; done; }
live_initramfs() { for version in $(kernel_versions); do mkinitfs -F "$LIVE_FEATURES" -i /usr/lib/distrosmith/live-init.sh -o "/boot/initramfs-${version##*-}" "$version"; done; }
prepare_installed() {
  features='ata base btrfs cdrom ext4 keymap kms mmc nvme raid scsi usb virtio xfs f2fs'
  [ "$1" != encrypted ] || features="$features cryptsetup"
  echo "features=\"$features\"" > /etc/mkinitfs/mkinitfs.conf
}

grub_install_command() { echo grub-install; }
# Until now the menu could not be written, because the build has no disk to describe.
write_grub_config() { rm -f /etc/update-grub.conf; grub-mkconfig -o /boot/grub/grub.cfg; }
crypt_parameters() { echo "cryptroot=UUID=$1 cryptdm=system root=/dev/mapper/system"; }
install_limine() {
  mkdir -p /boot/EFI/BOOT /boot/limine
  cp /usr/share/limine/BOOTX64.EFI /boot/EFI/BOOT/
  cp /usr/share/limine/limine-bios.sys /boot/limine/
  limine bios-install "$1"
  {
    cat /usr/share/distrosmith/limine.conf
    for kernel in /boot/vmlinuz-*; do name=${kernel#/boot/vmlinuz-}; printf '\n/%s (%s)\n  protocol: linux\n  path: boot():/vmlinuz-%s\n  cmdline: %s\n  module_path: boot():/initramfs-%s\n' "$(. /etc/os-release; echo "$PRETTY_NAME")" "$name" "$name" "$2" "$name"; done
  } > /boot/limine/limine.conf
}
