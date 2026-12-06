import './volunteer-board.css'
import { PublicHeader } from '../../components/PublicHeader'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth'
import { api } from '../../api'
import { Badge, Card, ErrorBox, Spinner, useAsync, usePolling } from '../../components/common'
import { useI18n } from '../../i18n'
import type { CheckpointCard } from '../../types'

function Progress({ card }: { card: CheckpointCard }) {
  const { t } = useI18n()
  return (
    <p className="small muted">
      {t('volunteer.board.mineVideos', { count: card.my_video_count ?? 0 })}
    </p>
  )
}

export default function VolunteerBoard() {
  const { t } = useI18n()
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const { data, error, loading, reload, silentRefresh } = useAsync(api.board, [])
  usePolling(silentRefresh, 3000, true)
  const [busy, setBusy] = useState<number | null>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [message, setMessage] = useState('')

  const [section, setSection] = useState<'available' | 'reviewing' | 'approved'>('available')
  const [query, setQuery] = useState('')
  const [task, setTask] = useState('')
  const [building, setBuilding] = useState('')
  const [floor, setFloor] = useState('')
  const [page, setPage] = useState(1)

  async function run(id: number, action: () => Promise<unknown>, note?: string) {
    setBusy(id)
    setActionError(null)
    setMessage('')
    try {
      await action()
      if (note) setMessage(note)
      await reload(true)
      return true
    } catch (err) {
      setActionError(err)
      return false
    } finally {
      setBusy(null)
    }
  }

  async function claim(card: CheckpointCard) {
    const claimed = await run(card.checkpoint.id, () => api.claimCheckpoint(card.checkpoint.id))
    if (claimed) navigate(`/v/checkpoints/${card.checkpoint.id}/upload`)
  }

  async function release(card: CheckpointCard) {
    if (!window.confirm(t('volunteer.board.releaseConfirm'))) return
    await run(card.checkpoint.id, () => api.releaseCheckpoint(card.checkpoint.id))
  }

  async function submit(card: CheckpointCard) {
    if (!window.confirm(t('volunteer.board.submitConfirm'))) return
    await run(card.checkpoint.id, () => api.submitCheckpoint(card.checkpoint.id), t('volunteer.board.submitted'))
  }

  if (loading && !data) return <Spinner />

  const held = data?.held ?? []
  const cards = data?.[section] ?? []
  const tasks = [...new Map(cards.map(card => [String(card.task_id), card.task_name])).entries()]
  const inTask = cards.filter(card => !task || String(card.task_id) === task)
  const buildings = locations(inTask, 'building')
  const inBuilding = inTask.filter(card => !building || card.checkpoint.building === building)
  const floors = locations(inBuilding, 'floor')
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const matches = inBuilding.filter(card => {
    const cp = card.checkpoint
    if (floor && cp.floor !== floor) return false
    const searchable = [cp.name, cp.room, cp.folder, cp.building, cp.floor, card.task_name, `#${cp.id}`].join(' ').toLocaleLowerCase()
    return terms.every(term => searchable.includes(term))
  })
  const pageSize = 12
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize))
  const currentPage = Math.min(pageCount, page)
  const visible = matches.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const hasFilters = Boolean(task || floor || building || query)

  function resetFilters() {
    setQuery('')
    setTask('')
    setBuilding('')
    setFloor('')
    setPage(1)
  }

  return (
    <div className="portal-work"><PublicHeader /><div className="workflow-page">
      <header className="page-head">
        <div>
          <h1>{t('volunteer.board.title')}</h1>
          <div className="sub">{session?.nickname} · ID {session?.volunteer_id}</div>
        </div>
        <div className="row">
          <Link className="btn btn-ghost" to="/v/guide">{t('tips.title')}</Link>
          <Link className="btn btn-ghost" to="/v/mine">{t('volunteer.mine.title')}</Link>
          <button className="btn btn-ghost" onClick={async () => { await logout(); navigate('/join') }}>
            {t('common.logout')}
          </button>
        </div>
      </header>

      {error || actionError ? <ErrorBox error={actionError || error} /> : null}
      {message ? <p role="status">{message}</p> : null}

      {held.length ? (
        <>
          <h2>{t('volunteer.board.held')}</h2>
          <div className="workflow-grid">
            {held.map((card) => (
              <Card key={card.checkpoint.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="small muted">{place(card)} · #{card.checkpoint.id}</span>
                  {card.review_status === 'returned' ? (
                    <Badge tone="bad">{t('volunteer.board.returned')}</Badge>
                  ) : (
                    <Badge tone="warn">{t('status.in_progress')}</Badge>
                  )}
                </div>
                <h2 style={{ marginTop: 10 }}>{card.checkpoint.name}</h2>
                <Progress card={card} />
                {card.review_note ? (
                  <p className="workflow-note">{t('admin.review.note')}：{card.review_note}</p>
                ) : null}
                <div className="row">
                  <Link className="btn btn-primary" to={`/v/checkpoints/${card.checkpoint.id}/upload`}>
                    {t('volunteer.board.continue')}
                  </Link>
                  <button
                    className="btn btn-ghost"
                    disabled={busy !== null}
                    onClick={() => void submit(card)}
                  >
                    {t('volunteer.board.submit')}
                  </button>
                  <button
                    className="btn btn-ghost"
                    disabled={busy !== null}
                    onClick={() => void release(card)}
                  >
                    {t('volunteer.board.release')}
                  </button>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <section className="checkpoint-directory">
        <div className="board-sections" role="group" aria-label={t('volunteer.board.title')}>
          {(['available', 'reviewing', 'approved'] as const).map(key =>
            <button key={key} type="button" aria-pressed={section === key} onClick={() => {
              setSection(key)
              resetFilters()
            }}>
              {t(`volunteer.board.${key}`)} <span>{data?.[key]?.length ?? 0}</span>
            </button>)}
        </div>
        <div className="board-filters">
          <label className="field board-query"><span>{t('board.search')}</span>
            <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} />
          </label>
          {tasks.length > 0 && <label className="field"><span>{t('board.task')}</span>
            <select value={task} onChange={event => { setTask(event.target.value); setBuilding(''); setFloor(''); setPage(1) }}>
              <option value="">{t('board.all')}</option>
              {tasks.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>}
          {(buildings.length > 0 || building) && <label className="field"><span>{t('board.building')}</span>
            <select value={building} onChange={event => { setBuilding(event.target.value); setFloor(''); setPage(1) }}>
              <option value="">{t('board.all')}</option>
              {buildings.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>}
          {(floors.length > 0 || floor) && <label className="field"><span>{t('board.floor')}</span>
            <select value={floor} onChange={event => { setFloor(event.target.value); setPage(1) }}>
              <option value="">{t('board.all')}</option>
              {floors.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>}
          {hasFilters && <button type="button" className="btn btn-ghost" onClick={resetFilters}>{t('board.clear')}</button>}
        </div>
        {data?.busy && section === 'available' && <p className="small muted">{t('volunteer.board.busyHint')}</p>}
        {matches.length > 0 ? <>
          <p className="small muted" aria-live="polite">{t('board.range', {
            first: (currentPage - 1) * pageSize + 1, last: Math.min(currentPage * pageSize, matches.length), count: matches.length,
          })}</p>
          <ul className="board-rooms">
            {visible.map(card => <li key={card.checkpoint.id}>
              <div className="board-room-info">
                <strong>{card.checkpoint.name}</strong>
                <small>#{card.checkpoint.id} · {place(card)}</small>
              </div>
              <div className="board-room-count">
                {section !== 'available' && <Progress card={card} />}
                {section === 'reviewing' && card.attempt > 1 && <small>{t('volunteer.board.attempt', {count: card.attempt})}</small>}
              </div>
              {section === 'available' && <button type="button" className="btn btn-ghost"
                disabled={busy !== null || card.claimed_by_someone_else || data?.busy}
                onClick={() => void claim(card)}>
                {t(card.claimed_by_someone_else ? 'volunteer.board.byOther' : 'volunteer.board.claim')}
              </button>}
            </li>)}
          </ul>
          {pageCount > 1 && <nav className="board-pages" aria-label={t('board.pages')}>
            <button type="button" className="btn btn-ghost sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>{t('board.prev')}</button>
            <span>{currentPage} / {pageCount}</span>
            <button type="button" className="btn btn-ghost sm" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>{t('board.next')}</button>
          </nav>}
        </> : <p className="board-empty">{t(hasFilters ? 'board.noMatches' : section === 'available' ? 'volunteer.board.empty' : 'board.noRecords')}</p>}
      </section>
    </div></div>
  )
}

function place(card: CheckpointCard) {
  const cp = card.checkpoint
  return [...new Set([card.task_name, cp.building, cp.floor, cp.room].filter(value => value && value !== cp.name))].join(' · ')
}

function locations(cards: CheckpointCard[], field: 'building' | 'floor') {
  return [...new Set(cards.map(card => card.checkpoint[field]).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, undefined, {numeric: true}))
}
