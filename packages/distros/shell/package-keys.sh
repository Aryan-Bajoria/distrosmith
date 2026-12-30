#!/bin/sh
# Gives this system its own package signing key. The current keys stay usable until the new ones are ready.
set -eu
keys=/etc/pacman.d/gnupg
rm -rf "$keys.new"
cp -a "$keys" "$keys.new"
pacman-key --gpgdir "$keys.new" --init
pacman-key --gpgdir "$keys.new" --populate archlinux
gpgconf --homedir "$keys.new" --kill all
mv "$keys" "$keys.old"
mv "$keys.new" "$keys"
rm -rf "$keys.old"
