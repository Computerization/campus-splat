import { PublicHeader } from '../../components/PublicHeader'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../../api'
import { useAuth } from '../../auth'
import type { CheckpointDetail, SourceVideo } from '../../types'
import { Badge, ErrorBox, ProgressBar, Spinner, useAsync, usePolling } from '../../components/common'
import { draftKey, isDraftVideo, readDraft, writeDraft } from '../../drafts'
import { Icon } from '../../components/Icon'
import { useI18n } from '../../i18n'
import { VideoList } from '../../components/VideoList'

/** Refresh the source-video list while frame extraction is active. */
const POLL_MS = 1500

export default function VolunteerCheckpoint() {
  const { id } = useParams()
  const { session } = useAuth()
  const volunteer = session?.volunteer_id
  if (!volunteer) return <Spinner />
  return <CheckpointLoader key={JSON.stringify([volunteer, id])} checkpointId={Number(id)} volunteer={volunteer} />
}

function CheckpointLoader({ checkpointId, volunteer }: { checkpointId: number; volunteer: string }) {
  const { data, setData, error, loading, reload, silentRefresh } = useAsync(
    () => api.checkpointDetail(checkpointId), [checkpointId, volunteer],
  )
  usePolling(silentRefresh, POLL_MS, Boolean(data?.videos.some(v => v.status === 'queued' || v.status === 'processing')))
  if (error) return <ErrorBox error={error} onRetry={reload} />
  if (loading || !data) return <Spinner />
  const key = data.draft_generation
    ? draftKey(volunteer, data.task.id, checkpointId, data.draft_generation) : null

  function uploaded(videos: SourceVideo[]) {
    setData(current => current && ({
      ...current, can_submit: true, videos: [...new Map([...videos, ...current.videos].map(v => [v.id, v])).values()],
    }))
  }
  return <CheckpointPage key={key} storageKey={key} data={data} uploaded={uploaded} refresh={silentRefresh} />
}

