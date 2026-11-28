import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Copy, Lock, Undo2 } from 'lucide-react'
import { errorMessage, useApp } from '../app/context'
import { formatDateTime, formatDateTimePrecise, fromLocalInput, shortRef, toLocalInput } from '../app/format'
import { entryPath, navigate } from '../app/router'
import type { Direction, EntryType, Transaction, TransactionDetail } from '../ledger/ledger'
import { formatMoney, formatSigned, minorToInput, parseAmount } from '../ledger/money'
import { Amount, AmountInput, DirectionPicker, Sheet, Spinner } from '../components/ui'
import { entryTitle } from './History'

const TYPE_LABEL: Record<EntryType, string> = {
  OPENING_BALANCE: 'Opening balance',
  NORMAL: 'Entry',
  REVERSAL: 'Reversal',
  ADJUSTMENT: 'Replacement (correction)',
}

export function TransactionSheet({ entryId, onClose }: { entryId: string | undefined; onClose: () => void }) {
  const { ledger, version } = useApp()
  const [mode, setMode] = useState<'detail' | 'correct'>('detail')

  useEffect(() => setMode('detail'), [entryId])

  const detail = useMemo(() => {
    void version
    return entryId ? ledger.getTransaction(entryId) : null
  }, [ledger, entryId, version])

  const open = !!entryId && !!detail
  const title = !detail ? '' : mode === 'correct' ? `Correct entry #${detail.transaction.seq}` : `Entry #${detail.transaction.seq}`

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      description={mode === 'correct' ? 'The original entry stays in your history.' : detail ? detail.book.title : undefined}
      size={mode === 'correct' ? 'lg' : 'md'}
    >
      {detail && mode === 'detail' && <Detail detail={detail} onCorrect={() => setMode('correct')} />}
      {detail && mode === 'correct' && <CorrectForm detail={detail} onCancel={() => setMode('detail')} />}
    </Sheet>
  )
}

