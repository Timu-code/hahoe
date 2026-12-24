# 개발

한국어 · [English](en/development.md)

## 받아서 돌리기

Node.js 22.12 이상이 필요하다.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model       # 모델, WASM 실행 파일, PDF.js 파일 받기 (처음 한 번)
npm run dev               # 데모: http://localhost:5173
npm run build:extension   # 확장: apps/extension/.output/chrome-mv3
```

만든 확장은 `chrome://extensions`의 개발자 모드에서 "압축해제된 확장 프로그램을 로드합니다"로 불러온다.

- `npm run fetch-model`은 Hugging Face의 고정된 revision에서 모델을 받아 SHA-256으로 확인한다.\
  탐지 모델을 받지 못하면 이 저장소의 [릴리스](https://github.com/Timu-code/hahoe/releases/tag/model-hahoe-ko-pii-ner-38ce904)에 올려 둔 같은 파일을 받는다.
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

확장은 세 AI 사이트 주소에 띄운 `e2e/extension/ai-site.html`에서 실제 클립보드로 시험한다.\
시험에서는 데모 사이트에 닿지 않게 막고, 그림을 읽는 시험은 글자 읽는 모델을 확장의 캐시에 먼저 넣는다.\
Playwright의 브라우저는 처음 한 번 받는다.

```
npx playwright install firefox webkit
npx playwright install --no-shell chromium
```

</details>

## 폴더 구성

```
packages/core/   엔진: 겹침 정리, 규칙·사전 탐지기, 가리기·되돌리기 (언어를 모른다)
packages/ko/     한국어 팩: rules.json, 검증 함수, 조사 보정, 탐지 모델 연결
packages/files/  파일: DOCX·HWPX·텍스트·PDF·그림 읽기, 가린 사본 쓰기, AI가 만든 파일 되돌리기
packages/texts/  데모, 확장, 윈도우 프로그램의 화면에 나오는 글과 화면 언어
packages/theme/  데모, 확장, 윈도우 프로그램이 함께 쓰는 색, 글꼴, 목록 모양, 움직임
apps/web/        데모 페이지 (Vite): 화면, 모델 워커, 서비스 워커, 개인정보처리방침
apps/extension/  크롬 확장 (WXT, Svelte): 사이드 패널, offscreen 모델, AI 사이트 붙여넣기
apps/desktop/    윈도우 프로그램 (Tauri 2, Rust): 단축키, 클립보드, 트레이, 알림. 창은 apps/web의 페이지
train/           탐지 모델 미세조정: 데이터 준비, 학습, ONNX 변환 (train/README.md)
e2e/             Playwright 테스트
eval/            평가 세트, 채점, 결과
scripts/         fetch-model.mjs: 모델, WASM 실행 파일, PDF.js 파일 받기, app-icons.mjs: 아이콘 그리기
docs/            문서, assets/에 로고와 README 그림
```

찾기, 가리기, 되돌리기가 어떻게 이어지는지와 대응표 형식은 [동작 원리](how-it-works.md)에 있다.

## 웹 페이지

데모 페이지와 휴대폰·PC에 설치한 앱은 모두 `apps/web/`의 같은 페이지다.

<details>
<summary><b>실행 환경</b>: 모델 워커, 교차 출처 격리, CSP</summary>

- **모델 워커:** blob URL로 띄워 페이지의 CSP를 물려받는다. CSP는 헤더 대신 `<meta>`로 넣는다.
- **교차 출처 격리:** GitHub Pages가 못 보내는 COOP, COEP 헤더를 서비스 워커(`src/sw.ts`)가 붙인다.\
  그래야 ONNX Runtime이 스레드 여러 개를 쓴다. 서비스 워커가 맡기 전인 첫 방문에는 1개로 돈다.

</details>

<details>
<summary><b>저장과 업데이트</b>: 대응표, 캐시, 새 버전이 들어오는 때</summary>

- **대응표:** 탭의 메모리에 두고, 설치한 앱에서 "대응표 유지"를 켜면 sessionStorage에도 둔다(`src/keep.ts`).\
  그래서 서비스 워커는 쓰던 탭을 바꾸지 않고, 탭을 모두 닫았다 열 때 새 버전이 들어온다.
- **캐시:** 페이지는 설치할 때, 탐지 모델과 WASM 실행 파일은 처음 불러올 때 저장한다.\
  그래서 모델을 꺼 둔 사람(`localStorage`의 스위치)은 새 모델도 받지 않는다.

</details>

<details>
<summary><b>설치한 앱</b>: 앱 정보, 공유 받기, 휴대폰 앱 화면</summary>

- **앱 정보:** manifest는 `vite.config.ts`에 있고, 아이콘은 `scripts/app-icons.mjs`가 만든다.
- **공유 받기:** 안드로이드 공유 메뉴의 글은 주소와 방문 기록에 남지 않게 POST로 받고, 서비스 워커만 답한다.\
  글은 저장하지 않고 `#shared`로 연 페이지에 넘긴다(`src/share.ts`).\
  자리표시자가 있으면 AI 답변으로 보고 되돌리고, 없으면 가린다.
- **휴대폰 앱 화면:** `public/theme.js`가 첫 화면 전에, 설치한 앱이면서 터치 화면이면 `data-app`을 붙인다.\
  그러면 `src/app-screen.ts`가 단계를 탭 두 개로 나누고, 대응표·설정·정보는 `<dialog>`로 옮긴다.

</details>

<details>
<summary><b>문서 파일</b>: 글 꺼내기, 가린 사본 저장, AI가 만든 파일 되돌리기</summary>

모두 `packages/files/src/`에 있다.

- **열기:** `documents.ts`가 DOCX와 HWPX의 zip을 `DecompressionStream`으로 풀고 XML에서 글만 모은다.\
  글자마다 XML의 어느 곳에서 왔는지 적어 둔다. HWP와 예전 DOC는 여는 방법만 안내한다.
- **가린 사본 저장:** `masked-file.ts`가 적어 둔 곳의 글만 자리표시자로 바꾸고, 필드 코드·링크·차트 속 값도 가린다.\
  글에 없는 메일·전화 링크 주소는 지우고, 차트는 그대로 둔 개체로 센다.\
  문서 속성, 메모, 변경 추적, 첫 쪽 미리 보기, 대체 텍스트, XML 주석은 비우거나 뺀다.\
  `홍길동.png`처럼 사람이 붙인 그림 이름은 `file1.png`로 바꾼다.\
  `zip.ts`가 다시 묶을 때 바꾸지 않은 항목은 압축된 그대로 옮긴다.
- **그림과 PDF 열기:** `pages.ts`가 연다. 이런 파일을 처음 열 때만 PDF.js, 글자 읽는 모델과 함께 불러온다.\
  `ocr.ts`는 PP-OCR 모델 두 개로 줄을 찾아 읽고, 글자마다 그림의 어느 곳에 있는지 적어 둔다.\
  PDF는 들어 있는 글을 먼저 쓰고, 스캔이나 입력 칸처럼 그 글이 덮지 않는 줄만 쪽 그림에서 읽는다.\
  쪽마다 줄 찾기는 하므로 글만 있는 PDF도 한 쪽에 1초쯤 걸린다.
- **그림과 PDF 가리기:** 값의 자리를 칠할 때 양 끝을 가장 가까운 글자 사이로 옮긴다(`page-text.ts`의 `toGaps`).\
  값의 획은 남기지 않고, 바로 뒤에 붙은 조사는 되도록 덮지 않는다. 밑줄과 표의 선은 글자로 보지 않는다.\
  PDF는 `pdf-writer.ts`가 새로 쓴다. 쪽마다 칠한 그림을 넣고, 가린 글을 보이지 않게 겹친다.\
  확장은 가릴 것을 찾지 못해도 새로 쓴 PDF를 넘긴다.\
  원본에는 값이 숨을 자리가 많아 다 살필 수 없기 때문이다.\
  확장에서는 콘텐츠 스크립트가 파일을 조각내 넘기고, offscreen 문서(`offscreen/pages.ts`)가 읽고 칠한다.
- **되돌리기:** AI가 만든 파일에는 적어 둔 곳이 없어, `restored-file.ts`가 XML을 모두 훑는다.\
  문단의 글 조각을 이어 자리표시자를 찾고(`restorations`), 원래 값은 첫 조각에 넣고 나머지는 지운다.\
  링크 주소 같은 속성 값도 되돌리고, 텍스트 파일은 HTML, XML, JSON, CSV에 맞게 이스케이프한다.

</details>

## 크롬 확장

`apps/extension/`은 [WXT](https://wxt.dev)와 Svelte로 만들었다.\
AI 사이트에서 도는 스크립트는 `warmup`, `paste`, `check`, `restore`, `pages` 요청만 보낼 수 있고, 대응표는 받지 못한다.

<details>
<summary><b>모델과 저장</b>: offscreen 문서, 대응표, 설정, 설정 파일</summary>

- **모델:** `offscreen` 문서 하나가 돌리고, 사이드 패널과 AI 사이트가 함께 쓴다.\
  200MB쯤 써서, 입력란을 누를 때 불러오고 5분 동안 쓰지 않으면 닫는다.\
  manifest의 `cross_origin_*_policy`로 격리해 스레드 여러 개로 돈다.
- **글자 읽는 모델:** 확장에 넣지 않고, 그림이나 PDF를 처음 올릴 때 데모 사이트에서 받는다(`lib/ocr-files.ts`).\
  `packages/files/src/ocr-files.json`의 SHA-256과 맞을 때만 캐시에 두고 쓴다. CSP의 `connect-src`에는 그 사이트만 있다.\
  주소에 모델의 판(`revision`)이 들어간다. 모델을 바꿔도 예전 파일을 사이트에 남겨, 이미 설치된 확장이 계속 받게 한다.
- **대응표:** `chrome.storage.session`(메모리)에 둔다.\
  원래 값을 디스크에 남기지 않으려고, 확장 업데이트로 비워져도 옮겨 두지 않는다.
- **번호:** 대응표가 비워져도 종류마다 마지막 번호는 `chrome.storage.local`에 남는다. 값은 남기지 않는다.\
  그다음 번호부터 써서, 예전 답변에 다른 사람의 값이 들어가지 않는다. "새로 시작"을 누르면 1부터 센다.
- **항상 가릴 말:** "이 기기에 저장"을 켰을 때만 `chrome.storage.local`에 둔다.
- **설정:** `Settings.svelte` 하나를 사이드 패널과 옵션 페이지가 함께 쓰고, 값은 `chrome.storage.local`에 둔다.\
  offscreen 문서는 저장소를 못 읽어서, 모델을 쓸지는 주소(`?model=off`)로 넘기고 바뀌면 문서를 다시 연다.
- **설정 파일:** `lib/settings-file.ts`가 맡는다. 대응표는 넣지 않고, 읽을 때는 아는 값만 받는다.

</details>

<details>
<summary><b>AI 사이트에서</b>: 붙여넣기, 파일 올리기, 미리보기, 보내기 전 확인, 복사, 원래 값 보기</summary>

- **붙여넣기:** `ai.content.ts`가 사이트보다 먼저 받아 막고, 가린 글만 넣는다. 못 가리면 아무것도 넣지 않는다.\
  페이지가 꾸민(`isTrusted`가 아닌) 붙여넣기는 가리지 않는다. 가려 주면 페이지가 대응표를 떠볼 수 있다.
- **파일 올리기:** `lib/upload.ts`가 파일을 사이트보다 먼저 받아 막고, 가린 사본을 넘긴다.\
  글은 `paste` 요청으로 가리고, 그림과 PDF는 `pages` 요청으로 읽고 칠한다.\
  파일 선택은 `input` 이벤트에서 입력란을 바로 비워 페이지가 원본을 못 읽게 한다.\
  문서에 붙지 않은 입력란으로 여는 창은 `ai-files.content.ts`가 열기 직전에 그 입력란을 페이지에 붙인다.
- **미리보기:** `lib/preview.ts`는 창을 띄운 동안에도 포커스를 입력란에 둬 넣을 자리를 지킨다.\
  Enter와 Esc는 window의 capture 단계 리스너가 먼저 받아, 사이트가 그 Enter로 보내지 않는다.
- **보내기 전 확인:** `lib/send-check.ts`가 입력란의 Enter와 보내기 버튼(`sites.ts`의 `send`)을 먼저 받는다.\
  입력이 멈출 때마다 `check` 요청으로 미리 확인해 두고, 개인정보가 있을 때만 미리보기 창으로 묻는다.\
  확인에 실패하거나 제한 시간을 넘기면 보내지 않고 다시 확인할지, 그대로 보낼지 묻는다.\
  보내기 버튼 가까이 없는 글 상자, 한글 조합 중의 Enter, 페이지가 꾸민 이벤트는 건드리지 않는다.
- **복사:** 사이트의 복사 버튼이 쓴 글은 페이지 쪽의 `ai-clipboard.content.ts`가 원래 값을 보지 않고 알려 준다.\
  실제 클릭이나 키 입력 뒤 2초 안의 복사만 되돌린다.\
  사이트에 클립보드 읽기 권한이 있으면 되돌리지 않는다.
- **원래 값 보기:** `lib/peek.ts`가 실제 마우스 움직임과 선택에서 자리표시자를 찾는다.\
  원래 값은 하나씩 `restore` 요청으로 받아, 닫힌 shadow root의 말풍선에만 보여 준다.
- **먼저 열려 있던 탭:** 나중에 넣은 스크립트는 사이트보다 늦다.\
  그래서 붙여넣기와 파일 올리기를 막고, 새로고침하라고 알린다.\
  마우스 오른쪽 메뉴로 붙여넣은 것은 막아도 사이트가 먼저 받았을 수 있다.\
  `ai-clipboard.content.ts`는 감싼 함수에 표시를 남겨 옛 버전과 겹쳐 감싸지 않는다.\
  감싸는 방식을 바꾸면 표시 이름도 바꾼다.

</details>

## 윈도우 프로그램

`apps/desktop/`은 [Tauri 2](https://tauri.app)로 만들었다. 창에는 `apps/web`의 배포본이 그대로 들어간다.\
[Rust](https://rustup.rs)와 Visual Studio의 C++ 빌드 도구가 필요하다.

```
cd apps/desktop
npx tauri build --debug --no-bundle    # src-tauri/target/debug/hahoe-desktop.exe
npx tauri build --no-bundle            # 배포용: src-tauri/target/release/hahoe-desktop.exe
cargo test --manifest-path src-tauri/Cargo.toml
node test/install.mjs                  # 설치 도구 시험 (배포용 실행 파일을 만든 뒤)
```

<details>
<summary><b>단축키와 클립보드</b>: 붙여넣고 원래 클립보드 돌려주기</summary>

- **흐름:** 단축키를 누르면 Rust가 클립보드 글을 페이지에 넘기고, 페이지가 가린 글을 돌려주면 Ctrl+V를 대신 누른다.\
  페이지 쪽은 `apps/web/src/desktop.ts`, Rust 쪽은 `src/main.rs`의 `paste`다.
- **클립보드 돌려주기:** 가린 글은 지연 렌더링으로 올려, 다른 프로그램이 읽은 때를 안다(`src/clipboard.rs`).\
  읽은 뒤에만 원래 내용을 돌려주므로 느린 프로그램에도 원문이 붙지 않는다. 읽지 않으면 가린 글을 남기고 알린다.
- **클립보드 기록:** 가린 글과 돌려준 내용은 윈도우의 클립보드 기록(Win+V)과 기기 간 동기화에서 빠진다.
- **대응표:** 붙여넣기에 실패하면 그 글의 값을 대응표에서 다시 뺀다. 그래서 붙여넣기는 하나씩 차례로 처리한다.
- **번호:** 프로그램을 끝내면 대응표는 지워지지만 종류마다 마지막 번호는 남는다(`options.ts`의 `savedNumbers`).\
  다시 켜면 그다음 번호부터 써서, 예전 답변에 다른 사람의 값이 들어가지 않는다. "새로 시작"을 누르면 1부터 센다.
- **멈춘 페이지:** 페이지는 단축키를 받으면 바로 `heard`로 답한다. 5초 안에 답이 없으면 윈도우 안내 창으로 알리고 다시 켤지 묻는다.

</details>

<details>
<summary><b>창과 알림</b>: 제목 표시줄, 실행 옵션</summary>

- **제목 표시줄:** 윈도우의 것을 쓰지 않고 페이지 머리글이 대신한다(`apps/web/src/program-screen.ts`).
- **창 자리:** 크기와 자리를 데이터 폴더의 `window.txt`에 적어 두고 다음에 그 자리에 연다(`src/place.rs`).
- **끝내기:** 트레이에서 끝낼 때 대응표에 값이 있으면 페이지가 먼저 묻는다. 페이지가 답하지 않으면 두 번째에 바로 끝난다.
- **저장하는 설정:** 가릴 종류는 늘 남고, 항상 가릴 말은 사용자가 켰을 때만 남는다(`apps/web/src/options.ts`). 대응표는 저장하지 않는다.
- **알림:** `src/notice.html`. 원래 값은 넣지 않는다.
- **실행 옵션:** `--hidden`은 창 없이 켜고, `--quit`은 켜져 있는 프로그램을 끝내고, `--check`는 켜지는지만 보고 끝난다.

</details>

<details>
<summary><b>설치 도구</b>: <code>irm … | iex</code>로 여는 메뉴</summary>

- **파일:** 저장소 맨 위의 `install.ps1`. `main`에 병합하면 바로 쓰인다.\
  첫 글자 앞에 BOM을 넣지 않는다. `iex`가 명령의 일부로 읽는다.
- **받는 곳:** 릴리스에 붙은 `Hahoe-windows-x64.exe`를 받고, GitHub가 알려 주는 SHA-256과 같을 때만 설치한다.\
  릴리스를 공개하면 `.github/workflows/windows.yml`이 이 파일을 만들어 붙인다.
- **설치하는 곳:** `%LOCALAPPDATA%\Programs\Hahoe`. 관리자 권한은 쓰지 않는다.
- **막힌 실행:** 서명이 없어 윈도우나 백신이 막을 수 있다. 받은 파일을 `--check`로 켜 보고, 안 켜지면 설치하지 않고 알린다.
- **시험:** 임시 폴더와 시험용 레지스트리 키에서 설치, 업데이트, 삭제를 해 본다.

</details>

## 고칠 때 함께 볼 것

- **규칙:** `packages/ko/src/rules.json`. 필드와 고친 뒤 할 일은 [규칙 문서](rules.md)에 있다.
- **AI 사이트 더하기:** `apps/extension/src/lib/sites.ts`에 주소와 보내기 버튼 선택자를 더한다.\
  사이트 접근 권한이 늘어서, 웹 스토어 업데이트 때 Chrome이 확장을 멈추고 권한을 다시 묻는다.
- **확장의 패널 로직:** TypeScript 7에서는 svelte-check가 돌지 않는다.\
  그래서 로직은 `src/lib/panel.ts`에 두고, `App.svelte`는 화면 연결만 맡는다.
- **화면의 글:** `packages/texts/src/ko.ts` 한 파일에 모아 두고, 코드에는 이름만 쓴다.\
  HTML 페이지에 적힌 글과 페이지 없이 뜨는 프로그램의 글(`main.rs`)은 그 파일에 그대로 둔다.
- **영어 화면:** 글은 모두 있지만 아직 켜지 않았다.\
  환경 변수 `HAHOE_ENGLISH=1`을 넣고 빌드하면 브라우저 언어를 따르고, 설정에서 언어를 고를 수 있다.\
  웹 페이지에서는 머리글의 버튼으로도 바꿀 수 있다.\
  언어는 화면이 열린 뒤에도 바뀌므로, 글을 모듈의 상수에 담아 두지 않고 보여 줄 때 읽는다.\
  `en.ts`의 이름이 `ko.ts`와 다르면 타입 검사에서 걸린다.\
  HTML 페이지의 글은 `apps/web/src/page.en.ts`와 `apps/extension/src/lib/pages.en.ts`에 한국어와 짝지어 두고, 빠지면 단위 시험이 실패한다.\
  영어로 빌드한 화면은 `english.spec.ts` 두 파일이 시험한다.\
  빌드할 때도, 시험할 때도 `HAHOE_ENGLISH=1`을 넣는다.\
  종류 이름은 `packages/ko/src/english.ts`에 있고, 새 자리표시자는 `[NAME1]`처럼 쓴다.\
  예시 글도 언어마다 따로 있다. 영어로 쓴 주소는 아직 잘 찾지 못해 영어 예시에는 넣지 않는다.\
  개인정보처리방침, 앱과 확장의 소개, 프로그램의 트레이(`main.rs`), 설치 메뉴는 아직 한국어만 있다.
- **제3자 고지:** `apps/web/public/`과 `apps/extension/src/public/`의 `third-party-notices.txt`.\
  Rust 라이브러리의 고지는 `Cargo.lock`이 바뀌면 `node scripts/rust-notices.mjs`로 다시 만든다.
- **다루는 글과 두는 곳:** `apps/web/privacy.html`(시행일 포함)과 확장의 설치 안내(`welcome`)
- **색과 글꼴:** `packages/theme/tokens.css`. 확장 화면에만 쓰는 값은 `apps/extension/src/assets/tokens.css`
- **새로 시작:** 지운 글과 대응표는 10초 동안 그 화면의 메모리에 남아 되살릴 수 있다(`motion.ts`의 `BRING_BACK_MS`).\
  시간을 바꾸면 `packages/theme/motion.css`의 밑줄과 개인정보처리방침도 함께 고친다.
- **움직임:** `packages/theme/motion.css`와 `apps/web/src/motion.ts`. 시스템에서 애니메이션을 끄면 멈춘다.
- **문서:** 한국어 문서마다 영어판이 있다(`README.en.md`, `docs/en/`). 함께 고친다.
