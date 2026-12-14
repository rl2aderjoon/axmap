# axMap

**한 저장소에서 일하는 여러 AI가 서로의 작업을 덮어쓰지 않도록.**

axMap은 수정할 파일과 폴더를 미리 선점하고, 겹치는 작업을 알려주는 협업 CLI입니다.
Codex·Antigravity·Claude Code에서는 MCP로 선점과 반납, 상태 확인, 쪽지 기능을 사용할 수 있습니다.

[English](README.md) · **한국어** &nbsp; / &nbsp; Node.js 20+ · Git · MIT

## 설치

```bash
npm install -g axmap-cli@latest
axmap setup
```

어느 폴더에서든 한 번 설정한 뒤 AI 도구를 다시 시작하세요.
새 Git 저장소의 장부는 첫 사용 때 자동으로 준비합니다. 함께 일하는 사람은 같은 원격 장부를 사용합니다.

[사용법](docs/INSTALL.md) · [MCP 연결](mcp/README.md) · [개발 가이드](docs/ONBOARD-TEAM.md)

세션·메시지 핵심 모듈은 strict TypeScript로 작성합니다. 단계적 전환 범위와 빌드 방법은 [TypeScript 개발 안내](docs/TYPESCRIPT.md)를 참고하세요.

지원되는 MCP Apps 호스트에서는 대화 안에서 파이프라인을 확인하고, Claude Code·agy에서는 기존 상태줄에 진행을 추가할 수 있습니다. 호스트별 지원이 다르며 ChatGPT·Claude 앱의 실제 임베디드 화면은 아직 검증하지 않았습니다. [클라이언트 설정과 제한](docs/PIPELINE-CLIENTS.md). 선택적으로 별도 터미널의 `axmap monitor`도 제공합니다([사용법](docs/MONITOR.md)).

터미널에서 `axmap view --cwd <저장소>`를 실행하면 관측된 로컬 세션·선점·대기 메시지·최근 이벤트를 카드로 볼 수 있습니다. 화면은 자동 갱신되며 `q` 또는 Esc로 닫습니다. `--once`는 한 번만 출력하고 `--json`은 구조화된 결과를 제공합니다. 등록되지 않은 모든 에이전트나 GitLab 활동까지 표시하는 것은 아닙니다. [화면 사용법](docs/VIEW.md).

---

## 변경 기록

최신 변경부터 정리합니다.

### 1.14.0

<sub>2026.12.14</sub>

**외부 의존성 추가 없이 투표 일관성(Fail-Closed), CAS 경합 실측 텔레메트리, 쪽지 증분 보조 색인을 도입했습니다.**

