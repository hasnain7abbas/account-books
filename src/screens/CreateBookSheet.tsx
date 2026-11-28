import { useEffect, useState, type FormEvent } from 'react'
import { useApp, errorMessage } from '../app/context'
import { CURRENCIES, parseAmount } from '../ledger/money'
import { normalizeTitle } from '../ledger/ledger'
import { AmountInput, ColorSwatches, Sheet, Spinner } from '../components/ui'

export function CreateBookSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { ledger, refresh, toast } = useApp()
  const [title, setTitle] = useState('')
  const [opening, setOpening] = useState('')
  const [currency, setCurrency] = useState('PKR')
  const [color, setColor] = useState('forest')
  const [error, setError] = useState<string | null>(null)
  const [confirmDuplicate, setConfirmDuplicate] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setTitle('')
      setOpening('')
      setCurrency('PKR')
      setColor(['forest', 'ink', 'clay', 'plum', 'ochre', 'teal'][ledger.listBooks().length % 6])
      setError(null)
      setConfirmDuplicate(false)
    }
  }, [open, ledger])

  const openingMinor = opening.trim() === '' ? 0 : parseAmount(opening)
  const duplicate = normalizeTitle(title) ? ledger.findBooksByTitle(title).length > 0 : false

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!normalizeTitle(title)) return setError('Please enter a title.')
    if (openingMinor === null) return setError('Enter a valid starting balance, like 50,000 or 1,250.50.')
    if (duplicate && !confirmDuplicate) {
      setConfirmDuplicate(true)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const book = await ledger.createBook({ title, openingBalanceMinor: openingMinor, currencyCode: currency, color })
      refresh()
      toast(`“${book.title}” created`)
      navigator.storage?.persist?.().catch(() => undefined)
      onCreated(book.id)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New book"
      description="Each book keeps its own balance and history."
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="create-book" className="btn btn--primary" disabled={saving}>
            {saving && <Spinner />} {confirmDuplicate && duplicate ? 'Create anyway' : 'Create Book'}
          </button>
        </>
      }
    >
      <form id="create-book" className="form" onSubmit={submit} noValidate>
        <div className="field">
          <label className="field__label" htmlFor="book-title">Book title</label>
          <input
            id="book-title"
            className="input"
            value={title}
            maxLength={80}
            placeholder="e.g. Personal Expenses"
            data-autofocus
            onChange={(e) => {
              setTitle(e.target.value)
              setConfirmDuplicate(false)
              setError(null)
            }}
            aria-invalid={!!error && !normalizeTitle(title)}
          />
          {duplicate && (
            <p className={`field__hint${confirmDuplicate ? ' field__hint--warn' : ''}`} role={confirmDuplicate ? 'alert' : undefined}>
              {confirmDuplicate
                ? 'You already have a book with this name. Press “Create anyway” to add another.'
                : 'You already have a book with this name.'}
            </p>
          )}
        </div>

        <div className="field">
          <label className="field__label" htmlFor="book-opening">
            Starting balance <span className="field__optional">optional</span>
          </label>
          <AmountInput id="book-opening" currency={currency} value={opening} onChange={setOpening} size="md" />
          <p className="field__hint">Recorded as a permanent opening-balance entry.</p>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="book-currency">Currency</label>
          <select id="book-currency" className="input select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
            ))}
          </select>
        </div>

        <ColorSwatches name="create-color" value={color} onChange={setColor} />

        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Sheet>
  )
}
