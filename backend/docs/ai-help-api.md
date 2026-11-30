# 화면별 3단계 AI 도움 API

키오스크·공공서비스·금융서비스와 공통 페이지에서 3단계 도움을 열면 프론트가 `POST /api/ai/help`를 호출한다. 서버가 화면별 조작 안내를 구성해 Ollama에 전달한다.
수동 확인은 버거 세트의 사이드 선택 화면에서 ‘AI 상세 도움’을 눌러 3단계를 바로 연다. 1·2단계는 기존 안내 문구와 강조 표시를 사용한다.
개발자 도구의 Network에서 `POST /api/ai/help`와 응답의 `source`를 확인한다.
프론트의 백엔드 주소는 `VITE_API_BASE_URL`이며 기본값은 `http://localhost:8080`이다.
Ollama 0.11.10에서 사용 가능한 chat / structured outputs / think=false 방식으로 요청한다.
실제 연구실 모델 품질·응답속도는 서버에서 별도로 확인해야 한다.

## 연구실에서 실행·확인

수정된 backend 소스와 application.properties를 연구실 프로젝트에 반영하고 백엔드를 재시작한다.
Ollama는 기존 GPU용 0.11.10, 모델 폴더, 11436 포트를 그대로 사용한다. 새 PowerShell에서 아래를 실행한다.

```powershell
$helpBody = @{
    requestId = [guid]::NewGuid().ToString()
    sessionId = [guid]::NewGuid().ToString()
    screenVisitId = [guid]::NewGuid().ToString()
    screenId = "KIOSK_SIDE"
    targetId = "side-options"
    context = @{
        selectionComplete = $true
        isEditing = $false
    }
    recentSignals = @("repeatedClick", "targetDwell")
} | ConvertTo-Json -Depth 5

$helpHttp = Invoke-WebRequest -UseBasicParsing `
    -Uri "http://127.0.0.1:8080/api/ai/help" `
    -Method Post `
    -ContentType "application/json; charset=utf-8" `
    -Body ([System.Text.Encoding]::UTF8.GetBytes($helpBody)) `
    -TimeoutSec 60

