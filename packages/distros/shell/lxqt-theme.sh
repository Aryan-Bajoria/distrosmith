#!/bin/sh
# Gives LXQt's window manager the generated frames and the chosen shortcuts for windows.
set -eu
windows=${1:-/etc/xdg/openbox/rc.xml} chosen=${2:-/usr/share/distrosmith}/openbox-shortcuts.xml
if [ -f "$windows" ]; then
  # Its own Super+letter shortcuts would win over the chosen ones.
  sed -i -e '/<theme>/,/<font/s|<name>[^<]*</name>|<name>Distrosmith</name>|' -e '/<keybind key="W-[a-z]">/,/<\/keybind>/d' \
    -e "/<keyboard>/r $chosen" "$windows"
fi
if [ -d /usr/share/lxqt/lxqt-panel ] && [ ! -e /usr/share/lxqt/lxqt-panel/fancymenu.desktop ]; then # LXQt 1 has only the classic menu.
  sed -i 's/fancymenu/mainmenu/g' /etc/skel/.config/lxqt/panel.conf /etc/skel/.config/lxqt/globalkeyshortcuts.conf
fi
