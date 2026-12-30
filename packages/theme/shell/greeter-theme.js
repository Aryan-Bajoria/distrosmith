#!/usr/bin/gjs -m
// Adds the theme's rules to GNOME Shell's own stylesheets. Every GNOME has gjs, but not every one has gresource.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { programArgs } from 'system';

const [target] = programArgs;
const folder = '/org/gnome/shell/theme/';
const theme = Gio.Resource.load('/usr/share/gnome-shell/gnome-shell-theme.gresource');
const [, rules] = GLib.file_get_contents('/usr/share/distrosmith/greeter.css');
const text = (bytes) => new TextDecoder().decode(bytes);

GLib.mkdir_with_parents(target, 0o755);
for (const name of theme.enumerate_children(folder, 0)) {
  if (!/^(gdm|gnome-shell-(dark|light))\.css$/.test(name)) continue;
  const style = theme.lookup_data(folder + name, 0).toArray();
  GLib.file_set_contents(`${target}/${name}`, text(style) + text(rules));
}
