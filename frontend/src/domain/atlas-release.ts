/**
 * 生产资产（现场路线图册）发布核对领域逻辑。
 *
 * 一条生产图册发布单同时挂两个图册版本：
 *  - atlas-old：旧版图册 1.0.0，继续承接已经发出的查阅请求；
 *  - atlas-new：新版图册 2.0.0，发布人选择并确认后生效。
 *
 * 发布确认不能只看“图册首页能打开”：必须从「拆包分片清单」(chunk 模块)
 * 继续核对两个入口（图册首页入口、沿线剖面点击入口）以及图册点击
 * “查看沿线剖面”所引用的那块资源（profile block）的全部分片。
 *
 * 图册侧的查阅请求在受理时锁定版本（pinned version），发布切换生效版本
 * 不会让旧文档已经接受的查阅改拿新版资源。
 */
import { listRows, storageKey } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

export const ATLAS_RELEASE_KEY = 'perf-profile-desk:atlas-release:v1'

/** 图册查阅请求模拟的资源返回时长（毫秒），可由 ?delay= 覆盖，便于观察在途状态。 */
export const ATLAS_VIEW_DELAY_MS = 1000

export type AtlasVersionId = 'atlas-old' | 'atlas-new'

export interface AtlasObservation {
  /** 生产观察编号，对应路线上的一段（北坡 / 山脊 / 东谷）。 */
  id: string
  name: string
  start: number
  finish: number
  /** 该观察段内容所依赖的拆包分片编号。 */
  segmentChunkId: string
  note: string
}

export interface AtlasEntryDef {
  key: 'home-document' | 'profile-click'
  name: string
  description: string
  target: string
}

export interface AtlasProfileBlock {
  blockId: string
  name: string
  /** 对应资源捆包模块中的「捆包名称」。 */
  bundleName: string
  /** 块索引分片（块清单自身）。 */
  indexChunkId: string
  /** 块要求的全部分片编号（含各观察段分片与索引分片）。 */
  chunkIds: string[]
}

export interface AtlasVersionDef {
  id: AtlasVersionId
  /** 语义化版本号，与报告「覆盖版本 / 生效版本」一致。 */
  code: string
  /** 带新旧含义的展示名。 */
  label: string
  title: string
  /** 图册文档 URL（入口一：首开文档）。 */
  docUrl: string
  /** 首页探测需要在文档中命中的标记。 */
  docMarker: string
  entries: AtlasEntryDef[]
  block: AtlasProfileBlock
  observations: AtlasObservation[]
  /** 关联的性能报告登记编号 / 行 id。 */
  reportCode: string
  reportId: number
  /** 该版本的负责人（上线办理人）。 */
  owner: string
}

