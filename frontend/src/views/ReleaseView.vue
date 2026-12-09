<template>
  <section class="page release-page" data-testid="release-page" data-release-id="state.releaseId">
    <header class="page-head">
      <div>
        <h2>生产资产发布 · 资产复核清单</h2>
        <p class="page-desc">
          针对生产图册的发布状态独立留痕。确认发布必须从「拆包分片清单」继续核对
          图册首页入口、沿线剖面点击入口，以及图册点击引用的资源块全部分片；
          只通过首页检查而沿线剖面缺片时，不能给出全流程可用结论。
        </p>
      </div>
      <div class="page-actions">
        <a class="btn" data-testid="open-atlas-default" :href="atlasDefaultHref" target="_blank" rel="noopener">打开当前生效图册</a>
        <button class="btn" data-testid="refresh-release" type="button" @click="refresh">刷新状态</button>
        <button class="btn ghost" data-testid="reset-release-demo" type="button" :disabled="busy !== ''" @click="resetDemo">
          重置发布演练
        </button>
      </div>
    </header>

    <div class="stat-row" data-testid="release-summary">
      <article class="stat-card">
        <span class="stat-label">发布单</span>
        <strong class="stat-value small">{{ state.releaseId }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">发布状态</span>
        <strong class="stat-value">
          <span class="release-badge" :data-status="state.releaseStatus" data-testid="release-status">{{ state.releaseStatus }}</span>
        </strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">当前生效图册</span>
        <strong class="stat-value small" data-testid="active-version">
          {{ activeDef.label }} {{ activeDef.code }}
        </strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">发布人 / 上线办理</span>
        <strong class="stat-value small">{{ state.owner }}</strong>
      </article>
    </div>

    <div class="conclusion-banner" :data-tone="conclusion.tone" data-testid="release-conclusion" :data-conclusion="conclusion.key">
      <span class="conclusion-mark">{{ conclusion.mark }}</span>
      <div>
        <strong data-testid="conclusion-title">{{ conclusion.title }}</strong>
        <p>{{ conclusion.detail }}</p>
      </div>
      <div class="conclusion-actions">
        <button
          class="btn primary"
          data-testid="confirm-publish"
          type="button"
          :disabled="busy !== '' || versionState(state.selectedVersionId).checksRunning"
          @click="publishSelected"
        >
          {{ busy === `publish-${state.selectedVersionId}` ? '发布返回中…' : `确认发布所选版本（${selectedDef.label} ${selectedDef.code}）` }}
        </button>
        <button
          class="btn danger"
          data-testid="rollback-release"
          type="button"
          :disabled="busy !== '' || state.releaseStatus !== '已确认发布'"
          @click="rollback"
        >
          回滚当前发布
        </button>
      </div>
    </div>

    <p v-if="message" class="release-message" :class="message.ok ? 'ok' : 'error-text'" data-testid="release-message" role="status">
      {{ message.text }}
    </p>

    <div class="version-grid">
      <article
        v-for="def in ATLAS_VERSION_LIST"
        :key="def.id"
        class="version-card"
        :class="{ selected: state.selectedVersionId === def.id }"
        :data-testid="`version-card-${def.id}`"
        :data-selected="state.selectedVersionId === def.id"
      >
        <header class="version-card-head">
          <label class="version-select">
            <input
              type="radio"
              name="release-version"
              :value="def.id"
              :checked="state.selectedVersionId === def.id"
              :data-testid="`select-${def.id}`"
              @change="selectVersion(def.id)"
            />
            <span>
              <strong>{{ def.label }} {{ def.code }}</strong>
              <small>{{ def.title }}</small>
            </span>
          </label>
          <span class="release-badge" :data-status="versionState(def.id).publishStatus" :data-testid="`publish-status-${def.id}`">
            {{ versionState(def.id).publishStatus }}
          </span>
        </header>

        <div class="version-links">
          <a class="link" :data-testid="`atlas-link-${def.id}`" :href="atlasHref(def.id)" target="_blank" rel="noopener">打开图册首页（入口一）</a>
          <a class="link" :data-testid="`atlas-profile-link-${def.id}`" :href="atlasHref(def.id, def.observations[0].id)" target="_blank" rel="noopener">直接打开沿线剖面</a>
          <RouterLink class="link" :data-testid="`chunk-list-link-${def.id}`" :to="{ path: '/chunk', query: { 所属捆包: def.block.bundleName } }">
            拆包分片清单（{{ def.block.chunkIds.length }} 片）
          </RouterLink>
        </div>

        <div class="report-line" :data-testid="`report-line-${def.id}`">
          性能报告
          <code>{{ def.reportCode }}</code>
          <span class="report-status" :data-status="reportStatusText(def.id)" :data-testid="`report-status-${def.id}`">{{ reportStatusText(def.id) }}</span>
          <a
            v-if="reportRow(def.id)"
            class="link"
            :data-testid="`report-observation-${def.reportId}`"
            :href="atlasHref(def.id, def.observations[0].id)"
            target="_blank"
            rel="noopener"
          >点回对应生产观察</a>
        </div>

        <div v-if="versionState(def.id).checksRunning" class="check-running" data-testid="check-running" :data-version="def.id">
          <span class="atlas-spinner small" aria-hidden="true"></span>
          正在逐项核对（首页入口 → 剖面点击入口 → 资源块分片），未完成的检查不会标记报告可用…
        </div>

        <ul class="check-list" :data-testid="`check-list-${def.id}`">
          <li
            v-for="check in displayChecks(def.id)"
            :key="check.key"
            class="check-item"
            :data-testid="`check-${def.id}-${check.key}`"
            :data-status="check.status"
          >
            <span class="check-icon" aria-hidden="true">{{ check.status === 'pass' ? '✓' : check.status === 'fail' ? '✕' : '…' }}</span>
            <div class="check-body">
              <strong>{{ check.name }}</strong>
              <p>{{ check.detail }}</p>
              <div v-if="check.missingChunkIds.length" class="chunk-chips">
                <code v-for="chunkId in check.missingChunkIds" :key="chunkId" :data-testid="`missing-chunk-${def.id}-${chunkId}`">{{ chunkId }}（缺失）</code>
              </div>
              <div v-if="check.unconfirmedChunkIds.length" class="chunk-chips">
                <code v-for="chunkId in check.unconfirmedChunkIds" :key="chunkId" :data-testid="`unconfirmed-chunk-${def.id}-${chunkId}`">{{ chunkId }}（未确认）</code>
              </div>
            </div>
          </li>
          <li v-if="!versionState(def.id).checks.length && !versionState(def.id).checksRunning" class="check-empty">
            尚未执行完整核对。点击「执行完整核对」将从拆包分片清单逐项检查两个入口与资源块。
          </li>
        </ul>

        <p v-if="versionState(def.id).frozenPassed === true && versionState(def.id).publishStatus === '已发布'"
           class="frozen-note ok" data-testid="report-usable" :data-version="def.id">
          已发布报告 {{ def.reportCode }} 的可用结论以发布时完成的核对为准（全流程可用）；此后重新核对进行中不会改变该结论。
        </p>
        <p v-else-if="versionState(def.id).frozenPassed === false && versionState(def.id).publishStatus === '核对未通过'"
           class="frozen-note bad" data-testid="publish-blocked-note" :data-version="def.id">
          核对未通过，发布确认已拦截：报告 {{ def.reportCode }} 未被标记为可用，生效版本未切换。
        </p>

        <div class="version-actions">
          <button
            class="btn"
            :data-testid="`verify-${def.id}`"
            type="button"
            :disabled="busy !== '' || versionState(def.id).checksRunning"
            @click="verify(def.id)"
          >
            {{ busy === `verify-${def.id}` ? '核对中…' : '执行完整核对' }}
          </button>
          <button
            v-if="liveBlock(def.id).missingIds.length || liveBlock(def.id).unconfirmedIds.length"
            class="btn warn"
            :data-testid="`repair-${def.id}`"
            type="button"
            :disabled="busy !== ''"
            @click="repairAndVerify(def.id)"
          >
            {{ busy === `repair-${def.id}` ? '补齐并核对中…' : '补齐缺片并重新核对' }}
          </button>
          <button
            class="btn primary"
            :data-testid="`confirm-${def.id}`"
            type="button"
            :disabled="busy !== '' || versionState(def.id).checksRunning"
            @click="publish(def.id)"
          >
            {{ busy === `publish-${def.id}` ? '发布返回中…' : '确认发布此版本' }}
          </button>
        </div>
      </article>
    </div>

    <section class="checklist-panel" data-testid="asset-checklist">
      <h3>资产复核清单 · 哪份生产观察已可继续办理</h3>
      <p class="panel-hint">
        结论实时来自拆包分片清单：每份观察段对应一个分片；分片在册且已确认即「可继续办理」。
        发布状态同时回写本清单，负责上线的操作员无需重新发起核对即可判断。
      </p>
      <div class="table-scroll">
        <table class="data-table checklist-table">
          <thead>
            <tr>
              <th>图册版本</th>
              <th>生产观察</th>
              <th>对应分片</th>
              <th>分片清单状态</th>
              <th>办理结论</th>
              <th>点回观察</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="group in checklist" :key="group.def.id">
              <tr class="checklist-group-row">
                <td colspan="6">
                  <strong>{{ group.def.label }} {{ group.def.code }}</strong>
                  <span class="group-block">资源块 {{ group.def.block.blockId }} · 整包{{ group.block.available ? '核对通过' : '未齐备' }}</span>
                </td>
              </tr>
              <tr
                v-for="row in group.rows"
                :key="`${group.def.id}-${row.obs.id}`"
                :data-testid="`checklist-row-${group.def.id}-${row.obs.id}`"
                :data-ready="row.ready"
              >
                <td>{{ group.def.label }} {{ group.def.code }}</td>
                <td>{{ row.obs.name }}（{{ row.obs.start }} 至 {{ row.obs.finish }} 米）</td>
                <td><code>{{ row.obs.segmentChunkId }}</code></td>
                <td>{{ chunkStateText(row.chunk) }}</td>
                <td>
                  <span
                    class="ready-badge"
                    :class="row.ready ? 'ready' : 'blocked'"
                    :data-testid="row.ready ? `ready-${group.def.id}-${row.obs.id}` : `blocked-${group.def.id}-${row.obs.id}`"
                  >
                    {{ row.ready ? '可继续办理' : '暂不可办理' }}
                  </span>
                  <span class="ready-reason">{{ row.reason }}</span>
                </td>
                <td>
                  <a
                    class="link"
                    :data-testid="`observation-link-${group.def.id}-${row.obs.id}`"
                    :href="atlasHref(group.def.id, row.obs.id)"
                    target="_blank"
                    rel="noopener"
                  >打开该生产观察</a>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <div class="side-panels">
      <section class="request-panel" data-testid="viewing-requests">
        <h3>图册查阅请求（版本锁定记录）</h3>
        <p class="panel-hint">旧图册已受理的查阅在此留痕；请求按受理时版本兑现，发布切换不改变其版本。</p>
        <ul v-if="state.requests.length" class="request-list">
          <li v-for="req in state.requests" :key="req.id" class="request-item" :data-testid="`request-${req.id}`" :data-status="req.status">
            <div class="request-head">
              <code>{{ req.id }}</code>
              <span class="release-badge" :data-status="req.status">{{ requestStatusText(req.status) }}</span>
            </div>
            <p>{{ req.versionLabel }} {{ req.versionCode }}<template v-if="req.observationId"> · 观察 {{ req.observationId }}</template></p>
            <p class="request-detail">{{ req.detail }}</p>
            <small>{{ req.createdAt }}</small>
          </li>
        </ul>
        <p v-else class="empty-inline">暂无图册查阅请求。在图册点击「查看沿线剖面」后，请求会立即按当时版本锁定并显示在这里。</p>
      </section>

      <section class="history-panel" data-testid="release-history">
        <h3>发布动态</h3>
        <ol class="history-list">
          <li v-for="(item, index) in state.history" :key="`${item.at}-${index}`" class="history-item">
            <div class="history-head">
              <strong>{{ item.action }}</strong>
              <small>{{ item.at }} · {{ item.actor ?? 'operator' }}</small>
            </div>
            <p>{{ item.detail }}</p>
          </li>
        </ol>
      </section>
    </div>

    <footer class="page-foot">
      <span>发布状态保存在本机浏览器（{{ releaseKey }}）；业务记录走统一数据层，可在各模块继续核对与流转。</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  ATLAS_VERSION_LIST,
  ATLAS_VERSIONS,
  ATLAS_RELEASE_KEY,
  atlasHref,
  buildObservationReadiness,
  evaluateBlock,
  loadReleaseState,
  entriesStorageKey,
  type AccessCheck,
  type AtlasVersionId,
  type AtlasVersionDef,
  type BlockEvaluation,
  type ChunkCheck,
  type ReleaseState,
  type VersionReleaseState,
  type ViewingRequestStatus,
} from '@/domain/atlas-release'
import {
  confirmVersionPublish,
  repairAndVerify as repairAndVerifyService,
  resetAllAtlasDemo,
  rollbackRelease,
  runVerification,
  selectReleaseVersion,
} from '@/atlas/release-service'

