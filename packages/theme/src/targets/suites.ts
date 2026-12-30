import { file } from '@distrosmith/core';
import { bare, mix, round } from '../color.ts';
import { terminalCommand, type Target, type Variant } from '../variant.ts';
import { ansi } from './terminals.ts';

/** Material colour roles as Caelestia's scheme file names them, taken from the palette instead of the wallpaper. */
function caelestiaColours({ palette: p, dark }: Variant): Record<string, string> {
  const step = (amount: number) => mix(p.background, p.text, amount);
  const container = (colour: string) => mix(p.background, colour, dark ? 0.32 : 0.24);
  const role = (name: string, colour: string, onColour: string) => {
    const title = name[0]!.toUpperCase() + name.slice(1);
    return {
      [`${name}_paletteKeyColor`]: colour,
      [name]: colour,
      [`on${title}`]: onColour,
      [`${name}Container`]: container(colour),
      [`on${title}Container`]: mix(colour, p.text, 0.7),
      [`${name}Fixed`]: mix(colour, p.text, 0.5),
      [`${name}FixedDim`]: colour,
      [`on${title}Fixed`]: onColour,
      [`on${title}FixedVariant`]: onColour,
    };
  };
  const colours: Record<string, string> = {
    ...role('primary', p.accent, p.accentText),
    ...role('secondary', mix(p.accent, p.text, 0.4), p.background),
    ...role('tertiary', p.magenta, p.background),
    ...role('error', p.red, p.background),
    ...role('success', p.green, p.background),
    neutral_paletteKeyColor: p.muted,
    neutral_variant_paletteKeyColor: p.muted,
    inversePrimary: container(p.accent),
    surfaceTint: p.accent,
    background: p.background,
    onBackground: p.text,
    surface: p.background,
    surfaceDim: p.background,
    surfaceBright: step(0.18),
    onSurface: p.text,
    surfaceVariant: p.raised,
    onSurfaceVariant: mix(p.text, p.muted, 0.5),
    surfaceContainerLowest: mix(p.background, dark ? '#000000' : '#ffffff', 0.3),
    surfaceContainerLow: mix(p.background, p.surface, 0.5),
    surfaceContainer: p.surface,
    surfaceContainerHigh: p.raised,
    surfaceContainerHighest: mix(p.raised, p.text, 0.08),
    inverseSurface: p.text,
    inverseOnSurface: p.background,
    outline: p.muted,
    outlineVariant: p.border,
    shadow: '#000000',
    scrim: '#000000',
    ...Object.fromEntries(ansi(p).map((colour, i) => [`term${i}`, colour])),
  };
  return Object.fromEntries(Object.entries(colours).map(([name, colour]) => [name, bare(colour)]));
}

const caelestia: Target = (variant) => {
  const { look, fonts, dark, wallpaper } = variant;
  const family = { family: fonts.ui };
  const roundness = round(Math.min(2, look.radius / 12));
  const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
  return {
    home: [
      file(
        '.config/caelestia/shell.json',
        json({
          appearance: {
            rounding: { scale: roundness },
            font: {
              clock: fonts.ui,
              workspaces: fonts.ui,
              headline: family,
              title: family,
              body: family,
              label: family,
              mono: { family: fonts.mono },
            },
            anim: { durations: { scale: { none: 0, quick: 0.6, smooth: 1, springy: 1.1 }[look.animation] } },
            transparency: { enabled: look.panelOpacity < 1, base: look.panelOpacity },
          },
          general: {
            apps: { terminal: [terminalCommand(variant)] },
            idle: {
              timeouts: [
                { timeout: 600, idleAction: 'lock' },
                { timeout: 900, idleAction: 'dpms off', returnAction: 'dpms on' },
              ],
            },
          },
          border: { rounding: Math.round(25 * roundness) },
          paths: { wallpaperDir: '/usr/share/backgrounds' },
        }),
      ),
      // "dynamic" lets the shell work out new colours only when someone picks another wallpaper.
      file(
        '.local/state/caelestia/scheme.json',
        json({
          name: 'dynamic',
          flavour: 'default',
          mode: dark ? 'dark' : 'light',
          variant: 'tonalspot',
          colours: caelestiaColours(variant),
        }),
      ),
      file('.local/state/caelestia/wallpaper/path.txt', wallpaper),
    ],
  };
};

export const suites: Target = (variant) =>
  variant.context.config.shell.suite === 'caelestia' ? caelestia(variant) : {};
