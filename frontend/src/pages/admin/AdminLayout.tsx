import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { LanguageSwitcher, useAsync, usePolling } from '../../components/common'
import { BrandMark, Icon, type IconName } from '../../components/Icon'
import { useI18n } from '../../i18n'
import { api } from '../../api'
import { ThemePicker } from '../../components/ThemePicker'
import '../../admin-dashboard.css'

export default function AdminLayout() {
  const { lang, t } = useI18n()
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [expanded, setExpanded] = useState(false)
  const { data: tasks, silentRefresh } = useAsync(() => api.listTasks(false), [session?.admin_id])
  usePolling(silentRefresh, 2000, true)

  const items: { to: string; end: boolean; label: string; icon: IconName }[] = [
    { to: '/admin', end: true, label: t('admin.nav.overview'), icon: 'overview' },
    { to: '/admin/tasks', end: false, label: t('admin.nav.tasks'), icon: 'building' },
    { to: '/admin/checkpoint-reviews', end: false, label: t('admin.review.nav'), icon: 'inbox' },
    { to: '/admin/volunteers', end: false, label: t('admin.vol.title'), icon: 'users' },
    { to: '/admin/photos', end: false, label: t('admin.nav.photos'), icon: 'image' },
    { to: '/admin/training', end: false, label: t('admin.nav.training'), icon: 'cpu' },
    { to: '/admin/system', end: false, label: t('admin.nav.system'), icon: 'settings' },
  ]

  const current = items.find(item => pathname === item.to || (!item.end && pathname.startsWith(item.to + '/')))
  const workspace = lang === 'zh' ? '管理工作台' : 'Workspace'
  const navigation = lang === 'zh' ? '导航' : 'Navigation'
  return (
    <div className="adm-frame">
      <aside className="adm-rail">
        <div className="adm-brandrow">
          <NavLink to="/admin" end className="adm-brand" onClick={() => setExpanded(false)}>
            <BrandMark size={36} />
            <strong>{t('app.name')}</strong>
          </NavLink>
          <button type="button" className="adm-toggle" aria-expanded={expanded} aria-controls="adm-navigation" onClick={() => setExpanded(!expanded)}>
            <Icon name={expanded ? 'close' : 'overview'} size={16} /> {navigation}
          </button>
        </div>
        <div id="adm-navigation" className={'adm-navigation' + (expanded ? ' is-open' : '')}>
          <nav aria-label={navigation}>
            <h2>{workspace}</h2>
            {items.filter((item) => item.to !== '/admin/training' || session?.admin_id === 1).map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setExpanded(false)}>
                <Icon name={item.icon} size={17} />{item.label}
              </NavLink>
            ))}
            <h2>{session?.admin_id === 1 ? t('admin.nav.allTasks') : t('admin.nav.tasks')}</h2>
            {tasks?.map(({ task }) => (
              <NavLink key={task.id} to={`/admin/tasks/${task.id}`} onClick={() => setExpanded(false)}>
                <Icon name="folder" size={16} /><span className="adm-taskname">{task.name}<small>{task.access_code}</small></span>
              </NavLink>
            ))}
            {tasks?.length === 0 && <p className="adm-none">{t('common.none')}</p>}
          </nav>
          <div className="adm-account">
            <span className="adm-avatar"><Icon name="user" size={18} /></span>
            <strong>{session?.nickname ?? t('common.admin')}</strong>
            <button type="button" aria-label={t('common.logout')} title={t('common.logout')} onClick={async () => {
              await logout()
              navigate('/admin/login', { replace: true })
            }}><Icon name="logout" size={17} /></button>
          </div>
        </div>
      </aside>
      <div className="adm-work">
        <header className="adm-toolbar">
          <div className="adm-path"><Icon name="overview" size={15} /><span>{workspace}</span><i aria-hidden="true">/</i><strong>{current?.label}</strong></div>
          <div className="adm-controls"><ThemePicker /><LanguageSwitcher compact /></div>
        </header>
        <main className="adm-content"><Outlet /></main>
      </div>
    </div>
  )
}
