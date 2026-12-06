import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'

const themes = { mono: 'Mono', 'light-green': 'Light Green', claude: 'Claude' } as const
type Theme = keyof typeof themes
const storageKey = 'threedgs.theme'

function normalize(value: string | null | undefined): Theme {
  return value === 'light-green' || value === 'claude' ? value : 'mono'
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
  )
}

export function ThemePicker() {
  const { lang } = useI18n()
  const label = lang === 'zh' ? '选择主题' : 'Choose theme'
  const [theme, setTheme] = useState(() => normalize(document.documentElement.dataset.theme))

  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => setTheme(normalize(root.dataset.theme)))
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    function sync(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) {
        applyTheme(normalize(localStorage.getItem(storageKey)))
      }
    }
    window.addEventListener('storage', sync)
    return () => {
      observer.disconnect()
      window.removeEventListener('storage', sync)
    }
  }, [])

  function choose(value: string) {
    const next = normalize(value)
    applyTheme(next)
    setTheme(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // The selection remains available for this visit when storage is disabled.
    }
  }

  return (
    <label className="theme-picker" title={label}>
      <span className="theme-picker-dot" aria-hidden="true" />
      <select aria-label={label} value={theme} onChange={event => choose(event.target.value)}>
        {Object.entries(themes).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12">
        <path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </label>
  )
}
