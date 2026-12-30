import {
  parseKeyboard,
  file,
  mergeFiles,
  script,
  slug,
  type BuildPlan,
  type DistroConfig,
  type OsFile,
} from '@distrosmith/core';
import { findComponent } from '@distrosmith/catalog';
import { hasDesktop, type Context, type Resolution, sessionCommand } from '@distrosmith/engine';
import {
  administratorGroups,
  imageFileName,
  installConfig,
  installLauncher,
  recordImage,
  volumeLabel,
} from '@distrosmith/iso';
import { INSTALL_PATHS, generateTheme, systemThemeName } from '@distrosmith/theme';
import { importTargets } from './imports.ts';
import { nix, nixOptions, nixString, type NixValue } from './nix-value.ts';
import { IDLE_NOTHING, liveAutostart } from './live.ts';
import { SHELL } from './shell.generated.ts';
import { themeScripts } from './stages.ts';
import { autostartFiles, customFiles, prettyName, softwareRendering, terminalFiles } from './system.ts';

const systemOf = ({ base }: DistroConfig): string => `${base.arch}-linux`;

const flake = (config: DistroConfig, version: string): string => `{
  description = ${JSON.stringify(`${config.identity.name} ${config.identity.version}`)};
  inputs.nixpkgs.url = "${config.base.snapshot ? `github:NixOS/nixpkgs/${config.base.snapshot}` : `https://channels.nixos.org/nixos-${version}/nixexprs.tar.xz`}";
  outputs = { self, nixpkgs }:
    let
      build = modules: nixpkgs.lib.nixosSystem { system = "${systemOf(config)}"; modules = [ ./configuration.nix ] ++ modules; };
    in {
      nixosConfigurations.live = build [ ./live.nix ];
      nixosConfigurations.installed = build [ ./installed.nix ];
      packages.${systemOf(config)}.iso = self.nixosConfigurations.live.config.system.build.isoImage;
    };
}
`;

/** Puts generated files under /share and /bin of one package, with their paths corrected for NixOS. */
const LOOK_PACKAGE = `{ pkgs, fontPackages, uiFont }:
pkgs.runCommand "distro-look" {
  nativeBuildInputs = [ pkgs.grub2 pkgs.fontconfig pkgs.dconf pkgs.gtk3 ];
  FONTCONFIG_FILE = pkgs.makeFontsConf { fontDirectories = fontPackages; };
} ''
  mkdir -p $out
  cp -r \${./look}/. $out/
  chmod -R u+w $out
  [ ! -d $out/bin ] || chmod -R +x $out/bin
  grep -rlI '/usr/' $out | while read -r path; do
    case "$path" in
      */share/plymouth/*) sed -i "s|/usr/share|$out/share|g" "$path" ;;
      *) sed -i 's|/usr/share|/run/current-system/sw/share|g; s|/usr/bin/env|@env@|g; s|/usr/bin|/run/current-system/sw/bin|g; s|@env@|/usr/bin/env|g' "$path" ;;
    esac
  done
  patchShebangs $out/bin 2>/dev/null || true
  theme=$out/share/grub/themes/distrosmith
  if [ -d "$theme" ]; then
    font=$(fc-match -f '%{file}' "\${uiFont}")
    for size in 18 32; do grub-mkfont -n Distrosmith -s $size -o "$theme/ui-$size.pf2" "$font"; done
  fi
  \${pkgs.lib.optionalString (builtins.pathExists ./lxqt-theme.sh) ''
    mkdir -p $out/share/skel/.config/openbox
    cp --no-preserve=mode \${pkgs.openbox}/etc/xdg/openbox/rc.xml $out/share/skel/.config/openbox/rc.xml
    sh \${./lxqt-theme.sh} $out/share/skel/.config/openbox/rc.xml $out/share/distrosmith
  ''}
  \${pkgs.lib.optionalString (builtins.pathExists ./cosmic-theme.sh) ''
    PATH=$PATH:\${pkgs.cosmic-settings}/bin sh \${./cosmic-theme.sh} $out/share/skel $out/share/distrosmith/profiles
  ''}
  \${pkgs.lib.optionalString (builtins.pathExists ./budgie-theme.sh) ''
    sh \${./budgie-theme.sh} \${pkgs.budgie-desktop}/share/budgie-desktop/labwc/rc.xml $out/share/skel
  ''}
  mkdir -p $out/share/dconf-db
  for keys in $out/share/dconf-keys/*; do
    [ ! -d "$keys" ] || dconf compile "$out/share/dconf-db/$(basename "$keys")" "$keys"
  done
''
`;

const BOOTLOADERS: Record<string, Record<string, NixValue>> = {
  grub: {
    'boot.loader.grub.enable': true,
    'boot.loader.grub.efiSupport': true,
    'boot.loader.grub.efiInstallAsRemovable': true,
    'boot.loader.grub.device': nix('answers.disk'),
  },
  'systemd-boot': { 'boot.loader.systemd-boot.enable': true, 'boot.loader.efi.canTouchEfiVariables': true },
  limine: { 'boot.loader.limine.enable': true, 'boot.loader.efi.canTouchEfiVariables': true },
};
const attributeOf = (line: string): string => line.trim().split(' = ')[0]!;
/** Sessions that NixOS names differently. */
const NIX_SESSIONS: Record<string, string> = { xfce: 'xfce', i3: 'none+i3' };
/** From this release NixOS always starts with systemd and refuses the option. */
const SYSTEMD_INITRD_ONLY = '26.11';
/** Lets the installed system be checked before anyone has chosen a password. It matches no password, and the installer replaces it. */
const PLACEHOLDER_HASH = `$6$placeholder$${'.'.repeat(86)}`;
const DNS_SERVERS: Record<string, string[]> = {
  cloudflare: ['1.1.1.1', '1.0.0.1'],
  quad9: ['9.9.9.9', '149.112.112.112'],
};

