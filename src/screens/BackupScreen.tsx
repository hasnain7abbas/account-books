import { useMemo, useRef, useState } from 'react'
import { CircleAlert, Download, FileSpreadsheet, HardDrive, ShieldCheck, Upload } from 'lucide-react'
import { errorMessage, useApp } from '../app/context'
import { formatDateTime, relativeTime } from '../app/format'
import { createBackup, exportBookCsv, parseBackup, restoreBackup, type RestoreReport } from '../ledger/exporters'
import { Spinner } from '../components/ui'
import { AppHeader } from './AppHeader'
import { downloadFile, safeFileName } from './download'

export function BackupScreen() {
  const { ledger, version, refresh, toast } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<RestoreReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)

  const data = useMemo(() => {
    void version
    navigator.storage?.persisted?.().then(setPersisted).catch(() => undefined)
    return {
      books: [...ledger.listBooks(), ...ledger.listBooks({ archived: true })],
      lastBackup: ledger.getMeta('last_backup_at'),
      problems: ledger.checkIntegrity(),
    }
  }, [ledger, version])

  const backup = async () => {
    const file = createBackup(ledger)
    downloadFile(`account-books-backup-${file.exportedAt.slice(0, 10)}.json`, JSON.stringify(file, null, 1), 'application/json')
    try {
      await ledger.setMeta('last_backup_at', file.exportedAt)
      refresh()
    } catch {
      /* the download still happened */
    }
    toast('Backup downloaded — keep it somewhere safe')
  }

  const restore = async (f: File) => {
    setBusy(true)
    setError(null)
    setReport(null)
    try {
      const parsed = parseBackup(await f.text())
      const r = await restoreBackup(ledger, parsed)
      setReport(r)
      refresh()
      toast('Backup restored')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const askPersist = async () => {
    const ok = await navigator.storage?.persist?.()
    setPersisted(!!ok)
    toast(ok ? 'Storage protected from automatic clean-up' : 'The browser declined — keep regular backups', ok ? 'success' : 'info')
  }

  return (
    <>
      <AppHeader back={{ to: '/', label: 'My Books' }} />
      <main className="page page--narrow" id="main">
        <div className="page-head">
          <div>
            <p className="eyebrow">Your data</p>
            <h1 className="page-title">Backup &amp; export</h1>
          </div>
        </div>

        <section className="card prose">
          <h2 className="card__title"><HardDrive size={18} aria-hidden /> Where your books live</h2>
          <p>
            Everything is stored <strong>only on this device</strong>, inside this browser, in a SQLite database. Nothing is sent to a server
            or any third party. In-app, entries can’t be edited or deleted — but if this browser’s data is cleared or the device is lost,
            the books go with it. Keep a backup somewhere else.
          </p>
          <ul className="status-list">
            <li>
              <span>Last backup</span>
              <strong>{data.lastBackup ? `${relativeTime(data.lastBackup)} (${formatDateTime(data.lastBackup)})` : 'Never'}</strong>
            </li>
            <li>
              <span>Ledger check</span>
              <strong className={data.problems.length ? 'bad' : 'good'}>
                {data.problems.length ? `${data.problems.length} problem(s)` : 'All protections active'}
              </strong>
            </li>
            <li>
              <span>Storage protection</span>
              {persisted ? (
                <strong className="good">Protected</strong>
              ) : (
                <button type="button" className="link-btn" onClick={askPersist}>Ask browser to keep data</button>
              )}
            </li>
          </ul>
          {data.problems.length > 0 && (
            <ul className="problems">{data.problems.map((p) => <li key={p}><CircleAlert size={14} aria-hidden /> {p}</li>)}</ul>
          )}
        </section>

        <section className="card">
          <h2 className="card__title"><ShieldCheck size={18} aria-hidden /> Full backup</h2>
          <p className="card__text">
            A complete copy of every book, entry, correction link and activity record — enough to rebuild everything on another device.
          </p>
          <div className="card__actions">
            <button type="button" className="btn btn--primary" onClick={backup}>
              <Download size={18} aria-hidden /> Download backup
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()} disabled={busy}>
              {busy ? <Spinner /> : <Upload size={18} aria-hidden />} Restore from backup
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])}
            />
          </div>
          <p className="fine">
            Restoring adds what’s missing and never removes or changes anything already here. If the file conflicts with your records, nothing is changed.
          </p>
          {report && (
            <p className="success-box" role="status">
              Restored {report.booksAdded} book{report.booksAdded === 1 ? '' : 's'} and {report.transactionsAdded}{' '}
              entr{report.transactionsAdded === 1 ? 'y' : 'ies'}.{report.skippedExisting > 0 && ` ${report.skippedExisting} records were already here.`}
            </p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
        </section>

        <section className="card">
          <h2 className="card__title"><FileSpreadsheet size={18} aria-hidden /> CSV statements</h2>
          <p className="card__text">Readable spreadsheets for each book. Handy for sharing or printing — but use the full backup to restore.</p>
          {data.books.length === 0 ? (
            <p className="fine">No books yet.</p>
          ) : (
            <ul className="export-list">
              {data.books.map((b) => (
                <li key={b.id}>
                  <span>
                    {b.title}
                    {b.archivedAt && <span className="badge badge--muted">Archived</span>}
                    <span className="export-list__meta">{b.entryCount} entries · {b.currencyCode}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    disabled={b.entryCount === 0}
                    onClick={() => {
                      downloadFile(`${safeFileName(b.title)}-${new Date().toISOString().slice(0, 10)}.csv`, exportBookCsv(ledger, b.id), 'text/csv;charset=utf-8')
                      toast('CSV exported')
                    }}
                  >
                    <Download size={15} aria-hidden /> CSV
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  )
}
