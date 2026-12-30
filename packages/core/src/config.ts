import { DEFAULT_PALETTE, type PalettePair } from './palette.ts';

export const SCHEMA_VERSION = 1;

export type DistroId = 'arch' | 'fedora' | 'mint' | 'ubuntu' | 'nixos' | 'alpine';
export type Arch = 'x86_64' | 'aarch64';
export type Scheme = 'dark' | 'light' | 'auto';
export type Edge = 'top' | 'bottom' | 'left' | 'right';

export interface OsFileSpec {
  path: string;
  content: string;
  mode: string;
}
export interface CommandSpec {
  name: string;
  description: string;
  body: string;
}
export interface ScriptSpec {
  name: string;
  when: ScriptPoint;
  body: string;
}
export interface KeyBinding {
  keys: string;
  action: string;
}
export interface AppRule {
  app: string;
  opacity: number;
  radius: number;
  floating: boolean;
  workspace: number;
  scheme: 'inherit' | 'dark' | 'light';
}
export interface RepoSpec {
  name: string;
  url: string;
  key: string;
}
export type ScriptPoint =
  'after-base' | 'after-packages' | 'before-image' | 'first-boot' | 'first-login' | 'after-install';

export interface Look {
  scheme: Scheme;
  palette: PalettePair;
  gtkTheme: string;
  qtTheme: string;
  iconTheme: string;
  folderColor: 'accent' | 'theme';
  cursorTheme: string;
  cursorSize: number;
  soundTheme: string;
  radius: number;
  gaps: number;
  borderWidth: number;
  panelOpacity: number;
  windowOpacity: number;
  blur: number;
  shadow: number;
  animation: 'none' | 'quick' | 'smooth' | 'springy';
  density: 'compact' | 'normal' | 'roomy';
  buttonSide: 'left' | 'right';
  buttonStyle: 'icons' | 'dots' | 'none';
  fonts: { ui: string; mono: string; size: number; hinting: 'none' | 'slight' | 'full'; subpixel: boolean };
  wallpaper: { kind: 'generated' | 'file' | 'url'; pattern: string; seed: number; data: string; url: string };
  lock: {
    clock: 'large' | 'small' | 'none';
    background: 'wallpaper' | 'solid';
    blur: number;
    message: string;
  };
  greeter: {
    layout: 'center' | 'left' | 'minimal';
    userList: boolean;
    clock: boolean;
    background: 'wallpaper' | 'solid';
  };
  bootMenu: { layout: 'list' | 'center' | 'text'; background: 'wallpaper' | 'solid'; timeout: number };
  splash: { style: 'spinner' | 'bar' | 'pulse' | 'dots' | 'none'; mark: string };
  fileManager: {
    view: 'icons' | 'list';
    hidden: boolean;
    iconSize: 'small' | 'medium' | 'large';
    singleClick: boolean;
  };
  appRules: AppRule[];
  css: { gtk: string; bar: string };
  imported: ImportedTheme[];
  /** Imported themes that replace a generated one, for the kinds without an option of their own. */
  adopted: Partial<Record<ImportedTheme['kind'], string>>;
}

export interface ImportedTheme {
  id: string;
  name: string;
  kind:
    | 'gtk'
    | 'icons'
    | 'cursors'
    | 'kvantum'
    | 'color-scheme'
    | 'plasma'
    | 'aurorae'
    | 'wallpaper'
    | 'sounds'
    | 'grub'
    | 'plymouth'
    | 'sddm'
    | 'gnome-extension'
    | 'palette';
  source: string;
  url: string;
  sha256: string;
  directory: string;
}

export interface LookProfile {
  name: string;
  look: Look;
}

