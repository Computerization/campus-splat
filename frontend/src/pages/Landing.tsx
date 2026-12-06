import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n'
import { CampusStudy } from '../components/CampusStudy'
import { PublicHeader } from '../components/PublicHeader'

export default function Landing() {
  const { lang, t } = useI18n()
  const { session, isAdmin } = useAuth()
  return <div className="public-portal">
    <PublicHeader />
    <main className="portal-main">
      <section className="portal-hero">
        <div className="portal-intro">
          <h1>{lang === 'zh' ? <><span>校园三维重建</span><span>采集平台</span></> : t('landing.title')}</h1>
        </div>
        <figure className="portal-figure"><CampusStudy /><figcaption>{t('landing.meta')}</figcaption></figure>
      </section>
      <div className="portal-entries">
        <Link className="portal-entry" to={session?.role === 'volunteer' ? '/v' : '/join'}>
          <span className="portal-entry-icon"><Icon name="phone" size={23} /></span>
          <div><strong>{t('landing.volunteer')}</strong><p>{t('landing.volunteer.desc')}</p></div>
          <Icon name="arrowRight" size={18} />
        </Link>
        <Link className="portal-entry" to={isAdmin ? '/admin' : '/admin/login'}>
          <span className="portal-entry-icon"><Icon name="desktop" size={23} /></span>
          <div><strong>{t('landing.admin')}</strong><p>{t('landing.admin.desc')}</p></div>
          <Icon name="arrowRight" size={18} />
        </Link>
      </div>
      {session && <p className="small muted">{t('landing.signedIn', { name: session.nickname ?? (session.role === 'admin' ? t('common.admin') : '') })}{session.task_name ? ` · ${session.task_name}` : ''}</p>}
    </main>
  </div>
}
