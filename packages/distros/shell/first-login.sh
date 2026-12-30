#!/bin/sh
state="${XDG_STATE_HOME:-$HOME/.local/state}/distrosmith-first-login"
[ -e "$state" ] && exit 0
for script in /usr/share/distrosmith/first-login.d/*; do /bin/bash "$script"; done
mkdir -p "$(dirname "$state")" && touch "$state"
