#!/bin/sh
# Updates to the base distribution's own packages bring its name back. Package managers run this afterwards.
cp /usr/share/distrosmith/os-release /etc/os-release.new
chmod 644 /etc/os-release.new
mv -f /etc/os-release.new /etc/os-release
