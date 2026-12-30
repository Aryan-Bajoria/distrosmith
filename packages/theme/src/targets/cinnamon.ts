import { file } from '@distrosmith/core';
import { pinnedFiles } from './desktops.ts';
import { bindingsOf, customKeys, gtkKeys, nativeKeys } from './nativeKeys.ts';
import { rgba } from '../color.ts';
import { quoted, type Target, type Variant } from '../variant.ts';

const stylesheet = ({ palette: p, look, fonts }: Variant): string => {
  const small = Math.round(look.radius * 0.6);
  return `@import url("/usr/share/cinnamon/theme/cinnamon.css");
stage { font-family: "${fonts.ui}"; font-size: ${fonts.size}pt; color: ${p.text}; }
.panel-top, .panel-bottom, .panel-left, .panel-right { background-color: ${rgba(p.background, look.panelOpacity)}; color: ${p.text}; box-shadow: none; }
.applet-box, .applet-label, .applet-icon, .system-status-icon, .menu, .desklet-header, .workspace-button { color: ${p.text}; }
.applet-box:hover, .grouped-window-list-item-box:hover, .window-list-item-box:hover, .workspace-button:hover { background-color: ${p.raised}; color: ${p.text}; }
.applet-box:checked, .grouped-window-list-item-box:focus, .window-list-item-box:active, .window-list-item-box:checked { background-color: ${p.raised}; color: ${p.text}; }
.grouped-window-list-item-box:active, .grouped-window-list-item-box:focus { border-color: ${p.accent}; }
.grouped-window-list-item-demands-attention, .window-list-item-demands-attention { background-color: ${p.red}; }
.workspace-button:outlined { background-color: ${p.accent}; color: ${p.accentText}; }
.applet-separator-line, .applet-separator-line-vertical { background: ${p.border}; }
.popup-menu-content, .popup-combo-menu, .dialog, .switcher-list, .calendar-main-box, .notification, #notification, #Tooltip, .media-keys-osd, .info-osd, .workspace-switch-osd, .resize-popup, .grouped-window-list-thumbnail-menu, .window-list-preview {
  background-color: ${p.surface}; color: ${p.text}; border: 1px solid ${p.border}; }
.popup-menu-content, .popup-combo-menu, .dialog, .switcher-list, .notification, #notification, .grouped-window-list-thumbnail-menu { border-radius: ${look.radius}px; }
#Tooltip { border-radius: ${small}px; }
.popup-menu-item, .popup-combobox-item, .menu-application-button, .menu-category-button, .menu-application-button-label, .menu-category-button-label { color: ${p.text}; }
.popup-menu-item:active, .popup-combobox-item:active, .menu-application-button-selected, .menu-category-button-selected, .menu-category-button:hover, .menu-favorites-button:hover, .switcher-list .item-box:selected {
  background-color: ${p.raised}; color: ${p.text}; border-radius: ${small}px; border-color: ${p.accent}; }
.popup-menu-item:insensitive, .popup-subtitle-menu-item, .menu-selected-app-description, .menu-category-button-greyed { color: ${p.muted}; }
.popup-sub-menu, .popup-sub-menu .popup-menu-item, .menu-favorites-box { background-color: ${p.background}; color: ${p.text}; border-color: ${p.border}; }
.popup-sub-menu .popup-menu-item:active { background-color: ${p.raised}; }
.popup-separator-menu-item { -gradient-start: ${p.border}; -gradient-end: ${p.border}; }
#menu-search-entry, #appmenu-search-entry, .run-dialog-entry, .prompt-dialog-password-entry, .expo-workspaces-name-entry {
  background-color: ${p.raised}; color: ${p.text}; caret-color: ${p.text}; border-color: ${p.border}; border-radius: ${small}px; selection-background-color: ${p.accent}; selected-color: ${p.accentText}; }
#menu-search-entry:focus, #appmenu-search-entry:focus, .run-dialog-entry:focus, .prompt-dialog-password-entry:focus, .expo-workspaces-name-entry:focus { background-color: ${p.raised}; color: ${p.text}; border-color: ${p.accent}; }
.appmenu-sidebar { background-color: ${p.background}; border-color: ${p.border}; border-radius: ${look.radius}px 0 0 ${look.radius}px; }
.appmenu-application-button, .appmenu-category-button, .appmenu-sidebar-button, .appmenu-application-button-label, .appmenu-category-button-label { color: ${p.text}; }
.appmenu-application-button-selected, .appmenu-category-button:hover, .appmenu-category-button-selected, .appmenu-sidebar-button:hover, .appmenu-sidebar .appmenu-system-button {
  background-color: ${p.raised}; color: ${p.text}; border-color: ${p.border}; border-radius: ${small}px; }
.appmenu-application-button-description, .appmenu-category-button-greyed { color: ${p.muted}; }
.appmenu-sidebar .appmenu-system-button-shutdown { background-color: ${p.red}; color: ${p.background}; }
.notification-button, .notification-icon-button, .sound-player StButton, .dialog .dialog-button { background-color: ${p.raised}; color: ${p.text}; border-radius: ${small}px; }
.dialog .dialog-button:hover, .dialog .dialog-button:focus { background-color: ${p.border}; }
.dialog .dialog-button:default, .dialog .dialog-button:default:hover, .calendar .calendar-today, .calendar-day-base:selected { background-color: ${p.accent}; color: ${p.accentText}; }
.dialog .dialog-button:destructive-action { background-color: ${p.red}; color: ${p.background}; }
.popup-slider-menu-item, .slider, .media-keys-osd .level { -slider-background-color: ${p.raised}; -slider-active-background-color: ${p.accent}; -slider-border-color: ${p.border}; -barlevel-background-color: ${p.raised}; -barlevel-active-background-color: ${p.accent}; }
`;
};

