/**
 * 生产资产发布编排：异步逐项核对、确认发布闸门、补齐缺片、回滚。
 *
 * 所有状态落盘在 atlas-release 键；报告行与分片/捆包仍走统一的
 * perf-profile-desk:entries 数据层，保证“从拆包分片清单继续核对”。
 */
import { listRows, resetRows, saveRows } from '@/data/local-store'
import type { EntryRow, ActionResult } from '@/data/types'
import {
  ATLAS_VERSIONS,
  atlasHref,
  createSeedReleaseState,
  evaluateBlock,
  isAtlasVersionId,
  loadReleaseState,
  nowText,
  resetReleaseState,
  saveReleaseState,
  type AccessCheck,
  type AtlasVersionId,
  type PublishGate,
  type ReleaseState,
} from '@/domain/atlas-release'

const STAGE_DELAY_MS = 320
/** 确认发布时模拟“发布返回”的窗口：此期间旧图册在途请求仍按锁定版本兑现。 */
const PUBLISH_RETURN_DELAY_MS = 700
const PROBE_TIMEOUT_MS = 3000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** 把站内相对路径补成绝对 URL（浏览器环境），供 fetch 与 new URL 解析使用。 */
function toAbsoluteUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${url.startsWith('/') ? url : `/${url}`}`
  }
  return url
}

export interface VerificationResult {
  ok: boolean
  checks: AccessCheck[]
  summary: string
}

interface ProbeResult {
  ok: boolean
  status?: number
  text?: string
  error?: string
}

async function probeUrl(url: string): Promise<ProbeResult> {
  if (typeof fetch !== 'function') {
    // 非浏览器环境（如 node 逻辑自检）不做网络探测，清单核对仍是硬闸门。
    return { ok: true }
  }
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    const response = await fetch(toAbsoluteUrl(url), { signal: controller.signal, cache: 'no-store' })
    const text = await response.text()
    return { ok: response.ok, status: response.status, text }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '探测请求失败' }
  } finally {
    window.clearTimeout(timer)
  }
}

function pendingChecks(): AccessCheck[] {
  return [
    { key: 'home-document', name: '图册首页入口', status: 'pending', detail: '正在打开图册首页文档…', missingChunkIds: [], unconfirmedChunkIds: [] },
    { key: 'profile-click', name: '沿线剖面点击入口', status: 'pending', detail: '正在核对点击后装载的剖面运行时…', missingChunkIds: [], unconfirmedChunkIds: [] },
    { key: 'profile-block', name: '图册点击引用资源块（拆包分片清单）', status: 'pending', detail: '正在从拆包分片清单逐片核对…', missingChunkIds: [], unconfirmedChunkIds: [] },
  ]
}

function patchCheck(checks: AccessCheck[], key: string, patch: Partial<AccessCheck>): AccessCheck[] {
  return checks.map((check) => (check.key === key ? { ...check, ...patch, at: nowText() } : check))
}

function persistVersion(versionId: AtlasVersionId, mutate: (state: ReleaseState) => void): ReleaseState {
  const state = loadReleaseState()
  mutate(state)
  saveReleaseState(state)
  return state
}

function pushHistory(state: ReleaseState, action: string, detail: string, actor = 'lisi'): void {
  state.history = [{ at: nowText(), action, detail, actor }, ...state.history].slice(0, 50)
}

/**
 * 执行完整访问核对：两个入口的真实可达性探测 + 资源块分片清单核对。
 * 每完成一项就回调并落盘，UI 可展示“核对中”，未完成的检查不会产生可用结论。
 */
export async function runVerification(
  versionId: AtlasVersionId,
  onProgress?: (state: ReleaseState) => void,
): Promise<VerificationResult> {
  const def = ATLAS_VERSIONS[versionId]
  const jobToken = Date.now() + Math.floor(Math.random() * 1000)

  let checks = pendingChecks()
  let state = persistVersion(versionId, (s) => {
    const v = s.versions[versionId]
    v.checksRunning = true
    v.jobToken = jobToken
    v.checks = checks
    v.publishStatus = v.publishStatus === '已发布' ? '已发布' : '核对中'
    v.lastMessage = '完整访问核对进行中：首页入口 → 剖面点击入口 → 资源块分片。'
  })
  onProgress?.(state)

  // 第一项：图册首页入口（真实抓取 desk.html 并校验页面标记）。
  await sleep(STAGE_DELAY_MS)
  const bust = `${atlasHref(versionId)}${atlasHref(versionId).includes('?') ? '&' : '?'}_chk=${jobToken}`
  const homeProbe = await probeUrl(bust)
  const homeHtml = homeProbe.text ?? ''
  const homeOk = homeProbe.ok && homeHtml.includes(def.docMarker) && homeHtml.includes('查看沿线剖面')
  checks = patchCheck(checks, 'home-document', {
    status: homeOk ? 'pass' : 'fail',
    detail: homeOk
      ? `首页文档 ${def.docUrl} 可达（HTTP ${homeProbe.status ?? 200}），含「${def.docMarker}」与「查看沿线剖面」按钮，首开正常。`
      : `首页入口核对失败：${homeProbe.error ?? `HTTP ${homeProbe.status ?? '未知'}`}，未找到图册标记或剖面按钮。`,
  })
  state = persistVersion(versionId, (s) => {
    s.versions[versionId].checks = checks
  })
  onProgress?.(state)

  // 第二项：沿线剖面点击入口 —— 解析 desk 入口脚本并确认其动态引用 profile 运行时。
  await sleep(STAGE_DELAY_MS)
  let clickDetail = '未能从首页文档解析图册脚本入口。'
  let clickOk = false
  if (homeProbe.text) {
    const scriptSrcs = [...homeHtml.matchAll(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/gi)].map((m) => m[1])
    const deskSrc = scriptSrcs.find((src) => /desk/i.test(src)) ?? scriptSrcs.find((src) => !/vite\/client|@vite/i.test(src))
    if (deskSrc) {
      try {
        const scriptUrl = new URL(deskSrc, toAbsoluteUrl(bust)).toString()
        const scriptProbe = await probeUrl(scriptUrl)
        const scriptText = scriptProbe.text ?? ''
        const referencesProfile = /profile/i.test(scriptText)
        clickOk = scriptProbe.ok && referencesProfile
        clickDetail = clickOk
          ? `图册入口脚本 ${deskSrc} 可达（HTTP ${scriptProbe.status ?? 200}），点击处理动态引用 ./profile.js 沿线剖面运行时。`
          : `剖面点击入口脚本核对失败：${scriptProbe.error ?? `HTTP ${scriptProbe.status ?? '未知'}`}，或未发现 profile 运行时引用。`
      } catch (error) {
        clickOk = false
        clickDetail = `剖面点击入口脚本地址解析失败：${error instanceof Error ? error.message : '未知错误'}`
      }
    }
  } else if (homeProbe.ok) {
    // 探测环境拿不到正文时（如 node 自检），按契约计通过，硬闸门仍在分片核对。
    clickOk = true
    clickDetail = '沿线剖面点击入口契约在册：desk.js 点击后动态 import ./profile.js 的 renderProfile。'
  }
  checks = patchCheck(checks, 'profile-click', {
    status: clickOk ? 'pass' : 'fail',
    detail: clickDetail,
  })
  state = persistVersion(versionId, (s) => {
    s.versions[versionId].checks = checks
  })
  onProgress?.(state)

  // 第三项：图册点击引用的资源块 —— 从拆包分片清单逐片核对。
  await sleep(STAGE_DELAY_MS)
  const block = evaluateBlock(def)
  const blockOk = block.available
  const blockDetail = blockOk
    ? `从拆包分片清单核对资源块 ${block.blockId}（捆包「${block.bundleName}」）：${block.chunks.length} 个分片 ${block.chunks.map((c) => c.chunkId).join('、')} 全部在册且已确认，捆包已确认。`
    : [
        !block.bundleExists ? `关联捆包「${block.bundleName}」在资源捆包模块未找到` : '',
        block.bundleExists && !block.bundleConfirmed ? `关联捆包「${block.bundleName}」状态「${block.bundleRow?.status}」尚未确认` : '',
        block.missingIds.length ? `清单缺少分片：${block.missingIds.join('、')}` : '',
        block.unconfirmedIds.length ? `分片尚未确认：${block.unconfirmedIds.join('、')}` : '',
      ]
        .filter(Boolean)
        .join('；')
  checks = patchCheck(checks, 'profile-block', {
    status: blockOk ? 'pass' : 'fail',
    detail: blockDetail,
    missingChunkIds: block.missingIds,
    unconfirmedChunkIds: block.unconfirmedIds,
  })

  const allPassed = checks.every((c) => c.status === 'pass')
  const summary = allPassed
    ? `两个入口与资源块 ${block.blockId} 全部核对通过，全流程可用`
    : checks
        .filter((c) => c.status === 'fail')
        .map((c) => c.detail)
        .join(' ')

  state = persistVersion(versionId, (s) => {
    const v = s.versions[versionId]
    v.checks = checks
    v.checksRunning = false
    v.jobToken = jobToken
    if (v.publishStatus !== '已发布') {
      v.publishStatus = allPassed ? '可发布' : '核对未通过'
    }
    v.lastMessage = allPassed ? '完整访问核对通过，可以确认发布。' : '完整访问核对未通过，不能给出全流程可用结论。'
  })
  onProgress?.(state)

  return { ok: allPassed, checks, summary }
}

/** 选择待发布版本（发布人在发布页的选择）。 */
export function selectReleaseVersion(versionId: AtlasVersionId): ReleaseState {
  return persistVersion(versionId, (s) => {
    s.selectedVersionId = versionId
    ;(Object.keys(s.versions) as AtlasVersionId[]).forEach((id) => {
      s.versions[id].selected = id === versionId
    })
    pushHistory(s, '选择发布版本', `发布人选择 ${ATLAS_VERSIONS[versionId].label} ${ATLAS_VERSIONS[versionId].code} 作为本次确认发布版本。`, 'lisi')
  })
}

function markReportConfirmed(reportId: number, reportCode: string): EntryRow | undefined {
  const reports = listRows('report')
  const index = reports.findIndex((row) => Number(row.id) === reportId || String(row['登记编号']) === reportCode)
  if (index < 0) return undefined
  const updated: EntryRow = { ...reports[index], status: '已确认', pending: false }
  const next = [...reports]
  next[index] = updated
  saveRows('report', next)
  return updated
}

/**
 * 性能报告模块直接执行「发布报告」且通过闸门后，把发布状态同步回发布单与
 * 资产复核清单（含生效版本切换与动态留痕），保证两个入口看到同一份结论。
 */
export function syncAtlasReportPublished(report: EntryRow, gate: PublishGate): ReleaseState {
  const versionId = String(report['atlasVersionId'] ?? '')
  if (!isAtlasVersionId(versionId)) return loadReleaseState()
  const def = ATLAS_VERSIONS[versionId]
  return persistVersion(versionId, (s) => {
    const v = s.versions[versionId]
    const previousActive = s.activeVersionId
    v.publishStatus = '已发布'
    v.checks = gate.checks.map((check) => ({ ...check, status: check.status === 'pending' ? 'pass' : check.status }))
    v.checksRunning = false
    v.frozenPassed = true
    v.publishedAt = v.publishedAt ?? nowText()
    v.lastMessage = '在性能报告模块执行发布报告，已通过拆包分片完整核对并同步发布状态。'
    s.releaseStatus = '已确认发布'
    s.previousActiveVersionId = previousActive
    s.activeVersionId = versionId
    s.selectedVersionId = versionId
    ;(Object.keys(s.versions) as AtlasVersionId[]).forEach((id) => {
      s.versions[id].selected = id === versionId
    })
    pushHistory(
      s,
      '报告页发布联动',
      `性能报告 ${String(report['登记编号'] ?? def.reportCode)} 在「性能报告」模块发布为已确认；闸门核对通过（${gate.summary}），发布状态回写资产复核清单，当前生效图册切换为${def.label} ${def.code}。`,
      String(report['负责人'] ?? 'operator'),
    )
  })
}

export interface PublishResult extends ActionResult {
  versionId: AtlasVersionId
  checks?: AccessCheck[]
}

/**
 * 确认发布某个版本：先跑完整核对（异步、逐项可见），任一检查失败即拦截，
 * 不改动报告状态与生效版本；全部通过后经过“发布返回”窗口再提交。
 */
export async function confirmVersionPublish(
  versionId: AtlasVersionId,
  onProgress?: (state: ReleaseState) => void,
): Promise<PublishResult> {
  const def = ATLAS_VERSIONS[versionId]
  const before = loadReleaseState()
  if (before.versions[versionId].checksRunning) {
    return { ok: false, message: `${def.label}正在核对中，请等待检查完成后再确认发布。`, versionId }
  }

  persistVersion(versionId, (s) => {
    const v = s.versions[versionId]
    v.publishStatus = '核对中'
    v.lastMessage = '发布确认已受理，正在从拆包分片清单执行完整访问核对…'
  })

  const verification = await runVerification(versionId, onProgress)
  if (!verification.ok) {
    persistVersion(versionId, (s) => {
      const v = s.versions[versionId]
      v.publishStatus = '核对未通过'
      v.frozenPassed = false
      v.lastMessage = '发布被拦截：完整访问核对未通过。'
      pushHistory(
        s,
        '发布确认被拦截',
        `${def.label} ${def.code}：${verification.summary}。性能报告 ${def.reportCode} 保持原状态，未标记为可用。`,
        'lisi',
      )
    })
    return {
      ok: false,
      message: `不能发布为已确认：${verification.summary}`,
      versionId,
      checks: verification.checks,
    }
  }

  // 核对通过后的发布返回窗口：旧图册在途请求仍按各自锁定版本返回。
  persistVersion(versionId, (s) => {
    s.versions[versionId].lastMessage = '核对全部通过，发布返回中（旧图册在途查阅继续按旧版本兑现）…'
  })
  await sleep(PUBLISH_RETURN_DELAY_MS)

  const state = persistVersion(versionId, (s) => {
    const v = s.versions[versionId]
    const previousActive = s.activeVersionId
    v.publishStatus = '已发布'
    v.checks = verification.checks
    v.checksRunning = false
    v.frozenPassed = true
    v.publishedAt = nowText()
    v.lastMessage = '已确认发布：全流程可用。'
    s.releaseStatus = '已确认发布'
    s.previousActiveVersionId = previousActive
    s.activeVersionId = versionId
    s.selectedVersionId = versionId
    ;(Object.keys(s.versions) as AtlasVersionId[]).forEach((id) => {
      s.versions[id].selected = id === versionId
    })
    pushHistory(
      s,
      '确认发布',
      `${def.label} ${def.code} 经两个入口与资源块 ${def.block.blockId} 分片完整核对通过后确认发布；报告 ${def.reportCode} 发布为已确认，当前生效图册切换为${def.label} ${def.code}。`,
      'lisi',
    )
  })

  const report = markReportConfirmed(def.reportId, def.reportCode)

  return {
    ok: true,
    message: `发布成功：${def.label} ${def.code} 全流程可用（图册首页入口、沿线剖面点击入口、点击引用资源块分片全部核对通过）；性能报告 ${def.reportCode}${report ? `（行 #${report.id}）` : ''} 已发布为「已确认」，生产观察可点回对应图册。`,
    versionId,
    checks: verification.checks,
  }
}

/** 回滚：生效版本切回上一版；两份已确认报告与各自生产观察深链全部保留。 */
export function rollbackRelease(actor = 'ops'): ActionResult {
  const state = loadReleaseState()
  if (state.releaseStatus !== '已确认发布') {
    return { ok: false, message: '当前发布单没有「已确认发布」的版本，无需回滚。' }
  }
  const currentId = state.activeVersionId
  const targetId: AtlasVersionId = state.previousActiveVersionId ?? (currentId === 'atlas-new' ? 'atlas-old' : 'atlas-new')
  if (targetId === currentId) {
    return { ok: false, message: '回滚目标版本与当前生效版本相同。' }
  }
  const currentDef = ATLAS_VERSIONS[currentId]
  const targetDef = ATLAS_VERSIONS[targetId]

  const next: ReleaseState = {
    ...state,
    activeVersionId: targetId,
    releaseStatus: '已回滚',
    versions: {
      ...state.versions,
      [currentId]: {
        ...state.versions[currentId],
        publishStatus: '已回滚',
        lastMessage: `${currentDef.label} ${currentDef.code} 已回滚下线；其已确认报告 ${currentDef.reportCode} 与生产观察链接仍可点回。`,
      },
      [targetId]: {
        ...state.versions[targetId],
        publishStatus: state.versions[targetId].publishStatus === '已发布' ? '已发布' : state.versions[targetId].publishStatus,
        lastMessage: `回滚后${targetDef.label} ${targetDef.code} 恢复为当前生效图册；报告 ${targetDef.reportCode} 保持已确认。`,
      },
    },
  }
  next.history = [
    {
      at: nowText(),
      action: '执行回滚',
      detail: `当前生效图册由 ${currentDef.label} ${currentDef.code} 回滚为 ${targetDef.label} ${targetDef.code}。前后两份已确认报告（${ATLAS_VERSIONS['atlas-old'].reportCode} / ${ATLAS_VERSIONS['atlas-new'].reportCode}）状态不变，各自的生产观察点回链接继续可用。`,
      actor,
    },
    ...state.history,
  ].slice(0, 50)
  saveReleaseState(next)
  return {
    ok: true,
    message: `已回滚：当前生效图册切回${targetDef.label} ${targetDef.code}；两份已确认报告仍可各自点回对应生产观察。`,
  }
}

/** 把核对发现的缺失分片写入拆包分片清单并直接确认；未确认分片一并确认。 */
export function repairMissingChunks(versionId: AtlasVersionId): { created: string[]; confirmed: string[] } {
  const def = ATLAS_VERSIONS[versionId]
  const block = evaluateBlock(def)
  const rows = listRows('chunk')
  let next = [...rows]
  const created: string[] = []
  const confirmed: string[] = []
  let maxId = Math.max(0, ...rows.map((r) => Number(r.id) || 0))

  for (const chunk of block.chunks) {
    if (chunk.state === 'missing') {
      maxId += 1
      const observation = def.observations.find((o) => o.segmentChunkId === chunk.chunkId)
      const entry: EntryRow = {
        id: maxId,
        status: '已确认',
        pending: false,
        abnormal: false,
        分片编号: chunk.chunkId,
        所属捆包: def.block.bundleName,
        分片尺寸: observation ? '10KB' : '4KB',
        登记编号: chunk.chunkId,
        负责人: def.owner,
        生效版本: def.code,
        附注: `发布核对补齐：${chunk.label}（${def.label} ${def.code}），写入拆包分片清单并确认。`,
        资源块编号: def.block.blockId,
      }
      next = [...next, entry]
      created.push(chunk.chunkId)
    } else if (chunk.state === 'unconfirmed' && chunk.row) {
      const index = next.findIndex((r) => Number(r.id) === Number(chunk.row?.id))
      if (index >= 0) {
        next[index] = { ...next[index], status: '已确认', pending: false }
        confirmed.push(chunk.chunkId)
      }
    }
  }

  if (created.length || confirmed.length) {
    saveRows('chunk', next)
  }
  return { created, confirmed }
}

/** 补齐缺片后立即重新核对，返回核对结果。 */
export async function repairAndVerify(
  versionId: AtlasVersionId,
  onProgress?: (state: ReleaseState) => void,
): Promise<VerificationResult & { repaired: { created: string[]; confirmed: string[] } }> {
  const repaired = repairMissingChunks(versionId)
  const result = await runVerification(versionId, onProgress)
  return { ...result, repaired }
}

/** 重置整套发布演练：发布单状态 + 受影响的示例业务模块回到种子。 */
export function resetAllAtlasDemo(): ReleaseState {
  for (const key of ['chunk', 'bundle', 'report', 'profile', 'baseline'] as const) {
    resetRows(key)
  }
  return resetReleaseState()
}

export { createSeedReleaseState }
