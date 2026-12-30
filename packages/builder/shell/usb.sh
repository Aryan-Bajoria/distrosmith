#!/bin/bash
# Writes an image to a USB drive and reads it back. Usage: usb.sh IMAGE DEVICE
set -euo pipefail
image=$1 device=$2
fail() { echo "::error $*"; exit 1; }
name=$(basename "$device")
[[ $device =~ ^/dev/(sd[a-z]+|mmcblk[0-9]+|nvme[0-9]+n[0-9]+)$ ]] && [ -b "$device" ] || fail "$device is not a drive"
[ "$(lsblk -dno TRAN "$device")" = usb ] || [ "$(cat "/sys/block/$name/removable")" = 1 ] || fail "$device is not a removable drive"
size=$(stat -c %s "$image")
[ "$(blockdev --getsize64 "$device")" -ge "$size" ] || fail "The drive is too small for this image"
for mounted in $(lsblk -nro MOUNTPOINTS "$device" | grep -v '^$' || true); do
  case "$mounted" in /|/boot*|/home|/usr*|/var*|'[SWAP]') fail "$device is in use by this computer" ;; esac
  umount "$mounted" || fail "$mounted is busy. Close the files on it first."
done
watch() { stdbuf -oL tr '\r' '\n' | while read -r bytes _; do [[ ! $bytes =~ ^[0-9]+$ ]] || echo "::progress $(($1 + bytes * 50 / size)) $2"; done; }
dd if="$image" of="$device" bs=4M oflag=direct conv=fsync status=progress 2>&1 | watch 0 Writing
sync
blockdev --flushbufs "$device"
echo "::progress 50 Checking"
expected=$(sha256sum < "$image")
actual=$(head -c "$size" "$device" | sha256sum)
[ "$expected" = "$actual" ] || fail "The drive does not match the image. It may be faulty."
echo "::progress 100 Finished"
echo "::finished"
