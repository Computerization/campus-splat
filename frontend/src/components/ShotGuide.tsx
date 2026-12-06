import { memo, useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '../i18n'
import { CaptureHeightFigure } from './CaptureHeightFigure'
import { CaptureRouteDiagram, type CaptureHeight, type CaptureRoute } from './CaptureRouteDiagram'
import { Icon } from './Icon'
import './capture-guide.css'

const routes: CaptureRoute[] = ['perimeter', 'aisle', 'object']
const heights: CaptureHeight[] = ['high', 'mid', 'low']
const passSeconds = 6
const duration = routes.length * heights.length * passSeconds

function timestamp(seconds: number) {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function useDemoPlayback() {
  const [elapsed, seek] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => { if (preference.matches) setPlaying(false) }
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!playing) return
    let request = 0
    let previous: number | null = null

    function frame(now: number) {
      if (previous === null) previous = now
      const delta = now - previous
      if (delta >= 1000 / 30) {
        previous = now
        seek(value => (value + delta / 1000) % duration)
      }
      request = requestAnimationFrame(frame)
    }

    function changeVisibility() {
      cancelAnimationFrame(request)
      previous = null
      if (!document.hidden) request = requestAnimationFrame(frame)
    }

    changeVisibility()
    document.addEventListener('visibilitychange', changeVisibility)
    return () => {
      cancelAnimationFrame(request)
      document.removeEventListener('visibilitychange', changeVisibility)
    }
  }, [playing])

  return { elapsed, seek, playing, setPlaying }
}

const HeightFigure = memo(CaptureHeightFigure)

function phaseLabel(route: CaptureRoute, progress: number) {
  if (route !== 'aisle') return `tips.phase.${route}` as const
  if (progress < 0.42) return 'tips.phase.out'
  if (progress < 0.5) return 'tips.phase.turnB'
  if (progress < 0.92) return 'tips.phase.back'
  return 'tips.phase.turnA'
}

export function ShootingTips() {
  const { t } = useI18n()
  const { elapsed, seek, playing, setPlaying } = useDemoPlayback()
  const pass = Math.min(Math.floor(elapsed / passSeconds), routes.length * heights.length - 1)
  const routeIndex = Math.floor(pass / heights.length)
  const route = routes[routeIndex]
  const height = heights[pass % heights.length]
  const progress = elapsed / passSeconds - pass

  return (
    <article className="capture-lesson">
      <header className="lesson-heading">
        <h1>{t('tips.heading')}</h1>
        <p>{t('tips.intro')}</p>
      </header>

      <aside className="lesson-lens" aria-label={t('tips.lens')}>
        <strong>{t('tips.lensValue')}</strong>
        <p>{t('tips.lensFixed')}</p>
        <small>{t('tips.sharedDetail')}</small>
      </aside>

      <section className="capture-player" aria-label={t('tips.sequence')}>
        <div className="lesson-routes" role="group" aria-label={t('tips.sequence')}>
          {routes.map((item, index) => (
            <button key={item} type="button" aria-pressed={route === item}
              onClick={() => seek(index * heights.length * passSeconds)}>
              <span className="lesson-step" aria-hidden="true">{index + 1}</span>
              {t(`tips.${item}.name`)}
            </button>
          ))}
        </div>

        <div className="lesson-views">
          <figure className="lesson-map">
            <div className="lesson-map-caption">
              <h2>{t(`tips.${route}.name`)}</h2>
              <span>{t(phaseLabel(route, progress))}</span>
            </div>
            <div className="lesson-drawing">
              <CaptureRouteDiagram route={route} height={height} progress={progress} />
            </div>
            <figcaption className="lesson-legend">
              <span><i className="legend-path" aria-hidden="true" />{t('tips.track')}</span>
              <span><i className="legend-cone" aria-hidden="true" />{t('tips.view')}</span>
            </figcaption>
          </figure>

          <div className="lesson-posture">
            <h2>{t('tips.height')}</h2>
            <div className="height-selection" role="group" aria-label={t('tips.height')}>
              {heights.map((item, index) => (
                <button key={item} type="button" aria-pressed={height === item}
                  onClick={() => seek((routeIndex * heights.length + index) * passSeconds)}>
                  {t(`tips.${item}`)}
                </button>
              ))}
            </div>
            <div className="lesson-height-view">
              <HeightFigure height={height} />
              <div className="lesson-height-readout">
                <strong>{t(`tips.${height}Aim`)}</strong>
                <span>{t(`tips.${height}Angle`)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lesson-transport">
          <button type="button" className="lesson-play" onClick={() => setPlaying(!playing)}>
            {playing ? (
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                <rect x="3" y="2" width="3.5" height="12" rx="1" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" />
              </svg>
            ) : <Icon name="play" size={15} />}
            {t(playing ? 'tips.pause' : 'tips.play')}
          </button>
          <input className="lesson-seek" type="range" min={0} max={duration} step="0.1"
            aria-label={t('tips.timeline')} aria-valuetext={`${t(`tips.${route}.name`)} · ${t(`tips.${height}`)} · ${timestamp(elapsed)}`}
            value={elapsed} style={{ '--played': `${elapsed / duration * 100}%` } as CSSProperties}
            onChange={event => {
              setPlaying(false)
              seek(event.currentTarget.valueAsNumber)
            }} />
          <span className="lesson-time" aria-hidden="true">{timestamp(elapsed)} / {timestamp(duration)}</span>
          <button type="button" className="lesson-restart" aria-label={t('tips.restart')} title={t('tips.restart')}
            onClick={() => { seek(0); setPlaying(true) }}>
            <Icon name="retry" size={17} />
          </button>
        </div>

        <p className="lesson-instruction">{t(`tips.${route}.body`)}</p>
      </section>

      <dl className="lesson-settings">
        <div><dt>{t('tips.orientation')}</dt><dd>{t('tips.portrait')}</dd></div>
        <div><dt>{t('tips.exposure')}</dt><dd>{t('tips.auto')}</dd></div>
      </dl>
    </article>
  )
}
