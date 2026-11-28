import { useEffect, useMemo, useState } from 'react'
import { CalendarRange, Search, X } from 'lucide-react'
import { useApp } from '../app/context'
import { dayLabel, formatMonth, formatTime, localDateToIso, localDayKey, localMonthKey } from '../app/format'
import { entryPath, navigate } from '../app/router'
import type { BookSummary, HistoryRow } from '../ledger/ledger'
import { Amount, DirectionIcon } from '../components/ui'

const PAGE = 50

type DirFilter = 'ALL' | 'IN' | 'OUT'

export function History({ book }: { book: BookSummary }) {
  const { ledger, version } = useApp()
  const [search, setSearch] = useState('')
  const [dir, setDir] = useState<DirFilter>('ALL')
  const [showDates, setShowDates] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => setLimit(PAGE), [search, dir, from, to, book.id])

  const filter = useMemo(
    () => ({ search, direction: dir, from: localDateToIso(from), to: localDateToIso(to, true) }),
    [search, dir, from, to],
  )
  const filtered = !!(search.trim() || dir !== 'ALL' || filter.from || filter.to)

  const { rows, total } = useMemo(() => {
    void version
    return ledger.getHistory(book.id, { ...filter, limit })
  }, [ledger, book.id, filter, limit, version])

  const monthTotals = useMemo(() => {
    void version
    const out = new Map<string, { inMinor: number; outMinor: number }>()
    for (const r of rows) {
      if (r.orderingRank === 0) continue
      const k = localMonthKey(r.effectiveAt)
      if (out.has(k)) continue
      const d = new Date(r.effectiveAt)
      const start = new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).toISOString()
      const s = ledger.getPeriodSummary(book.id, { from: start, to: end })
      out.set(k, { inMinor: s.inMinor, outMinor: s.outMinor })
    }
    return out
  }, [ledger, book.id, rows, version])

  const clear = () => {
    setSearch('')
    setDir('ALL')
    setFrom('')
    setTo('')
  }

  // Group consecutive rows by month, then day (opening entries get their own group).
  const groups = useMemo(() => {
    const out: { key: string; month: string | null; label: string; rows: HistoryRow[] }[] = []
    let lastMonth: string | null = null
    for (const r of rows) {
      const opening = r.orderingRank === 0
      const key = opening ? 'opening' : localDayKey(r.effectiveAt)
      const last = out.at(-1)
      if (last && last.key === key) {
        last.rows.push(r)
        continue
      }
      const month = opening ? null : localMonthKey(r.effectiveAt)
      out.push({
        key,
        month: month && month !== lastMonth ? month : null,
        label: opening ? 'Opening balance' : dayLabel(r.effectiveAt),
        rows: [r],
      })
      if (month) lastMonth = month
    }
    return out
  }, [rows])

  return (
    <section className="history" aria-labelledby="history-title">
      <div className="history__head">
        <h2 id="history-title" className="section-title">
          Transaction history <span className="count">{book.entryCount}</span>
        </h2>
      </div>

      {book.entryCount > 0 && (
        <div className="filters">
          <div className="search">
            <Search size={16} aria-hidden className="search__icon" />
            <input
              type="search"
              className="input search__input"
              placeholder="Search details or #entry"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search transactions"
            />
          </div>
          <div className="chips" role="group" aria-label="Filter by direction">
            {(
              [
                ['ALL', 'All'],
                ['IN', 'Money in'],
                ['OUT', 'Money out'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" className="chip" aria-pressed={dir === v} onClick={() => setDir(v)}>
                {label}
              </button>
            ))}
            <button
              type="button"
              className="chip"
              aria-pressed={showDates || !!from || !!to}
              aria-expanded={showDates}
              onClick={() => setShowDates((s) => !s)}
            >
              <CalendarRange size={14} aria-hidden /> Dates
            </button>
          </div>
          {showDates && (
            <div className="date-range">
              <label className="date-range__field">
                <span>From</span>
                <input type="date" className="input" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="date-range__field">
                <span>To</span>
                <input type="date" className="input" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          )}
          {filtered && (
            <p className="filter-status" aria-live="polite">
              {total} of {book.entryCount} entries
              <button type="button" className="link-btn" onClick={clear}>
                <X size={14} aria-hidden /> Clear filters
              </button>
            </p>
          )}
        </div>
      )}

      {book.entryCount === 0 ? (
        <div className="history__empty">
          <p className="history__empty-title">No entries yet</p>
          <p>Your first entry will appear here, with the balance after it.</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="history__empty">
          <p className="history__empty-title">Nothing matches</p>
          <p>Try a different search or date range.</p>
        </div>
      ) : (
        <div className="ledger">
          {groups.map((g, i) => (
            <div key={`${g.key}-${i}`} className="ledger__group">
              {g.month && monthTotals.get(g.month) && (
                <MonthHeader month={g.month} totals={monthTotals.get(g.month)!} currency={book.currencyCode} />
              )}
              <h3 className="ledger__day">{g.label}</h3>
              <ul className="ledger__rows">
                {g.rows.map((r) => (
                  <li key={r.id}>
                    <HistoryItem row={r} currency={book.currencyCode} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {rows.length < total && (
            <button type="button" className="btn btn--ghost btn--block" onClick={() => setLimit((l) => l + PAGE)}>
              Show more ({total - rows.length} older)
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function MonthHeader({ month, totals, currency }: { month: string; totals: { inMinor: number; outMinor: number }; currency: string }) {
  const [y, m] = month.split('-').map(Number)
  return (
    <div className="ledger__month">
      <span className="ledger__month-name">{formatMonth(new Date(y, m - 1, 1))}</span>
      <span className="ledger__month-totals">
        <Amount minor={totals.inMinor} currency={currency} direction="IN" size="sm" showCurrency={false} />
        <Amount minor={totals.outMinor} currency={currency} direction="OUT" size="sm" showCurrency={false} />
      </span>
    </div>
  )
}

export function entryTitle(r: Pick<HistoryRow, 'description' | 'entryType' | 'direction'>): string {
  if (r.description) return r.description
  if (r.entryType === 'OPENING_BALANCE') return 'Opening balance'
  return r.direction === 'IN' ? 'Money in' : 'Money out'
}

function HistoryItem({ row, currency }: { row: HistoryRow; currency: string }) {
  const badges: { label: string; tone: string }[] = []
  if (row.entryType === 'REVERSAL') badges.push({ label: `Reverses #${row.reversesSeq}`, tone: 'rev' })
  if (row.correctsSeq !== null) badges.push({ label: `Corrects #${row.correctsSeq}`, tone: 'fix' })
  if (row.reversedBySeq !== null) badges.push({ label: `Reversed by #${row.reversedBySeq}`, tone: 'muted' })
  const voided = row.reversedBySeq !== null

  return (
    <button
      type="button"
      className={`row${voided ? ' row--voided' : ''}${row.entryType === 'REVERSAL' ? ' row--reversal' : ''}`}
      onClick={() => navigate(entryPath(row.bookId, row.id))}
    >
      <DirectionIcon direction={row.direction} />
      <span className="row__main">
        <span className="row__title">{entryTitle(row)}</span>
        <span className="row__meta">
          <span>{formatTime(row.effectiveAt)}</span>
          <span className="row__seq">#{row.seq}</span>
          {badges.map((b) => (
            <span key={b.label} className={`badge badge--${b.tone}`}>{b.label}</span>
          ))}
        </span>
      </span>
      <span className="row__nums">
        <Amount minor={row.amountMinor} currency={currency} direction={row.direction} size="md" showCurrency={false} />
        <span className="row__bal">
          <span className="sr-only">Balance after: </span>
          Bal <Amount minor={row.balanceAfterMinor} currency={currency} size="sm" showCurrency={false} />
        </span>
      </span>
    </button>
  )
}
