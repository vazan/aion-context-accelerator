/**
 * Deterministic compression of command output. A filter only says which lines are noise; this module
 * enforces the guarantees: kept lines are verbatim and in order, lines that report a problem are never
 * dropped, every omission is counted, and the result is used only when it is clearly smaller.
 * Anything not recognised is returned as null and left alone.
 */
import { shellCategory, type Category } from '../classify.ts';

export interface Compressed {
  text: string;
  totalLines: number;
  shownLines: number;
}

/** A category, or JSON output that only has its layout whitespace removed. */
export type Kind = Category | 'json';

export const MINIMUM_CHARACTERS = 2000;
const MINIMUM_SAVING = 0.2;
/** Lines kept after a problem line, so assertion diffs and stack traces survive. */
const AFTER_PROBLEM = 8;
const MATCHES_PER_FILE = 5;

const PROBLEM = /error|warn|fail|fatal|exception|panic|traceback|assert|denied|refused|conflict|cannot|not found|missing|deprecat|vulnerab|✗|✖|✘|^\s+at \S|File ".+", line \d+|^\s*(expected|actual|received)\b/i;

const NOISE: Partial<Record<Category, RegExp[]>> = {
  test: [/^\s*(✓|√|✔)\s/, /^\s*ok \d+\b/, /\.\.\. ok\s*$/, /\bPASSED\b/, /^\s*PASS\s/, /^=== (RUN|PAUSE|CONT)\b/, /^\s*--- PASS:/],
  package: [/^npm (http|timing|sill|verb)\b/, /^(Progress:|Downloading|Fetching|Resolving|Collecting|Using cached)\b/, /^\s*[|/\\-]\s*$/],
  'build/lint': [/^\s*(Compiling|Checking|Downloading|Downloaded|Fresh)\s/, /^\s*\[\s*\d+%\]/, /^\s*\[\d+\/\d+\]/],
  git: [/^\s*\(use "git /, /^(remote: )?(Enumerating|Counting|Compressing|Writing|Receiving|Resolving) (objects|deltas)\b/],
};

/** Runs of lines that differ only in numbers are shortened to their first and last. */
const COLLAPSIBLE = new Set<Category>(['test', 'package', 'build/lint']);
const RUN = 6;

/** One plain command only: in a chain or a pipe, a later command's output could be anything. */
export function filterableCategory(command: string): Kind | null {
  const bare = command.replace(/^\s*cd\s+("[^"]*"|'[^']*'|[^\s;&|]+)\s*&&\s*/, '').replace(/\s*2>&1\s*$/, '');
  if (/[;&|<>`\n]|\$\(/.test(bare)) return null;
  if (/^(gh\s|curl\s|kubectl\s|aws\s|az\s|docker\s+inspect\b)|\s(--json|-o\s+json|--format[= ]json|--output[= ]json)\b/.test(bare)) return 'json';
  const category = shellCategory(bare);
  // a project script can print anything, including rows of data
  if (category === 'package' && /^(npm|pnpm|yarn)\s+run\b/.test(bare)) return null;
  return category === 'search' || category in NOISE ? category : null;
}

function noiseFilter(category: Category, lines: string[]): boolean[] {
  const patterns = NOISE[category] ?? [];
  const drop = lines.map((line) => patterns.some((p) => p.test(line)));
  if (COLLAPSIBLE.has(category)) {
    const shape = lines.map((line) => line.replace(/\d+/g, '0'));
    for (let start = 0; start < lines.length; ) {
      let end = start + 1;
      while (end < lines.length && shape[end] === shape[start]) end++;
      if (end - start >= RUN) for (let i = start + 1; i < end - 1; i++) drop[i] = true;
      start = end;
    }
  }
  return drop;
}

/** "6-9, 12" for [6,7,8,9,12] */
const ranges = (numbers: number[]): string => {
  const out: string[] = [];
  for (let i = 0; i < numbers.length; ) {
    let j = i;
    while (numbers[j + 1] === numbers[j]! + 1) j++;
    out.push(i === j ? String(numbers[i]) : `${numbers[i]}-${numbers[j]}`);
    i = j + 1;
  }
  return out.join(', ');
};

/** Says where the omitted matches are, so one can be asked for. */
function omittedMatches(lines: string[], drop: boolean[]): string[] {
  const files = new Map<string, number[]>();
  lines.forEach((line, i) => {
    const match = drop[i] ? /^((?:[A-Za-z]:)?[^:]+?):(\d+):/.exec(line) : null;
    if (match) files.set(match[1]!, [...(files.get(match[1]!) ?? []), Number(match[2])]);
  });
  return [...files].map(([file, numbers]) => `[aion: more matches in ${file} at lines ${ranges(numbers)}]`);
}

/** grep and ripgrep output: the first matches of each file are kept. */
function searchFilter(lines: string[]): boolean[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const file = /^((?:[A-Za-z]:)?[^:]+?):\d+:/.exec(line)?.[1];
    if (!file) return false;
    const n = (seen.get(file) ?? 0) + 1;
    seen.set(file, n);
    return n > MATCHES_PER_FILE;
  });
}

/** Removes whitespace between JSON tokens. Strings and numbers stay byte for byte. */
function minifyJson(input: string): Compressed | null {
  const trimmed = input.trim();
  if (!/^[[{]/.test(trimmed)) return null;
  try {
    JSON.parse(trimmed);
  } catch {
    return null;
  }
  const text = trimmed.replace(/("(?:[^"\\]|\\.)*")|\s+/g, (_, string: string | undefined) => string ?? '');
  if (text.length > input.length * (1 - MINIMUM_SAVING)) return null;
  return { text, totalLines: input.split('\n').length, shownLines: 1 };
}

export function compress(category: Kind, input: string): Compressed | null {
  if (input.length < MINIMUM_CHARACTERS || input.includes('\u0000')) return null;
  if (category === 'json') return minifyJson(input);
  const lines = input.split('\n');
  const drop = category === 'search' ? searchFilter(lines) : noiseFilter(category, lines);
  // every match of a search would look like a "problem" line when searching for errors, so only tool output is protected
  if (category !== 'search') {
    let protect = 0;
    lines.forEach((line, i) => {
      const noise = NOISE[category]?.some((p) => p.test(line)) ?? false;
      if (!noise && PROBLEM.test(line)) protect = AFTER_PROBLEM + 1;
      else if (noise) protect = 0;
      if (protect > 0) {
        drop[i] = false;
        protect--;
      }
    });
  }
  const out: string[] = [];
  let omitted = 0;
  let shownLines = 0;
  const flush = (): void => {
    if (omitted) out.push(`[aion: ${omitted} line(s) omitted]`);
    omitted = 0;
  };
  lines.forEach((line, i) => {
    if (drop[i]) return void omitted++;
    flush();
    out.push(line);
    shownLines++;
  });
  flush();
  if (category === 'search') out.push(...omittedMatches(lines, drop));
  const text = out.join('\n');
  if (text.length > input.length * (1 - MINIMUM_SAVING)) return null;
  return { text, totalLines: lines.length, shownLines };
}

export const marker = (c: Compressed, handle: string, kind?: Kind): string =>
  kind === 'json'
    ? `[aion: JSON layout whitespace removed, values unchanged; original: aion_recall handle=${handle}]`
    : `[aion: ${c.shownLines} of ${c.totalLines} lines shown; full output: aion_recall handle=${handle}]`;