function configuration(context: Context, resolution: Resolution, files: OsFile[], uiFont: string): string {
  const { config, slots } = context;
  const { identity, system, software, terminal, users, look, base } = config;
  const keyboard = parseKeyboard(identity.keyboard);
  const graphical = hasDesktop(context);
  const immutable = base.model === 'immutable';
  const fonts = resolution.selections
    .filter(({ component }) => component.kind === 'font')
    .map(({ component }) => component.name);
  const attributes = (keep: (reason: string) => boolean) =>
    resolution.packages
      .filter(({ source, reason }) => source === 'repo' && keep(reason))
      .map(({ name }) => `pkgs.${name}`);
  const fontPackages = attributes((reason) => fonts.includes(reason));
  const splash = look.splash.style !== 'none';
  const themedMenu = look.bootMenu.layout !== 'text';
  const etc = Object.fromEntries(
    files
      .filter(({ path }) => path.startsWith('/etc/') && !path.startsWith('/etc/skel/'))
      .map(({ path, mode }) => [
        path.slice(5),
        { source: nix(`./files${path}`), ...(mode ? { mode: mode.toString(8).padStart(4, '0') } : {}) },
      ]),
  );
  const elsewhere = files.filter(({ path }) => !path.startsWith('/etc/'));

  const options = nixOptions({
    'system.stateVersion': context.release.version,
    'system.nixos.distroName': identity.name,
    'system.nixos.extraOSReleaseArgs': { PRETTY_NAME: prettyName(identity) },
    'system.nixos.distroId': slug(identity.id),
    'system.nixos.label': `${identity.version}-${slug(identity.codename || 'stable')}`,
    'networking.hostName': nix(`lib.mkDefault ${JSON.stringify(identity.hostname)}`),
    'networking.nameservers': DNS_SERVERS[system.dns],
    'time.timeZone': identity.timezone,
    'i18n.defaultLocale': identity.locale,
    'console.keyMap': nix(`lib.mkDefault ${JSON.stringify(keyboard.console)}`),
    'services.xserver.xkb.layout': keyboard.layout,
    'services.xserver.xkb.variant': keyboard.variant,
    'nixpkgs.config.allowUnfree': resolution.selections.some(({ component }) => component.nonfree),
    'nix.settings.experimental-features': ['nix-command', 'flakes'],
    'nix.gc': { automatic: true, dates: 'weekly', options: '--delete-older-than 30d' },
    'environment.systemPackages': nix(
      `[ look ] ++ (with pkgs; [ jq git ${graphical ? 'zenity ' : ''}mkpasswd ]) ++ [\n    ${attributes((reason) => !fonts.includes(reason)).join('\n    ')}\n  ]`,
    ),
    'environment.pathsToLink': ['/share'],
    'environment.shellAliases': terminal.aliases,
    'environment.variables': {
      EDITOR: ({ neovim: 'nvim', helix: 'hx' } as Record<string, string>)[terminal.editor] ?? terminal.editor,
      ...terminal.env,
    },
    'fonts.packages': nix('fontPackages'),
    'fonts.fontconfig.defaultFonts': graphical
      ? { sansSerif: [uiFont], monospace: [generatedMono(context)] }
      : undefined,
    'boot.kernelParams': system.kernelParams.filter((parameter) => parameter !== 'splash'),
    'boot.kernelModules': system.modules,
    'boot.blacklistedKernelModules': system.blockedModules,
    'boot.kernel.sysctl': system.sysctl,
    'boot.plymouth': splash
      ? { enable: true, theme: systemThemeName(look, 'plymouth'), themePackages: nix('[ look ]') }
      : undefined,
    'boot.initrd.systemd.enable':
      (context.release.version < SYSTEMD_INITRD_ONLY && (splash || immutable)) || undefined,
    'boot.loader.timeout': nix(`lib.mkDefault ${look.bootMenu.timeout}`),
    'boot.supportedFilesystems': { [system.filesystem]: true },
    zramSwap: system.swap === 'zram' ? { enable: true } : undefined,
    // The module for live images turns this on.
    'hardware.enableRedistributableFirmware': nix(`lib.mkForce ${system.firmware}`),
    'hardware.bluetooth.enable': system.bluetooth,
    'services.blueman.enable':
      system.bluetooth && graphical && !['gnome', 'kde', 'cosmic'].includes(context.primary.id),
    'hardware.cpu.intel.updateMicrocode': system.microcode || undefined,
    'hardware.cpu.amd.updateMicrocode': system.microcode || undefined,
    'services.printing.enable': system.printing,
    'services.libinput': context.desktops.some(({ session }) => session === 'x11')
      ? { enable: true, touchpad: { naturalScrolling: config.shell.naturalScroll } }
      : undefined,
    'security.sudo.wheelNeedsPassword': nix(`lib.mkDefault ${users.sudo === 'password'}`),
    'users.motd': terminal.motd || undefined,
    'users.defaultUserShell': nix(`pkgs.${terminal.shell === 'bash' ? 'bashInteractive' : terminal.shell}`),
    [`programs.${terminal.shell}.enable`]: terminal.shell === 'bash' ? undefined : true,
    'programs.starship.enable': terminal.prompt === 'starship' || undefined,
    'programs.zoxide.enable': terminal.replacements.includes('zoxide') || undefined,
    'services.flatpak.enable': (graphical && (software.flathub || software.flatpaks.length > 0)) || undefined,
    'xdg.portal': graphical
      ? {
          enable: true,
          extraPortals: nix('[ pkgs.xdg-desktop-portal-gtk ]'),
          config: { common: { default: '*' } },
        }
      : undefined,
    'system.autoUpgrade':
      software.autoUpdates === 'off'
        ? undefined
        : {
            enable: true,
            flake: '/etc/nixos#installed',
            flags: ['--update-input', 'nixpkgs'],
            allowReboot: false,
          },
    'programs.dconf': graphical
      ? {
          enable: true,
          profiles: {
            user: { databases: nix('[ "${look}/share/dconf-db/distro" ]') },
            ...(slots.displayManager === 'gdm'
              ? { gdm: { databases: nix('lib.mkBefore [ "${look}/share/dconf-db/gdm" ]') } }
              : {}),
          },
        }
      : undefined,
    'systemd.user.services."org.gnome.Shell@gdm"':
      slots.displayManager === 'gdm'
        ? {
            overrideStrategy: 'asDropin',
            enableDefaultPath: false,
            environment: { G_RESOURCE_OVERLAYS: '/org/gnome/shell/theme=%t/distrosmith-greeter' },
            serviceConfig: {
              ExecStartPre: nix(
                '"-${pkgs.gjs}/bin/gjs -m ${look}/libexec/distrosmith-greeter-theme %t/distrosmith-greeter"',
              ),
            },
          }
        : undefined,
    'services.displayManager.sddm.theme':
      slots.displayManager === 'sddm' ? systemThemeName(look, 'sddm') : undefined,
    'services.displayManager.defaultSession': graphical
      ? nix(
          `lib.mkDefault ${JSON.stringify(NIX_SESSIONS[context.primary.id] ?? context.primary.sessionFile)}`,
        )
      : undefined,
    'services.greetd.settings.default_session.command':
      slots.displayManager === 'greetd'
        ? nix(
            `"\${pkgs.tuigreet}/bin/tuigreet --time --remember --asterisks --sessions \${config.services.displayManager.sessionData.desktops}/share/wayland-sessions"`,
          )
        : undefined,
    // Any other font path makes every build compile Xwayland instead of downloading it.
    'environment.loginShellInit': softwareRendering(context),
    'programs.xwayland.defaultFontPath': graphical ? '' : undefined,
    'boot.loader.grub.theme': themedMenu
      ? nix(`"\${look}/share/grub/themes/${systemThemeName(look, 'grub')}"`)
      : undefined,
    ...(immutable
      ? {
          'users.mutableUsers': false,
          'system.etc.overlay': { enable: true, mutable: nix('lib.mkDefault false') },
          'services.userborn.enable': true,
          'services.resolved.enable': true,
          'services.openssh.hostKeys': nix(
            '[ { type = "ed25519"; path = "/var/lib/ssh/ssh_host_ed25519_key"; } ]',
          ),
        }
      : {}),
    'environment.etc': { ...etc, ...(immutable ? SEALED_ETC_LINKS : {}) },
    'systemd.tmpfiles.rules': elsewhere.length
      ? nix(
          `[\n${elsewhere.map(({ path, mode }) => `    "C+ ${path} ${(mode ?? 0o644).toString(8).padStart(4, '0')} - - - \${./files${path}}"`).join('\n')}\n  ]`,
        )
      : undefined,
  });
  // Nix refuses an attribute that is defined twice in one file, even with the same value.
  const defined = new Set(options.split('\n').map(attributeOf));
  const chosen = resolution.nixos
    .filter((line) => !defined.has(attributeOf(line)))
    .map((line) => `  ${line}`)
    .join('\n');
  return `# Generated by Distrosmith. Edit it freely on an installed system, then run: sudo nixos-rebuild switch --flake /etc/nixos#installed
{ config, lib, pkgs, ... }:
let
  fontPackages = [ ${fontPackages.join(' ')} ];
  look = import ./look.nix { inherit pkgs fontPackages; uiFont = ${JSON.stringify(uiFont)}; };
in {
${options}

${chosen}

  # Gives each new home the default look without replacing anything already there.
  # Signing in waits for basic.target, so no desktop can write its own settings first.
  systemd.user.services.home-defaults = {
    wantedBy = [ "basic.target" ];
    before = [ "basic.target" ];
    unitConfig.DefaultDependencies = false;
    serviceConfig = { Type = "oneshot"; ExecStart = "\${pkgs.coreutils}/bin/cp -r --no-preserve=mode --update=none \${look}/share/skel/. %h/"; };
  };
${system.enableServices.map((name) => `  systemd.services.${JSON.stringify(name)}.enable = true;`).join('\n')}
${system.disableServices.map((name) => `  systemd.services.${JSON.stringify(name)}.enable = lib.mkForce false;`).join('\n')}
${flathubService(context)}
}
`;
}