const state = ref<ReleaseState>(loadReleaseState())
const busy = ref('')
const message = ref<{ ok: boolean; text: string } | null>(null)
const tick = ref(0)
let pollTimer: number | undefined

const releaseKey = ATLAS_RELEASE_KEY
const atlasDefaultHref = computed(() => atlasHref(state.value.activeVersionId))
const activeDef = computed<AtlasVersionDef>(() => ATLAS_VERSIONS[state.value.activeVersionId])
const selectedDef = computed<AtlasVersionDef>(() => ATLAS_VERSIONS[state.value.selectedVersionId])

function versionState(id: AtlasVersionId): VersionReleaseState {
  return state.value.versions[id]
}

function displayChecks(id: AtlasVersionId): AccessCheck[] {
  return versionState(id).checks
}

function liveBlock(id: AtlasVersionId): BlockEvaluation {
  void tick.value
  return evaluateBlock(ATLAS_VERSIONS[id])
}

const reportRows = ref<EntryRow[]>([])
function refreshReportRows(): void {
  reportRows.value = listRows('report')
}
function reportRow(id: AtlasVersionId): EntryRow | undefined {
  const def = ATLAS_VERSIONS[id]
  return reportRows.value.find((row) => Number(row.id) === def.reportId || String(row['登记编号']) === def.reportCode)
}
function reportStatusText(id: AtlasVersionId): string {
  return String(reportRow(id)?.status ?? versionState(id).publishStatus)
}

