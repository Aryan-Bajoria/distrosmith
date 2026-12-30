import { file, ini, quote, script, type OsFile } from '@distrosmith/core';
import { hasDesktop, isOpenRc, loginTerminal, sessionCommand, type Context } from '@distrosmith/engine';
import { SHELL } from './shell.generated.ts';

/** Files that sign the live user in. They are listed as live-only so that the installer drops them. */
export function autologin(context: Context, greeterConfig?: string): OsFile[] {
  const { config, slots, primary, distro } = context;
  const { live, autologin: enabled } = config.users;
  if (!enabled) return [];
  const session = primary.sessionFile;
  const gdm =
    distro.id === 'ubuntu' || distro.id === 'mint' ? '/etc/gdm3/custom.conf' : '/etc/gdm/custom.conf';
  const console_ = isOpenRc(context)
    ? []
    : [
        file(
          '/etc/systemd/system/getty@tty1.service.d/live.conf',
          `[Service]\nExecStart=\nExecStart=-/sbin/agetty --autologin ${live} --noclear %I $TERM\n`,
        ),
      ];
  switch (hasDesktop(context) ? slots.displayManager : 'none') {
    case 'gdm':
      return [
        file(gdm, ini({ daemon: { AutomaticLoginEnable: 'True', AutomaticLogin: live } })),
        file(
          `/var/lib/AccountsService/users/${live}`,
          ini({ User: { Session: session, SystemAccount: 'false' } }),
        ),
      ];
    case 'sddm':
      return [file('/etc/sddm.conf.d/20-live.conf', ini({ Autologin: { User: live, Session: session } }))];
    case 'lightdm':
      return [
        file(
          '/etc/lightdm/lightdm.conf.d/20-live.conf',
          ini({
            'Seat:*': { 'autologin-user': live, 'autologin-session': session, 'autologin-user-timeout': 0 },
          }),
        ),
      ];
    case 'greetd':
      return [
        file(
          '/etc/greetd/config.toml',
          `${greeterConfig ?? ''}\n[initial_session]\ncommand = "${sessionCommand(context)}"\nuser = "${live}"\n`,
        ),
      ];
    case 'cosmic-greeter':
      return [];
    default:
      return console_;
  }
}

/** Labwc, Sway and the like lock through this program, so the live session puts one that does nothing in its place. */
export const IDLE_NOTHING = '#!/bin/sh\nexec sleep infinity\n';

export const liveAutostart = (command: string): string =>
  ini({ 'Desktop Entry': { Type: 'Application', Name: 'Live session', Exec: command, NoDisplay: 'true' } });

/** Keeps the live session from locking itself. */
export function neverLock(context: Context): OsFile[] {
  if (!hasDesktop(context)) return [];
  const command = '/usr/lib/distrosmith/live-session.sh';
  return [
    script(command, SHELL['live-session']),
    file('/etc/xdg/autostart/live-session.desktop', liveAutostart(command)),
    script('/usr/local/bin/swayidle', IDLE_NOTHING),
  ];
}

/** COSMIC's login screen comes with settings that differ between distributions, so the live session adds to them. */
export function cosmicAutologin(context: Context): string {
  if (!hasDesktop(context) || context.slots.displayManager !== 'cosmic-greeter') return '';
  const { live, autologin: enabled } = context.config.users;
  const settings = '/etc/greetd/cosmic-greeter.toml';
  const installed = `/usr/share/distrosmith/installed${settings}`;
  return `sed -i 's/^vt = .*/vt = "${loginTerminal(context)}"/' ${settings}
${
  enabled
    ? `install -Dm644 ${settings} ${installed}
printf '\\n[initial_session]\\ncommand = "%s"\\nuser = "%s"\\n' ${quote(sessionCommand(context))} ${live} >> ${settings}`
    : ''
}`;
}

/** Creates the live user. Its password is empty, and it exists only in the live session. */
export const createLiveUser = ({ config: { users } }: Context): string => `. /usr/lib/distrosmith/accounts.sh
for group in autologin nopasswdlogin; do getent group $group >/dev/null || groupadd -r $group; done
create_user ${users.live}
usermod -aG autologin,nopasswdlogin ${users.live}
passwd -d ${users.live} >/dev/null
echo '${users.live} ALL=(ALL:ALL) NOPASSWD: ALL' > /etc/sudoers.d/live-session
chmod 440 /etc/sudoers.d/live-session`;
