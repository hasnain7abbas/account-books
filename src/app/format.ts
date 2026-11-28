/** Date/time display helpers. Storage is always UTC ISO; display is local. */

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
const weekdayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long' })
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' })
const secFmt = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })

export const formatDate = (iso: string) => dateFmt.format(new Date(iso))
export const formatTime = (iso: string) => timeFmt.format(new Date(iso))
export const formatDateTime = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`
export const formatDateTimePrecise = (iso: string) => `${formatDate(iso)}, ${secFmt.format(new Date(iso))}`
export const formatMonth = (d: Date) => monthFmt.format(d)

const pad = (n: number) => String(n).padStart(2, '0')

export function localDayKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function localMonthKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function dayLabel(iso: string, now = new Date()): string {
  const key = localDayKey(iso)
  const today = localDayKey(now.toISOString())
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  const yesterday = localDayKey(y.toISOString())
  const date = formatDate(iso)
  if (key === today) return `Today — ${date}`
  if (key === yesterday) return `Yesterday — ${date}`
  return `${weekdayFmt.format(new Date(iso))} — ${date}`
}

export function relativeTime(iso: string, now = new Date()): string {
  const diff = now.getTime() - new Date(iso).getTime()
  const min = Math.round(diff / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const hours = Math.round(min / 60)
  if (hours < 24 && localDayKey(iso) === localDayKey(now.toISOString())) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  if (localDayKey(iso) === localDayKey(y.toISOString())) return 'yesterday'
  const days = Math.round(diff / 86400000)
  if (days < 7) return `${Math.max(days, 2)} days ago`
  return `on ${formatDate(iso)}`
}

/** Date → value for <input type="datetime-local"> (local time, minutes). */
export function toLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Parse a datetime-local value; returns null for malformed or impossible dates. */
export function fromLocalInput(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number)
  const date = new Date(y, mo - 1, d, h, mi)
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null
  if (y < 1900 || y > 2200) return null
  return date
}

/** Local calendar date "YYYY-MM-DD" → ISO of local midnight. */
export function localDateToIso(v: string, endExclusive = false): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return undefined
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (endExclusive ? 1 : 0))
  return Number.isFinite(d.getTime()) ? d.toISOString() : undefined
}

/** Local month containing `ref`, shifted by `offset` months. */
export function monthRange(offset: number, ref = new Date()): { from: string; to: string; start: Date } {
  const start = new Date(ref.getFullYear(), ref.getMonth() + offset, 1)
  const end = new Date(ref.getFullYear(), ref.getMonth() + offset + 1, 1)
  return { from: start.toISOString(), to: end.toISOString(), start }
}

export function shortRef(id: string): string {
  return id.replace(/-/g, '').slice(0, 8).toUpperCase()
}
