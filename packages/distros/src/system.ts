import { SHELL } from './shell.generated.ts';
import {
  parseKeyboard,
  file,
  ini,
  quote,
  script,
  slug,
  type DistroConfig,
  type OsFile,
} from '@distrosmith/core';
import { hasDesktop, isOpenRc, type Context, type Resolution } from '@distrosmith/engine';

const EDITOR_COMMANDS: Record<string, string> = { neovim: 'nvim', helix: 'hx' };
const LIKE: Record<string, string> = {
  ubuntu: 'ubuntu debian',
  mint: 'linuxmint ubuntu debian',
  arch: 'arch',
  fedora: 'fedora',
  alpine: 'alpine',
  nixos: 'nixos',
};

export const prettyName = ({ name, version, codename }: DistroConfig['identity']): string =>
  `${name} ${version}${codename ? ` (${codename})` : ''}`;

export function osRelease({ config: { identity }, distro, release }: Context): string {
  const suite = release.parent ?? release.suite;
  const values: Record<string, string> = {
    NAME: identity.name,
    ID: identity.id,
    ID_LIKE: LIKE[distro.id]!,
    PRETTY_NAME: prettyName(identity),
    VERSION_ID: distro.id === 'fedora' ? release.version : identity.version,
    ...(suite ? { VERSION_CODENAME: suite, UBUNTU_CODENAME: suite } : {}),
    ...(distro.id === 'fedora' ? { PLATFORM_ID: `platform:f${release.version}` } : {}),
    ...(identity.url ? { HOME_URL: identity.url } : {}),
    BUILD_ID: identity.version,
    VARIANT_ID: 'distrosmith',
  };
  return (
    Object.entries(values)
      .map(([key, value]) => `${key}="${value.replace(/["\\$`]/g, '')}"`)
      .join('\n') + '\n'
  );
}

export const branding = (context: Context): OsFile[] => {
  const { identity } = context.config;
  const content = osRelease(context);
  return [
    file('/usr/share/distrosmith/os-release', content),
    // The others read the name from os-release.
    ...(['ubuntu', 'mint', 'alpine'].includes(context.distro.id)
      ? [file('/etc/issue', `${identity.name} ${identity.version} \\n \\l\n\n`)]
      : []),
    file('/etc/hostname', `${identity.hostname}\n`),
    file('/etc/hosts', `127.0.0.1 localhost\n::1 localhost\n127.0.1.1 ${identity.hostname}\n`),
  ];
};

const DNS = { automatic: '', cloudflare: '1.1.1.1 1.0.0.1', quad9: '9.9.9.9 149.112.112.112' };

const WLROOTS = ['sway', 'labwc'];
/** Without a graphics processor these compositors draw better, and faster, with their plain 2D renderer. */
export const softwareRendering = ({ desktops }: Context): string | undefined =>
  desktops.some(({ id }) => WLROOTS.includes(id))
    ? '[ -e /dev/dri/renderD128 ] || export WLR_RENDERER=pixman'
    : undefined;

