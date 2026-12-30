import { SINCE_RESOLUTE } from './desktops.ts';
import type { Component, Kind } from './types.ts';

type Entry = Omit<Component, 'kind'>;
const of = (kind: Kind, entries: Entry[]): Component[] => entries.map((entry) => ({ kind, ...entry }));

const app = (
  id: string,
  name: string,
  category: string,
  size: number,
  summary: string,
  pkg: Component['pkg'],
  extra: Partial<Entry> = {},
): Entry => ({ id, name, category, size, summary, pkg, ...extra });

const flatpak = (id: string) => `flatpak:${id}`;

const apps = of('app', [
  app('firefox', 'Firefox', 'Internet', 260, 'Web browser', {
    '*': 'firefox',
    ubuntu: 'mozilla:firefox',
    mint: 'firefox',
  }),
  app('chromium', 'Chromium', 'Internet', 350, 'Web browser', {
    '*': 'chromium',
    ubuntu: flatpak('org.chromium.Chromium'),
    mint: 'chromium',
  }),
  app('brave', 'Brave', 'Internet', 380, 'Browser with built-in ad blocking', {
    '*': flatpak('com.brave.Browser'),
    nixos: 'brave',
  }),
  app('thunderbird', 'Thunderbird', 'Internet', 250, 'Mail and calendar', {
    '*': 'thunderbird',
    ubuntu: flatpak('org.mozilla.Thunderbird'),
    mint: 'thunderbird',
  }),
  app('qbittorrent', 'qBittorrent', 'Internet', 40, 'Torrent client', 'qbittorrent'),
  app(
    'discord',
    'Discord',
    'Internet',
    300,
    'Voice and text chat',
    { '*': flatpak('com.discordapp.Discord'), arch: 'discord', nixos: 'discord' },
    { nonfree: true },
  ),
  app('signal', 'Signal', 'Internet', 400, 'Private messenger', {
    '*': flatpak('org.signal.Signal'),
    arch: 'signal-desktop',
    nixos: 'signal-desktop',
  }),
  app('libreoffice', 'LibreOffice', 'Office', 700, 'Documents, spreadsheets and slides', {
    arch: 'libreoffice-fresh',
    fedora: 'libreoffice-writer libreoffice-calc libreoffice-impress',
    ubuntu: 'libreoffice',
    alpine: 'libreoffice',
    nixos: 'libreoffice',
  }),
  app('onlyoffice', 'ONLYOFFICE', 'Office', 900, 'Office suite with close Microsoft compatibility', {
    '*': flatpak('org.onlyoffice.desktopeditors'),
    nixos: 'onlyoffice-desktopeditors',
  }),
  app(
    'obsidian',
    'Obsidian',
    'Office',
    350,
    'Linked notes',
    { '*': flatpak('md.obsidian.Obsidian'), arch: 'obsidian', nixos: 'obsidian' },
    { nonfree: true },
  ),
  app('evince', 'Document viewer', 'Office', 15, 'PDF reader', { '*': 'evince' }),
  app('gimp', 'GIMP', 'Creative', 250, 'Image editor', 'gimp'),
  app('krita', 'Krita', 'Creative', 350, 'Digital painting', 'krita'),
  app('inkscape', 'Inkscape', 'Creative', 250, 'Vector drawing', 'inkscape'),
  app('blender', 'Blender', 'Creative', 800, '3D modelling and animation', 'blender'),
  app('kdenlive', 'Kdenlive', 'Creative', 300, 'Video editor', {
    '*': 'kdenlive',
    nixos: 'kdePackages.kdenlive',
  }),
  app('audacity', 'Audacity', 'Creative', 60, 'Audio editor', 'audacity'),
  app('obs', 'OBS Studio', 'Creative', 120, 'Recording and streaming', 'obs-studio'),
  app('vlc', 'VLC', 'Media', 80, 'Media player', { '*': 'vlc', arch: 'vlc vlc-plugins-all' }),
  app('mpv', 'mpv', 'Media', 30, 'Lightweight media player', 'mpv'),
  app(
    'spotify',
    'Spotify',
    'Media',
    350,
    'Music streaming',
    { '*': flatpak('com.spotify.Client'), nixos: 'spotify' },
    { nonfree: true },
  ),
  app(
    'steam',
    'Steam',
    'Games',
    600,
    'Game store and launcher',
    { '*': flatpak('com.valvesoftware.Steam'), nixos: '' },
    { nonfree: true, nixos: ['programs.steam.enable = true;'] },
  ),
  app('heroic', 'Heroic', 'Games', 400, 'Epic, GOG and Amazon games', {
    '*': flatpak('com.heroicgameslauncher.hgl'),
    nixos: 'heroic',
  }),
  app('lutris', 'Lutris', 'Games', 60, 'Launcher for games from many sources', {
    '*': 'lutris',
    ubuntu: flatpak('net.lutris.Lutris'),
    alpine: flatpak('net.lutris.Lutris'),
  }),
  app('retroarch', 'RetroArch', 'Games', 80, 'Emulator front end', {
    '*': 'retroarch',
    fedora: flatpak('org.libretro.RetroArch'),
  }),
  app(
    'gamemode',
    'GameMode',
    'Games',
    2,
    'Performance settings while a game runs',
    { '*': 'gamemode', nixos: '' },
    { nixos: ['programs.gamemode.enable = true;'] },
  ),
  app('mangohud', 'MangoHud', 'Games', 8, 'Frame rate and temperature overlay', { '*': 'mangohud' }),
  app('keepassxc', 'KeePassXC', 'Utilities', 40, 'Password manager', 'keepassxc'),
  app('gparted', 'GParted', 'Utilities', 10, 'Partition editor', 'gparted'),
  app('baobab', 'Disk usage', 'Utilities', 3, 'Shows what fills a disk', 'baobab'),
  app('file-roller', 'Archive manager', 'Utilities', 5, 'Opens and creates archives', 'file-roller'),
  app('timeshift', 'Timeshift', 'Utilities', 8, 'System snapshots', { '*': 'timeshift', alpine: null }),
  app(
    'virt-manager',
    'Virtual Machine Manager',
    'Utilities',
    300,
    'Create and run virtual machines',
    {
      arch: 'virt-manager qemu-desktop libvirt dnsmasq',
      fedora: 'virt-manager libvirt qemu-kvm',
      ubuntu: 'virt-manager libvirt-daemon-system qemu-system-x86',
      alpine: 'virt-manager libvirt-daemon qemu-system-x86_64',
      nixos: '',
    },
    {
      services: ['libvirtd'],
      openrc: ['libvirtd'],
      nixos: ['programs.virt-manager.enable = true;', 'virtualisation.libvirtd.enable = true;'],
    },
  ),
  app('syncthing', 'Syncthing', 'Utilities', 30, 'Keep folders in sync between devices', 'syncthing'),
]);

