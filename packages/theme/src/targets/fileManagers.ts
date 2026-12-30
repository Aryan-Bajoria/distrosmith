import type { OsFile } from '@distrosmith/core';
import { quoted, type Target, type Variant } from '../variant.ts';
import { channel } from '../xfconf.ts';

const thunar = ({ look: { fileManager } }: Variant): OsFile =>
  channel('thunar', {
    'last-view': fileManager.view === 'list' ? 'ThunarDetailsView' : 'ThunarIconView',
    'last-show-hidden': fileManager.hidden,
    'misc-single-click': fileManager.singleClick,
    'last-icon-view-zoom-level': {
      small: 'THUNAR_ZOOM_LEVEL_75_PERCENT',
      medium: 'THUNAR_ZOOM_LEVEL_100_PERCENT',
      large: 'THUNAR_ZOOM_LEVEL_150_PERCENT',
    }[fileManager.iconSize],
  });

/** Caja and Nemo both grew out of the same file manager and share its settings. */
const nautilusFamily = (schema: string, { look: { fileManager } }: Variant): Record<string, string> => ({
  [`${schema}/preferences/default-folder-viewer`]: quoted(
    fileManager.view === 'list' ? 'list-view' : 'icon-view',
  ),
  [`${schema}/preferences/click-policy`]: quoted(fileManager.singleClick ? 'single' : 'double'),
  [`${schema}/preferences/show-hidden-files`]: String(fileManager.hidden),
  [`${schema}/icon-view/default-zoom-level`]: quoted(
    { small: 'small', medium: 'standard', large: 'large' }[fileManager.iconSize],
  ),
});

export const fileManagers: Target = (variant) => {
  const installed = new Set(variant.context.desktops.map(({ files }) => files));
  return {
    home: installed.has('thunar') ? [thunar(variant)] : [],
    dconf: {
      ...(installed.has('caja') ? nautilusFamily('org/mate/caja', variant) : {}),
      ...(installed.has('nemo') ? nautilusFamily('org/nemo', variant) : {}),
    },
  };
};