export function settings(context: Context): OsFile[] {
  const { config, distro, slots } = context;
  const { identity, shell, system, users, terminal } = config;
  const keyboard = parseKeyboard(identity.keyboard);
  const administrators = distro.id === 'ubuntu' || distro.id === 'mint' ? 'sudo' : 'wheel';
  const rendering = softwareRendering(context);
  const lines = (values: string[]) => values.join('\n') + '\n';
  const files: Array<OsFile | false> = [
    file('/etc/locale.conf', `LANG=${identity.locale}\n`),
    file('/etc/default/locale', `LANG=${identity.locale}\n`),
    file(
      '/etc/locale.gen',
      `en_US.UTF-8 UTF-8\n${identity.locale === 'en_US.UTF-8' ? '' : `${identity.locale} UTF-8\n`}`,
    ),
    file('/etc/vconsole.conf', `KEYMAP=${keyboard.console}\n`),
    file(
      '/etc/default/keyboard',
      `XKBMODEL="pc105"\nXKBLAYOUT="${keyboard.layout}"\nXKBVARIANT="${keyboard.variant}"\nXKBOPTIONS=""\nBACKSPACE="guess"\n`,
    ),
    hasDesktop(context) &&
      file(
        '/etc/X11/xorg.conf.d/00-keyboard.conf',
        `Section "InputClass"\n  Identifier "keyboard"\n  MatchIsKeyboard "on"\n  Option "XkbLayout" "${keyboard.layout}"\n  Option "XkbVariant" "${keyboard.variant}"\nEndSection\n`,
      ),
    context.desktops.some(({ session }) => session === 'x11') &&
      file(
        '/etc/X11/xorg.conf.d/30-touchpad.conf',
        `Section "InputClass"\n  Identifier "touchpad"\n  MatchIsTouchpad "on"\n  Driver "libinput"\n  Option "Tapping" "on"\n  Option "NaturalScrolling" "${shell.naturalScroll ? 'on' : 'off'}"\nEndSection\n`,
      ),
    rendering !== undefined && file('/etc/profile.d/graphics.sh', `${rendering}\n`),
    file(
      '/etc/sudoers.d/10-administrators',
      `%${administrators} ALL=(ALL:ALL) ${users.sudo === 'nopasswd' ? 'NOPASSWD: ' : ''}ALL\n`,
      0o440,
    ),
    Object.keys(system.sysctl).length > 0 &&
      file(
        '/etc/sysctl.d/90-custom.conf',
        lines(Object.entries(system.sysctl).map(([key, value]) => `${key} = ${value}`)),
      ),
    system.modules.length > 0 && file('/etc/modules-load.d/custom.conf', lines(system.modules)),
    system.blockedModules.length > 0 &&
      file(
        '/etc/modprobe.d/blocked.conf',
        lines(system.blockedModules.map((module) => `blacklist ${module}`)),
      ),
    system.swap === 'zram' &&
      !isOpenRc(context) &&
      file(
        '/etc/systemd/zram-generator.conf',
        ini({
          zram0: { 'zram-size': `min(ram / 2, ${system.swapSize * 1024})`, 'compression-algorithm': 'zstd' },
        }),
      ),
    system.swap === 'zram' &&
      isOpenRc(context) &&
      file(
        '/etc/conf.d/zram-init',
        `load_on_start=yes\nunload_on_stop=yes\nnum_devices=1\ntype0=swap\nsize0=${system.swapSize * 1024}\nalgo0=zstd\n`,
      ),
    system.dns !== 'automatic' &&
      system.network === 'networkmanager' &&
      file(
        '/etc/NetworkManager/conf.d/dns.conf',
        ini({ 'global-dns-domain-*': { servers: DNS[system.dns].replace(' ', ',') } }),
      ),
    system.network === 'iwd' &&
      !isOpenRc(context) &&
      file(
        '/etc/systemd/network/20-any.network',
        ini({
          Match: { Name: 'en* wl*' },
          Network: { DHCP: 'yes', ...(DNS[system.dns] ? { DNS: DNS[system.dns] } : {}) },
        }),
      ),
    context.distro.id !== 'nixos' && system.firewall !== 'none' && file('/etc/nftables.conf', SHELL.firewall),
    ...(isOpenRc(context) && hasDesktop(context) ? sessionBus(slots.displayManager) : []),
    // systemd starts these for each user. Elsewhere one PipeWire process brings up the others.
    ...(system.audio === 'pipewire' && isOpenRc(context)
      ? [
          file(
            '/etc/pipewire/pipewire.conf.d/10-session.conf',
            'context.exec = [\n  { path = "/usr/bin/wireplumber" args = "" }\n  { path = "/usr/bin/pipewire" args = "-c pipewire-pulse.conf" }\n]\n',
          ),
          file(
            '/etc/xdg/autostart/pipewire.desktop',
            '[Desktop Entry]\nType=Application\nName=Sound\nExec=pipewire\nNoDisplay=true\n',
          ),
        ]
      : []),
    // Written even when empty, because Alpine ships a welcome text of its own.
    file('/etc/motd', terminal.motd && `${terminal.motd}\n`),
    !users.rootLogin && file('/etc/ssh/sshd_config.d/10-root.conf', 'PermitRootLogin no\n'),
  ];
  return files.filter((entry) => entry !== false);
}

