import { useMemo, useState } from 'react'
import { Archive, BookOpen, CloudOff, Plus, ShieldCheck } from 'lucide-react'
import { useApp } from '../app/context'
import { relativeTime } from '../app/format'
import { bookPath, navigate } from '../app/router'
import type { BookSummary } from '../ledger/ledger'
import { Amount, Link } from '../components/ui'
import { CreateBookSheet } from './CreateBookSheet'
import { AppHeader } from './AppHeader'
import { InstallButton } from './InstallButton'

const BACKUP_REMINDER_DAYS = 14

export function HomeScreen() {
  const { ledger, version } = useApp()
  const [creating, setCreating] = useState(false)

  const { books, archivedCount, totals, lastBackup, hasEntries } = useMemo(() => {
    void version
    return {
      books: ledger.listBooks(),
      archivedCount: ledger.listBooks({ archived: true }).length,
      totals: ledger.combinedTotals(),
      lastBackup: ledger.getMeta('last_backup_at'),
      hasEntries: ledger.hasAnyTransactions(),
    }
  }, [ledger, version])

  const needsBackup =
    hasEntries && (!lastBackup || Date.now() - Date.parse(lastBackup) > BACKUP_REMINDER_DAYS * 86400000)

  return (
    <>
      <AppHeader actions={<InstallButton />} />
      <main className="page page--home" id="main">
        <div className="page-head">
          <div>
            <p className="eyebrow">{new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>
            <h1 className="page-title">My Books</h1>
          </div>
          {books.length > 0 && (
            <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> New Book
            </button>
          )}
        </div>

        {books.length > 1 && totals.length === 1 && (
          <section className="combined" aria-label="Combined total">
            <div>
              <p className="combined__label">Combined total · {totals[0].books} books</p>
              <p className="combined__note">The sum of your active books — not a separate account.</p>
            </div>
            <Amount minor={totals[0].balanceMinor} currency={totals[0].currencyCode} size="lg" />
          </section>
        )}

        {needsBackup && (
          <div className="notice">
            <CloudOff size={18} aria-hidden />
            <p>
              Your books are stored only on this device.{' '}
              {lastBackup ? `Last backup ${relativeTime(lastBackup)}.` : 'You haven’t made a backup yet.'}
            </p>
            <Link to="/backup" className="notice__action">Back up now</Link>
          </div>
        )}

        {books.length === 0 ? (
          <section className="empty">
            <div className="empty__art" aria-hidden>
              <BookOpen size={30} strokeWidth={1.5} />
            </div>
            <h2 className="empty__title">You haven’t created a book yet.</h2>
            <p className="empty__text">Create your first book to start recording money.</p>
            <button type="button" className="btn btn--primary btn--lg" onClick={() => setCreating(true)}>
              <Plus size={18} aria-hidden /> Create Book
            </button>
            <p className="empty__fine">
              <ShieldCheck size={14} aria-hidden /> Every entry is permanent — mistakes are corrected, never erased.
            </p>
          </section>
        ) : (
          <ul className="book-grid">
            {books.map((b) => (
              <li key={b.id}>
                <BookCard book={b} />
              </li>
            ))}
          </ul>
        )}

        <nav className="home-links" aria-label="More">
          <Link to="/archived" className="home-link">
            <Archive size={16} aria-hidden /> Archived books{archivedCount ? ` (${archivedCount})` : ''}
          </Link>
          <Link to="/backup" className="home-link">
            <ShieldCheck size={16} aria-hidden /> Backup &amp; export
          </Link>
        </nav>
      </main>

      <CreateBookSheet
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false)
          navigate(bookPath(id))
        }}
      />
    </>
  )
}

export function BookCard({ book, archived = false }: { book: BookSummary; archived?: boolean }) {
  return (
    <article className={`book-card${archived ? ' book-card--archived' : ''}`} data-color={book.color}>
      <span className="book-card__spine" aria-hidden />
      <div className="book-card__body">
        <h2 className="book-card__title">
          <Link to={bookPath(book.id)} className="book-card__link">
            {book.title}
          </Link>
        </h2>
        <Amount minor={book.balanceMinor} currency={book.currencyCode} size="lg" className="book-card__balance" />
        <div className="book-card__foot">
          <span className="book-card__meta">
            <span className="nowrap">
              {archived ? 'Archived' : 'Updated'} {relativeTime(archived && book.archivedAt ? book.archivedAt : book.lastActivityAt)}
            </span>
            <span className="dot" aria-hidden>·</span>
            <span className="nowrap">{book.entryCount} {book.entryCount === 1 ? 'entry' : 'entries'}</span>
          </span>
          {!archived && (
            <button
              type="button"
              className="btn btn--soft btn--sm book-card__add"
              onClick={() => navigate(`${bookPath(book.id)}?add`)}
              aria-label={`Add entry to ${book.title}`}
            >
              <Plus size={16} aria-hidden /> Add Entry
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
