import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MemoryAdapter, Store } from '../db/store'
import { createBackup, exportBookCsv, parseBackup, restoreBackup } from './exporters'
import { Ledger, LedgerError } from './ledger'
import { formatAmountTyping, formatMinor, formatMoney, parseAmount } from './money'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

/** A controllable clock so created_at ordering is deterministic. */
function clock(start = '2026-11-28T03:00:00.000Z') {
  let t = Date.parse(start)
  return { now: () => new Date((t += 1000)), set: (iso: string) => (t = Date.parse(iso)) }
}

async function setup(adapter = new MemoryAdapter()) {
  const c = clock()
  const store = await Store.open(SQL, adapter)
  const ledger = new Ledger(store, { now: c.now, uuid: () => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}` })
  return { ledger, store, adapter, clock: c }
}

let uuidCounter = 0
const PKR = (rupees: number) => rupees * 100

describe('money', () => {
  it('parses typed amounts into integer minor units', () => {
    expect(parseAmount('5,000')).toBe(500000)
    expect(parseAmount('5000.5')).toBe(500050)
    expect(parseAmount(' 1,234.56 ')).toBe(123456)
    expect(parseAmount('.25')).toBe(25)
    expect(parseAmount('0')).toBe(0)
    expect(parseAmount('0.1')).toBe(10)
    // 0.1 + 0.2 style float traps never happen: it is all string maths
    expect(parseAmount('0.29')).toBe(29)
    expect(parseAmount('1.005')).toBeNull()
    expect(parseAmount('-5')).toBeNull()
    expect(parseAmount('5e3')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('12345678901234')).toBeNull()
  })

  it('formats minor units with separators', () => {
    expect(formatMinor(500050)).toBe('5,000.50')
    expect(formatMinor(5)).toBe('0.05')
    expect(formatMinor(0)).toBe('0.00')
    expect(formatMoney(-250000, 'PKR')).toBe('−PKR 2,500.00')
    expect(formatMoney(5500000, 'PKR')).toBe('PKR 55,000.00')
  })

  it('formats while typing', () => {
    expect(formatAmountTyping('5000')).toBe('5,000')
    expect(formatAmountTyping('5,0000')).toBe('50,000')
    expect(formatAmountTyping('12.345')).toBe('12.34')
    expect(formatAmountTyping('.5')).toBe('0.5')
    expect(formatAmountTyping('00012')).toBe('12')
    expect(formatAmountTyping('1.2.3')).toBe('1.23')
    expect(formatAmountTyping('-50')).toBe('50')
  })
})

describe('books and balances', () => {
  let ctx: Awaited<ReturnType<typeof setup>>
  beforeEach(async () => {
    ctx = await setup()
  })

  it('runs the spec example: 50,000 → 45,000 → 55,000', async () => {
    const { ledger } = ctx
    const book = await ledger.createBook({ title: 'Personal Expenses', openingBalanceMinor: PKR(50000) })
    expect(ledger.getBalance(book.id)).toBe(PKR(50000))

    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(5000), description: 'Groceries', effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(PKR(45000))

    await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: PKR(10000), description: 'Received from sister', effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(PKR(55000))

    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(2000), description: 'Transport', effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(PKR(53000))

    const { rows, total } = ledger.getHistory(book.id)
    expect(total).toBe(4)
    expect(rows.map((r) => r.balanceAfterMinor)).toEqual([PKR(53000), PKR(55000), PKR(45000), PKR(50000)])
  })

  it('backs the opening balance with a real ledger entry', async () => {
    const { ledger } = ctx
    const book = await ledger.createBook({ title: 'Savings', openingBalanceMinor: PKR(1000) })
    const { rows } = ledger.getHistory(book.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ entryType: 'OPENING_BALANCE', direction: 'IN', amountMinor: PKR(1000), seq: 1 })
    const empty = await ledger.createBook({ title: 'Travel' })
    expect(ledger.getHistory(empty.id).total).toBe(0)
    expect(ledger.getBalance(empty.id)).toBe(0)
  })

  it('keeps books independent', async () => {
    const { ledger } = ctx
    const a = await ledger.createBook({ title: 'A', openingBalanceMinor: PKR(100) })
    const b = await ledger.createBook({ title: 'B', openingBalanceMinor: PKR(200) })
    await ledger.postTransaction({ bookId: a.id, direction: 'OUT', amountMinor: PKR(50), effectiveAt: new Date() })
    expect(ledger.getBalance(a.id)).toBe(PKR(50))
    expect(ledger.getBalance(b.id)).toBe(PKR(200))
    expect(ledger.combinedTotals()).toEqual([{ currencyCode: 'PKR', balanceMinor: PKR(250), books: 2 }])
  })

  it('never mixes currencies in combined totals', async () => {
    const { ledger } = ctx
    await ledger.createBook({ title: 'Home', openingBalanceMinor: PKR(100) })
    await ledger.createBook({ title: 'Trip', openingBalanceMinor: 5000, currencyCode: 'USD' })
    expect(ledger.combinedTotals()).toHaveLength(2)
  })

  it('allows a balance to go negative', async () => {
    const { ledger } = ctx
    const book = await ledger.createBook({ title: 'Wallet', openingBalanceMinor: PKR(100) })
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(300), effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(PKR(-200))
  })

  it('handles decimal amounts exactly', async () => {
    const { ledger } = ctx
    const book = await ledger.createBook({ title: 'Cents' })
    for (let i = 0; i < 10; i++) await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 10, effectiveAt: new Date() })
    await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 20, effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(120) // 0.1 * 10 + 0.2 = exactly 1.20
  })

  it('validates input', async () => {
    const { ledger } = ctx
    await expect(ledger.createBook({ title: '   ' })).rejects.toMatchObject({ code: 'TITLE_REQUIRED' })
    const book = await ledger.createBook({ title: 'X' })
    const base = { bookId: book.id, effectiveAt: new Date() }
    await expect(ledger.postTransaction({ ...base, direction: 'IN', amountMinor: 0 })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' })
    await expect(ledger.postTransaction({ ...base, direction: 'IN', amountMinor: -5 })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' })
    await expect(ledger.postTransaction({ ...base, direction: 'IN', amountMinor: 1.5 })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' })
    await expect(ledger.postTransaction({ ...base, direction: null, amountMinor: 100 })).rejects.toMatchObject({ code: 'DIRECTION_REQUIRED' })
    await expect(ledger.postTransaction({ ...base, direction: 'IN', amountMinor: 100, effectiveAt: 'not a date' })).rejects.toMatchObject({ code: 'INVALID_DATE' })
    await expect(ledger.postTransaction({ ...base, direction: 'IN', amountMinor: 100, effectiveAt: '0001-01-01T00:00:00Z' })).rejects.toMatchObject({ code: 'INVALID_DATE' })
    expect(ledger.getHistory(book.id).total).toBe(0)
  })

  it('saves entries without a description', async () => {
    const { ledger } = ctx
    const book = await ledger.createBook({ title: 'X' })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 100, description: '   ', effectiveAt: new Date() })
    expect(transaction.description).toBeNull()
  })

  it('finds duplicate titles case-insensitively', async () => {
    const { ledger } = ctx
    await ledger.createBook({ title: 'Personal Expenses' })
    expect(ledger.findBooksByTitle('  personal   expenses ')).toHaveLength(1)
    expect(ledger.findBooksByTitle('Travel')).toHaveLength(0)
  })
})

describe('immutability', () => {
  it('rejects direct UPDATE and DELETE on posted transactions at the database level', async () => {
    const { ledger, store } = await setup()
    const book = await ledger.createBook({ title: 'Locked', openingBalanceMinor: PKR(10) })
    const id = ledger.getHistory(book.id).rows[0].id
    expect(() => store.db.run('UPDATE transactions SET amount_minor = 1 WHERE id = ?', [id])).toThrow(/IMMUTABLE/)
    expect(() => store.db.run('UPDATE transactions SET description = ? WHERE id = ?', ['changed', id])).toThrow(/IMMUTABLE/)
    expect(() => store.db.run('DELETE FROM transactions WHERE id = ?', [id])).toThrow(/IMMUTABLE/)
    expect(() => store.db.run('DELETE FROM transactions')).toThrow(/IMMUTABLE/)
    expect(ledger.getBalance(book.id)).toBe(PKR(10))
  })

  it('rejects deleting books and editing the audit trail', async () => {
    const { ledger, store } = await setup()
    const book = await ledger.createBook({ title: 'Keep' })
    expect(() => store.db.run('DELETE FROM books WHERE id = ?', [book.id])).toThrow(/IMMUTABLE/)
    expect(() => store.db.run('UPDATE books SET created_at = ? WHERE id = ?', ['2000-01-01T00:00:00.000Z', book.id])).toThrow(/IMMUTABLE/)
    expect(() => store.db.run('UPDATE audit_events SET event_type = ?', ['X'])).toThrow(/IMMUTABLE/)
    expect(() => store.db.run('DELETE FROM audit_events')).toThrow(/IMMUTABLE/)
  })

  it('exposes no update or delete operations for transactions', async () => {
    const { ledger } = await setup()
    const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(ledger))
    expect(methods.filter((m) => /(update|delete|remove|edit)/i.test(m) && /trans/i.test(m))).toEqual([])
  })

  it('locks the currency once entries exist', async () => {
    const { ledger } = await setup()
    const empty = await ledger.createBook({ title: 'Empty' })
    await expect(ledger.setBookCurrency(empty.id, 'USD')).resolves.toMatchObject({ currencyCode: 'USD' })
    const used = await ledger.createBook({ title: 'Used', openingBalanceMinor: 100 })
    await expect(ledger.setBookCurrency(used.id, 'USD')).rejects.toMatchObject({ code: 'CURRENCY_LOCKED' })
  })

  it('renames without detaching history, and audits it', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Old', openingBalanceMinor: 100 })
    const renamed = await ledger.renameBook(book.id, 'New')
    expect(renamed.id).toBe(book.id)
    expect(ledger.getHistory(book.id).total).toBe(1)
    expect(ledger.listAuditEvents(book.id)[0]).toMatchObject({ eventType: 'BOOK_RENAMED', eventData: { from: 'Old', to: 'New' } })
  })

  it('passes the integrity check', async () => {
    const { ledger } = await setup()
    await ledger.createBook({ title: 'A', openingBalanceMinor: 100 })
    expect(ledger.checkIntegrity()).toEqual([])
  })
})

describe('corrections', () => {
  it('reverses and replaces while keeping the original (spec example)', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Home', openingBalanceMinor: PKR(50000) })
    const { transaction: original } = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(5000), description: 'Groceries', effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(PKR(45000))

    const { reversal, replacement } = await ledger.correctTransaction({
      transactionId: original.id,
      reason: 'Typed an extra zero',
      replacement: { direction: 'OUT', amountMinor: PKR(500), description: 'Corrected groceries amount', effectiveAt: original.effectiveAt },
    })
    expect(reversal).toMatchObject({ direction: 'IN', amountMinor: PKR(5000), entryType: 'REVERSAL', reversesTransactionId: original.id, description: 'Reversal of entry #2' })
    expect(replacement).toMatchObject({ direction: 'OUT', amountMinor: PKR(500), entryType: 'ADJUSTMENT', correctsTransactionId: original.id })
    expect(ledger.getBalance(book.id)).toBe(PKR(49500))

    // The original is untouched and still visible.
    const detail = ledger.getTransaction(original.id)!
    expect(detail.transaction).toMatchObject({ amountMinor: PKR(5000), direction: 'OUT', description: 'Groceries' })
    expect(detail.reversedBy?.id).toBe(reversal.id)
    expect(detail.replacements.map((r) => r.id)).toEqual([replacement!.id])
    expect(ledger.getHistory(book.id).total).toBe(4)
    expect(ledger.getTransaction(reversal.id)!.reverses?.id).toBe(original.id)
    expect(ledger.getTransaction(replacement!.id)!.corrects?.id).toBe(original.id)
  })

  it('counts a corrected entry once in period totals', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Totals', openingBalanceMinor: PKR(50000) })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(5000), effectiveAt: new Date() })
    await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: PKR(10000), effectiveAt: new Date() })
    await ledger.correctTransaction({ transactionId: transaction.id, replacement: { direction: 'OUT', amountMinor: PKR(500), effectiveAt: transaction.effectiveAt } })
    expect(ledger.getPeriodSummary(book.id)).toMatchObject({ inMinor: PKR(10000), outMinor: PKR(500), netMinor: PKR(9500), count: 2, currentBalanceMinor: PKR(59500) })
  })

  it('affects the balance exactly once: an entry cannot be reversed twice', async () => {
    const { ledger, store } = await setup()
    const book = await ledger.createBook({ title: 'Once' })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 1000, effectiveAt: new Date() })
    await ledger.correctTransaction({ transactionId: transaction.id })
    expect(ledger.getBalance(book.id)).toBe(0)
    await expect(ledger.correctTransaction({ transactionId: transaction.id })).rejects.toMatchObject({ code: 'ALREADY_CORRECTED' })
    // even bypassing the service, the database refuses a second reversal
    expect(() =>
      store.db.run(
        `INSERT INTO transactions (id, book_id, seq, amount_minor, direction, effective_at, created_at, entry_type, reverses_transaction_id)
         VALUES ('x', ?, 99, 1000, 'OUT', '2026-11-28T00:00:00.000Z', '2026-11-28T00:00:00.000Z', 'REVERSAL', ?)`,
        [book.id, transaction.id],
      ),
    ).toThrow()
    expect(ledger.getBalance(book.id)).toBe(0)
  })

  it('refuses to correct a reversal, but allows correcting a replacement', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Chain' })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: 1000, effectiveAt: new Date() })
    const first = await ledger.correctTransaction({ transactionId: transaction.id, replacement: { direction: 'OUT', amountMinor: 900, effectiveAt: new Date() } })
    await expect(ledger.correctTransaction({ transactionId: first.reversal.id })).rejects.toMatchObject({ code: 'CANNOT_CORRECT_REVERSAL' })
    await ledger.correctTransaction({ transactionId: first.replacement!.id, replacement: { direction: 'OUT', amountMinor: 800, effectiveAt: new Date() } })
    expect(ledger.getBalance(book.id)).toBe(-800)
  })

  it('rejects a forged reversal that does not mirror the original', async () => {
    const { ledger, store } = await setup()
    const book = await ledger.createBook({ title: 'Forge' })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: 1000, effectiveAt: new Date() })
    expect(() =>
      store.db.run(
        `INSERT INTO transactions (id, book_id, seq, amount_minor, direction, effective_at, created_at, entry_type, reverses_transaction_id)
         VALUES ('y', ?, 50, 999999, 'IN', '2026-11-28T00:00:00.000Z', '2026-11-28T00:00:00.000Z', 'REVERSAL', ?)`,
        [book.id, transaction.id],
      ),
    ).toThrow(/INVALID_REVERSAL/)
  })

  it('corrects an opening balance and keeps it anchored at the start', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Open', openingBalanceMinor: PKR(5000) })
    const opening = ledger.getHistory(book.id).rows[0]
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(100), effectiveAt: '2020-01-01T00:00:00.000Z' })
    await ledger.correctTransaction({ transactionId: opening.id, replacement: { direction: 'IN', amountMinor: PKR(6000), effectiveAt: opening.effectiveAt } })
    expect(ledger.getPeriodSummary(book.id).openingBalanceMinor).toBe(PKR(6000))
    const chrono = ledger.getAllChronological(book.id)
    expect(chrono.map((r) => r.entryType)).toEqual(['OPENING_BALANCE', 'REVERSAL', 'OPENING_BALANCE', 'NORMAL'])
    expect(chrono.at(-1)!.balanceAfterMinor).toBe(PKR(5900))
  })
})

describe('ordering and backdating', () => {
  it('places backdated entries chronologically and recomputes running balances', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Dates', openingBalanceMinor: PKR(1000) })
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(100), description: 'Nov 20', effectiveAt: '2026-11-20T10:00:00.000Z' })
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(200), description: 'Nov 25', effectiveAt: '2026-11-25T10:00:00.000Z' })
    // entered later, but happened between the two
    const { transaction: late } = await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: PKR(50), description: 'Nov 22', effectiveAt: '2026-11-22T10:00:00.000Z' })

    const chrono = ledger.getAllChronological(book.id)
    expect(chrono.map((r) => r.description)).toEqual(['Opening balance', 'Nov 20', 'Nov 22', 'Nov 25'])
    expect(chrono.map((r) => r.balanceAfterMinor)).toEqual([PKR(1000), PKR(900), PKR(950), PKR(750)])

    const newestFirst = ledger.getHistory(book.id).rows.map((r) => r.description)
    expect(newestFirst).toEqual(['Nov 25', 'Nov 22', 'Nov 20', 'Opening balance'])

    // the backdated record keeps its true recorded-on time
    expect(late.createdAt > late.effectiveAt).toBe(true)
    expect(late.seq).toBe(4)
  })

  it('breaks ties deterministically by recording order', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Ties' })
    const at = '2026-11-28T08:00:00.000Z'
    for (const d of ['first', 'second', 'third']) await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 100, description: d, effectiveAt: at })
    expect(ledger.getAllChronological(book.id).map((r) => r.description)).toEqual(['first', 'second', 'third'])
    expect(ledger.getHistory(book.id).rows.map((r) => r.description)).toEqual(['third', 'second', 'first'])
  })

  it('keeps running balances true when the history is filtered', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Filter', openingBalanceMinor: PKR(1000) })
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(100), description: 'Groceries', effectiveAt: '2026-10-05T10:00:00.000Z' })
    await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: PKR(500), description: 'Salary', effectiveAt: '2026-11-01T10:00:00.000Z' })
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(50), description: 'More groceries', effectiveAt: '2026-11-03T10:00:00.000Z' })

    const search = ledger.getHistory(book.id, { search: 'grocer' })
    expect(search.total).toBe(2)
    expect(search.rows.map((r) => r.balanceAfterMinor)).toEqual([PKR(1350), PKR(900)])

    expect(ledger.getHistory(book.id, { direction: 'IN' }).total).toBe(2)
    expect(ledger.getHistory(book.id, { search: '#3' }).rows[0].description).toBe('Salary')
    expect(ledger.getHistory(book.id, { search: '100%' }).total).toBe(0)

    const nov = { from: '2026-11-01T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' }
    // the opening balance is dated 28 Nov, so it falls inside the range too
    expect(ledger.getHistory(book.id, nov).total).toBe(3)
    expect(ledger.getPeriodSummary(book.id, nov)).toMatchObject({ inMinor: PKR(500), outMinor: PKR(50), netMinor: PKR(450), openingBalanceMinor: PKR(1000), currentBalanceMinor: PKR(1350) })
  })

  it('paginates', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Many' })
    for (let i = 0; i < 12; i++) await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 100, effectiveAt: new Date() })
    const p1 = ledger.getHistory(book.id, { limit: 5 })
    const p3 = ledger.getHistory(book.id, { limit: 5, offset: 10 })
    expect(p1.rows).toHaveLength(5)
    expect(p3.rows).toHaveLength(2)
    expect(p1.total).toBe(12)
    expect(p3.rows.at(-1)!.balanceAfterMinor).toBe(100)
  })
})

describe('duplicates, failures and archiving', () => {
  it('posts once for repeated taps with the same idempotency key', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Taps' })
    const input = { bookId: book.id, direction: 'OUT' as const, amountMinor: 500, effectiveAt: new Date(), idempotencyKey: 'tap-1' }
    const results = await Promise.all([ledger.postTransaction(input), ledger.postTransaction(input), ledger.postTransaction(input)])
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1)
    expect(new Set(results.map((r) => r.transaction.id)).size).toBe(1)
    expect(ledger.getBalance(book.id)).toBe(-500)
    expect(ledger.getHistory(book.id).total).toBe(1)
  })

  it('makes corrections idempotent too', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Fix' })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: 500, effectiveAt: new Date() })
    const input = { transactionId: transaction.id, idempotencyKey: 'fix-1', replacement: { direction: 'OUT' as const, amountMinor: 400, effectiveAt: new Date() } }
    const [a, b] = await Promise.all([ledger.correctTransaction(input), ledger.correctTransaction(input)])
    expect(a.reversal.id).toBe(b.reversal.id)
    expect(ledger.getBalance(book.id)).toBe(-400)
  })

  it('does not report success or keep the change when storage fails', async () => {
    const { ledger, adapter, store } = await setup()
    const book = await ledger.createBook({ title: 'Fragile', openingBalanceMinor: 1000 })
    adapter.failNext = true
    await expect(
      ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: 300, effectiveAt: new Date(), idempotencyKey: 'k1' }),
    ).rejects.toMatchObject({ code: 'SAVE_FAILED' })
    // in-memory state was rolled back to what storage really has
    expect(ledger.getBalance(book.id)).toBe(1000)
    expect(ledger.getHistory(book.id).total).toBe(1)
    // retrying with the same key now succeeds exactly once
    const retry = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: 300, effectiveAt: new Date(), idempotencyKey: 'k1' })
    expect(retry.duplicate).toBe(false)
    expect(ledger.getBalance(book.id)).toBe(700)
    // and the persisted file agrees after reopening
    const reopened = new Ledger(await Store.open(SQL, adapter))
    expect(reopened.getBalance(book.id)).toBe(700)
    expect(store).toBeDefined()
  })

  it('survives closing and reopening', async () => {
    const adapter = new MemoryAdapter()
    const { ledger } = await setup(adapter)
    const book = await ledger.createBook({ title: 'Persist', openingBalanceMinor: PKR(50000) })
    await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(5000), effectiveAt: new Date() })
    const reopened = new Ledger(await Store.open(SQL, adapter))
    expect(reopened.getBalance(book.id)).toBe(PKR(45000))
    expect(reopened.getHistory(book.id).total).toBe(2)
  })

  it('archives without losing entries and blocks new ones until restored', async () => {
    const { ledger, store } = await setup()
    const book = await ledger.createBook({ title: 'Old trip', openingBalanceMinor: 1000 })
    await ledger.archiveBook(book.id)
    expect(ledger.listBooks()).toHaveLength(0)
    expect(ledger.listBooks({ archived: true })[0]).toMatchObject({ id: book.id, balanceMinor: 1000, entryCount: 1 })
    await expect(ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 1, effectiveAt: new Date() })).rejects.toMatchObject({ code: 'BOOK_ARCHIVED' })
    // the database enforces it as well
    expect(() =>
      store.db.run(
        `INSERT INTO transactions (id, book_id, seq, amount_minor, direction, effective_at, created_at, entry_type)
         VALUES ('z', ?, 9, 1, 'IN', '2026-11-28T00:00:00.000Z', '2026-11-28T00:00:00.000Z', 'NORMAL')`,
        [book.id],
      ),
    ).toThrow(/BOOK_ARCHIVED/)
    await ledger.restoreBook(book.id)
    await ledger.postTransaction({ bookId: book.id, direction: 'IN', amountMinor: 1, effectiveAt: new Date() })
    expect(ledger.getBalance(book.id)).toBe(1001)
  })
})

describe('export and backup', () => {
  it('exports CSV with links, metadata and formula protection', async () => {
    const { ledger } = await setup()
    const book = await ledger.createBook({ title: 'Statement', openingBalanceMinor: PKR(100) })
    const { transaction } = await ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: 1050, description: '=HYPERLINK("x")', effectiveAt: new Date() })
    await ledger.correctTransaction({ transactionId: transaction.id, reason: 'wrong, "oops"' })
    const csv = exportBookCsv(ledger, book.id)
    expect(csv).toContain('Book,Statement')
    expect(csv).toContain('Opening balance,100.00')
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain('"wrong, ""oops"""')
    const lines = csv.trim().split('\r\n')
    expect(lines.at(-1)).toContain('REVERSAL')
    expect(lines.at(-1)).toContain(transaction.id)
    expect(lines.at(-2)).toContain('-10.50')
  })

  it('round-trips a backup into a fresh device', async () => {
    const source = await setup()
    const book = await source.ledger.createBook({ title: 'Backed up', openingBalanceMinor: PKR(50000) })
    const { transaction } = await source.ledger.postTransaction({ bookId: book.id, direction: 'OUT', amountMinor: PKR(5000), effectiveAt: new Date() })
    await source.ledger.correctTransaction({ transactionId: transaction.id, replacement: { direction: 'OUT', amountMinor: PKR(500), effectiveAt: new Date() } })
    const archived = await source.ledger.createBook({ title: 'Archived', openingBalanceMinor: 100 })
    await source.ledger.archiveBook(archived.id)

    const text = JSON.stringify(createBackup(source.ledger))
    const target = await setup()
    const report = await restoreBackup(target.ledger, parseBackup(text))
    expect(report).toMatchObject({ booksAdded: 2, transactionsAdded: 5 })
    expect(target.ledger.getBalance(book.id)).toBe(PKR(49500))
    expect(target.ledger.getTransaction(transaction.id)!.reversedBy).not.toBeNull()
    expect(target.ledger.listBooks({ archived: true }).map((b) => b.id)).toEqual([archived.id])

    // restoring again is a no-op: nothing duplicated, nothing removed
    const again = await restoreBackup(target.ledger, parseBackup(text))
    expect(again).toMatchObject({ booksAdded: 0, transactionsAdded: 0 })
    expect(target.ledger.getHistory(book.id).total).toBe(4)
  })

  it('rejects malformed or conflicting backups without changing anything', async () => {
    const { ledger } = await setup()
    expect(() => parseBackup('nope')).toThrow(LedgerError)
    expect(() => parseBackup('{"format":"other"}')).toThrow(LedgerError)

    const book = await ledger.createBook({ title: 'Mine', openingBalanceMinor: 100 })
    const backup = createBackup(ledger)
    backup.transactions[0].amount_minor = 999999 // tampered copy of an existing entry
    await expect(restoreBackup(ledger, backup)).rejects.toMatchObject({ code: 'INVALID_BACKUP' })
    expect(ledger.getBalance(book.id)).toBe(100)
  })
})
