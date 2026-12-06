import type {
  Checkpoint,
  CheckpointBoard,
  CheckpointCard,
  CheckpointDetail,
  CheckpointReviewDetail,
  CheckpointReviewItem,
  CheckpointReviewList,
  Metrics,
  Overview,
  Photo,
  PhotoPage,
  PhotoStatus,
  PlacementUpdate,
  ReviewStatus,
  Session,
  SystemInfo,
  Task,
  TaskDetail,
  TaskProgress,
  TrainingParams,
  TrainingPreview,
  TrainingPreflight,
  TrainingRun,
  TrainingRunDetail,
  SourceVideo,
  UploadResult,
} from './types'

const TOKEN_KEY = 'threedgs.token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * Send a request.
 *
 * Error messages are localized here: the api layer has no access to React
 * context, so I18nProvider pushes the current language in via setApiLanguage.
 */
let currentLang: 'zh' | 'en' = 'zh'

export function setApiLanguage(lang: 'zh' | 'en'): void {
  currentLang = lang
}

const MESSAGES = {
  zh: {
    sessionExpired: '登录已过期，请重新进入',
    badResponse: '返回内容无法解析',
    uploadFailed: '上传失败',
    network: '网络中断，请检查是否还连着校园网',
  },
  en: {
    sessionExpired: 'Session expired, please sign in again',
    badResponse: 'Could not parse the response',
    uploadFailed: 'Upload failed',
    network: 'Network lost — check your Wi-Fi connection',
  },
} as const

function msg(key: keyof (typeof MESSAGES)['zh']): string {
  return MESSAGES[currentLang][key]
}

