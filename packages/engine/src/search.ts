import type { Path } from '@distrosmith/core';
import type { Context } from './context.ts';
import { FIELDS, MODULES, isVisible, type Field, type ModuleId } from './fields.ts';

export interface SearchHit {
  path: Path;
  module: ModuleId;
  moduleLabel: string;
  title: string;
  detail: string;
  value?: string;
  hidden: boolean;
  score: number;
}

const normalise = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function score(words: string[], primary: string, secondary: string): number {
  let total = 0;
  for (const word of words) {
    if (primary === word) total += 12;
    else if (primary.startsWith(word)) total += 9;
    else if (primary.split(' ').some((part) => part.startsWith(word))) total += 6;
    else if (secondary.split(' ').some((part) => part.startsWith(word))) total += 3;
    else if (`${primary} ${secondary}`.includes(word)) total += 1;
    else return 0;
  }
  return total;
}

const choicesOf = (field: Field, context: Context) =>
  field.control.type === 'choice' || field.control.type === 'multi' ? field.control.options(context) : [];

/** Finds options by name, by keyword and by the choices they contain. */
export function search(query: string, context: Context, limit = 12): SearchHit[] {
  const words = normalise(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const labels = new Map(MODULES.map(({ id, label }) => [id, label]));
  const hits = FIELDS.flatMap((field): SearchHit[] => {
    const base = {
      path: field.path,
      module: field.module,
      moduleLabel: labels.get(field.module)!,
      hidden: !isVisible(field, context),
    };
    const fieldScore = score(
      words,
      normalise(field.label),
      normalise(`${field.keywords ?? ''} ${field.group} ${field.help ?? ''} ${field.path}`),
    );
    const choices = choicesOf(field, context)
      .map((option) => ({
        option,
        score: score(words, normalise(option.label), normalise(option.summary ?? '')),
      }))
      .filter((entry) => entry.score > 1 && !['auto', 'none'].includes(entry.option.value));
    return [
      ...(fieldScore
        ? [{ ...base, title: field.label, detail: field.help ?? field.group, score: fieldScore + 1 }]
        : []),
      ...choices.map((entry) => ({
        ...base,
        title: entry.option.label,
        detail: `${field.label}${entry.option.disabled ? `. ${entry.option.disabled}` : ''}`,
        value: entry.option.value,
        score: entry.score,
      })),
    ];
  });
  return hits
    .map((hit) => ({ ...hit, score: hit.hidden ? hit.score / 2 : hit.score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