interface ChecklistGroup {
  def: AtlasVersionDef
  block: BlockEvaluation
  rows: { obs: AtlasVersionDef['observations'][number]; chunk: ChunkCheck; ready: boolean; reason: string }[]
}

const checklist = computed<ChecklistGroup[]>(() => {
  void tick.value
  return ATLAS_VERSION_LIST.map((def) => {
    const block = evaluateBlock(def)
    const readiness = new Map(buildObservationReadiness(def, block).map((item) => [item.observationId, item]))
    const rows = def.observations.map((obs) => {
      const chunk = block.chunks.find((c) => c.chunkId === obs.segmentChunkId) as ChunkCheck
      const readinessItem = readiness.get(obs.id)
      return {
        obs,
        chunk,
        ready: readinessItem?.ready ?? false,
        reason: readinessItem?.reason ?? '',
      }
    })
    return { def, block, rows }
  })
})

const conclusion = computed(() => {
  const id = state.value.selectedVersionId
  const v = state.value.versions[id]
  const def = ATLAS_VERSIONS[id]
  const latest = v.checks
  const hasPending = v.checksRunning || latest.some((c) => c.status === 'pending') || busy.value === `verify-${id}` || busy.value === `publish-${id}` || busy.value === `repair-${id}`

  if (busy.value === `publish-${id}` || v.publishStatus === '核对中') {
    return {
      key: 'checking',
      tone: 'pending',
      mark: '…',
      title: '完整访问核对进行中，尚未形成全流程可用结论',
      detail: `正在对${def.label} ${def.code} 执行两个入口与资源块分片核对；检查未完成前，报告不会被标记为可用，生效版本也不会切换。`,
    }
  }
  if (v.publishStatus === '已发布' && v.frozenPassed === true && !hasPending) {
    return {
      key: 'pass',
      tone: 'pass',
      mark: '✓',
      title: `${def.label} ${def.code}：全流程可用（已确认发布）`,
      detail: '图册首页入口、沿线剖面点击入口与点击引用资源块的拆包分片全部核对通过；关联性能报告已发布为「已确认」，生产观察可点回。',
    }
  }
  if (latest.length && latest.some((c) => c.status === 'fail')) {
    const failed = latest.filter((c) => c.status === 'fail').map((c) => c.name).join('、')
    return {
      key: 'fail',
      tone: 'fail',
      mark: '✕',
      title: '不能给出全流程可用结论：完整访问核对未通过',
      detail: `未通过项：${failed}。仅首页检查通过而沿线剖面资源块缺片时，发布确认会被拦截，报告不得发布为已确认。`,
    }
  }
  if (v.publishStatus === '核对未通过' || v.frozenPassed === false) {
    return {
      key: 'fail',
      tone: 'fail',
      mark: '✕',
      title: '发布已拦截：沿线剖面资源不完整',
      detail: v.lastMessage || '请按清单补齐拆包分片并重新核对后再确认发布。',
    }
  }
  return {
    key: 'idle',
    tone: 'idle',
    mark: '?',
    title: '等待完整访问核对',
    detail: `选择${def.label} ${def.code} 后点击「执行完整核对」或「确认发布所选版本」；核对范围从拆包分片清单出发，覆盖两个入口与图册点击引用的资源块。`,
  }
})