const stores = of('store', [
  {
    id: 'gnome-software',
    name: 'GNOME Software',
    summary: 'Install applications and updates',
    size: 30,
    pkg: {
      arch: 'gnome-software',
      fedora: 'gnome-software',
      ubuntu: 'gnome-software gnome-software-plugin-flatpak',
      alpine: 'gnome-software gnome-software-plugin-flatpak gnome-software-plugin-apk',
      nixos: 'gnome-software',
    },
  },
  {
    id: 'discover',
    name: 'Discover',
    summary: 'KDE software centre',
    size: 25,
    pkg: {
      arch: 'discover flatpak-kcm',
      fedora: 'plasma-discover plasma-discover-flatpak',
      ubuntu: 'plasma-discover plasma-discover-backend-flatpak',
      alpine: 'discover discover-backend-flatpak',
      nixos: 'kdePackages.discover',
    },
  },
  {
    id: 'cosmic-store',
    name: 'COSMIC Store',
    summary: 'Software centre from COSMIC',
    size: 20,
    desktops: ['cosmic'],
    pkg: { '*': 'cosmic-store', ubuntu: null },
  },
  {
    id: 'bazaar',
    name: 'Bazaar',
    summary: 'Fast Flathub storefront',
    size: 40,
    pkg: { '*': flatpak('io.github.kolunmi.Bazaar') },
  },
  {
    id: 'mintinstall',
    name: 'Software Manager',
    summary: 'Linux Mint software centre',
    size: 10,
    pkg: { '*': null, mint: 'mintinstall mintupdate' },
  },
]);

