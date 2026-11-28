import type { Database, SqlJsStatic } from 'sql.js'
import { configure, migrate } from './schema'

/** Where the SQLite file lives between sessions (IndexedDB in the browser). */
export interface PersistenceAdapter {
  load(): Promise<Uint8Array | null>
  save(bytes: Uint8Array): Promise<void>
}

export class PersistError extends Error {
  constructor(cause: unknown) {
    super('The change could not be saved to storage.')
    this.name = 'PersistError'
    this.cause = cause
  }
}

/**
 * Owns the in-memory SQLite database and its durable copy.
 *
 * Every write runs inside one SQLite transaction, and is only reported as
 * successful after the whole database file has been written to storage. If
 * that write fails, the in-memory database is rolled back to the last copy
 * that was durably saved, so the UI can never show a change that storage
 * doesn't have. Writes are queued so they never interleave.
 */
export class Store {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly SQL: SqlJsStatic
  private _db: Database
  private readonly adapter: PersistenceAdapter
  private lastSaved: Uint8Array | null

  private constructor(SQL: SqlJsStatic, db: Database, adapter: PersistenceAdapter, lastSaved: Uint8Array | null) {
    this.SQL = SQL
    this._db = db
    this.adapter = adapter
    this.lastSaved = lastSaved
  }

  static async open(SQL: SqlJsStatic, adapter: PersistenceAdapter): Promise<Store> {
    const bytes = await adapter.load()
    const db = bytes ? new SQL.Database(bytes) : new SQL.Database()
    configure(db)
    const changed = migrate(db)
    const store = new Store(SQL, db, adapter, bytes)
    if (changed) await store.persist()
    return store
  }

  get db(): Database {
    return this._db
  }

  read<T>(fn: (db: Database) => T): T {
    return fn(this._db)
  }

  write<T>(fn: (db: Database) => T): Promise<T> {
    const run = async () => {
      const db = this._db
      db.exec('BEGIN IMMEDIATE')
      let result: T
      try {
        result = fn(db)
        db.exec('COMMIT')
      } catch (e) {
        try { db.exec('ROLLBACK') } catch { /* no open transaction */ }
        throw e
      }
      await this.persist()
      return result
    }
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => undefined)
    return next
  }

  private async persist(): Promise<void> {
    const bytes = this._db.export()
    configure(this._db)
    try {
      await this.adapter.save(bytes)
      this.lastSaved = bytes
    } catch (e) {
      this.revertToLastSaved()
      throw new PersistError(e)
    }
  }

  private revertToLastSaved(): void {
    try { this._db.close() } catch { /* ignore */ }
    this._db = this.lastSaved ? new this.SQL.Database(this.lastSaved) : new this.SQL.Database()
    configure(this._db)
    migrate(this._db)
  }

  /** Raw bytes of the current database (for diagnostics). */
  exportBytes(): Uint8Array {
    const bytes = this._db.export()
    configure(this._db)
    return bytes
  }
}

/** Adapter that keeps the file in memory — used by tests. */
export class MemoryAdapter implements PersistenceAdapter {
  bytes: Uint8Array | null = null
  failNext = false
  saves = 0
  async load() {
    return this.bytes
  }
  async save(bytes: Uint8Array) {
    if (this.failNext) {
      this.failNext = false
      throw new Error('simulated storage failure')
    }
    this.saves++
    this.bytes = new Uint8Array(bytes)
  }
}
