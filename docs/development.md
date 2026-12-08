# 개발

## 직접 실행

[Node.js](https://nodejs.org) 22.12 이상이 필요하다(최신 LTS 권장).

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # 탐지 모델과 WASM 실행 파일 받기 (처음 한 번)
npm run dev           # http://localhost:5173
```

- **모델 받기:** `npm run fetch-model`은 Hugging Face의 고정된 revision에서 모델(약 15MB)을 받아 SHA-256으로 확인한다.\
  Hugging Face에서 받지 못하면 이 저장소의 [릴리스](https://github.com/Timu-code/hahoe/releases/tag/model-koelectra-ko-pii-ner-1e75c01)에 올려 둔 같은 파일을 받는다.
- **Linux(x64):** `npm install`이 onnxruntime-node의 CUDA 파일(236MB)까지 받는다.\
  Hahoe는 CPU로만 돌리므로 `ONNXRUNTIME_NODE_INSTALL=skip npm install`로 건너뛰어도 된다.

## 명령

```
npm test            # 단위 테스트 (모델이 있으면 실제 모델 테스트도)
npm run typecheck   # 타입 검사
npm run eval        # 평가 (evaluation.md 참고)
npm run build       # 배포본 만들기: apps/web/dist, CSP는 배포본에만 들어간다
npm run build:extension   # 크롬 확장 만들기: apps/extension/.output/chrome-mv3
npm run preview     # 배포본 열기
npm run e2e         # 배포본을 세 브라우저로, 확장을 Chromium으로 시험 (먼저 build, build:extension)
```

## E2E 테스트

`e2e/`의 테스트는 설치된 Google Chrome과 Playwright의 Firefox, WebKit(Safari의 엔진)을 쓴다.\
확장은 Playwright의 Chromium에 불러와 시험한다. Chrome과 Edge는 명령줄로 확장을 불러오지 않는다.\
붙여넣기는 세 사이트 주소에 대신 띄운 시험 페이지(`e2e/extension/ai-site.html`)에서 실제 Ctrl+V로 시험한다. 이때 시스템 클립보드를 쓴다.\
시험 페이지에는 클립보드 쓰기 권한만 준다. 읽기 권한이 있는 사이트에서는 복사를 되돌리지 않기 때문이다. 클립보드는 다른 주소의 페이지에서 읽는다.

- Firefox와 WebKit은 처음 한 번 `npx playwright install firefox webkit`으로 받는다.
- 확장용 Chromium은 처음 한 번 `npx playwright install --no-shell chromium`으로 받는다.
- 한 브라우저만 돌리려면 `npm run e2e -- --project=chrome`처럼 쓴다.

확인하는 것:

- 가리기 → 복사 → AI 답변 되돌리기와 조사 보정
- 글을 고친 뒤 다시 찾기가 끝날 때까지 가린 글이 어긋나지 않고, 복사 버튼이 막히는지
- 다른 사이트로 나가는 요청이 없는지, 모델 워커가 페이지 CSP 아래에서 도는지
- 모델과 실행 파일을 한 번만 받는지, 서버가 꺼져도 다시 열리고 탐지되는지
- 서비스 워커가 없을 때도 모델을 한 번만 받는지
- 탐지 모델을 불러오지 못하면 가린 글 아래에 경고가 뜨는지
- 확장: 권한과 닿는 사이트가 정한 것뿐인지, 확장 안의 모델로 가리고 되돌리는지, CSP가 확장 밖으로 나가는 요청을 막는지
- 확장 패널: "항상 가릴 말"을 "이 기기에 저장"을 켰을 때만 디스크에 두는지, "새로 시작"이 먼저 묻는지
- 붙여넣기: 사이트가 원문을 한 번도 보지 못하는지, 다른 창에서 끌어다 놓은 글과 HTML만 담긴 글도 가리는지, 파일이 지나가면 알리는지, 사이트를 오가도 같은 값에 같은 자리표시자가 붙는지, 자동 가리기를 끄면 그대로 붙는지 (안내창은 닫힌 shadow root 안에 있어서 DevTools 프로토콜로 읽는다)
- 모델 불러오기: AI 사이트를 열거나 입력란 밖을 누르기만 해서는 모델을 불러오지 않고, 입력란을 누르면 불러오는지
- 모델 내리기: offscreen 문서가 쉰다고 알리면 닫히고 다음 붙여넣기에서 다시 열리는지, 다른 곳에서 보낸 알림은 무시하는지 (offscreen 문서는 페이지로 열 수 없어서 DevTools 프로토콜로 그 안에서 알림을 보낸다)
- 복사: 선택해 복사한 글과 사이트의 복사 버튼이 쓴 글(텍스트, Markdown, HTML)이 원래 값으로 되돌아가는지, 사이트가 원래 값을 보지 못하는지, 클립보드 읽기 권한이 있는 사이트에서는 되돌리지 않는지, 페이지가 꾸민 복사 알림은 무시하는지, 끄면 그대로인지, 업데이트 뒤 열린 탭에서 안내가 하나만 뜨는지, 옛 버전이 일부만 감싼 탭에서도 새 버전이 나머지를 감싸는지
- 설치·업데이트 전에 열린 탭: 붙여넣기와 끌어다 놓기를 막고 사이트가 원문을 보지 못하는지, 새로고침하면 가리는지 (확장을 시험 도중에 설치하려고 DevTools 프로토콜의 `Extensions.loadUnpacked`를 쓴다)

## 크롬 확장

`apps/extension/`은 [WXT](https://wxt.dev)와 Svelte로 만든 크롬 확장이다.
사이드 패널에서 가리고 되돌리며, ChatGPT·Claude·Gemini에 붙여넣는 글을 자동으로 가리고, 그 사이트에서 복사하는 글은 원래 값으로 되돌린다.

- **만들기:** `npm run fetch-model`을 한 번 한 뒤 `npm run build:extension`.\
  모델과 실행 파일은 `apps/web/public/`의 것을 확장 안에 그대로 넣어서, 확장은 아무것도 내려받지 않는다.
- **불러오기:** Chrome의 `chrome://extensions`에서 개발자 모드를 켜고, "압축해제된 확장 프로그램을 로드합니다"로 `apps/extension/.output/chrome-mv3`를 고른다.\
  툴바의 Hahoe 아이콘을 누르면 사이드 패널이 열린다.
- **구조:**
  - `offscreen` 문서 하나가 규칙과 탐지 모델을 돌린다. 사이드 패널과 붙여넣기가 함께 써서 모델이 메모리에 한 번만 올라간다.
  - 모델은 메모리를 200MB쯤 쓴다. 그래서 AI 사이트에서는 사용자가 입력란을 누르거나 입력란에서 키를 누를 때 비로소 불러오고, 대화를 읽기만 하면 불러오지 않는다.\
    5분 동안 요청이 없으면 offscreen 문서가 쉰다고 알리고, `background`가 처리 중인 요청이 없을 때 문서를 닫는다.\
    다음 요청이 오면 다시 열고 모델을 불러온다(1초쯤). 그동안 붙여넣기는 모델을 기다리고, 사이드 패널은 규칙으로 먼저 찾는다.
  - `background`가 요청을 offscreen 문서로 넘기고 대응표를 맡는다.
  - 대응표는 `chrome.storage.session`에 둔다. 메모리에만 있고, 사이트에 들어가는 스크립트는 읽지 못한다.\
    Chrome은 이 저장소를 브라우저를 닫을 때뿐 아니라 확장이 업데이트되거나 다시 불러와지거나 꺼질 때도 비운다. 웹 스토어의 자동 업데이트도 마찬가지라서, 그 전에 받은 답변은 되돌릴 수 없다.\
    업데이트 직전에 디스크로 옮겨 두는 방법도 있지만, 원래 값을 디스크에 남기지 않으려고 쓰지 않는다(2026-12-09 결정). 대신 패널의 대응표 탭과 되돌리지 못했을 때의 안내에 이 사실을 적는다.
  - "항상 가릴 말"도 기본은 `chrome.storage.session`이다. 패널에서 "이 기기에 저장"을 켜면 `chrome.storage.local`(디스크, 암호화 안 됨)로 옮기고, 끄면 다시 옮기며 디스크에서 지운다.
  - 자동 가리기 여부와 가릴 종류는 개인정보가 없어서 `chrome.storage.local`에 둔다.
  - "새로 시작"은 대응표에 값이 있으면 먼저 묻는다. 지우면 이미 받은 답변을 되돌릴 수 없기 때문이다.
- **붙여넣기 가리기:** `ai.content.ts`가 붙여넣기를 사이트보다 먼저 받아 막고, 가린 글을 대신 넣는다.
  - 붙여넣기를 스스로 처리하는 편집기(ProseMirror 등)에는 가린 글만 담은 붙여넣기 이벤트를 보낸다.
  - 그 밖의 입력란에는 타이핑처럼 넣는다.
  - 가리지 못하면 아무것도 붙여넣지 않는다. 원문이 사이트로 가는 일은 없다.
  - 다른 창(메모장, 다른 탭)에서 끌어다 놓는 글도 같은 방식으로 가려서, 놓은 자리에 넣는다. 같은 입력란 안에서 옮기는 글은 이미 가린 글이라 건드리지 않는다.
  - 일반 텍스트 없이 HTML만 담긴 붙여넣기와 끌어다 놓기는 HTML을 글자로 바꿔서 가린다.
  - 파일(문서, 이미지)은 가리지 않고 사이트로 그대로 보낸다. 대신 파일이 지나갈 때마다 안내를 띄우고, 패널 아래에도 적어 둔다.
  - 사이트 스크립트가 보낼 수 있는 요청은 `warmup`, `paste`, `restore`뿐이다. 대응표 자체는 받지 못하고, 복사한 글을 되돌린 결과만 받는다.
- **복사 되돌리기:** 사이트에서 복사한 글의 자리표시자를 원래 값으로 바꿔 클립보드에 다시 쓴다. 되돌린 글은 클립보드에만 쓰고 페이지에는 넣지 않는다.
  - 선택해 복사하면(Ctrl+C, 우클릭) 사이트가 먼저 클립보드에 쓴 뒤 `ai.content.ts`가 덮어쓴다. 사이트가 자기 형식(Markdown 등)으로 바꿔 쓴 경우에는 그 형식을 되돌린다.
  - 사이트의 복사 버튼은 Clipboard API로 쓰거나, 복사 명령(`execCommand('copy')`)의 copy 이벤트에 `setData`로 쓴다. 둘 다 페이지 쪽 JavaScript 세계에서만 보인다(사이트가 copy 이벤트를 자기 리스너에서 멈추기도 한다).
    그래서 그 세계에서 도는 `ai-clipboard.content.ts`가 무엇을 썼는지(가린 글)를 알려 준다. 이 스크립트는 원래 값을 보지 않는다.
  - 페이지도 이 알림을 꾸며 보낼 수 있어서, 실제 클릭, 키 입력, 복사 뒤 2초 안의 복사만 되돌린다.
  - 텍스트와 함께 HTML도 되돌려서 굵은 글씨, 목록 같은 서식이 남는다.
  - 사용자가 사이트에 클립보드 읽기를 허용했으면 되돌리지 않는다. 사이트가 되돌린 원래 값을 읽을 수 있어서다(클릭 때 자리표시자를 써 두고 되돌린 결과를 읽는 식으로).\
    이때는 사이드 패널에서 되돌리라고 안내한다.
  - 실제 사이트에서 확인한 것(2026-12-09):
    - ChatGPT 복사 버튼은 Markdown을 쓰며 대괄호를 이스케이프한다(`\[이름1\]`). 되돌리기가 이 꼴도 읽는다.
    - ChatGPT 복사 버튼은 2026-12-09 현재 복사 명령을 쓰고, copy 이벤트를 자기 리스너에서 멈춘다. 처음 시험 때는 Clipboard API였다.
    - Claude는 받침을 모를 때 `[이메일1](으)로`처럼 쓰기도 한다. 화면에서는 이 부분이 Markdown 링크가 되어 대괄호가 사라지므로, 선택해 복사하면 그 자리는 되돌리지 못한다. 복사 버튼은 Markdown 원문을 쓰므로 되돌린다.
- **먼저 열려 있던 탭:** Chrome은 확장을 설치·업데이트한 뒤에 여는 페이지에만 사이트 스크립트를 넣는다.
  - 그래서 `background`가 시작할 때 세 사이트의 열린 탭을 확인하고, 스크립트가 없으면 넣는다(`scripting` 권한은 이 일에만 쓴다).
  - 늦게 들어간 스크립트는 사이트의 붙여넣기 리스너보다 뒤에 서서(ChatGPT는 `window`에 리스너가 있다) 사이트가 원문을 먼저 읽을 수 있다.\
    그래서 가리지 않고 붙여넣기를 막는다. 단축키 붙여넣기는 키를 누를 때 막아서 붙여넣기 이벤트 자체가 생기지 않는다. 그런 다음 탭을 새로고침하라고 안내한다.
  - 끌어다 놓기도 막는다. 놓기 전에(`dragover`) 놓을 수 없다고 표시해서 사이트가 놓인 글을 받지 못한다.
  - 업데이트로 확장과 끊긴 옛 스크립트도 붙여넣기를 막고 같은 안내를 한다.
  - 복사는 새 스크립트가 되돌리므로, 새 스크립트가 들어오면(`hahoe-started` 이벤트) 옛 스크립트는 복사 경고를 내지 않는다.
  - 페이지 쪽 스크립트(`ai-clipboard.content.ts`)는 같은 탭에서 옛 버전 옆에 한 번 더 돈다. 그래서 감싸는 함수마다 따로 표시를 남겨 두 번 감싸지 않고, 옛 버전에 없던 것만 새로 감싼다.\
    감싸는 방식을 바꾸면 표시 이름도 바꿔야 새 방식이 들어간다.
- **사이트 더하기:** `src/lib/sites.ts`에 한 줄을 더한다. manifest(사이트 스크립트, 사이트 접근 권한), 사이드 패널 문구, 열린 탭 확인, E2E가 모두 이 목록을 읽는다.
  - 그대로 되는 입력란: 붙여넣기를 스스로 처리하는 편집기(ProseMirror, Quill, Lexical, Slate, CodeMirror 등), textarea와 input, 열린 shadow root 안의 입력란.
  - 사이트별 코드가 필요할 수 있는 경우:
    - 입력란이 iframe 안에 있을 때. 지금은 맨 위 프레임에만 들어간다.
    - 입력란이 닫힌 shadow root 안에 있을 때.
    - 사이트가 붙여넣기 이벤트 없이 클립보드를 직접 읽을 때(`navigator.clipboard.read`). 이 경우는 막을 수 없다.
  - 사이트를 더하면 사이트 접근 권한이 늘어서, 웹 스토어 업데이트 때 Chrome이 확장을 멈추고 권한을 다시 묻는다.\
    사이트를 자주 더할 거라면, 사용자가 사이트마다 켜는 방식(`optional_host_permissions`와 `scripting.registerContentScripts`)으로 바꾸는 편이 낫다.
- **CSP:** 확장 페이지는 `connect-src 'self'`라서 확장 밖으로 요청을 보내지 못한다.
- **타입 검사:** TypeScript 7에서는 svelte-check가 돌지 않는다.\
  그래서 패널 로직은 `src/lib/panel.ts`에 두고 tsc와 vitest로 검사하며, `App.svelte`는 화면 연결만 맡는다.
- **제3자 고지와 아이콘:** `apps/extension/src/public/`에 둔다. WXT는 설정 파일 옆의 `public/`을 기본으로 보므로 `wxt.config.ts`의 `publicDir`로 이 폴더를 가리킨다.\
  확장은 웹 페이지와 담는 것이 조금 달라서(Svelte, WXT가 있고 Workbox는 없다) 고지를 따로 둔다. 웹의 고지를 고치면 이 파일도 함께 고친다.

## 규칙 더하기

규칙은 `packages/ko/src/rules.json`에 데이터로 적는다.\
새 번호 꼴은 대부분 코드 없이 JSON만 고쳐서 더한다.

```json
{
  "id": "brn",
  "type": "BRN",
  "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
  "validate": "brn",
  "score": 0.95
}
```

| 필드 | 뜻 |
|---|---|
| `pattern` | 찾을 꼴(정규식, `u` 플래그로 컴파일) |
| `group` | 이 캡처 그룹만 가린다(`성명: 홍길동`에서 이름만). |
| `validate` | 검증 함수 이름(`packages/ko/src/validators.ts`). 체크섬 등 |
| `context` | 앞(`before`)이나 뒤(`after`)에서 `window` 글자 안에 단서 낱말이 있을 때만 찾는다. |
| `score` | 점수(기본 0.9). `invalidScore`를 주면 검증에 실패해도 그 점수로 남긴다. |
| `note` | 사람이 읽는 설명 |

규칙을 고친 뒤에는 `packages/ko/test/rules.test.ts`에 맞는 예와 틀린 예를 더하고, `npm run eval`로 놓치거나 잘못 가린 곳이 늘지 않았는지 본다.

## 폴더 구성

```
packages/core/   엔진: 탐지기 인터페이스, 겹침 정리, 규칙·사전 탐지기, 가리기·되돌리기 (언어를 모른다)
packages/ko/     한국어 팩: rules.json, 검증 함수, 조사 보정, 탐지 모델 연결
apps/web/        데모 페이지 (Vite): 화면, 모델 워커, 오프라인용 서비스 워커
apps/extension/  크롬 확장 (WXT, Svelte): 사이드 패널, offscreen 모델, AI 사이트 붙여넣기
e2e/             Playwright 테스트와 테스트용 정적 서버
eval/            평가 세트(data/), 채점(score.ts, run.ts, kdpii.ts), 결과(results/)
scripts/         fetch-model.mjs: 탐지 모델과 WASM 실행 파일 받기
docs/            동작 방식, 평가, 개발 문서
```
