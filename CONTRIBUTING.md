# 기여 안내

한국어 · [English](docs/en/CONTRIBUTING.md)

놓친 곳, 잘못 가린 곳, 버그는 [이슈](https://github.com/Timu-code/hahoe/issues/new/choose)로 알려 주면 된다. **실제 개인정보 대신 같은 꼴의 가짜 값으로 적어 주기 바란다.**\
원문이 기기 밖으로 나가는 것 같은 보안 문제는 [보안 정책](SECURITY.md)에 적힌 대로 비공개로 알려 주기 바란다.

## 받아서 돌리기

Node.js 22.12 이상이 필요하다.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # 탐지 모델 등 받기 (처음 한 번)
```

- **데모:** `npm run dev`를 돌리고 [localhost:5173](http://localhost:5173)을 연다.
- **확장:** `npm run build:extension`으로 만든다.\
  `chrome://extensions`에서 개발자 모드를 켜고 "압축해제된 확장 프로그램을 로드합니다"를 누른 뒤,\
  `apps/extension/.output/chrome-mv3` 폴더를 고른다.
- **윈도우 프로그램:** [Rust](https://rustup.rs)와 Visual Studio의 C++ 빌드 도구를 설치한다.\
  `apps/desktop`에서 `npx tauri build --no-bundle`로 만든다.

## 폴더

찾고 가리고 되돌리는 코드는 `packages`에 있다. 데모, 확장 프로그램, 윈도우 프로그램이 이 코드를 함께 쓴다.

| 폴더 | 하는 일 |
|---|---|
| [packages/core](packages/core) | 가리기와 되돌리기 (언어와 상관없는 부분) |
| [packages/ko](packages/ko) | 한국어: 규칙, 조사 맞추기, 탐지 모델 연결 |
| [packages/files](packages/files) | 파일 읽기, 가린 사본 만들기, 파일 되돌리기 |
| [packages/en](packages/en) | 영어 규칙과 탐지 결과 정리 |
| [packages/texts](packages/texts) | 화면에 나오는 글 |
| [packages/ui](packages/ui) | 함께 쓰는 색, 글꼴, 움직임 |
| [apps/web](apps/web) | 데모. 윈도우 프로그램의 화면도 이것이다 |
| [apps/extension](apps/extension) | 크롬 확장 (WXT, Svelte) |
| [apps/desktop](apps/desktop) | 윈도우 프로그램의 단축키와 클립보드 (Tauri, Rust) |
| [train](train) | 탐지 모델 학습 |
| [eval](eval) | 정확도 평가 |
| [e2e](e2e) | 브라우저 테스트 |

## 규칙 더하기

전화번호처럼 꼴이 정해진 값은 정규식으로 찾는다. 새로운 번호 형식은 대부분 규칙 하나만 더하면 된다.

1. [rules.json](packages/ko/src/rules.json)에 항목을 더한다. 이것은 사업자등록번호를 찾는 항목이다.

   ```json
   {
     "id": "brn",
     "type": "BRN",
     "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
     "validate": "brn",
     "score": 0.95
   }
   ```

   | 이름 | 적을 것 |
   |---|---|
   | `id` | 규칙의 이름. 다른 규칙과 겹치지 않게 짓는다 |
   | `type` | 종류. [labels.ts](packages/ko/src/labels.ts)에 있는 것을 쓴다. 맞는 것이 없으면 여기와 [english.ts](packages/ko/src/english.ts)에 더한다. 설정에 나오려면 `labels.ts`의 `TYPE_GROUPS`에, 처음부터 가리려면 `DEFAULT_TYPES`에도 넣는다 |
   | `pattern` | JavaScript 정규식 |
   | `score` | 0에서 1 사이의 점수. 여러 규칙이 같은 곳을 찾으면 점수가 높은 것을 쓴다 |
   | `validate` | 체크섬을 보는 함수의 이름([validators.ts](packages/ko/src/validators.ts)). 없어도 된다 |
   | `context` | 값 가까이에 있어야 하는 낱말. 없어도 된다.<br>예: `{ "window": 12, "before": ["보안코드"] }`는 앞 12글자 안에 "보안코드"가 있을 때만 찾는다 |

   영어 글에서 찾는 규칙은 [rules.ts](packages/en/src/rules.ts)에 같은 꼴로 더하고, 예는 [영어 규칙의 시험](packages/en/test/rules.test.ts)에 더한다.

2. 찾아야 할 예와, 숫자가 하나 더 붙은 번호처럼 찾으면 안 되는 예를 [rules.test.ts](packages/ko/test/rules.test.ts)에 더한다.
3. 고치기 전과 뒤에 [평가](docs/evaluation.md#직접-재-보기)를 돌려, 놓치거나 잘못 가린 곳이 늘지 않았는지 견준다.

## PR

내기 전에 이 명령을 돌린다. 브라우저 테스트에는 Google Chrome도 필요하다.

```
npm run typecheck
npm test
npm run build && npm run build:extension
npx playwright install --no-shell chromium   # 처음 한 번
npm run e2e -- --project=chrome --project=extension
```

- 하나의 PR에는 한 가지 주제만 담는다.
- [변경 기록](CHANGELOG.md)은 PR에 넣지 않는다. 병합한 뒤 저장소 관리자가 언어마다 쓴다.
- 한국어 문서를 고치면 영어판(`README.en.md`, `docs/en/`)도 함께 고친다.
- PR 제목과 커밋 메시지는 [Conventional Commits](https://www.conventionalcommits.org/ko/v1.0.0/) 형식의 영어로, 72자 이하로 쓴다. 괄호에는 바꾼 폴더를 적는다.\
  예: `fix(extension): require Chrome 119`
