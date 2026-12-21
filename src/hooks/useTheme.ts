import { useEffect } from 'react'
import { useSettingsStore } from '../state/settings'

/** Applies the theme + motion preference to <html> and follows the OS. */
export function useTheme() {
  const theme = useSettingsStore((s) => s.settings.theme)
  const motion = useSettingsStore((s) => s.settings.motion)

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      const resolved = theme === 'system' ? (mql.matches ? 'light' : 'dark') : theme
      document.documentElement.dataset.theme = resolved
    }
    apply()
    if (theme === 'system') {
      mql.addEventListener('change', apply)
      return () => mql.removeEventListener('change', apply)
    }
  }, [theme])

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => {
      const reduced = motion === 'reduced' || (motion === 'system' && mql.matches)
      document.documentElement.dataset.motion = reduced ? 'reduced' : 'full'
    }
    apply()
    mql.addEventListener('change', apply)
    return () => mql.removeEventListener('change', apply)
  }, [motion])
}
