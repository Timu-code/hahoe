# 개발

한국어 · [English](en/development.md)

코드가 어디서 어떻게 도는지는 [구조](architecture.md)에, 커밋과 PR의 형식은 [기여 안내](../CONTRIBUTING.md)에 있다.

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
  받지 못하면 이 저장소의 [릴리스](https://github.com/Timu-code/hahoe/releases?q=model)에 올려 둔 같은 파일을 받는다. 태그는 `model-`로 시작한다.
- Linux(x64)에서는 `ONNXRUNTIME_NODE_INSTALL=skip npm install`로 받으면\
  쓰지 않는 CUDA 파일(236MB)을 건너뛴다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `npm run typecheck` | 타입 검사 |
| `npm test` | 단위 테스트. 모델이 있으면 실제 모델 테스트도 한다 |
| `npm run eval` | 평가 세트로 채점하기([평가](evaluation.md#돌리기)) |
| `npm run build` | 데모의 배포본 만들기: `apps/web/dist`. CSP는 배포본에만 들어간다 |
| `npm run preview` | 데모의 배포본 열기 |
| `npm run build:extension` | 크롬 확장 만들기: `apps/extension/.output/chrome-mv3` |
| `npm run zip:extension` | 웹 스토어에 올릴 zip: `apps/extension/.output/hahoe-<버전>-chrome.zip` |
| `npm run e2e` | 배포본과 확장을 브라우저에서 시험. `build`와 `build:extension`을 먼저 돌린다 |

### 브라우저 시험

| 프로젝트 | 브라우저 | CI |
|---|---|---|
| chrome | 설치된 Google Chrome | Linux |
| firefox | Playwright의 Firefox | Linux |
| webkit | Playwright의 WebKit | macOS |
| android | Chromium으로 흉내 낸 Pixel 9 | Linux |
| iphone | WebKit으로 흉내 낸 iPhone 15 | macOS |
| extension | 확장을 불러온 Chromium | Linux |

일부만 돌리려면 `npm run e2e -- --project=chrome`처럼 고른다. Playwright의 브라우저는 처음 한 번 받는다.

```
npx playwright install firefox webkit
npx playwright install --no-shell chromium
```

확장은 세 AI 사이트 주소에 띄운 `e2e/extension/ai-site.html`에서 실제 클립보드로 시험한다.\
시험에서는 데모 사이트에 닿지 않게 막고, 그림을 읽는 시험은 글자 읽는 모델을 확장의 캐시에 먼저 넣는다.

### 데스크톱 프로그램

[Rust](https://rustup.rs)와 함께 윈도우는 Visual Studio의 C++ 빌드 도구, macOS는 Xcode의 명령줄 도구가 필요하다.\
Linux는 [Tauri가 적어 둔 라이브러리](https://v2.tauri.app/start/prerequisites/#linux)가 필요하고, 프로그램은 X11에서만 돈다.

```
cd apps/desktop
npx tauri build --debug    # src-tauri/target/debug/hahoe-desktop, macOS에서는 bundle/macos/Hahoe.app도
npx tauri build            # 배포용: src-tauri/target/release/
cargo test --manifest-path src-tauri/Cargo.toml
node test/install.mjs                                      # 윈도우의 설치 도구 시험 (배포용을 만든 뒤)
python3 test/install-unix.py <Hahoe.app이나 실행 파일>     # macOS와 Linux의 설치 도구 시험
```

설치 도구의 시험은 임시 폴더에서 설치, 업데이트, 삭제를 해 본다. 윈도우에서는 시험용 레지스트리 키를 쓴다.\
단축키와 클립보드의 시험(`test/keys.mjs`)은 키보드를 직접 누르므로 GitHub의 macOS와 Linux에서만 돌린다.

## 폴더

```
packages/core/   엔진: 겹침 정리, 규칙·사전 탐지기, 가리기·되돌리기 (언어를 모른다)
packages/ko/     한국어 팩: rules.json, 검증 함수, 조사 고치기, 탐지 모델 연결
packages/files/  파일: DOCX·HWPX·텍스트·PDF·그림 읽기, 가린 사본 쓰기, AI가 만든 파일 되돌리기
packages/texts/  화면에 나오는 글과 화면 언어
packages/ui/     웹과 확장이 함께 쓰는 색, 글꼴, 목록 모양, 움직임, 찾은 값 표시, 파일 저장
apps/web/        데모 페이지 (Vite): 화면, 모델 워커, 서비스 워커, 개인정보처리방침
apps/extension/  크롬 확장 (WXT, Svelte): 사이드 패널, offscreen 모델, AI 사이트 붙여넣기
apps/desktop/    데스크톱 프로그램 (Tauri 2, Rust): 단축키, 클립보드, 트레이, 알림
train/           탐지 모델 미세조정: 데이터 준비, 학습, ONNX 변환 (train/README.md)
eval/            평가 세트, 채점, 결과
e2e/             Playwright 테스트
scripts/         모델 받기, 아이콘 그리기, Rust 라이브러리의 고지 만들기
docs/            문서. assets/에 로고와 문서의 그림, en/에 영어판
```

## 고칠 때 함께 볼 것

- **규칙:** `packages/ko/src/rules.json`. 필드와 고친 뒤 할 일은 [규칙 더하기](rules.md)에 있다.
- **AI 사이트 더하기:** `apps/extension/src/lib/sites.ts`에 주소와 보내기 버튼 선택자를 더한다.\
  사이트 접근 권한이 늘어서, 웹 스토어 업데이트 때 Chrome이 확장을 멈추고 권한을 다시 묻는다.
- **확장의 패널:** TypeScript 7에서는 svelte-check가 돌지 않는다.\
  그래서 로직은 `src/lib/panel.ts`에 두고, `App.svelte`는 화면 연결만 맡는다.
- **색과 글꼴:** `packages/ui/src/tokens.css`. 확장 화면에만 쓰는 값은 `apps/extension/src/assets/tokens.css`에 있다.
- **움직임:** `packages/ui/src/motion.css`와 `motion.ts`. 시스템에서 애니메이션을 끄면 멈춘다.
- **새로 시작:** 지운 글과 대응표는 10초 동안 그 화면의 메모리에 남아 되살릴 수 있다(`motion.ts`의 `BRING_BACK_MS`).\
  시간을 바꾸면 `motion.css`의 밑줄과 개인정보처리방침도 함께 고친다.
- **다루는 글과 두는 곳이 바뀔 때:** `apps/web/privacy.html`(시행일 포함)과 확장의 설치 안내(`welcome`)
- **제3자 고지:** `apps/web/public/`과 `apps/extension/src/public/`의 `third-party-notices.txt`.\
  Rust 라이브러리의 고지는 `Cargo.lock`이 바뀌면 `node scripts/rust-notices.mjs`로 다시 만든다.
- **문서:** 한국어 문서마다 영어판이 있다(`README.en.md`, `docs/en/`). 함께 고친다.\
  다른 언어로는 그 언어를 쓰는 사람에게 맞춰 쓴다.\
  카카오톡은 Slack과 WhatsApp으로 바꾸고, HWPX나 조사처럼 한국에만 있는 것은 짧게 풀어 쓴다.

### 화면의 글

- 글은 `packages/texts/src/ko.ts`에 모아 두고, 코드에는 이름만 쓴다.\
  HTML 페이지에 적힌 글과 페이지 없이 뜨는 프로그램의 글(`main.rs`)은 그 파일에 그대로 둔다.
- 영어 글도 모두 있지만 아직 켜지 않았다. 환경 변수 `HAHOE_ENGLISH=1`을 넣고 빌드하면 켜진다.\
  브라우저 언어를 따르고, 설정이나 웹 페이지 머리글의 버튼으로 바꿀 수 있다.\
  영어로 빌드한 화면은 `english.spec.ts` 두 파일이 시험하고, 시험할 때도 `HAHOE_ENGLISH=1`을 넣는다.

| 글 | 한국어 | 영어 |
|---|---|---|
| 코드에서 쓰는 글 | `packages/texts/src/ko.ts` | `packages/texts/src/en.ts` |
| 웹 페이지 | `apps/web/index.html` | `apps/web/src/page.en.ts` |
| 확장의 설정, 설치 안내 | 각 페이지의 `index.html` | `apps/extension/src/lib/pages.en.ts` |
| 개인정보 종류의 이름과 설명 | `packages/ko/src/labels.ts`, `packages/ko/src/partial.ts` | `packages/ko/src/english.ts` |

- 영어에 빠진 글이 있으면 타입 검사(`en.ts`)나 단위 테스트(나머지)가 실패한다.
- 언어는 화면이 열린 뒤에도 바뀌므로, 글을 모듈의 상수에 담아 두지 않고 보여 줄 때 읽는다.
- 예시 글도 언어마다 따로 있다. 영어로 쓴 주소는 아직 잘 찾지 못해 영어 예시에는 넣지 않는다.
- 개인정보처리방침, 앱과 확장의 소개, 프로그램의 트레이(`main.rs`), 설치 메뉴는 아직 한국어만 있다.
