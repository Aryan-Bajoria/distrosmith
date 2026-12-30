#!/bin/bash
# Installs the live system to a disk.
#   distrosmith-install             asks on the desktop, or on the console without one
#   distrosmith-install --text      asks on the console
#   distrosmith-install --unattended uses the answers built into the image
set -Eeuo pipefail
. /etc/distrosmith/install.conf
. /usr/lib/distrosmith/common.sh
TARGET=/mnt/target
LOG=/tmp/distrosmith-install.log
# An automated test also checks that the installed system starts.

# ---------------------------------------------------------------- questions

dialog_ui() { dialog --backtitle "$NAME" --stdout "$@"; }

ask_choice() { # title, text, then value/label pairs
  local title=$1 text=$2; shift 2
  if [ "$UI" = graphical ]; then
    zenity --list --title "$title" --text "$text" --column Value --column Choice --hide-column 1 --print-column 1 --width 620 --height 420 "$@"
  else dialog_ui --title "$title" --menu "$text" 18 72 8 "$@"; fi
}
ask_text() {
  if [ "$UI" = graphical ]; then zenity --entry --title "$1" --text "$2" --entry-text "${3:-}"
  else dialog_ui --title "$1" --inputbox "$2" 10 64 "${3:-}"; fi
}
ask_secret() {
  if [ "$UI" = graphical ]; then zenity --entry --hide-text --title "$1" --text "$2"
  else dialog_ui --title "$1" --insecure --passwordbox "$2" 10 64; fi
}
confirm() {
  if [ "$UI" = graphical ]; then zenity --question --title "$1" --text "$2" --ok-label "$3" --cancel-label Cancel --width 460
  else dialog_ui --title "$1" --yes-label "$3" --no-label Cancel --yesno "$2" 12 68; fi
}
tell() {
  if [ "$UI" = graphical ]; then zenity --"$1" --title "$NAME" --text "$2" --width 460
  else dialog_ui --title "$NAME" --msgbox "$2" 14 72; fi
}

ask_twice() { # title, question -> secret
  local first second question=$2
  while :; do
    first=$(ask_secret "$1" "$question") || return 1
    [ -n "$first" ] || { question="It cannot be empty. $2"; continue; }
    second=$(ask_secret "$1" "Type it again") || return 1
    [ "$first" = "$second" ] && { printf '%s' "$first"; return; }
    question="The two did not match. $2"
  done
}

list_disks() {
  local live
  live=$(lsblk -no PKNAME "$(findmnt -no SOURCE /run/live/medium /run/archiso/bootmnt /run/initramfs/live /run/live-medium 2>/dev/null | head -n 1)" 2>/dev/null || true)
  lsblk -dnpbo NAME,SIZE,TYPE,RO | while read -r name size type readonly; do
    [ "$type" = disk ] && [ "$readonly" = 0 ] && [ "$size" -gt $((MIN_DISK_GB * 1000000000)) ] && [ "$(basename "$name")" != "$live" ] || continue
    case "$name" in /dev/zram*|/dev/loop*|/dev/fd*) continue ;; esac
    printf '%s\n%s, %s GB\n' "$name" "$(lsblk -dno MODEL "$name" | sed 's/ *$//;s/^$/Disk/')" $((size / 1000000000))
  done
}

