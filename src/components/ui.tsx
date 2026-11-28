import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type AnchorHTMLAttributes,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react'
import { navigate } from '../app/router'
import { formatAmountTyping, formatMoney, splitMinor } from '../ledger/money'
import type { Direction } from '../ledger/ledger'

// ── Amount display ─────────────────────────────────────────────────────────

export function Amount({
  minor,
  currency,
  size = 'md',
  direction,
  showCurrency = true,
  className = '',
}: {
  minor: number
  currency: string
  size?: 'xl' | 'lg' | 'md' | 'sm'
  /** When given, shows +/− and colours by direction; minor should be positive. */
  direction?: Direction
  showCurrency?: boolean
  className?: string
}) {
  const { negative, whole, frac } = splitMinor(minor)
  const sign = direction ? (direction === 'IN' ? '+' : '−') : negative ? '−' : ''
  const label = direction
    ? `${direction === 'IN' ? 'Money in' : 'Money out'} ${formatMoney(Math.abs(minor), currency)}`
    : formatMoney(minor, currency)
  const tone = direction ? (direction === 'IN' ? 'amt--in' : 'amt--out') : negative ? 'amt--neg' : ''
  return (
    <span className={`amt amt--${size} ${tone} ${className}`} aria-label={label} role="text">
      {sign && <span className="amt__sign" aria-hidden>{sign}</span>}
      {showCurrency && <span className="amt__cur" aria-hidden>{currency}</span>}
      <span className="amt__whole" aria-hidden>{whole}</span>
      <span className="amt__frac" aria-hidden>.{frac}</span>
    </span>
  )
}

export function DirectionIcon({ direction, size = 18 }: { direction: Direction; size?: number }) {
  return (
    <span className={`dir-icon dir-icon--${direction === 'IN' ? 'in' : 'out'}`} aria-hidden>
      {direction === 'IN' ? <ArrowDownLeft size={size} strokeWidth={2.25} /> : <ArrowUpRight size={size} strokeWidth={2.25} />}
    </span>
  )
}

// ── Links ──────────────────────────────────────────────────────────────────

export function Link({ to, children, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    rest.onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(to)
  }
  return (
    <a href={`#${to}`} {...rest} onClick={onClick}>
      {children}
    </a>
  )
}

// ── Sheet (modal dialog; bottom sheet on phones) ───────────────────────────

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // React's autoFocus runs before the dialog opens, so focus explicitly.
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && d.open) d.close()
  }, [open])

  useEffect(() => {
    const d = ref.current
    return () => {
      if (d?.open) d.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className={`sheet sheet--${size}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      {open && (
        <div className="sheet__panel">
          <div className="sheet__grip" aria-hidden />
          <header className="sheet__head">
            <div>
              <h2 id={titleId} className="sheet__title">{title}</h2>
              {description && <p className="sheet__desc">{description}</p>}
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </header>
          <div className="sheet__body">{children}</div>
          {footer && <footer className="sheet__foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

// ── Amount input with as-you-type grouping ─────────────────────────────────

export function AmountInput({
  value,
  onChange,
  currency,
  size = 'lg',
  inputRef,
  ...rest
}: {
  value: string
  onChange: (v: string) => void
  currency: string
  size?: 'lg' | 'md'
  inputRef?: Ref<HTMLInputElement>
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size'>) {
  const local = useRef<HTMLInputElement | null>(null)
  const caret = useRef<number | null>(null)

  useLayoutEffect(() => {
    const el = local.current
    if (el && caret.current !== null && document.activeElement === el) {
      // Restore the caret after re-grouping: place it after the same number
      // of significant characters (digits and the dot) as before.
      let count = caret.current
      let pos = 0
      while (pos < value.length && count > 0) {
        if (/[\d.]/.test(value[pos])) count--
        pos++
      }
      el.setSelectionRange(pos, pos)
      caret.current = null
    }
  }, [value])

  return (
    <div className={`amount-input amount-input--${size}`}>
      <span className="amount-input__cur" aria-hidden>{currency}</span>
      <input
        {...rest}
        ref={(el) => {
          local.current = el
          if (typeof inputRef === 'function') inputRef(el)
          else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el
        }}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        placeholder="0"
        value={value}
        onChange={(e) => {
          const raw = e.target.value
          const pos = e.target.selectionStart ?? raw.length
          caret.current = raw.slice(0, pos).replace(/[^\d.]/g, '').length
          onChange(formatAmountTyping(raw))
        }}
      />
    </div>
  )
}

// ── Money In / Money Out choice ────────────────────────────────────────────

export function DirectionPicker({
  value,
  onChange,
  name,
  legend = 'Type of entry',
}: {
  value: Direction | null
  onChange: (d: Direction) => void
  name: string
  legend?: string
}) {
  return (
    <fieldset className="dir-picker">
      <legend className="sr-only">{legend}</legend>
      {(['IN', 'OUT'] as const).map((d) => (
        <label key={d} className={`dir-option dir-option--${d === 'IN' ? 'in' : 'out'}`}>
          <input type="radio" name={name} value={d} checked={value === d} onChange={() => onChange(d)} aria-label={d === 'IN' ? 'Money In' : 'Money Out'} />
          <span className="dir-option__face">
            <DirectionIcon direction={d} size={18} />
            <span className="dir-option__text">
              <span className="dir-option__label">{d === 'IN' ? 'Money In' : 'Money Out'}</span>
              <span className="dir-option__hint">{d === 'IN' ? 'Adds to balance' : 'Takes from balance'}</span>
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

// ── Book colours ───────────────────────────────────────────────────────────

export const BOOK_COLORS: { id: string; label: string }[] = [
  { id: 'forest', label: 'Forest' },
  { id: 'ink', label: 'Ink blue' },
  { id: 'clay', label: 'Clay' },
  { id: 'plum', label: 'Plum' },
  { id: 'ochre', label: 'Ochre' },
  { id: 'teal', label: 'Teal' },
  { id: 'slate', label: 'Slate' },
  { id: 'rose', label: 'Rose' },
]

export function ColorSwatches({ value, onChange, name }: { value: string; onChange: (c: string) => void; name: string }) {
  return (
    <fieldset className="swatches">
      <legend className="field__label">Colour</legend>
      <div className="swatches__row">
        {BOOK_COLORS.map((c) => (
          <label key={c.id} className="swatch" data-color={c.id} title={c.label}>
            <input type="radio" name={name} value={c.id} checked={value === c.id} onChange={() => onChange(c.id)} aria-label={c.label} />
            <span className="swatch__dot" aria-hidden />
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Spinner() {
  return <span className="spinner" aria-hidden />
}
