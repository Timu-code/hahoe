# 개발

받아서 돌리는 방법은 [README](../README.md#더-알아보기)의 직접 실행에 있다.

- `npm run fetch-model`은 Hugging Face의 고정된 revision에서 모델을 받아 SHA-256으로 확인한다.\
  받지 못하면 이 저장소의 [릴리스](https://github.com/Timu-code/hahoe/releases/tag/model-hahoe-ko-pii-ner-38ce904)에 올려 둔 같은 파일을 받는다.
- Linux(x64)에서는 `ONNXRUNTIME_NODE_INSTALL=skip npm install`로 onnxruntime-node의 CUDA 파일(236MB)을 건너뛰어도 된다.

## 명령

```
npm test            # 단위 테스트 (모델이 있으면 실제 모델 테스트도)
npm run typecheck   # 타입 검사
npm run eval        # 평가 (evaluation.md 참고)
npm run build       # 배포본 만들기: apps/web/dist, CSP는 배포본에만 들어간다
npm run build:extension   # 크롬 확장 만들기: apps/extension/.output/chrome-mv3
npm run zip:extension     # 웹 스토어에 올릴 zip: apps/extension/.output/hahoe-<버전>-chrome.zip
npm run preview     # 배포본 열기
npm run e2e         # 배포본과 확장을 브라우저에서 시험 (먼저 build, build:extension)
```

<details>
<summary><b>E2E가 쓰는 브라우저</b>: 브라우저 셋, 휴대폰 화면 둘, 확장</summary>

| 프로젝트 | 브라우저 | CI |
|---|---|---|
| chrome | 설치된 Google Chrome | Linux |
| firefox | Playwright의 Firefox | Linux |
| webkit | Playwright의 WebKit | macOS |
| android | Chromium으로 흉내 낸 Pixel 9 | Linux |
| iphone | WebKit으로 흉내 낸 iPhone 15 | macOS |
| extension | 확장을 불러온 Chromium | Linux |

Playwright의 브라우저는 처음 한 번 `npx playwright install firefox webkit`과 `npx playwright install --no-shell chromium`으로 받는다.\
확장은 세 AI 사이트 주소에 대신 띄운 시험 페이지(`e2e/extension/ai-site.html`)에서 실제 클립보드와 키 입력으로 시험한다.

</details>

## 폴더 구성

```
packages/core/   엔진: 겹침 정리, 규칙·사전 탐지기, 가리기·되돌리기 (언어를 모른다)
packages/ko/     한국어 팩: rules.json, 검증 함수, 조사 보정, 탐지 모델 연결
packages/files/  문서 파일: DOCX·HWPX·텍스트 읽기, 가린 사본 쓰기, AI가 만든 파일 되돌리기
apps/web/        데모 페이지 (Vite): 화면, 모델 워커, 서비스 워커, 개인정보처리방침
apps/extension/  크롬 확장 (WXT, Svelte): 사이드 패널, offscreen 모델, AI 사이트 붙여넣기
train/           탐지 모델 미세조정: 데이터 준비, 학습, ONNX 변환 (train/README.md)
e2e/             Playwright 테스트
eval/            평가 세트, 채점, 결과
scripts/         fetch-model.mjs: 탐지 모델과 WASM 실행 파일 받기
```

## 웹 페이지

데모 페이지와 휴대폰·PC에 설치한 앱은 모두 `apps/web/`의 같은 페이지다.

<details>
<summary><b>실행 환경</b>: 모델 워커, 교차 출처 격리, CSP</summary>

- **모델:** Web Worker에서 돈다.
- **교차 출처 격리:** 서비스 워커(`src/sw.ts`)가 페이지와 파일에 COOP, COEP 헤더를 붙인다.\
  그래야 ONNX Runtime이 스레드 여러 개를 쓸 수 있는데, GitHub Pages는 이 헤더를 보낼 수 없다.\
  서비스 워커가 페이지를 맡기 전인 첫 방문에는 스레드 1개로 돈다.
- **CSP:** GitHub Pages에서는 헤더를 못 바꿔 `<meta>`로 넣는다.\
  모델 워커는 blob URL로 띄워 이 CSP를 물려받게 한다.

</details>

<details>
<summary><b>저장과 업데이트</b>: 대응표, 캐시, 새 버전이 들어오는 때</summary>

- **대응표:** 탭의 메모리에만 둔다. 설치한 앱에서 사용자가 켤 때만 sessionStorage에도 둔다(`src/keep.ts`).\
  그래서 서비스 워커는 쓰던 탭을 바꾸지 않고, 탭을 모두 닫았다가 다시 열 때 새 버전이 들어온다.
- **캐시:** 페이지는 서비스 워커를 설치할 때, 탐지 모델과 WASM 실행 파일은 처음 불러올 때 저장한다.\
  그래서 탐지 모델을 꺼 둔 사람은 새 모델이 나와도 받지 않는다. 스위치는 `localStorage`에 둔다.

</details>

<details>
<summary><b>설치한 앱</b>: 앱 정보, 공유 받기, 휴대폰 앱 화면</summary>

- **앱 정보:** manifest는 `vite.config.ts`에 있다.\
  아이콘은 `node scripts/app-icons.mjs`가 로고를 그려 `public/icons/`에 만든다.
- **공유 받기:** 안드로이드 공유 메뉴로 받은 글은 POST로 오고, 서비스 워커만 이 요청에 답한다.\
  GET으로 받으면 글이 주소와 방문 기록에 남기 때문이다.\
  서비스 워커는 글을 저장하지 않고, 페이지를 `#shared`로 열어 요청이 오면 넘긴다(`src/share.ts`).\
  받은 글에 Hahoe의 자리표시자가 있으면 AI 답변으로 보고 되돌리고, 없으면 가린다.
- **휴대폰 앱 화면:** 휴대폰에 설치한 앱은 같은 페이지를 앱 화면으로 바꿔 보여 준다(`src/app-screen.ts`).\
  `public/theme.js`가 첫 화면을 그리기 전에 설치한 앱이면서 터치 화면인지 보고 `data-app`을 붙인다.\
  그러면 단계를 탭 두 개로 나누고, 대응표·설정·정보는 아래에서 올라오는 `<dialog>`로 옮긴다.\
  브라우저 탭과 PC에 설치한 앱의 화면은 그대로다.

</details>

<details>
<summary><b>문서 파일</b>: 글 꺼내기, 가린 사본 저장, AI가 만든 파일 되돌리기</summary>

- **열기:** `packages/files/src/`의 `documents.ts`가 브라우저 안에서 글을 꺼낸다.\
  DOCX와 HWPX는 XML을 담은 zip이라, `DecompressionStream`으로 풀고 작은 XML 읽기로 글만 모은다.\
  꺼낸 글의 글자마다 XML의 어느 곳에서 왔는지도 적어 둔다.\
  HWP, PDF, 예전 DOC는 알아보기만 하고 여는 방법을 안내한다.
- **가린 사본 저장:** `masked-file.ts`가 열 때 적어 둔 곳을 따라 XML의 글만 자리표시자로 바꾼다.\
  zip은 `zip.ts`가 다시 묶고, 바꾸지 않은 항목은 압축된 그대로 옮긴다.\
  문서 속성, 메모, 변경 추적, 첫 쪽 미리 보기, 대체 텍스트는 비우거나 뺀다.\
  필드 코드와 링크에 가린 값이 있으면 그것도 가린다. 그림과 삽입한 개체는 그대로 두고 개수를 알린다.
- **되돌리기:** AI가 만든 파일에는 적어 둔 곳이 없어서, `restored-file.ts`는 zip 속 XML을 모두 훑는다.\
  문단마다 글 조각을 이어 자리표시자를 찾고(`restorations`), 원래 값은 첫 조각에 넣는다.\
  여러 조각에 걸친 자리표시자의 나머지는 지운다. 링크 주소와 대체 텍스트 같은 속성 값도 되돌린다.\
  텍스트 파일은 HTML, XML, JSON, CSV에 맞게 값을 이스케이프한다.

</details>

## 크롬 확장

`apps/extension/`은 [WXT](https://wxt.dev)와 Svelte로 만들었다.\
AI 사이트에서 도는 스크립트는 `warmup`, `paste`, `check`, `restore` 요청만 보낼 수 있고, 대응표는 받지 못한다.

<details>
<summary><b>모델과 저장</b>: offscreen 문서, 대응표, 설정, 설정 파일</summary>

- **모델:** `offscreen` 문서 하나가 돌리고, 사이드 패널과 붙여넣기가 함께 쓴다.\
  메모리를 200MB쯤 써서, 입력란을 누를 때 불러오고 5분 동안 쓰지 않으면 문서를 닫는다.\
  manifest의 `cross_origin_embedder_policy`, `cross_origin_opener_policy`로 확장 페이지를 격리해 스레드 여러 개로 돌린다.
- **대응표:** `chrome.storage.session`(메모리)에 둔다.\
  확장이 업데이트되면 비워지지만, 원래 값을 디스크에 남기지 않으려고 옮겨 두지 않는다.\
  "항상 가릴 말"은 "이 기기에 저장"을 켰을 때만 `chrome.storage.local`에 둔다.
- **설정:** `src/components/Settings.svelte` 하나를 사이드 패널(톱니바퀴)과 옵션 페이지가 함께 쓴다.\
  값은 `chrome.storage.local`에 둔다.\
  offscreen 문서는 저장소를 읽지 못해서, 모델을 쓸지는 문서 주소(`?model=off`)로 넘긴다.\
  모델을 켜거나 끄면 쓰지 않는 문서를 닫고, 다음 요청 때 새 설정으로 연다.
- **설정 파일:** `lib/settings-file.ts`가 쓰고 읽는다.\
  대응표는 넣지 않고, 읽을 때는 아는 설정과 사이트, 종류만 받는다.

</details>

<details>
<summary><b>AI 사이트에서</b>: 붙여넣기, 파일 올리기, 미리보기, 보내기 전 확인, 복사, 원래 값 보기</summary>

- **붙여넣기:** `ai.content.ts`가 사이트보다 먼저 받아 막고 가린 글만 넣는다.\
  가리지 못하면 아무것도 넣지 않는다. 페이지가 꾸민(`isTrusted`가 아닌) 붙여넣기는 가리지 않는다.\
  가려 주면 페이지가 추측한 값이 대응표에 있는지 알아낼 수 있어서다.
- **파일 올리기:** 붙여넣기, 끌어다 놓기, 파일 선택으로 올리는 파일은 `lib/upload.ts`가 맡는다.\
  DOCX, HWPX, 텍스트 파일은 사이트보다 먼저 받아 막고, 글만 `paste` 요청으로 가려 사본을 넘긴다.\
  파일 선택은 `input` 이벤트에서 입력란을 바로 비워, 페이지가 원본을 읽지 못하게 한다.\
  페이지 밖의 입력란으로 여는 파일 선택 창도 있다.\
  그 입력란은 `ai-files.content.ts`가 창을 열기 직전에 페이지에 넣는다.
- **미리보기:** `lib/preview.ts`는 가린 글을 보여 주는 동안 포커스를 입력란에 둬서 넣을 자리를 지킨다.\
  Enter와 Esc는 스크립트가 시작할 때 window의 capture 단계에 단 리스너가 먼저 받는다.\
  그래서 사이트가 그 Enter를 보내기로 받지 않는다. 같은 창이 보내기 전 확인에서도 쓰인다.
- **보내기 전 확인:** `lib/send-check.ts`가 입력란의 Enter와 보내기 버튼(`sites.ts`의 `send`)을 먼저 받는다.\
  입력이 멈출 때마다 `check` 요청으로 미리 확인해 두어, 개인정보가 없는 글은 막지 않고 보낸다.\
  있으면 미리보기 창으로 묻고, 고른 뒤에는 보내기 버튼을 눌러 다시 보낸다.\
  보내기 버튼이 가까이 없는 글 상자, 한글 조합 중의 Enter, 페이지가 꾸민 이벤트는 건드리지 않는다.
- **복사:** 사이트의 복사 버튼이 쓴 글은 페이지 쪽에서 도는 `ai-clipboard.content.ts`가 알려 준다.\
  이 스크립트는 원래 값을 보지 않는다.\
  실제 클릭이나 키 입력 뒤 2초 안의 복사만 되돌리고, 사이트에 클립보드 읽기가 허용돼 있으면 되돌리지 않는다.
- **원래 값 보기:** `lib/peek.ts`가 실제 마우스 움직임과 선택에서 자리표시자를 찾는다.\
  원래 값은 자리표시자 하나씩 `restore` 요청으로 받아, 닫힌 shadow root의 말풍선에만 보여 준다.
- **먼저 열려 있던 탭:** `background`가 시작할 때 스크립트를 넣는다.\
  사이트의 리스너보다 늦어서, 붙여넣기를 막고 새로고침하라고 알린다.\
  `ai-clipboard.content.ts`는 감싼 함수마다 표시를 남겨 옛 버전과 겹쳐 감싸지 않는다.\
  감싸는 방식을 바꾸면 표시 이름도 바꾼다.

</details>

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

고친 뒤에는 `packages/ko/test/rules.test.ts`에 맞는 예와 틀린 예를 더하고, `npm run eval`로 놓치거나 잘못 가린 곳이 늘지 않았는지 본다.

## 고칠 때 함께 볼 것

- **AI 사이트 더하기:** `apps/extension/src/lib/sites.ts`에 주소와 보내기 버튼 선택자를 더한다.\
  사이트 접근 권한이 늘어서, 웹 스토어 업데이트 때 Chrome이 확장을 멈추고 권한을 다시 묻는다.
- **확장의 패널 로직:** TypeScript 7에서는 svelte-check가 돌지 않는다.\
  그래서 로직은 `src/lib/panel.ts`에 두고, `App.svelte`는 화면 연결만 맡는다.
- **제3자 고지:** `apps/web/public/`과 `apps/extension/src/public/`의 `third-party-notices.txt`
- **다루는 글과 두는 곳:** `apps/web/privacy.html`(시행일 포함)과 확장의 설치 안내(`welcome`)
- **색과 글꼴:** `apps/extension/src/assets/tokens.css`와 `apps/web/src/style.css`의 토큰