ask_questions() {
  local pairs text
  mapfile -t pairs < <(list_disks)
  [ ${#pairs[@]} -gt 0 ] || { tell error "No disk of at least $MIN_DISK_GB GB was found."; exit 1; }
  DISK=$(ask_choice "Install $NAME" "Choose the disk to use. Everything on it will be erased." "${pairs[@]}") || exit 1
  [ -n "$DISK" ] || exit 1
  text="Name for signing in (lowercase letters and numbers)"
  while :; do
    USERNAME=$(ask_text "Your account" "$text" "") || exit 1
    [[ $USERNAME =~ ^[a-z_][a-z0-9_-]{0,30}$ ]] && [ "$USERNAME" != "$LIVE_USER" ] && ! grep -q "^$USERNAME:" /etc/passwd && break
    text="That name cannot be used. Choose another (lowercase letters and numbers)"
  done
  PASSWORD_HASH=$(ask_twice "Your account" "Password for $USERNAME" | openssl passwd -6 -stdin) || exit 1
  HOSTNAME_NEW=$(ask_text "This computer" "Name shown on the network" "$HOSTNAME_DEFAULT") || exit 1
  [[ $HOSTNAME_NEW =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$ ]] || HOSTNAME_NEW=$HOSTNAME_DEFAULT
  PASSPHRASE=
  if [ "$ENCRYPT" = yes ]; then PASSPHRASE=$(ask_twice "Disk encryption" "Passphrase to unlock the disk at startup") || exit 1; fi
  confirm "Install $NAME" "Erase $DISK and install $NAME for $USERNAME?" "Erase and install" || exit 1
}

# ---------------------------------------------------------------- installation

step() { echo "$1"; echo "# $2"; echo "$(date +%T) $2" >> "$LOG"; }

wait_for() { for _ in $(seq 50); do [ -b "$1" ] && return; sleep 0.2; done; echo "$1 did not appear" >&2; return 1; }

partition_disk() {
  local first_size=1 first_type=21686148-6449-6E6F-744E-656564454649 efi_size=300 boot_size=1024
  [ "$BOOTLOADER" = grub ] || { efi_size=1024; boot_size=0; }
  swapoff -a 2>/dev/null || true
  wipefs -af "$DISK" >/dev/null
  {
    echo 'label: gpt'
    echo "size=${first_size}MiB, type=$first_type, name=bios"
    echo "size=${efi_size}MiB, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B, name=efi"
    [ $boot_size = 0 ] || echo "size=${boot_size}MiB, type=0FC63DAF-8483-4772-8E79-3D69D8477DE4, name=boot"
    echo 'type=0FC63DAF-8483-4772-8E79-3D69D8477DE4, name=system'
  } | sfdisk --quiet --wipe always "$DISK"
  partprobe "$DISK" 2>/dev/null || blockdev --rereadpt "$DISK" 2>/dev/null || true
  udevadm settle 2>/dev/null || mdev -s 2>/dev/null || true
  EFI_PART=$(partition_path "$DISK" 2)
  if [ $boot_size = 0 ]; then BOOT_PART=; SYSTEM_PART=$(partition_path "$DISK" 3)
  else BOOT_PART=$(partition_path "$DISK" 3); SYSTEM_PART=$(partition_path "$DISK" 4); fi
  wait_for "$SYSTEM_PART"
}

format_partitions() {
  mkfs.vfat -F 32 -n EFI "$EFI_PART" >/dev/null
  [ -z "$BOOT_PART" ] || mkfs.ext4 -qF -L boot "$BOOT_PART"
  ROOT_DEVICE=$SYSTEM_PART
  if [ -n "$PASSPHRASE" ]; then
    printf '%s' "$PASSPHRASE" | cryptsetup luksFormat --batch-mode --type luks2 "$SYSTEM_PART" -
    printf '%s' "$PASSPHRASE" | cryptsetup open "$SYSTEM_PART" system -
    ROOT_DEVICE=/dev/mapper/system
  fi
  case "$FILESYSTEM" in
    btrfs) mkfs.btrfs -qf -L system "$ROOT_DEVICE" ;;
    ext4) mkfs.ext4 -qF -L system "$ROOT_DEVICE" ;;
    xfs) mkfs.xfs -qf -L system "$ROOT_DEVICE" ;;
    f2fs) mkfs.f2fs -qf -l system -O extra_attr,compression "$ROOT_DEVICE" ;;
  esac
}

if [ "$MODEL" = immutable ]; then ROOT_SUBVOLUME=@root-1; else ROOT_SUBVOLUME=@; fi
BTRFS_OPTIONS=noatime,compress=zstd:1

