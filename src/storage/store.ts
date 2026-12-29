/** Originals of compressed outputs, content addressed, scoped by project, kept for a limited time. */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const RETENTION_DAYS = 7;
const DAY = 86_400_000;

export function dataDirectory(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (env.AION_DATA_DIR) return path.resolve(env.AION_DATA_DIR);
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local'), 'aion');
  if (platform === 'darwin') return path.join(homedir(), 'Library', 'Application Support', 'aion');
  return path.join(env.XDG_DATA_HOME || path.join(homedir(), '.local', 'share'), 'aion');
}

/** Windows and default macOS volumes ignore case, so two spellings of a folder are one project. */
export function projectId(directory: string, platform: NodeJS.Platform = process.platform): string {
  let real = path.resolve(directory);
  try {
    real = realpathSync.native(real);
  } catch {
    // a folder that no longer exists keeps its resolved name
  }
  if (platform === 'win32' || platform === 'darwin') real = real.toLowerCase();
  return createHash('sha256').update(real).digest('hex').slice(0, 32);
}

export interface Saved {
  handle: string;
}

export interface Totals {
  outputs: number;
  originalCharacters: number;
  shownCharacters: number;
}

export class Store {
  #db: DatabaseSync;
  #key: Buffer;

  constructor(directory: string = dataDirectory()) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const keyFile = path.join(directory, 'key');
    try {
      writeFileSync(keyFile, randomBytes(32), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    this.#key = readFileSync(keyFile);
    if (this.#key.length !== 32) throw new Error('store key is damaged');
    const file = path.join(directory, 'store.db');
    this.#db = new DatabaseSync(file);
    this.#db.exec(`
      pragma busy_timeout = 2000;
      pragma journal_mode = wal;
      pragma secure_delete = on;
      create table if not exists original (
        project text not null, handle text not null, text text not null,
        tool text not null, shown integer not null, created integer not null, expires integer not null,
        primary key (project, handle)
      );`);
    if (process.platform !== 'win32') chmodSync(file, 0o600);
  }

  /** The handle is keyed, so it cannot be computed from guessed content. */
  save(project: string, tool: string, text: string, shownCharacters: number, now = Date.now()): Saved {
    const handle = createHmac('sha256', this.#key).update(text).digest('hex').slice(0, 32);
    this.#db
      .prepare(`insert into original values (?, ?, ?, ?, ?, ?, ?)
        on conflict (project, handle) do update set expires = excluded.expires`)
      .run(project, handle, text, tool, shownCharacters, now, now + RETENTION_DAYS * DAY);
    return { handle };
  }

  read(project: string, handle: string, now = Date.now()): string | undefined {
    const row = this.#db.prepare('select text from original where project = ? and handle = ? and expires > ?').get(project, handle, now);
    return row?.text as string | undefined;
  }

  totals(project?: string): Totals {
    const sql = 'select count(*) n, coalesce(sum(length(text)), 0) o, coalesce(sum(shown), 0) s from original';
    const row = project ? this.#db.prepare(`${sql} where project = ?`).get(project) : this.#db.prepare(sql).get();
    return { outputs: Number(row!.n), originalCharacters: Number(row!.o), shownCharacters: Number(row!.s) };
  }

  /** Deletes expired originals, or every original when `all` is set. */
  purge(all = false, now = Date.now()): number {
    const result = all ? this.#db.prepare('delete from original').run() : this.#db.prepare('delete from original where expires <= ?').run(now);
    if (result.changes) this.#db.exec('pragma wal_checkpoint(truncate); vacuum;');
    return Number(result.changes);
  }

  close(): void {
    this.#db.close();
  }
}
