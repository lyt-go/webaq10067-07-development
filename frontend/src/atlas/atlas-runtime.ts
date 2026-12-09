/**
 * 生产图册（desk.html）沿线剖面运行时。
 *
 * 由根目录 profile.js 重新导出，保持 desk.js 中
 * `const { renderProfile } = await import('./profile.js')` 的既有契约。
 *
 * 关键不变量：一次查阅在点击受理时就固定图册版本（URL 显式参数或当时的
 * 生效版本），异步返回期间即使发布确认把生效版本切到另一版本，渲染仍使用
 * 受理时锁定的版本契约，绝不悄悄改拿新版资源。
 */
import {
  ATLAS_VERSIONS,
  evaluateBlock,
  parseObservationId,
  resolveAtlasVersion,
  resolveViewDelay,
  startViewingRequest,
  updateViewingRequest,
  type AtlasVersionDef,
  type BlockEvaluation,
} from '@/domain/atlas-release'

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function setButtonBusy(busy: boolean): void {
  const button = document.querySelector<HTMLButtonElement>('#open')
  if (!button) return
  button.disabled = busy
  button.textContent = busy ? '沿线剖面查阅中…' : '查看沿线剖面'
}

function renderLoading(container: HTMLElement, def: AtlasVersionDef): void {
  container.setAttribute('data-state', 'loading')
  container.setAttribute('data-atlas-version', def.id)
  container.innerHTML = `
    <div class="atlas-loading" data-testid="profile-loading" data-state="loading">
      <span class="atlas-spinner" aria-hidden="true"></span>
      <div>
        <p class="atlas-loading-title">正在查阅沿线剖面</p>
        <p class="atlas-loading-detail" data-testid="profile-pin-loading">
          本次请求已锁定 ${escapeHtml(def.label)} ${escapeHtml(def.code)}，正在核对资源块 ${escapeHtml(def.block.blockId)} 的拆包分片…
        </p>
      </div>
    </div>`
}

function renderMissing(container: HTMLElement, def: AtlasVersionDef, block: BlockEvaluation): void {
  container.setAttribute('data-state', 'missing')
  container.setAttribute('data-atlas-version', def.id)
  const problemChunks = block.chunks.filter((c) => c.state !== 'available')
  const items = problemChunks
    .map((chunk) => {
      const reason =
        chunk.state === 'missing'
          ? '拆包分片清单中缺少该分片'
          : `分片当前状态为「${escapeHtml(chunk.status || '未知')}」，尚未确认`
      return `<li class="missing-chunk-item" data-testid="missing-chunk-${escapeHtml(chunk.chunkId)}">
        <code>${escapeHtml(chunk.chunkId)}</code>
        <span class="missing-chunk-label">${escapeHtml(chunk.label)}</span>
        <span class="missing-chunk-reason">${reason}</span>
      </li>`
    })
    .join('')
  container.innerHTML = `
    <div class="atlas-panel atlas-missing" data-testid="profile-missing" data-state="missing" data-atlas-version="${def.id}">
      <h3>沿线剖面暂时无法完整显示</h3>
      <p class="atlas-panel-desc">
        图册点击引用的资源块「${escapeHtml(block.blockName)}」（${escapeHtml(block.blockId)}）
        未能从拆包分片清单兑现，因此沿线剖面出现空白/缺段：
      </p>
      <ul class="missing-chunk-list">${items}</ul>
      <p class="atlas-action-hint">
        请前往工作台「生产发布复核 → 资产复核清单」，从拆包分片清单补齐并确认上述分片后重试。
        仅图册首页可打开，不代表沿线剖面全流程可用。
      </p>
      <p class="atlas-pin-line" data-testid="profile-version-pin">
        本次查阅锁定版本：${escapeHtml(def.label)} ${escapeHtml(def.code)}（${escapeHtml(def.docUrl)}），返回期间不会切换到其他图册版本。
      </p>
    </div>`
}