/** Gives every session a message bus, which systemd does by itself where it is used. */
function sessionBus(loginScreen: string): OsFile[] {
  const wrapper = '/usr/lib/distrosmith/session';
  const viaSddm = (kind: string) => `${wrapper} /usr/share/sddm/scripts/${kind}`;
  // SDDM takes this command as a single file name, so it cannot carry an argument.
  const waylandSession = '/usr/lib/distrosmith/wayland-session';
  const configuration: Record<string, OsFile> = {
    lightdm: file(
      '/etc/lightdm/lightdm.conf.d/05-session.conf',
      ini({ 'Seat:*': { 'session-wrapper': wrapper } }),
    ),
    sddm: file(
      '/etc/sddm.conf.d/05-session.conf',
      ini({
        Wayland: { SessionCommand: waylandSession },
        X11: { SessionCommand: viaSddm('Xsession') },
      }),
    ),
  };
  return [
    script(
      wrapper,
      '#!/bin/sh\n[ ! -r /etc/profile ] || . /etc/profile\n[ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ] || exec sh -c "exec $*"\nexec dbus-run-session -- sh -c "exec $*"\n',
    ),
    ...(loginScreen === 'sddm'
      ? [script(waylandSession, `#!/bin/sh\nexec ${viaSddm('wayland-session')} "$@"\n`)]
      : []),
    ...(configuration[loginScreen] ? [configuration[loginScreen]] : []),
  ];
}

const shellStart = (shell: string) => `/usr/share/distrosmith/${shell}rc`;

/** Adds the shell start-up to the file that the distribution gives new users, which holds its prompt and colours. */
export const loadShellStart = ({ config: { terminal } }: Context): string | false => {
  const start = shellStart(terminal.shell);
  const own = `"$ROOT/etc/skel/.${terminal.shell}rc"`;
  return (
    terminal.shell !== 'fish' &&
    `mkdir -p "$ROOT/etc/skel"; grep -qs ${start} ${own} || echo '. ${start}' >> ${own}`
  );
};

/** Aliases, variables, custom commands and shell start-up, for every user. */
export function terminalFiles(context: Context): OsFile[] {
  const { terminal } = context.config;
  const editor = EDITOR_COMMANDS[terminal.editor] ?? terminal.editor;
  const has = (id: string) => terminal.replacements.includes(id);
  const aliases = {
    ...(has('eza') ? { ls: 'eza --icons=auto' } : {}),
    ...(has('bat') && ['ubuntu', 'mint'].includes(context.distro.id) ? { bat: 'batcat' } : {}),
    ...(has('fd') && ['ubuntu', 'mint'].includes(context.distro.id) ? { fd: 'fdfind' } : {}),
    ...terminal.aliases,
  };
  const posix =
    [
      `export EDITOR=${editor}`,
      ...Object.entries(terminal.env).map(([name, value]) => `export ${name}=${quote(value)}`),
      'if [ -n "${PS1:-}" ]; then',
      ...Object.entries(aliases).map(([name, value]) => `  alias ${name}=${quote(value)}`),
      '  :',
      'fi',
    ].join('\n') + '\n';
  const interactive = (shell: string) =>
    [
      `[ -r /etc/profile.d/custom.sh ] && . /etc/profile.d/custom.sh`,
      ...(shell === 'zsh'
        ? [
            'autoload -Uz compinit && compinit',
            'HISTFILE=~/.zsh_history; HISTSIZE=10000; SAVEHIST=10000; setopt share_history',
            'for plugin in zsh-autosuggestions zsh-syntax-highlighting; do for base in /usr/share /usr/share/zsh/plugins; do [ -r $base/$plugin/$plugin.zsh ] && . $base/$plugin/$plugin.zsh; done; done',
          ]
        : [
            '[ -n "${BASH_COMPLETION_VERSINFO:-}" ] || [ ! -r /usr/share/bash-completion/bash_completion ] || . /usr/share/bash-completion/bash_completion',
          ]),
      ...(has('zoxide') ? [`eval "$(zoxide init ${shell})"`] : []),
      ...(terminal.prompt === 'starship' ? [`eval "$(starship init ${shell})"`] : []),
      ...(terminal.fetch === 'fastfetch' ? ['fastfetch'] : []),
    ].join('\n') + '\n';
  const fish = [
    `set -gx EDITOR ${editor}`,
    ...Object.entries(terminal.env).map(([name, value]) => `set -gx ${name} ${quote(value)}`),
    'if status is-interactive',
    '  set -g fish_greeting',
    ...Object.entries(aliases).map(([name, value]) => `  alias ${name} ${quote(value)}`),
    ...(has('zoxide') ? ['  zoxide init fish | source'] : []),
    ...(terminal.prompt === 'starship' ? ['  starship init fish | source'] : []),
    ...(terminal.fetch === 'fastfetch' ? ['  fastfetch'] : []),
    'end',
    '',
  ].join('\n');
  return [
    file('/etc/profile.d/custom.sh', posix),
    terminal.shell === 'fish'
      ? file('/etc/fish/conf.d/custom.fish', fish)
      : file(
          shellStart(terminal.shell),
          `case $- in *i*) ;; *) return ;; esac\n${interactive(terminal.shell)}`,
        ),
    ...terminal.commands.flatMap(({ name, description, body }) => [
      script(
        `/usr/bin/${name}`,
        body.startsWith('#!')
          ? `${body}\n`
          : `#!/bin/bash\n# ${description.replaceAll('\n', ' ')}\n${body}\n`,
      ),
    ]),
  ];
}

