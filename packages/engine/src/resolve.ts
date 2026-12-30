import {
  availability,
  findComponent,
  packagesFor,
  type Component,
  type Kind,
  type Slot,
} from '@distrosmith/catalog';
import type { DistroConfig, Path } from '@distrosmith/core';
import { createContext, hasDesktop, isOpenRc, type Context } from './context.ts';

export interface Selection {
  component: Component;
  reason: string;
  path: Path;
  automatic: boolean;
}
/** Decides which build stage installs a package, so that changing an application does not reinstall the base. */
export type PackageGroup = 'base' | 'desktop' | 'apps';
export interface PackageRequest {
  source: string;
  origin: string;
  name: string;
  reason: string;
  group: PackageGroup;
}
export interface Unavailable {
  component: Component | { id: string; name: string };
  path: Path;
  reason: string;
}

export interface Resolution {
  context: Context;
  selections: Selection[];
  packages: PackageRequest[];
  services: string[];
  nixos: string[];
  unavailable: Unavailable[];
  estimate: SizeEstimate;
}

export interface SizeEstimate {
  installed: number;
  image: number;
  perKind: Array<{ label: string; size: number }>;
}

/** Parses `aur:name`, `copr:owner/project:name` or a plain name. */
export function parsePackage(spec: string, reason: string, group: PackageGroup = 'apps'): PackageRequest {
  const parts = spec.split(':');
  const name = parts.at(-1)!;
  const [source = 'repo', origin = ''] = parts.slice(0, -1);
  return { source, origin, name, reason, group };
}

const BASE_KINDS = new Set<Kind>([
  'kernel',
  'bootloader',
  'filesystem',
  'network',
  'firewall',
  'security',
  'power',
]);
const APP_KINDS = new Set<Kind>([
  'app',
  'toolchain',
  'container',
  'tool',
  'helper',
  'shell',
  'prompt',
  'editor',
  'fetch',
  'replacement',
]);
const groupOf = (kind: Kind): PackageGroup =>
  BASE_KINDS.has(kind) ? 'base' : APP_KINDS.has(kind) ? 'apps' : 'desktop';

type Request = {
  id: string;
  kind: Kind;
  path: Path;
  reason: string;
  automatic?: boolean;
  /** Left out quietly where it is not packaged. */ optional?: boolean;
};

const SLOT_PATHS: Record<Slot, Path> = {
  bar: 'shell.bar',
  dock: 'shell.dock',
  launcher: 'shell.launcher',
  notifications: 'shell.notifications',
  locker: 'shell.locker',
  clipboard: 'shell.clipboard',
  screenshot: 'shell.screenshot',
  wallpaperTool: 'shell.wallpaperTool',
  osd: 'shell.osd',
  displayManager: 'system.displayManager',
  terminal: 'terminal.emulator',
  store: 'software.store',
};

const NOT_COMPONENTS = new Set(['none', 'builtin', 'suite', 'auto', 'theme', 'generated']);

/** Desktops whose own panel manages connections. */
const OWN_NETWORK_MENU = new Set(['gnome', 'kde', 'cosmic', 'cinnamon']);

