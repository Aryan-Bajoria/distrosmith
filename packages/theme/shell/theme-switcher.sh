#!/bin/sh
# Applies one of the installed theme profiles to the current user.
set -eu
profiles=/usr/share/distrosmith/profiles
state="${XDG_STATE_HOME:-$HOME/.local/state}/distrosmith-theme"

list() { ls "$profiles" | sed -n 's/-dark$//p; s/-light$//p' | sort -u; }
current() { [ -r "$state" ] && cat "$state" || cat "$profiles/default"; }

apply() {
  [ -d "$profiles/$1" ] || { echo "No theme called $1. Available: $(list | tr '\n' ' ')" >&2; exit 1; }
  (cd "$profiles/$1/home" && find . -type f | while read -r path; do
    mkdir -p "$HOME/$(dirname "$path")"
    if [ -e "$HOME/$path" ] && [ ! -e "$HOME/$path.before-theme" ] && ! cmp -s "$path" "$HOME/$path"; then cp "$HOME/$path" "$HOME/$path.before-theme"; fi
    cp "$path" "$HOME/$path"
  done)
  command -v dconf >/dev/null 2>&1 && dconf load / < "$profiles/$1/dconf.ini" || true
  mkdir -p "$(dirname "$state")" && echo "$1" > "$state"
  reload
}

reload() {
  pgrep -x waybar >/dev/null 2>&1 && pkill -SIGUSR2 -x waybar || true
  pgrep -x mako >/dev/null 2>&1 && makoctl reload || true
  pgrep -x kitty >/dev/null 2>&1 && pkill -SIGUSR1 -x kitty || true
  [ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ] && hyprctl reload >/dev/null || true
  [ -n "${SWAYSOCK:-}" ] && swaymsg reload >/dev/null || true
  if pgrep -x pcmanfm-qt >/dev/null 2>&1; then pcmanfm-qt --profile=lxqt --set-wallpaper="$(sed -n 's/^Wallpaper=//p' "$HOME/.config/pcmanfm-qt/lxqt/settings.conf")" --wallpaper-mode=zoom || true; fi
  pgrep -x openbox >/dev/null 2>&1 && openbox --reconfigure || true
  command -v plasma-apply-colorscheme >/dev/null 2>&1 && [ "${XDG_CURRENT_DESKTOP:-}" = KDE ] && plasma-apply-colorscheme "$(sed -n 's/^ColorScheme=//p' "$HOME/.config/kdeglobals" | head -n 1)" >/dev/null || true
}

scheme_of() { case "$1" in *-light) echo light ;; *) echo dark ;; esac; }
name_of() { echo "$1" | sed 's/-dark$//; s/-light$//'; }

case "$(basename "$0")" in
  theme-profile)
    case "${1:-}" in
      ''|list) echo "Current: $(name_of "$(current)")"; list ;;
      *) apply "$1-$(scheme_of "$(current)")" ;;
    esac ;;
  theme-mode)
    now="$(current)"
    case "${1:-toggle}" in
      dark|light) wanted="$1" ;;
      toggle) [ "$(scheme_of "$now")" = dark ] && wanted=light || wanted=dark ;;
      auto) hour="$(date +%H)"; [ "$hour" -ge 7 ] && [ "$hour" -lt 19 ] && wanted=light || wanted=dark; [ "$wanted" = "$(scheme_of "$now")" ] && exit 0 ;;
      *) echo "Usage: theme-mode [dark|light|toggle|auto]" >&2; exit 2 ;;
    esac
    apply "$(name_of "$now")-$wanted" ;;
esac
