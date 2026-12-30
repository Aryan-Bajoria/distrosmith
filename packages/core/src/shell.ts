/** Quotes a value for POSIX shells. Every configuration value placed in a script goes through this. */
export const quote = (value: string | number): string => {
  const text = String(value);
  return /^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`;
};

export const quoteAll = (values: Iterable<string | number>): string => [...values].map(quote).join(' ');
