# Shared by the installer and system-update on the finished system.
# shellcheck shell=sh

# On a read-only system each version keeps its changes to /etc in a folder of its own.
ETC_CHANGES=/var/lib/etc-overlay
etc_options() { # version, root directory
  echo "lowerdir=${2:-}/etc,upperdir=$ETC_CHANGES/$1/upper,workdir=$ETC_CHANGES/$1/work,index=off,metacopy=off,redirect_dir=off"
}

newest() { { ls -1 "$@" 2>/dev/null || true; } | sort -V | tail -n 1; }

# Kernel and initramfs file names differ by distribution.
kernel_image() { newest "$1"/boot/vmlinuz-* "$1"/boot/Image-*; }
initramfs_image() {
  version=$(basename "$(kernel_image "$1")" | sed 's/^vmlinuz-//; s/^Image-//')
  for candidate in "$1/boot/initrd.img-$version" "$1/boot/initramfs-$version.img" "$1/boot/initramfs-$version"; do
    [ -e "$candidate" ] && { echo "$candidate"; return; }
  done
  return 1
}

partition_path() { case "$1" in *[0-9]) echo "$1p$2" ;; *) echo "$1$2" ;; esac; }

bind_system() { for directory in dev proc sys run; do mkdir -p "$1/$directory"; mount --rbind "/$directory" "$1/$directory"; mount --make-rslave "$1/$directory"; done; }
unbind_system() { for directory in run sys proc dev; do umount -R -l "$1/$directory" 2>/dev/null || true; done; }

adapter_in() { chroot "$1" /bin/sh -euc ". /usr/lib/distrosmith/distro.sh; $2"; }