export interface DistroConfig {
  schema: number;
  identity: {
    name: string;
    id: string;
    version: string;
    codename: string;
    url: string;
    hostname: string;
    locale: string;
    timezone: string;
    keyboard: string;
  };
  base: {
    distro: DistroId;
    release: string;
    arch: Arch;
    model: 'mutable' | 'immutable';
    mirror: string;
    snapshot: string;
    /** An existing ISO to change instead of building from packages. */ image: string;
    imageSystem: string;
  };
  desktop: { primary: string; extra: string[] };
  look: Look;
  profiles: LookProfile[];
  shell: {
    suite: string;
    bar: string;
    barPosition: Edge;
    barHeight: number;
    barFloating: boolean;
    barLeft: string[];
    barCenter: string[];
    barRight: string[];
    dock: string;
    dockPosition: Edge;
    dockSize: number;
    dockAutohide: boolean;
    pinned: string[];
    launcher: string;
    notifications: string;
    notificationPosition: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    locker: string;
    clipboard: string;
    screenshot: string;
    wallpaperTool: string;
    osd: string;
    widgets: string[];
    workspaces: number;
    layout: 'dwindle' | 'master' | 'scrolling';
    focusFollowsMouse: boolean;
    naturalScroll: boolean;
    keybindings: KeyBinding[];
    autostart: string[];
  };
  system: {
    kernel: string;
    kernelParams: string[];
    modules: string[];
    blockedModules: string[];
    sysctl: Record<string, string>;
    bootloader: string;
    displayManager: string;
    audio: string;
    filesystem: string;
    swap: 'zram' | 'file' | 'none';
    swapSize: number;
    encryption: boolean;
    network: string;
    dns: 'automatic' | 'cloudflare' | 'quad9';
    firewall: string;
    power: string;
    gpu: string[];
    firmware: boolean;
    microcode: boolean;
    bluetooth: boolean;
    printing: boolean;
    security: string;
    snapshots: boolean;
    enableServices: string[];
    disableServices: string[];
  };
  software: {
    apps: string[];
    packages: string[];
    remove: string[];
    flatpaks: string[];
    flathub: boolean;
    store: string;
    communityHelper: string;
    repos: RepoSpec[];
    codecs: boolean;
    autoUpdates: 'off' | 'security' | 'all';
  };
  development: { toolchains: string[]; containers: string[]; tools: string[] };
  terminal: {
    emulator: string;
    shell: string;
    prompt: string;
    editor: string;
    fetch: string;
    motd: string;
    replacements: string[];
    aliases: Record<string, string>;
    env: Record<string, string>;
    commands: CommandSpec[];
  };
  users: {
    live: string;
    groups: string[];
    sudo: 'password' | 'nopasswd';
    autologin: boolean;
    rootLogin: boolean;
  };
  advanced: { files: OsFileSpec[]; scripts: ScriptSpec[] };
  installer: {
    mode: 'graphical' | 'text' | 'unattended' | 'none';
    disk: string;
    user: string;
    passwordHash: string;
  };
  image: {
    live: boolean;
    label: string;
    compression: 'zstd' | 'xz' | 'lz4' | 'gzip';
    level: number;
    reproducible: boolean;
    epoch: number;
    bios: boolean;
    uefi: boolean;
    checksum: 'sha256' | 'sha512';
  };
}

