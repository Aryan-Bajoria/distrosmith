#!/bin/sh
# Runs at every start: keeps the system's own name, then runs new first-boot scripts once, in name order.
set -u
# Updates of the base distribution put its name back.
cmp -s /usr/share/distrosmith/os-release /etc/os-release || cp /usr/share/distrosmith/os-release /etc/os-release
command -v ssh-keygen >/dev/null && [ -d /etc/ssh ] && ssh-keygen -A >/dev/null
done_directory=/var/lib/distrosmith/first-boot
mkdir -p "$done_directory"
for script in /usr/share/distrosmith/first-boot.d/*; do
  [ -f "$script" ] || continue
  name=$(basename "$script")
  [ -e "$done_directory/$name" ] && continue
  if /bin/bash "$script" >> /var/log/distrosmith-first-boot.log 2>&1; then touch "$done_directory/$name"; fi
done