function chunkStateText(chunk: ChunkCheck): string {
  if (chunk.state === 'available') return `在册 · ${chunk.status}`
  if (chunk.state === 'unconfirmed') return `在册 · ${chunk.status || '未确认'}`
  return '清单缺失'
}

function requestStatusText(status: ViewingRequestStatus): string {
  return { accepted: '已受理', loading: '查阅在途', fulfilled: '已兑现', failed: '未兑现' }[status]
}

function refresh(): void {
  state.value = loadReleaseState()
  tick.value += 1
  refreshReportRows()
}

function onStorage(event: StorageEvent): void {
  if (event.key === ATLAS_RELEASE_KEY || event.key === entriesStorageKey() || event.key === null) {
    refresh()
  }
}

async function selectVersion(id: AtlasVersionId): Promise<void> {
  state.value = selectReleaseVersion(id)
  message.value = { ok: true, text: `已选择${ATLAS_VERSIONS[id].label} ${ATLAS_VERSIONS[id].code} 作为本次确认发布版本。` }
}

async function verify(id: AtlasVersionId): Promise<void> {
  busy.value = `verify-${id}`
  message.value = null
  try {
    const result = await runVerification(id, (next) => {
      state.value = next
    })
    refresh()
    message.value = {
      ok: result.ok,
      text: result.ok
        ? `${ATLAS_VERSIONS[id].label} ${ATLAS_VERSIONS[id].code} 完整核对通过：${result.summary}。`
        : `${ATLAS_VERSIONS[id].label} ${ATLAS_VERSIONS[id].code} 核对未通过：${result.summary}`,
    }
  } catch (error) {
    message.value = { ok: false, text: error instanceof Error ? error.message : '核对失败' }
  } finally {
    busy.value = ''
    refresh()
  }
}