function requested(context: Context): Request[] {
  const { config, slots, primary } = context;
  const { system, look, terminal, software, development, shell } = config;
  const one = (id: string, kind: Kind, path: Path, reason = 'You chose it'): Request => ({
    id,
    kind,
    path,
    reason,
  });
  const many = (ids: string[], kind: Kind, path: Path) => ids.map((id) => one(id, kind, path));

  const requests: Request[] = [
    one(system.kernel, 'kernel', 'system.kernel'),
    one(system.bootloader, 'bootloader', 'system.bootloader'),
    one(system.filesystem, 'filesystem', 'system.filesystem'),
    one(system.network, 'network', 'system.network'),
    one(defaultFirewall(context), 'firewall', 'system.firewall'),
    one(defaultSecurity(context), 'security', 'system.security'),
    one(system.power, 'power', 'system.power'),
    one(terminal.shell, 'shell', 'terminal.shell'),
    one(terminal.prompt, 'prompt', 'terminal.prompt'),
    one(terminal.editor, 'editor', 'terminal.editor'),
    one(terminal.fetch, 'fetch', 'terminal.fetch'),
    one(software.communityHelper, 'helper', 'software.communityHelper'),
    ...many(terminal.replacements, 'replacement', 'terminal.replacements'),
    ...many(development.toolchains, 'toolchain', 'development.toolchains'),
    ...many(development.containers, 'container', 'development.containers'),
    ...many(development.tools, 'tool', 'development.tools'),
  ];
  if (!hasDesktop(context)) return requests;

  for (const slot of Object.keys(SLOT_PATHS) as Slot[]) {
    const automatic = NOT_COMPONENTS.has(slots[slot]) || !chosenExplicitly(config, slot);
    requests.push({
      id: slots[slot],
      kind: slot,
      path: SLOT_PATHS[slot],
      reason: automatic ? `Default for ${primary.name}` : 'You chose it',
      automatic,
    });
  }
  requests.push(
    one(shell.suite, 'suite', 'shell.suite'),
    one(system.audio, 'audio', 'system.audio'),
    one(look.iconTheme, 'icons', 'look.iconTheme'),
    one(look.cursorTheme, 'cursors', 'look.cursorTheme'),
    one(look.fonts.ui, 'font', 'look.fonts.ui'),
    one(look.fonts.mono, 'font', 'look.fonts.mono'),
    { ...one('emoji', 'font', 'look.fonts.ui', 'Colour emoji everywhere'), automatic: true },
    { ...one('symbols', 'font', 'look.fonts.mono', 'Icons in bars and prompts'), automatic: true },
    {
      ...one(
        look.qtTheme === 'kvantum' ? 'kvantum' : 'qtct',
        'qtTheme',
        'look.qtTheme',
        'Carries the palette into Qt programs',
      ),
      automatic: true,
      optional: look.qtTheme !== 'kvantum',
    },
    ...(system.network === 'networkmanager' && !OWN_NETWORK_MENU.has(primary.id)
      ? [
          {
            ...one('network-tray', 'support', 'system.network', 'Network menu in the panel'),
            automatic: true,
          },
        ]
      : []),
    ...many(shell.widgets, 'widget', 'shell.widgets'),
    ...many(system.gpu, 'gpu', 'system.gpu'),
    ...many(software.apps, 'app', 'software.apps'),
  );
  return requests;
}

const chosenExplicitly = (config: DistroConfig, slot: Slot): boolean => {
  const [section, key] = SLOT_PATHS[slot].split('.') as [keyof DistroConfig, string];
  return (config[section] as unknown as Record<string, unknown>)[key] !== 'auto';
};

export const defaultFirewall = ({ config, distro }: Context): string =>
  config.system.firewall !== 'auto'
    ? config.system.firewall
    : {
        fedora: 'firewalld',
        nixos: 'nftables',
        ubuntu: 'ufw',
        mint: 'ufw',
        arch: 'nftables',
        alpine: 'nftables',
      }[distro.id];

export const defaultSecurity = ({ config, distro }: Context): string =>
  config.system.security !== 'auto'
    ? config.system.security
    : {
        fedora: 'selinux',
        nixos: 'none',
        ubuntu: 'apparmor',
        mint: 'apparmor',
        arch: 'none',
        alpine: 'none',
      }[distro.id];