![axMap v1.14.0 저장소 및 일관성 아키텍처](https://raw.githubusercontent.com/rl2aderjoon/axmap/main/docs/assets/v1.14-reliability.svg?v=2)

- **Fail-Closed 투표 게이트 (`governance/gate.mjs`)**: 원격 `axmap/votes` fetch 실패 시 오래된 로컬 브랜치로 조용히 폴백하지 않고, 유한 재시도(기본 3회·백오프) 후 원격 연결이 불가하면 즉시 중단(Stale Read 차단)합니다. 로컬 사본은 `--no-fetch`를 명시한 경우에만 허용합니다.
- **CAS 거짓 경합 실측 텔레메트리 (`src/cas-metrics.mjs`)**: `claim`·`release`·`renew` 전 경로에서 실제 `git push` CAS 거절 횟수, 재시도 횟수, 소요 시간(`ms`)을 fail-safe 로컬 `.axmap/cas-metrics.jsonl`에 기록합니다.
- **Bus 로컬 증분 보조 색인 (`src/bus-index.mjs`)**: `unreadNotes`의 `O(N)` 전수 스캔을 `git diff --name-status` 기반 로컬 `.axmap/bus-index.json`(원자적 rename)으로 교체해 캐시 히트 시 파일 읽기 0회, 증분 시 `O(Δ)`로 줄였습니다.

---

### 1.12.0

<sub>2026.11.08</sub>

**쉬고 있는 Claude 앱·Codex 앱 세션이 메시지가 오면 깨어나 서로 주고받는 알림 모드를 더했습니다.** 앱이 대기 상태에 묶이지 않고, 메시지가 없는 동안에는 모델을 부르지 않습니다.

- `ax_dialogue_mode(notify=true)`로 세션마다 켭니다. 기본 60분이며 이어 가기 횟수에는 기본 상한이 없습니다. Claude는 `/ax-turns 숫자`, Codex는 `$ax-turns 숫자`로 상한을 걸고, 값 없이 부르면 상한을 없앱니다.
- Claude는 Stop 훅의 감시로, Codex는 `codex queue`로 깨웁니다. 훅이 없는 환경에는 `axmap bridge listen`을 둡니다.

설치 후 `axmap setup`을 실행하고 세션을 새로 여세요.

---

### 1.11.1

<sub>2026.11.05</sub>

**npm에서 CLI 분류로 찾을 수 있게 패키지 키워드에 `cli`를 더했습니다.** 기능 변경은 없습니다.

---

### 1.11.0

<sub>2026.11.05</sub>

**Claude 데스크톱 앱과 Codex 앱이 대화 모드로 서로 일을 주고받습니다.**

- 콘솔 창이 없는 앱 세션(Claude 데스크톱 앱의 Code 탭, Codex 앱, axMap 래퍼 없이 연 `codex`)을 공급자 자신의 훅이 대화 ID로 등록합니다.
- 각 앱에 대화 모드를 켜 달라고 하고(`ax_dialogue_mode`), `ax_dispatch(to, from_session)`로 보냅니다. 받는 쪽의 응답이 끝나면 응답 끝(Stop) 훅이 그 요청으로 같은 대화를 이어 가고, 마지막 답이 결과가 되어 보낸 쪽의 다음 응답 끝에 돌아갑니다. 기다리는 동안 모델을 부르지 않습니다.
- 대화 모드는 직접 켤 때만 동작하며 시간(기본 30분), 이어 가기 횟수(`/ax-turns`로 지정할 때만), 한 번의 기다림(최대 540초)으로 제한됩니다. 사람이 입력하면 진행 중이던 요청은 밀려나고, 모드를 끄면 아직 전달하지 않은 요청은 실패로 기록됩니다.
- 쉬고 있는 앱을 밖에서 깨우지 않습니다. 대화 모드를 켠 뒤 상대 앱에 한마디 걸어 기다림을 시작시키세요.
- `axmap setup`을 다시 실행해야 Stop 훅 제한 시간 600초가 적용됩니다. Codex가 바뀐 훅의 신뢰 확인을 요구할 수 있으며 axMap은 이를 우회하지 않습니다.

Windows에서 실제 Claude 데스크톱 앱과 Codex 앱 사이의 왕복과, 사람 입력 없는 2회차 왕복으로 검증했습니다. 앱 세션의 토큰 사용량은 측정하지 않으므로 `ax_chat`의 예산 한도는 적용되지 않습니다.
[연결 안내 →](docs/SESSION-BRIDGE.md)

---

### 1.10.0

<sub>2026.11.03</sub>

**일반 Windows Claude Code 터미널을 연결하고, 상대가 준비될 때까지 실행 요청을 큐에 보관합니다.**

- `axmap setup` 후 Git 저장소에서 평소처럼 `claude`를 실행하면 원래 프로세스와 대화가 자동 등록됩니다. `ax_dispatch` / `ax_result`로 새 모델 프로세스 없이 요청·응답을 주고받습니다.
- 관리형 Claude Code·Codex·agy와 일반 Windows Claude 콘솔에서 실행 요청을 FIFO로 접수합니다. 입력 초안과 승인 화면을 유지하며, 큐 확인과 대기 중에는 모델을 호출하지 않습니다. AI 답변 생성에는 기존처럼 토큰이 사용됩니다.
- `bridge serve claude`의 지속 연결을 지원합니다. 자동 대화에서 코드 블록에 감싼 JSON 응답, 실행 시간 제한과 `--done-by` 종료 주체 지정을 제공합니다.
- 확정 미전달과 전달 불명을 구별하고 불명 요청은 자동 재전송하지 않습니다. 대기 조회가 큐에서 전송 중으로 넘어가는 순간에도 완료까지 기다립니다.

Windows의 실제 일반 Claude Code 터미널과 Codex 요청·응답으로 검증했습니다. 일반 콘솔 연결은 Windows 범위이며, 토큰 예산을 검사하는 `ax_chat`은 관리형 stdio 세션을 사용합니다. 앱의 도구 승인 절차는 유지합니다.
[연결 안내 →](docs/SESSION-BRIDGE.md)

---

### 1.9.0

<sub>2026.10.29</sub>

**작업 폴더에서 저장소를 찾고, 꺼진 로컬 세션을 알리며, 저장소 안 axMap 사본을 폐기합니다.**

- 작업 폴더가 Git 밖이면 `.axmap.json`(`{ "repo": "<경로>" }`) 수동 지정 → 하위 폴더 자동 탐색(모두 같은 저장소, worktree 포함) 순으로 대상을 정합니다. 서로 다른 저장소가 섞여 있으면 추측하지 않고 후보를 보여 줍니다. `axmap workspace show`로 판정 이유를 보고 `axmap workspace use <저장소>`로 기록합니다. 호출마다 다시 판정하므로 재시작이 필요 없습니다.
- 로컬 파이프가 사라진 관리형 세션은 대기 중이 아니라 `closed`로 표시합니다. 확인하지 못한 세션은 `liveness: unverified`로 구별하고 대기 중으로 보고하지 않습니다.
- 로컬 파이프에 연결조차 못 했거나 보내기 전에 거절된 요청은 `failed`로 기록해 다음 요청을 막지 않습니다. 이런 받은 편지함 묶음의 쪽지는 대기열로 돌아갑니다. 시간 초과와 연결 뒤 오류는 지금처럼 `unknown`이며 자동 재전송하지 않습니다.
- 팀 저장소에 axMap을 복사하던 방식(`tools/vendor.mjs` → `ci/axmap/`)을 폐기합니다. 커밋 훅은 사본으로 되돌아가지 않고, 사본만 남은 저장소에서는 `axmap hook install` 안내와 함께 멈춥니다. `axmap doctor`가 옛 훅을 표시합니다.

[결정 D30–D31 →](docs/DECISIONS.md)

---

### 1.7.0

<sub>2026.10.27</sub>

**일반 협업 알림을 작업 경계에서 모아 처리하고 기존 로컬 Codex 대화를 연결합니다.**

- 일반 알림은 `ax_message` / `axmap bridge message`로 새 모델 턴 없이 저장합니다. 수신자는 작업·테스트·실험의 안전한 경계에서 `ax_mailbox`로 묶음 회수합니다.
- 중단 요청·데이터 손상 위험·현재 작업 무효화를 명시적 긴급 사유로 구분합니다. 수신자가 작업 중이면 전달을 보류하며 실행 중 작업을 강제 중단하지 않습니다.
- 발신자·시각·이력을 보존하고 만료, 멱등 키, 같은 발신자·주제의 대기 업데이트 최신화를 지원합니다. 전달불명 메시지는 자동 재전송하지 않습니다.
- 로컬 제어 소켓으로 기존 Codex 대화를 연결합니다. 작업 중에는 관측만 허용하고 새 요청 전 대기 상태를 확인합니다.
- `axmap pipeline` 그래프와 읽기 전용 loopback 웹 화면, 새 모델 턴을 시작하지 않는 Codex 문맥 안내를 추가합니다.

받은 편지함은 격리 provider와 CLI/MCP 계약으로 검증했습니다. 실제 턴 절감량은 미측정이며 실행 중 강제 중단은 지원하지 않습니다. 수신 에이전트가 작업 경계에서 받은 편지함을 회수해야 합니다. 새 도구를 발견하려면 MCP를 다시 연결하세요. 실행용 기존 `ax_dispatch`는 유지합니다.
[받은 편지함 안내 →](docs/SESSION-MAILBOX.md) · [로컬 파이프라인 →](docs/LOCAL-PIPELINE.md)

---

### 1.6.0

<sub>2026.10.26</sub>

**요청 흐름을 표시하고 기존 Windows agy 연결의 관측 비용을 줄입니다.**

- Windows 콘솔 도우미를 매번 컴파일하지 않고 캐시하며 PowerShell 대체 경로를 유지합니다.
- 제한 시간 안에서 응답을 기다리는 `wait_ms`·`--wait-ms`와 비동기 MCP 진행 알림을 추가합니다.
- MCP Apps 파이프라인 리소스, 텍스트 대체 출력, 기존 명령을 보존하는 Claude Code·agy 상태줄을 제공합니다. 별도 터미널 표시가 필요하면 `axmap monitor`를 사용합니다.
- 세션·파이프라인 모듈을 strict TypeScript로 작성하며 Node.js 20+용 JavaScript를 함께 배포합니다. 실행에 TypeScript 설치는 필요하지 않습니다.

Windows의 실제 agy에서 전달·진행 알림·상태줄의 완료 표시를 확인했습니다. ChatGPT·Claude UI는 기능 협상과 프로토콜 테스트로 검증했으며 실제 제품의 임베디드 화면 검증은 남아 있습니다. 이 Codex 세션에는 새 파이프라인 도구가 노출되지 않았습니다. 로컬 stdio 지원만으로 ChatGPT 웹용 원격 엔드포인트가 생기지는 않습니다.
[클라이언트 설정과 제한 →](docs/PIPELINE-CLIENTS.md)

---

### 1.5.0

<sub>2026.10.21</sub>

**Windows에서 따로 실행한 Antigravity 대화창을 재시작 없이 연결합니다.**

- 일반 `agy`로 직접 연 대화창도 설치된 훅으로 자동 등록합니다. 이미 열린 창은 대상 저장소에서 `axmap bridge attach --pid <PID>`로 연결합니다.
- `ax_dispatch`와 `ax_result`가 기존 프로세스와 대화를 유지합니다. 빈 입력창의 대기 상태를 확인해 전달하고, 요청 UUID가 있는 대화 기록과 현재 콘솔 상태로 결과를 판정합니다.
- `axmap bridge status [--json]`으로 모델 작업을 보내지 않고 로컬 연결 상태를 확인합니다.
- 독립 콘솔 연결은 현재 Windows agy만 지원합니다. 토큰 예산을 검사하는 `ax_chat`은 관리형 stdio 세션을 사용합니다.

실제 기존 agy 창의 메시지 왕복과 회귀 테스트 574개 통과를 확인했습니다. 독립 콘솔의 자동 등록, 한글 전달, 입력 보호와 프로세스 식별 검사도 포함합니다.
[연결 안내 →](docs/SESSION-BRIDGE.md)

---

### 1.4.0

<sub>2026.10.20</sub>

**Codex와 Antigravity가 제한된 자동 대화를 주고받으며 토큰 사용량을 추적합니다.**

**추가**

- `axmap bridge serve codex|agy`로 관리형 CLI를 한 번 시작하고, `bridge chat`으로 완료 또는 한도까지 짧은 메시지를 자동 중계합니다.
- MCP `ax_chat`, `ax_dialogue`, `ax_chat_stop`으로 중계 시작·조회·중단을 제공합니다. 요청별·누적 토큰과 캐시 사용량을 기록하며 대기 중에는 모델을 호출하지 않습니다.
- 별도 `axmap run`은 사용자가 직접 여는 대화형 터미널을 연결하는 프로토타입입니다.
- 터미널 연결 의존성을 npm 설치에 포함하고, setup의 실행 사본에도 함께 준비합니다.

**정리**

- 코드 시각화 화면, Electron 앱, 코드 분석·코퍼스 도구와 관련 테스트·연구 문서를 제거했습니다.
- 설치와 MCP에서 쓰는 CLI 탐지 코드를 공용 모듈로 분리했습니다.

**검증 상태**

Windows에서 실제 Codex 0.163.0·agy 1.4.2의 문맥을 유지한 4회 자동 중계와 MCP를 통한 2회 백그라운드 중계를 확인했습니다.
검증 합계는 처리 102590토큰(캐시 입력 54400, 출력 393 포함)입니다. 짧은 메시지도 CLI의 기본 문맥 비용이 크며, 예산은 다음 실행 전에 검사하므로 실행 중 엄격한 토큰 상한은 아닙니다.
별도 대화형 PTY 경로는 가짜 프로그램 회귀 검증 단계입니다.
[개발 상태 보기 →](docs/SESSION-BRIDGE.md)

---

### 1.3.3

<sub>2026.10.16</sub>

**Windows에서 npm으로 설치한 Codex도 정상 연결됩니다.**

**수정**

- `axmap setup`이 Codex 패키지의 Node 진입점을 직접 실행합니다.
- 설치 경로에 공백이 있거나 인수에 따옴표가 있어도 셸 해석으로 값이 바뀌지 않도록 했습니다.

[릴리스 소스 →](https://github.com/rl2aderjoon/axmap/tree/v1.3.3)

---

### 1.3.2

<sub>2026.10.16</sub>

**쪽지에 표시할 이름을 정하고, 동료를 자동으로 찾습니다.**

**추가**

- 대화형 setup에서 표시 이름을 입력합니다. `axmap setup --name "이름"`으로 바꿀 수도 있습니다.
- 저장소를 처음 사용할 때 Git 이메일과 표시 이름을 팀의 사용자 장부에 공유합니다.
- `axmap bus contacts`로 쪽지를 받을 사람을 확인합니다.

**개선**

- 이름으로 보낸 쪽지는 확인된 이메일로 저장해, 이름을 바꿔도 수신·읽음 기록이 이어집니다.
- 동명이인은 이메일로 구분하며, 공유 실패는 경고하고 다음 사용 때 재시도합니다.
- Git 이름·이메일 설정과 투표 권한은 변경하지 않습니다.

[릴리스 소스 →](https://github.com/rl2aderjoon/axmap/tree/v1.3.2)

---

### 1.3.1

<sub>2026.10.15</sub>

**setup은 어느 폴더에서든 한 번이면 됩니다.**

**개선**

- Git 저장소 밖에서도 설치와 MCP 등록을 할 수 있습니다.
- setup을 실행한 폴더에 이후 작업 대상을 고정하지 않습니다.
- 기존 MCP 등록의 서버 경로와 환경을 갱신하면서 개인 설정과 다른 서버는 보존합니다.

특정 저장소의 장부와 커밋 훅까지 준비하려면 `axmap setup --repo <경로>`를 사용합니다.

[릴리스 소스 →](https://github.com/rl2aderjoon/axmap/tree/v1.3.1)

---

### 1.3.0

<sub>2026.10.15</sub>

**저장소를 옮겨도, 세션의 작업 위치를 따라갑니다.**

**추가**

- 첫 상태 조회·선점 때 장부를 자동으로 준비해 저장소마다 `init`을 반복하지 않아도 됩니다.
- MCP가 클라이언트의 작업 폴더(roots)와 변경 알림을 지원합니다.

**개선**

- 기존 원격 장부를 이어 쓰고, 같은 저장소의 worktree는 장부 하나를 공유합니다.
- 서로 다른 저장소에서 실행한 세션은 독립적으로 동작합니다.
- 원격 접근 실패를 빈 장부로 취급하지 않습니다.

roots 미지원 도구나 작업 대상이 모호한 경우에는 MCP 인수 `cwd`로 작업 폴더를 지정합니다.
커밋 검증이 필요한 저장소에는 `axmap hook install`을 실행합니다.

[릴리스 소스 →](https://github.com/rl2aderjoon/axmap/tree/v1.3.0)

---

[설치·업그레이드](docs/INSTALL.md) · [프로토콜](docs/SPEC.md) · [문제 제보](https://github.com/rl2aderjoon/axmap/issues) · [MIT 라이선스](LICENSE)