$helpText = [System.Text.Encoding]::UTF8.GetString($helpHttp.RawContentStream.ToArray())
$helpResult = $helpText | ConvertFrom-Json
$helpResult | ConvertTo-Json -Depth 6
```

`source=ai`이면 모델 생성에 성공한 응답이다. `source=fallback`이면 고정 안내로 대체한 응답이다.
HTTP 200만으로 AI 생성 성공을 판단하지 않는다. `message`와 `steps[].text`가 화면에 표시할 문자열이다.

Windows PowerShell에서 한글이 깨져 보이는 경우를 피하기 위해 응답 바이트를 UTF-8로 직접 읽는다.
백엔드도 응답 Content-Type에 `charset=UTF-8`을 명시한다. 이 변경은 연구실 소스 반영·재시작 후 적용된다.
이미 깨진 `$helpResult`를 다시 출력하는 대신 위 요청을 새로 실행한다.

`selectionComplete=false`이면 사이드 선택을, `true`이면 선택 확인과 다음 조작을 안내한다.
`selectionComplete=true`이고 `isEditing=true`이면 수정 내용을 확정하도록 안내한다.
버튼 이름은 실제 화면과 같은 **다음**, **수정하기**를 사용한다.

## 요청·응답 형식

위 요청에 없는 임의 필드(prompt, 입력값, URL, 모델명 등)는 받지 않는다.
`requestId`, `sessionId`, `screenVisitId`는 필수 소문자 UUID다. 식별자는 요청과 응답을 연결하는 용도다.
`targetId`는 현재 화면의 도움 대상 ID다. 프론트는 `ai-help-guides.json`에 등록된 화면별 `guideKey`를 함께 보낸다. 기존 사이드 선택 요청은 이 키를 생략할 수 있다.
context의 두 항목은 필수 boolean이다. `recentSignals`는 생략 가능하며 기존 8개 규칙의 ID를 최대 8개 받는다.

응답 예시(안내 문장은 생성 결과에 따라 달라진다):

```json
{
  "requestId": "요청과 같은 UUID",
  "sessionId": "요청과 같은 UUID",
  "screenVisitId": "요청과 같은 UUID",
  "screenId": "KIOSK_SIDE",
  "targetId": "side-options",
  "source": "ai",
  "reason": null,
  "message": "선택한 사이드를 확인해 주세요.",
  "steps": [
    {"actionId": "check-selection", "text": "원하는 메뉴에 선택 표시가 있는지 확인하세요."},
    {"actionId": "next", "text": "선택이 맞으면 ‘다음’을 눌러 주세요."}
  ],
  "model": "qwen3:8b",
  "promptVersion": "adapti-help-2.0",
  "elapsedMs": 1200
}
```

## 검증·실패 처리

- 화면별 지식·버튼 이름·선택 상태·수정 여부는 서버가 구성한다. 전체 DOM, 입력값, 세션 이력은 모델에 보내지 않는다.
- 모델이 화면·점수·강조 대상을 변경하거나 실제 버튼을 실행하지 않는다.
- 응답 JSON, 길이, 한국어 포함 여부, HTML/URL 제외, 허용 actionId·중복·순서·필수 조작을 검증한다.
- 형식 검증이 안내 내용의 정확성을 보장하지는 않는다. 실제 모델 출력 평가는 별도로 한다.
- 입력 오류/미지원 화면은 400, JSON 이외 Content-Type은 415.
- 연결 실패 `unavailable`, 시간 초과 `timeout`, 모델 미설치 등 upstream HTTP 오류 `upstream_error`,
  잘못된 출력 `invalid_response`, 다른 요청 실행 중 `busy`, AI 비활성 `disabled`, 중단 `interrupted`는
  HTTP 200 + `source=fallback` + 상태에 맞는 고정 안내로 반환한다.
- 앱 인스턴스당 AI 추론은 1개만 실행한다. 처리 중 추가 요청은 즉시 고정 안내로 대체한다.
- 프론트는 도움창을 열 때의 신호를 한 번 전송하고 응답의 요청·세션·화면 방문·대상 ID를 확인한다.
  화면 이동·도움 닫기·선택 변경 시 이전 패널의 요청을 취소한다. 통신 실패 시 해당 화면의 기본 안내를 표시한다.
- 서버 로그에 requestId·source·reason·elapsedMs·model·promptVersion만 기록한다.
  프롬프트나 입력값은 기록하지 않는다. 브라우저는 최종 안내 표시 시 help 로그에 ai_display를 기록한다. 요청 ID·출처·대기시간·화면·도움 항목을 저장하며 안내 문장과 사용자 입력값은 저장하지 않는다. RESULT와 CSV는 완료된 실험 과제의 AI/대체 안내 횟수와 표시당 평균 대기시간을 제공한다. 예전 기록의 미수집 값은 빈 값으로 표시한다.
- 로컬 개발용 기존 API와 같은 인증 범위다. 외부 공개 설정은 이 작업에 포함하지 않는다.

## 서버별 설정

| 환경변수 | 기본값 |
| --- | --- |
| ADAPTI_AI_ENABLED | true |
| ADAPTI_AI_BASE_URL | http://127.0.0.1:11436 |
| ADAPTI_AI_MODEL | qwen3:8b |
| ADAPTI_AI_TIMEOUT_MS | 15000 |

첫 모델 로딩이 시간 제한을 넘으면 timeout 고정 안내가 반환될 수 있다.
모델을 먼저 실행해 준비한 뒤 응답속도를 측정한다. 설정 변경은 백엔드 재시작 후 적용한다.

가짜 Ollama + 임시 SQLite의 실제 HTTP 검증:

```powershell
.\gradlew.bat test --tests com.adapti.backend.aihelp.AiHelpApiTests
```

참고: [Ollama chat](https://docs.ollama.com/api/chat), [structured outputs](https://docs.ollama.com/capabilities/structured-outputs).
