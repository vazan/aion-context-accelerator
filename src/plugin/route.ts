/** Sets the model of a subagent that was started without one. Never grants permission. */
import type { Config } from '../policy/config.ts';
import { modelFor } from '../policy/routing.ts';

export function routed(payload: { tool_name?: unknown; tool_input?: Record<string, unknown> }, config: Config): Record<string, unknown> | null {
  const input = payload.tool_input;
  if (!config.enabled || (payload.tool_name !== 'Agent' && payload.tool_name !== 'Task') || !input) return null;
  const type = typeof input.subagent_type === 'string' ? input.subagent_type : 'general-purpose';
  // a model asked for explicitly wins, and a fork always runs on its parent's model
  if (input.model || type === 'fork') return null;
  const model = modelFor(config.subagentModels, type);
  return model ? { ...input, model } : null;
}
