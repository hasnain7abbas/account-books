import type { Store } from '../db/store'
import { Ledger, type Direction } from '../ledger/ledger'

/**
 * Sample books for screenshots and local demos. Loaded only by the dev server
 * when the URL contains `?demo`, and only into an empty database. Run it on a
 * separate port (see .claude/launch.json "account-books-demo") so it gets its
 * own browser storage and never mixes with real books.
 */

export const DEMO_IDS = {
  personal: '4f9c2a7e-1b3d-4e8a-9c61-2d7b8e0f3a15',
  correctedEntry: 'a83e5d10-6c2f-4b9a-8e47-91d0c3f6b2e8',
  fuel: 'c5b17e94-3a8d-4f62-b0e9-7d24a1c8f356',
}

/** Deterministic, UUID-shaped ids so demo screenshots are reproducible. */
function idMaker() {
  let seed = 20261128
  const hex = (n: number) => {
    let out = ''
    for (let i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) % 2147483648
      out += (seed >> 16 & 15).toString(16)
    }
    return out
  }
  return () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
}

export async function seedDemo(store: Store): Promise<void> {
  let clock = new Date()
  const nextId = idMaker()
  let pending: string | null = null
  const ledger = new Ledger(store, {
    now: () => new Date(clock),
    uuid: () => {
      if (pending) {
        const id = pending
        pending = null
        return id
      }
      return nextId()
    },
  })
  if (ledger.listBooks().length || ledger.listBooks({ archived: true }).length) return

  const today = new Date()
  /** Local date `daysAgo` days before today at hh:mm. */
  const at = (daysAgo: number, hh: number, mm: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hh, mm)
  const rs = (rupees: number) => Math.round(rupees * 100)

  const book = async (title: string, color: string, opening: number, created: Date, id?: string) => {
    clock = created
    pending = id ?? null
    return ledger.createBook({ title, color, openingBalanceMinor: rs(opening) })
  }
  const entry = async (bookId: string, direction: Direction, amount: number, description: string, when: Date, id?: string) => {
    clock = new Date(when.getTime() + 4 * 60000) // recorded a few minutes later
    pending = id ?? null
    return ledger.postTransaction({ bookId, direction, amountMinor: rs(amount), description, effectiveAt: when })
  }

  // Personal Expenses
  const p = await book('Personal Expenses', 'forest', 50000, at(58, 9, 0), DEMO_IDS.personal)
  await entry(p.id, 'OUT', 12000, 'Rent share', at(54, 10, 30))
  await entry(p.id, 'IN', 20000, 'Received from father', at(44, 18, 5))
  await entry(p.id, 'OUT', 7200, 'Groceries', at(37, 19, 40))
  await entry(p.id, 'OUT', 2000, 'Transport', at(26, 18, 20))
  await entry(p.id, 'OUT', 6850, 'Groceries', at(23, 10, 10))
  await entry(p.id, 'IN', 10000, 'Received from sister', at(20, 13, 0))
  await entry(p.id, 'OUT', 4350, 'Electricity bill', at(16, 19, 45))
  await entry(p.id, 'OUT', 3600, 'Dinner with friends', at(13, 20, 30))
  await entry(p.id, 'OUT', 1000, 'Mobile top-up', at(9, 9, 15))
  await entry(p.id, 'IN', 15000, 'Freelance payment', at(6, 17, 40))
  const { transaction: pharmacy } = await entry(p.id, 'OUT', 5000, 'Pharmacy', at(3, 11, 5), DEMO_IDS.correctedEntry)
  await entry(p.id, 'OUT', 4000, 'Fuel', at(1, 8, 20), DEMO_IDS.fuel)
  await entry(p.id, 'OUT', 2450, 'Groceries', at(0, 8, 15))
  await entry(p.id, 'OUT', 350.5, 'Tea & snacks', at(0, 9, 30))
  clock = at(2, 21, 10)
  await ledger.correctTransaction({
    transactionId: pharmacy.id,
    reason: 'Typed an extra zero',
    replacement: { direction: 'OUT', amountMinor: rs(500), description: 'Pharmacy', effectiveAt: pharmacy.effectiveAt },
  })

  // Salary
  const s = await book('Salary', 'ink', 0, at(40, 9, 0))
  await entry(s.id, 'IN', 185000, 'November salary', at(27, 9, 0))
  await entry(s.id, 'OUT', 45000, 'House rent', at(26, 10, 0))
  await entry(s.id, 'OUT', 40000, 'Transfer to Savings', at(26, 10, 5))
  await entry(s.id, 'OUT', 10000, 'Committee instalment', at(18, 12, 0))

  // University Expenses
  const u = await book('University Expenses', 'clay', 25000, at(30, 9, 0))
  await entry(u.id, 'OUT', 12500, 'Semester fee', at(22, 11, 0))
  await entry(u.id, 'OUT', 3200, 'Course books', at(14, 16, 30))
  await entry(u.id, 'OUT', 450, 'Printing', at(4, 14, 10))

  // Savings
  const v = await book('Savings', 'teal', 120000, at(28, 9, 0))
  await entry(v.id, 'IN', 40000, 'Deposit from salary', at(26, 10, 6))

  // Amount for Statement
  await book('Amount for Statement', 'plum', 80000, at(2, 15, 0))

  clock = at(2, 21, 30)
  await ledger.setMeta('last_backup_at', clock.toISOString())
}
