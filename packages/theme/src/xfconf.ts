import { file, xmlEscape, type OsFile } from '@distrosmith/core';
import { parseHex } from './color.ts';

export type Property = string | number | boolean | Property[] | { [key: string]: Property };

export function xfconf(name: string, value: Property): string {
  const attribute = name && ` name="${xmlEscape(name)}"`;
  if (Array.isArray(value))
    return `<property${attribute} type="array">${value.map((item) => xfconf('', item).replaceAll('property', 'value')).join('')}</property>`;
  if (typeof value === 'object')
    return `<property${attribute} type="empty">${Object.entries(value)
      .map(([key, child]) => xfconf(key, child))
      .join('')}</property>`;
  const type =
    typeof value === 'string'
      ? 'string'
      : typeof value === 'boolean'
        ? 'bool'
        : Number.isInteger(value)
          ? 'int'
          : 'double';
  return `<property${attribute} type="${type}" value="${xmlEscape(String(value))}"/>`;
}
/** One settings file of Xfce, below the home folder. */
export const channel = (name: string, properties: Record<string, Property>): OsFile =>
  file(
    `.config/xfce4/xfconf/xfce-perchannel-xml/${name}.xml`,
    `<?xml version="1.0" encoding="UTF-8"?>\n<channel name="${name}" version="1.0">\n${Object.entries(
      properties,
    )
      .map(([key, value]) => xfconf(key, value))
      .join('\n')}\n</channel>\n`,
  );

/** Xfce wants every channel as a double, and `xfconf` writes whole numbers as integers. */
export const xfceColour = (hex: string): number[] => [
  ...parseHex(hex).map((value) => Math.min(value / 255, 0.999)),
  0.999,
];
