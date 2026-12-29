/** Which model a subagent type runs on, from the user's rules. Names may use `*`; an exact name wins. */
export const MODELS = ['haiku', 'sonnet', 'opus', 'fable'] as const;
export type Model = (typeof MODELS)[number];
export type Rules = Record<string, Model>;

const matches = (pattern: string, name: string): boolean =>
  new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i').test(name);

/** The most specific rule (most fixed characters) that matches. */
export function modelFor(rules: Rules, type: string): Model | undefined {
  if (Object.hasOwn(rules, type)) return rules[type];
  return Object.entries(rules)
    .filter(([pattern]) => matches(pattern, type))
    .sort((a, b) => b[0].replaceAll('*', '').length - a[0].replaceAll('*', '').length)[0]?.[1];
}
