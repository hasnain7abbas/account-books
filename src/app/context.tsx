import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import type { Ledger } from '../ledger/ledger'

interface Toast {
  id: number
  message: string
  kind: 'success' | 'error' | 'info'
}

interface AppContextValue {
  ledger: Ledger
  /** Bumped after every successful write so views re-query the ledger. */
  version: number
  refresh: () => void
  toast: (message: string, kind?: Toast['kind']) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ ledger, children }: { ledger: Ledger; children: ReactNode }) {
  const [version, setVersion] = useState(0)
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  const toast = useCallback((message: string, kind: Toast['kind'] = 'success') => {
    const id = nextId.current++
    setToasts([{ id, message, kind }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3200)
  }, [])

  const value = useMemo(() => ({ ledger, version, refresh, toast }), [ledger, version, refresh, toast])

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`}>
            {t.kind === 'error' ? <CircleAlert size={18} aria-hidden /> : <Check size={18} aria-hidden />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  )
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.'
}
