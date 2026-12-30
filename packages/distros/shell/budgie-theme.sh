#!/bin/sh
# Newer releases of labwc warn about the empty shortcuts in Budgie's own settings with a red bar across the screen.
set -eu
settings=${1:-/usr/share/budgie-desktop/labwc/rc.xml} home=${2:-/etc/skel}/.config/budgie-desktop/labwc
[ -f "$settings" ] || exit 0
mkdir -p "$home"
sed '/<labwc_config/a <core><errorCommand>true</errorCommand></core>' "$settings" > "$home/rc.xml"