/** 两个图册版本的资源契约：需要哪些入口、哪个资源块、哪些分片、哪几份生产观察。 */
export const ATLAS_VERSIONS: Record<AtlasVersionId, AtlasVersionDef> = {
  'atlas-old': {
    id: 'atlas-old',
    code: '1.0.0',
    label: '旧版图册',
    title: '北岭步道 · 三段观察路线（旧版 1.0.0）',
    docUrl: '/desk.html?atlas=old',
    docMarker: '现场路线图册',
    entries: [
      {
        key: 'home-document',
        name: '图册首页入口',
        description: '生产图册文档首开（desk.html）与「查看沿线剖面」按钮所在页面',
        target: '/desk.html?atlas=old',
      },
      {
        key: 'profile-click',
        name: '沿线剖面点击入口',
        description: '点击「查看沿线剖面」后动态装载的 profile 沿线剖面运行时',
        target: './profile.js → renderProfile',
      },
    ],
    block: {
      blockId: 'BLK-ATLAS-LINE-V1',
      name: '北岭沿线剖面资源块（旧版）',
      bundleName: '北岭沿线剖面资源包（旧版1.0.0）',
      indexChunkId: 'CHUN-ATLAS-V1-04',
      chunkIds: ['CHUN-ATLAS-V1-01', 'CHUN-ATLAS-V1-02', 'CHUN-ATLAS-V1-03', 'CHUN-ATLAS-V1-04'],
    },
    observations: [
      { id: 'beipo', name: '北坡', start: 116, finish: 238, segmentChunkId: 'CHUN-ATLAS-V1-01', note: '旧版北坡观察段' },
      { id: 'shanji', name: '山脊', start: 238, finish: 351, segmentChunkId: 'CHUN-ATLAS-V1-02', note: '旧版山脊观察段' },
      { id: 'donggu', name: '东谷', start: 351, finish: 127, segmentChunkId: 'CHUN-ATLAS-V1-03', note: '旧版东谷观察段（首发缺片事故点）' },
    ],
    reportCode: 'REPO-ATLAS-OLD',
    reportId: 5,
    owner: 'wangwu',
  },
  'atlas-new': {
    id: 'atlas-new',
    code: '2.0.0',
    label: '新版图册',
    title: '北岭步道 · 三段观察路线（新版 2.0.0）',
    docUrl: '/desk.html?atlas=new',
    docMarker: '现场路线图册',
    entries: [
      {
        key: 'home-document',
        name: '图册首页入口',
        description: '新版生产图册文档首开（desk.html?atlas=new）',
        target: '/desk.html?atlas=new',
      },
      {
        key: 'profile-click',
        name: '沿线剖面点击入口',
        description: '新版点击「查看沿线剖面」后装载的 profile 沿线剖面运行时',
        target: './profile.js → renderProfile',
      },
    ],
    block: {
      blockId: 'BLK-ATLAS-LINE-V2',
      name: '北岭沿线剖面资源块（新版）',
      bundleName: '北岭沿线剖面资源包（新版2.0.0）',
      indexChunkId: 'CHUN-ATLAS-V2-04',
      chunkIds: ['CHUN-ATLAS-V2-01', 'CHUN-ATLAS-V2-02', 'CHUN-ATLAS-V2-03', 'CHUN-ATLAS-V2-04'],
    },
    observations: [
      { id: 'beipo', name: '北坡', start: 120, finish: 245, segmentChunkId: 'CHUN-ATLAS-V2-01', note: '新版北坡观察段（复核后里程）' },
      { id: 'shanji', name: '山脊', start: 245, finish: 360, segmentChunkId: 'CHUN-ATLAS-V2-02', note: '新版山脊观察段（复核后里程）' },
      { id: 'donggu', name: '东谷', start: 360, finish: 128, segmentChunkId: 'CHUN-ATLAS-V2-03', note: '新版东谷观察段（复核后里程）' },
    ],
    reportCode: 'REPO-ATLAS-NEW',
    reportId: 6,
    owner: 'lisi',
  },
}

export const ATLAS_VERSION_LIST: AtlasVersionDef[] = [ATLAS_VERSIONS['atlas-old'], ATLAS_VERSIONS['atlas-new']]

export function isAtlasVersionId(value: unknown): value is AtlasVersionId {
  return value === 'atlas-old' || value === 'atlas-new'
}

/** 生成图册可点回的深链：可带生产观察定位。 */
export function atlasHref(versionId: AtlasVersionId, observationId?: string): string {
  const short = versionId === 'atlas-old' ? 'old' : 'new'
  const params = new URLSearchParams({ atlas: short })
  if (observationId) params.set('observation', observationId)
  const base = (import.meta.env?.BASE_URL ?? '/') || '/'
  const prefix = base.endsWith('/') ? base : `${base}/`
  return `${prefix}desk.html?${params.toString()}`
}

function normalizeVersionToken(token: string | null | undefined): AtlasVersionId | null {
  if (!token) return null
  const t = token.trim().toLowerCase()
  if (t === 'old' || t === 'v1' || t === '1' || t === 'atlas-old' || t === '1.0.0') return 'atlas-old'
  if (t === 'new' || t === 'v2' || t === '2' || t === 'atlas-new' || t === '2.0.0') return 'atlas-new'
  return null
}

/** 从当前文档地址解析图册版本；显式参数优先，缺省取发布单当前生效版本，再缺省旧版。 */
export function resolveAtlasVersion(loc: Pick<Location, 'search' | 'hash'> = window.location): AtlasVersionDef {
  const search = new URLSearchParams(loc.search || '')
  const fromQuery = normalizeVersionToken(search.get('atlas') ?? search.get('version') ?? search.get('v'))
  if (fromQuery) return ATLAS_VERSIONS[fromQuery]

  const hash = loc.hash || ''
  const hashMatch = hash.match(/(?:atlas|version|v)=?(old|new|v1|v2|1\.0\.0|2\.0\.0|atlas-old|atlas-new)/i)
  const fromHash = normalizeVersionToken(hashMatch?.[1])
  if (fromHash) return ATLAS_VERSIONS[fromHash]

  const state = loadReleaseStateSafe()
  if (state && isAtlasVersionId(state.activeVersionId)) return ATLAS_VERSIONS[state.activeVersionId]
  return ATLAS_VERSIONS['atlas-old']
}

