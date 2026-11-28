import type { Database, SqlValue } from 'sql.js'
import { PersistError, type Store } from '../db/store'
import { isValidAmountMinor } from './money'

export type Direction = 'IN' | 'OUT'
export type EntryType = 'OPENING_BALANCE' | 'NORMAL' | 'REVERSAL' | 'ADJUSTMENT'

export interface Book {
  id: string
  title: string
  currencyCode: string
  color: string
  createdAt: string
  archivedAt: string | null
  updatedAt: string
}

export interface BookSummary extends Book {
  balanceMinor: number
  entryCount: number
  lastActivityAt: string
}

export interface Transaction {
  id: string
  bookId: string
  seq: number
  amountMinor: number
  direction: Direction
  description: string | null
  effectiveAt: string
  createdAt: string
  entryType: EntryType
  orderingRank: number
  reversesTransactionId: string | null
  correctsTransactionId: string | null
  correctionReason: string | null
  createdBy: string | null
  source: string
  idempotencyKey: string | null
}

export interface HistoryRow extends Transaction {
  balanceAfterMinor: number
  reversedById: string | null
  reversedBySeq: number | null
  reversesSeq: number | null
  correctsSeq: number | null
}

export interface TransactionDetail {
  transaction: HistoryRow
  book: Book
  /** The reversal that cancels this entry, if it has been corrected. */
  reversedBy: Transaction | null
  /** For a reversal: the entry it cancels. */
  reverses: Transaction | null
  /** For a replacement: the entry it corrects. */
  corrects: Transaction | null
  /** Replacement entries created when this entry was corrected. */
  replacements: Transaction[]
}

export interface HistoryFilter {
  search?: string
  direction?: Direction | 'ALL'
  /** Inclusive lower bound on effective_at (ISO). */
  from?: string
  /** Exclusive upper bound on effective_at (ISO). */
  to?: string
  limit?: number
  offset?: number
}

export interface PeriodSummary {
  inMinor: number
  outMinor: number
  netMinor: number
  count: number
  openingBalanceMinor: number
  currentBalanceMinor: number
}

export interface AuditEvent {
  id: string
  bookId: string | null
  transactionId: string | null
  eventType: string
  eventData: Record<string, unknown>
  createdAt: string
}

export type LedgerErrorCode =
  | 'TITLE_REQUIRED'
  | 'TITLE_TOO_LONG'
  | 'INVALID_AMOUNT'
  | 'DIRECTION_REQUIRED'
  | 'INVALID_DATE'
  | 'INVALID_CURRENCY'
  | 'DESCRIPTION_TOO_LONG'
  | 'NOT_FOUND'
  | 'BOOK_ARCHIVED'
  | 'CANNOT_CORRECT_REVERSAL'
  | 'ALREADY_CORRECTED'
  | 'CURRENCY_LOCKED'
  | 'IMMUTABLE'
  | 'INVALID_BACKUP'
  | 'SAVE_FAILED'

const MESSAGES: Record<LedgerErrorCode, string> = {
  TITLE_REQUIRED: 'Please enter a title.',
  TITLE_TOO_LONG: 'Keep the title under 80 characters.',
  INVALID_AMOUNT: 'Enter an amount greater than zero.',
  DIRECTION_REQUIRED: 'Choose Money In or Money Out.',
  INVALID_DATE: 'Enter a valid date and time.',
  INVALID_CURRENCY: 'Choose a valid currency.',
  DESCRIPTION_TOO_LONG: 'Keep details under 200 characters.',
  NOT_FOUND: 'That record could not be found.',
  BOOK_ARCHIVED: 'This book is archived. Restore it to add entries.',
  CANNOT_CORRECT_REVERSAL: 'A reversal can’t be corrected. Correct the replacement entry instead.',
  ALREADY_CORRECTED: 'This entry has already been corrected.',
  CURRENCY_LOCKED: 'The currency can’t change once entries have been recorded.',
  IMMUTABLE: 'Posted records can’t be changed or deleted.',
  INVALID_BACKUP: 'This file isn’t a valid Account Books backup.',
  SAVE_FAILED: 'This couldn’t be saved. Your details are still here; please try again.',
}

