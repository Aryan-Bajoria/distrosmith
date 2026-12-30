#!/bin/sh
# Takes everything that belongs to the live session out of an installed system.
set -eu
root=${1:-/}
. "$root/etc/distrosmith/install.conf"
chroot "$root" userdel -r "$LIVE_USER" 2>/dev/null || true
rm -f "$root/etc/sudoers.d/live-session" "$root/etc/xdg/autostart/distrosmith-install.desktop" "$root/usr/share/applications/distrosmith-install.desktop"
if [ -d "$root/usr/share/distrosmith/installed" ]; then cp -a "$root/usr/share/distrosmith/installed/." "$root/"; fi
while read -r path; do [ -z "$path" ] || rm -f "$root$path"; done < "$root/usr/share/distrosmith/live-only"