/** 解析地址里携带的生产观察编号，并校验它属于该版本。 */
export function parseObservationId(def: AtlasVersionDef, loc: Pick<Location, 'search' | 'hash'> = window.location): string | null {
  const search = new URLSearchParams(loc.search || '')
  const candidates = [search.get('observation'), search.get('obs')]
  const hash = loc.hash || ''
  const hashObs = hash.match(/(?:observation|obs)[=/]([a-z0-9-]+)/i)?.[1]
  if (hashObs) candidates.push(hashObs)
  const bareHash = hash.match(/^#\/?([a-z0-9-]+)$/i)?.[1]
  if (bareHash) candidates.push(bareHash)
  for (const candidate of candidates) {
    const id = (candidate ?? '').trim().toLowerCase()
    if (id && def.observations.some((o) => o.id === id)) return id
  }
  return null
}

export function resolveViewDelay(loc: Pick<Location, 'search'> = window.location): number {
  const raw = new URLSearchParams(loc.search || '').get('delay')
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : ATLAS_VIEW_DELAY_MS
}

/* ------------------------------------------------------------------ */
/* 拆包分片清单核对                                                      */
/* ------------------------------------------------------------------ */

export type ChunkState = 'missing' | 'unconfirmed' | 'available'

export interface ChunkCheck {
  chunkId: string
  label: string
  state: ChunkState
  status: string
  row?: EntryRow
  bundleMatched: boolean
}

export interface BlockEvaluation {
  versionId: AtlasVersionId
  blockId: string
  blockName: string
  bundleName: string
  bundleRow?: EntryRow
  bundleExists: boolean
  bundleConfirmed: boolean
  chunks: ChunkCheck[]
  missingIds: string[]
  unconfirmedIds: string[]
  /** 要求的分片在清单中全部存在（不要求状态）。 */
  complete: boolean
  /** 全部存在且均为「已确认」，所属捆包也已确认 —— 资源可以实际兑现。 */
  available: boolean
}

export function findChunkRow(chunkId: string, chunkRows: EntryRow[] = listRows('chunk')): EntryRow | undefined {
  return chunkRows.find(
    (row) => String(row['分片编号'] ?? '') === chunkId || String(row['登记编号'] ?? '') === chunkId,
  )
}

export function findBundleRow(bundleName: string, bundleRows: EntryRow[] = listRows('bundle')): EntryRow | undefined {
  const exact = bundleRows.find((row) => String(row['捆包名称'] ?? '') === bundleName)
  if (exact) return exact
  return bundleRows.find(
    (row) =>
      String(row['捆包名称'] ?? '').includes(bundleName) ||
      bundleName.includes(String(row['捆包名称'] ?? '')),
  )
}

/**
 * 从拆包分片清单核对图册点击引用的资源块：
 * 逐片检查是否在册、状态是否已确认、是否挂在对应捆包下。
 */
export function evaluateBlock(
  def: AtlasVersionDef,
  chunkRows: EntryRow[] = listRows('chunk'),
  bundleRows: EntryRow[] = listRows('bundle'),
): BlockEvaluation {
  const block = def.block
  const bundleRow = findBundleRow(block.bundleName, bundleRows)
  const chunks: ChunkCheck[] = block.chunkIds.map((chunkId) => {
    const row = findChunkRow(chunkId, chunkRows)
    const observation = def.observations.find((o) => o.segmentChunkId === chunkId)
    const label = observation ? `${observation.name}观察段` : '剖面块索引'
    if (!row) {
      return { chunkId, label, state: 'missing', status: '', bundleMatched: false }
    }
    const rowBundle = String(row['所属捆包'] ?? '')
    const bundleMatched = rowBundle === block.bundleName || rowBundle.includes(block.bundleName) || block.bundleName.includes(rowBundle)
    const status = String(row.status ?? '')
    return {
      chunkId,
      label,
      state: status === '已确认' ? 'available' : 'unconfirmed',
      status,
      row,
      bundleMatched,
    }
  })

  const missingIds = chunks.filter((c) => c.state === 'missing').map((c) => c.chunkId)
  const unconfirmedIds = chunks.filter((c) => c.state === 'unconfirmed').map((c) => c.chunkId)
  const bundleExists = Boolean(bundleRow)
  const bundleConfirmed = bundleRow?.status === '已确认'
  const complete = missingIds.length === 0
  const available = complete && unconfirmedIds.length === 0 && bundleConfirmed

  return {
    versionId: def.id,
    blockId: block.blockId,
    blockName: block.name,
    bundleName: block.bundleName,
    bundleRow,
    bundleExists,
    bundleConfirmed,
    chunks,
    missingIds,
    unconfirmedIds,
    complete,
    available,
  }
}

export type CheckStatus = 'pending' | 'pass' | 'fail'

export interface AccessCheck {
  key: string
  name: string
  status: CheckStatus
  detail: string
  missingChunkIds: string[]
  unconfirmedChunkIds: string[]
  at?: string
}

/** 纯清单核对生成的三项检查（首页入口按在册契约计 pass，真实可达性由异步核对补探）。 */
export function buildManifestChecks(def: AtlasVersionDef): AccessCheck[] {
  const block = evaluateBlock(def)
  const now = nowText()
  const home: AccessCheck = {
    key: 'home-document',
    name: '图册首页入口',
    status: 'pass',
    detail: `首页文档 ${def.docUrl} 在生产资产清单在册，首开可打开（${def.title}）。`,
    missingChunkIds: [],
    unconfirmedChunkIds: [],
    at: now,
  }

  const clickOk = block.available
  const clickDetail = clickOk
    ? `点击「查看沿线剖面」装载 profile 运行时，引用资源块 ${block.blockId} 的分片全部可兑现。`
    : block.missingIds.length
      ? `点击入口可装载，但引用资源块 ${block.blockId} 缺片：${block.missingIds.join('、')}，沿线剖面只能空白/缺段。`
      : `点击入口可装载，但资源块 ${block.blockId} 有分片尚未确认：${block.unconfirmedIds.join('、')}。`
  const click: AccessCheck = {
    key: 'profile-click',
    name: '沿线剖面点击入口',
    status: clickOk ? 'pass' : 'fail',
    detail: clickDetail,
    missingChunkIds: block.missingIds,
    unconfirmedChunkIds: block.unconfirmedIds,
    at: now,
  }

  const blockOk = block.available
  const blockDetail = blockOk
    ? `从拆包分片清单核对：资源块 ${block.blockId}（捆包「${block.bundleName}」）共 ${block.chunks.length} 个分片全部在册且已确认，捆包已确认。`
    : [
        !block.bundleExists ? `关联捆包「${block.bundleName}」在资源捆包模块未找到` : '',
        !block.bundleConfirmed && block.bundleExists ? `关联捆包「${block.bundleName}」状态为「${block.bundleRow?.status}」，尚未确认` : '',
        block.missingIds.length ? `缺失分片：${block.missingIds.join('、')}` : '',
        block.unconfirmedIds.length ? `未确认分片：${block.unconfirmedIds.join('、')}` : '',
      ]
        .filter(Boolean)
        .join('；')
  const blockCheck: AccessCheck = {
    key: 'profile-block',
    name: '图册点击引用资源块（拆包分片清单）',
    status: blockOk ? 'pass' : 'fail',
    detail: blockDetail,
    missingChunkIds: block.missingIds,
    unconfirmedChunkIds: block.unconfirmedIds,
    at: now,
  }

  return [home, click, blockCheck]
}

export interface PublishGate {
  ok: boolean
  checks: AccessCheck[]
  failures: AccessCheck[]
  summary: string
  block: BlockEvaluation
}

/** 发布报告动作使用的同步闸门：关联了图册版本的报告，发布前必须通过完整清单核对。 */
export function evaluatePublishGate(def: AtlasVersionDef): PublishGate {
  const checks = buildManifestChecks(def)
  const failures = checks.filter((c) => c.status === 'fail')
  const block = evaluateBlock(def)
  const ok = failures.length === 0
  const summary = ok
    ? `两个入口与资源块 ${block.blockId} 分片核对全部通过，全流程可用`
    : failures
        .map((c) => c.detail)
        .join(' ')
  return { ok, checks, failures, summary, block }
}

/* ------------------------------------------------------------------ */
/* 发布单状态（独立 localStorage 键，与业务记录键同源浏览器共享）          */
/* ------------------------------------------------------------------ */

export type VersionPublishStatus =
  | '待核对'
  | '核对中'
  | '核对未通过'
  | '可发布'
  | '已发布'
  | '已回滚'

export interface ObservationReadiness {
  observationId: string
  name: string
  segmentChunkId: string
  ready: boolean
  reason: string
}

export type ViewingRequestStatus = 'accepted' | 'loading' | 'fulfilled' | 'failed'

export interface ViewingRequestRecord {
  id: string
  versionId: AtlasVersionId
  versionCode: string
  versionLabel: string
  observationId?: string
  status: ViewingRequestStatus
  detail: string
  createdAt: string
  updatedAt: string
}

export interface ReleaseHistoryItem {
  at: string
  action: string
  detail: string
  actor?: string
}

export interface VersionReleaseState {
  versionId: AtlasVersionId
  selected: boolean
  publishStatus: VersionPublishStatus
  /** 最近一次完整核对的三项检查（含进行中的 pending 占位）。 */
  checks: AccessCheck[]
  checksRunning: boolean
  jobToken: number
  /** 发布确认时冻结的核对结论；只有它能让已发布报告显示“全流程可用”。 */
  frozenPassed: boolean | null
  publishedAt: string | null
  reportCode: string
  reportId: number
  lastMessage: string
}

export interface ReleaseState {
  schema: 1
  releaseId: string
  title: string
  owner: string
  /** 当前实际生效的图册版本（默认 /desk.html 不带参数时读取）。 */
  activeVersionId: AtlasVersionId
  /** 上一个生效版本，回滚目标。 */
  previousActiveVersionId: AtlasVersionId | null
  /** 发布人在发布页选择的待确认版本。 */
  selectedVersionId: AtlasVersionId
  releaseStatus: '进行中' | '已确认发布' | '已回滚'
  versions: Record<AtlasVersionId, VersionReleaseState>
  requests: ViewingRequestRecord[]
  history: ReleaseHistoryItem[]
  updatedAt: string
}

export function nowText(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function seedVersionState(def: AtlasVersionDef, init: Partial<VersionReleaseState>): VersionReleaseState {
  return {
    versionId: def.id,
    selected: def.id === 'atlas-new',
    publishStatus: '待核对',
    checks: [],
    checksRunning: false,
    jobToken: 0,
    frozenPassed: null,
    publishedAt: null,
    reportCode: def.reportCode,
    reportId: def.reportId,
    lastMessage: '',
    ...init,
  }
}

/** 首次打开时的叙事基线：旧版在线但东谷分片缺失（事故），新版资源齐备待发布。 */
export function createSeedReleaseState(): ReleaseState {
  return {
    schema: 1,
    releaseId: 'REL-ATLAS-20251209-01',
    title: '北岭步道图册双版本发布（旧版 1.0.0 / 新版 2.0.0）',
    owner: 'lisi（发布人） · wangwu（旧版值班）',
    activeVersionId: 'atlas-old',
    previousActiveVersionId: null,
    selectedVersionId: 'atlas-new',
    releaseStatus: '进行中',
    versions: {
      'atlas-old': seedVersionState(ATLAS_VERSIONS['atlas-old'], {
        selected: false,
        publishStatus: '已发布',
        frozenPassed: null,
        publishedAt: '2025-12-02 10:00:00',
        lastMessage: '旧版报告 REPO-ATLAS-OLD 已确认上线；当时未执行分片级完整核对。',
      }),
      'atlas-new': seedVersionState(ATLAS_VERSIONS['atlas-new'], {
        selected: true,
        publishStatus: '待核对',
        lastMessage: '新版资源已按拆包分片清单准备完毕，等待完整核对与确认发布。',
      }),
    },
    requests: [],
    history: [
      {
        at: '2025-12-02 10:00:00',
        action: '旧版报告确认',
        detail: 'REPO-ATLAS-OLD《北岭步道旧版图册沿线观察报告》发布为已确认，旧版图册 1.0.0 上线。',
        actor: 'wangwu',
      },
      {
        at: '2025-12-08 16:20:00',
        action: '双版本发布单建立',
        detail: 'REL-ATLAS-20251209-01 建立：发布人选择新版 2.0.0；旧版 1.0.0 继续承接线上查阅，两版本资源需同时可兑现。',
        actor: 'lisi',
      },
    ],
    updatedAt: '2025-12-08 16:20:00',
  }
}

function deepMergeState(seed: ReleaseState, parsed: Partial<ReleaseState>): ReleaseState {
  const merged: ReleaseState = {
    ...seed,
    ...parsed,
    schema: 1,
    versions: {
      'atlas-old': { ...seed.versions['atlas-old'], ...(parsed.versions?.['atlas-old'] ?? {}) },
      'atlas-new': { ...seed.versions['atlas-new'], ...(parsed.versions?.['atlas-new'] ?? {}) },
    },
    requests: Array.isArray(parsed.requests) ? parsed.requests : seed.requests,
    history: Array.isArray(parsed.history) ? parsed.history : seed.history,
  }
  return merged
}

/** 供图册运行时在无 window / 无键时安全读取。 */
export function loadReleaseStateSafe(): ReleaseState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(ATLAS_RELEASE_KEY)
    if (!raw) return null
    return deepMergeState(createSeedReleaseState(), JSON.parse(raw) as Partial<ReleaseState>)
  } catch {
    return null
  }
}