const helpers = of('helper', [
  {
    id: 'paru',
    name: 'paru',
    summary: 'AUR helper with review',
    size: 12,
    community: true,
    pkg: { '*': null, arch: 'aur:paru-bin' },
  },
  {
    id: 'yay',
    name: 'yay',
    summary: 'AUR helper',
    size: 12,
    community: true,
    pkg: { '*': null, arch: 'aur:yay-bin' },
  },
]);

const terminals = of('terminal', [
  { id: 'kitty', name: 'kitty', summary: 'GPU terminal with images and tabs', size: 30, pkg: 'kitty' },
  {
    id: 'ghostty',
    name: 'Ghostty',
    summary: 'Fast native terminal',
    size: 45,
    releases: SINCE_RESOLUTE,
    pkg: { '*': 'ghostty', fedora: 'copr:scottames/ghostty:ghostty', alpine: null },
  },
  { id: 'foot', name: 'foot', summary: 'Small Wayland terminal', session: 'wayland', size: 2, pkg: 'foot' },
  { id: 'alacritty', name: 'Alacritty', summary: 'Minimal GPU terminal', size: 8, pkg: 'alacritty' },
  {
    id: 'gnome-console',
    name: 'GNOME Console',
    summary: 'Simple GNOME terminal',
    size: 3,
    pkg: 'gnome-console',
  },
  {
    id: 'gnome-terminal',
    name: 'GNOME Terminal',
    summary: 'Profiles and tabs',
    size: 6,
    pkg: 'gnome-terminal',
  },
  {
    id: 'konsole',
    name: 'Konsole',
    summary: 'KDE terminal',
    size: 12,
    pkg: { '*': 'konsole', nixos: 'kdePackages.konsole' },
  },
  {
    id: 'xfce4-terminal',
    name: 'Xfce Terminal',
    summary: 'Light GTK terminal',
    size: 4,
    pkg: 'xfce4-terminal',
  },
  {
    id: 'mate-terminal',
    name: 'MATE Terminal',
    summary: 'Classic tabs and profiles',
    size: 4,
    pkg: 'mate-terminal',
  },
  {
    id: 'qterminal',
    name: 'QTerminal',
    summary: 'Light Qt terminal',
    size: 3,
    pkg: { '*': 'qterminal', nixos: 'lxqt.qterminal' },
  },
  {
    id: 'cosmic-term',
    name: 'COSMIC Terminal',
    summary: 'Terminal from COSMIC',
    size: 25,
    pkg: { '*': 'cosmic-term', arch: 'cosmic-terminal', ubuntu: null },
  },
]);

const shells = of('shell', [
  {
    id: 'bash',
    name: 'Bash',
    summary: 'Standard shell',
    size: 8,
    pkg: { '*': 'bash bash-completion', nixos: '' },
  },
  {
    id: 'zsh',
    name: 'Zsh',
    summary: 'Suggestions and highlighting included',
    size: 12,
    pkg: { '*': 'zsh zsh-autosuggestions zsh-syntax-highlighting', nixos: '' },
    nixos: [
      'programs.zsh = { enable = true; autosuggestions.enable = true; syntaxHighlighting.enable = true; };',
    ],
  },
  {
    id: 'fish',
    name: 'Fish',
    summary: 'Friendly defaults; its scripts differ from Bash',
    size: 25,
    pkg: { '*': 'fish', nixos: '' },
    nixos: ['programs.fish.enable = true;'],
  },
]);

const prompts = of('prompt', [
  {
    id: 'starship',
    name: 'Starship',
    summary: 'Shows project, branch and language',
    size: 12,
    releases: { ubuntu: { since: '25.04' }, mint: { since: '23' } },
    pkg: { '*': 'starship', fedora: 'copr:atim/starship:starship' },
  },
]);

