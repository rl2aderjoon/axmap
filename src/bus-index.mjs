/**
 * axmap/bus 로컬 증분 보조 색인 (DDIA 3장 · Secondary Index, 외부 의존성 0).
 *
 * 원격 `axmap/bus` 는 동시 쓰기 충돌을 없애기 위해 1건=1파일(`messages/*.md`)을 유지한다.
 * 대신 로컬 `.axmap/bus-index.json` 에 `{ commit, entries }` 보조 색인을 두고,
 * `git diff --name-status <이전_커밋> <현재_커밋> -- messages/` 로 새로 추가·변경된
 * 파일만 증분 파싱해 O(N) 풀스캔을 O(Δ) 로 줄인다.
 */

import fs from 'node:fs'
import path from 'node:path'

export const BUS_INDEX_REL = path.join('.axmap', 'bus-index.json')

export function busIndexPath(root) {
  return path.join(root, BUS_INDEX_REL)
}

/** 쪽지 앞부분 400바이트에서 메타 헤더(from, fromEmail, to, subject)를 뽑는 순수 함수. */
export function parseNoteHeader(filename, text) {
  const head = String(text ?? '').slice(0, 400)
  const g = (k) => {
    const m = head.match(new RegExp('^' + k + ':\\s*(.*)$', 'm'))
    return m ? m[1].trim() : ''
  }
  return {
    id: filename.endsWith('.md') ? filename.slice(0, -3) : filename,
    from: g('from'),
    fromEmail: g('fromEmail'),
    to: g('to'),
    subject: g('subject'),
  }
}

/**
 * bus worktree 의 현재 HEAD 에 맞춰 로컬 보조 색인을 증분 갱신한다.
 * @param {string} root 저장소 루트
 * @param {string} busWorktreeDir `.axmap/bus` 경로
 * @param {(args:string[], opts:{cwd:string}) => {code:number, out:string}} runGit
 * @returns {{commit:string|null, entries:Record<string,{id:string,from:string,fromEmail:string,to:string,subject:string}>, mode:'cache_hit'|'incremental'|'full_rebuild', parsedFiles:number}}
 */
export function syncBusIndex(root, busWorktreeDir, runGit) {
  const messagesDir = path.join(busWorktreeDir, 'messages')
  const indexFile = busIndexPath(root)

  const headRes = runGit(['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: busWorktreeDir })
  const curCommit = headRes.code === 0 ? headRes.out.trim() : null

  let prev = null
  try {
    prev = JSON.parse(fs.readFileSync(indexFile, 'utf8'))
  } catch {
    prev = null
  }

  // 1) 커밋 해시가 동일하면 디스크 파일 오픈 0회로 즉시 캐시 히트
  if (curCommit && prev && prev.commit === curCommit && prev.entries && typeof prev.entries === 'object') {
    return { commit: curCommit, entries: prev.entries, mode: 'cache_hit', parsedFiles: 0 }
  }

  // 2) 이전 커밋이 있고 git diff 가 성공하면 바뀐 messages/*.md 만 증분 파싱
  if (curCommit && prev && prev.commit && prev.entries && typeof prev.entries === 'object') {
    const diff = runGit(['-c', 'core.quotepath=false', 'diff', '--name-status', prev.commit, curCommit, '--', 'messages/'], {
      cwd: busWorktreeDir,
    })
    if (diff.code === 0) {
      const nextEntries = { ...prev.entries }
      let parsedFiles = 0
      for (const raw of diff.out.split(/\r?\n/)) {
        const line = raw.trim()
        if (!line) continue
        const parts = line.split('\t')
        const status = parts[0] || ''
        const rel = parts[parts.length - 1] || ''
        if (!rel.startsWith('messages/') || !rel.endsWith('.md')) continue
        const fname = path.basename(rel)
        if (status.startsWith('D')) {
          delete nextEntries[fname]
        } else {
          try {
            const head = fs.readFileSync(path.join(messagesDir, fname), 'utf8').slice(0, 400)
            nextEntries[fname] = parseNoteHeader(fname, head)
            parsedFiles++
          } catch {
            delete nextEntries[fname]
          }
        }
      }
      saveIndexSafe(indexFile, curCommit, nextEntries)
      return { commit: curCommit, entries: nextEntries, mode: 'incremental', parsedFiles }
    }
  }

  // 3) 최초 실행이거나 브랜치 히스토리가 리셋(compaction 등)된 경우 전체 1회 재구축
  const entries = {}
  let parsedFiles = 0
  try {
    for (const fname of fs.readdirSync(messagesDir)) {
      if (!fname.endsWith('.md')) continue
      try {
        const head = fs.readFileSync(path.join(messagesDir, fname), 'utf8').slice(0, 400)
        entries[fname] = parseNoteHeader(fname, head)
        parsedFiles++
      } catch {
        // 개별 손상 파일 무시
      }
    }
  } catch {
    // messages 디렉터리가 아직 없으면 빈 색인
  }
  saveIndexSafe(indexFile, curCommit, entries)
  return { commit: curCommit, entries, mode: 'full_rebuild', parsedFiles }
}

function saveIndexSafe(indexFile, commit, entries) {
  try {
    fs.mkdirSync(path.dirname(indexFile), { recursive: true })
    const tmp = `${indexFile}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ commit, entries }), 'utf8')
    fs.renameSync(tmp, indexFile)
  } catch {
    // 색인 저장 실패가 본 명령을 중단시키지 않는다.
  }
}