export const DEFAULT_CONFIG: DistroConfig = {
  schema: SCHEMA_VERSION,
  identity: {
    name: 'My Linux',
    id: 'my-linux',
    version: '1.0',
    codename: '',
    url: '',
    hostname: 'my-linux',
    locale: 'en_US.UTF-8',
    timezone: 'UTC',
    keyboard: 'us',
  },
  base: {
    distro: 'ubuntu',
    release: '26.04',
    arch: 'x86_64',
    model: 'mutable',
    mirror: '',
    snapshot: '',
    image: '',
    imageSystem: '',
  },
  desktop: { primary: 'gnome', extra: [] },
  look: {
    scheme: 'dark',
    palette: DEFAULT_PALETTE,
    gtkTheme: 'generated',
    qtTheme: 'generated',
    iconTheme: 'papirus',
    folderColor: 'accent',
    cursorTheme: 'generated',
    cursorSize: 24,
    soundTheme: 'generated-soft',
    radius: 12,
    gaps: 8,
    borderWidth: 2,
    panelOpacity: 0.86,
    windowOpacity: 1,
    blur: 8,
    shadow: 24,
    animation: 'smooth',
    density: 'normal',
    buttonSide: 'right',
    buttonStyle: 'icons',
    fonts: { ui: 'inter', mono: 'jetbrains-mono', size: 11, hinting: 'slight', subpixel: false },
    wallpaper: { kind: 'generated', pattern: 'dunes', seed: 7, data: '', url: '' },
    lock: { clock: 'large', background: 'wallpaper', blur: 12, message: '' },
    greeter: { layout: 'center', userList: true, clock: true, background: 'wallpaper' },
    bootMenu: { layout: 'list', background: 'wallpaper', timeout: 5 },
    splash: { style: 'spinner', mark: 'ring' },
    fileManager: { view: 'icons', hidden: false, iconSize: 'medium', singleClick: false },
    appRules: [],
    css: { gtk: '', bar: '' },
    imported: [],
    adopted: {},
  },
  profiles: [],
  shell: {
    suite: 'none',
    bar: 'auto',
    barPosition: 'top',
    barHeight: 34,
    barFloating: false,
    barLeft: ['workspaces', 'title'],
    barCenter: ['clock'],
    barRight: ['tray', 'volume', 'network', 'battery', 'power'],
    dock: 'auto',
    dockPosition: 'bottom',
    dockSize: 48,
    dockAutohide: false,
    pinned: ['files', 'browser', 'terminal'],
    launcher: 'auto',
    notifications: 'auto',
    notificationPosition: 'top-right',
    locker: 'auto',
    clipboard: 'auto',
    screenshot: 'auto',
    wallpaperTool: 'auto',
    osd: 'auto',
    widgets: [],
    workspaces: 5,
    layout: 'dwindle',
    focusFollowsMouse: true,
    naturalScroll: true,
    keybindings: [
      { keys: 'SUPER+Return', action: 'terminal' },
      { keys: 'SUPER+D', action: 'launcher' },
      { keys: 'SUPER+E', action: 'files' },
      { keys: 'SUPER+B', action: 'browser' },
      { keys: 'SUPER+Q', action: 'close' },
      { keys: 'SUPER+F', action: 'fullscreen' },
      { keys: 'SUPER+V', action: 'float' },
      { keys: 'SUPER+L', action: 'lock' },
      { keys: 'SUPER+SHIFT+S', action: 'screenshot' },
      { keys: 'SUPER+SHIFT+E', action: 'exit' },
    ],
    autostart: [],
  },
  system: {
    kernel: 'default',
    kernelParams: ['quiet', 'splash'],
    modules: [],
    blockedModules: [],
    sysctl: {},
    bootloader: 'grub',
    displayManager: 'auto',
    audio: 'pipewire',
    filesystem: 'btrfs',
    swap: 'zram',
    swapSize: 4,
    encryption: false,
    network: 'networkmanager',
    dns: 'automatic',
    firewall: 'auto',
    power: 'power-profiles',
    gpu: ['mesa'],
    firmware: true,
    microcode: true,
    bluetooth: true,
    printing: false,
    security: 'auto',
    snapshots: true,
    enableServices: [],
    disableServices: [],
  },
  software: {
    apps: ['firefox'],
    packages: [],
    remove: [],
    flatpaks: [],
    flathub: true,
    store: 'auto',
    communityHelper: 'none',
    repos: [],
    codecs: true,
    autoUpdates: 'security',
  },
  development: { toolchains: [], containers: [], tools: ['git'] },
  terminal: {
    emulator: 'auto',
    shell: 'bash',
    prompt: 'none',
    editor: 'nano',
    fetch: 'none',
    motd: '',
    replacements: [],
    aliases: { ll: 'ls -lah' },
    env: {},
    commands: [],
  },
  users: {
    live: 'live',
    groups: ['wheel', 'video', 'audio', 'input'],
    sudo: 'password',
    autologin: true,
    rootLogin: false,
  },
  advanced: { files: [], scripts: [] },
  installer: { mode: 'graphical', disk: '', user: '', passwordHash: '' },
  image: {
    live: true,
    label: '',
    compression: 'zstd',
    level: 15,
    reproducible: true,
    epoch: 1767225600,
    bios: true,
    uefi: true,
    checksum: 'sha256',
  },
};
