import { useSyncExternalStore } from 'react'

/**
 * Install support. Chromium browsers (Chrome, Edge, Samsung Internet) fire
 * `beforeinstallprompt`, which lets us show their native install dialog from
 * our own button. Safari and Firefox don't, so for them we show short
 * instructions instead. Imported from main.tsx before anything else so the
 * event is never missed.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type InstallPlatform = 'ios' | 'android' | 'desktop'

let deferred: BeforeInstallPromptEvent | null = null
let justInstalled = false
let version = 0
const listeners = new Set<() => void>()
const emit = () => {
  version++
  listeners.forEach((l) => l())
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // keep the mini-infobar away; our button offers it instead
  deferred = e as BeforeInstallPromptEvent
  emit()
})
window.addEventListener('appinstalled', () => {
  deferred = null
  justInstalled = true
  emit()
})
const standaloneQuery = window.matchMedia('(display-mode: standalone)')
standaloneQuery.addEventListener?.('change', emit)

export function isStandalone(): boolean {
  return standaloneQuery.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function detectPlatform(): InstallPlatform {
  const ua = navigator.userAgent
  const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

/** iOS can only install from Safari; other iOS browsers can't add web apps reliably. */
export function isIosSafari(): boolean {
  const ua = navigator.userAgent
  return detectPlatform() === 'ios' && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)
}

export interface InstallState {
  /** Running as an installed app (or just installed). Hide the button. */
  installed: boolean
  /** The browser's native install dialog is available. */
  canPrompt: boolean
  platform: InstallPlatform
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function useInstall(): InstallState {
  useSyncExternalStore(subscribe, () => version)
  return { installed: justInstalled || isStandalone(), canPrompt: !!deferred, platform: detectPlatform() }
}

/** Show the native install dialog. Resolves to the user's choice, or null if unavailable. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | null> {
  const event = deferred
  if (!event) return null
  await event.prompt()
  const { outcome } = await event.userChoice
  deferred = null // the event can only be used once
  emit()
  return outcome
}
