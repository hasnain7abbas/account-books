import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../app/context'
import { formatMonth, monthRange } from '../app/format'
import type { BookSummary } from '../ledger/ledger'
import { Amount } from '../components/ui'

export function PeriodSummary({ book }: { book: BookSummary }) {
  const { ledger, version } = useApp()
  const [mode, setMode] = useState<'month' | 'all'>('month')
  const [offset, setOffset] = useState(0)

  const range = useMemo(() => (mode === 'month' ? monthRange(offset) : null), [mode, offset])
  const s = useMemo(() => {
    void version
    return ledger.getPeriodSummary(book.id, range ? { from: range.from, to: range.to } : {})
  }, [ledger, book.id, range, version])

  const periodLabel = range ? formatMonth(range.start) : 'Whole book'

  return (
    <section className="summary card" aria-labelledby="summary-title">
      <div className="summary__head">
        <div className="seg" role="group" aria-label="Summary period">
          <button type="button" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>Month</button>
          <button type="button" aria-pressed={mode === 'all'} onClick={() => setMode('all')}>All time</button>
        </div>
        {mode === 'month' && (
          <div className="month-nav">
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => setOffset((o) => o - 1)} aria-label="Previous month">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => setOffset((o) => o + 1)} disabled={offset >= 0} aria-label="Next month">
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      <h2 id="summary-title" className="summary__title">{periodLabel}</h2>
      <p className="summary__scope">
        {range ? `Totals for ${periodLabel} only` : 'Totals for the entire book'}
        {s.count === 0 ? ' · no entries' : ` · ${s.count} ${s.count === 1 ? 'entry' : 'entries'}`}
      </p>
      <dl className="summary__grid">
        <div>
          <dt>Money in</dt>
          <dd><Amount minor={s.inMinor} currency={book.currencyCode} direction="IN" size="md" showCurrency={false} /></dd>
        </div>
        <div>
          <dt>Money out</dt>
          <dd><Amount minor={s.outMinor} currency={book.currencyCode} direction="OUT" size="md" showCurrency={false} /></dd>
        </div>
        <div>
          <dt>Net change</dt>
          <dd><Amount minor={s.netMinor} currency={book.currencyCode} size="md" showCurrency={false} /></dd>
        </div>
      </dl>
      <dl className="summary__balances">
        <div>
          <dt>Opening balance</dt>
          <dd><Amount minor={s.openingBalanceMinor} currency={book.currencyCode} size="sm" /></dd>
        </div>
        <div>
          <dt>Current balance</dt>
          <dd><Amount minor={s.currentBalanceMinor} currency={book.currencyCode} size="sm" /></dd>
        </div>
      </dl>
    </section>
  )
}