mount_target() {
  mkdir -p "$TARGET"
  if [ "$FILESYSTEM" = btrfs ]; then
    mount "$ROOT_DEVICE" "$TARGET"
    for subvolume in "$ROOT_SUBVOLUME" @home @var @snapshots; do btrfs subvolume create "$TARGET/$subvolume" >/dev/null; done
    umount "$TARGET"
    mount -o "$BTRFS_OPTIONS,subvol=$ROOT_SUBVOLUME" "$ROOT_DEVICE" "$TARGET"
    mkdir -p "$TARGET/home" "$TARGET/var" "$TARGET/.snapshots"
    mount -o "$BTRFS_OPTIONS,subvol=@home" "$ROOT_DEVICE" "$TARGET/home"
    mount -o "$BTRFS_OPTIONS,subvol=@var" "$ROOT_DEVICE" "$TARGET/var"
  else mount -o noatime "$ROOT_DEVICE" "$TARGET"; fi
  # A read-only system keeps each version's kernel inside that version, so the boot
  # partition is mounted aside and holds copies.
  if [ "$MODEL" = immutable ]; then BOOT_MOUNT=/var/boot; else BOOT_MOUNT=/boot; fi
  if [ -n "$BOOT_PART" ]; then
    mkdir -p "$TARGET$BOOT_MOUNT"; mount "$BOOT_PART" "$TARGET$BOOT_MOUNT"
    EFI_MOUNT=$BOOT_MOUNT/efi
  else EFI_MOUNT=$ESP_MOUNT; fi
  mkdir -p "$TARGET$EFI_MOUNT"
  mount -o umask=0077 "$EFI_PART" "$TARGET$EFI_MOUNT"
}

copy_system() {
  local source=/run/distrosmith-source image
  # Each distribution mounts its medium in one of these places; the others do not exist.
  image=$({ find /run/live/medium /run/archiso/bootmnt /run/initramfs/live /run/live-medium -maxdepth 4 -size +50M \( -name '*.squashfs' -o -name '*.sfs' -o -name 'squashfs.img' \) 2>/dev/null || true; } | head -n 1)
  [ -n "$image" ] || { echo "The system image was not found on the installation medium" >&2; return 1; }
  mkdir -p $source; mount -t squashfs -o ro,loop "$image" $source
  (cd $source && tar --xattrs --xattrs-include='*' --acls --one-file-system -cf - .) | (cd "$TARGET" && tar --xattrs --xattrs-include='*' --acls --numeric-owner --same-owner -xpf -)
  umount $source
}

uuid() { blkid -s UUID -o value "$1"; }

write_fstab() {
  local root_uuid options
  root_uuid=$(uuid "$ROOT_DEVICE")
  {
    echo '# device mountpoint type options dump pass'
    if [ "$FILESYSTEM" = btrfs ]; then
      if [ "$MODEL" = immutable ]; then options=ro,$BTRFS_OPTIONS; else options=$BTRFS_OPTIONS,subvol=/$ROOT_SUBVOLUME; fi
      echo "UUID=$root_uuid / btrfs $options 0 0"
      echo "UUID=$root_uuid /home btrfs $BTRFS_OPTIONS,subvol=/@home 0 0"
      echo "UUID=$root_uuid /var btrfs $BTRFS_OPTIONS,subvol=/@var 0 0"
      echo "UUID=$root_uuid /.snapshots btrfs $BTRFS_OPTIONS,subvol=/@snapshots 0 0"
    else echo "UUID=$root_uuid / $FILESYSTEM noatime 0 1"; fi
    [ -z "$BOOT_PART" ] || echo "UUID=$(uuid "$BOOT_PART") $BOOT_MOUNT ext4 noatime 0 2"
    echo "UUID=$(uuid "$EFI_PART") $EFI_MOUNT vfat umask=0077,nofail 0 2"
    if [ "$MODEL" = immutable ]; then
      echo "overlay /etc overlay $(etc_options 1),x-systemd.requires-mounts-for=/var 0 0"
      echo '/var/roothome /root none bind,x-systemd.requires-mounts-for=/var 0 0'
      echo '/var/usrlocal /usr/local none bind,x-systemd.requires-mounts-for=/var 0 0'
      echo '/var/opt /opt none bind,x-systemd.requires-mounts-for=/var 0 0'
      echo 'tmpfs /tmp tmpfs mode=1777,nosuid,nodev 0 0'
    fi
    [ "$SWAP" != file ] || echo "/var/swap/swapfile none swap defaults 0 0"
  } > "$TARGET/etc/fstab"
  [ -z "$PASSPHRASE" ] || echo "system UUID=$(uuid "$SYSTEM_PART") none luks,initramfs" > "$TARGET/etc/crypttab"
}

