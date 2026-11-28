import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CalendarClock, CircleAlert, RotateCcw } from 'lucide-react'
import { errorMessage, useApp } from '../app/context'
import { formatTime, fromLocalInput, toLocalInput } from '../app/format'
import type { BookSummary, Direction } from '../ledger/ledger'
import { formatMoney, parseAmount } from '../ledger/money'
import { AmountInput, DirectionPicker, Spinner } from '../components/ui'

function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(t)
  }, [intervalMs])
  return now
}

export function EntryForm({ book, autoFocus }: { book: BookSummary; autoFocus?: boolean }) {
  const { ledger, refresh, toast } = useApp()
  const [direction, setDirection] = useState<Direction | null>(null)
  const [amount, setAmount] = useState('')
  const [details, setDetails] = useState('')
  const [customDate, setCustomDate] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  // One key per intended entry: a double tap or retry re-sends the same key.
  const [idemKey, setIdemKey] = useState(() => crypto.randomUUID())
  const inFlight = useRef(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const now = useNow()

  useEffect(() => {
    if (autoFocus) amountRef.current?.focus()
  }, [autoFocus])

  const amountMinor = parseAmount(amount)
  const amountValid = amountMinor !== null && amountMinor > 0
  const date = customDate === null ? now : fromLocalInput(customDate)
  const dateValid = date !== null
  const canSave = amountValid && direction !== null && dateValid && !saving
  const isFuture = date !== null && customDate !== null && date.getTime() > Date.now() + 60000

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!canSave || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const { duplicate } = await ledger.postTransaction({
        bookId: book.id,
        direction,
        amountMinor,
        description: details,
        effectiveAt: customDate === null ? new Date() : date!,
        idempotencyKey: idemKey,
      })
      setAmount('')
      setDetails('')
      setTouched(false)
      setIdemKey(crypto.randomUUID())
      refresh()
      if (!duplicate) {
        const balance = ledger.getBalance(book.id)
        toast(`${direction === 'IN' ? 'Money in' : 'Money out'} saved · Balance ${formatMoney(balance, book.currencyCode)}`)
      }
      amountRef.current?.focus()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <form className="entry card" onSubmit={submit} noValidate aria-label="New entry">
      <DirectionPicker name={`dir-${book.id}`} value={direction} onChange={(d) => { setDirection(d); setError(null) }} />

      <div className="field">
        <label className="field__label" htmlFor="entry-amount">Amount</label>
        <AmountInput
          id="entry-amount"
          inputRef={amountRef}
          currency={book.currencyCode}
          value={amount}
          onChange={(v) => { setAmount(v); setError(null) }}
          aria-invalid={touched && !amountValid}
          aria-describedby={touched && !amountValid ? 'entry-amount-err' : undefined}
        />
        {touched && !amountValid && (
          <p className="field__error" id="entry-amount-err">Enter an amount greater than zero.</p>
        )}
      </div>

      <div className="field">
        <label className="field__label" htmlFor="entry-details">
          Details <span className="field__optional">optional</span>
        </label>
        <input
          id="entry-details"
          className="input"
          value={details}
          maxLength={200}
          placeholder={direction === 'IN' ? 'e.g. Received from sister' : 'e.g. Groceries'}
          onChange={(e) => setDetails(e.target.value)}
          autoComplete="off"
        />
      </div>

      <div className="entry__date">
        {customDate === null ? (
          <>
            <span className="entry__date-text">
              <CalendarClock size={16} aria-hidden />
              <span>
                <span className="sr-only">Date and time: </span>Now · Today, {formatTime(now.toISOString())}
              </span>
            </span>
            <button type="button" className="link-btn" onClick={() => setCustomDate(toLocalInput(new Date()))}>
              Change date
            </button>
          </>
        ) : (
          <div className="entry__date-edit">
            <label className="field__label" htmlFor="entry-date">Date and time</label>
            <div className="entry__date-row">
              <input
                id="entry-date"
                type="datetime-local"
                className="input"
                value={customDate}
                min="1900-01-01T00:00"
                max="2200-12-31T23:59"
                onChange={(e) => setCustomDate(e.target.value)}
                aria-invalid={!dateValid}
              />
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCustomDate(null)}>
                <RotateCcw size={14} aria-hidden /> Use now
              </button>
            </div>
            {!dateValid && <p className="field__error">Enter a valid date and time.</p>}
            {isFuture && <p className="field__hint field__hint--warn">This date is in the future.</p>}
          </div>
        )}
      </div>

      {error && (
        <p className="form-error" role="alert">
          <CircleAlert size={16} aria-hidden /> {error}
        </p>
      )}

      <button
        type="submit"
        className={`btn btn--primary btn--block btn--lg save-btn${direction ? ` save-btn--${direction === 'IN' ? 'in' : 'out'}` : ''}`}
        disabled={!canSave}
        aria-disabled={!canSave}
      >
        {saving ? <><Spinner /> Saving…</> : direction === null ? 'Choose Money In or Money Out' : 'Save Entry'}
      </button>
    </form>
  )
}