const WINDOW_MANAGERS = ['Hyprland', 'sway', 'niri', 'labwc', 'wlroots', 'i3'];

/** Quotes a command line for the Exec key of a desktop entry, which unescapes it twice. */
const shellInDesktopEntry = (command: string): string =>
  `sh -c "${command.replace(/[\\"`$]/g, (character) => `\\\\${character === '\\' ? '\\\\' : character}`).replaceAll('%', '%%')}"`;

/** Programs to start at login. Window managers start them from their own configuration instead. */
export function autostartFiles(context: Context): OsFile[] {
  if (!context.desktops.some(({ family }) => family === 'full')) return [];
  return context.config.shell.autostart.map((command, index) =>
    file(
      `/etc/xdg/autostart/distrosmith-${index}.desktop`,
      `[Desktop Entry]\nType=Application\nName=${command.split(' ')[0]}\nExec=${shellInDesktopEntry(command)}\nNoDisplay=true\nNotShowIn=${WINDOW_MANAGERS.join(';')};\n`,
    ),
  );
}

export function userScripts(context: Context): OsFile[] {
  const { advanced, software } = context.config;
  const at = (point: string, directory: string) =>
    advanced.scripts
      .filter(({ when }) => when === point)
      .map(({ name, body }, index) =>
        script(
          `/usr/share/distrosmith/${directory}/${50 + index}-${slug(name)}`,
          body.startsWith('#!') ? body : `#!/bin/bash\nset -e\n${body}\n`,
        ),
      );
  const login = at('first-login', 'first-login.d');
  return [
    ...at('first-boot', 'first-boot.d'),
    ...at('after-install', 'after-install.d'),
    ...login,
    ...autostartFiles(context),
    ...(login.length
      ? [
          script('/usr/lib/distrosmith/first-login.sh', SHELL['first-login']),
          file(
            '/etc/xdg/autostart/distrosmith-first-login.desktop',
            '[Desktop Entry]\nType=Application\nName=First login\nExec=/usr/lib/distrosmith/first-login.sh\nNoDisplay=true\n',
          ),
        ]
      : []),
    ...(hasDesktop(context) ? [script('/usr/bin/distrosmith-polkit-agent', SHELL['polkit-agent'])] : []),
    ...(software.flathub && hasDesktop(context)
      ? [script('/usr/share/distrosmith/first-boot.d/20-flathub', SHELL.flathub)]
      : []),
  ];
}

export const customFiles = ({ config }: Context): OsFile[] =>
  config.advanced.files.map(({ path, content, mode }) => file(path, content, parseInt(mode || '644', 8)));

/** Enables services, tolerating ones that a package did not provide only when they are optional. */
export function enableServices(context: Context, { services }: Resolution, extra: string[] = []): string {
  const { system } = context.config;
  const required = [...system.enableServices];
  const optional = [
    ...services,
    ...extra,
    'distrosmith-first-boot',
    'distrosmith-test',
    ...(system.bluetooth ? ['bluetooth'] : []),
    ...(system.printing ? [isOpenRc(context) ? 'cupsd' : 'cups'] : []),
  ].filter((name) => !required.includes(name));
  const add = isOpenRc(context) ? 'rc-update add "$1" default' : 'systemctl enable "$1"';
  const drop = isOpenRc(context)
    ? 'rc-update del "$1" || true'
    : 'systemctl disable "$1" 2>/dev/null || true; systemctl mask "$1"';
  return `enable_service() { ${add}; }
disable_service() { ${drop}; }
${required.map((name) => `enable_service ${quote(name)}`).join('\n')}
for name in ${optional.map(quote).join(' ')}; do enable_service "$name" >/dev/null 2>&1 || echo "::note $name is not available and was not enabled"; done
${system.disableServices.map((name) => `disable_service ${quote(name)}`).join('\n')}`;
}
