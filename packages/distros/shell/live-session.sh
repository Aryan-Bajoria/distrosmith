#!/bin/sh
# The live user has no password, so a lock screen would only ask for one that does not exist.
for schema in org.gnome.desktop.screensaver org.cinnamon.desktop.screensaver org.mate.screensaver; do
  gsettings set $schema lock-enabled false
done 2>/dev/null
case ${XDG_CURRENT_DESKTOP:-} in
  *XFCE*) xfconf-query --channel xfce4-screensaver --property /lock/enabled --create --type bool --set false ;;
  *KDE*)
    kwriteconfig6 --file kscreenlockerrc --group Daemon --key Autolock false
    dbus-send --dest=org.freedesktop.ScreenSaver /ScreenSaver org.kde.screensaver.configure
    ;;
esac
