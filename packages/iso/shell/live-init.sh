#!/bin/sh
# First process of the Alpine live image: finds the medium, layers a writable
# overlay over the squashfs and starts the real init.
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
/bin/busybox mkdir -p /usr/bin /usr/sbin /proc /sys /dev /run /newroot
/bin/busybox --install -s
mount -t proc proc /proc
mount -t sysfs sysfs /sys
mount -t devtmpfs devtmpfs /dev
mount -t tmpfs tmpfs /run

option() { sed -n "s/.*\b$1=\([^ ]*\).*/\1/p" /proc/cmdline; }
label=$(option live.label)

for module in loop squashfs overlay iso9660 vfat ext4 usb-storage uas sd_mod sr_mod cdrom ahci nvme virtio_blk virtio_scsi virtio_pci mmc_block xhci_pci ehci_pci; do modprobe -q "$module" 2>/dev/null; done
load_hardware() { find /sys/devices -name modalias -exec cat {} + 2>/dev/null | sort -u | xargs -r modprobe -qa 2>/dev/null; }

mkdir -p /run/live-medium /run/lower /run/overlay
for attempt in $(seq 40); do
  load_hardware
  mdev -s 2>/dev/null
  device=$(blkid 2>/dev/null | sed -n "s/^\([^:]*\):.*LABEL=\"$label\".*/\1/p" | head -n 1)
  [ -n "$device" ] && mount -o ro "$device" /run/live-medium 2>/dev/null && break
  sleep 0.5
done
if [ ! -f /run/live-medium/live/filesystem.squashfs ]; then
  echo "The live medium $label was not found. Try another USB port."
  exec sh
fi

mount -t squashfs -o ro,loop /run/live-medium/live/filesystem.squashfs /run/lower
mount -t tmpfs -o size=60% tmpfs /run/overlay
mkdir -p /run/overlay/upper /run/overlay/work
mount -t overlay -o lowerdir=/run/lower,upperdir=/run/overlay/upper,workdir=/run/overlay/work overlay /newroot
mkdir -p /newroot/run /newroot/proc /newroot/sys /newroot/dev
for directory in run dev sys proc; do mount --move "/$directory" "/newroot/$directory"; done
exec switch_root /newroot /sbin/init