export class LedgerError extends Error {
  readonly code: LedgerErrorCode
  constructor(code: LedgerErrorCode, message?: string, options?: { cause?: unknown }) {
    super(message ?? MESSAGES[code], options)
    this.name = 'LedgerError'
    this.code = code
  }
}

export interface LedgerDeps {
  now: () => Date
  uuid: () => string
}

const defaultDeps: LedgerDeps = {
  now: () => new Date(),
  uuid: () => crypto.randomUUID(),
}

/** Deterministic chronological order: opening entries anchor the start. */
const ORDER_ASC = 'ordering_rank, effective_at, created_at, seq, id'
const ORDER_DESC = 'o.ordering_rank DESC, o.effective_at DESC, o.created_at DESC, o.seq DESC, o.id DESC'
const SIGNED = "CASE direction WHEN 'IN' THEN amount_minor ELSE -amount_minor END"

// ── SQL helpers ─────────────────────────────────────────────────────────────

type Row = Record<string, SqlValue>

export function all(db: Database, sql: string, params: SqlValue[] = []): Row[] {
  const st = db.prepare(sql)
  try {
    st.bind(params)
    const out: Row[] = []
    while (st.step()) out.push(st.getAsObject() as Row)
    return out
  } finally {
    st.free()
  }
}

export function one(db: Database, sql: string, params: SqlValue[] = []): Row | null {
  return all(db, sql, params)[0] ?? null
}

type Val = SqlValue | undefined
const str = (v: Val): string => String(v)
const strOrNull = (v: Val): string | null => (v === null || v === undefined ? null : String(v))
const num = (v: Val): number => Number(v ?? 0)

function mapBook(r: Row): Book {
  return {
    id: str(r.id),
    title: str(r.title),
    currencyCode: str(r.currency_code),
    color: str(r.color),
    createdAt: str(r.created_at),
    archivedAt: strOrNull(r.archived_at),
    updatedAt: str(r.updated_at),
  }
}

function mapTxn(r: Row): Transaction {
  return {
    id: str(r.id),
    bookId: str(r.book_id),
    seq: num(r.seq),
    amountMinor: num(r.amount_minor),
    direction: str(r.direction) as Direction,
    description: strOrNull(r.description),
    effectiveAt: str(r.effective_at),
    createdAt: str(r.created_at),
    entryType: str(r.entry_type) as EntryType,
    orderingRank: num(r.ordering_rank),
    reversesTransactionId: strOrNull(r.reverses_transaction_id),
    correctsTransactionId: strOrNull(r.corrects_transaction_id),
    correctionReason: strOrNull(r.correction_reason),
    createdBy: strOrNull(r.created_by),
    source: str(r.source),
    idempotencyKey: strOrNull(r.idempotency_key),
  }
}

function mapHistory(r: Row): HistoryRow {
  return {
    ...mapTxn(r),
    balanceAfterMinor: num(r.balance_after_minor),
    reversedById: strOrNull(r.reversed_by_id),
    reversedBySeq: r.reversed_by_seq == null ? null : num(r.reversed_by_seq),
    reversesSeq: r.reverses_seq == null ? null : num(r.reverses_seq),
    correctsSeq: r.corrects_seq == null ? null : num(r.corrects_seq),
  }
}

// ── validation helpers ──────────────────────────────────────────────────────

export function normalizeTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim()
}

function validTitle(title: string): string {
  const t = normalizeTitle(title ?? '')
  if (!t) throw new LedgerError('TITLE_REQUIRED')
  if (t.length > 80) throw new LedgerError('TITLE_TOO_LONG')
  return t
}

function validDirection(d: unknown): Direction {
  if (d !== 'IN' && d !== 'OUT') throw new LedgerError('DIRECTION_REQUIRED')
  return d
}

