#!/bin/sh
# Has COSMIC work out its full theme from the few choices each profile holds.
set -eu
skel=${1:-/etc/skel} profiles=${2:-/usr/share/distrosmith/profiles}
command -v cosmic-settings >/dev/null || exit 0
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

appearance() { env -i PATH="$PATH" HOME="$work/home" cosmic-settings appearance "$@" >/dev/null; }

# Prints a theme file with its top-level fields replaced by the files of the same name in a folder.
with_choices() {
  awk -v folder="$2" '
    /^    [a-z_]+: / {
      name = $1; sub(":", "", name); value = ""
      while ((getline line < (folder "/" name)) > 0) value = value line
      replaced = value != ""
      if (replaced) print "    " name ": " value ","
    }
    /^\)/ { replaced = 0 }
    !replaced
  ' "$1"
}

for home in "$skel" "$profiles"/*/home; do
  settings="$home/.config/cosmic"
  [ -d "$settings" ] || continue
  theme=com.system76.CosmicTheme
  if [ "$(cat "$settings/$theme.Mode/v1/is_dark")" = true ]; then scheme=Dark; else scheme=Light; fi
  rm -rf "${work:?}/home" && mkdir -p "$work/home/.config/cosmic" && cp -a "$settings/$theme.Mode" "$work/home/.config/cosmic/"
  if appearance export "$work/theme.ron" && with_choices "$work/theme.ron" "$settings/$theme.$scheme.Builder/v2" > "$work/chosen.ron" && appearance import "$work/chosen.ron"; then
    cp -a "$work/home/.config/cosmic/$theme.$scheme" "$work/home/.config/cosmic/$theme.$scheme.Builder" "$settings/"
  else
    echo '::note COSMIC could not prepare the theme, so it starts with its own colours'
  fi
done