function CheckpointPage({ storageKey, data, uploaded, refresh }: {
  storageKey: string | null; data: CheckpointDetail; uploaded: (videos: SourceVideo[]) => void; refresh: () => Promise<void>
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const checkpointId = data.checkpoint.id
  const canUpload = data.held_by_me && ['pending', 'returned'].includes(data.review.status)
  const [files, setFiles] = useState<File[]>([])
  const revision = useRef(0)
  const [uploading, setUploading] = useState(false)
  const [percent, setPercent] = useState(0)
  const [uploadError, setUploadError] = useState<unknown>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const [submitting, setSubmitting] = useState(false)
  const [restoredCount, setRestoredCount] = useState(0)

  // 上次选好但没上传的视频：手机上切去相机、误刷新页面都很常见，捡回来
  useEffect(() => {
    if (!storageKey || !canUpload) return
    let active = true
    const atRead = revision.current
    void readDraft(storageKey).then(saved => {
      if (!active || atRead !== revision.current || !saved.length) return
      setFiles(saved)
      setRestoredCount(saved.length)
    })
    return () => { active = false }
  }, [storageKey, canUpload])

  // 交卷：把这一点位的视频交给管理员审核，然后可以马上接下一个点位。
  async function handIn() {
    if (!window.confirm(t('volunteer.board.submitConfirm'))) return
    setSubmitting(true)
    revision.current += 1
    setRestoredCount(0)
    try {
      await api.submitCheckpoint(checkpointId)
      if (storageKey) void writeDraft(storageKey, [])
      navigate('/v')
    } catch (err) {
      setUploadError(err)
    } finally {
      setSubmitting(false)
    }
  }

  const cp = data.checkpoint
  // "房间/走廊/…" is the only free-text place hint left (the old 楼栋/楼层 fields
  // are gone from the UI)
  const place = cp.room ?? ''
  function pick(input: HTMLInputElement) {
    const picked = Array.from(input.files ?? [])
    if (!picked.length) return
    input.value = ''
    if (!picked.every(isDraftVideo)) {
      setUploadError(new Error(t('cp.chooseVideo')))
      return
    }
    revision.current += 1
    setFiles(picked)
    setRestoredCount(0)
    setUploadError(null)
    if (storageKey) void writeDraft(storageKey, picked)
  }

  async function upload() {
    if (!files.length || !canUpload) return
    revision.current += 1
    setUploading(true)
    setUploadError(null)
    try {
      const { videos } = await api.uploadVideos(checkpointId, files, setPercent)
      uploaded(videos)
      setFiles([])
      setRestoredCount(0)
      if (storageKey) void writeDraft(storageKey, [])
      await refresh()
    } catch (err) {
      setUploadError(err)
      await refresh()
    } finally {
      setUploading(false)
      setPercent(0)
    }
  }

  return (
    <div className="portal-work"><PublicHeader /><div className="vol-shell">
      <header className="vol-top">
        <button
          type="button"
          className="btn btn-ghost sm"
          onClick={() => navigate('/v')}
          aria-label={t('common.back')}
        >
          <Icon name="arrowLeft" size={15} />
        </button>
        <div className="title">
          <h1>{cp.name}</h1>
          <div className="sub">
            {place ? `${place} · ` : ''}
            {t('video.count', { count: data.videos.length })}
          </div>
        </div>
        <Badge tone={cp.status === 'done' ? 'ok' : cp.status === 'in_progress' ? 'warn' : 'neutral'}>
          {t(`status.${cp.status}` as never)}
        </Badge>
      </header>

      <div className="vol-body">
        {/* 审核状态 + 交卷：一次一个点位，交完就能接下一个 */}
        <div className="card">
          {data.review.status === 'returned' ? (
            <p className="workflow-note">
              {t('volunteer.board.returned')}
              {data.review.note ? `：${data.review.note}` : ''}
            </p>
          ) : null}
          {data.review.status === 'submitted' ? (
            <p className="badge badge-warn">{t('volunteer.board.submitted')}</p>
          ) : null}
          {data.review.status === 'approved' ? (
            <p className="badge badge-ok">{t('admin.review.tab.approved')}</p>
          ) : null}
          {data.review.attempt > 1 ? (
            <p className="small muted">{t('volunteer.board.attempt', { count: data.review.attempt })}</p>
          ) : null}
          {!data.held_by_me ? (
            <p className="workflow-note">
              {data.held_by_other ? t('volunteer.board.byOther') : t('volunteer.board.claim')}
            </p>
          ) : null}
          {canUpload ? (
            !data.can_submit ? (
              <p className="small muted" style={{ margin: 0 }}>
                {t('video.first')}
              </p>
            ) : (
              <button
                type="button"
                className="btn btn-primary block"
                disabled={submitting || uploading}
                onClick={() => void handIn()}
              >
                {t('volunteer.board.submit')}
              </button>
            )
          ) : null}
          {restoredCount > 0 && <p role="status">{t('cp.draftRestored', { count: restoredCount })}</p>}
        </div>

        {cp.angles && cp.angles.length > 0 && (
          <div className="shot-guide">
            <h3><Icon name="camera" size={16} /> {t('cp.how')}</h3>
            <ul className="angle-list">
              {cp.angles.map((angle, index) => (
                <li key={`${angle.label}-${index}`}>
                  <strong>{angle.label || t('cp.angle', { index: index + 1 })}</strong>
                  <span className="muted small">
                    {angle.pitch !== null && angle.pitch !== undefined && (
                      <> · {t('cp.pitch', { value: angle.pitch })}</>
                    )}
                    {angle.yaw !== null && angle.yaw !== undefined && (
                      <> · {t('cp.yaw', { value: angle.yaw })}</>
                    )}
                  </span>
                  {angle.tip && <div className="small muted">{angle.tip}</div>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Link className="btn btn-ghost" to="/v/guide">
          <Icon name="camera" size={16} /> {t('tips.title')}
        </Link>

        {data.reference_url && (
          <div className="card">
            <h3>{t('cp.reference')}</h3>
            <img className="reference-img" src={data.reference_url} alt={t('cp.reference')} />
          </div>
        )}

        <div className="card">
          <div className="row">
            <button type="button" className="btn btn-ghost grow" disabled={!canUpload || uploading || submitting}
              onClick={() => videoInput.current?.click()}>
              <Icon name="play" size={16} /> {t('cp.chooseVideo')}
            </button>
          </div>
          <input hidden ref={videoInput} type="file" accept=".mp4,.mov,.m4v,.3gp,.3g2,.mkv,.webm,.avi" multiple
            onChange={event => pick(event.currentTarget)} />
          <p className="hint">{t('video.hint')}</p>
          {uploading && <ProgressBar value={percent} height={6} />}
          {files.length > 0 && (
            <p className="small" style={{ marginBottom: 0 }}>
              {t('cp.chosen', { count: files.length })}：
              <span className="muted">
                {' '}
                {files.map((file) => file.name).join(t('common.listSeparator')).slice(0, 120)}
              </span>
            </p>
          )}
          {uploadError ? <ErrorBox error={uploadError} /> : null}
        </div>

        {data.videos.length > 0 && <div className="card"><h3>{t('video.originals')}</h3>
          <VideoList videos={data.videos} /></div>}
        {data.videos.length === 0 && data.my_photos.length > 0 && (
          <div className="card">
            <h3>{t('cp.mine')}</h3>
            <div className="photo-grid">
              {data.my_photos.map((photo) => (
                <div key={photo.id} className={`photo-thumb ${photo.status}`}>
                  {photo.thumb_url && (
                    <img src={photo.thumb_url} alt={photo.original_filename} loading="lazy" />
                  )}
                  <span className="tag">{t(`status.${photo.status}` as never)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="vol-bar">
        <Link className="btn btn-ghost" to="/v">
          {t('common.back')}
        </Link>
        <button
          type="button"
          className="btn btn-primary grow"
          disabled={!canUpload || uploading || submitting || files.length === 0}
          onClick={() => void upload()}
        >
          {uploading ? t('cp.uploading', { percent }) : t('cp.upload')}
        </button>
      </div>
    </div></div>
  )
}
