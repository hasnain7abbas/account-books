import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Archive, ArchiveRestore, Download } from 'lucide-react'
import { errorMessage, useApp } from '../app/context'
import { formatDate, formatDateTime } from '../app/format'
import type { AuditEvent, BookSummary } from '../ledger/ledger'
import { exportBookCsv } from '../ledger/exporters'
import { CURRENCIES } from '../ledger/money'
import { ColorSwatches, Sheet, Spinner } from '../components/ui'
import { downloadFile, safeFileName } from './download'

export function BookSettingsSheet({ book, open, onClose }: { book: BookSummary; open: boolean; onClose: () => void }) {
  const { ledger, refresh, toast, version } = useApp()
  const [title, setTitle] = useState(book.title)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmArchive, setConfirmArchive] = useState(false)

  useEffect(() => {
    if (open) {
      setTitle(book.title)
      setError(null)
      setConfirmArchive(false)
    }
  }, [open, book.title])

  const events = useMemo(() => {
    void version
    return open ? ledger.listAuditEvents(book.id, 30) : []
  }, [ledger, book.id, open, version])

  const run = async (label: string, fn: () => Promise<unknown>, done?: string) => {
    if (busy) return
    setBusy(label)
    setError(null)
    try {
      await fn()
      refresh()
      if (done) toast(done)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const rename = (e: FormEvent) => {
    e.preventDefault()
    run('rename', () => ledger.renameBook(book.id, title), 'Book renamed')
  }

  const exportCsv = () => {
    const csv = exportBookCsv(ledger, book.id)
    downloadFile(`${safeFileName(book.title)}-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8')
    toast('CSV exported')
  }

  const locked = book.entryCount > 0

  return (
    <Sheet open={open} onClose={onClose} title="Book settings" description={`Created ${formatDate(book.createdAt)}`}>
      <div className="settings">
        <form className="field" onSubmit={rename}>
          <label className="field__label" htmlFor="settings-title">Book title</label>
          <div className="inline-form">
            <input id="settings-title" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            <button type="submit" className="btn btn--soft" disabled={busy !== null || title.trim() === book.title}>
              {busy === 'rename' && <Spinner />} Rename
            </button>
          </div>
          <p className="field__hint">Renaming keeps every entry attached and is recorded in the activity log.</p>
        </form>

        <ColorSwatches
          name="settings-color"
          value={book.color}
          onChange={(c) => run('color', () => ledger.setBookColor(book.id, c))}
        />

        <div className="field">
          <label className="field__label" htmlFor="settings-currency">Currency</label>
          <select
            id="settings-currency"
            className="input select"
            value={book.currencyCode}
            disabled={locked || busy !== null}
            onChange={(e) => run('currency', () => ledger.setBookCurrency(book.id, e.target.value), 'Currency updated')}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.code} — {c.name}</option>
            ))}
          </select>
          {locked && <p className="field__hint">Locked because entries have been recorded — changing it would make past amounts misleading.</p>}
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="settings__group">
          <button type="button" className="btn btn--ghost btn--block btn--start" onClick={exportCsv} disabled={book.entryCount === 0}>
            <Download size={18} aria-hidden /> Export history as CSV
          </button>

          {book.archivedAt ? (
            <button
              type="button"
              className="btn btn--ghost btn--block btn--start"
              onClick={() => run('restore', () => ledger.restoreBook(book.id), 'Book restored')}
            >
              <ArchiveRestore size={18} aria-hidden /> Restore book
            </button>
          ) : confirmArchive ? (
            <div className="confirm" role="alert">
              <p><strong>Archive “{book.title}”?</strong> It moves to Archived books with its full history. Nothing is deleted, and you can restore it any time.</p>
              <div className="confirm__actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmArchive(false)}>Cancel</button>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => run('archive', () => ledger.archiveBook(book.id), 'Book archived').then(onClose)}
                >
                  {busy === 'archive' && <Spinner />} Archive book
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn--ghost btn--block btn--start" onClick={() => setConfirmArchive(true)}>
              <Archive size={18} aria-hidden /> Archive book
            </button>
          )}
        </div>

        <section aria-labelledby="activity-title">
          <h3 id="activity-title" className="settings__subtitle">Activity log</h3>
          <ul className="activity">
            {events.map((e) => (
              <li key={e.id}>
                <span>{describeEvent(e)}</span>
                <time dateTime={e.createdAt}>{formatDateTime(e.createdAt)}</time>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  )
}

function describeEvent(e: AuditEvent): string {
  const d = e.eventData as Record<string, string | number | null>
  switch (e.eventType) {
    case 'BOOK_CREATED': return 'Book created'
    case 'BOOK_RENAMED': return `Renamed from “${d.from}” to “${d.to}”`
    case 'BOOK_ARCHIVED': return 'Book archived'
    case 'BOOK_RESTORED': return 'Book restored'
    case 'BOOK_SETTINGS_CHANGED': return d.field === 'currency' ? `Currency changed to ${d.to}` : 'Colour changed'
    case 'TRANSACTION_POSTED': return d.entryType === 'OPENING_BALANCE' ? `Opening balance recorded (#${d.seq})` : `Entry #${d.seq} recorded`
    case 'TRANSACTION_REVERSED':
      return d.replacementSeq
        ? `Entry #${d.originalSeq} corrected (reversal #${d.reversalSeq}, replacement #${d.replacementSeq})`
        : `Entry #${d.originalSeq} reversed (#${d.reversalSeq})`
    default: return e.eventType
  }
}