export function loadReleaseState(): ReleaseState {
  if (typeof window === 'undefined' || !window.localStorage) return createSeedReleaseState()
  const existing = loadReleaseStateSafe()
  if (existing) return existing
  const seed = createSeedReleaseState()
  saveReleaseState(seed)
  return seed
}

export function saveReleaseState(state: ReleaseState): void {
  state.updatedAt = nowText()
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(ATLAS_RELEASE_KEY, JSON.stringify(state))
  }
}

export function resetReleaseState(): ReleaseState {
  const seed = createSeedReleaseState()
  saveReleaseState(seed)
  return seed
}

/* ---------------- 图册查阅请求（版本锁定 + 在途可见） ---------------- */

export function startViewingRequest(
  versionId: AtlasVersionId,
  observationId?: string | null,
): ViewingRequestRecord {
  const def = ATLAS_VERSIONS[versionId]
  const state = loadReleaseState()
  const id = `VIEW-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  const record: ViewingRequestRecord = {
    id,
    versionId,
    versionCode: def.code,
    versionLabel: def.label,
    observationId: observationId ?? undefined,
    status: 'loading',
    detail: `旧文档受理查阅：请求在受理时锁定 ${def.label} ${def.code}，返回期间不切换版本。`,
    createdAt: nowText(),
    updatedAt: nowText(),
  }
  state.requests = [record, ...state.requests].slice(0, 30)
  saveReleaseState(state)
  return record
}

export function updateViewingRequest(id: string, patch: Partial<Pick<ViewingRequestRecord, 'status' | 'detail'>>): void {
  const state = loadReleaseState()
  const target = state.requests.find((r) => r.id === id)
  if (!target) return
  Object.assign(target, patch, { updatedAt: nowText() })
  saveReleaseState(state)
}

/** 资产复核清单：按份生产观察计算可办理结论。 */
export function buildObservationReadiness(def: AtlasVersionDef, block: BlockEvaluation = evaluateBlock(def)): ObservationReadiness[] {
  return def.observations.map((obs) => {
    const chunk = block.chunks.find((c) => c.chunkId === obs.segmentChunkId)
    const ready = chunk?.state === 'available'
    let reason: string
    if (ready) {
      reason = `分片 ${obs.segmentChunkId} 已在拆包清单确认，${obs.name}观察可实际兑现，可继续办理。`
    } else if (!chunk || chunk.state === 'missing') {
      reason = `缺少 ${obs.name} 段分片 ${obs.segmentChunkId}，沿线剖面该观察空白，暂不可办理。`
    } else {
      reason = `分片 ${obs.segmentChunkId} 状态为「${chunk.status || '未知'}」，尚未确认，暂不可办理。`
    }
    return { observationId: obs.id, name: obs.name, segmentChunkId: obs.segmentChunkId, ready, reason }
  })
}

/** 业务记录 localStorage 键（与 local-store 保持一致，便于监听跨页变化）。 */
export function entriesStorageKey(): string {
  return storageKey()
}
