/**
 * Asks the API to clear old tool results itself (server-side context editing, beta). The API keeps thinking
 * blocks valid, which editing history here would not. It rewrites the prompt cache, so it is off by default.
 */
export const BETA = 'context-management-2025-06-27';
const STRATEGY = 'clear_tool_uses_20250919';
/** Clearing less than this is not worth writing the cache again. */
const AT_LEAST = 20_000;

export function addClearing(body: string): string | null {
  let request: any;
  try {
    request = JSON.parse(body);
  } catch {
    return null;
  }
  if (!Array.isArray(request?.tools) || JSON.stringify(request) !== body) return null;
  const edits: any[] = request.context_management?.edits ?? [];
  // the client's own setting wins
  if (edits.some((edit) => edit?.type === STRATEGY)) return null;
  const added = { type: STRATEGY, clear_at_least: { type: 'input_tokens', value: AT_LEAST } };
  request.context_management = { ...request.context_management, edits: [...edits, added] };
  return JSON.stringify(request);
}
