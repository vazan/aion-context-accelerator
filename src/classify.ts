/** Fixed category names for tool results. The command is inspected, never stored or printed. */
export type Category =
  | 'read' | 'shell file read' | 'search' | 'git' | 'git diff/show' | 'test' | 'build/lint' | 'package'
  | 'other shell' | 'web' | 'mcp' | 'other tool';

const RULES: [RegExp, Category][] = [
  [/^git\s+(-\S+\s+(\S+\s+)?)*(diff|show)\b/, 'git diff/show'],
  [/^git\b/, 'git'],
  [/^(npx\s+)?(vitest|jest|pytest|playwright)\b|^(npm|pnpm|yarn)\s+(run\s+)?test|^(go|cargo|dotnet)\s+test|^python\S*\s+-m\s+(pytest|unittest)|^node\s+.*--test/, 'test'],
  [/^(npx\s+)?(tsc|eslint)\b|^(cargo\s+(build|check|clippy)|make|msbuild|gcc|g\+\+|clang|rustc|dotnet\s+build|cmake)\b|^(npm|pnpm|yarn)\s+(run\s+)?(build|lint|typecheck)/, 'build/lint'],
  [/^(npm|pnpm|yarn|pip)\b/, 'package'],
  [/^(rg|grep|find|ls|tree|Get-ChildItem|Select-String|dir)\b/i, 'search'],
  [/^(cat(?!\s*>)|head|tail|sed|awk|less|type|Get-Content|gc)\b/i, 'shell file read'],
];

export function shellCategory(command: string): Category {
  const first = command
    .replace(/^\s*(cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*)+/, '')
    .replace(/^(\w+=\S+\s+)+/, '')
    .trim();
  return RULES.find(([pattern]) => pattern.test(first))?.[1] ?? 'other shell';
}

export function categoryOf(tool: string, input: unknown): Category {
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = (input as { command?: unknown } | null)?.command;
    return shellCategory(typeof command === 'string' ? command : '');
  }
  if (tool === 'Read') return 'read';
  if (tool === 'Grep' || tool === 'Glob') return 'search';
  if (tool === 'WebFetch' || tool === 'WebSearch') return 'web';
  if (tool.startsWith('mcp__')) return 'mcp';
  return 'other tool';
}
