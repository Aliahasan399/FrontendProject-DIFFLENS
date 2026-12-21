import { useEffect } from 'react'

export interface Shortcut {
  keys: string
  label: string
  run: () => void
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

/**
 * Registers global shortcuts. Keys use the form "mod+k", "escape", "?" etc.
 * Shortcuts are ignored while typing in form fields.
 */
export function useShortcuts(shortcuts: Shortcut[], enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const handler = (event: KeyboardEvent) => {
      for (const sc of shortcuts) {
        const parts = sc.keys.toLowerCase().split('+')
        const key = parts[parts.length - 1]
        const needsMod = parts.includes('mod')
        const needsShift = parts.includes('shift')
        const mod = event.metaKey || event.ctrlKey
        const pressedKey = event.key.toLowerCase()
        if (needsMod !== mod) continue
        if (needsShift && !event.shiftKey) continue
        if (!parts.includes('shift') && event.shiftKey && key !== '?') continue
        if (pressedKey !== key) continue
        if (!needsMod && !['escape', '?'].includes(key) && isTypingTarget(event.target)) continue
        event.preventDefault()
        sc.run()
        return
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [shortcuts, enabled])
}