const editors = of('editor', [
  { id: 'nano', name: 'nano', summary: 'Simple text editor', size: 3, pkg: 'nano' },
  { id: 'vim', name: 'Vim', summary: 'Modal editor', size: 40, pkg: { '*': 'vim', fedora: 'vim-enhanced' } },
  { id: 'neovim', name: 'Neovim', summary: 'Modal editor with Lua plugins', size: 45, pkg: 'neovim' },
  {
    id: 'helix',
    name: 'Helix',
    summary: 'Modal editor that needs no plugins',
    size: 200,
    releases: SINCE_RESOLUTE,
    pkg: { '*': 'helix', ubuntu: 'hx', mint: null },
  },
  { id: 'micro', name: 'micro', summary: 'Uses common shortcuts such as Ctrl+S', size: 12, pkg: 'micro' },
]);

const fetchers = of('fetch', [
  {
    id: 'fastfetch',
    name: 'fastfetch',
    summary: 'System summary when a terminal opens',
    size: 3,
    releases: { ubuntu: { since: '25.04' }, mint: { since: '23' } },
    pkg: 'fastfetch',
  },
]);

const replacements = of('replacement', [
  {
    id: 'eza',
    name: 'eza',
    summary: 'ls with colours, icons and git status',
    size: 2,
    pkg: { '*': 'eza', fedora: null },
  },
  { id: 'bat', name: 'bat', summary: 'cat with syntax highlighting', size: 6, pkg: 'bat' },
  { id: 'ripgrep', name: 'ripgrep', summary: 'Faster grep, as rg', size: 5, pkg: 'ripgrep' },
  {
    id: 'fd',
    name: 'fd',
    summary: 'Simpler find',
    size: 4,
    pkg: { '*': 'fd', fedora: 'fd-find', ubuntu: 'fd-find' },
  },
  { id: 'zoxide', name: 'zoxide', summary: 'cd that learns, as z', size: 2, pkg: 'zoxide' },
  { id: 'fzf', name: 'fzf', summary: 'Fuzzy search for files and history', size: 4, pkg: 'fzf' },
  { id: 'btop', name: 'btop', summary: 'Process and resource monitor', size: 2, pkg: 'btop' },
]);

const toolchains = of('toolchain', [
  {
    id: 'c',
    name: 'C and C++',
    summary: 'GCC, make and CMake',
    size: 350,
    pkg: {
      arch: 'base-devel cmake gdb',
      fedora: 'gcc gcc-c++ make cmake gdb',
      ubuntu: 'build-essential cmake gdb',
      alpine: 'build-base cmake gdb',
      nixos: 'gcc gnumake cmake gdb',
    },
  },
  {
    id: 'python',
    name: 'Python',
    summary: 'Python 3, pip and virtual environments',
    size: 90,
    pkg: {
      arch: 'python python-pip python-virtualenv',
      fedora: 'python3 python3-pip python3-virtualenv',
      ubuntu: 'python3 python3-pip python3-venv',
      alpine: 'python3 py3-pip py3-virtualenv',
      nixos: 'python3 python3Packages.pip python3Packages.virtualenv',
    },
  },
  {
    id: 'node',
    name: 'JavaScript',
    summary: 'Node.js and npm',
    size: 120,
    pkg: {
      arch: 'nodejs npm',
      fedora: 'nodejs npm',
      ubuntu: 'nodejs npm',
      alpine: 'nodejs npm',
      nixos: 'nodejs',
    },
  },
  {
    id: 'rust',
    name: 'Rust',
    summary: 'Compiler and Cargo',
    size: 500,
    pkg: {
      arch: 'rust',
      fedora: 'rust cargo',
      ubuntu: 'rustc cargo',
      alpine: 'rust cargo',
      nixos: 'rustc cargo',
    },
  },
  {
    id: 'go',
    name: 'Go',
    summary: 'Go compiler',
    size: 230,
    pkg: { arch: 'go', fedora: 'golang', ubuntu: 'golang', alpine: 'go', nixos: 'go' },
  },
  {
    id: 'java',
    name: 'Java',
    summary: 'Current OpenJDK',
    size: 320,
    pkg: {
      arch: 'jdk-openjdk',
      fedora: 'java-latest-openjdk-devel',
      ubuntu: 'default-jdk',
      alpine: 'openjdk21',
      nixos: 'jdk',
    },
  },
  { id: 'ruby', name: 'Ruby', summary: 'Ruby interpreter', size: 40, pkg: { '*': 'ruby' } },
  {
    id: 'php',
    name: 'PHP',
    summary: 'PHP and Composer',
    size: 40,
    pkg: {
      arch: 'php composer',
      fedora: 'php-cli composer',
      ubuntu: 'php-cli composer',
      alpine: 'php composer',
      nixos: 'php phpPackages.composer',
    },
  },
]);

