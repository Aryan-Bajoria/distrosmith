import { DEFAULT_PALETTE, PALETTE_KEYS, type Palette, type PalettePair } from '@distrosmith/core';

/** Colours in PALETTE_KEYS order. */
const palette = (colours: string): Palette =>
  Object.fromEntries(colours.split(' ').map((hex, index) => [PALETTE_KEYS[index]!, `#${hex}`])) as Palette;

const pair = (name: string, dark: string, light: string): PalettePair => ({
  name,
  dark: palette(dark),
  light: palette(light),
});

export const PALETTES: PalettePair[] = [
  DEFAULT_PALETTE,
  pair(
    'Brickwork',
    '1a1514 241d1b 332926 f0e6e1 b09f98 463934 e07a5f 2a0f07 81b29a e5625e 88b88a d9b36c 7aa7cf c78bb0 74b5b0',
    'f7f3f1 ffffff ece4e0 2a1f1c 6e5d56 d8ccc6 a8442a ffffff 3a7a60 b3342f 3f7a43 84620f 2f6797 8a4475 1f7470',
  ),
  pair(
    'Orchard',
    '14190f 1c2316 293220 e8ecdf a0aa92 3a4530 a3c55c 182106 e58a7b e3716a 9cc665 d9c56b 7fb0d6 c79bd0 77c2ae',
    'f5f7f0 ffffff e7ebde 1f2616 5d6850 cfd6c3 4d7512 ffffff a84a39 b0362f 4a7a16 7f6a0a 2b6694 80499a 1a7461',
  ),
  pair(
    'Harbour',
    '0f1420 171e2d 232c3f e3e8f2 93a0b8 303c54 6ea8fe 071a38 f29e8e ef7078 84c59a dcc078 6ea8fe bd97e0 66c1d6',
    'f3f5f9 ffffff e5e9f1 182033 58657d cbd3e0 1f5fc4 ffffff b34a36 b8323c 2c7a48 86680d 1f5fc4 7747a8 14718a',
  ),
  pair(
    'Catppuccin',
    '1e1e2e 181825 313244 cdd6f4 a6adc8 45475a 89b4fa 11111b f5c2e7 f38ba8 a6e3a1 f9e2af 89b4fa cba6f7 94e2d5',
    'eff1f5 e6e9ef ccd0da 4c4f69 6c6f85 bcc0cc 1e66f5 ffffff ea76cb d20f39 40a02b df8e1d 1e66f5 8839ef 179299',
  ),
  pair(
    'Gruvbox',
    '282828 1d2021 3c3836 ebdbb2 a89984 504945 b8bb26 1d2021 fe8019 fb4934 b8bb26 fabd2f 83a598 d3869b 8ec07c',
    'fbf1c7 f9f5d7 ebdbb2 3c3836 7c6f64 d5c4a1 79740e ffffff af3a03 9d0006 79740e b57614 076678 8f3f71 427b58',
  ),
  pair(
    'Nord',
    '2e3440 3b4252 434c5e eceff4 aeb8ca 4c566a 88c0d0 2e3440 d08770 bf616a a3be8c ebcb8b 81a1c1 b48ead 8fbcbb',
    'eceff4 ffffff e5e9f0 2e3440 5b667c d8dee9 3f6d96 ffffff a9573d a83b45 5c7a45 8f6a1d 3f6d96 835c7c 3c7472',
  ),
  pair(
    'Tokyo Night',
    '1a1b26 16161e 292e42 c0caf5 9aa5ce 3b4261 7aa2f7 15161e ff9e64 f7768e 9ece6a e0af68 7aa2f7 bb9af7 7dcfff',
    'e1e2e7 f2f3f7 d0d5e3 343b58 596280 b4bbd4 2e5fce ffffff a4481c b3264f 4c6b1f 85601a 2e5fce 7847bd 0c6a80',
  ),
  pair(
    'Rosé Pine',
    '191724 1f1d2e 26233a e0def4 a5a1be 403d52 ebbcba 191724 9ccfd8 eb6f92 95b1ac f6c177 9ccfd8 c4a7e7 9ccfd8',
    'faf4ed fffaf3 f2e9e1 464261 797593 dfdad9 b4637a ffffff 286983 b4637a 3e7a6e a86d18 286983 7e6a9c 3f7f8c',
  ),
  pair(
    'Everforest',
    '2d353b 343f44 3d484d d3c6aa 9da9a0 4f585e a7c080 2d353b e69875 e67e80 a7c080 dbbc7f 7fbbb3 d699b6 83c092',
    'fdf6e3 fffbef f4f0d9 4a555b 7a8478 e0dcc7 5f7300 ffffff b8582a c9403d 647a00 a37200 2f7ba8 b0508a 2a8565',
  ),
  pair(
    'Dracula',
    '282a36 21222c 44475a f8f8f2 a4adcf 565a75 ff79c6 21222c 8be9fd ff5555 50fa7b f1fa8c 8be9fd ff79c6 8be9fd',
    'f6f6fa ffffff e6e6ef 282a36 5f6382 d0d0de a3317a ffffff 1c6f86 b52a2a 1d7a3c 7a7010 1c6f86 a3317a 1c6f86',
  ),
  pair(
    'Solarized',
    '002b36 073642 0d4452 eee8d5 93a1a1 23545f 2aa198 00212b cb4b16 dc322f 859900 b58900 268bd2 d33682 2aa198',
    'fdf6e3 fffbf0 eee8d5 073642 586e75 ddd6c1 1a7f78 ffffff cb4b16 c42b28 6a7b00 946f00 1d72b0 b92c70 1a7f78',
  ),
  pair(
    'High contrast',
    '000000 0c0c0c 1f1f1f ffffff d6d6d6 8a8a8a 7fd4ff 000000 ffb3a1 ff8a8a 8dff9d ffe98a 7fd4ff f2b0ff 8ff7f7',
    'ffffff ffffff ececec 000000 2f2f2f 5c5c5c 003e9c ffffff 8a1f00 9c0000 005210 5a4300 003e9c 5f0078 004c55',
  ),
];

export const paletteByName = (name: string): PalettePair | undefined =>
  PALETTES.find((entry) => entry.name === name);
