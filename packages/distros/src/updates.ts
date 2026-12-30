import { file, ini, script, type DistroId, type OsFile } from '@distrosmith/core';
import { isOpenRc, separatesSecurityUpdates, takesSnapshots, type Context } from '@distrosmith/engine';
import { ISO_SHELL } from '@distrosmith/iso';

interface UpdateSetup {
  packages: string[];
  services: string[];
  files: OsFile[];
}

const NOTHING: UpdateSetup = { packages: [], services: [], files: [] };

const SNAPSHOT = '/usr/bin/system-snapshot before-update';

/** How each package manager is told to take a snapshot before it changes anything. */
const SNAPSHOT_HOOKS: Record<Exclude<DistroId, 'nixos'>, OsFile> = {
  ubuntu: file('/etc/apt/apt.conf.d/80distrosmith-snapshot', `DPkg::Pre-Invoke { "${SNAPSHOT}"; };\n`),
  mint: file('/etc/apt/apt.conf.d/80distrosmith-snapshot', `DPkg::Pre-Invoke { "${SNAPSHOT}"; };\n`),
  fedora: file(
    '/etc/dnf/libdnf5-plugins/actions.d/distrosmith-snapshot.actions',
    `pre_transaction::::${SNAPSHOT}\n`,
  ),
  arch: file(
    '/usr/share/libalpm/hooks/00-distrosmith-snapshot.hook',
    ini({
      Trigger: { Operation: 'Upgrade', Type: 'Package', Target: '*' },
      Action: { Description: 'Taking a snapshot...', When: 'PreTransaction', Exec: SNAPSHOT },
    }),
  ),
  alpine: script(
    '/etc/apk/commit_hooks.d/00-distrosmith-snapshot',
    `#!/bin/sh\n[ "$1" != pre-commit ] || ${SNAPSHOT}\n`,
  ),
};

export function snapshotFiles(context: Context): OsFile[] {
  const { id } = context.distro;
  if (!takesSnapshots(context) || id === 'nixos') return [];
  return [script('/usr/bin/system-snapshot', ISO_SHELL['system-snapshot']), SNAPSHOT_HOOKS[id]];
}

/** Runs a command once a day, with whatever the base uses to schedule things. */
function daily(context: Context, command: string): UpdateSetup {
  if (isOpenRc(context)) {
    const job = script('/etc/periodic/daily/distrosmith-update', `#!/bin/sh\n${command}\n`);
    return { packages: [], services: ['crond'], files: [job] };
  }
  const unit = (name: string, sections: Parameters<typeof ini>[0]) =>
    file(`/usr/lib/systemd/system/distrosmith-update.${name}`, ini(sections));
  return {
    packages: [],
    services: ['distrosmith-update.timer'],
    files: [
      unit('service', {
        Unit: {
          Description: 'Automatic updates',
          After: 'network-online.target',
          Wants: 'network-online.target',
        },
        Service: { Type: 'oneshot', ExecStart: command },
      }),
      unit('timer', {
        Unit: { Description: 'Automatic updates, once a day' },
        Timer: { OnCalendar: 'daily', RandomizedDelaySec: '1h', Persistent: true },
        Install: { WantedBy: 'timers.target' },
      }),
    ],
  };
}

const unattendedUpgrades = (everything: boolean): UpdateSetup => ({
  packages: ['unattended-upgrades'],
  services: [],
  files: [
    file(
      '/etc/apt/apt.conf.d/20auto-upgrades',
      [
        'APT::Periodic::Update-Package-Lists "1";',
        'APT::Periodic::Unattended-Upgrade "1";',
        ...(everything ? ['Unattended-Upgrade::Origins-Pattern { "origin=*"; };'] : []),
        '',
      ].join('\n'),
    ),
  ],
});

const dnfAutomatic = (everything: boolean): UpdateSetup => ({
  packages: ['dnf5-plugin-automatic'],
  services: ['dnf5-automatic.timer'],
  files: [
    file(
      '/etc/dnf/automatic.conf',
      ini({
        commands: {
          upgrade_type: everything ? 'default' : 'security',
          download_updates: 'yes',
          apply_updates: 'yes',
        },
      }),
    ),
  ],
});

/** NixOS has an option of its own for this, set in nixos.ts. */
export function automaticUpdates(context: Context): UpdateSetup {
  const { software, base } = context.config;
  const { id } = context.distro;
  if (software.autoUpdates === 'off' || id === 'nixos') return NOTHING;
  if (base.model === 'immutable') return daily(context, '/usr/bin/system-update');
  if (id === 'alpine') return daily(context, '/sbin/apk upgrade --update-cache');
  if (!separatesSecurityUpdates(context)) return NOTHING;
  const everything = software.autoUpdates === 'all';
  return id === 'fedora' ? dnfAutomatic(everything) : unattendedUpgrades(everything);
}