const containers = of('container', [
  {
    id: 'podman',
    name: 'Podman',
    summary: 'Containers without a background service',
    size: 90,
    pkg: { '*': 'podman', nixos: '' },
    nixos: ['virtualisation.podman.enable = true;'],
  },
  {
    id: 'docker',
    name: 'Docker',
    summary: 'Docker engine and Compose',
    size: 250,
    services: ['docker'],
    openrc: ['docker'],
    pkg: {
      arch: 'docker docker-compose',
      fedora: 'moby-engine docker-compose',
      ubuntu: 'docker.io docker-compose-v2',
      alpine: 'docker docker-cli-compose',
      nixos: '',
    },
    nixos: ['virtualisation.docker.enable = true;'],
  },
  {
    id: 'distrobox',
    name: 'Distrobox',
    summary: 'Run other distributions inside this one',
    size: 1,
    requires: ['podman'],
    pkg: 'distrobox',
  },
]);

const tools = of('tool', [
  { id: 'git', name: 'Git', summary: 'Version control', size: 45, pkg: 'git' },
  {
    id: 'gh',
    name: 'GitHub CLI',
    summary: 'Work with GitHub from a terminal',
    size: 40,
    pkg: { '*': 'gh', arch: 'github-cli', alpine: 'github-cli' },
  },
  {
    id: 'lazygit',
    name: 'lazygit',
    summary: 'Git in a text interface',
    size: 18,
    releases: { ubuntu: { since: '25.10' }, mint: { since: '23' } },
    pkg: { '*': 'lazygit', fedora: null },
  },
  {
    id: 'vscodium',
    name: 'VSCodium',
    summary: 'Visual Studio Code without telemetry',
    size: 420,
    pkg: { '*': flatpak('com.vscodium.codium'), nixos: 'vscodium' },
  },
  {
    id: 'zed',
    name: 'Zed',
    summary: 'Fast collaborative editor',
    size: 300,
    pkg: { '*': flatpak('dev.zed.Zed'), arch: 'zed', nixos: 'zed-editor' },
  },
  { id: 'emacs', name: 'Emacs', summary: 'Extensible editor', size: 160, pkg: 'emacs' },
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    summary: 'Database server',
    size: 60,
    pkg: { '*': 'postgresql', fedora: 'postgresql-server', nixos: '' },
    nixos: ['services.postgresql.enable = true;'],
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    summary: 'Embedded database tools',
    size: 3,
    pkg: { '*': 'sqlite', ubuntu: 'sqlite3' },
  },
  {
    id: 'nix',
    name: 'Nix',
    summary: 'Per-project environments on any distribution',
    size: 120,
    pkg: { arch: 'nix', fedora: 'nix', ubuntu: 'nix-bin', alpine: 'nix', nixos: '' },
  },
]);

/** Applications that count as the web browser, the preferred one first. */
export const BROWSERS = ['firefox', 'chromium', 'brave'];

export const SOFTWARE: Component[] = [
  ...apps,
  ...stores,
  ...helpers,
  ...terminals,
  ...shells,
  ...prompts,
  ...editors,
  ...fetchers,
  ...replacements,
  ...toolchains,
  ...containers,
  ...tools,
];
