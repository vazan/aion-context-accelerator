/** API list prices in USD per million tokens, from the prompt caching documentation as of PRICES_AS_OF. */
export const PRICES_AS_OF = '2026-12-29';

export interface Price {
  input: number;
  write5m: number;
  write1h: number;
  read: number;
  output: number;
}

const price = (input: number, write5m: number, write1h: number, read: number, output: number): Price => ({ input, write5m, write1h, read, output });

const TABLE: Record<string, Price> = {
  'fable-5-2': price(8, 10, 16, 0.2, 40),
  'fable-5-1': price(10, 12.5, 20, 0.25, 50),
  'fable-5': price(10, 12.5, 20, 1, 50),
  'opus-5-6': price(4, 5, 8, 0.2, 20),
  'opus-5-5': price(4, 5, 8, 0.2, 20),
  'opus-5': price(5, 6.25, 10, 0.5, 25),
  'opus-4-8': price(5, 6.25, 10, 0.5, 25),
  'opus-4-7': price(5, 6.25, 10, 0.5, 25),
  'opus-4-6': price(5, 6.25, 10, 0.5, 25),
  'opus-4-5': price(5, 6.25, 10, 0.5, 25),
  'sonnet-5-6': price(2, 2.5, 4, 0.1, 10),
  'sonnet-5-5': price(2, 2.5, 4, 0.1, 10),
  'sonnet-5': price(2, 2.5, 4, 0.2, 10),
  'sonnet-4-6': price(3, 3.75, 6, 0.3, 15),
  'haiku-5-5': price(0.1, 0.125, 0.2, 0.01, 0.5),
  'haiku-4-5': price(1, 1.25, 2, 0.1, 5),
};

/** Haiku 5.5 charges more for prompts over 100k tokens. */
const HAIKU_5_5_LONG = price(0.5, 0.625, 1, 0.05, 2.5);

/** "claude-opus-5-6-20260101[1m]" -> "opus-5-6". Anything unexpected becomes "other", so file content is never echoed. */
export function modelFamily(model: unknown): string {
  const name = String(model).replace(/\[.*\]$/, '').replace(/^claude-/, '').replace(/-\d{8}$/, '');
  return /^(fable|mythos|opus|sonnet|haiku)-[0-9]+(-[0-9]+)?$/.test(name) ? name : 'other';
}

export function priceFor(family: string, promptTokens: number): Price | undefined {
  if (family === 'haiku-5-5' && promptTokens > 100_000) return HAIKU_5_5_LONG;
  return TABLE[family];
}
