#!/bin/sh
# Starts whichever polkit agent is installed.
for agent in /usr/lib/*/libexec/kf6/polkit-kde-authentication-agent-1 /usr/libexec/hyprpolkitagent /usr/lib/hyprpolkitagent/hyprpolkitagent /usr/lib/hyprpolkitagent \
  /usr/lib/polkit-gnome/polkit-gnome-authentication-agent-1 /usr/libexec/polkit-mate-authentication-agent-1 /usr/lib/*/polkit-mate/polkit-mate-authentication-agent-1 /usr/lib/mate-polkit/polkit-mate-authentication-agent-1 /run/current-system/sw/libexec/polkit-mate-authentication-agent-1; do
  if [ -f "$agent" ] && [ -x "$agent" ]; then exec "$agent"; fi
done
