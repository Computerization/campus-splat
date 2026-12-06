import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import {
  Badge,
  Card,
  EmptyState,
  ErrorBox,
  Modal,
  ProgressBar,
  Spinner,
  formatBytes,
  formatDateTime,
  statusTone,
  useAsync,
  usePolling,
  useTimeFormat,
} from '../../components/common'
import { Icon } from '../../components/Icon'
import { useI18n } from '../../i18n'
import type { TrainingBlock, TrainingParams, TrainingPreflight, TrainingRun } from '../../types'

/**
 * The admin side of docs/training-pipeline.md: queue a run (one pose solve per
 * building, then one training block per room), watch the stages, inspect the
 * blocks and open the 3D preview of the produced point clouds.
 */

const DEFAULT_PARAMS: TrainingParams = {
  use_source_registered: false,
  recipe: 'brush_detail',
  iterations: 100_000,
  image_resize: 2000,
  train_resize: 1600,
  toolchain: 'ooobrush',
  gsplat_strategy: 'configured',
  data_factor: 1,
  matcher: 'auto',
  block_max_photos: 600,
  joint_checkpoint: true,
  joint_task: false,
  video_frame_limit: 0,
  merge_blocks: true,
  rtk_align: true,
}

/** The stages a run walks through, in order (used for the progress strip). */
const PIPELINE_STAGES = [
  'prepare',
  'sfm_features',
  'sfm_matching',
  'sfm_mapping',
  'sfm_align',
  'split',
  'train',
  'merge',
  'export',
] as const

function formatGaussians(value: number): string {
  if (!value) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1000) return `${Math.round(value / 1000)}k`
  return String(value)
}

