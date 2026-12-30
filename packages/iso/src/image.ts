import { file, quote, type DistroConfig, type OsFile, type Stage } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { systemThemeName } from '@distrosmith/theme';
import { SHELL } from './shell.generated.ts';

/** Where a distribution's live system looks for its files, and how it is told to. */
export interface LiveLayout {
  squashfs: string;
  parameters: string;
}

export const volumeLabel = ({ image, identity }: DistroConfig): string =>
  image.label ||
  `${identity.id}_${identity.version}`
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .slice(0, 32);

export const imageFileName = ({ identity, base }: DistroConfig): string =>
  `${identity.id}-${identity.version}-${base.arch}${base.model === 'immutable' ? '-immutable' : ''}.iso`;

const COMPRESSION: Record<DistroConfig['image']['compression'], (level: number) => string> = {
  zstd: (level) => `-comp zstd -Xcompression-level ${level}`,
  xz: () => '-comp xz -Xbcj x86 -Xdict-size 100%',
  lz4: () => '-comp lz4 -Xhc',
  gzip: () => '-comp gzip',
};

const GRUB_FONT = 'Distrosmith Regular 18';

/** The machine's serial number tells the menu that an automated test is starting it. */
const TEST_MODE = `if insmod smbios; then
  smbios --type 1 --get-string 7 --set machine_serial
  if [ "$machine_serial" = distrosmith-live -o "$machine_serial" = distrosmith-install ]; then
    set timeout=0
    set test_parameters="console=tty0 console=ttyS0"
  fi
fi
`;

export interface LiveEntry {
  id: 'install' | 'live' | 'basic';
  title: string;
  parameters: string;
}

/** Ways to start the image, in the order the boot menu lists them. */
export const liveEntries = ({ identity: { name }, installer, image }: DistroConfig): LiveEntry[] => [
  ...(installer.mode === 'unattended'
    ? [
        {
          id: 'install',
          title: `Erase ${installer.disk || 'the disk'} and install ${name}`,
          parameters: 'distrosmith.auto',
        } as const,
      ]
    : []),
  ...(image.live || installer.mode !== 'unattended'
    ? [{ id: 'live', title: image.live ? `Start ${name}` : `Install ${name}`, parameters: '' } as const]
    : []),
  { id: 'basic', title: `${name}, basic graphics`, parameters: 'nomodeset' },
];

export function liveMenu({ config, slots }: Context, layout: LiveLayout): string {
  const { identity, look, installer, image, system } = config;
  const name = identity.name;
  const parameters = system.kernelParams.join(' ');
  const themed = look.bootMenu.layout !== 'text';
  const entry = (title: string, id: string, extra = '') => `menuentry "${title}" --id ${id} {
  linux /boot/vmlinuz ${layout.parameters} ${parameters} ${extra} $test_parameters
  initrd /boot/initramfs
}`;
  const console_ = slots.displayManager === 'none' ? '' : 'systemd.unit=multi-user.target';
  const entries = [
    ...liveEntries(config).map(({ id, title, parameters: extra }) => entry(title, id, extra)),
    ...(console_ ? [entry(`${name}, text console`, 'console', console_)] : []),
    ...(image.bios
      ? [
          'if [ "$grub_platform" = pc ]; then\n  menuentry "Start from the internal disk" { set root=(hd1); chainloader +1; }\nfi',
        ]
      : []),
    'if [ "$grub_platform" = efi ]; then\n  menuentry "Firmware settings" { fwsetup; }\nfi',
  ];
  const timeout =
    installer.mode === 'unattended' ? Math.max(30, look.bootMenu.timeout) : look.bootMenu.timeout;
  return `serial --unit=0 --speed=115200
${SHELL['grub-live']}
loadfont /boot/grub/fonts/unicode.pf2
if [ -f /boot/grub/fonts/ui-18.pf2 ]; then loadfont /boot/grub/fonts/ui-18.pf2; loadfont /boot/grub/fonts/ui-32.pf2; fi
terminal_output gfxterm
${themed ? `set theme=/boot/grub/themes/${systemThemeName(look, 'grub')}/theme.txt\nexport theme` : ''}
set timeout=${timeout}
set default=0
${TEST_MODE}
${entries.join('\n')}
`;
}

