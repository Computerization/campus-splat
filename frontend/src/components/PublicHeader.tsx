import { Link } from 'react-router-dom'
import { BrandMark } from './Icon'
import { LanguageSwitcher } from './common'
import { ThemePicker } from './ThemePicker'
import { useI18n } from '../i18n'
import '../public-pages.css'

export function PublicHeader() {
  const { t } = useI18n()
  return <header className="portal-header">
    <Link className="portal-brand" to="/"><BrandMark size={27} />{t('app.name')}</Link>
    <div className="portal-tools"><ThemePicker /><LanguageSwitcher compact /></div>
  </header>
}
