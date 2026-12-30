import { hasDesktop, type Context } from './context.ts';
import type { Fix, Issue, Severity } from './issues.ts';

type Text = string | ((context: Context) => string);

/** One combination of choices that does not work, or that has a consequence worth knowing. */
interface Rule {
  id: string;
  severity: Severity | ((context: Context) => Severity);
  path: string;
  when: (context: Context) => boolean;
  title: Text;
  detail: Text;
  fix?: Fix | ((context: Context) => Fix);
}

const set = (label: string, ...changes: Fix['changes']): Fix => ({ label, changes });

const isReadOnly = ({ config, distro }: Context) =>
  config.base.model === 'immutable' && distro.id !== 'nixos';
const isArm = ({ config }: Context) => config.base.arch === 'aarch64';
const isUnattended = ({ config }: Context) => config.installer.mode === 'unattended';
const hasAnswers = ({ config: { installer } }: Context) =>
  Boolean(installer.disk && installer.user && installer.passwordHash);
const thisMonth = () => new Date().toISOString().slice(0, 7);

const RELEASE_RULES: Rule[] = [
  {
    id: 'release-provisional',
    severity: 'warning',
    path: 'base.release',
    when: ({ release }) => release.status === 'provisional',
    title: ({ release }) => `${release.name} is newer than this app's catalog`,
    detail: ({ distro, release }) => {
      const known = distro.releases.find(({ version }) => version !== release.version) ?? release;
      return `Settings come from ${distro.name} ${known.version}. Packages are checked against the real repositories before building.`;
    },
  },
  {
    id: 'release-ended',
    severity: 'warning',
    path: 'base.release',
    when: ({ release }) => Boolean(release.supportedUntil && release.supportedUntil < thisMonth()),
    title: ({ release }) => `${release.name} no longer gets updates`,
    detail: ({ release }) => `Support ended ${release.supportedUntil}.`,
    fix: ({ distro: { releases } }) =>
      set(`Use ${releases[0]!.name}`, ['base.release', releases[0]!.version]),
  },
  {
    id: 'arch',
    severity: 'error',
    path: 'base.arch',
    when: ({ distro, config }) => !distro.architectures.includes(config.base.arch),
    title: ({ distro, config }) => `${distro.name} does not support ${config.base.arch}`,
    detail: 'Only 64-bit x86 images can be built on this base.',
    fix: set('Use x86_64', ['base.arch', 'x86_64']),
  },
];

const READ_ONLY_RULES: Rule[] = [
  {
    id: 'immutable-fs',
    severity: 'error',
    path: 'system.filesystem',
    when: (context) => isReadOnly(context) && context.config.system.filesystem !== 'btrfs',
    title: 'A read-only system needs Btrfs',
    detail: 'Updates and rollback are built on Btrfs snapshots.',
    fix: set('Use Btrfs', ['system.filesystem', 'btrfs']),
  },
  {
    id: 'immutable-boot',
    severity: 'error',
    path: 'system.bootloader',
    when: (context) => isReadOnly(context) && context.config.system.bootloader !== 'grub',
    title: 'Rollback from the boot menu needs GRUB',
    detail: 'The other bootloaders cannot list system snapshots.',
    fix: set('Use GRUB', ['system.bootloader', 'grub']),
  },
  {
    id: 'immutable-apps',
    severity: 'advice',
    path: 'software.flathub',
    when: (context) => isReadOnly(context) && !context.config.software.flathub && hasDesktop(context),
    title: 'Turn on Flathub for a read-only system',
    detail: 'Without it, installing an application needs a system update and a restart.',
    fix: set('Turn on Flathub', ['software.flathub', true]),
  },
];

const STARTUP_RULES: Rule[] = [
  {
    id: 'boot-bios',
    severity: 'warning',
    path: 'system.bootloader',
    when: ({ config }) => config.system.bootloader === 'systemd-boot' && config.image.bios,
    title: 'systemd-boot only installs on UEFI computers',
    detail: 'The live image still starts on BIOS computers, but installing there will fail.',
    fix: set('Use GRUB', ['system.bootloader', 'grub']),
  },
  {
    id: 'no-firmware',
    severity: 'error',
    path: 'image.uefi',
    when: ({ config }) => !config.image.bios && !config.image.uefi,
    title: 'The image would not start on any computer',
    detail: 'Turn on UEFI, BIOS or both.',
    fix: set('Turn on both', ['image.uefi', true], ['image.bios', true]),
  },
  {
    id: 'arm-bios',
    severity: 'error',
    path: 'image.bios',
    when: (context) => isArm(context) && context.config.image.bios,
    title: 'ARM computers have no BIOS mode',
    detail: 'Build a UEFI image instead.',
    fix: set('Turn off BIOS', ['image.bios', false], ['image.uefi', true]),
  },
  {
    id: 'arm-limine',
    severity: 'error',
    path: 'system.bootloader',
    when: (context) => isArm(context) && context.config.system.bootloader === 'limine',
    title: 'Limine is only set up for x86-64 computers here',
    detail: 'ARM computers start with GRUB or systemd-boot.',
    fix: set('Use GRUB', ['system.bootloader', 'grub']),
  },
];

