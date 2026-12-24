# 기여 안내

한국어 · [English](docs/en/CONTRIBUTING.md)

버그 제보, 규칙 추가, 코드 수정 모두 반긴다.

## 이슈

놓친 곳, 잘못 가린 곳, 버그는 [이슈 양식](https://github.com/Timu-code/hahoe/issues/new/choose)으로 알려 주면 된다.\
**실제 개인정보 대신 같은 꼴의 가짜 값으로 적어 주기 바란다.**\
원문이 기기 밖으로 나가는 것 같은 보안 문제는 [보안 정책](SECURITY.md)에 적힌 대로 비공개로 알려 주기 바란다.

## PR

받아서 돌리는 방법은 [개발 문서](docs/development.md)에, 규칙을 더하는 방법은 [규칙 더하기](docs/rules.md)에 있다. 내기 전에 이 명령을 돌린다.

```
npm run typecheck
npm test
npm run build && npm run build:extension
npm run e2e -- --project=chrome --project=extension
```

- 규칙이나 탐지 모델을 바꿨다면 `npm run eval`로 숫자가 나빠지지 않았는지도 본다([평가](docs/evaluation.md)).
- 하나의 PR에는 한 가지 주제만 담는다.
- 제목은 커밋 메시지와 같은 형식으로 쓰고, 본문에는 바뀐 것, 돌려 본 명령, 아직 안 되는 것을 적는다.
- 사용자에게 보이는 변경은 [변경 기록](CHANGELOG.md) 맨 위의 "다음 판"에 한 줄씩 더한다. 없으면 만든다.

## 커밋 메시지

[Conventional Commits](https://www.conventionalcommits.org/ko/v1.0.0/) 형식으로, 영어로 쓴다.

```
fix(extension): require Chrome 119

PDF.js calls Promise.withResolvers, which Chrome has since 119. In 116
to 118 no PDF could be read, so uploading one always failed.
```

- 제목은 `type(scope): summary` 꼴의 명령문으로, 72자 이하, 마침표 없이 쓴다.\
  고유명사가 아니면 소문자로 시작한다.
- 무엇을 바꿨는지는 제목에, 왜 바꿨는지는 본문에 72칸마다 줄을 바꿔 적는다. 뻔한 변경이면 본문은 없어도 된다.
- 한 커밋에는 한 가지 변경만 담고, 커밋마다 타입 검사와 단위 테스트가 통과하게 한다.
- 병합 커밋의 제목은 PR 제목 뒤에 `(#번호)`를 붙여 만든다.

| type | 쓰는 때 |
|---|---|
| `feat` | 사용자가 쓸 수 있는 기능을 더할 때 |
| `fix` | 버그를 고칠 때 |
| `perf` | 결과는 같고 더 빠르거나 가벼워질 때 |
| `refactor` | 동작은 그대로 두고 코드를 정리할 때 |
| `test`, `docs` | 테스트만, 또는 문서·주석·이슈 양식만 바꿀 때 |
| `build`, `ci` | 빌드 설정과 모델 받기 스크립트, GitHub Actions 워크플로 |
| `chore` | 의존성 업데이트, 판 올리기, 그 밖의 손질 |

scope는 바꾼 폴더다. 여러 곳에 걸치면 가장 중심이 되는 곳을 쓰고, 하나로 정하기 어려우면 뺀다.

- **폴더 이름 그대로:** `core`, `ko`, `files`, `web`, `extension`, `desktop`, `eval`, `e2e`
- **그 밖:** `model`(`train/`), `github`(`.github/`), `deps`(의존성), `release`(판 올리기)
