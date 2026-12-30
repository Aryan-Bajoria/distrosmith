#!/bin/bash
# Keeps copies of the system from before each update, so that a bad update can be undone.
# Personal files are not part of a snapshot and are never changed by going back to one.
set -euo pipefail
STORE=/.snapshots
KEEP=5
QUIET_MINUTES=10
PACKAGE_DATABASES=(/var/lib/dpkg /var/lib/apt/extended_states /var/lib/pacman/local /var/lib/rpm)

usage() {
  cat <<TEXT
system-snapshot               list the snapshots on this computer
system-snapshot create        take one now
system-snapshot restore NUMBER  go back to one at the next restart
system-snapshot delete NUMBER
TEXT
}

installed_on_btrfs() { findmnt -no OPTIONS / 2>/dev/null | grep -q 'subvol=/@\(,\|$\)' && mountpoint -q "$STORE"; }
numbers() { find "$STORE" -mindepth 1 -maxdepth 1 -name '[0-9]*' -printf '%f\n' | sort -n; }
known() { [[ ${1:-} =~ ^[0-9]+$ ]] && [ -d "$STORE/$1/system" ] || { echo "There is no snapshot ${1:-with that number}." >&2; exit 1; }; }

delete() { # number
  btrfs subvolume delete "$STORE/$1/system" >/dev/null
  rm -rf "${STORE:?}/$1"
}

create() { # reason
  local number=$(($(numbers | tail -n 1) + 1))
  local folder=$STORE/$number old
  mkdir -p "$folder/databases"
  # The kernel and the package lists live outside the system's own subvolume.
  cp -a --one-file-system /boot "$folder/boot"
  for database in "${PACKAGE_DATABASES[@]}"; do
    [ ! -e "$database" ] || cp -a --reflink=auto --parents "$database" "$folder/databases"
  done
  printf '%s\t%s\n' "$(date '+%Y-%m-%d %H:%M')" "$1" > "$folder/about"
  btrfs subvolume snapshot -r / "$folder/system" >/dev/null
  for old in $(numbers | head -n "-$KEEP"); do delete "$old"; done
  echo "Snapshot $number taken."
}

restore() { # number
  local pool replaced
  pool=$(mktemp -d)
  mount -o subvolid=5 "$(findmnt -no SOURCE / | sed 's/\[.*//')" "$pool"
  replaced="$pool/@before-restore"
  [ ! -d "$replaced" ] || btrfs subvolume delete "$replaced" >/dev/null
  btrfs subvolume snapshot "$pool/@snapshots/$1/system" "$pool/@restored" >/dev/null
  mv "$pool/@" "$replaced"
  mv "$pool/@restored" "$pool/@"
  umount "$pool"; rmdir "$pool"
  cp -a "$STORE/$1/boot/." /boot/
  for database in "${PACKAGE_DATABASES[@]}"; do
    [ -e "$STORE/$1/databases$database" ] || continue
    rm -rf "$database"
    cp -a --reflink=auto "$STORE/$1/databases$database" "$database"
  done
  echo "Snapshot $1 starts the next time you restart. Restart now, before installing anything."
}

taken_recently() { find "$STORE" -mindepth 2 -maxdepth 2 -name about -mmin "-$QUIET_MINUTES" | grep -q .; }

command=${1:-list}
if [ "$command" = before-update ]; then
  # Called by the package manager, which must never fail because of a snapshot.
  if [ "$(id -u)" = 0 ] && installed_on_btrfs && ! taken_recently; then create 'Before an update' || true; fi
  exit 0
fi
[ "$(id -u)" = 0 ] || exec sudo "$0" "$@"
installed_on_btrfs || { echo "Snapshots work on an installed system that uses Btrfs." >&2; exit 1; }
case "$command" in
  list) for number in $(numbers); do printf '%s\t%s\n' "$number" "$(cat "$STORE/$number/about")"; done ;;
  create) create "${2:-Taken by hand}" ;;
  restore) known "${2:-}"; restore "$2" ;;
  delete) known "${2:-}"; delete "$2" ;;
  *) usage; exit 2 ;;
esac