export function resolve(config: DistroConfig, context: Context = createContext(config)): Resolution {
  const { distro, release, desktops } = context;
  const selections = new Map<string, Selection>();
  const unavailable: Unavailable[] = [];

  const add = ({ id, kind, path, reason, automatic = false, optional = false }: Request): void => {
    if (NOT_COMPONENTS.has(id) || id.startsWith('generated') || id.startsWith('imported:')) return;
    const component = findComponent(id, kind) ?? findComponent(id);
    if (!component) return;
    const key = `${component.kind}/${component.id}`;
    if (selections.has(key)) return;
    const offered = availability(component, distro.id, distro.name, release.version);
    if (!offered.ok) {
      if (!optional && !component.optional) unavailable.push({ component, path, reason: offered.reason! });
      return;
    }
    selections.set(key, { component, reason, path, automatic });
    for (const required of component.requires ?? []) {
      const dependency = findComponent(required);
      if (dependency)
        add({
          id: required,
          kind: dependency.kind,
          path,
          reason: `Needed by ${component.name}`,
          automatic: true,
        });
    }
  };

  requested(context).forEach(add);

  const packages: PackageRequest[] = [];
  const nixos: string[] = [];
  for (const desktop of desktops) {
    const offered = availability(desktop, distro.id, distro.name, release.version);
    if (!offered.ok) {
      unavailable.push({
        component: desktop,
        path: desktop === context.primary ? 'desktop.primary' : 'desktop.extra',
        reason: offered.reason!,
      });
      continue;
    }
    packages.push(
      ...packagesFor(desktop.pkg, distro.id)!.map((spec) => parsePackage(spec, desktop.name, 'desktop')),
    );
    nixos.push(...desktop.nixos);
    desktop.requires?.forEach((id) => {
      const component = findComponent(id)!;
      add({
        id,
        kind: component.kind,
        path: 'desktop.primary',
        reason: `Needed by ${desktop.name}`,
        automatic: true,
      });
    });
  }

  for (const { component } of selections.values()) {
    packages.push(
      ...(
        packagesFor((config.base.arch === 'aarch64' && component.armPkg) || component.pkg, distro.id) ?? []
      ).map((spec) => parsePackage(spec, component.name, groupOf(component.kind))),
    );
    if (distro.id === 'nixos') nixos.push(...(component.nixos ?? []));
  }
  packages.push(
    ...config.software.packages.map((spec) => parsePackage(spec, 'Your package list')),
    ...config.software.flatpaks.map((id) => ({
      source: 'flatpak',
      origin: '',
      name: id,
      reason: 'Your Flatpak list',
      group: 'apps' as const,
    })),
    ...basics(context),
  );

  const services = [...selections.values()].flatMap(
    ({ component }) => (isOpenRc(context) ? component.openrc : component.services) ?? [],
  );
  return {
    context,
    unavailable,
    nixos: unique(nixos),
    selections: [...selections.values()],
    packages: uniqueBy(
      packages.filter(({ name }) => !config.software.remove.includes(name)),
      ({ source, name }) => `${source}:${name}`,
    ),
    services: unique(services.filter((service) => !config.system.disableServices.includes(service))),
    estimate: estimateSize(context, [...selections.values()]),
  };
}

/** Kernel packages of Ubuntu and Mint depend on the firmware package. */
export const requiresFirmware = (distro: string): boolean => distro === 'ubuntu' || distro === 'mint';

type OptionalBasics = Record<
  | 'session'
  | 'flatpak'
  | 'firmware'
  | 'microcode'
  | 'bluetooth'
  | 'bluetoothApplet'
  | 'printing'
  | 'zram'
  | 'encryption'
  | 'codecs'
  | 'splash',
  Partial<Record<string, string>>
>;

const OPTIONAL_BASICS: OptionalBasics = {
  /** Compositors load OpenGL ES while running, so no package depends on it. */
  session: {
    arch: 'at-spi2-core rtkit dconf libglvnd',
    fedora: 'at-spi2-core rtkit dconf libglvnd-gles',
    ubuntu: 'at-spi2-core rtkit dconf-cli libgles2',
    mint: 'at-spi2-core rtkit dconf-cli libgles2',
    alpine: 'at-spi2-core rtkit dconf mesa-gles',
    nixos: '',
  },
  flatpak: { '*': 'flatpak', nixos: '' },
  firmware: {
    arch: 'linux-firmware',
    fedora: 'linux-firmware',
    ubuntu: 'linux-firmware',
    alpine: 'linux-firmware',
    nixos: '',
  },
  microcode: {
    arch: 'intel-ucode amd-ucode',
    fedora: 'microcode_ctl',
    ubuntu: 'intel-microcode amd64-microcode',
    alpine: 'intel-ucode amd-ucode',
    nixos: '',
  },
  bluetooth: { '*': 'bluez', arch: 'bluez bluez-utils', nixos: '' },
  bluetoothApplet: {
    '*': 'blueman',
    fedora: 'blueman gobject-introspection',
    alpine: 'blueman libpulse-mainloop-glib',
    nixos: '',
  },
  printing: {
    arch: 'cups system-config-printer',
    fedora: 'cups system-config-printer',
    ubuntu: 'cups system-config-printer',
    alpine: 'cups system-config-printer',
    nixos: '',
  },
  zram: {
    arch: 'zram-generator',
    fedora: 'zram-generator',
    ubuntu: 'systemd-zram-generator',
    alpine: 'zram-init',
    nixos: '',
  },
  encryption: {
    arch: 'cryptsetup',
    fedora: 'cryptsetup',
    ubuntu: 'cryptsetup cryptsetup-initramfs',
    alpine: 'cryptsetup',
    nixos: 'cryptsetup',
  },
  codecs: {
    arch: 'gst-plugins-good gst-plugins-bad gst-plugins-ugly gst-libav',
    fedora: 'gstreamer1-plugins-good gstreamer1-plugins-bad-free gstreamer1-plugin-openh264',
    ubuntu: 'gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-plugins-ugly gstreamer1.0-libav',
    alpine: 'gst-plugins-good gst-plugins-bad gst-plugins-ugly gst-libav',
    nixos: 'gst_all_1.gst-plugins-good gst_all_1.gst-libav',
  },
  splash: {
    arch: 'plymouth',
    fedora: 'plymouth plymouth-plugin-script',
    ubuntu: 'plymouth plymouth-label',
    alpine: 'plymouth',
    nixos: '',
  },
};

