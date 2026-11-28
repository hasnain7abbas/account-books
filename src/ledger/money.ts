/**
 * Money helpers. All amounts are integers in the smallest currency unit
 * ("minor units": paisa for PKR, cents for USD). No floating-point maths is
 * ever used to compute, parse or format an amount — parsing and formatting
 * work on the decimal string directly.
 */

/** Largest whole-unit amount accepted (13 digits ≈ 9.99 trillion). */
export const MAX_WHOLE_DIGITS = 13
export const MINOR_DIGITS = 2

/**
 * Parse a user-typed amount ("5,000", "5000.5", " 1,234.56 ") into minor
 * units. Returns null for anything malformed: letters, signs, more than two
 * decimals, empty input. Zero parses to 0 so callers can decide how to
 * report it.
 */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[,\s]/g, '')
  if (s === '' || s === '.') return null
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s)
  if (!m) return null
  const whole = (m[1] ?? '').replace(/^0+(?=\d)/, '')
  const frac = ((m[2] ?? '') + '00').slice(0, MINOR_DIGITS)
  if (whole.length > MAX_WHOLE_DIGITS) return null
  const minor = Number((whole || '0') + frac)
  return Number.isSafeInteger(minor) ? minor : null
}

/** True for a positive, safe integer amount in minor units. */
export function isValidAmountMinor(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 && String(n).length <= MAX_WHOLE_DIGITS + MINOR_DIGITS
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** 500050 → "5,000.50" (absolute value; sign handled by callers). */
export function formatMinor(minor: number): string {
  const s = String(Math.abs(minor)).padStart(MINOR_DIGITS + 1, '0')
  const whole = s.slice(0, -MINOR_DIGITS)
  const frac = s.slice(-MINOR_DIGITS)
  return `${groupThousands(whole)}.${frac}`
}

/** Split for typographic display: { sign, whole: "5,000", frac: "50" }. */
export function splitMinor(minor: number): { negative: boolean; whole: string; frac: string } {
  const [whole, frac] = formatMinor(minor).split('.')
  return { negative: minor < 0, whole, frac }
}

/** "PKR 5,000.00", or "−PKR 5,000.00" for negatives. */
export function formatMoney(minor: number, currency: string): string {
  return `${minor < 0 ? '−' : ''}${currency} ${formatMinor(minor)}`
}

/** "+ PKR 5,000.00" / "− PKR 5,000.00" for a directional amount. */
export function formatSigned(minor: number, direction: 'IN' | 'OUT', currency: string): string {
  return `${direction === 'IN' ? '+' : '−'} ${currency} ${formatMinor(minor)}`
}

/** Plain decimal string for exports: 500050 → "5000.50", -500 → "-5.00". */
export function minorToDecimalString(minor: number): string {
  const s = String(Math.abs(minor)).padStart(MINOR_DIGITS + 1, '0')
  return `${minor < 0 ? '-' : ''}${s.slice(0, -MINOR_DIGITS)}.${s.slice(-MINOR_DIGITS)}`
}

/** Minor units → editable input text ("5,000" or "5,000.50"). */
export function minorToInput(minor: number): string {
  const { whole, frac } = splitMinor(minor)
  return frac === '00' ? whole : `${whole}.${frac}`
}

/**
 * Re-format text while the user types: keeps digits and a single dot,
 * groups thousands, and limits decimals to two.
 */
export function formatAmountTyping(raw: string): string {
  let s = raw.replace(/[^\d.]/g, '')
  const dot = s.indexOf('.')
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '')
  let whole = dot >= 0 ? s.slice(0, dot) : s
  const frac = dot >= 0 ? s.slice(dot + 1, dot + 1 + MINOR_DIGITS) : undefined
  whole = whole.replace(/^0+(?=\d)/, '').slice(0, MAX_WHOLE_DIGITS)
  const grouped = groupThousands(whole)
  return frac !== undefined ? `${grouped || '0'}.${frac}` : grouped
}

export const CURRENCIES: { code: string; name: string }[] = [
  { code: 'PKR', name: 'Pakistani Rupee' },
  { code: 'USD', name: 'US Dollar' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'British Pound' },
  { code: 'AED', name: 'UAE Dirham' },
  { code: 'SAR', name: 'Saudi Riyal' },
  { code: 'INR', name: 'Indian Rupee' },
]
