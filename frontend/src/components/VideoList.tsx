import { useI18n } from '../i18n'
import type { SourceVideo } from '../types'

interface VideoListProps {
  videos: SourceVideo[]
  onRetry?: (id: number) => void
  onReplace?: (failed: number, ready: number) => void
}

export function VideoList({ videos, onRetry, onReplace }: VideoListProps) {
  const { t } = useI18n()
  const ready = videos.filter(v => v.status === 'ready')
  return <div className="stack">
    {videos.map(video => <article key={video.id} className="result-item">
      <div className="head">
        <strong className="filename">{video.original_filename}</strong>
        <span className="small">{t(`video.${video.status}`, { count: video.frame_count })}</span>
      </div>
      <video controls playsInline preload="none" src={video.url} aria-label={video.original_filename}
        style={{ width: '100%', maxHeight: 280, display: 'block', margin: '8px 0' }} />
      <a className="small" href={video.url + '&download=true'}>{t('video.download')}</a>
      {video.status === 'replaced' && <span className="small"> · {videos.find(v => v.id === video.replaced_by_id)?.original_filename}</span>}
      {video.error && <p className="small">{video.error}</p>}
      {video.status === 'failed' && onRetry && <button className="btn btn-ghost sm" type="button"
        onClick={() => onRetry(video.id)}>{t('video.retry')}</button>}
      {video.status === 'failed' && onReplace && ready.length > 0 && <select
        aria-label={t('video.chooseReplacement')} value="" onChange={event => {
          const replacement = ready.find(v => v.id === Number(event.target.value))
          if (replacement && window.confirm(t('video.replaceConfirm', {
            original: video.original_filename, replacement: replacement.original_filename,
          }))) onReplace(video.id, replacement.id)
        }}>
        <option value="">{t('video.chooseReplacement')}</option>
        {ready.map(v => <option key={v.id} value={v.id}>{v.original_filename} · #{v.id}</option>)}
      </select>}
    </article>)}
  </div>
}
