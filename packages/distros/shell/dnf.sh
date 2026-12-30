# Fedora.
# shellcheck shell=sh
DNF_OPTIONS='-y --setopt=install_weak_deps=False'
package_refresh() { dnf -y makecache; }
# Drivers that come as source would otherwise be compiled while the system starts, which a read-only system cannot do.
build_drivers() {
  command -v akmods >/dev/null || return 0
  mkdir -p /run/akmods
  for version in $(kernel_versions); do akmods --kernels "$version"; done
}
# shellcheck disable=SC2086
package_install() { dnf $DNF_OPTIONS install "$@" && build_drivers; }
# shellcheck disable=SC2086
package_remove() { dnf $DNF_OPTIONS remove "$@"; }
# shellcheck disable=SC2086
package_upgrade() { dnf $DNF_OPTIONS upgrade --refresh && build_drivers; }
package_add() { package_refresh && package_install "$@"; }
package_list() { rpm -qa --qf '%{NAME} %{VERSION}-%{RELEASE} %{ARCH}\n' | sort; }
package_database=

kernel_versions() { ls /lib/modules; }
rebuild_initramfs() { for version in $(kernel_versions); do dracut --force --no-hostonly --omit dmsquash-live --kver "$version" "/boot/initramfs-$version.img"; done; }
live_initramfs() {
  for version in $(kernel_versions); do
    [ -e "/boot/vmlinuz-$version" ] || cp "/lib/modules/$version/vmlinuz" "/boot/vmlinuz-$version"
    dracut --force --no-hostonly --add dmsquash-live --kver "$version" "/boot/initramfs-$version.img"
  done
}
prepare_installed() { rm -f /etc/dracut.conf.d/live.conf; }
label_files() {
  setfiles -F -e /proc -e /sys -e /dev -e /run -e /boot/efi -e /var/boot/efi /etc/selinux/targeted/contexts/files/file_contexts / 2>/dev/null
}
# Without this the first start would label every file and then restart by itself.
finish_installed() { label_files || touch /.autorelabel; }

grub_install_command() { echo grub2-install; }
write_grub_config() { grub2-mkconfig -o /boot/grub2/grub.cfg; }
crypt_parameters() { echo "rd.luks.name=$1=system root=/dev/mapper/system"; }
install_systemd_boot() {
  bootctl --esp-path=/boot/efi install
  mkdir -p /etc/kernel; echo "$2" > /etc/kernel/cmdline
  for version in $(kernel_versions); do kernel-install add "$version" "/lib/modules/$version/vmlinuz"; done
}