async function publish(id?: AtlasVersionId): Promise<void> {
  const versionId = id ?? state.value.selectedVersionId
  busy.value = `publish-${versionId}`
  message.value = null
  try {
    const result = await confirmVersionPublish(versionId, (next) => {
      state.value = next
    })
    refresh()
    message.value = { ok: result.ok, text: result.message }
  } catch (error) {
    message.value = { ok: false, text: error instanceof Error ? error.message : '发布失败' }
  } finally {
    busy.value = ''
    refresh()
  }
}

async function publishSelected(): Promise<void> {
  await publish(state.value.selectedVersionId)
}

function rollback(): void {
  if (!window.confirm('确认回滚当前发布？生效图册将切回上一版本；两份已确认报告及生产观察链接会保留。')) return
  busy.value = 'rollback'
  try {
    const result = rollbackRelease('operator-zhou（另一操作员）')
    refresh()
    message.value = { ok: result.ok, text: result.message }
  } finally {
    busy.value = ''
  }
}

async function repairAndVerify(id: AtlasVersionId): Promise<void> {
  busy.value = `repair-${id}`
  message.value = null
  try {
    const result = await repairAndVerifyService(id, (next) => {
      state.value = next
    })
    refresh()
    const repairedText = [
      result.repaired.created.length ? `补齐分片 ${result.repaired.created.join('、')}` : '',
      result.repaired.confirmed.length ? `确认分片 ${result.repaired.confirmed.join('、')}` : '',
    ]
      .filter(Boolean)
      .join('；')
    message.value = {
      ok: result.ok,
      text: `${repairedText ? `${repairedText}。` : ''}核对结果：${result.summary}`,
    }
  } catch (error) {
    message.value = { ok: false, text: error instanceof Error ? error.message : '补齐核对失败' }
  } finally {
    busy.value = ''
    refresh()
  }
}