function validAmount(a: unknown): number {
  if (!isValidAmountMinor(a)) throw new LedgerError('INVALID_AMOUNT')
  return a
}

export function toIsoDate(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value)
  const t = d.getTime()
  if (!Number.isFinite(t)) throw new LedgerError('INVALID_DATE')
  const y = d.getUTCFullYear()
  if (y < 1900 || y > 2200) throw new LedgerError('INVALID_DATE')
  return d.toISOString()
}

function validDescription(desc: string | null | undefined, max = 200): string | null {
  const d = (desc ?? '').replace(/\s+/g, ' ').trim()
  if (!d) return null
  if (d.length > max) throw new LedgerError('DESCRIPTION_TOO_LONG')
  return d
}

function validCurrency(code: string | undefined): string {
  const c = (code ?? 'PKR').trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(c)) throw new LedgerError('INVALID_CURRENCY')
  return c
}

/** Translate low-level failures into user-meaningful errors. */
function translate(e: unknown): unknown {
  if (e instanceof LedgerError) return e
  if (e instanceof PersistError) return new LedgerError('SAVE_FAILED', undefined, { cause: e })
  const msg = e instanceof Error ? e.message : String(e)
  if (msg.includes('BOOK_ARCHIVED')) return new LedgerError('BOOK_ARCHIVED', undefined, { cause: e })
  if (msg.includes('CURRENCY_LOCKED')) return new LedgerError('CURRENCY_LOCKED', undefined, { cause: e })
  if (msg.includes('IMMUTABLE')) return new LedgerError('IMMUTABLE', undefined, { cause: e })
  if (msg.includes('tx_reversed_once') || msg.includes('reverses_transaction_id'))
    return new LedgerError('ALREADY_CORRECTED', undefined, { cause: e })
  return new LedgerError('SAVE_FAILED', undefined, { cause: e })
}

interface NewTxn {
  bookId: string
  amountMinor: number
  direction: Direction
  description: string | null
  effectiveAt: string
  entryType: EntryType
  orderingRank: number
  reversesTransactionId?: string | null
  correctsTransactionId?: string | null
  correctionReason?: string | null
  idempotencyKey?: string | null
  source?: string
}

/**
 * The ledger service. All business rules live here, separate from the UI.
 * Reads are synchronous; writes are atomic and resolve only once durably saved.
 */
export class Ledger {
  readonly store: Store
  private readonly deps: LedgerDeps

  constructor(store: Store, deps: Partial<LedgerDeps> = {}) {
    this.store = store
    this.deps = { ...defaultDeps, ...deps }
  }

  private nowIso(): string {
    return this.deps.now().toISOString()
  }

  private async write<T>(fn: (db: Database) => T): Promise<T> {
    try {
      return await this.store.write(fn)
    } catch (e) {
      throw translate(e)
    }
  }

  private audit(db: Database, bookId: string | null, txnId: string | null, type: string, data: object = {}): void {
    db.run(
      'INSERT INTO audit_events (id, book_id, transaction_id, event_type, event_data, created_at) VALUES (?,?,?,?,?,?)',
      [this.deps.uuid(), bookId, txnId, type, JSON.stringify(data), this.nowIso()],
    )
  }