make_swapfile() {
  [ "$SWAP" = file ] || return 0
  mkdir -p "$TARGET/var/swap"
  if [ "$FILESYSTEM" = btrfs ]; then btrfs filesystem mkswapfile --size "${SWAP_SIZE}g" "$TARGET/var/swap/swapfile" >/dev/null
  else
    dd if=/dev/zero of="$TARGET/var/swap/swapfile" bs=1M count=$((SWAP_SIZE * 1024)) status=none
    chmod 600 "$TARGET/var/swap/swapfile"; mkswap "$TARGET/var/swap/swapfile" >/dev/null
  fi
}

create_account() {
  echo "$HOSTNAME_NEW" > "$TARGET/etc/hostname"
  sed -i "s/\b$HOSTNAME_DEFAULT\b/$HOSTNAME_NEW/g" "$TARGET/etc/hosts"
  rm -f "$TARGET/etc/machine-id" "$TARGET/var/lib/dbus/machine-id"
  if command -v systemd-machine-id-setup >/dev/null; then systemd-machine-id-setup --root="$TARGET" >/dev/null 2>&1; else tr -d - < /proc/sys/kernel/random/uuid > "$TARGET/etc/machine-id"; fi
  sh "$TARGET/usr/lib/distrosmith/leave-live.sh" "$TARGET"
  chroot "$TARGET" /bin/sh -euc '. /usr/lib/distrosmith/accounts.sh; create_user "$1"' sh "$USERNAME"
  echo "$USERNAME:$PASSWORD_HASH" | chroot "$TARGET" chpasswd -e
  [ "$ROOT_LOGIN" != yes ] || echo "root:$PASSWORD_HASH" | chroot "$TARGET" chpasswd -e
}

root_parameters() {
  local parameters
  parameters="root=UUID=$(uuid "$ROOT_DEVICE")"
  [ -z "$PASSPHRASE" ] || parameters=$(adapter_in "$TARGET" "crypt_parameters '$(uuid "$SYSTEM_PART")'")
  [ "$FILESYSTEM" != btrfs ] || parameters="$parameters rootfstype=btrfs"
  echo "$parameters"
}

grub_targets() { # writes GRUB for both firmware types where the tools allow
  local command; command=$(adapter_in "$TARGET" grub_install_command)
  write_target() { chroot "$TARGET" "$command" --boot-directory="$BOOT_MOUNT" "$@" >>"$LOG" 2>&1; }
  # Fedora refuses EFI targets unless forced, because the result does not support Secure Boot.
  write_efi() { write_target --target="$1-efi" --efi-directory="$EFI_MOUNT" --bootloader-id="$ID" --force "${@:2}"; }
  if [ -d "$TARGET/usr/lib/grub/i386-pc" ]; then write_target --target=i386-pc "$DISK"; fi
  for platform in x86_64 arm64; do
    [ -d "$TARGET/usr/lib/grub/$platform-efi" ] || continue
    write_efi "$platform" --removable --no-nvram
    [ ! -d /sys/firmware/efi/efivars ] || write_efi "$platform" || true
  done
}

install_bootloader() {
  local parameters; parameters=$(root_parameters)
  bind_system "$TARGET"
  adapter_in "$TARGET" "prepare_installed '${PASSPHRASE:+encrypted}'; rebuild_initramfs" >>"$LOG" 2>&1
  if [ "$MODEL" = immutable ]; then
    echo "$parameters $KERNEL_PARAMS" > "$TARGET/usr/lib/distrosmith/root-parameters"
    grub_targets
    chroot "$TARGET" /usr/bin/system-update --initialise 1 >>"$LOG" 2>&1
  elif [ "$BOOTLOADER" = grub ]; then
    # grub-mkconfig finds the root device itself; only the extra parameters are needed.
    local extra=$KERNEL_PARAMS; [ -z "$PASSPHRASE" ] || extra="$(echo "$parameters" | tr ' ' '\n' | grep -v '^root=UUID' | tr '\n' ' ')$extra"
    sed -i "/^GRUB_CMDLINE_LINUX_DEFAULT=/d" "$TARGET/etc/default/grub"
    printf 'GRUB_CMDLINE_LINUX_DEFAULT="%s"\n' "$extra" >> "$TARGET/etc/default/grub"
    grub_targets
    adapter_in "$TARGET" write_grub_config >>"$LOG" 2>&1
  else
    [ "$FILESYSTEM" != btrfs ] || parameters="$parameters rootflags=subvol=$ROOT_SUBVOLUME"
    adapter_in "$TARGET" "install_$(echo "$BOOTLOADER" | tr - _) '$DISK' '$parameters rw $KERNEL_PARAMS'" >>"$LOG" 2>&1
  fi
}

