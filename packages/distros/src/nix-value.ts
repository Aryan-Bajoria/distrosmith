/** A Nix expression to be written as it is, rather than as a string. */
export class NixExpression {
  constructor(readonly text: string) {}
}
export const nix = (text: string): NixExpression => new NixExpression(text);

export type NixValue = string | number | boolean | NixExpression | NixValue[] | { [key: string]: NixValue };

export const nixString = (text: string): string =>
  `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('${', '\\${').replaceAll('\n', '\\n')}"`;
const nixKey = (key: string): string => (/^[A-Za-z_][\w'-]*$/.test(key) ? key : nixString(key));

export function nixValue(value: NixValue, indent = ''): string {
  if (value instanceof NixExpression) return value.text;
  if (typeof value === 'string') return nixString(value);
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return `[ ${value.map((item) => nixValue(item, indent)).join(' ')} ]`;
  const inner = `${indent}  `;
  return `{\n${Object.entries(value)
    .map(([key, item]) => `${inner}${nixKey(key)} = ${nixValue(item, inner)};`)
    .join('\n')}\n${indent}}`;
}

/** Module options as `path = value;` lines. Undefined values are left out. */
export const nixOptions = (options: Record<string, NixValue | undefined>): string =>
  Object.entries(options)
    .filter(([, value]) => value !== undefined)
    .map(([path, value]) => `  ${path} = ${nixValue(value!, '  ')};`)
    .join('\n');
