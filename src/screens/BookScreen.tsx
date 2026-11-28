import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Settings2 } from 'lucide-react'
import { errorMessage, useApp } from '../app/context'
import { formatDate } from '../app/format'
import { bookPath, goBack } from '../app/router'
import { Amount, Link } from '../components/ui'
import { AppHeader } from './AppHeader'
import { BookSettingsSheet } from './BookSettingsSheet'
import { EntryForm } from './EntryForm'
import { History } from './History'
import { PeriodSummary } from './PeriodSummary'
import { TransactionSheet } from './TransactionSheet'

export function BookScreen({ bookId, entryId, focusEntry }: { bookId: string; entryId?: string; focusEntry?: boolean }) {
  const { ledger, version, refresh, toast } = useApp()
  const [settingsOpen, setSettingsOpen] = useState(false)

  const book = useMemo(() => {
    void version
    return ledger.getBook(bookId)
  }, [ledger, bookId, version])

  if (!book) {
    return (
      <>
        <AppHeader back={{ to: '/', label: 'My Books' }} />
        <main className="page" id="main">
          <div className="empty">
            <h1 className="empty__title">Book not found</h1>
            <p className="empty__text">It may be on another device. Restore a backup to bring it here.</p>
            <Link to="/" className="btn btn--primary">Go to My Books</Link>
          </div>
        </main>
      </>
    )
  }

  const archived = !!book.archivedAt
  const restore = async () => {
    try {
      await ledger.restoreBook(book.id)
      refresh()
      toast('Book restored')
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <div className="book-screen" data-color={book.color}>
      <AppHeader
        back={archived ? { to: '/archived', label: 'Archived' } : { to: '/', label: 'My Books' }}
        actions={
          <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="Book settings">
            <Settings2 size={20} />
          </button>
        }
      />
      <main className="page page--book" id="main">
        <div className="book-layout">
          <div className="book-layout__primary">
            <section className="hero" aria-labelledby="book-title">
              <h1 id="book-title" className="hero__title">
                <span className="hero__spine" aria-hidden />
                {book.title}
              </h1>
              <p className="hero__label">Current balance</p>
              <Amount minor={book.balanceMinor} currency={book.currencyCode} size="xl" className="hero__balance" />
              <p className="hero__meta">
                {book.entryCount} {book.entryCount === 1 ? 'entry' : 'entries'} · since {formatDate(book.createdAt)}
              </p>
            </section>

            {archived ? (
              <div className="archived-banner">
                <Archive size={18} aria-hidden />
                <div>
                  <p><strong>This book is archived.</strong> Its full history is kept. Restore it to add entries.</p>
                </div>
                <button type="button" className="btn btn--soft btn--sm" onClick={restore}>
                  <ArchiveRestore size={16} aria-hidden /> Restore
                </button>
              </div>
            ) : (
              <EntryForm key={book.id} book={book} autoFocus={focusEntry} />
            )}
          </div>

          <div className="book-layout__history">
            <PeriodSummary book={book} />
            <History book={book} />
          </div>
        </div>
      </main>

      <TransactionSheet entryId={entryId} onClose={() => goBack(bookPath(book.id))} />
      <BookSettingsSheet book={book} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}
