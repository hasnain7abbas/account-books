import type { Database } from 'sql.js'

/**
 * Database migrations, applied in order and tracked with PRAGMA user_version.
 * Never edit a migration that has shipped — add a new one.
 *
 * Immutability is enforced here, in the database itself, not just in the UI:
 *  - transactions and audit_events reject every UPDATE and DELETE (triggers)
 *  - books cannot be deleted, and their id / created_at cannot change
 *  - a book's currency is locked once it has transactions
 *  - an archived book rejects new transactions
 *  - a reversal must mirror its original exactly, and each entry can be
 *    reversed at most once (unique partial index)
 */
export const MIGRATIONS: string[] = [
  /* v1 */ `
  CREATE TABLE books (
    id            TEXT PRIMARY KEY,
    title         TEXT NOT NULL CHECK (length(trim(title)) > 0 AND length(title) <= 80),
    currency_code TEXT NOT NULL DEFAULT 'PKR' CHECK (length(currency_code) = 3),
    color         TEXT NOT NULL DEFAULT 'forest',
    created_at    TEXT NOT NULL,
    archived_at   TEXT,
    updated_at    TEXT NOT NULL
  );

  CREATE TABLE transactions (
    id                      TEXT PRIMARY KEY,
    book_id                 TEXT NOT NULL REFERENCES books(id),
    seq                     INTEGER NOT NULL CHECK (typeof(seq) = 'integer' AND seq > 0),
    amount_minor            INTEGER NOT NULL CHECK (typeof(amount_minor) = 'integer' AND amount_minor > 0),
    direction               TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
    description             TEXT CHECK (description IS NULL OR length(description) <= 200),
    effective_at            TEXT NOT NULL CHECK (effective_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*Z'),
    created_at              TEXT NOT NULL,
    entry_type              TEXT NOT NULL CHECK (entry_type IN ('OPENING_BALANCE', 'NORMAL', 'REVERSAL', 'ADJUSTMENT')),
    ordering_rank           INTEGER NOT NULL DEFAULT 1 CHECK (ordering_rank IN (0, 1)),
    reverses_transaction_id TEXT REFERENCES transactions(id),
    corrects_transaction_id TEXT REFERENCES transactions(id),
    correction_reason       TEXT CHECK (correction_reason IS NULL OR length(correction_reason) <= 300),
    created_by              TEXT,
    source                  TEXT NOT NULL DEFAULT 'MANUAL',
    idempotency_key         TEXT UNIQUE,
    UNIQUE (book_id, seq),
    CHECK ((entry_type = 'REVERSAL') = (reverses_transaction_id IS NOT NULL))
  );

  CREATE UNIQUE INDEX tx_reversed_once ON transactions(reverses_transaction_id)
    WHERE reverses_transaction_id IS NOT NULL;
  CREATE INDEX tx_book_order ON transactions(book_id, ordering_rank, effective_at, created_at, seq);

  CREATE TABLE audit_events (
    id             TEXT PRIMARY KEY,
    book_id        TEXT REFERENCES books(id),
    transaction_id TEXT REFERENCES transactions(id),
    event_type     TEXT NOT NULL,
    event_data     TEXT NOT NULL DEFAULT '{}',
    created_at     TEXT NOT NULL
  );
  CREATE INDEX audit_book ON audit_events(book_id, created_at);

  CREATE TABLE app_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Posted transactions are permanent.
  CREATE TRIGGER tx_no_update BEFORE UPDATE ON transactions
  BEGIN SELECT RAISE(ABORT, 'IMMUTABLE: posted transactions cannot be changed'); END;
  CREATE TRIGGER tx_no_delete BEFORE DELETE ON transactions
  BEGIN SELECT RAISE(ABORT, 'IMMUTABLE: posted transactions cannot be deleted'); END;

  -- The audit trail is append-only too.
  CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events
  BEGIN SELECT RAISE(ABORT, 'IMMUTABLE: audit events cannot be changed'); END;
  CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events
  BEGIN SELECT RAISE(ABORT, 'IMMUTABLE: audit events cannot be deleted'); END;

  -- Books are archived, never deleted.
  CREATE TRIGGER books_no_delete BEFORE DELETE ON books
  BEGIN SELECT RAISE(ABORT, 'IMMUTABLE: books cannot be deleted; archive instead'); END;
  CREATE TRIGGER books_identity_fixed BEFORE UPDATE ON books
  WHEN NEW.id IS NOT OLD.id OR NEW.created_at IS NOT OLD.created_at
  BEGIN SELECT RAISE(ABORT, 'IMMUTABLE: book identity cannot change'); END;
  CREATE TRIGGER books_currency_locked BEFORE UPDATE OF currency_code ON books
  WHEN NEW.currency_code IS NOT OLD.currency_code
   AND EXISTS (SELECT 1 FROM transactions WHERE book_id = OLD.id)
  BEGIN SELECT RAISE(ABORT, 'CURRENCY_LOCKED'); END;

  -- Archived books accept no new entries.
  CREATE TRIGGER tx_book_active BEFORE INSERT ON transactions
  WHEN (SELECT archived_at FROM books WHERE id = NEW.book_id) IS NOT NULL
  BEGIN SELECT RAISE(ABORT, 'BOOK_ARCHIVED'); END;

  -- A reversal must exactly cancel a non-reversal entry in the same book.
  CREATE TRIGGER tx_reversal_valid BEFORE INSERT ON transactions
  WHEN NEW.reverses_transaction_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM transactions o
    WHERE o.id = NEW.reverses_transaction_id
      AND o.book_id = NEW.book_id
      AND o.amount_minor = NEW.amount_minor
      AND o.direction <> NEW.direction
      AND o.entry_type <> 'REVERSAL'
  )
  BEGIN SELECT RAISE(ABORT, 'INVALID_REVERSAL'); END;

  -- A correction link must point into the same book.
  CREATE TRIGGER tx_correction_same_book BEFORE INSERT ON transactions
  WHEN NEW.corrects_transaction_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM transactions o WHERE o.id = NEW.corrects_transaction_id AND o.book_id = NEW.book_id
  )
  BEGIN SELECT RAISE(ABORT, 'INVALID_CORRECTION'); END;
  `,
]

export const SCHEMA_VERSION = MIGRATIONS.length

export function configure(db: Database): void {
  // sql.js resets pragmas whenever the database is exported, so this is
  // re-applied after every save.
  db.exec('PRAGMA foreign_keys = ON;')
}

/** Apply pending migrations. Returns true if anything changed. */
export function migrate(db: Database): boolean {
  const current = Number(db.exec('PRAGMA user_version')[0]?.values[0]?.[0] ?? 0)
  if (current > SCHEMA_VERSION) {
    throw new Error(`This data was created by a newer version of the app (schema v${current}).`)
  }
  if (current === SCHEMA_VERSION) return false
  db.exec('BEGIN')
  try {
    for (let v = current; v < SCHEMA_VERSION; v++) db.exec(MIGRATIONS[v])
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return true
}