make_immutable() {
  [ "$MODEL" = immutable ] || return 0
  mkdir -p "$TARGET$ETC_CHANGES/1/upper" "$TARGET$ETC_CHANGES/1/work" "$TARGET/var/usrlocal" "$TARGET/var/opt" "$TARGET/var/roothome"
  cp -a "$TARGET/usr/local/." "$TARGET/var/usrlocal/"; cp -a "$TARGET/root/." "$TARGET/var/roothome/"; cp -a "$TARGET/opt/." "$TARGET/var/opt/"
  chmod 700 "$TARGET/var/roothome"
}

finish() {
  adapter_in "$TARGET" '! command -v finish_installed >/dev/null || finish_installed' >>"$LOG" 2>&1
  sync
  unbind_system "$TARGET"
  umount -R "$TARGET"
  [ -z "$PASSPHRASE" ] || cryptsetup close system || true
}

install_system() {
  : > "$LOG"
  exec 2>>"$LOG"
  trap 'echo "Stopped in ${FUNCNAME[0]:-install} (line $LINENO)" >&2; unbind_system "$TARGET"; umount -R -l "$TARGET" 2>/dev/null || true; cryptsetup close system 2>/dev/null || true' ERR
  step 2 "Preparing $DISK"; partition_disk; format_partitions; mount_target
  step 10 "Copying the system"; copy_system
  step 72 "Creating your account"; make_immutable; write_fstab; make_swapfile; create_account
  step 80 "Setting up startup"; install_bootloader
  if [ -d "$TARGET/usr/share/distrosmith/after-install.d" ]; then
    step 95 "Running your scripts"
    for script in "$TARGET"/usr/share/distrosmith/after-install.d/*; do [ ! -f "$script" ] || chroot "$TARGET" /bin/bash "${script#"$TARGET"}" >>"$LOG" 2>&1; done
  fi
  step 98 "Finishing"; finish
  step 100 "$NAME is installed"
}

# ---------------------------------------------------------------- entry point

ANSWERS=(DISK USERNAME PASSWORD_HASH HOSTNAME_NEW PASSPHRASE)
if [ "${1:-}" = --worker ]; then
  for name in "${ANSWERS[@]}"; do IFS= read -r -d '' "${name?}"; done
  install_system
  exit
fi
if [ "${1:-}" = --unattended ]; then
  [ "$(id -u)" = 0 ] || exec sudo "$0" "$@"
  DISK=${DISTROSMITH_DISK:-$UNATTENDED_DISK} USERNAME=${UNATTENDED_USER:-${DISTROSMITH_USER:-}} PASSWORD_HASH=${UNATTENDED_HASH:-!} HOSTNAME_NEW=$HOSTNAME_DEFAULT PASSPHRASE=
  if [ "$ENCRYPT" = yes ]; then PASSPHRASE=${DISTROSMITH_PASSPHRASE:?This system encrypts its disk, so a passphrase is needed}; fi
  [ -b "$DISK" ] || { echo "Disk $DISK was not found" >&2; exit 1; }
  install_system
  exit
fi

if [ "${1:-}" != --text ] && [ -n "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ] && command -v zenity >/dev/null; then UI=graphical; else UI=text; fi
ask_questions
run_worker() { for name in "${ANSWERS[@]}"; do printf '%s\0' "${!name}"; done | sudo "$0" --worker; }
if [ "$UI" = graphical ]; then run_worker | zenity --progress --title "Installing $NAME" --width 460 --auto-close --no-cancel && status=${PIPESTATUS[0]} || status=1
else run_worker | while IFS= read -r line; do case "$line" in '# '*) text=${line#??} ;; *) printf 'XXX\n%s\n%s\nXXX\n' "$line" "${text:-}" ;; esac; done | dialog --title "Installing $NAME" --gauge '' 8 64 0; status=${PIPESTATUS[0]}; fi
if [ "${status:-0}" = 0 ]; then
  confirm "$NAME is installed" "Remove the installation medium, then restart." "Restart" && sudo reboot
else tell error "The installation stopped. The last messages were:

$(sudo tail -n 6 "$LOG" | tr -d '<>&')

The full record is in $LOG."; exit 1; fi
