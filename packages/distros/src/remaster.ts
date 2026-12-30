import { file, mergeFiles, quote, type BuildPlan, type DistroConfig, type Stage } from '@distrosmith/core';
import type { Resolution } from '@distrosmith/engine';
import { imageFileName, packSystem, recordImage } from '@distrosmith/iso';
import { INSTALL_PATHS, generateTheme } from '@distrosmith/theme';
import { importTargets } from './imports.ts';
import { themeCaches, backendFor, install, lines, userStage } from './stages.ts';
import { customFiles, loadShellStart, terminalFiles, userScripts } from './system.ts';

/**
 * Changes an image made by someone else. Its own live boot, installer and kernel stay as they
 * are; packages, look, files and scripts are applied to the system inside. The HFS+ layer some
 * images carry for old Macs is dropped, because its partition cannot follow the new contents.
 */
export function remasterPlan(config: DistroConfig, resolution: Resolution): BuildPlan {
  const { context } = resolution;
  const { base, software, identity } = config;
  const backend = backendFor(base.distro);
  const theme = generateTheme(config, context);
  const system = base.imageSystem;
  const added = resolution.packages
    .filter(({ reason, source }) => source === 'repo' && reason === 'Your package list')
    .map(({ name }) => name);
  const stages: Stage[] = [
    {
      id: 'unpack',
      title: 'Unpacking the existing image',
      tree: 'root',
      weight: 10,
      files: [],
      script: `sector=$(xorriso -indev "$SOURCE_IMAGE" -find ${quote(system)} -exec report_lba -- 2>/dev/null | sed -n 's/.*lba: *[0-9]* *, *\\([0-9]*\\).*/\\1/p' | head -n 1)
[ -n "$sector" ] || fail "The system inside the image was not found"
unsquashfs -f -n -o $((sector * 2048)) -d "$ROOT" "$SOURCE_IMAGE"`,
    },
    {
      id: 'packages',
      title: 'Changing packages',
      tree: 'root',
      weight: 12,
      network: true,
      files: [file('/usr/lib/distrosmith/distro.sh', backend.adapter)],
      script: lines(
        'retry adapter package_refresh',
        install(added),
        software.remove.length > 0 && `adapter "package_remove ${software.remove.map(quote).join(' ')}"`,
      ),
    },
    ...userStage(context, 'after-packages', 'Running your scripts after the packages'),
    {
      id: 'theme',
      title: 'Applying the look',
      tree: 'root',
      weight: 4,
      files: mergeFiles(theme.files, terminalFiles(context), userScripts(context), customFiles(context)),
      script: lines(
        themeCaches(config),
        loadShellStart(context),
        'adapter package_list > "$ROOT/usr/share/distrosmith/packages"',
        backend.cleanup,
      ),
    },
    ...userStage(context, 'before-image', 'Running your final scripts'),
    {
      id: 'squashfs',
      title: 'Compressing the system',
      tree: 'image',
      weight: 20,
      files: [file('/.distrosmith/config.json', JSON.stringify(config, null, 2))],
      script: packSystem(config, system),
    },
    {
      id: 'image',
      title: 'Writing the ISO image',
      tree: 'output',
      weight: 6,
      files: [],
      script: `[ ! -e "$OUT/$FILE_NAME" ] || rm -f "\${OUT:?}/$FILE_NAME"
xorriso -indev "$SOURCE_IMAGE" -outdev "$OUT/$FILE_NAME" -boot_image any replay -hfsplus off -overwrite on -map "$IMAGE" / -commit 2>&1
cd "$OUT"
${recordImage(config)}`,
    },
  ];
  return {
    name: identity.id,
    title: `${identity.name} ${identity.version}`,
    fileName: imageFileName(config),
    volume: '',
    config,
    stages,
    source: base.image,
    packageCache: backend.packageCache,
    toolchain: backend.toolchain(context),
    imports: importTargets(config, INSTALL_PATHS),
    importStage: 'theme',
  };
}
