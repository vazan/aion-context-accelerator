/**
 * Rewrites a command so its output goes through `aion filter` in the same shell, keeping the exit status.
 * Never grants permission: the rewritten command goes through the normal permission flow.
 */
import { filterableCategory } from '../filters/compress.ts';
import { skipped, type Config } from '../policy/config.ts';

const WRAPPED = new Set(['test', 'build/lint', 'package']);
const quote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

export function wrapped(payload: { tool_name?: unknown; tool_input?: Record<string, unknown> }, cli: string, config: Config): Record<string, unknown> | null {
  const input = payload.tool_input;
  const command = input?.command;
  if (!config.enabled || !config.wrapFailedCommands || payload.tool_name !== 'Bash' || typeof command !== 'string') return null;
  // a leading cd inside a pipeline would not outlive it
  if (input!.run_in_background || /^\s*cd\s/.test(command) || skipped(command, config)) return null;
  const kind = filterableCategory(command);
  if (!kind || !WRAPPED.has(kind)) return null;
  const bare = command.replace(/\s*2>&1\s*$/, '');
  return { ...input, command: `set -o pipefail; ${bare} 2>&1 | node --no-warnings ${quote(cli.replaceAll('\\', '/'))} filter -- ${quote(bare)}` };
}