const DESKTOP_BASICS = new Set<keyof OptionalBasics>([
  'session',
  'flatpak',
  'bluetooth',
  'bluetoothApplet',
  'printing',
  'codecs',
]);

function basics(context: Context): PackageRequest[] {
  const { config, distro } = context;
  const { system, software, look } = config;
  const graphical = hasDesktop(context);
  const enabled: Record<keyof OptionalBasics, boolean> = {
    session: graphical,
    flatpak: graphical && (software.flathub || software.flatpaks.length > 0),
    firmware: system.firmware,
    microcode: system.microcode && config.base.arch === 'x86_64',
    bluetooth: system.bluetooth && graphical,
    bluetoothApplet: system.bluetooth && context.desktops.some((desktop) => !desktop.bluetooth),
    printing: system.printing,
    zram: system.swap === 'zram',
    encryption: system.encryption,
    codecs: software.codecs && graphical,
    splash: look.splash.style !== 'none',
  };
  return (Object.keys(enabled) as Array<keyof OptionalBasics>)
    .filter((key) => enabled[key])
    .flatMap((key) =>
      (packagesFor(OPTIONAL_BASICS[key], distro.id) ?? []).map((spec) =>
        parsePackage(spec, 'Base system', DESKTOP_BASICS.has(key) ? 'desktop' : 'base'),
      ),
    );
}

/** Typical squashfs ratios for a desktop system. */
const RATIO = { zstd: 0.38, xz: 0.33, lz4: 0.52, gzip: 0.4 };
const KIND_LABELS: Partial<Record<Kind, string>> = {
  app: 'Applications',
  toolchain: 'Development',
  container: 'Development',
  tool: 'Development',
  kernel: 'Kernel',
  gpu: 'Graphics drivers',
  icons: 'Appearance',
  font: 'Appearance',
  cursors: 'Appearance',
};

function estimateSize({ config, distro, desktops }: Context, selections: Selection[]): SizeEstimate {
  const totals = new Map<string, number>([
    ['Base system', distro.baseSize],
    ['Desktops', desktops.reduce((sum, desktop) => sum + desktop.size, 0)],
  ]);
  if (config.system.firmware || requiresFirmware(distro.id))
    totals.set('Firmware', distro.id === 'alpine' ? 900 : 1100);
  for (const { component } of selections) {
    const label = KIND_LABELS[component.kind] ?? 'System components';
    totals.set(label, (totals.get(label) ?? 0) + (component.size ?? 5));
  }
  const perKind = [...totals]
    .map(([label, size]) => ({ label, size }))
    .filter(({ size }) => size > 0)
    .sort((a, b) => b.size - a.size);
  const installed = perKind.reduce((sum, { size }) => sum + size, 0);
  return { installed, image: Math.round(installed * RATIO[config.image.compression] + 60), perKind };
}

export interface ResolutionChange {
  added: string[];
  removed: string[];
  sizeDelta: number;
}

/** What moving from one configuration to another installs and removes. */
export function compareResolutions(before: Resolution, after: Resolution): ResolutionChange {
  const names = ({ packages }: Resolution) => new Set(packages.map(({ name }) => name));
  const [old, next] = [names(before), names(after)];
  return {
    added: [...next].filter((name) => !old.has(name)),
    removed: [...old].filter((name) => !next.has(name)),
    sizeDelta: after.estimate.installed - before.estimate.installed,
  };
}

const uniqueBy = <T>(items: T[], key: (item: T) => string): T[] => [
  ...new Map(items.map((item) => [key(item), item])).values(),
];
const unique = <T>(items: T[]): T[] => [...new Set(items)];
