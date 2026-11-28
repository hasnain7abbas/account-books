import type { SqlValue } from 'sql.js'
import { SCHEMA_VERSION } from '../db/schema'
import { all, LedgerError, one, type Ledger } from './ledger'
import { isValidAmountMinor, minorToDecimalString } from './money'

// ── CSV ─────────────────────────────────────────────────────────────────────

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v)
  // Neutralise spreadsheet formula injection in free-text fields.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const csvLine = (cells: unknown[]) => cells.map(csvCell).join(',')

/** A readable, spreadsheet-friendly statement of one book. Not a backup. */
export function exportBookCsv(ledger: Ledger, bookId: string): string {
  const book = ledger.getBook(bookId)
  if (!book) throw new LedgerError('NOT_FOUND')
  const rows = ledger.getAllChronological(bookId)
  const summary = ledger.getPeriodSummary(bookId)
  const seqById = new Map(rows.map((r) => [r.id, r.seq]))
  const lines = [
    csvLine(['Book', book.title]),
    csvLine(['Currency', book.currencyCode]),
    csvLine(['Opening balance', minorToDecimalString(summary.openingBalanceMinor)]),
    csvLine(['Current balance', minorToDecimalString(book.balanceMinor)]),
    csvLine(['Entries', rows.length]),
    csvLine(['Exported at', ledger.now().toISOString()]),
    '',
    csvLine([
      'Entry #', 'Transaction ID', 'Transaction date (UTC)', 'Recorded on (UTC)', 'Direction', 'Amount',
      'Signed amount', 'Balance after', 'Details', 'Entry type', 'Reverses entry #', 'Reverses transaction ID',
      'Corrects entry #', 'Corrects transaction ID', 'Correction reason', 'Source',
    ]),
    ...rows.map((r) =>
      csvLine([
        r.seq,
        r.id,
        r.effectiveAt,
        r.createdAt,
        r.direction === 'IN' ? 'Money In' : 'Money Out',
        minorToDecimalString(r.amountMinor),
        minorToDecimalString(r.direction === 'IN' ? r.amountMinor : -r.amountMinor),
        minorToDecimalString(r.balanceAfterMinor),
        r.description,
        r.entryType,
        r.reversesTransactionId ? seqById.get(r.reversesTransactionId) : '',
        r.reversesTransactionId,
        r.correctsTransactionId ? seqById.get(r.correctsTransactionId) : '',
        r.correctsTransactionId,
        r.correctionReason,
        r.source,
      ]),
    ),
  ]
  return '﻿' + lines.join('\r\n') + '\r\n'
}

// ── Backup / restore ────────────────────────────────────────────────────────

export const BACKUP_FORMAT = 'account-books-backup'

type Rec = Record<string, SqlValue>

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: 1
  schemaVersion: number
  exportedAt: string
  books: Rec[]
  transactions: Rec[]
  auditEvents: Rec[]
}

const BOOK_COLS = ['id', 'title', 'currency_code', 'color', 'created_at', 'archived_at', 'updated_at'] as const
const TXN_COLS = [
  'id', 'book_id', 'seq', 'amount_minor', 'direction', 'description', 'effective_at', 'created_at', 'entry_type',
  'ordering_rank', 'reverses_transaction_id', 'corrects_transaction_id', 'correction_reason', 'created_by', 'source',
  'idempotency_key',
] as const
const AUDIT_COLS = ['id', 'book_id', 'transaction_id', 'event_type', 'event_data', 'created_at'] as const

function pick(r: Rec, cols: readonly string[]): Rec {
  const o: Rec = {}
  for (const c of cols) o[c] = r[c] ?? null
  return o
}

/** A complete copy of every book, entry and audit event. */
export function createBackup(ledger: Ledger): BackupFile {
  const db = ledger.store.db
  return {
    format: BACKUP_FORMAT,
    version: 1,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: ledger.now().toISOString(),
    books: all(db, 'SELECT * FROM books ORDER BY created_at, id').map((r) => pick(r, BOOK_COLS)),
    transactions: all(db, 'SELECT * FROM transactions ORDER BY rowid').map((r) => pick(r, TXN_COLS)),
    auditEvents: all(db, 'SELECT * FROM audit_events ORDER BY rowid').map((r) => pick(r, AUDIT_COLS)),
  }
}

export interface RestoreReport {
  booksAdded: number
  transactionsAdded: number
  auditEventsAdded: number
  skippedExisting: number
}

const isStr = (v: unknown): v is string => typeof v === 'string'
const isNullableStr = (v: unknown) => v === null || v === undefined || typeof v === 'string'
const isIso = (v: unknown) => isStr(v) && !Number.isNaN(Date.parse(v))

function bad(detail: string): never {
  throw new LedgerError('INVALID_BACKUP', `This file isn’t a valid Account Books backup (${detail}).`)
}

