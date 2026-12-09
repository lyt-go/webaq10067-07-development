import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'chunk'
export const ENTITY = '拆包分片'
export const NAME = '拆包分片'
export const OPERATION_TERM = "确认分片"
export const FIELDS = ["分片编号", "所属捆包", "分片尺寸", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["分片编号", "所属捆包", "分片尺寸"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认分片": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const chunkId = (values['分片编号'] || '').trim()
  if (chunkId && !/^CHUN-(\d{4}|ATLAS-V[12]-\d{2})$/.test(chunkId)) {
    warnings.push('分片编号格式应为CHUN-XXXX（生产图册分片可为CHUN-ATLAS-Vx-XX）')
  }
  const size = (values['分片尺寸'] || '').trim()
  if (size && !/(\d+)\s*(KB|MB|bytes?)/i.test(size)) {
    warnings.push('分片尺寸请包含单位，如128KB')
  }
  const bundleName = (values['所属捆包'] || '').trim()
  if (bundleName) {
    const bundles = listRows('bundle')
    if (!bundles.some(row => String(row['捆包名称'] || '').includes(bundleName) || String(row['登记编号'] || '') === bundleName)) {
      warnings.push(`所属捆包"${bundleName}"在资源捆包模块中未找到`)
    }
  }
  const registeredId = (values['登记编号'] || '').trim()
  const chunks = listRows(MODULE)
  if (registeredId && chunks.some(row => row['登记编号'] === registeredId)) {
    warnings.push(`登记编号 ${registeredId} 已被使用`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const bundleName = (values['所属捆包'] || '').trim()
  if (bundleName) {
    const bundles = listRows('bundle')
    const matchedBundle = bundles.find(row => String(row['捆包名称'] || '').includes(bundleName))
    if (matchedBundle && matchedBundle.status !== '已确认') {
      issues.push(`关联捆包"${bundleName}"尚未确认`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const totalSizeKB = rows.reduce((sum, row) => {
    const sizeMatch = String(row['分片尺寸'] || '').match(/([\d.]+)\s*(KB|MB|bytes?)/i)
    if (!sizeMatch) return sum
    const value = parseFloat(sizeMatch[1])
    const unit = sizeMatch[2].toUpperCase()
    return sum + (unit === 'MB' ? value * 1024 : unit === 'BYTES' ? value / 1024 : value)
  }, 0)
  const confirmed = rows.filter(row => row.status === '已确认').length
  const bundlesReferenced = new Set(rows.map(row => String(row['所属捆包'] || ''))).size
  return {
    totalSizeKB: Math.round(totalSizeKB * 100) / 100,
    totalSizeMB: Math.round(totalSizeKB / 1024 * 100) / 100,
    confirmedChunks: confirmed,
    bundlesReferenced,
    avgChunkSizeKB: rows.length ? Math.round(totalSizeKB / rows.length * 100) / 100 : 0,
    fragmentationIndex: calculateFragmentation(rows),
  }
}

function calculateFragmentation(rows: EntryRow[]): number {
  if (!rows.length) return 0
  const sizes = rows.map(row => {
    const match = String(row['分片尺寸'] || '').match(/([\d.]+)\s*(KB|MB|bytes?)/i)
    if (!match) return 0
    const value = parseFloat(match[1])
    return match[2].toUpperCase() === 'MB' ? value * 1024 : match[2].toUpperCase() === 'BYTES' ? value / 1024 : value
  })
  const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length
  if (!avg) return 0
  const variance = sizes.reduce((a, b) => a + (b - avg) ** 2, 0) / sizes.length
  return Math.round(Math.sqrt(variance) / avg * 100) / 100
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}聚合快照`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
    aggregations: aggregations(rows),
  }
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  const bundleRefs = new Map<string, number>()
  for (const row of rows) {
    const bundleName = String(row['所属捆包'] || '')
    const sizeMatch = String(row['分片尺寸'] || '').match(/([\d.]+)\s*(KB|MB|bytes?)/i)
    if (!sizeMatch) {
      anomalies.push({ rowId: Number(row.id), message: `分片${row['分片编号']}尺寸格式无法解析` })
    }
    bundleRefs.set(bundleName, (bundleRefs.get(bundleName) || 0) + 1)
  }
  for (const [bundle, count] of bundleRefs) {
    if (count > 100) {
      anomalies.push({ rowId: 0, message: `捆包${bundle}包含${count}个分片，超过100` })
    }
  }
  return anomalies
}