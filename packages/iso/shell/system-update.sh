#!/bin/bash
# Changes a read-only system as a whole: every change goes into a copy of the running
# system, which becomes the default at the next start. The running system is not touched.
set -euo pipefail
. /usr/lib/distrosmith/common.sh
BOOT=/var/boot
POOL=/run/system-update/pool
NEXT=/run/system-update/next
KEEP=3

usage() {
  cat <<TEXT
system-update                    update everything
system-update install PACKAGE... add packages
system-update remove PACKAGE...  take packages out
system-update rollback [NUMBER]  start an earlier version next time
system-update status             list the versions on this computer
TEXT
}

running() { findmnt -no OPTIONS / | tr ',' '\n' | sed -n 's|^subvol=/*@root-||p'; }
versions() { ls "$POOL" | sed -n 's/^@root-//p' | sort -n; }
default_version() { sed -n 's/^set default="version-\([0-9]*\)"$/\1/p' "$BOOT/grub/grub.cfg"; }

only_one() { exec 9> /run/system-update.lock; flock -n 9 || { echo "Another change is still being prepared." >&2; exit 1; }; }

open_pool() {
  mkdir -p "$POOL" "$NEXT"
  mount -o subvolid=5 "$(findmnt -no SOURCE / | sed 's/\[.*//')" "$POOL"
  trap close_pool EXIT
}

# Gives a new version the settings of the running one. Later changes stay apart, so going back restores both.
open_settings() { # number
  local changes=$ETC_CHANGES/$1 current
  current=$(running)
  mkdir -p "$changes/work"
  cp -a "$ETC_CHANGES/$current/upper" "$changes/upper"
  for table in "$NEXT/etc/fstab" "$changes/upper/fstab"; do
    [ ! -f "$table" ] || sed -i "s|$ETC_CHANGES/$current/|$ETC_CHANGES/$1/|g" "$table"
  done
  mount -t overlay -o "$(etc_options "$1" "$NEXT")" overlay "$NEXT/etc"
}
discard() { btrfs subvolume delete "$POOL/@root-$1" >/dev/null && rm -rf "${BOOT:?}/$1" "${ETC_CHANGES:?}/$1"; }

close_pool() { unbind_system "$NEXT"; umount -R -l "$NEXT" 2>/dev/null || true; umount -l "$POOL" 2>/dev/null || true; }

# Copies a version's kernel to the boot partition, where the bootloader can read it.
export_kernel() { # number, root directory
  mkdir -p "$BOOT/$1"
  cp "$(kernel_image "$2")" "$BOOT/$1/vmlinuz"
  cp "$(initramfs_image "$2")" "$BOOT/$1/initramfs"
  cp "$2/usr/lib/distrosmith/root-parameters" "$BOOT/$1/parameters"
  (. "$2/etc/os-release"; echo "$PRETTY_NAME") > "$BOOT/$1/name"
}

# GRUB takes a bare number for a position in the menu, so every entry has a name.
write_menu() { # default number
  local number config
  config=$(mktemp "$BOOT/grub/grub.cfg.XXXX")
  {
    echo "set default=\"version-$1\""
    cat /usr/lib/distrosmith/grub-header.cfg
    for number in $(ls "$BOOT" | grep -E '^[0-9]+$' | sort -rn); do
      echo "menuentry \"$(cat "$BOOT/$number/name")$([ "$number" = "$1" ] || echo ", version $number")\" --id version-$number {"
      echo "  linux /$number/vmlinuz $(cat "$BOOT/$number/parameters") rootflags=subvol=@root-$number ro"
      echo "  initrd /$number/initramfs"
      echo '}'
    done
  } > "$config"
  chmod 600 "$config"; mv "$config" "$BOOT/grub/grub.cfg"
}

grub_directory() { [ -d "$BOOT/grub" ] || ln -s grub2 "$BOOT/grub" 2>/dev/null || mkdir -p "$BOOT/grub"; }

prune() {
  local current default old
  current=$(running); default=$1
  for old in $(versions | head -n "-$KEEP"); do
    [ "$old" != "$current" ] && [ "$old" != "$default" ] || continue
    discard "$old"
  done
}

change() { # adapter command
  local number
  only_one
  open_pool
  number=$(($(versions | tail -n 1) + 1))
  echo "Preparing version $number"
  btrfs subvolume snapshot "$POOL/@root-$(running)" "$POOL/@root-$number" >/dev/null
  mount -o "subvol=@root-$number" "$(findmnt -no SOURCE / | sed 's/\[.*//')" "$NEXT"
  mount --bind /var "$NEXT/var"
  open_settings "$number"
  bind_system "$NEXT"
  if adapter_in "$NEXT" "$1"; then
    export_kernel "$number" "$NEXT"
    write_menu "$number"
    prune "$number"
    echo "Version $number starts the next time you restart. Settings changed before then stay with version $(running)."
  else
    close_pool; open_pool
    discard "$number"
    echo "The update failed, so nothing was changed." >&2
    exit 1
  fi
}

[ "$(id -u)" = 0 ] || exec sudo "$0" "$@"
command=${1:-update}; [ $# = 0 ] || shift
# Mounts made here are seen by nothing else and vanish with this program.
[ "$command" = --initialise ] || [ -n "${SYSTEM_UPDATE_APART:-}" ] || SYSTEM_UPDATE_APART=1 exec unshare --mount "$0" "$command" "$@"
for package in "$@"; do [[ $package =~ ^[A-Za-z0-9@][A-Za-z0-9@._+:/-]*$ ]] || { echo "$package is not a package name" >&2; exit 2; }; done
case "$command" in
  update) change package_upgrade ;;
  install) [ $# -gt 0 ] || { usage; exit 2; }; change "package_add $*" ;;
  remove) [ $# -gt 0 ] || { usage; exit 2; }; change "package_remove $*" ;;
  rollback)
    only_one
    open_pool
    target=${1:-$(versions | awk -v now="$(running)" '$1 < now' | tail -n 1)}
    [ -n "$target" ] && [ -d "$BOOT/$target" ] || { echo "There is no earlier version to return to." >&2; exit 1; }
    write_menu "$target"; echo "Version $target starts the next time you restart." ;;
  status)
    open_pool
    for number in $(versions); do
      printf '%s%s%s\n' "$number" "$([ "$number" = "$(running)" ] && echo '  running')" "$([ "$number" = "$(default_version)" ] && echo '  next start')"
    done ;;
  --initialise) grub_directory; export_kernel "$1" /; write_menu "$1" ;;
  *) usage; exit 2 ;;
esac