/** Parse and structurally validate a backup file's text. */
export function parseBackup(text: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    bad('not JSON')
  }
  const f = data as Partial<BackupFile>
  if (!f || f.format !== BACKUP_FORMAT) bad('unknown format')
  if (f.version !== 1) bad('unsupported version')
  if (!Array.isArray(f.books) || !Array.isArray(f.transactions) || !Array.isArray(f.auditEvents)) bad('missing sections')
  for (const b of f.books) {
    if (!isStr(b.id) || !isStr(b.title) || !isStr(b.currency_code) || !isIso(b.created_at) || !isNullableStr(b.archived_at))
      bad('a book is malformed')
  }
  for (const t of f.transactions) {
    if (
      !isStr(t.id) || !isStr(t.book_id) || typeof t.seq !== 'number' || !isValidAmountMinor(t.amount_minor) ||
      (t.direction !== 'IN' && t.direction !== 'OUT') || !isIso(t.effective_at) || !isIso(t.created_at) ||
      !['OPENING_BALANCE', 'NORMAL', 'REVERSAL', 'ADJUSTMENT'].includes(String(t.entry_type))
    )
      bad('an entry is malformed')
  }
  for (const a of f.auditEvents) {
    if (!isStr(a.id) || !isStr(a.event_type) || !isIso(a.created_at)) bad('an audit event is malformed')
  }
  return f as BackupFile
}

function sameRecord(a: Rec, b: Rec, cols: readonly string[]): boolean {
  return cols.every((c) => (a[c] ?? null) === (b[c] ?? null))
}

/**
 * Restore merges a backup into this device's books. It is append-only like
 * everything else: records already present are kept as they are, missing
 * ones are added, and nothing is ever removed. If the backup disagrees with
 * an existing record (same ID, different content) the whole restore is
 * cancelled and nothing changes.
 */
export async function restoreBackup(ledger: Ledger, file: BackupFile): Promise<RestoreReport> {
  return ledger.rawWrite((db, { audit }) => {
    const report: RestoreReport = { booksAdded: 0, transactionsAdded: 0, auditEventsAdded: 0, skippedExisting: 0 }
    db.exec('PRAGMA defer_foreign_keys = ON')
    const archivedLater = new Map<string, string | null>()

    for (const b of file.books) {
      const row = pick(b as Rec, BOOK_COLS)
      const existing = one(db, 'SELECT * FROM books WHERE id = ?', [row.id])
      if (existing) {
        // Titles, colours and archive state may legitimately differ; identity must not.
        if (existing.created_at !== row.created_at) bad(`book “${row.title}” conflicts with an existing book`)
        report.skippedExisting++
        if (existing.archived_at) {
          archivedLater.set(String(row.id), String(existing.archived_at))
          db.run('UPDATE books SET archived_at = NULL WHERE id = ?', [row.id])
        }
        continue
      }
      db.run(
        `INSERT INTO books (${BOOK_COLS.join(',')}) VALUES (${BOOK_COLS.map(() => '?').join(',')})`,
        BOOK_COLS.map((c) => (c === 'archived_at' ? null : (row[c] ?? (c === 'color' ? 'forest' : null)))),
      )
      if (row.archived_at) archivedLater.set(String(row.id), String(row.archived_at))
      report.booksAdded++
    }

    // Insert in original creation order so reversal links always resolve.
    const txns = [...file.transactions].sort((a, b) =>
      String(a.created_at).localeCompare(String(b.created_at)) || Number(a.seq) - Number(b.seq),
    )
    for (const t of txns) {
      const row = pick(t as Rec, TXN_COLS)
      if (row.ordering_rank == null) row.ordering_rank = row.entry_type === 'OPENING_BALANCE' ? 0 : 1
      if (row.source == null) row.source = 'MANUAL'
      const existing = one(db, 'SELECT * FROM transactions WHERE id = ?', [row.id])
      if (existing) {
        if (!sameRecord(existing, row, TXN_COLS)) bad(`entry #${row.seq} differs from the one on this device`)
        report.skippedExisting++
        continue
      }
      if (one(db, 'SELECT 1 FROM transactions WHERE book_id = ? AND seq = ?', [row.book_id, row.seq]))
        bad(`entry #${row.seq} clashes with a different entry on this device`)
      try {
        db.run(`INSERT INTO transactions (${TXN_COLS.join(',')}) VALUES (${TXN_COLS.map(() => '?').join(',')})`, TXN_COLS.map((c) => row[c]))
      } catch (e) {
        bad(`entry #${row.seq} could not be added: ${e instanceof Error ? e.message : e}`)
      }
      report.transactionsAdded++
    }

    for (const a of file.auditEvents) {
      const row = pick(a as Rec, AUDIT_COLS)
      if (one(db, 'SELECT 1 FROM audit_events WHERE id = ?', [row.id])) {
        report.skippedExisting++
        continue
      }
      if (row.event_data == null) row.event_data = '{}'
      db.run(`INSERT INTO audit_events (${AUDIT_COLS.join(',')}) VALUES (${AUDIT_COLS.map(() => '?').join(',')})`, AUDIT_COLS.map((c) => row[c]))
      report.auditEventsAdded++
    }

    for (const [id, archivedAt] of archivedLater) db.run('UPDATE books SET archived_at = ? WHERE id = ?', [archivedAt, id])
    if (all(db, 'PRAGMA foreign_key_check').length) bad('some entries reference records that are not in the file')

    audit('BACKUP_RESTORED', {
      booksAdded: report.booksAdded,
      transactionsAdded: report.transactionsAdded,
      exportedAt: file.exportedAt,
    })
    return report
  })
}
