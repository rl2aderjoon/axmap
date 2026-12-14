/**
 * CAS(git push non-fast-forward) 경합 실측 텔레메트리 (외부 의존성 0).
 *
 * docs/GIT-AS-DB.md §5.3:
 *   "거부는 커밋을 안 남기므로 이력에 흔적이 없다. 재보려면 거부를 셀 자리를 만들어야 한다."
 *
 * 로컬 전용 `.axmap/cas-metrics.jsonl` 에만 기록하며, 기록 실패가 본 명령(claim/release/renew)을
 * 깨뜨리지 않도록 항상 fail-safe 로 동작한다.
 */

import fs from 'node:fs'
import path from 'node:path'

export const CAS_METRICS_REL = path.join('.axmap', 'cas-metrics.jsonl')

export function casMetricsPath(root) {
  return path.join(root, CAS_METRICS_REL)
}

/**
 * CAS 1회 트랜잭션 결과를 JSONL 1줄로 남긴다.
 * @param {string} root 저장소 루트
 * @param {{op:string, agent:string, attempts:number, rejected:number, elapsedMs:number, outcome:string, at?:string}} entry
 */
export function recordCasMetric(root, entry) {
  try {
    const file = casMetricsPath(root)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const row = {
      at: entry.at ?? new Date().toISOString(),
      op: entry.op,
      agent: entry.agent ?? '',
      attempts: Number(entry.attempts ?? 1),
      rejected: Number(entry.rejected ?? 0),
      elapsedMs: Math.max(0, Math.round(Number(entry.elapsedMs ?? 0))),
      outcome: entry.outcome,
    }
    fs.appendFileSync(file, JSON.stringify(row) + '\n', 'utf8')
  } catch {
    // 텔레메트리 실패로 claim/release/renew 를 중단시키지 않는다.
  }
}

/**
 * JSONL 원문을 받아 CAS 경합 통계를 집계하는 순수 함수.
 */
export function summarizeCasMetrics(jsonlText) {
  const rows = []
  for (const raw of String(jsonlText ?? '').split(/\r?\n/)) {
    const s = raw.trim()
    if (!s) continue
    try {
      rows.push(JSON.parse(s))
    } catch {
      // 깨진 한 줄은 무시
    }
  }
  const total = rows.length
  if (!total) {
    return {
      total: 0,
      contended: 0,
      totalRejections: 0,
      contentionRate: 0,
      avgAttempts: 0,
      p95ElapsedMs: 0,
      byOp: {},
    }
  }
  let contended = 0
  let totalRejections = 0
  let sumAttempts = 0
  const elapsed = []
  const byOp = {}

  for (const r of rows) {
    const rej = Number(r.rejected ?? 0)
    const att = Number(r.attempts ?? 1)
    const ms = Number(r.elapsedMs ?? 0)
    if (rej > 0) contended++
    totalRejections += rej
    sumAttempts += att
    elapsed.push(ms)

    const op = r.op || 'unknown'
    if (!byOp[op]) byOp[op] = { total: 0, contended: 0, totalRejections: 0 }
    byOp[op].total++
    if (rej > 0) byOp[op].contended++
    byOp[op].totalRejections += rej
  }

  elapsed.sort((a, b) => a - b)
  const p95Idx = Math.min(elapsed.length - 1, Math.floor(elapsed.length * 0.95))

  return {
    total,
    contended,
    totalRejections,
    contentionRate: Number(((contended / total) * 100).toFixed(2)),
    avgAttempts: Number((sumAttempts / total).toFixed(2)),
    p95ElapsedMs: elapsed[p95Idx],
    byOp,
  }
}
