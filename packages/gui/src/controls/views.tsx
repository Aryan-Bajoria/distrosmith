import type { Path } from '@distrosmith/core';
import type { ComponentType } from 'react';
import { CursorView, FontView, ProfilesView, SoundsView, ThemePicker, WallpaperView } from './appearance.tsx';
import {
  DesktopsView,
  DistroView,
  KeyboardView,
  LocaleView,
  PasswordView,
  ReleaseView,
  TimezoneView,
} from './base.tsx';
import {
  AppRulesView,
  AppsView,
  CommandsView,
  FilesView,
  KeybindingsView,
  ReposView,
  ScriptsView,
} from './lists.tsx';
import { PaletteView } from './palette.tsx';
import { ImportView } from './themeImport.tsx';

export interface ViewProps<T> {
  value: T;
  onChange: (value: T) => void;
  path: Path;
  label: string;
}

export const VIEWS: Record<string, ComponentType<ViewProps<any>>> = {
  distro: DistroView,
  release: ReleaseView,
  locale: LocaleView,
  timezone: TimezoneView,
  keyboard: KeyboardView,
  desktops: DesktopsView,
  password: PasswordView,
  palette: PaletteView,
  cursorTheme: CursorView,
  wallpaper: WallpaperView,
  sounds: SoundsView,
  import: ImportView,
  profiles: ProfilesView,
  gtkTheme: (props) => (
    <ThemePicker
      {...props}
      imported="gtk"
      first={[
        { value: 'generated', label: 'From palette', summary: 'GTK 3, GTK 4 and libadwaita in your colours' },
        { value: 'system', label: 'Leave as it is', summary: "The desktop's own theme" },
      ]}
    />
  ),
  iconTheme: (props) => <ThemePicker {...props} kind="icons" imported="icons" first={[]} />,
  fontUi: (props) => <FontView {...props} category="ui" />,
  fontMono: (props) => <FontView {...props} category="mono" />,
  appRules: AppRulesView,
  keybindings: KeybindingsView,
  apps: AppsView,
  repos: ReposView,
  commands: CommandsView,
  files: FilesView,
  scripts: ScriptsView,
};