  private insertTxn(db: Database, t: NewTxn): Transaction {
    const seq = num(one(db, 'SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM transactions WHERE book_id = ?', [t.bookId])?.n)
    const id = this.deps.uuid()
    db.run(
      `INSERT INTO transactions (id, book_id, seq, amount_minor, direction, description, effective_at, created_at,
         entry_type, ordering_rank, reverses_transaction_id, corrects_transaction_id, correction_reason,
         created_by, source, idempotency_key)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id, t.bookId, seq, t.amountMinor, t.direction, t.description, t.effectiveAt, this.nowIso(),
        t.entryType, t.orderingRank, t.reversesTransactionId ?? null, t.correctsTransactionId ?? null,
        t.correctionReason ?? null, null, t.source ?? 'MANUAL', t.idempotencyKey ?? null,
      ],
    )
    return this.txnIn(db, id)!
  }

  private txnIn(db: Database, id: string): Transaction | null {
    const r = one(db, 'SELECT * FROM transactions WHERE id = ?', [id])
    return r ? mapTxn(r) : null
  }

  private bookIn(db: Database, id: string): Book | null {
    const r = one(db, 'SELECT * FROM books WHERE id = ?', [id])
    return r ? mapBook(r) : null
  }

  private txnByKey(db: Database, key: string): Transaction | null {
    const r = one(db, 'SELECT * FROM transactions WHERE idempotency_key = ?', [key])
    return r ? mapTxn(r) : null
  }

  // ── books ────────────────────────────────────────────────────────────────

  listBooks(opts: { archived?: boolean } = {}): BookSummary[] {
    const rows = all(
      this.store.db,
      `SELECT b.*,
              COALESCE(SUM(CASE t.direction WHEN 'IN' THEN t.amount_minor ELSE -t.amount_minor END), 0) AS balance_minor,
              COUNT(t.id) AS entry_count,
              MAX(t.created_at) AS last_tx_at
         FROM books b LEFT JOIN transactions t ON t.book_id = b.id
        WHERE (b.archived_at IS NOT NULL) = ?
        GROUP BY b.id
        ORDER BY ${opts.archived ? 'b.archived_at DESC' : 'b.created_at ASC'}, b.id`,
      [opts.archived ? 1 : 0],
    )
    return rows.map((r) => ({
      ...mapBook(r),
      balanceMinor: num(r.balance_minor),
      entryCount: num(r.entry_count),
      lastActivityAt: strOrNull(r.last_tx_at) ?? str(r.created_at),
    }))
  }

  getBook(id: string): BookSummary | null {
    const b = this.bookIn(this.store.db, id)
    if (!b) return null
    const r = one(
      this.store.db,
      `SELECT COALESCE(SUM(${SIGNED}), 0) AS bal, COUNT(*) AS n, MAX(created_at) AS last FROM transactions WHERE book_id = ?`,
      [id],
    )
    return { ...b, balanceMinor: num(r?.bal), entryCount: num(r?.n), lastActivityAt: strOrNull(r?.last ?? null) ?? b.createdAt }
  }

  /** Books (active or archived) whose title matches, ignoring case and spacing. */
  findBooksByTitle(title: string): Book[] {
    const t = normalizeTitle(title).toLowerCase()
    if (!t) return []
    return all(this.store.db, 'SELECT * FROM books').map(mapBook).filter((b) => b.title.toLowerCase() === t)
  }

  async createBook(input: { title: string; openingBalanceMinor?: number; currencyCode?: string; color?: string }): Promise<Book> {
    const title = validTitle(input.title)
    const opening = input.openingBalanceMinor ?? 0
    if (opening !== 0) validAmount(opening)
    const currency = validCurrency(input.currencyCode)
    const color = input.color ?? 'forest'
    const id = this.deps.uuid()
    return this.write((db) => {
      const now = this.nowIso()
      db.run(
        'INSERT INTO books (id, title, currency_code, color, created_at, archived_at, updated_at) VALUES (?,?,?,?,?,NULL,?)',
        [id, title, currency, color, now, now],
      )
      this.audit(db, id, null, 'BOOK_CREATED', { title, currency })
      if (opening > 0) {
        const t = this.insertTxn(db, {
          bookId: id,
          amountMinor: opening,
          direction: 'IN',
          description: 'Opening balance',
          effectiveAt: now,
          entryType: 'OPENING_BALANCE',
          orderingRank: 0,
        })
        this.audit(db, id, t.id, 'TRANSACTION_POSTED', { seq: t.seq, entryType: t.entryType })
      }
      return this.bookIn(db, id)!
    })
  }

  async renameBook(id: string, title: string): Promise<Book> {
    const next = validTitle(title)
    return this.write((db) => {
      const book = this.bookIn(db, id)
      if (!book) throw new LedgerError('NOT_FOUND')
      if (book.title === next) return book
      db.run('UPDATE books SET title = ?, updated_at = ? WHERE id = ?', [next, this.nowIso(), id])
      this.audit(db, id, null, 'BOOK_RENAMED', { from: book.title, to: next })
      return this.bookIn(db, id)!
    })
  }

  async setBookColor(id: string, color: string): Promise<Book> {
    return this.write((db) => {
      const book = this.bookIn(db, id)
      if (!book) throw new LedgerError('NOT_FOUND')
      if (book.color === color) return book
      db.run('UPDATE books SET color = ?, updated_at = ? WHERE id = ?', [color, this.nowIso(), id])
      this.audit(db, id, null, 'BOOK_SETTINGS_CHANGED', { field: 'color', from: book.color, to: color })
      return this.bookIn(db, id)!
    })
  }

  async setBookCurrency(id: string, code: string): Promise<Book> {
    const currency = validCurrency(code)
    return this.write((db) => {
      const book = this.bookIn(db, id)
      if (!book) throw new LedgerError('NOT_FOUND')
      if (book.currencyCode === currency) return book
      if (one(db, 'SELECT 1 FROM transactions WHERE book_id = ? LIMIT 1', [id])) throw new LedgerError('CURRENCY_LOCKED')
      db.run('UPDATE books SET currency_code = ?, updated_at = ? WHERE id = ?', [currency, this.nowIso(), id])
      this.audit(db, id, null, 'BOOK_SETTINGS_CHANGED', { field: 'currency', from: book.currencyCode, to: currency })
      return this.bookIn(db, id)!
    })
  }

  async archiveBook(id: string): Promise<Book> {
    return this.write((db) => {
      const book = this.bookIn(db, id)
      if (!book) throw new LedgerError('NOT_FOUND')
      if (book.archivedAt) return book
      const now = this.nowIso()
      db.run('UPDATE books SET archived_at = ?, updated_at = ? WHERE id = ?', [now, now, id])
      this.audit(db, id, null, 'BOOK_ARCHIVED')
      return this.bookIn(db, id)!
    })
  }

  async restoreBook(id: string): Promise<Book> {
    return this.write((db) => {
      const book = this.bookIn(db, id)
      if (!book) throw new LedgerError('NOT_FOUND')
      if (!book.archivedAt) return book
      db.run('UPDATE books SET archived_at = NULL, updated_at = ? WHERE id = ?', [this.nowIso(), id])
      this.audit(db, id, null, 'BOOK_RESTORED')
      return this.bookIn(db, id)!
    })
  }

  // ── transactions ─────────────────────────────────────────────────────────

  /**
   * Record money in or out. Passing the same idempotencyKey twice (a double
   * tap, a retry) returns the original entry instead of posting a duplicate.
   */
  async postTransaction(input: {
    bookId: string
    direction: Direction | null | undefined
    amountMinor: number | null | undefined
    description?: string | null
    effectiveAt: Date | string
    idempotencyKey?: string
  }): Promise<{ transaction: Transaction; duplicate: boolean }> {
    const direction = validDirection(input.direction)
    const amountMinor = validAmount(input.amountMinor)
    const effectiveAt = toIsoDate(input.effectiveAt)
    const description = validDescription(input.description)
    const key = input.idempotencyKey ?? null

    if (key) {
      const existing = this.txnByKey(this.store.db, key)
      if (existing) return { transaction: existing, duplicate: true }
    }

    return this.write((db) => {
      if (key) {
        const existing = this.txnByKey(db, key)
        if (existing) return { transaction: existing, duplicate: true }
      }
      const book = this.bookIn(db, input.bookId)
      if (!book) throw new LedgerError('NOT_FOUND')
      if (book.archivedAt) throw new LedgerError('BOOK_ARCHIVED')
      const t = this.insertTxn(db, {
        bookId: book.id,
        amountMinor,
        direction,
        description,
        effectiveAt,
        entryType: 'NORMAL',
        orderingRank: 1,
        idempotencyKey: key,
      })
      this.audit(db, book.id, t.id, 'TRANSACTION_POSTED', { seq: t.seq, entryType: t.entryType })
      return { transaction: t, duplicate: false }
    })
  }

  /**
   * Correct an entry without touching it: post a reversal that cancels its
   * effect exactly, plus an optional replacement with the right values. All
   * of it happens atomically, and the original stays in the history.
   */
  async correctTransaction(input: {
    transactionId: string
    reason?: string | null
    replacement?: {
      direction: Direction | null | undefined
      amountMinor: number | null | undefined
      description?: string | null
      effectiveAt: Date | string
    } | null
    idempotencyKey?: string
  }): Promise<{ reversal: Transaction; replacement: Transaction | null; duplicate: boolean }> {
    const reason = validDescription(input.reason, 300)
    const repl = input.replacement
      ? {
          direction: validDirection(input.replacement.direction),
          amountMinor: validAmount(input.replacement.amountMinor),
          description: validDescription(input.replacement.description),
          effectiveAt: toIsoDate(input.replacement.effectiveAt),
        }
      : null
    const key = input.idempotencyKey ?? null

    const findDuplicate = (db: Database) => {
      if (!key) return null
      const reversal = this.txnByKey(db, `${key}:reversal`)
      if (!reversal) return null
      return { reversal, replacement: this.txnByKey(db, `${key}:replacement`), duplicate: true }
    }
    const dup = findDuplicate(this.store.db)
    if (dup) return dup

    return this.write((db) => {
      const again = findDuplicate(db)
      if (again) return again
      const original = this.txnIn(db, input.transactionId)
      if (!original) throw new LedgerError('NOT_FOUND')
      if (original.entryType === 'REVERSAL') throw new LedgerError('CANNOT_CORRECT_REVERSAL')
      if (one(db, 'SELECT 1 FROM transactions WHERE reverses_transaction_id = ?', [original.id]))
        throw new LedgerError('ALREADY_CORRECTED')
      const book = this.bookIn(db, original.bookId)!
      if (book.archivedAt) throw new LedgerError('BOOK_ARCHIVED')

      const reversal = this.insertTxn(db, {
        bookId: book.id,
        amountMinor: original.amountMinor,
        direction: original.direction === 'IN' ? 'OUT' : 'IN',
        description: `Reversal of entry #${original.seq}`,
        effectiveAt: original.effectiveAt,
        entryType: 'REVERSAL',
        orderingRank: original.orderingRank,
        reversesTransactionId: original.id,
        correctionReason: reason,
        idempotencyKey: key ? `${key}:reversal` : null,
      })
      const replacement = repl
        ? this.insertTxn(db, {
            bookId: book.id,
            ...repl,
            entryType: original.entryType === 'OPENING_BALANCE' ? 'OPENING_BALANCE' : 'ADJUSTMENT',
            orderingRank: original.orderingRank,
            correctsTransactionId: original.id,
            correctionReason: reason,
            idempotencyKey: key ? `${key}:replacement` : null,
          })
        : null
      this.audit(db, book.id, original.id, 'TRANSACTION_REVERSED', {
        originalSeq: original.seq,
        reversalSeq: reversal.seq,
        replacementSeq: replacement?.seq ?? null,
        reason,
      })
      return { reversal, replacement, duplicate: false }
    })
  }

  getTransaction(id: string): TransactionDetail | null {
    const db = this.store.db
    const base = this.txnIn(db, id)
    if (!base) return null
    const row = one(db, `${HISTORY_CTE} WHERE o.id = ?`, [base.bookId, id])
    const book = this.bookIn(db, base.bookId)!
    const reversedByRow = one(db, 'SELECT * FROM transactions WHERE reverses_transaction_id = ?', [id])
    return {
      transaction: mapHistory(row!),
      book,
      reversedBy: reversedByRow ? mapTxn(reversedByRow) : null,
      reverses: base.reversesTransactionId ? this.txnIn(db, base.reversesTransactionId) : null,
      corrects: base.correctsTransactionId ? this.txnIn(db, base.correctsTransactionId) : null,
      replacements: all(db, `SELECT * FROM transactions WHERE corrects_transaction_id = ? ORDER BY seq`, [id]).map(mapTxn),
    }
  }

  getHistory(bookId: string, filter: HistoryFilter = {}): { rows: HistoryRow[]; total: number } {
    const db = this.store.db
    const where: string[] = []
    const params: SqlValue[] = []
    const q = filter.search?.trim()
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      const seqMatch = /^#?(\d{1,9})$/.exec(q)
      if (seqMatch) {
        where.push(`(o.description LIKE ? ESCAPE '\\' OR o.seq = ?)`)
        params.push(like, Number(seqMatch[1]))
      } else {
        where.push(`o.description LIKE ? ESCAPE '\\'`)
        params.push(like)
      }
    }
    if (filter.direction && filter.direction !== 'ALL') {
      where.push('o.direction = ?')
      params.push(filter.direction)
    }
    if (filter.from) {
      where.push('o.effective_at >= ?')
      params.push(filter.from)
    }
    if (filter.to) {
      where.push('o.effective_at < ?')
      params.push(filter.to)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const limit = Math.max(1, Math.min(filter.limit ?? 50, 500))
    const offset = Math.max(0, filter.offset ?? 0)
    const rows = all(db, `${HISTORY_CTE} ${whereSql} ORDER BY ${ORDER_DESC} LIMIT ? OFFSET ?`, [bookId, ...params, limit, offset])
    const total = num(
      one(db, `SELECT COUNT(*) AS n FROM transactions o WHERE o.book_id = ? ${where.length ? `AND ${where.join(' AND ')}` : ''}`, [
        bookId,
        ...params,
      ])?.n,
    )
    return { rows: rows.map(mapHistory), total }
  }

  /** All entries in chronological order (used for exports). */
  getAllChronological(bookId: string): HistoryRow[] {
    return all(this.store.db, `${HISTORY_CTE} ORDER BY ${ORDER_ASC.split(', ').map((c) => `o.${c}`).join(', ')}`, [bookId]).map(mapHistory)
  }

  getBalance(bookId: string): number {
    return num(one(this.store.db, `SELECT COALESCE(SUM(${SIGNED}), 0) AS b FROM transactions WHERE book_id = ?`, [bookId])?.b)
  }

  /**
   * Money in / out within [from, to), excluding opening-balance entries
   * (reported separately) and reversed entries together with their reversals
   * — a reversal always shares its original's date and cancels it exactly,
   * so leaving both out shows real activity without changing the net.
   */
  getPeriodSummary(bookId: string, range: { from?: string; to?: string } = {}): PeriodSummary {
    const db = this.store.db
    const p = one(
      db,
      `SELECT COALESCE(SUM(CASE WHEN direction = 'IN' THEN amount_minor END), 0) AS i,
              COALESCE(SUM(CASE WHEN direction = 'OUT' THEN amount_minor END), 0) AS o,
              COUNT(*) AS n
         FROM transactions t
        WHERE book_id = ? AND ordering_rank = 1 AND effective_at >= ? AND effective_at < ?
          AND entry_type <> 'REVERSAL'
          AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.reverses_transaction_id = t.id)`,
      [bookId, range.from ?? '0000', range.to ?? '9999'],
    )
    const opening = num(
      one(db, `SELECT COALESCE(SUM(${SIGNED}), 0) AS b FROM transactions WHERE book_id = ? AND ordering_rank = 0`, [bookId])?.b,
    )
    const inMinor = num(p?.i)
    const outMinor = num(p?.o)
    return {
      inMinor,
      outMinor,
      netMinor: inMinor - outMinor,
      count: num(p?.n),
      openingBalanceMinor: opening,
      currentBalanceMinor: this.getBalance(bookId),
    }
  }

  /** Combined balance of active books, grouped by currency (never mixed). */
  combinedTotals(): { currencyCode: string; balanceMinor: number; books: number }[] {
    const totals = new Map<string, { balanceMinor: number; books: number }>()
    for (const b of this.listBooks()) {
      const t = totals.get(b.currencyCode) ?? { balanceMinor: 0, books: 0 }
      t.balanceMinor += b.balanceMinor
      t.books += 1
      totals.set(b.currencyCode, t)
    }
    return [...totals].map(([currencyCode, t]) => ({ currencyCode, ...t }))
  }

  listAuditEvents(bookId: string, limit = 100): AuditEvent[] {
    return all(this.store.db, 'SELECT * FROM audit_events WHERE book_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?', [
      bookId,
      limit,
    ]).map((r) => ({
      id: str(r.id),
      bookId: strOrNull(r.book_id),
      transactionId: strOrNull(r.transaction_id),
      eventType: str(r.event_type),
      eventData: safeJson(str(r.event_data)),
      createdAt: str(r.created_at),
    }))
  }

  // ── integrity & metadata ─────────────────────────────────────────────────

  /**
   * Verify the database is healthy and the append-only protections are in
   * place. Returns a list of problems (empty means all good).
   */
  checkIntegrity(): string[] {
    const db = this.store.db
    const problems: string[] = []
    const ic = one(db, 'PRAGMA integrity_check')
    if (ic && Object.values(ic)[0] !== 'ok') problems.push('SQLite integrity check failed.')
    if (all(db, 'PRAGMA foreign_key_check').length) problems.push('Some records reference missing books or entries.')
    const triggers = new Set(all(db, "SELECT name FROM sqlite_master WHERE type = 'trigger'").map((r) => str(r.name)))
    for (const t of ['tx_no_update', 'tx_no_delete', 'audit_no_update', 'audit_no_delete', 'books_no_delete']) {
      if (!triggers.has(t)) problems.push(`Protection “${t}” is missing.`)
    }
    const badReversals = all(
      db,
      `SELECT r.seq FROM transactions r LEFT JOIN transactions o ON o.id = r.reverses_transaction_id
        WHERE r.entry_type = 'REVERSAL' AND (o.id IS NULL OR o.amount_minor <> r.amount_minor OR o.direction = r.direction OR o.book_id <> r.book_id)`,
    )
    if (badReversals.length) problems.push(`${badReversals.length} reversal(s) don’t mirror their original entry.`)
    return problems
  }

  getMeta(key: string): string | null {
    return strOrNull(one(this.store.db, 'SELECT value FROM app_meta WHERE key = ?', [key])?.value ?? null)
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.write((db) => {
      db.run('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value])
    })
  }

  hasAnyTransactions(): boolean {
    return !!one(this.store.db, 'SELECT 1 FROM transactions LIMIT 1')
  }

  /** Used by backup/restore, which runs its own validated inserts. */
  async rawWrite<T>(fn: (db: Database, helpers: { audit: (type: string, data: object) => void }) => T): Promise<T> {
    return this.write((db) => fn(db, { audit: (type, data) => this.audit(db, null, null, type, data) }))
  }

  now(): Date {
    return this.deps.now()
  }
}

const HISTORY_CTE = `
  WITH ordered AS (
    SELECT t.*,
           SUM(CASE t.direction WHEN 'IN' THEN t.amount_minor ELSE -t.amount_minor END)
             OVER (ORDER BY t.ordering_rank, t.effective_at, t.created_at, t.seq, t.id
                   ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS balance_after_minor
      FROM transactions t
     WHERE t.book_id = ?
  )
  SELECT o.*, r.id AS reversed_by_id, r.seq AS reversed_by_seq, orig.seq AS reverses_seq, c.seq AS corrects_seq
    FROM ordered o
    LEFT JOIN transactions r ON r.reverses_transaction_id = o.id
    LEFT JOIN transactions orig ON orig.id = o.reverses_transaction_id
    LEFT JOIN transactions c ON c.id = o.corrects_transaction_id`

function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s)
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}
