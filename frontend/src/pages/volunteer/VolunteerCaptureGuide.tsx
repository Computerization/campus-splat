import { Link } from 'react-router-dom'
import { PublicHeader } from '../../components/PublicHeader'
import { ShootingTips } from '../../components/ShotGuide'
import { Icon } from '../../components/Icon'
import { useI18n } from '../../i18n'

export default function VolunteerCaptureGuide() {
  const { t } = useI18n()
  return (
    <div className="portal-work">
      <PublicHeader />
      <main className="vol-body capture-guide-page">
        <nav>
          <Link className="btn btn-ghost sm" to="/v">
            <Icon name="arrowLeft" size={15} /> {t('volunteer.board.title')}
          </Link>
        </nav>
        <ShootingTips />
      </main>
    </div>
  )
}
