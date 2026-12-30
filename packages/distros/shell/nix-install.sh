#!/bin/bash
# Installs NixOS from the configuration stored in the image. Needs a network connection,
# because the hardware configuration changes what has to be built.
set -euo pipefail
. /etc/distrosmith/install.conf
TARGET=/mnt/target
LOG=/tmp/distrosmith-install.log
graphical() { [ -n "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ] && command -v zenity >/dev/null; }

if [ "${1:-}" = --worker ]; then
  IFS= read -r disk; IFS= read -r user; IFS= read -r hash
  case "$disk" in *[0-9]) separator=p ;; *) separator= ;; esac
  echo "# Preparing $disk"
  wipefs -af "$disk" >/dev/null
  printf 'label: gpt\nsize=1MiB, type=21686148-6449-6E6F-744E-656564454649\nsize=1GiB, type=C12A7328-F81F-11D2-BA4B-00A0C93EC93B\ntype=0FC63DAF-8483-4772-8E79-3D69D8477DE4\n' | sfdisk --quiet --wipe always "$disk"
  udevadm settle
  mkfs.vfat -F 32 -n EFI "$disk${separator}2" >/dev/null
  "mkfs.$FILESYSTEM" -L system "$disk${separator}3" >/dev/null
  udevadm settle # mount goes by what udev knows about the new filesystems
  mkdir -p $TARGET; mount -t "$FILESYSTEM" "$disk${separator}3" $TARGET
  mkdir -p $TARGET/boot; mount -t vfat -o umask=0077 "$disk${separator}2" $TARGET/boot
  echo "# Describing this computer"
  flake=$TARGET/etc/nixos
  if [ "$MODEL" = immutable ]; then
    flake=$TARGET/var/lib/nixos-config
    install -d -m 700 "$TARGET/var/lib/NetworkManager/system-connections" "$TARGET/var/lib/ssh"
  fi
  mkdir -p "$flake"; cp -rL /etc/distrosmith/flake/. "$flake"; chmod -R u+w "$flake"
  nixos-generate-config --root $TARGET --show-hardware-config > "$flake/hardware-configuration.nix"
  jq -n --arg user "$user" --arg hash "$hash" --arg disk "$disk" '{user: $user, passwordHash: $hash, disk: $disk}' > "$flake/answers.json"
  echo "# Building and installing (this downloads packages)"
  nixos-install --root $TARGET --flake "$flake#installed" --no-root-passwd --no-channel-copy
  umount -R $TARGET
  echo "# $NAME is installed"
  exit
fi

run_worker() { # disk, user, password hash
  local elevate=; [ "$(id -u)" = 0 ] || elevate=sudo
  printf '%s\n' "$@" | $elevate "$0" --worker 2>&1 | tee "$LOG"
}

if [ "${1:-}" = --unattended ]; then
  run_worker "${DISTROSMITH_DISK:-$UNATTENDED_DISK}" "${UNATTENDED_USER:-${DISTROSMITH_USER:-}}" "${UNATTENDED_HASH:-!}"
  exit
fi

disks=$(lsblk -dnpo NAME,SIZE,TYPE | awk '$3=="disk"{print $1; print $1", "$2}')
if graphical; then
  mapfile -t choices <<< "$disks"
  disk=$(zenity --list --title "Install $NAME" --text "Choose the disk to use. Everything on it will be erased." --column Disk --column Description --hide-column 1 --print-column 1 "${choices[@]}")
  user=$(zenity --entry --title "Your account" --text "Name for signing in (lowercase letters and numbers)")
  hash=$(zenity --password --title "Password for $user" | mkpasswd -m sha-512 -s)
  zenity --question --title "Install $NAME" --text "Erase $disk and install $NAME for $user?" --ok-label "Erase and install"
  run_worker "$disk" "$user" "$hash" | zenity --progress --pulsate --auto-close --no-cancel --title "Installing $NAME" --width 520 || { zenity --error --text "The installation stopped. Details are in $LOG."; exit 1; }
  zenity --question --text "$NAME is installed. Restart now?" --ok-label Restart && sudo reboot
else
  lsblk -dpo NAME,SIZE,MODEL
  read -rp "Disk to erase and use: " disk
  read -rp "User name: " user
  hash=$(mkpasswd -m sha-512)
  read -rp "Type ERASE to erase $disk: " answer; [ "$answer" = ERASE ]
  run_worker "$disk" "$user" "$hash"
fi