const INSTALLER_RULES: Rule[] = [
  {
    id: 'no-purpose',
    severity: 'error',
    path: 'installer.mode',
    when: ({ config }) => !config.image.live && config.installer.mode === 'none',
    title: 'The image would neither run nor install',
    detail: 'Keep the live session, or add an installer.',
    fix: set('Add the installer', ['installer.mode', 'graphical']),
  },
  {
    id: 'installer-console',
    severity: 'error',
    path: 'installer.mode',
    when: (context) => context.config.installer.mode === 'graphical' && !hasDesktop(context),
    title: 'The graphical installer needs a desktop',
    detail: 'Use the text installer for a console system.',
    fix: set('Use the text installer', ['installer.mode', 'text']),
  },
  {
    id: 'unattended-answers',
    severity: 'error',
    path: 'installer.mode',
    when: (context) => isUnattended(context) && !hasAnswers(context),
    title: 'Unattended installation needs a disk, a user name and a password',
    detail: 'Fill in all three, or use an installer that asks.',
    fix: set('Ask during installation', ['installer.mode', 'graphical']),
  },
  {
    id: 'unattended-erase',
    severity: 'warning',
    path: 'installer.mode',
    when: (context) => isUnattended(context) && hasAnswers(context),
    title: ({ config }) => `Starting this image erases ${config.installer.disk} without asking`,
    detail: 'There is a 30 second countdown in the boot menu. Label the USB stick clearly.',
  },
  {
    id: 'unattended-luks',
    severity: 'error',
    path: 'system.encryption',
    when: (context) => isUnattended(context) && context.config.system.encryption,
    title: 'Encryption needs someone to type a passphrase',
    detail: 'An unattended installation cannot ask for one.',
    fix: set('Turn off encryption', ['system.encryption', false]),
  },
];

const SYSTEM_RULES: Rule[] = [
  {
    id: 'nvidia-hardened',
    severity: 'warning',
    path: 'system.kernel',
    when: ({ config: { system } }) => system.gpu.includes('nvidia') && system.kernel === 'hardened',
    title: 'The NVIDIA driver may not load on the hardened kernel',
    detail: 'Its module policy blocks some proprietary features.',
    fix: set('Use the standard kernel', ['system.kernel', 'default']),
  },
  {
    id: 'lightdm-wayland',
    severity: ({ config }) => (config.users.autologin ? 'error' : 'warning'),
    path: 'system.displayManager',
    when: ({ distro, primary, slots }) =>
      distro.id === 'fedora' && primary.session === 'wayland' && slots.displayManager === 'lightdm',
    title: ({ primary }) => `LightDM crashes when it signs in to ${primary.name} by itself on Fedora`,
    detail: 'The live image would stop at the login screen. Signing in by hand works.',
    fix: set('Use SDDM', ['system.displayManager', 'sddm']),
  },
  {
    id: 'gnome-gdm',
    severity: 'advice',
    path: 'system.displayManager',
    when: ({ primary, slots }) => primary.id === 'gnome' && slots.displayManager !== 'gdm',
    title: 'GNOME locks the screen through GDM',
    detail: 'With another login screen, the lock screen will not work.',
    fix: set('Use GDM', ['system.displayManager', 'gdm']),
  },
  {
    id: 'niri-graphics',
    severity: 'advice',
    path: 'desktop.primary',
    when: ({ primary }) => primary.id === 'niri',
    title: 'niri needs a working graphics driver',
    detail: 'It does not draw in software. A virtual machine without 3D acceleration shows a black screen.',
  },
];

const RULES = [...RELEASE_RULES, ...READ_ONLY_RULES, ...STARTUP_RULES, ...INSTALLER_RULES, ...SYSTEM_RULES];

export const checkRules = (context: Context): Issue[] => {
  const text = (value: Text) => (typeof value === 'function' ? value(context) : value);
  return RULES.filter(({ when }) => when(context)).map(({ id, severity, path, title, detail, fix }) => ({
    id,
    severity: typeof severity === 'function' ? severity(context) : severity,
    path,
    title: text(title),
    detail: text(detail),
    fix: typeof fix === 'function' ? fix(context) : fix,
  }));
};
