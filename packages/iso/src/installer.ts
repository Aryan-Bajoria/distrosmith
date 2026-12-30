import { file, quote, script, type OsFile } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { SHELL } from './shell.generated.ts';

const yes = (value: boolean): string => (value ? 'yes' : 'no');
const assignments = (values: Record<string, string | number>): string =>
  Object.entries(values)
    .map(([name, value]) => `${name}=${quote(value)}`)
    .join('\n') + '\n';

/** Disk space the installer insists on, with room to use the system afterwards. */
export const minimumDisk = (installedMegabytes: number): number =>
  Math.max(8, Math.ceil((installedMegabytes * 1.6) / 1000) + 3);

/** Answers and defaults read by the installer, the updater and account creation. */
export function installConfig({ config, distro }: Context, installedMegabytes: number): string {
  const { identity, base, system, installer, users, terminal } = config;
  return assignments({
    NAME: identity.name,
    ID: identity.id,
    DISTRO: distro.id,
    MODEL: base.model,
    HOSTNAME_DEFAULT: identity.hostname,
    FILESYSTEM: system.filesystem,
    BOOTLOADER: system.bootloader,
    SWAP: system.swap,
    SWAP_SIZE: system.swapSize,
    ENCRYPT: yes(system.encryption),
    ESP_MOUNT: distro.id === 'arch' || distro.id === 'alpine' ? '/boot' : '/boot/efi',
    KERNEL_PARAMS: system.kernelParams.join(' '),
    MIN_DISK_GB: minimumDisk(installedMegabytes),
    LIVE_USER: users.live,
    GROUPS_DEFAULT: administratorGroups(distro.id, users.groups).join(' '),
    LOGIN_SHELL: `/bin/${terminal.shell}`,
    ROOT_LOGIN: yes(users.rootLogin),
    UNATTENDED_DISK: installer.disk,
    UNATTENDED_USER: installer.user,
    UNATTENDED_HASH: installer.passwordHash,
  });
}

export const administratorGroups = (distro: string, groups: string[]): string[] => {
  const administrator = distro === 'ubuntu' || distro === 'mint' ? 'sudo' : 'wheel';
  return [...new Set([administrator, ...groups.filter((group) => group !== 'wheel' && group !== 'sudo')])];
};

const unit = (sections: Record<string, Record<string, string>>): string =>
  Object.entries(sections)
    .map(
      ([name, values]) =>
        `[${name}]\n${Object.entries(values)
          .map(([key, value]) => `${key}=${value}`)
          .join('\n')}`,
    )
    .join('\n\n') + '\n';

const openrc = (
  description: string,
  command: string,
  dependencies: string,
  runs: 'once' | 'in background',
): string => `#!/sbin/openrc-run
description="${description}"
${runs === 'once' ? `start() { ebegin "$description"; ${command}; eend $?; }` : `command="${command}"\ncommand_background=true\npidfile="/run/$RC_SVCNAME.pid"`}
depend() { ${dependencies}; }
`;

export const KEEP_NAME = '/usr/lib/distrosmith/keep-name.sh';

export function supportFiles(context: Context, adapter: string, installedMegabytes: number): OsFile[] {
  const { distro, config } = context;
  const library = (name: string, content: string) => file(`/usr/lib/distrosmith/${name}`, content);
  const systemd = distro.init === 'systemd';
  return [
    library('distro.sh', adapter),
    library('common.sh', SHELL.common),
    library('accounts.sh', SHELL.accounts),
    library('leave-live.sh', SHELL['leave-live']),
    script('/usr/lib/distrosmith/first-boot.sh', SHELL['first-boot']),
    script(KEEP_NAME, SHELL['keep-name']),
    script('/usr/lib/distrosmith/test-agent.sh', SHELL['test-agent']),
    file('/etc/distrosmith/install.conf', installConfig(context, installedMegabytes), 0o600),
    ...(config.base.model === 'immutable'
      ? [
          script('/usr/bin/system-update', SHELL['system-update']),
          library('grub-header.cfg', installedMenuHeader(context)),
        ]
      : []),
    ...(systemd
      ? [
          file(
            '/usr/lib/systemd/system/distrosmith-first-boot.service',
            unit({
              Unit: {
                Description: 'First start tasks',
                After: 'network-online.target',
                Wants: 'network-online.target',
              },
              Service: {
                Type: 'oneshot',
                RemainAfterExit: 'yes',
                ExecStart: '/usr/lib/distrosmith/first-boot.sh',
              },
              Install: { WantedBy: 'multi-user.target' },
            }),
          ),
          file(
            '/usr/lib/systemd/system/distrosmith-test.service',
            unit({
              Unit: {
                Description: 'Automated test report',
                ConditionVirtualization: 'vm',
                After: 'multi-user.target graphical.target',
              },
              Service: {
                Type: 'idle',
                ExecStartPre: '/bin/sleep 5',
                ExecStart: '/usr/lib/distrosmith/test-agent.sh',
                TimeoutStartSec: '0',
              },
              Install: { WantedBy: 'default.target' },
            }),
          ),
        ]
      : [
          script(
            '/etc/init.d/distrosmith-first-boot',
            openrc('First start tasks', '/usr/lib/distrosmith/first-boot.sh', 'after net', 'once'),
          ),
          script(
            '/etc/init.d/distrosmith-test',
            openrc('Automated test report', '/usr/lib/distrosmith/test-agent.sh', 'after *', 'in background'),
          ),
        ]),
  ];
}

function installedMenuHeader({ config: { look } }: Context): string {
  return `set timeout=${look.bootMenu.timeout}
insmod all_video
insmod gfxterm
set gfxmode=auto
set gfxpayload=keep
terminal_output gfxterm console
set color_normal=light-gray/black
set color_highlight=black/light-gray
`;
}

/** The installer itself and the ways to start it. */
export const installLauncher = (name: string): string =>
  `[Desktop Entry]\nType=Application\nName=Install ${name}\nExec=distrosmith-install\nIcon=system-software-install\nCategories=System;\n`;

export function installerFiles(
  { config, distro }: Context,
  installProgram: string = SHELL.install,
): OsFile[] {
  const { installer, identity } = config;
  if (installer.mode === 'none') return [];
  return [
    script('/usr/bin/distrosmith-install', installProgram),
    file('/usr/share/applications/distrosmith-install.desktop', installLauncher(identity.name)),
    ...(installer.mode === 'graphical' && !config.image.live
      ? [
          file(
            '/etc/xdg/autostart/distrosmith-install.desktop',
            `${installLauncher(identity.name)}X-GNOME-Autostart-enabled=true\n`,
          ),
        ]
      : []),
    ...(installer.mode === 'unattended' && distro.init === 'systemd'
      ? [
          file(
            '/usr/lib/systemd/system/distrosmith-auto-install.service',
            unit({
              Unit: {
                Description: 'Unattended installation',
                ConditionKernelCommandLine: 'distrosmith.auto',
                After: 'multi-user.target',
              },
              Service: {
                Type: 'oneshot',
                ExecStart: '/usr/bin/distrosmith-install --unattended',
                ExecStartPost: '/usr/bin/systemctl reboot',
                StandardOutput: 'journal+console',
              },
              Install: { WantedBy: 'default.target' },
            }),
          ),
        ]
      : []),
  ];
}

export { SHELL as ISO_SHELL };
