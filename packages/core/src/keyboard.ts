export interface KeyboardLayout {
  layout: string;
  variant: string;
  /** Name of the matching keymap for the text console. */ console: string;
}

const CONSOLE_KEYMAPS: Record<string, string> = {
  gb: 'uk',
  br: 'br-abnt2',
  se: 'sv-latin1',
  dk: 'dk-latin1',
  no: 'no-latin1',
  fr: 'fr-latin1',
  de: 'de-latin1',
  jp: 'jp106',
  ch: 'sg-latin1',
  'ch:fr': 'fr_CH-latin1',
  pt: 'pt-latin1',
  latam: 'la-latin1',
  be: 'be-latin1',
  cz: 'cz-lat2',
  sk: 'sk-qwerty',
  pl: 'pl2',
  it: 'it',
  es: 'es',
  fi: 'fi',
  hu: 'hu',
  nl: 'nl',
  ru: 'ru',
  ua: 'ua',
  tr: 'trq',
  ro: 'ro',
  gr: 'gr',
  il: 'il',
  bg: 'bg_bds-utf8',
  is: 'is-latin1',
  ee: 'et',
  lt: 'lt',
  lv: 'lv',
  si: 'slovene',
  hr: 'croat',
  rs: 'sr-latin',
  ca: 'cf',
  'us:dvorak': 'dvorak',
  'us:colemak': 'colemak',
  'us:intl': 'us-acentos',
  'fr:bepo': 'fr-bepo',
};

/** Reads `layout` or `layout:variant`. Scripts without a console keymap fall back to US there. */
export function parseKeyboard(keyboard: string): KeyboardLayout {
  const [layout = 'us', variant = ''] = keyboard.split(':');
  return { layout, variant, console: CONSOLE_KEYMAPS[keyboard] ?? CONSOLE_KEYMAPS[layout] ?? 'us' };
}
