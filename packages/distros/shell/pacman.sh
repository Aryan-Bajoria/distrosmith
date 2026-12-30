# Arch Linux.
# shellcheck shell=sh
package_refresh() { pacman -Sy --noconfirm --noprogressbar; }
package_install() { pacman -S --needed --noconfirm --noprogressbar "$@"; }
package_remove() { pacman -Rns --noconfirm --noprogressbar "$@"; }
package_upgrade() { pacman -Syu --noconfirm --noprogressbar; }
# Arch does not support new packages on top of an older system, so both move together.
package_add() { pacman -Syu --needed --noconfirm --noprogressbar "$@"; }
package_list() { pacman -Q; }
package_database=/var/lib/pacman

rebuild_initramfs() { mkinitcpio -P; }
live_initramfs() { mkinitcpio -P; }
prepare_installed() {
  rm -f /etc/mkinitcpio.conf.d/zz-live.conf
  if [ "$1" = encrypted ]; then sed -i 's/\bfilesystems\b/encrypt filesystems/' /etc/mkinitcpio.conf.d/system.conf; fi
  # The startup image is rebuilt right after this, so the package's own rebuild is left out.
  hooks=$(mktemp -d); ln -s /dev/null "$hooks/90-mkinitcpio-install.hook"
  pacman -Rns --noconfirm --hookdir "$hooks" mkinitcpio-archiso || true
}

grub_install_command() { echo grub-install; }
write_grub_config() { grub-mkconfig -o /boot/grub/grub.cfg; }
crypt_parameters() { echo "cryptdevice=UUID=$1:system root=/dev/mapper/system"; }

kernel_entries() { for kernel in /boot/vmlinuz-*; do echo "${kernel#/boot/vmlinuz-}"; done; }
install_systemd_boot() {
  bootctl --esp-path=/boot install
  printf 'timeout 4\n' > /boot/loader/loader.conf
  for name in $(kernel_entries); do
    printf 'title %s (%s)\nlinux /vmlinuz-%s\ninitrd /initramfs-%s.img\noptions %s\n' "$(. /etc/os-release; echo "$PRETTY_NAME")" "$name" "$name" "$name" "$2" > "/boot/loader/entries/$name.conf"
  done
}
install_limine() {
  mkdir -p /boot/EFI/BOOT /boot/limine
  cp /usr/share/limine/BOOTX64.EFI /boot/EFI/BOOT/
  cp /usr/share/limine/limine-bios.sys /boot/limine/
  limine bios-install "$1"
  {
    cat /usr/share/distrosmith/limine.conf
    for name in $(kernel_entries); do printf '\n/%s (%s)\n  protocol: linux\n  path: boot():/vmlinuz-%s\n  cmdline: %s\n  module_path: boot():/initramfs-%s.img\n' "$(. /etc/os-release; echo "$PRETTY_NAME")" "$name" "$name" "$2" "$name"; done
  } > /boot/limine/limine.conf
}
