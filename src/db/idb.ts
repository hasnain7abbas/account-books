import type { PersistenceAdapter } from './store'

const DB_NAME = 'account-books'
const STORE = 'files'
const KEY = 'ledger.sqlite'

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('Storage is blocked by another tab.'))
  })
}

/** Stores the SQLite database file in this browser's IndexedDB. */
export class IndexedDbAdapter implements PersistenceAdapter {
  private dbp: Promise<IDBDatabase> | null = null

  private idb() {
    return (this.dbp ??= openIdb())
  }

  async load(): Promise<Uint8Array | null> {
    const db = await this.idb()
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
      req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result as ArrayBuffer) : null)
      req.onerror = () => reject(req.error)
    })
  }

  async save(bytes: Uint8Array): Promise<void> {
    const db = await this.idb()
    const copy = bytes.slice().buffer
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite', { durability: 'strict' })
      tx.objectStore(STORE).put(copy, KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error ?? new Error('Storage write was aborted.'))
    })
  }
}
