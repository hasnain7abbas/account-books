import type { ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { goBack } from '../app/router'
import { Link } from '../components/ui'

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" width="28" height="28" aria-hidden>
      <rect x="4" y="3" width="22" height="26" rx="4" className="logo__cover" />
      <rect x="4" y="3" width="5" height="26" rx="2" className="logo__spine" />
      <path d="M13 12h9M13 16.5h9M13 21h5" className="logo__lines" />
    </svg>
  )
}

export function AppHeader({ back, actions, title }: { back?: { to: string; label: string }; actions?: ReactNode; title?: ReactNode }) {
  return (
    <header className="topbar">
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="topbar__inner">
        {back ? (
          <button type="button" className="back-btn" onClick={() => goBack(back.to)}>
            <ChevronLeft size={20} aria-hidden /> {back.label}
          </button>
        ) : (
          <Link to="/" className="brand" aria-label="Account Books home">
            <Logo />
            <span className="brand__name">Account Books</span>
          </Link>
        )}
        {title && <div className="topbar__title">{title}</div>}
        <div className="topbar__actions">{actions}</div>
      </div>
    </header>
  )
}
