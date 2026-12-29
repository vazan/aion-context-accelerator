/** The one path from a tool's text to what the model sees: check, compress, store, mark. */
import { compress, marker, type Kind } from '../filters/compress.ts';
import { holdsSecret } from '../policy/secrets.ts';
import type { Store } from '../storage/store.ts';

export function shrink(kind: Kind, original: string, project: string, tool: string, store: () => Store): string | null {
  if (original.startsWith('[aion:') || holdsSecret(original)) return null;
  const compressed = compress(kind, original);
  if (!compressed) return null;
  // stored before anything is replaced: if this throws, the original stays in place
  const { handle } = store().save(project, tool, original, compressed.text.length);
  return `${marker(compressed, handle, kind)}\n${compressed.text}`;
}