const generatedMono = ({ config: { look } }: Context): string =>
  findComponent(look.fonts.mono, 'font')?.name ?? look.fonts.mono;

/** A sealed /etc hides anything written there, so what must stay writable lives in /var. */
const SEALED_ETC_LINKS = Object.fromEntries(
  [
    ['nixos', '/var/lib/nixos-config'],
    ['NetworkManager/system-connections', '/var/lib/NetworkManager/system-connections'],
  ].map(([path, source]) => [path!, { source: source!, mode: 'direct-symlink' }]),
);

const flathubService = (context: Context): string => {
  const { flathub, flatpaks, apps } = context.config.software;
  if (!hasDesktop(context) || !(flathub || flatpaks.length || apps.length)) return '';
  return `  systemd.services.flathub = {
    wantedBy = [ "multi-user.target" ]; after = [ "network-online.target" ]; wants = [ "network-online.target" ]; path = [ pkgs.flatpak ];
    enable = config.services.flatpak.enable;
    serviceConfig = { Type = "oneshot"; Restart = "on-failure"; RestartSec = 60; };
    script = "flatpak remote-add --system --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo${flatpaks.length ? `; flatpak install --system --noninteractive flathub ${flatpaks.join(' ')}` : ''}";
  };`;
};

function liveModule(context: Context): string {
  const { config, slots } = context;
  const { users, image, installer } = config;
  const greetd = slots.displayManager === 'greetd' && users.autologin;
  const packages = [
    ...(hasDesktop(context) ? ['liveSession', 'neverIdle'] : []),
    ...(installer.mode === 'none' ? [] : ['install', 'installLauncher', 'pkgs.gptfdisk', 'pkgs.dosfstools']),
  ];
  return `{ config, lib, pkgs, modulesPath, ... }:
let
  install = pkgs.writeScriptBin "distrosmith-install" (builtins.readFile ./install.sh);
  installLauncher = pkgs.writeTextDir "share/applications/distrosmith-install.desktop" ${nixString(installLauncher(config.identity.name))};
  liveSession = pkgs.writeScriptBin "live-session" (builtins.readFile ./live-session.sh);
  neverIdle = lib.hiPrio (pkgs.writeScriptBin "swayidle" ${nixString(IDLE_NOTHING)});
in {
  imports = [ "\${modulesPath}/installer/cd-dvd/iso-image.nix" "\${modulesPath}/profiles/all-hardware.nix" ];
  isoImage = {
    makeEfiBootable = ${image.uefi}; makeUsbBootable = true; makeBiosBootable = ${image.bios};
    volumeID = ${JSON.stringify(volumeLabel(config))};
    squashfsCompression = ${JSON.stringify(image.compression === 'zstd' ? `zstd -Xcompression-level ${image.level}` : image.compression)};
    grubTheme = lib.mkIf (config.boot.loader.grub.theme != null) config.boot.loader.grub.theme;
    contents = [ { source = ./config.json; target = "/.distrosmith/config.json"; } ];
  };
  image.fileName = lib.mkForce ${JSON.stringify(imageFileName(config))};
  boot.loader.grub.memtest86.enable = lib.mkForce false;
  swapDevices = lib.mkForce [ ];
${config.base.model === 'immutable' ? '  system.etc.overlay.mutable = true;\n' : ''}  security.sudo.wheelNeedsPassword = lib.mkForce false;
  users.users.${users.live} = { isNormalUser = true; extraGroups = [ ${administratorGroups(
    'nixos',
    users.groups,
  )
    .map((group) => JSON.stringify(group))
    .join(' ')} "networkmanager" ]; initialHashedPassword = ""; };
${users.autologin && hasDesktop(context) && !greetd ? `  services.displayManager.autoLogin = { enable = true; user = "${users.live}"; };` : ''}
${greetd ? `  services.greetd.settings.initial_session = { command = "${sessionCommand(context)}"; user = "${users.live}"; };` : ''}
${hasDesktop(context) ? '' : `  services.getty.autologinUser = lib.mkForce "${users.live}";`}
  environment.systemPackages = [ ${packages.join(' ')} ];
${hasDesktop(context) ? `  environment.etc."xdg/autostart/live-session.desktop".text = ${nixString(liveAutostart('live-session'))};` : ''}
${
  installer.mode === 'none'
    ? ''
    : `  environment.etc."distrosmith/install.conf".source = ./install.conf;
  environment.etc."distrosmith/flake".source = ./.;`
}
  systemd.services.distrosmith-test = {
    wantedBy = [ "multi-user.target" ]; after = [ "multi-user.target" "graphical.target" ];
    unitConfig.ConditionVirtualization = "vm";
    path = [ "/run/current-system/sw" pkgs.gawk ];
    serviceConfig = { Type = "idle"; TimeoutStartSec = 0; ExecStart = "\${pkgs.bash}/bin/sh \${./test-agent.sh}"; };
  };
}
`;
}