function Detail({ detail, onCorrect }: { detail: TransactionDetail; onCorrect: () => void }) {
  const { toast } = useApp()
  const { transaction: t, book } = detail
  const cur = book.currencyCode
  const canCorrect = t.entryType !== 'REVERSAL' && !detail.reversedBy && !book.archivedAt

  const copy = async () => {
    const lines = [
      `${book.title} — entry #${t.seq} (ref ${shortRef(t.id)})`,
      `${t.direction === 'IN' ? 'Money In' : 'Money Out'}: ${formatMoney(t.amountMinor, cur)}`,
      t.description ? `Details: ${t.description}` : null,
      `Transaction date: ${formatDateTime(t.effectiveAt)}`,
      `Recorded on: ${formatDateTimePrecise(t.createdAt)}`,
      `Balance after: ${formatMoney(t.balanceAfterMinor, cur)}`,
      `Transaction ID: ${t.id}`,
    ].filter(Boolean)
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Details copied')
    } catch {
      toast('Couldn’t copy to the clipboard', 'error')
    }
  }

  const go = (x: Transaction) => navigate(entryPath(x.bookId, x.id), { replace: true })

  return (
    <div className="detail">
      <div className={`detail__hero detail__hero--${t.direction === 'IN' ? 'in' : 'out'}`}>
        <span className={`pill pill--${t.direction === 'IN' ? 'in' : 'out'}`}>{t.direction === 'IN' ? 'Money In' : 'Money Out'}</span>
        <Amount minor={t.amountMinor} currency={cur} direction={t.direction} size="xl" />
        <p className="detail__desc">{entryTitle(t)}</p>
      </div>

      <dl className="kv">
        <div><dt>Type</dt><dd>{TYPE_LABEL[t.entryType]}</dd></div>
        <div><dt>Transaction date</dt><dd>{formatDateTime(t.effectiveAt)}</dd></div>
        <div>
          <dt>Recorded on</dt>
          <dd>
            {formatDateTimePrecise(t.createdAt)}
            {Math.abs(Date.parse(t.createdAt) - Date.parse(t.effectiveAt)) > 5 * 60000 && <span className="kv__note">Backdated</span>}
          </dd>
        </div>
        <div><dt>Balance after</dt><dd><Amount minor={t.balanceAfterMinor} currency={cur} size="sm" /></dd></div>
        <div><dt>Reference</dt><dd className="mono">{shortRef(t.id)}</dd></div>
        {t.correctionReason && <div><dt>Correction reason</dt><dd>{t.correctionReason}</dd></div>}
      </dl>

      {(detail.reversedBy || detail.reverses || detail.corrects || detail.replacements.length > 0) && (
        <section className="links" aria-label="Linked entries">
          <h3 className="links__title">Linked entries</h3>
          {detail.reverses && <LinkedEntry label="Cancels" t={detail.reverses} currency={cur} onOpen={go} />}
          {detail.corrects && <LinkedEntry label="Corrects" t={detail.corrects} currency={cur} onOpen={go} />}
          {detail.reversedBy && <LinkedEntry label="Reversed by" t={detail.reversedBy} currency={cur} onOpen={go} />}
          {detail.replacements.map((r) => (
            <LinkedEntry key={r.id} label="Replaced by" t={r} currency={cur} onOpen={go} />
          ))}
        </section>
      )}

      {t.entryType === 'REVERSAL' && (
        <p className="info"><Lock size={16} aria-hidden /> Reversals are permanent. If something is still wrong, correct the replacement entry or record a new one.</p>
      )}
      {detail.reversedBy && (
        <p className="info"><Lock size={16} aria-hidden /> This entry has been reversed. It stays here so your history is complete; it no longer affects the balance.</p>
      )}
      {book.archivedAt && t.entryType !== 'REVERSAL' && !detail.reversedBy && (
        <p className="info"><Lock size={16} aria-hidden /> Restore this book to make corrections.</p>
      )}

      <div className="detail__actions">
        {canCorrect && (
          <button type="button" className="btn btn--primary" onClick={onCorrect}>
            <Undo2 size={18} aria-hidden /> Correct Entry
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={copy}>
          <Copy size={16} aria-hidden /> Copy Details
        </button>
      </div>
    </div>
  )
}

function LinkedEntry({ label, t, currency, onOpen }: { label: string; t: Transaction; currency: string; onOpen: (t: Transaction) => void }) {
  return (
    <button type="button" className="linked" onClick={() => onOpen(t)}>
      <span className="linked__label">{label}</span>
      <span className="linked__main">
        <span className="linked__title">#{t.seq} · {entryTitle(t)}</span>
        <span className="linked__meta">Recorded {formatDateTime(t.createdAt)}</span>
      </span>
      <Amount minor={t.amountMinor} currency={currency} direction={t.direction} size="sm" showCurrency={false} />
      <ArrowRight size={16} aria-hidden className="linked__arrow" />
    </button>
  )
}

function CorrectForm({ detail, onCancel }: { detail: TransactionDetail; onCancel: () => void }) {
  const { ledger, refresh, toast } = useApp()
  const { transaction: t, book } = detail
  const cur = book.currencyCode
  const [replace, setReplace] = useState(true)
  const [direction, setDirection] = useState<Direction>(t.direction)
  const [amount, setAmount] = useState(minorToInput(t.amountMinor))
  const [details, setDetails] = useState(t.entryType === 'OPENING_BALANCE' ? 'Opening balance' : (t.description ?? ''))
  const initialDate = toLocalInput(new Date(t.effectiveAt))
  const [date, setDate] = useState(initialDate)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = useRef(crypto.randomUUID())
  const amountRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    amountRef.current?.focus()
    amountRef.current?.select()
  }, [])

  const amountMinor = parseAmount(amount)
  const parsedDate = fromLocalInput(date)
  const replacementValid = !replace || (amountMinor !== null && amountMinor > 0 && parsedDate !== null)
  const unchanged =
    replace && amountMinor === t.amountMinor && direction === t.direction &&
    (details.trim() || null) === (t.entryType === 'OPENING_BALANCE' ? 'Opening balance' : t.description) &&
    date === initialDate

  const signed = (dir: Direction, m: number) => (dir === 'IN' ? m : -m)
  const beforeNet = signed(t.direction, t.amountMinor)
  const afterNet = replace && amountMinor ? signed(direction, amountMinor) : 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving || !replacementValid) return
    setSaving(true)
    setError(null)
    try {
      const { replacement } = await ledger.correctTransaction({
        transactionId: t.id,
        reason,
        replacement: replace
          ? { direction, amountMinor, description: details, effectiveAt: date === initialDate ? t.effectiveAt : parsedDate! }
          : null,
        idempotencyKey: key.current,
      })
      refresh()
      toast(replacement ? `Entry #${t.seq} corrected` : `Entry #${t.seq} reversed`)
      navigate(entryPath(book.id, replacement?.id ?? t.id), { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="correct form" onSubmit={submit} noValidate>
      <div className="explain">
        <Lock size={18} aria-hidden />
        <p>
          Nothing is erased. We’ll add a <strong>reversal</strong> that cancels entry #{t.seq} exactly, and — if you like — a{' '}
          <strong>replacement</strong> with the right values. All three stay linked in your statement.
        </p>
      </div>

      <ol className="steps">
        <li className="step">
          <span className="step__label">Original · stays unchanged</span>
          <span className="step__row">
            <span>#{t.seq} · {entryTitle(t)}</span>
            <Amount minor={t.amountMinor} currency={cur} direction={t.direction} size="sm" showCurrency={false} />
          </span>
        </li>
        <li className="step">
          <span className="step__label">Reversal · added automatically</span>
          <span className="step__row">
            <span>Reversal of entry #{t.seq}</span>
            <Amount minor={t.amountMinor} currency={cur} direction={t.direction === 'IN' ? 'OUT' : 'IN'} size="sm" showCurrency={false} />
          </span>
        </li>
        <li className="step step--edit">
          <label className="toggle">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            <span className="toggle__track" aria-hidden><span className="toggle__thumb" /></span>
            <span className="step__label">Add a replacement with the correct values</span>
          </label>

          {replace && (
            <div className="step__fields">
              <DirectionPicker name="correct-dir" value={direction} onChange={setDirection} legend="Replacement type" />
              <div className="field">
                <label className="field__label" htmlFor="correct-amount">Correct amount</label>
                <AmountInput id="correct-amount" inputRef={amountRef} currency={cur} value={amount} onChange={setAmount} size="md" />
                {(amountMinor === null || amountMinor <= 0) && <p className="field__error">Enter an amount greater than zero.</p>}
              </div>
              <div className="field">
                <label className="field__label" htmlFor="correct-details">Details <span className="field__optional">optional</span></label>
                <input id="correct-details" className="input" value={details} maxLength={200} onChange={(e) => setDetails(e.target.value)} />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="correct-date">Transaction date</label>
                <input id="correct-date" type="datetime-local" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                {parsedDate === null && <p className="field__error">Enter a valid date and time.</p>}
              </div>
            </div>
          )}
        </li>
      </ol>

      <div className="field">
        <label className="field__label" htmlFor="correct-reason">Reason <span className="field__optional">optional, recommended</span></label>
        <textarea
          id="correct-reason"
          className="input textarea"
          rows={2}
          maxLength={300}
          placeholder="e.g. Typed an extra zero"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      <div className="net">
        <span>Effect on balance</span>
        <span className="net__change">
          <span>{beforeNet === 0 ? '0' : formatSigned(Math.abs(beforeNet), beforeNet > 0 ? 'IN' : 'OUT', cur)}</span>
          <ArrowRight size={14} aria-label="becomes" />
          <strong>{afterNet === 0 ? `${cur} 0.00` : formatSigned(Math.abs(afterNet), afterNet > 0 ? 'IN' : 'OUT', cur)}</strong>
        </span>
      </div>

      {unchanged && <p className="field__hint field__hint--warn">The replacement is identical to the original — change something, or turn the replacement off to simply cancel the entry.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="form__actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Back</button>
        <button type="submit" className="btn btn--primary" disabled={saving || !replacementValid}>
          {saving && <Spinner />} {replace ? 'Confirm correction' : 'Reverse entry'}
        </button>
      </div>
    </form>
  )
}
