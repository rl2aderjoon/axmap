import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { syncBusIndex } from '../src/bus-index.mjs'
import { recordCasMetric, casMetricsPath, summarizeCasMetrics } from '../src/cas-metrics.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GATE_SCRIPT = path.join(REPO_ROOT, 'governance', 'gate.mjs')

function runGit(args, { cwd }) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' })
  return { code: r.status ?? 1, out: r.stdout ?? '', err: r.stderr ?? '' }
}

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

test('DDIA 3장: bus 로컬 증분 보조 색인은 cache_hit → incremental(O(Δ)) 로 동작한다', () => {
  const root = mkTmp('axmap-bus-idx-')
  const busDir = path.join(root, '.axmap', 'bus')
  const msgDir = path.join(busDir, 'messages')
  fs.mkdirSync(msgDir, { recursive: true })

  assert.equal(runGit(['init', '-q'], { cwd: busDir }).code, 0)
  runGit(['config', 'user.name', 'tester'], { cwd: busDir })
  runGit(['config', 'user.email', 'tester@example.com'], { cwd: busDir })

  for (let i = 1; i <= 5; i++) {
    fs.writeFileSync(
      path.join(msgDir, `20261214T00000${i}Z-alice-note-${i}.md`),
      `from: alice\nfromEmail: alice@example.com\nto: bob\nsubject: 안건 ${i}\n\n본문`,
      'utf8',
    )
  }
  runGit(['add', '-A'], { cwd: busDir })
  runGit(['commit', '-q', '-m', 'init 5 notes'], { cwd: busDir })

  // 1) 최초 실행: full_rebuild (5개 파싱)
  const r1 = syncBusIndex(root, busDir, runGit)
  assert.equal(r1.mode, 'full_rebuild')
  assert.equal(r1.parsedFiles, 5)
  assert.equal(Object.keys(r1.entries).length, 5)
  assert.equal(r1.entries['20261214T000001Z-alice-note-1.md'].fromEmail, 'alice@example.com')

  // 2) 커밋 변화 없음: cache_hit (0개 파싱)
  const r2 = syncBusIndex(root, busDir, runGit)
  assert.equal(r2.mode, 'cache_hit')
  assert.equal(r2.parsedFiles, 0)

  // 3) 새 쪽지 1건 추가 + messages/ 밖 무관한 파일 추가 + 기존 1건 삭제
  fs.writeFileSync(
    path.join(msgDir, '20261214T000006Z-carol-new.md'),
    'from: carol\nfromEmail: carol@example.com\nto: all\nsubject: 새 쪽지\n\n내용',
    'utf8',
  )
  fs.writeFileSync(path.join(busDir, 'README.txt'), 'unrelated file', 'utf8')
  fs.unlinkSync(path.join(msgDir, '20261214T000001Z-alice-note-1.md'))
  runGit(['add', '-A'], { cwd: busDir })
  runGit(['commit', '-q', '-m', 'add 1 note, delete 1, unrelated file'], { cwd: busDir })

  const r3 = syncBusIndex(root, busDir, runGit)
  assert.equal(r3.mode, 'incremental')
  assert.equal(r3.parsedFiles, 1) // 5개 전부 안 읽고 딱 새 1개만 파싱!
  assert.equal(Object.keys(r3.entries).length, 5)
  assert.equal(r3.entries['20261214T000001Z-alice-note-1.md'], undefined)
  assert.equal(r3.entries['20261214T000006Z-carol-new.md'].subject, '새 쪽지')
  assert.equal(r3.entries['20261214T000006Z-carol-new.md'].fromEmail, 'carol@example.com')

  fs.rmSync(root, { recursive: true, force: true })
})

test('DDIA 7장: CAS 경합 텔레메트리가 거부 횟수·경합률·p95 지연을 정확히 집계한다', () => {
  const root = mkTmp('axmap-cas-met-')
  recordCasMetric(root, { op: 'claim', agent: 'joon', attempts: 1, rejected: 0, elapsedMs: 120, outcome: 'ok' })
  recordCasMetric(root, { op: 'claim', agent: 'joon', attempts: 3, rejected: 2, elapsedMs: 980, outcome: 'ok' })
  recordCasMetric(root, { op: 'release', agent: 'joon', attempts: 1, rejected: 0, elapsedMs: 95, outcome: 'ok' })
  recordCasMetric(root, { op: 'claim', agent: 'joon', attempts: 2, rejected: 1, elapsedMs: 410, outcome: 'ok' })

  const raw = fs.readFileSync(casMetricsPath(root), 'utf8')
  const stats = summarizeCasMetrics(raw)
  assert.equal(stats.total, 4)
  assert.equal(stats.contended, 2)
  assert.equal(stats.totalRejections, 3)
  assert.equal(stats.contentionRate, 50)
  assert.equal(stats.avgAttempts, 1.75)
  assert.equal(stats.p95ElapsedMs, 980)
  assert.equal(stats.byOp.claim.contended, 2)
  assert.equal(stats.byOp.release.contended, 0)

  fs.rmSync(root, { recursive: true, force: true })
})

test('DDIA 7장: governance/gate 는 원격 votes fetch 실패 시 로컬 사본 Stale Read 를 차단(Fail-Closed)한다', () => {
  const repo = mkTmp('axmap-gate-stale-')
  runGit(['init', '-q', '-b', 'main'], { cwd: repo })
  runGit(['config', 'user.name', 'tester'], { cwd: repo })
  runGit(['config', 'user.email', 'tester@example.com'], { cwd: repo })
  fs.writeFileSync(path.join(repo, 'a.txt'), 'v1\n', 'utf8')
  fs.mkdirSync(path.join(repo, 'governance'), { recursive: true })
  fs.writeFileSync(
    path.join(repo, 'governance', 'policy.json'),
    JSON.stringify({ version: 1, tiers: { low: { quorum: 1, requiredGates: [] } }, defaultTier: 'low' }),
    'utf8',
  )
  runGit(['add', '-A'], { cwd: repo })
  runGit(['commit', '-q', '-m', 'init'], { cwd: repo })

  // 로컬에 낡은 axmap/votes 브랜치를 만들어 둔다
  runGit(['checkout', '-q', '--orphan', 'axmap/votes'], { cwd: repo })
  runGit(['rm', '-rf', '-q', '.'], { cwd: repo })
  fs.mkdirSync(path.join(repo, 'votes', 'feat'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'votes', 'feat', 'stale.json'), JSON.stringify({ decision: 'approve' }), 'utf8')
  runGit(['add', '-A'], { cwd: repo })
  runGit(['commit', '-q', '-m', 'stale local vote'], { cwd: repo })
  runGit(['checkout', '-q', 'main'], { cwd: repo })

  // 닿지 않는 원격을 origin 으로 등록
  runGit(['remote', 'add', 'origin', path.join(repo, 'non-existent-remote.git')], { cwd: repo })

  // 기본 모드(fetch 필수): 로컬 사본으로 폴백하지 않고 Stale Read 차단 에러로 종료해야 한다
  const rFail = spawnSync(
    process.execPath,
    [GATE_SCRIPT, '--source', 'main', '--target', 'main'],
    {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, AXMAP_FETCH_RETRIES: '2', AXMAP_FETCH_BACKOFF_MS: '10' },
    },
  )
  assert.notEqual(rFail.status, 0)
  assert.match(rFail.stderr, /Stale Read 차단/)

  fs.rmSync(repo, { recursive: true, force: true })
})
