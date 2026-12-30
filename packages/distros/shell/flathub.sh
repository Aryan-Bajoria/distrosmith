#!/bin/sh
flatpak remote-add --system --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
[ ! -s /usr/share/distrosmith/flatpaks ] || xargs flatpak install --system --noninteractive flathub < /usr/share/distrosmith/flatpaks
