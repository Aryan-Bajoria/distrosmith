#!/bin/sh
# Reports to the build engine over the serial port. The test machine is known by its serial number.
machine=$(cat /sys/class/dmi/id/product_serial 2>/dev/null)
case "$machine" in distrosmith-*) ;; *) exit 0 ;; esac
[ -d /run/live-medium ] || [ -d /run/live ] || [ -d /run/archiso ] || [ -d /run/initramfs/live ] || [ -d /iso ] && where=live || where=disk
say() { echo "DISTROSMITH $*" > /dev/ttyS0; }
if [ "$machine $where" = "distrosmith-install live" ]; then
  say installing
  if DISTROSMITH_DISK=/dev/vda DISTROSMITH_USER=tester DISTROSMITH_PASSPHRASE=distrosmith distrosmith-install --unattended 2>&1 | while IFS= read -r line; do case "$line" in '# '*) say "step ${line#??}" ;; esac; done && [ -z "$(find /tmp/distrosmith-install.log -size 0)" ] && grep -q 'is installed' /tmp/distrosmith-install.log; then say "installed $(blkid -t TYPE=crypto_LUKS -o device | sed 's|.*|encrypted|;q')"
  else tail -n 25 /tmp/distrosmith-install.log > /dev/ttyS0; say install-failed; fi
  poweroff
  exit
fi
GREETERS='gdm3?|sddm|lightdm|greetd|ly|cosmic-greeter'
if command -v rc-status >/dev/null; then
  wanted=$(rc-update show default | grep -owE "$GREETERS")
else
  wanted=$(systemctl show --property=Id --value display-manager.service greetd.service 2>/dev/null | while read -r unit; do systemctl is-enabled "$unit" 2>/dev/null; done | grep -E 'enabled|static|linked|alias')
fi
for attempt in $(seq 90); do
  pgrep -x plymouthd >/dev/null && { sleep 2; continue; }
  greeter=$(pgrep -xl "$GREETERS" 2>/dev/null | awk 'NR==1{print $2}')
  [ -z "$greeter" ] && [ -n "$wanted" ] || break
  sleep 2
done
if command -v rc-status >/dev/null; then failed=$(rc-status -C default | awk '/stopped|crashed/ {print $1}')
else failed=$(systemctl --failed --no-legend --plain | awk '{print $1}'); fi
[ -n "$greeter" ] || { greeter=${wanted:+missing}; failed="$failed ${wanted:+display-manager.service}"; }
command -v journalctl >/dev/null && for unit in $failed; do journalctl -b -u "$unit" -n 4 -o cat --no-pager | sed "s|^|$unit: |" > /dev/ttyS0; done
# The test machine's network always offers a name server; it has to reach the programs that look names up.
names=offline
for attempt in $(seq 30); do
  ip route 2>/dev/null | grep -q '^default' && names=no
  grep -q '^nameserver' /etc/resolv.conf 2>/dev/null && { names=yes; break; }
  sleep 2
done
say "ready $where root=$(awk '$2=="/"{split($4,o,",");r=o[1]} END{print r}' /proc/mounts) greeter=${greeter:-none} encrypted=$([ -b /dev/mapper/system ] && echo yes || echo no) names=$names failed=$(echo ${failed:-none} | tr ' ' ',')"
command -v journalctl >/dev/null && journalctl -b -f -n all -o cat --no-pager | grep --line-buffered -E 'cannot open shared object file|dumped core|segfault at' | head -n 5 | while IFS= read -r line; do say "crash $line"; done
