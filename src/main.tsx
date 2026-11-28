import './app/install'
import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import '@fontsource-variable/inter'
import '@fontsource-variable/fraunces'
import './styles.css'
import App from './App'
import { AppProvider } from './app/context'
import { IndexedDbAdapter } from './db/idb'
import { Store } from './db/store'
import { Ledger } from './ledger/ledger'
import { Logo } from './screens/AppHeader'

const LOCK = 'account-books-ledger'
// The entry module owns the database lock and React root. If dev hot-reload
// ever re-runs it, reload the page instead of booting a second copy.
const booted = window as Window & { __accountBooksBooted?: boolean }
const alreadyBooted = !!booted.__accountBooksBooted
booted.__accountBooksBooted = true

const root: Root = alreadyBooted ? (null as unknown as Root) : createRoot(document.getElementById('root')!)

function Splash({ title, text, action }: { title: string; text?: string; action?: { label: string; onClick: () => void } }) {
  return (
    <main className="splash">
      <Logo />
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {action && (
        <button type="button" className="btn btn--primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </main>
  )
}

async function start() {
  root.render(<Splash title="Opening your books…" />)
  try {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl })
    const store = await Store.open(SQL, new IndexedDbAdapter())
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
      await (await import('./dev/demo')).seedDemo(store)
    }
    const ledger = new Ledger(store)
    root.render(
      <StrictMode>
        <AppProvider ledger={ledger}>
          <App />
        </AppProvider>
      </StrictMode>,
    )
  } catch (e) {
    console.error(e)
    root.render(
      <Splash
        title="Your books couldn’t be opened"
        text={e instanceof Error ? e.message : 'An unexpected error occurred.'}
        action={{ label: 'Try again', onClick: () => location.reload() }}
      />,
    )
  }
}

/**
 * Only one tab may hold the ledger at a time. Each tab keeps a full copy of
 * the database in memory, so two writers would overwrite each other's saves.
 */
function acquire(steal = false) {
  const hold = async (lock: Lock | null) => {
    if (!lock) {
      root.render(
        <Splash
          title="Account Books is open in another tab"
          text="To keep your records consistent, books can be edited in one tab at a time."
          action={{ label: 'Use this tab instead', onClick: () => acquire(true) }}
        />,
      )
      return
    }
    await start()
    return new Promise<void>(() => {}) // keep the lock while this tab is open
  }
  navigator.locks
    .request(LOCK, steal ? { steal: true } : { ifAvailable: true }, hold)
    .catch(() => {
      // Another tab took over.
      root.render(
        <Splash
          title="Opened in another tab"
          text="Your books are now open in a different tab. Nothing was lost."
          action={{ label: 'Use this tab instead', onClick: () => acquire(true) }}
        />,
      )
    })
}

if (alreadyBooted) location.reload()
else if ('locks' in navigator) acquire()
else start()