/** Turns the interface font into bitmap fonts GRUB can draw, inside the finished system. */
const grubFonts = (
  family: string,
): string => `font=$(in_root fc-match -f '%{file}' ${quote(family)} 2>/dev/null || true)
mkdir -p "$IMAGE/boot/grub/fonts"
make_font=$(command -v grub-mkfont || command -v grub2-mkfont || true)
if [ -n "$font" ] && [ -f "$ROOT$font" ] && [ -n "$make_font" ]; then
  for size in 18 32; do "$make_font" -n Distrosmith -s $size -o "\${IMAGE:?}/boot/grub/fonts/ui-$size.pf2" "$ROOT$font" || rm -f "\${IMAGE:?}/boot/grub/fonts/ui-$size.pf2"; done
fi`;

const compressionOf = ({ image, base }: DistroConfig): string =>
  COMPRESSION[image.compression](image.level).replace(
    '-Xbcj x86',
    base.arch === 'x86_64' ? '-Xbcj x86' : '-Xbcj arm',
  );

/** Packs ROOT into a squashfs at a path inside the image. */
export const packSystem = (
  config: DistroConfig,
  path: string,
): string => `mkdir -p "$IMAGE/$(dirname ${quote(path)})"
mksquashfs "$ROOT" "$IMAGE/"${quote(path)} ${compressionOf(config)} -b 1M -noappend -percentage -xattrs \\
  -wildcards -e 'proc/*' 'sys/*' 'dev/*' 'run/*' 'tmp/*' 'var/cache/apt/*.bin' 2>&1 | tr '\\r' '\\n' | while read -r line; do
    case "$line" in ''|*[!0-9]*) echo "$line" ;; *) progress "$line" "Compressing" ;; esac
  done
[ -s "$IMAGE/"${quote(path)} ] || fail "The compressed system was not written"
stat -c %s "$IMAGE/"${quote(path)} | sed 's/^/::metric squashfs /'`;

/** Lists what is in the finished image, and writes its checksum and size. */
export const recordImage = ({
  image,
}: DistroConfig): string => `xorriso -indev "$FILE_NAME" -find / -type f -exec lsdl -- 2>/dev/null | awk '{size=$5; $1=$2=$3=$4=$5=$6=$7=$8=""; sub(/^ +/, ""); gsub(/\\047/, ""); print size "\\t" $0}' > "$FILE_NAME.contents"
if [ -d "$ROOT/usr" ]; then
  [ ! -r "$ROOT/usr/share/distrosmith/packages" ] || cp "$ROOT/usr/share/distrosmith/packages" "$FILE_NAME.packages"
  du -sxk "$ROOT" 2>/dev/null | awk '{print "::metric installed " $1 * 1024}'
fi
${image.checksum}sum "$FILE_NAME" | tee "$FILE_NAME.${image.checksum}"
stat -c %s "$FILE_NAME" | sed 's/^/::metric iso /'`;