function resetDemo(): void {
  if (!window.confirm('重置发布演练？将恢复发布单初始状态与图册相关示例分片/报告（旧版缺片事故基线）。')) return
  busy.value = 'reset'
  try {
    state.value = resetAllAtlasDemo()
    refresh()
    message.value = { ok: true, text: '已重置为双版本发布初始基线：旧版东谷分片缺失，新版齐备待发布。' }
  } finally {
    busy.value = ''
  }
}

onMounted(() => {
  refresh()
  pollTimer = window.setInterval(refresh, 1000)
  window.addEventListener('storage', onStorage)
})

onUnmounted(() => {
  if (pollTimer !== undefined) window.clearInterval(pollTimer)
  window.removeEventListener('storage', onStorage)
})
</script>

<style scoped>
.release-page {
  --release-green: #173c32;
  --release-green-2: #1f6f54;
}
.stat-value.small { font-size: 15px; line-height: 1.4; font-family: inherit; font-weight: 700; }
.release-badge {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  background: #eef2f7;
  color: #475569;
  white-space: nowrap;
}
.release-badge[data-status='已发布'],
.release-badge[data-status='已兑现'] { background: #dce9cc; color: #163e32; }
.release-badge[data-status='核对中'],
.release-badge[data-status='查阅在途'],
.release-badge[data-status='已受理'],
.release-badge[data-status='进行中'] { background: #e3edff; color: #1d4ed8; }
.release-badge[data-status='核对未通过'],
.release-badge[data-status='未兑现'],
.release-badge[data-status='暂不可办理'] { background: #fbe9e6; color: #b42318; }
.release-badge[data-status='已回滚'] { background: #f3e8d8; color: #8a5a17; }
.release-badge[data-status='待核对'] { background: #eef2f7; color: #475569; }

.conclusion-banner {
  display: flex;
  align-items: center;
  gap: 16px;
  background: #fff;
  border: 1px solid var(--border);
  border-left: 6px solid #94a3b8;
  border-radius: 12px;
  padding: 16px 18px;
  margin: 16px 0;
}
.conclusion-banner[data-tone='pass'] { border-left-color: #1f7a4d; background: #f1f8f3; }
.conclusion-banner[data-tone='fail'] { border-left-color: #b42318; background: #fdf3f2; }
.conclusion-banner[data-tone='pending'] { border-left-color: #1d4ed8; background: #f2f6ff; }
.conclusion-mark {
  width: 42px; height: 42px; flex: 0 0 42px;
  display: grid; place-items: center;
  border-radius: 50%;
  background: #e2e8f0; color: #334155;
  font-size: 22px; font-weight: 800;
}
.conclusion-banner[data-tone='pass'] .conclusion-mark { background: #1f7a4d; color: #fff; }
.conclusion-banner[data-tone='fail'] .conclusion-mark { background: #b42318; color: #fff; }
.conclusion-banner[data-tone='pending'] .conclusion-mark { background: #1d4ed8; color: #fff; }
.conclusion-banner strong { font-size: 16px; }
.conclusion-banner p { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
.conclusion-actions { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; }
.btn.danger { background: #fff; border-color: #e4b7ad; color: #b42318; }
.btn.danger:hover:not(:disabled) { background: #fbe9e6; }
.btn.warn { background: #fff7ec; border-color: #ecd9bd; color: #8a5a17; }
.release-message { padding: 10px 14px; border-radius: 8px; font-size: 13px; margin: 0 0 14px; }
.release-message.ok { background: #eef7f0; border: 1px solid #bfe3cb; color: #166534; }

.version-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; margin-bottom: 20px; }
.version-card {
  background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 18px;
  display: flex; flex-direction: column; gap: 12px;
}
.version-card.selected { border-color: var(--release-green-2); box-shadow: 0 0 0 2px rgb(31 111 84 / 18%); }
.version-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.version-select { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
.version-select input { margin-top: 4px; width: 16px; height: 16px; accent-color: var(--release-green-2); }
.version-select strong { display: block; font-size: 16px; }
.version-select small { display: block; color: var(--muted); font-size: 12px; }
.version-links { display: flex; flex-wrap: wrap; gap: 12px; }
.version-links .link { font-size: 13px; text-decoration: underline; }
.report-line { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13px; color: var(--muted); background: #f8fafc; border-radius: 8px; padding: 8px 10px; }
.report-line code, .chunk-chips code, .request-head code, .checklist-table code {
  background: #eef2f7; border-radius: 5px; padding: 1px 7px; font-size: 12px; color: #334155;
}
.report-status { font-weight: 700; color: #475569; }
.report-status[data-status='已确认'] { color: #166534; }
.report-status[data-status='待确认'] { color: #8a5a17; }
.report-line .link { font-size: 13px; text-decoration: underline; }
.check-running { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: #1d4ed8; background: #f2f6ff; border-radius: 8px; padding: 8px 10px; }
.atlas-spinner.small { width: 16px; height: 16px; flex-basis: 16px; border-width: 2px; border-color: #c7d7f5; border-top-color: #1d4ed8; border-radius: 50%; animation: release-spin 0.8s linear infinite; }
@keyframes release-spin { to { transform: rotate(360deg); } }
.check-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.check-item { display: flex; gap: 10px; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; background: #fbfcfd; }
.check-item[data-status='pass'] { border-color: #bfe3cb; background: #f4faf6; }
.check-item[data-status='fail'] { border-color: #e4b7ad; background: #fdf6f5; }
.check-item[data-status='pending'] { border-color: #c7d7f5; background: #f6f9ff; }
.check-icon { width: 22px; height: 22px; flex: 0 0 22px; display: grid; place-items: center; border-radius: 50%; font-weight: 800; font-size: 13px; background: #e2e8f0; color: #475569; }
.check-item[data-status='pass'] .check-icon { background: #1f7a4d; color: #fff; }
.check-item[data-status='fail'] .check-icon { background: #b42318; color: #fff; }
.check-item[data-status='pending'] .check-icon { background: #1d4ed8; color: #fff; }
.check-body strong { font-size: 13.5px; }
.check-body p { margin: 3px 0 0; font-size: 12.5px; color: var(--muted); }
.chunk-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chunk-chips code { background: #fbe9e6; color: #8a1c12; }
.check-empty { font-size: 12.5px; color: var(--muted); padding: 8px 4px; }
.frozen-note { margin: 0; font-size: 12.5px; border-radius: 8px; padding: 8px 10px; }
.frozen-note.ok { background: #eef7f0; color: #166534; border: 1px solid #bfe3cb; }
.frozen-note.bad { background: #fdf3f2; color: #b42318; border: 1px solid #e4b7ad; }
.version-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; }

.checklist-panel, .request-panel, .history-panel {
  background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; margin-bottom: 18px;
}
.checklist-panel h3, .request-panel h3, .history-panel h3 { margin: 0 0 6px; font-size: 16px; color: #192e27; }
.panel-hint { margin: 0 0 12px; font-size: 12.5px; color: var(--muted); }
.checklist-group-row td { background: #e6ede7; }
.checklist-group-row strong { font-size: 13.5px; }
.group-block { margin-left: 10px; font-size: 12px; color: var(--muted); }
.ready-badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.ready-badge.ready { background: #dce9cc; color: #163e32; }
.ready-badge.blocked { background: #fbe9e6; color: #b42318; }
.ready-reason { display: block; font-size: 12px; color: var(--muted); margin-top: 3px; }
.checklist-table .link { font-size: 13px; text-decoration: underline; white-space: nowrap; }

.side-panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; align-items: start; }
.request-list, .history-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.request-item { border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; background: #fbfcfd; }
.request-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.request-item p { margin: 4px 0; font-size: 13px; }
.request-detail { color: var(--muted); font-size: 12.5px; }
.request-item small { color: var(--muted); }
.empty-inline { font-size: 13px; color: var(--muted); }
.history-item { border-left: 3px solid #708c70; padding: 2px 0 2px 12px; }
.history-head { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.history-head small { color: var(--muted); }
.history-item p { margin: 4px 0 0; font-size: 13px; color: #334155; }

@media (max-width: 720px) {
  .version-grid { grid-template-columns: 1fr; }
  .conclusion-banner { flex-wrap: wrap; }
  .conclusion-actions { margin-left: 0; width: 100%; }
  .conclusion-actions .btn { flex: 1; }
}
</style>