export default function AdminTraining() {
  const { t, lang } = useI18n()
  const { formatDuration } = useTimeFormat()

  const [selectedTask, setSelectedTask] = useState('')
  const [runName, setRunName] = useState('')
  const [showSetup, setShowSetup] = useState(false)
  const [runFilter, setRunFilter] = useState('')
  const [formParams, setParams] = useState<TrainingParams>(DEFAULT_PARAMS)
  const [toolchainChosen, setToolchainChosen] = useState(false)
  const [reuseRunId, setReuseRunId] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [logRunId, setLogRunId] = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TrainingRun | null>(null)
  const [deleteFiles, setDeleteFiles] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const { data: runs, error: runsError, loading, reload, silentRefresh } = useAsync(() => api.trainingRuns(30), [])
  const { data: tasks, silentRefresh: refreshTasks } = useAsync(() => api.listTasks(false), [])
  const { data: system, silentRefresh: refreshSystem } = useAsync(() => api.systemInfo(), [])
  const chains = system?.training_queue?.toolchains
  const formal = formParams.recipe === 'brush_detail'
  const params: TrainingParams = !formal && !toolchainChosen && !chains?.['3dgs']?.configured && chains?.gsplat?.configured
    ? { ...formParams, toolchain: 'gsplat' } : formParams
  const currentTask = tasks?.find(item => String(item.task.id) === selectedTask)
  const queryKey = JSON.stringify([selectedTask, currentTask?.photo_total, reuseRunId, params.block_max_photos,
    params.joint_checkpoint, params.joint_task, params.video_frame_limit, params.toolchain,
    params.recipe, params.gsplat_strategy, params.data_factor, params.iterations, params.use_source_registered])
  const [check, setCheck] = useState<{ key: string; data?: TrainingPreflight; error?: unknown }>()
  useEffect(() => {
    if (!selectedTask) return
    let current = true
    api.trainingPreflight(Number(selectedTask), params, Number(reuseRunId) || undefined)
      .then(data => { if (current) setCheck({ key: queryKey, data }) })
      .catch(error => { if (current) setCheck(previous => ({ key: queryKey, data: previous?.data, error })) })
    return () => { current = false }
    // The key contains every field used by the preflight request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])
  const preflight = check?.key === queryKey && !check.error ? check.data : undefined
  const poseSources = check?.data?.task_id === Number(selectedTask) ? check.data.pose_sources ?? [] : []
  const preflightError = check?.key === queryKey ? check.error : undefined
  const preflightLoading = Boolean(selectedTask) && check?.key !== queryKey

  usePolling(
    async () => {
      await Promise.all([silentRefresh(), refreshSystem(), refreshTasks()])
    },
    5_000,
    Boolean(runs),
  )

  const eligible = (tasks ?? []).filter(
    (item) => item.task.status !== 'archived',
  )
  const queue = system?.training_queue
  const search = runFilter.trim().toLowerCase()
  const visibleRuns = (runs ?? []).filter(run =>
    run.name.toLowerCase().includes(search) || String(run.id) === search.replace(/^#/, ''),
  )
  // The command template the selected toolchain reads (docs/training-toolchain.md
  // §二): picking 「3dgs」 while only THREEDGS_GSPLAT_COMMAND is set is the
  // mistake this row makes visible.
  const command = queue?.toolchains?.[params.toolchain]

  function patch(next: Partial<TrainingParams>) {
    if (next.toolchain) setToolchainChosen(true)
    setParams((current) => ({ ...current, ...next }))
  }

  async function start() {
    if (!selectedTask) return
    // 有人正在试解算：会抢同一张卡的算力。只提醒、不拦 —— 同时跑也能出结果
    const solving = preflight?.active_solves ?? []
    if (solving.length) {
      const names = solving
        .map((item) => `${item.task_name} / ${item.name}`)
        .join(t('common.listSeparator'))
      if (!window.confirm(t('admin.training.solveWarning', { count: solving.length, names }))) return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const blocks = preflight?.blocks.length ?? 0
      if (
        !window.confirm(
          t('admin.training.startConfirm', {
            name: preflight?.task_name ?? t('admin.training.scope'),
            blocks,
          }),
        )
      ) {
        return
      }
      await api.createTrainingRun({
        task_id: Number(selectedTask),
        reuse_run_id: Number(reuseRunId) || undefined,
        name: runName.trim() || undefined,
        params,
      })
      setRunName('')
      setRunFilter('')
      setShowSetup(false)
      await Promise.all([reload(true), refreshSystem()])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function cancel(run: TrainingRun) {
    if (!window.confirm(t('admin.training.cancelConfirm', { name: run.name }))) return
    await api.cancelTrainingRun(run.id)
    await reload(true)
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const result = await api.deleteTrainingRun(deleteTarget.id, deleteFiles)
      const name = deleteTarget.name
      setDeleteTarget(null)
      setDeleteFiles(false)
      setNotice(
        result.files_deleted
          ? t('admin.training.deletedWithFiles', { name })
          : t('admin.training.deletedKeepingFiles', { name, path: result.kept_at ?? '' }),
      )
      await Promise.all([reload(true), refreshSystem()])
    } catch (err) {
      setError(err)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('admin.training.title')}</h1>
          <div className="sub">{t('admin.training.subtitle')}</div>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={() => void reload()}>
            <Icon name="refresh" size={15} /> {t('common.refresh')}
          </button>
          <button type="button" className="btn btn-primary" aria-expanded={showSetup}
            aria-controls="training-setup" onClick={() => setShowSetup(!showSetup)}>
            <Icon name={showSetup ? 'close' : 'plus'} size={16} />
            {t(showSetup ? 'admin.training.closeSetup' : 'admin.training.newRun')}
          </button>
        </div>
      </div>

      {error ? <ErrorBox error={error} /> : null}
      {notice ? <p className="small ok-text" role="status">{notice}</p> : null}
      <div id="training-setup" className="training-setup" hidden={!showSetup}>
        <Card>
          <h3>{t('admin.training.newRun')}</h3>

          <label className="field">
            <span>{t('admin.training.scope')}</span>
            <select value={selectedTask} onChange={(event) => {
              setSelectedTask(event.target.value)
              setReuseRunId('')
              patch({ use_source_registered: false })
            }}>
              <option value="">{t('admin.training.selectTask')}…</option>
              {eligible.map((item) => (
                <option key={item.task.id} value={item.task.id}>
                  {t('admin.training.taskOption', {
                    name: item.task.name,
                    count: item.photo_ok + item.photo_warning,
                  })}
                </option>
              ))}
            </select>
            {eligible.length === 0 && <span className="hint">{t('admin.training.noEligible')}</span>}
          </label>

          {selectedTask && (
            <label className="field">
              <span>{t('admin.training.poseSource')}</span>
              <select value={reuseRunId} onChange={event => { setReuseRunId(event.target.value); patch({ use_source_registered: false }) }}>
                <option value="">{t('admin.training.freshPoses')}</option>
                {poseSources.map(run => <option key={run.id} value={run.id}>#{run.id} · {run.name}</option>)}
              </select>
              {reuseRunId && !params.use_source_registered && <span className="hint">{t('admin.training.poseSourceHint')}</span>}
            </label>
          )}

          {reuseRunId && (
            <label className="field">
              <span><input type="checkbox" checked={params.use_source_registered}
                onChange={event => patch({ use_source_registered: event.target.checked })} /> {t('admin.training.sourceRegistered')}</span>
              <span className="hint">{t('admin.training.sourceRegisteredHint')}</span>
            </label>
          )}

          <label className="field">
            <span>{t('admin.training.name')}</span>
            <input
              type="text"
              value={runName}
              placeholder={t('admin.training.namePlaceholder')}
              onChange={(event) => setRunName(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{lang === 'zh' ? '训练方案' : 'Training recipe'}</span>
            <select value={params.recipe} onChange={event => patch(event.target.value === 'brush_detail'
              ? { ...DEFAULT_PARAMS }
              : { recipe: 'custom', iterations: 30000 })}>
              <option value="brush_detail">{lang === 'zh' ? '正式方案 · OOOBrush 100k + 原片精调 10k' : 'Production · OOOBrush 100k + original-image refinement 10k'}</option>
              <option value="custom">{lang === 'zh' ? '自定义单阶段训练' : 'Custom single-stage training'}</option>
            </select>
            {formal && <span className="hint">{lang === 'zh'
              ? '各点位分别训练。全帧参与位姿解算，留出验证视角后训练基础模型，再用原片细节精调。'
              : 'Each checkpoint trains separately. All frames enter pose estimation. Held-out views are excluded from both fitting stages.'}</span>}
          </label>
          {!formal && <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '1 1 140px' }}>
              <span>{t('admin.training.iterations')}</span>
              <input
                type="number"
                min={1000}
                max={200000}
                step={1000}
                value={params.iterations}
                onChange={(event) => patch({ iterations: Number(event.target.value) })}
              />
            </label>
            <label className="field" style={{ flex: '1 1 160px' }}>
              <span>{t('admin.training.toolchain')}</span>
              <select
                value={params.toolchain}
                onChange={(event) =>
                  patch({ toolchain: event.target.value as TrainingParams['toolchain'], gsplat_strategy: 'configured' })
                }
              >
                <option value="3dgs">{t('admin.training.toolchain3dgs')}</option>
                <option value="gsplat">{t('admin.training.toolchainGsplat')}</option>
                <option value="ooobrush">{t('admin.training.toolchainOoobrush')}</option>
              </select>
            </label>
            {params.toolchain === 'gsplat' && chains?.gsplat?.supports_mcmc && (
              <label className="field" style={{ flex: '1 1 160px' }}>
                <span>{t('admin.training.densification')}</span>
                <select value={params.gsplat_strategy}
                  onChange={event => patch({ gsplat_strategy: event.target.value as TrainingParams['gsplat_strategy'] })}>
                  <option value="configured">{t('admin.training.configuredStrategy')}</option>
                  <option value="mcmc">MCMC</option>
                </select>
              </label>
            )}
            <label className="field" style={{ flex: '1 1 190px' }}>
              <span>{t('admin.training.sceneGrouping')}</span>
              <select value={params.joint_task ? 'task' : params.joint_checkpoint ? 'checkpoint' : 'batch'}
                onChange={event => patch({ joint_task: event.target.value === 'task',
                  joint_checkpoint: event.target.value === 'checkpoint' })}>
                <option value="batch">{t('admin.training.batchGrouping')}</option>
                <option value="checkpoint">{t('admin.training.jointCheckpoint')}</option>
                <option value="task">{t('admin.training.jointTask')}</option>
              </select>
              {params.joint_task && <span className="hint">{t('admin.training.jointTaskHint')}</span>}
            </label>
            {!params.joint_task && (!params.joint_checkpoint || preflight?.blocks.some(block => block.checkpoint_id === null)) && (
              <label className="field" style={{ flex: '1 1 140px' }}>
                <span>{t('admin.training.blockMaxPhotos')}</span>
                <input
                  type="number"
                  min={20}
                  max={5000}
                  step={20}
                  value={params.block_max_photos}
                  onChange={(event) => patch({ block_max_photos: Number(event.target.value) })}
                />
              </label>
            )}
          </div>}

          <div className="row" style={{ gap: 16, flexWrap: 'wrap', marginTop: 4 }}>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={params.merge_blocks}
                onChange={(event) => patch({ merge_blocks: event.target.checked })}
              />
              <span>{t('admin.training.mergeBlocks')}</span>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={params.rtk_align}
                onChange={(event) => patch({ rtk_align: event.target.checked })}
              />
              <span>{t('admin.training.rtkAlign')}</span>
            </label>
          </div>

          <button
            type="button"
            className="btn btn-ghost sm"
            style={{ marginTop: 8 }}
            onClick={() => setAdvanced(!advanced)}
          >
            {advanced ? t('admin.training.hideAdvanced') : t('admin.training.showAdvanced')}
          </button>

          {advanced && (
            <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
              <label className="field" style={{ flex: '1 1 160px' }}>
                <span>{t('admin.training.frameLimit')}</span>
                <input type="number" min={0} step={1} disabled={formal || params.use_source_registered} value={params.use_source_registered ? 0 : params.video_frame_limit}
                  onChange={event => patch({ video_frame_limit: Number(event.target.value) })} />
                <span className="hint">{t('admin.training.frameLimitHint')}</span>
              </label>
              <label className="field" style={{ flex: '1 1 150px' }}>
                <span>{t('admin.training.matcher')}</span>
                <select
                  value={params.matcher}
                  onChange={(event) =>
                    patch({ matcher: event.target.value as TrainingParams['matcher'] })
                  }
                >
                  <option value="auto">{t('admin.training.matcherAuto')}</option>
                  <option value="vocab_tree">{t('admin.training.matcherVocab')}</option>
                  <option value="sequential">{t('admin.training.matcherSequential')}</option>
                  <option value="exhaustive">{t('admin.training.matcherExhaustive')}</option>
                </select>
              </label>
              <label className="field" style={{ flex: '1 1 130px' }}>
                <span>{t('admin.training.imageResize')}</span>
                <input
                  type="number"
                  min={800}
                  max={8000}
                  step={200}
                  value={params.image_resize}
                  onChange={(event) => patch({ image_resize: Number(event.target.value) })}
                />
              </label>
              <label className="field" style={{ flex: '1 1 130px' }}>
                <span>{t('admin.training.trainResize')}</span>
                <input
                  type="number"
                  min={400}
                  max={8000}
                  step={200}
                  disabled={formal}
                  value={params.train_resize}
                  onChange={(event) => patch({ train_resize: Number(event.target.value) })}
                />
              </label>
              {params.toolchain === 'gsplat' && (
                <label className="field" style={{ flex: '1 1 180px' }}>
                  <span>{t('admin.training.gsplatFactor')}</span>
                  <select
                    value={params.data_factor}
                    onChange={(event) =>
                      patch({ data_factor: Number(event.target.value) as TrainingParams['data_factor'] })
                    }
                  >
                    <option value={1}>{t('admin.training.gsplatFactor1')}</option>
                    <option value={2}>{t('admin.training.gsplatFactor2')}</option>
                    <option value={4}>{t('admin.training.gsplatFactor4')}</option>
                  </select>
                  <span className="hint">{t('admin.training.gsplatFactorHint')}</span>
                </label>
              )}
            </div>
          )}

          <div className="divider" />

          <h4 style={{ marginBottom: 6 }}>{t('admin.training.preflightTitle')}</h4>
          {!selectedTask ? (
            <p className="small muted">{t('admin.training.preflightIdle')}</p>
          ) : preflightLoading && !preflight ? (
            <Spinner />
          ) : preflight ? (
            <>
              <div className="kv">
                {preflight.recipe === 'brush_detail' && <>
                  <dt>{lang === 'zh' ? '每点位训练步数' : 'Steps per checkpoint'}</dt>
                  <dd>OOOBrush {preflight.base_steps?.toLocaleString()} → gsplat {preflight.refinement_steps?.toLocaleString()}</dd>
                </>}
                <dt>{t('admin.training.photos')}</dt>
                <dd>{preflight.available_photo_count != null && preflight.available_photo_count > preflight.photo_count
                  ? t('admin.training.selectedFrames', { count: preflight.photo_count, total: preflight.available_photo_count })
                  : t('admin.training.preflightPhotos', { count: preflight.photo_count })}</dd>
                <dt>GPS</dt>
                <dd>{t('admin.training.preflightGps', { count: preflight.gps_photos })}</dd>
                <dt>{t('admin.training.preflightBlockCount')}</dt>
                <dd>{t('admin.training.preflightBlocks', { count: preflight.blocks.length })}</dd>
                <dt>{t('admin.training.blockGaussians')}</dt>
                <dd>
                  {t('admin.training.preflightGaussians', {
                    value: formatGaussians(preflight.estimated_gaussians_per_block),
                    budget: formatGaussians(preflight.gaussian_budget),
                  })}
                </dd>
              </div>

              <details style={{ marginTop: 6 }}>
                <summary className="small muted">{t('admin.training.plan')}</summary>
                <ul className="plain-list small">
                  {preflight.blocks.slice(0, 12).map((block) => (
                    <li key={block.key}>
                      <span className="mono">{block.key.replace(/^b/, '#')}</span> {block.name} ·{' '}
                      {block.photo_count} {t('admin.training.blockPhotos')}
                    </li>
                  ))}
                  {preflight.blocks.length > 12 && (
                    <li className="muted">
                      {t('admin.training.planMore', { count: preflight.blocks.length - 12 })}
                    </li>
                  )}
                </ul>
              </details>

              {Array.from(new Set([...preflight.warnings, ...preflight.command_warnings])).map(
                (warning) => (
                  <p key={warning} className="small warn-text">
                    ⚠️ {warning}
                  </p>
                ),
              )}
            </>
          ) : null}

          {preflightError ? <ErrorBox error={preflightError} /> : null}

          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 10 }}
            disabled={busy || !selectedTask || !preflight || Boolean(preflight.input_blocker) || preflight.blocks.length === 0}
            onClick={() => void start()}
          >
            <Icon name="play" size={15} /> {busy ? t('common.loading') : t('admin.training.start')}
          </button>
        </Card>

        <Card>
          <h3>{t('admin.training.env')}</h3>
          <div className="kv">
            <dt>{t('admin.training.mode')}</dt>
            <dd>
              {queue?.mode === 'real' ? (
                <Badge tone="ok">{t('admin.training.real')}</Badge>
              ) : (
                <Badge tone="warn">{t('admin.training.mock')}</Badge>
              )}
            </dd>
            <dt>COLMAP</dt>
            <dd>
              {queue?.colmap_configured ? (
                <Badge tone="ok">✓</Badge>
              ) : (
                <Badge tone="bad">{t('admin.training.colmapMissing')}</Badge>
              )}
            </dd>
            <dt>vocab_tree</dt>
            <dd>
              {queue?.vocab_tree_configured ? (
                <Badge tone="ok">✓</Badge>
              ) : (
                <Badge tone="warn">{t('admin.training.vocabMissing')}</Badge>
              )}
            </dd>
            <dt>{t('admin.training.trainerCommand')}</dt>
            <dd>
              {command?.configured ? (
                command.program_available === false ? (
                  <Badge tone="bad">{t('admin.training.commandProgramMissing')}</Badge>
                ) : (
                  <Badge tone="ok">✓</Badge>
                )
              ) : queue?.mode === 'real' ? (
                <Badge tone="bad">
                  {t('admin.training.commandMissing', { variable: command?.env_var ?? '—' })}
                </Badge>
              ) : (
                // mock mode never launches a trainer, so an unset template is
                // not a problem yet
                <Badge tone="warn">
                  {t('admin.training.commandMissingMock', { variable: command?.env_var ?? '—' })}
                </Badge>
              )}
              <div className="small muted mono">
                {command?.env_var ?? t('admin.training.commandNotSet')}
              </div>
            </dd>
            <dt>{t('admin.training.concurrency')}</dt>
            <dd>{queue?.max_concurrent ?? '—'}</dd>
            <dt>{t('admin.training.queuedRunning')}</dt>
            <dd>
              {queue?.queued ?? 0} / {queue?.running ?? 0}
            </dd>
            <dt>{t('admin.training.doneFailed')}</dt>
            <dd>
              {queue?.succeeded ?? 0} / {queue?.failed ?? 0}
            </dd>
          </div>
          <div className="divider" />
          <p className="hint training-path">
            {t('admin.training.adminOnly', {
              path: system?.data_dir ? `${system.data_dir}\\training` : t('admin.training.localPath'),
            })}
          </p>
          <Link className="btn btn-ghost sm" to="/admin/system">
            {t('admin.nav.system')}
          </Link>
        </Card>
      </div>

      <div className="run-list-head">
        <h2>{t('admin.training.recentRuns')}</h2>
        {Boolean(runs?.length) && <label className="run-search">
          <Icon name="search" size={16} />
          <input type="search" aria-label={t('admin.training.findRun')} placeholder={t('admin.training.findRun')}
            value={runFilter} onChange={event => setRunFilter(event.target.value)} />
        </label>}
      </div>
      {runsError ? <ErrorBox error={runsError} onRetry={reload} /> : null}
      {loading && !runs ? (
        <Spinner />
      ) : visibleRuns.length === 0 ? (
        runsError && !runs ? null : <EmptyState text={t(search ? 'admin.training.noMatches' : 'admin.training.empty')} />
      ) : (
        <div className="timeline">
          {visibleRuns.map((run) => (
            <RunCard
              key={run.id}
              run={run}
              open={expanded === run.id}
              onToggle={() => setExpanded(expanded === run.id ? null : run.id)}
              onCancel={() => void cancel(run)}
              onLog={() => setLogRunId(logRunId === run.id ? null : run.id)}
              showLog={logRunId === run.id}
              formatDuration={formatDuration}
              onDelete={() => {
                setDeleteFiles(false)
                setDeleteTarget(run)
              }}
              onRetried={async (message) => {
                setNotice(message)
                await Promise.all([reload(true), refreshSystem()])
              }}
            />
          ))}
        </div>
      )}

      <Modal
        open={deleteTarget !== null}
        title={t('admin.training.deleteTitle')}
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? t('common.loading') : t('admin.training.deleteConfirmButton')}
            </button>
          </>
        }
      >
        <p>{t('admin.training.deleteBody', { name: deleteTarget?.name ?? '' })}</p>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={deleteFiles}
            onChange={(event) => setDeleteFiles(event.target.checked)}
          />
          <span>{t('admin.training.deleteFiles')}</span>
        </label>
        <p className="small muted">
          {deleteFiles
            ? t('admin.training.deleteFilesYes', { path: deleteTarget?.output_path ?? '' })
            : t('admin.training.deleteFilesNo', { path: deleteTarget?.output_path ?? '' })}
        </p>
      </Modal>
    </>
  )
}

function RunCard({
  run,
  open,
  onToggle,
  onCancel,
  onLog,
  showLog,
  formatDuration,
  onDelete,
  onRetried,
}: {
  run: TrainingRun
  open: boolean
  onToggle: () => void
  onCancel: () => void
  onLog: () => void
  showLog: boolean
  formatDuration: (seconds: number | null | undefined) => string
  onDelete: () => void
  onRetried: (message: string) => Promise<void> | void
}) {
  const { t } = useI18n()
  const stageIndex = PIPELINE_STAGES.indexOf((run.stage ?? '') as (typeof PIPELINE_STAGES)[number])
  const hasPly = (run.artifacts ?? []).some((artifact) => artifact.kind === 'ply')

  return (
    <div className="run-item">
      <div className="head">
        <div>
          <strong>{run.name}</strong>
          <div className="small muted">
            #{run.id} · {formatDateTime(run.created_at)} · {run.created_by ?? t('common.admin')}
            {run.reuse_run_id ? ` · ${t('admin.training.reusedFrom', { run: run.reuse_run_id })}` : ''}
          </div>
        </div>
        <div className="row">
          <Badge tone={statusTone(run.status)}>{t(`training.status.${run.status}` as never)}</Badge>
          <span className="small muted">
            {run.stage && !['finished', 'failed', 'cancelled', 'queued'].includes(run.stage) ? t(`training.stage.${run.stage}` as never) : ''}
          </span>
        </div>
      </div>

      {(open || ['queued', 'running'].includes(run.status)) && <div className="run-progress">
        <ProgressBar value={run.progress} height={5} tone={run.status === 'failed' ? 'bad' : 'brand'} />
        <div className="stage-strip">
          {PIPELINE_STAGES.map((stage, index) => (
            <span
              key={stage}
              className={`stage-chip${stageIndex === index ? ' active' : ''}${
                stageIndex > index || run.status === 'succeeded' ? ' done' : ''
              }`}
            >
              {t(`training.stage.${stage}` as never)}
            </span>
          ))}
        </div>
      </div>}

      <div className="row between" style={{ marginTop: 8 }}>
        <span className="small muted">{run.message ?? ''}</span>
        <span className="small muted">
          {t('admin.training.photos')} {run.photo_count}
          {run.block_total
            ? ` · ${t('admin.training.blocks', { done: run.block_done, total: run.block_total })}`
            : ''}
          {' · '}
          {t('admin.training.duration')} {formatDuration(run.duration_seconds)}
        </span>
      </div>

      <div className="run-actions">
        {hasPly && (
          <Link className="btn btn-primary sm" to={`/admin/training/${run.id}/preview`}>
            <Icon name="cube" size={15} /> {t('admin.training.openPreview')}
          </Link>
        )}
        <button type="button" className="btn btn-ghost sm" aria-expanded={open} onClick={onToggle}>
          {open ? t('common.close') : t('admin.training.block')}
        </button>
        <button type="button" className="btn btn-ghost sm" aria-expanded={showLog} onClick={onLog}>
          {showLog ? t('admin.training.hideLog') : t('admin.training.log')}
        </button>
        {run.status === 'running' || run.status === 'queued' ? (
          <button type="button" className="btn btn-danger sm" onClick={onCancel}>
            {t('admin.training.cancel')}
          </button>
        ) : null}
        {run.status !== 'running' ? (
          <button type="button" className="btn btn-ghost sm" onClick={onDelete}>
            <Icon name="trash" size={15} /> {t('common.delete')}
          </button>
        ) : null}
      </div>
      {open && run.output_path && <p className="small muted mono training-path">{run.output_path}</p>}

      {open && <RunDetail runId={run.id} onRetried={onRetried} />}
      {showLog && <RunLog runId={run.id} />}
    </div>
  )
}

function RunDetail({
  runId,
  onRetried,
}: {
  runId: number
  onRetried: (message: string) => Promise<void> | void
}) {
  const { t } = useI18n()
  const [blockLogId, setBlockLogId] = useState<number | null>(null)
  const { data, error, loading, silentRefresh } = useAsync(
    () => api.trainingRun(runId),
    [runId],
  )

  usePolling(
    () => silentRefresh(),
    3_000,
    // Only worth polling while the run is actually moving
    Boolean(data) && (data?.status === 'running' || data?.status === 'queued'),
  )

  async function retry(block: TrainingBlock) {
    if (!window.confirm(t('admin.training.retryConfirm', { name: block.name }))) return
    const created = await api.retryTrainingBlock(block.id)
    await onRetried(t('admin.training.retryQueued', { name: created.name }))
  }

  if (error) return <ErrorBox error={error} />
  if (!data) return loading ? <Spinner /> : null

  return (
    <div className="run-detail">
      <div className="table-wrap">
        <table className="data-table compact">
          <thead>
            <tr>
              <th>{t('admin.training.block')}</th>
              <th>{t('admin.training.photos')}</th>
              <th>{t('admin.training.stage')}</th>
              <th>{t('table.progress')}</th>
              <th>{t('admin.training.blockGaussians')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.blocks.map((block) => (
              <tr key={block.id}>
                <td>
                  <strong>{block.name}</strong>
                  <div className="small muted mono">{block.key}</div>
                </td>
                <td>{block.photo_count}</td>
                <td>
                  <Badge tone={statusTone(block.status)}>
                    {t(`training.status.${block.status}` as never)}
                  </Badge>
                  <div className="small muted">
                    {block.stage ? t(`training.stage.${block.stage}` as never) : ''}
                  </div>
                </td>
                <td style={{ minWidth: 110 }}>
                  <ProgressBar value={block.progress} height={6} />
                  <span className="small muted">{Math.round(block.progress)}%</span>
                </td>
                <td className="small">
                  {formatGaussians(block.metrics?.gaussians ?? 0)}
                  <div className="small muted">{formatBytes(block.metrics?.size_bytes ?? 0)}</div>
                </td>
                <td>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-ghost sm"
                      onClick={() => setBlockLogId(blockLogId === block.id ? null : block.id)}
                    >
                      {blockLogId === block.id
                        ? t('admin.training.hideBlockLog')
                        : t('admin.training.blockLog')}
                    </button>
                    {block.status === 'failed' || block.status === 'skipped' ? (
                      <button
                        type="button"
                        className="btn btn-ghost sm"
                        onClick={() => void retry(block)}
                      >
                        <Icon name="retry" size={14} /> {t('admin.training.retryBlock')}
                      </button>
                    ) : null}
                  </div>
                  {block.message && <div className="small muted">{block.message}</div>}
                  {blockLogId === block.id && <BlockLog blockId={block.id} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 style={{ margin: '12px 0 6px' }}>{t('admin.training.artifacts')}</h4>
      {(data.artifacts ?? []).length === 0 ? (
        <p className="small muted">{t('admin.training.noArtifacts')}</p>
      ) : (
        <ul className="plain-list small">
          {data.artifacts?.map((artifact) => (
            <li key={artifact.path} className="row between" style={{ gap: 8 }}>
              <span>
                {artifact.kind === 'ply' ? <Icon name="cube" size={14} /> : <Icon name="file" size={14} />}{' '}
                {artifact.review_filename ? t('admin.training.reviewMedia') : artifact.kind === 'transform'
                  ? t('admin.training.artifactTransform')
                  : artifact.kind === 'manifest'
                    ? t('admin.training.artifactManifest')
                    : artifact.merged
                      ? t('admin.training.artifactMerged')
                      : t('admin.training.artifactBlock')}
                {': '}
                <span className="mono">{artifact.name}</span>{' '}
                <span className="muted">
                  {formatBytes(artifact.size_bytes)}
                  {artifact.gaussians ? ` · ${formatGaussians(artifact.gaussians)}` : ''}
                </span>
                {artifact.validation?.status === 'measured' && (
                  <span className="small"> · {t('admin.training.heldoutViews', {
                    n: artifact.validation.evaluated, total: artifact.validation.held_out,
                  })} · PSNR {artifact.validation.psnr_db} dB · P10 {artifact.validation.psnr_p10_db} dB
                    {artifact.validation.ssim != null && ` · SSIM ${artifact.validation.ssim.toFixed(3)}`}
                  </span>
                )}
                {artifact.validation?.status === 'unavailable' && (
                  <span className="small warn-text"> · {t('admin.training.validationUnavailable')}</span>
                )}
              </span>
              {artifact.review_filename && (
                <a className="btn btn-ghost sm" href={api.trainingReviewUrl(runId, artifact.review_filename)}
                  target="_blank" rel="noopener noreferrer">
                  {t(artifact.kind === 'comparison_video' ? 'admin.training.playMedia' : 'admin.training.viewMedia')}
                </a>
              )}
              {artifact.kind === 'ply' && (
                <Link className="btn btn-ghost sm" to={`/admin/training/${runId}/preview`}>
                  {t('admin.training.openPreview')}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function RunLog({ runId }: { runId: number }) {
  const { t } = useI18n()
  const { data, error, silentRefresh } = useAsync(() => api.trainingLog(runId, 400), [runId])
  // Keep polling while expanded, including after an empty response or a failed
  // initial request. A stable callback prevents parent refreshes resetting it.
  usePolling(silentRefresh, 2_000)
  if (error) return <ErrorBox error={error} />
  if (!data) return <Spinner />
  if (data.lines.length === 0) {
    return <p className="small muted">{t('admin.training.noLog')}</p>
  }
  return <pre className="log-view">{data.lines.join('\n')}</pre>
}

function BlockLog({ blockId }: { blockId: number }) {
  const { t } = useI18n()
  const { data, error, silentRefresh } = useAsync(() => api.trainingBlockLog(blockId, 300), [blockId])
  usePolling(silentRefresh, 2_000)
  if (error) return <ErrorBox error={error} />
  if (!data) return <Spinner />
  if (data.lines.length === 0) return <p className="small muted">{t('admin.training.noLog')}</p>
  return <pre className="log-view">{data.lines.join('\n')}</pre>
}