export const UNAUTHORIZED_EVENT = 'threedgs:unauthorized'

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(path, { ...options, headers })
  } catch (error) {
    if (error instanceof TypeError) throw new ApiError(0, msg('network'))
    throw error
  }

  const adminLogin = path === '/api/auth/admin/login'
  const volunteerLogin = path === '/api/auth/volunteer/login'
  if (response.status === 401 && token && token === getToken() && !adminLogin && !volunteerLogin) {
    clearToken()
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    throw new ApiError(401, msg('sessionExpired'))
  }

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`
    try {
      const data = await response.json()
      if (typeof data?.detail === 'string') detail = data.detail
      else if (Array.isArray(data?.detail)) detail = data.detail.map((d: any) => d.msg).join('；')
    } catch {
      /* Response wasn't JSON; keep the default message */
    }
    if (response.status === 401 && currentLang === 'en') {
      if (adminLogin) detail = 'Incorrect administrator ID or password.'
      if (volunteerLogin) detail = 'Incorrect username or password.'
    }
    throw new ApiError(response.status, detail)
  }

  if (response.status === 204) return undefined as T
  const text = await response.text()
  return text ? (JSON.parse(text) as T) : (undefined as T)
}

function json(body: unknown): RequestInit {
  return { body: JSON.stringify(body) }
}

export const api = {
  // ---- auth
  adminLogin: (password: string, adminId?: number) =>
    request<Session>('/api/auth/admin/login', {
      method: 'POST',
      ...json(adminId ? { password, admin_id: adminId } : { password }),
    }),
  volunteerJoin: (accessCode: string, nickname: string) =>
    request<Session>('/api/auth/volunteer/join', {
      method: 'POST',
      ...json({ access_code: accessCode, nickname }),
    }),
  me: () => request<Session>('/api/auth/me'),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // ---- volunteer（点位级：一次接一个点位）
  board: () => request<CheckpointBoard>('/api/volunteer/board'),
  checkpointDetail: (id: number) => request<CheckpointDetail>(`/api/volunteer/checkpoints/${id}`),
  claimCheckpoint: (id: number) =>
    request<CheckpointCard>(`/api/volunteer/checkpoints/${id}/claim`, { method: 'POST' }),
  releaseCheckpoint: (id: number) =>
    request<{ ok: boolean }>(`/api/volunteer/checkpoints/${id}/release`, { method: 'POST' }),
  submitCheckpoint: (id: number) =>
    request<CheckpointCard>(`/api/volunteer/checkpoints/${id}/submit`, { method: 'POST' }),
  changeMyPassword: (current_password: string, password: string) =>
    request('/api/auth/volunteer/password', { method: 'PATCH', ...json({ current_password, password }) }),
  closeMyAccount: () => request<{ ok: boolean }>('/api/auth/volunteer/account', { method: 'DELETE' }),
  myPhotos: (limit = 80) => request<Photo[]>(`/api/volunteer/my/photos?limit=${limit}`),
  // The verdicts of photos already uploaded — the quality check runs in the
  // background, so the page polls this until nothing is left "checking"
  photoResults: async (ids: number[]) => {
    const results: UploadResult[] = []
    // The verdict endpoint returns at most 60 photos per request.
    for (let offset = 0; offset < ids.length; offset += 60) {
      results.push(...await request<UploadResult[]>(
        `/api/volunteer/photos?ids=${ids.slice(offset, offset + 60).join(',')}`,
      ))
    }
    return results
  },
  uploadVideos: (checkpointId: number, files: File[], onProgress?: (percent: number) => void) =>
    uploadWithProgress<{ videos: SourceVideo[] }>(`/api/volunteer/checkpoints/${checkpointId}/videos`, files, onProgress),
  replaceVideo: (checkpointId: number, id: number, replacement: number) =>
    request<SourceVideo>(`/api/admin/checkpoint-reviews/${checkpointId}/videos/${id}/replace/${replacement}`, { method: 'POST' }),
  retryVideo: (checkpointId: number, id: number) =>
    request<SourceVideo>(`/api/admin/checkpoint-reviews/${checkpointId}/videos/${id}/retry`, { method: 'POST' }),

  // ---- admin: overview
  overview: (includeArchived = false) =>
    request<Overview>(`/api/admin/overview?include_archived=${includeArchived}`),
  systemInfo: () => request<SystemInfo>('/api/admin/system'),
  metrics: () => request<Metrics>('/api/admin/metrics'),

  // ---- admin: 点位照片最终审核 + 试解算
  checkpointReviews: (status: string) =>
    request<CheckpointReviewList>(`/api/admin/checkpoint-reviews?status=${status}`),
  checkpointReview: (id: number) =>
    request<CheckpointReviewDetail>(`/api/admin/checkpoint-reviews/${id}?photo_limit=60`),
  reviewCheckpoint: (id: number, decision: 'approve' | 'return', note: string) =>
    request<CheckpointReviewItem>(`/api/admin/checkpoint-reviews/${id}/review`, {
      method: 'POST',
      ...json({ decision, note }),
    }),
  solveCheckpoint: (id: number) =>
    request<CheckpointReviewItem>(`/api/admin/checkpoint-reviews/${id}/solve`, { method: 'POST' }),
  changeAdminPassword: (current_password: string, password: string) =>
    request<{ admin_id: number }>('/api/auth/admin/password', {
      method: 'PATCH',
      ...json({ current_password, password }),
    }),

  // ---- admin: tasks
  listTasks: (includeArchived = true) =>
    request<TaskProgress[]>(`/api/admin/tasks?include_archived=${includeArchived}`),
  createTask: (payload: Partial<Task> & { name: string }) =>
    request<Task>('/api/admin/tasks', { method: 'POST', ...json(payload) }),
  taskDetail: (id: number) => request<TaskDetail>(`/api/admin/tasks/${id}`),
  patchTask: (id: number, payload: Partial<Task>) =>
    request<Task>(`/api/admin/tasks/${id}`, { method: 'PATCH', ...json(payload) }),
  deleteTask: (id: number) => request<{ ok: boolean }>(`/api/admin/tasks/${id}`, { method: 'DELETE' }),

  // ---- admin: checkpoints
  createCheckpoint: (taskId: number, payload: Partial<Checkpoint> & { name: string }) =>
    request<Checkpoint>(`/api/admin/tasks/${taskId}/checkpoints`, { method: 'POST', ...json(payload) }),
  bulkCheckpoints: (taskId: number, items: Partial<Checkpoint>[], mode: 'append' | 'replace') =>
    request<{ ok: boolean; created: number }>(`/api/admin/tasks/${taskId}/checkpoints/bulk`, {
      method: 'POST',
      ...json({ items, mode }),
    }),
  patchCheckpoint: (id: number, payload: Partial<Checkpoint>) =>
    request<Checkpoint>(`/api/admin/checkpoints/${id}`, { method: 'PATCH', ...json(payload) }),
  deleteCheckpoint: (id: number, purgePhotos = false) =>
    request<{ ok: boolean }>(
      `/api/admin/checkpoints/${id}?purge_photos=${purgePhotos}`,
      { method: 'DELETE' },
    ),
  uploadReference: (checkpointId: number, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<{ ok: boolean }>(`/api/admin/checkpoints/${checkpointId}/reference`, {
      method: 'POST',
      body: form,
    })
  },

  // ---- admin: photos
  photos: (params: {
    task_id?: number
    checkpoint_id?: number
    status?: PhotoStatus
    q?: string
    duplicates_only?: boolean
    limit?: number
    offset?: number
  }) => {
    const search = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
    })
    return request<PhotoPage>(`/api/admin/photos?${search.toString()}`)
  },
  reviewPhoto: (id: number, status: ReviewStatus, note?: string) =>
    request<Photo>(`/api/admin/photos/${id}`, { method: 'PATCH', ...json({ status, note }) }),
  deletePhoto: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/photos/${id}`, { method: 'DELETE' }),
  exportCsvUrl: (taskId: number) => {
    const base = `/api/admin/tasks/${taskId}/export.csv`
    const token = getToken()
    return token ? `${base}?token=${encodeURIComponent(token)}` : base
  },

  trainingReviewUrl: (runId: number, filename: string) => {
    const url = `/api/admin/training/${runId}/review-media/${encodeURIComponent(filename)}`
    const token = getToken()
    return token ? `${url}?token=${encodeURIComponent(token)}` : url
  },

  // ---- admin: training
  trainingRuns: (limit = 30) => request<TrainingRun[]>(`/api/admin/training?limit=${limit}`),
  trainingRun: (id: number) => request<TrainingRunDetail>(`/api/admin/training/${id}`),
  trainingPreflight: (taskId: number, params: Partial<TrainingParams> = {}, reuseRunId?: number) => {
    const query = new URLSearchParams({ task_id: String(taskId) })
    if (params.recipe) query.set('recipe', params.recipe)
    if (params.use_source_registered) query.set('use_source_registered', 'true')
    if (reuseRunId) query.set('reuse_run_id', String(reuseRunId))
    if (params.joint_checkpoint !== undefined) query.set('joint_checkpoint', String(params.joint_checkpoint))
    if (params.joint_task !== undefined) query.set('joint_task', String(params.joint_task))
    if (params.video_frame_limit) query.set('video_frame_limit', String(params.video_frame_limit))
    if (params.block_max_photos) query.set('block_max_photos', String(params.block_max_photos))
    // The trainer parameters decide which command template (and which of its
    // pitfalls) the preflight reports on
    if (params.toolchain) query.set('toolchain', params.toolchain)
    if (params.gsplat_strategy) query.set('gsplat_strategy', params.gsplat_strategy)
    if (params.data_factor) query.set('data_factor', String(params.data_factor))
    if (params.iterations) query.set('iterations', String(params.iterations))
    return request<TrainingPreflight>(`/api/admin/training/preflight?${query.toString()}`)
  },
  createTrainingRun: (payload: {
    task_id: number
    reuse_run_id?: number
    name?: string
    params?: Partial<TrainingParams>
  }) => request<TrainingRunDetail>('/api/admin/training', { method: 'POST', ...json(payload) }),
  cancelTrainingRun: (id: number) =>
    request<TrainingRunDetail>(`/api/admin/training/${id}/cancel`, { method: 'POST' }),
  /** Drop a run's record; `purgeFiles` also deletes data/training/runN. */
  deleteTrainingRun: (id: number, purgeFiles: boolean) =>
    request<{
      ok: boolean
      run_id: number
      files_deleted: boolean
      freed_bytes: number
      kept_at: string | null
    }>(`/api/admin/training/${id}?purge_files=${purgeFiles}`, { method: 'DELETE' }),
  trainingLog: (id: number, tail = 200) =>
    request<{ lines: string[]; path: string | null; total?: number }>(
      `/api/admin/training/${id}/log?tail=${tail}`,
    ),
  trainingBlockLog: (blockId: number, tail = 300) =>
    request<{ lines: string[]; path: string | null; total?: number; block_id: number }>(
      `/api/admin/training/blocks/${blockId}/log?tail=${tail}`,
    ),
  retryTrainingBlock: (blockId: number) =>
    request<TrainingRunDetail>(`/api/admin/training/blocks/${blockId}/retry`, { method: 'POST' }),
  trainingPreview: (runId: number, withRuns: number[] = []) =>
    request<TrainingPreview>(
      `/api/admin/training/${runId}/preview` +
        (withRuns.length ? `?with_runs=${withRuns.join(',')}` : ''),
    ),
  updateTrainingTransforms: (runId: number, placements: PlacementUpdate[]) =>
    request<{
      ok: boolean
      saved: number
      updated_at: string | null
      /** Omitted by the backend when an empty save is a no-op */
      manual?: number
      placement_count: number
    }>(`/api/admin/training/${runId}/transforms`, {
      method: 'PUT',
      ...json({ placements }),
    }),
  pruneSessions: () =>
    request<{ ok: boolean; removed: number }>('/api/admin/prune-sessions', { method: 'POST' }),

  // ---- admin: maintenance
  reveal: (payload: { photo_id?: number; task_id?: number; scope?: string; path?: string }) =>
    request<{ ok: boolean; path: string; command: string }>('/api/admin/reveal', {
      method: 'POST',
      ...json(payload),
    }),
  resetAll: (confirm: string) =>
    request<{
      ok: boolean
      tasks: number
      photos: number
      runs: number
      volunteer_sessions: number
      freed_bytes: number
    }>('/api/admin/reset', { method: 'POST', ...json({ confirm }) }),
}

/** Upload with progress events (fetch can't report upload progress, XHR can). */
function uploadWithProgress<T>(
  path: string,
  files: File[],
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const form = new FormData()
    files.forEach((file) => form.append('files', file))

    const xhr = new XMLHttpRequest()
    xhr.open('POST', path)
    const token = getToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T)
        } catch {
          reject(new ApiError(xhr.status, msg('badResponse')))
        }
        return
      }
      if (xhr.status === 401) {
        clearToken()
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
      }
      let detail = `${msg('uploadFailed')} (${xhr.status})`
      try {
        const data = JSON.parse(xhr.responseText)
        if (typeof data?.detail === 'string') detail = data.detail
      } catch {
        /* ignore */
      }
      reject(new ApiError(xhr.status, detail))
    }
    xhr.onerror = () => reject(new ApiError(0, msg('network')))
    xhr.send(form)
  })
}