const installedModule = ({ config }: Context): string => `{ config, lib, pkgs, ... }:
let answers = builtins.fromJSON (builtins.readFile ./answers.json);
in {
  imports = [ ./hardware-configuration.nix ];
${nixOptions(BOOTLOADERS[config.system.bootloader] ?? BOOTLOADERS.grub!)}
  users.users.\${answers.user} = { isNormalUser = true; extraGroups = [ ${administratorGroups(
    'nixos',
    config.users.groups,
  )
    .map((group) => JSON.stringify(group))
    .join(' ')} "networkmanager" ]; hashedPassword = answers.passwordHash; };
  users.allowNoPasswordLogin = answers.passwordHash == "!";
}
`;

/** Moves files that other distributions keep in /usr and /etc/skel into the look package. */
function lookFiles(files: OsFile[]): OsFile[] {
  const target = (path: string): string | undefined => {
    if (/^\/usr\/(share|bin|libexec)\//.test(path)) return path.slice(4);
    if (path.startsWith('/etc/skel/')) return `/share/skel/${path.slice(10)}`;
    const [, database, keys] = /^\/etc\/dconf\/db\/(\w+)\.d\/(.+)$/.exec(path) ?? [];
    if (database) return `/share/dconf-keys/${database}/${keys}`;
    return undefined;
  };
  return files.flatMap((entry) => {
    const path = target(entry.path);
    return path ? [{ ...entry, path }] : [];
  });
}

export function nixosFlake(config: DistroConfig, resolution: Resolution, testAgent: string): OsFile[] {
  const { context } = resolution;
  const theme = generateTheme(config, context);
  const shipped = [
    ...theme.files,
    ...terminalFiles(context).filter(({ path }) => path.startsWith('/usr/bin/')),
  ];
  const files = [...autostartFiles(context), ...customFiles(context)];
  const below = (directory: string, entries: OsFile[]) =>
    entries.map((entry) => ({ ...entry, path: `${directory}${entry.path}` }));
  return mergeFiles(
    [
      file('/flake.nix', flake(config, context.release.version)),
      file('/look.nix', LOOK_PACKAGE),
      ...themeScripts(config).map(([desktop, body]) => file(`/${desktop}-theme.sh`, body)),
      file('/configuration.nix', configuration(context, resolution, files, theme.active.fonts.ui)),
      file('/live.nix', liveModule(context)),
      file('/installed.nix', installedModule(context)),
      file('/config.json', JSON.stringify(config, null, 2)),
      file('/answers.json', JSON.stringify({ user: 'user', passwordHash: PLACEHOLDER_HASH, disk: 'nodev' })),
      file(
        '/hardware-configuration.nix',
        '{ fileSystems."/" = { device = "/dev/disk/by-label/system"; fsType = "ext4"; }; }\n',
      ),
      script('/live-session.sh', SHELL['live-session']),
      script('/install.sh', SHELL['nix-install'].replace('#!/bin/bash', '#!/usr/bin/env bash')),
      file('/install.conf', installConfig(context, resolution.estimate.installed)),
      script('/test-agent.sh', testAgent.replace('#!/bin/sh', '#!/usr/bin/env bash')),
    ],
    below('/look', lookFiles(shipped)),
    below('/files', files),
  );
}

const NIX_PATHS = Object.fromEntries(
  Object.entries(INSTALL_PATHS).map(([kind, path]) => [kind, `/look${path.slice(4)}`]),
) as typeof INSTALL_PATHS;

export function nixosPlan(config: DistroConfig, resolution: Resolution, testAgent: string): BuildPlan {
  const fileName = imageFileName(config);
  const command = 'nix --extra-experimental-features "nix-command flakes" --accept-flake-config';
  return {
    name: config.identity.id,
    title: `${config.identity.name} ${config.identity.version}`,
    fileName,
    volume: volumeLabel(config),
    config,
    packageCache: '',
    toolchain: {
      image: 'docker.io/nixos/nix:latest',
      setup: 'nix-env -iA nixpkgs.xorriso nixpkgs.jq nixpkgs.util-linux nixpkgs.gawk nixpkgs.gnused',
      commands: ['nix', 'xorriso'],
    },
    imports: importTargets(config, NIX_PATHS),
    importStage: 'configuration',
    stages: [
      {
        id: 'configuration',
        title: 'Writing the NixOS configuration',
        tree: 'image',
        weight: 2,
        files: nixosFlake(config, resolution, testAgent),
        script: '',
      },
      {
        id: 'evaluate',
        title: 'Checking the configuration',
        tree: 'image',
        weight: 8,
        network: true,
        files: [],
        script: `cd "$IMAGE"\n${command} flake lock "path:$IMAGE"\n${command} eval --raw "path:$IMAGE#nixosConfigurations.installed.config.system.build.toplevel.drvPath" >/dev/null\n${command} eval --raw "path:$IMAGE#nixosConfigurations.live.config.system.build.isoImage.drvPath" >/dev/null`,
      },
      {
        id: 'build',
        title: 'Building the image',
        tree: 'output',
        weight: 80,
        network: true,
        files: [],
        script: `${command} build "path:$IMAGE#iso" --out-link "$WORK/result" --print-build-logs --log-format bar-with-logs 2>&1
cp -L "$WORK"/result/iso/*.iso "$OUT/$FILE_NAME"; chmod 644 "$OUT/$FILE_NAME"
${command} path-info --recursive --size "path:$IMAGE#nixosConfigurations.live.config.system.build.toplevel" > "$WORK/packages"
awk '{print $1}' "$WORK/packages" | sort > "$OUT/$FILE_NAME.packages"
awk '{total += $2} END {printf "::metric installed %.0f\\n", total}' "$WORK/packages"`,
      },
      {
        id: 'verify',
        title: 'Checking the image',
        tree: 'output',
        weight: 2,
        files: [],
        script: `cd "$OUT"
xorriso -indev "$FILE_NAME" -report_el_torito plain 2>/dev/null
${recordImage(config)}`,
      },
    ],
  };
}