export function imageStages(context: Context, layout: LiveLayout, uiFont: string): Stage[] {
  const { config } = context;
  const { image } = config;
  const label = volumeLabel(config);
  const platforms = [
    image.bios && 'i386-pc',
    image.uefi && (config.base.arch === 'aarch64' ? 'arm64-efi' : 'x86_64-efi'),
  ].filter(Boolean) as string[];
  return [
    {
      id: 'squashfs',
      title: 'Compressing the system',
      tree: 'image',
      weight: 20,
      files: [],
      script: `mkdir -p "$IMAGE/$(dirname ${layout.squashfs})" "$IMAGE/boot"
. "$ROOT/usr/lib/distrosmith/common.sh"
cp "$(kernel_image "$ROOT")" "$IMAGE/boot/vmlinuz"
cp "$(initramfs_image "$ROOT")" "$IMAGE/boot/initramfs"
chmod 644 "$IMAGE"/boot/*
${packSystem(config, layout.squashfs)}`,
    },
    {
      id: 'bootloader',
      title: 'Adding the boot menu',
      tree: 'image',
      weight: 2,
      files: [
        file('/boot/grub/grub.cfg', liveMenu(context, layout)),
        file('/.distrosmith/config.json', JSON.stringify(config, null, 2)),
      ],
      script: `${grubFonts(uiFont)}
if [ -d "$ROOT/usr/share/grub/themes/${systemThemeName(config.look, 'grub')}" ]; then
  mkdir -p "$IMAGE/boot/grub/themes"; cp -r "$ROOT/usr/share/grub/themes/${systemThemeName(config.look, 'grub')}" "$IMAGE/boot/grub/themes/"
fi
for unicode in /usr/share/grub/unicode.pf2 /usr/share/grub2/unicode.pf2 /boot/grub2/fonts/unicode.pf2; do [ ! -f "$unicode" ] || cp "$unicode" "$IMAGE/boot/grub/fonts/unicode.pf2"; done
[ -e "$IMAGE/boot/grub/fonts/ui-18.pf2" ] || sed -i 's/${GRUB_FONT.replace('18', '[0-9]*')}/Unifont Regular 16/' "$IMAGE"/boot/grub/themes/*/theme.txt 2>/dev/null || true`,
    },
    {
      id: 'image',
      title: 'Writing the ISO image',
      tree: 'output',
      weight: 5,
      files: [],
      script: `make_image=$(command -v grub-mkrescue || command -v grub2-mkrescue) || fail "grub-mkrescue is not installed"
platforms=
for platform in ${platforms.join(' ')}; do
  for library in /usr/lib/grub /usr/lib/grub2; do [ ! -d "$library/$platform" ] || platforms="$platforms $library/$platform"; done
done
[ -n "$platforms" ] || fail "GRUB files for ${platforms.join(' and ')} are not installed"
staging=$(mktemp -d "$WORK/iso.XXXX"); trap 'rm -rf "$staging"' EXIT
cp -a --reflink=auto "$IMAGE/." "$staging/"
find "$staging" -exec touch -hd "@$SOURCE_DATE_EPOCH" {} +
stamp=$(date -u -d "@$SOURCE_DATE_EPOCH" +%Y%m%d%H%M%S00)
if [ "$(echo $platforms | wc -w)" = 1 ]; then only="--directory=$(echo $platforms)"; else only=; fi
rm -f "$OUT/$FILE_NAME"
"$make_image" $only -o "$OUT/$FILE_NAME" "$staging" -volid ${quote(label)} --modification-date="$stamp" ${image.reproducible ? '--set_all_file_dates "$stamp"' : ''} 2>&1 | while read -r line; do
  percent=$(echo "$line" | sed -n 's/.* \\([0-9]*\\)\\.[0-9]*% done.*/\\1/p'); [ -z "$percent" ] || progress "$percent" "Writing"
  case "$line" in *UPDATE*) ;; *) echo "$line" ;; esac
done
[ -s "$OUT/$FILE_NAME" ] || fail "The image was not written"`,
    },
    {
      id: 'verify',
      title: 'Checking the image',
      tree: 'output',
      weight: 2,
      files: [],
      script: `cd "$OUT"
[ "$(xorriso -indev "$FILE_NAME" -pvd_info 2>/dev/null | sed -n "s/^Volume Id *: '\\{0,1\\}\\([^']*\\)'\\{0,1\\}$/\\1/p")" = ${quote(label)} ] || fail "The volume label is wrong"
xorriso -indev "$FILE_NAME" -report_el_torito plain 2>/dev/null | tee "$FILE_NAME.boot"
${image.uefi ? 'grep -q "UEFI" "$FILE_NAME.boot" || fail "The image cannot start on UEFI computers"' : ''}
${image.bios ? 'grep -q "BIOS" "$FILE_NAME.boot" || fail "The image cannot start on BIOS computers"' : ''}
rm -f "$FILE_NAME.boot"
${recordImage(config)}
grep -q '/${layout.squashfs}$' "$FILE_NAME.contents" || fail "The system is missing from the image"`,
    },
  ];
}

export const installedOnly = (entry: OsFile): OsFile => ({
  ...entry,
  path: `/usr/share/distrosmith/installed${entry.path}`,
});