function renderReady(container: HTMLElement, def: AtlasVersionDef, targetObservationId: string | null): void {
  container.setAttribute('data-state', 'ready')
  container.setAttribute('data-atlas-version', def.id)
  const items = def.observations
    .map((obs) => {
      const isTarget = obs.id === targetObservationId
      return `<li class="profile-segment${isTarget ? ' is-target' : ''}"
        data-testid="observation-row-${escapeHtml(obs.id)}"
        data-observation-id="${escapeHtml(obs.id)}"
        data-chunk-id="${escapeHtml(obs.segmentChunkId)}"
        data-atlas-version="${def.id}"
        ${isTarget ? 'aria-current="true" tabindex="-1"' : ''}>${escapeHtml(obs.name)}：${obs.start} 至 ${obs.finish} 米</li>`
    })
    .join('')
  container.innerHTML = `
    <div class="atlas-panel atlas-ready" data-testid="profile-result" data-state="ready" data-atlas-version="${def.id}">
      <p class="atlas-pin-badge" data-testid="profile-version-pin" data-atlas-version="${def.id}">
        版本已锁定：${escapeHtml(def.label)} ${escapeHtml(def.code)} · 受理时确定，不随发布切换
      </p>
      <ol class="profile-list" data-testid="profile-list">${items}</ol>
      <p class="atlas-profile-foot">
        资源块 ${escapeHtml(def.block.blockId)} 的 ${def.block.chunkIds.length} 个拆包分片全部核对通过 ·
        数据取自拆包分片清单（${escapeHtml(def.block.bundleName)}）
      </p>
    </div>`

  if (targetObservationId) {
    const target = container.querySelector<HTMLElement>(`[data-observation-id="${targetObservationId}"]`)
    // 等一帧让样式/布局生效后定位到报告点回的那份生产观察。
    requestAnimationFrame(() => {
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      target?.focus?.()
    })
  }
}

function renderError(container: HTMLElement, def: AtlasVersionDef, error: unknown): void {
  container.setAttribute('data-state', 'error')
  container.setAttribute('data-atlas-version', def.id)
  container.innerHTML = `
    <div class="atlas-panel atlas-error" data-testid="profile-error" data-state="error">
      <h3>沿线剖面查阅失败</h3>
      <p>${escapeHtml(error instanceof Error ? error.message : '资源返回异常')}</p>
      <p class="atlas-pin-line" data-testid="profile-version-pin">查阅仍锁定 ${escapeHtml(def.label)} ${escapeHtml(def.code)}。</p>
    </div>`
}

/**
 * 渲染沿线剖面。desk.js 在点击按钮后调用；地址带 observation 时由 desk.js 自动触发，
 * 实现性能报告/复核清单“点回对应生产观察”的定位。
 */
export async function renderProfile(
  container: HTMLElement | null = document.querySelector<HTMLElement>('#profile'),
  options: { observationId?: string | null } = {},
): Promise<void> {
  if (!container) return
  // 版本在请求受理的同一刻解析并闭包持有 —— 这是“旧文档查阅不改拿新版”的核心。
  const def = resolveAtlasVersion()
  const observationId = options.observationId ?? parseObservationId(def)
  const request = startViewingRequest(def.id, observationId)

  setButtonBusy(true)
  try {
    renderLoading(container, def)
    await sleep(resolveViewDelay())

    // 分片库存按当前清单读取（补片后可兑现），但版本契约始终是受理时锁定的 def。
    const block = evaluateBlock(def)
    if (!block.available) {
      renderMissing(container, def, block)
      updateViewingRequest(request.id, {
        status: 'failed',
        detail: `锁定 ${def.label} ${def.code}：资源块 ${def.block.blockId} 未齐备（缺片 ${block.missingIds.join('、') || '无'}；未确认 ${block.unconfirmedIds.join('、') || '无'}）。`,
      })
      return
    }

    renderReady(container, def, observationId)
    updateViewingRequest(request.id, {
      status: 'fulfilled',
      detail: `锁定 ${def.label} ${def.code}：${def.observations.length} 份生产观察资源全部兑现。`,
    })
  } catch (error) {
    renderError(container, def, error)
    updateViewingRequest(request.id, { status: 'failed', detail: error instanceof Error ? error.message : '查阅异常' })
  } finally {
    setButtonBusy(false)
  }
}

/** 供自动化/自检使用的只读句柄。 */
export const atlasRuntimeDebug = {
  versions: ATLAS_VERSIONS,
  resolveAtlasVersion,
  renderProfile,
}
