import { useMemo } from 'react'
import { Archive } from 'lucide-react'
import { useApp } from '../app/context'
import { AppHeader } from './AppHeader'
import { BookCard } from './HomeScreen'

export function ArchivedScreen() {
  const { ledger, version } = useApp()
  const books = useMemo(() => {
    void version
    return ledger.listBooks({ archived: true })
  }, [ledger, version])

  return (
    <>
      <AppHeader back={{ to: '/', label: 'My Books' }} />
      <main className="page" id="main">
        <div className="page-head">
          <div>
            <p className="eyebrow">Kept forever</p>
            <h1 className="page-title">Archived Books</h1>
          </div>
        </div>
        <p className="page-intro">Archived books keep their complete history. Open one to view it or restore it.</p>
        {books.length === 0 ? (
          <section className="empty empty--small">
            <div className="empty__art" aria-hidden><Archive size={26} strokeWidth={1.5} /></div>
            <h2 className="empty__title">No archived books</h2>
            <p className="empty__text">When you archive a book from its settings, it will appear here.</p>
          </section>
        ) : (
          <ul className="book-grid">
            {books.map((b) => (
              <li key={b.id}><BookCard book={b} archived /></li>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
