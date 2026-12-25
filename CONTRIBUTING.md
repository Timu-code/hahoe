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
npm run fetch-model       # 탐지 모델 등 받기 (처음 한 번)
npm run dev               # 데모: http://localhost:5173
npm run build:extension   # 확장: apps/extension/.output/chrome-mv3
```

만든 확장은 `chrome://extensions`에서 개발자 모드를 켜고 "압축해제된 확장 프로그램을 로드합니다"로 불러온다.\
윈도우 프로그램은 [Rust](https://rustup.rs)와 Visual Studio의 C++ 빌드 도구를 설치한 뒤, `apps/desktop`에서 `npx tauri build --no-bundle`로 만든다.

## 폴더

데모, 확장, 윈도우 프로그램은 모두 `packages/`의 같은 코드로 찾고 가리고 되돌린다.

```
packages/core/    가리기와 되돌리기 (언어와 상관없는 부분)
packages/ko/      한국어: 규칙(rules.json), 조사 맞추기, 탐지 모델 연결
packages/files/   파일 읽기, 가린 사본 만들기, 파일 되돌리기
packages/texts/   화면에 나오는 글
packages/ui/      함께 쓰는 색, 글꼴, 움직임
apps/web/         데모. 윈도우 프로그램의 화면도 이것이다
apps/extension/   크롬 확장 (WXT, Svelte)
apps/desktop/     윈도우 프로그램의 단축키와 클립보드 (Tauri, Rust)
train/            탐지 모델 학습
eval/             정확도 평가
e2e/              브라우저 테스트
```

## 규칙 더하기

전화번호처럼 꼴이 정해진 값은 [rules.json](packages/ko/src/rules.json)의 정규식으로 찾는다.\
새로운 번호 형식은 대부분 여기에 한 항목만 더하면 된다. 이것은 사업자등록번호를 찾는 항목이다.

```json
{
  "id": "brn",
  "type": "BRN",
  "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
  "validate": "brn",
  "score": 0.95
}
```

- `type`은 종류다. 새 종류라면 [labels.ts](packages/ko/src/labels.ts)와 [english.ts](packages/ko/src/english.ts)에 이름을 더한다.
- `score`는 0에서 1 사이의 점수다. 여러 규칙이 같은 곳을 찾으면 점수가 높은 것을 쓴다.
- `validate`에는 체크섬을 보는 함수의 이름([validators.ts](packages/ko/src/validators.ts))을, `context`에는 앞이나 뒤에 있어야 하는 낱말을 적는다.\
  둘 다 없어도 된다.
- 맞는 예와 틀린 예를 [rules.test.ts](packages/ko/test/rules.test.ts)에 더한다.
- `npm run eval`로 놓치거나 잘못 가린 곳이 늘지 않았는지 본다([평가](docs/evaluation.md)).

## PR

내기 전에 이 명령을 돌린다.\
브라우저 테스트에는 Google Chrome과, 처음 한 번 `npx playwright install --no-shell chromium`으로 받는 Chromium이 필요하다.

```
npm run typecheck
npm test
npm run build && npm run build:extension
npm run e2e -- --project=chrome --project=extension
```

- 하나의 PR에는 한 가지 주제만 담는다.
- 사용자에게 보이는 변경은 [변경 기록](CHANGELOG.md) 맨 위의 "다음 판"에 한 줄 더한다. 없으면 만든다.
- 한국어 문서를 고치면 영어판(`README.en.md`, `docs/en/`)도 함께 고친다.
- PR 제목과 커밋 메시지는 [Conventional Commits](https://www.conventionalcommits.org/ko/v1.0.0/) 형식의 영어로, 72자 이하로 쓴다. 괄호에는 바꾼 폴더를 적는다.\
  예: `fix(extension): require Chrome 119`