const MENU_KEYS = 'Super_L::Super_R';

/** The menu has room for two shortcuts. Super on its own keeps the first. */
function menuKeys(variant: Variant): string {
  const chosen = bindingsOf(variant).find(({ action }) => action === 'launcher');
  return chosen ? `Super_L::${gtkKeys(chosen)}` : MENU_KEYS;
}

export const cinnamon: Target = (variant) => {
  const { id, look, context } = variant;
  if (!context.desktops.some((desktop) => desktop.id === 'cinnamon')) return {};
  const { shell } = context.config;
  const pinned = pinnedFiles(variant);
  const generated = look.gtkTheme === 'generated';
  const effects = String(look.animation !== 'none');
  return {
    files: generated ? [file(`/usr/share/themes/${id}/cinnamon/cinnamon.css`, stylesheet(variant))] : [],
    // Cinnamon fills in every other setting of these two when it first starts.
    home: [
      file(
        '.config/cinnamon/spices/grouped-window-list@cinnamon.org/2.json',
        JSON.stringify({ 'pinned-apps': { type: 'generic', default: [], value: pinned }, __md5__: '' }),
      ),
      file(
        '.config/cinnamon/spices/menu@cinnamon.org/0.json',
        JSON.stringify({
          'overlay-key': { type: 'keybinding', default: MENU_KEYS, value: menuKeys(variant) },
          // Mint turns this on to show its logo.
          'menu-custom': { type: 'switch', default: false, value: false },
          __md5__: '',
        }),
      ),
    ],
    dconf: {
      ...(generated ? { 'org/cinnamon/theme/name': quoted(id) } : {}),
      'org/cinnamon/panels-enabled': `['1:0:${shell.barPosition}']`,
      'org/cinnamon/panels-height': `['1:${shell.barHeight}']`,
      'org/cinnamon/favorite-apps': `[${pinned.map(quoted).join(', ')}]`,
      // Fedora puts its own logo here.
      'org/cinnamon/app-menu-icon-name': quoted('cinnamon-symbolic'),
      'org/cinnamon/app-menu-label': quoted(''),
      'org/cinnamon/desktop/peripherals/touchpad/natural-scroll': String(shell.naturalScroll),
      'org/cinnamon/number-workspaces': String(shell.workspaces),
      'org/cinnamon/desktop-effects': effects,
      'org/cinnamon/desktop-effects-workspace': effects,
      ...nativeKeys(variant, 'cinnamon'),
      ...customKeys(
        variant,
        'cinnamon',
        'org/cinnamon/desktop/keybindings',
        'custom-list',
        (path) => path.split('/').at(-1)!,
        (binding) => `[${quoted(binding)}]`,
      ),
    },
  };
};
