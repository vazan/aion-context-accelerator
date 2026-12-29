/** Originals of compressed outputs, content addressed, scoped by project, kept for a limited time. */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const RETENTION_DAYS = 7;
export const LEDGER_DAYS = 30;
/** Expiry used for pinned originals: they are neither expired nor evicted. */
const PINNED = 8_000_000_000_000_000;
const MAXIMUM_MEGABYTES = 200;
const AUDIT_ROWS = 10_000;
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
  #retentionDays: number;
  #maxMegabytes: number;

  constructor(directory: string = dataDirectory(), limits: { retentionDays?: number; maxStoreMb?: number } = {}) {
    this.#retentionDays = limits.retentionDays ?? RETENTION_DAYS;
    this.#maxMegabytes = Number(process.env.AION_MAX_STORE_MB) || limits.maxStoreMb || MAXIMUM_MEGABYTES;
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
      );
      create table if not exists ledger (
        project text not null, key text not null, text text not null, expires integer not null,
        primary key (project, key)
      );
      create table if not exists audit (at integer not null, action text not null, detail text not null);`);
    if (process.platform !== 'win32') chmodSync(file, 0o600);
  }

  /** The handle is keyed, so it cannot be computed from guessed content. */
  save(project: string, tool: string, text: string, shownCharacters: number, now = Date.now()): Saved {
    const handle = createHmac('sha256', this.#key).update(text).digest('hex').slice(0, 32);
    this.#db
      .prepare(`insert into original values (?, ?, ?, ?, ?, ?, ?)
        on conflict (project, handle) do update set expires = max(expires, excluded.expires)`)
      .run(project, handle, text, tool, shownCharacters, now, now + this.#retentionDays * DAY);
    this.audit('save', `${handle} ${tool} ${text.length}>${shownCharacters}`, now);
    this.#enforceLimit(handle);
    return { handle };
  }

  read(project: string, handle: string, now = Date.now()): string | undefined {
    const row = this.#db.prepare('select text from original where project = ? and handle = ? and expires > ?').get(project, handle, now);
    return row?.text as string | undefined;
  }

  /** Drops the oldest originals while the database holds more than the limit. The newest is always kept. */
  #enforceLimit(keep: string): void {
    const limit = this.#maxMegabytes * 1_048_576;
    const used = (): number =>
      (Number(this.#db.prepare('pragma page_count').get()!.page_count) - Number(this.#db.prepare('pragma freelist_count').get()!.freelist_count)) *
      Number(this.#db.prepare('pragma page_size').get()!.page_size);
    while (used() > limit) {
      const result = this.#db
        .prepare('delete from original where rowid in (select rowid from original where handle <> ? and expires < ? order by created limit 20)')
        .run(keep, PINNED);
      if (!result.changes) return;
      this.audit('evict', String(result.changes));
    }
  }

  /** Keeps an original until it is unpinned or everything is purged. */
  pin(project: string, handle: string, pinned: boolean, now = Date.now()): boolean {
    const result = this.#db
      .prepare('update original set expires = ? where project = ? and handle = ? and expires > ?')
      .run(pinned ? PINNED : now + this.#retentionDays * DAY, project, handle, now);
    return result.changes > 0;
  }

  /** Where stored originals stand: only shortened, asked for again, pinned, or past retention. */
  states(now = Date.now()): { compressed: number; recalled: number; pinned: number; expired: number } {
    const row = this.#db
      .prepare(`select
        coalesce(sum(expires <= ?), 0) expired,
        coalesce(sum(expires >= ?), 0) pinned,
        coalesce(sum(expires > ? and expires < ? and handle in (select detail from audit where action = 'recall')), 0) recalled,
        count(*) n from original`)
      .get(now, PINNED, now, PINNED)!;
    const [expired, pinned, recalled] = [Number(row.expired), Number(row.pinned), Number(row.recalled)];
    return { compressed: Number(row.n) - expired - pinned - recalled, recalled, pinned, expired };
  }

  /** Sizes, handles and decisions only: never content. */
  audit(action: string, detail: string, now = Date.now()): void {
    this.#db.prepare('insert into audit values (?, ?, ?)').run(now, action, detail);
    this.#db.prepare('delete from audit where rowid <= (select max(rowid) from audit) - ?').run(AUDIT_ROWS);
  }

  auditLog(limit = 50): { at: string; action: string; detail: string }[] {
    return this.#db
      .prepare('select at, action, detail from audit order by rowid desc limit ?')
      .all(limit)
      .reverse()
      .map((row) => ({ at: new Date(Number(row.at)).toISOString(), action: String(row.action), detail: String(row.detail) }));
  }

  /** What the gateway decided to send for a tool result, so later requests send the same thing. */
  ledgerGet(project: string, key: string): string | undefined {
    return this.#db.prepare('select text from ledger where project = ? and key = ?').get(project, key)?.text as string | undefined;
  }

  ledgerPut(project: string, key: string, text: string, now = Date.now()): void {
    this.#db.prepare('insert or ignore into ledger values (?, ?, ?, ?)').run(project, key, text, now + LEDGER_DAYS * DAY);
  }

  /** Stored originals of this project holding the text, newest first. */
  search(project: string, query: string, now = Date.now()): { handle: string; tool: string; text: string }[] {
    return this.#db
      .prepare('select handle, tool, text from original where project = ? and expires > ? and instr(text, ?) > 0 order by created desc limit 10')
      .all(project, now, query)
      .map((row) => ({ handle: String(row.handle), tool: String(row.tool), text: String(row.text) }));
  }

  totals(project?: string): Totals {
    const sql = 'select count(*) n, coalesce(sum(length(text)), 0) o, coalesce(sum(shown), 0) s from original';
    const row = project ? this.#db.prepare(`${sql} where project = ?`).get(project) : this.#db.prepare(sql).get();
    return { outputs: Number(row!.n), originalCharacters: Number(row!.o), shownCharacters: Number(row!.s) };
  }

  /** Deletes expired originals, or every original when `all` is set. */
  purge(all = false, now = Date.now()): number {
    const remove = (table: string) =>
      all ? this.#db.prepare(`delete from ${table}`).run() : this.#db.prepare(`delete from ${table} where expires <= ?`).run(now);
    const result = remove('original');
    const ledger = remove('ledger');
    if (result.changes) this.audit('purge', String(result.changes), now);
    if (result.changes || ledger.changes) this.#db.exec('pragma wal_checkpoint(truncate); vacuum;');
    return Number(result.changes);
  }

  close(): void {
    this.#db.close();
  }
}
