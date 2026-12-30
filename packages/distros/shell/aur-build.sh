#!/bin/bash
set -euo pipefail
cd /home/aurbuild
git config --global advice.detachedHead false
declare -A done_packages
fetch() {
  [ -d "$1" ] && return
  git clone -q --depth 1 "https://aur.archlinux.org/$1.git" "$1" 2>/dev/null && [ -f "$1/PKGBUILD" ] && return
  rm -rf "$1"; git clone -q --depth 1 --single-branch --branch "$1" https://github.com/archlinux/aur.git "$1"
}
build() {
  [ -z "${done_packages[$1]:-}" ] || return 0
  done_packages[$1]=1
  echo "::note Building $1 from the AUR"
  fetch "$1" || { echo "::error $1 is not in the AUR"; exit 1; }
  local dependency
  while read -r dependency; do
    pacman -T "$dependency" >/dev/null 2>&1 || pacman -Sp "$dependency" >/dev/null 2>&1 || build "${dependency%%[<>=]*}"
  done < <(cd "$1" && makepkg --printsrcinfo | sed -n 's/^\t\(depends\|makedepends\|checkdepends\)\(_x86_64\)\? = //p')
  (cd "$1" && makepkg -si --noconfirm --needed --nocheck --noprogressbar)
}
for name in "$@"; do build "$name"; done
