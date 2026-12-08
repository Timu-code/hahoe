# 개발

## 직접 실행

[Node.js](https://nodejs.org) 22.12 이상이 필요하다(최신 LTS 권장).

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # 탐지 모델(약 15MB)을 받고 WASM 실행 파일을 복사한다(처음 한 번)
npm run dev           # http://localhost:5173
```

- **모델 받기:** `npm run fetch-model`은 Hugging Face의 고정된 revision에서 모델을 받고 SHA-256으로 확인한다. Hugging Face에서 받지 못하면 이 저장소의 [릴리스](https://github.com/Timu-code/hahoe/releases/tag/model-koelectra-ko-pii-ner-1e75c01)에 올려 둔 같은 파일을 받는다.
- **Linux(x64):** `npm install`이 onnxruntime-node의 CUDA 파일(236MB)까지 받는다. Hahoe는 CPU로만 돌려서 필요 없으니 `ONNXRUNTIME_NODE_INSTALL=skip npm install`로 건너뛰어도 된다.

## 명령

```
npm test            # 단위 테스트 + 실제 모델 테스트(모델이 있을 때)
npm run typecheck
npm run eval        # 평가 (자세한 것은 evaluation.md)
npm run build       # apps/web/dist (배포본에만 CSP가 들어간다)
npm run preview     # 빌드한 페이지 열기
npm run e2e         # 빌드한 페이지를 Chrome, Firefox, WebKit으로 끝까지 시험(먼저 npm run build)
```

## E2E 테스트

`e2e/`의 테스트는 설치된 Google Chrome과 Playwright의 Firefox, WebKit(Safari의 엔진)을 쓴다.

- Firefox와 WebKit은 처음 한 번 `npx playwright install firefox webkit`으로 받는다.
- 한 브라우저만 돌리려면 `npm run e2e -- --project=chrome`처럼 쓴다.

확인하는 것:

- 가리기 → 복사 → AI 답변 되돌리기와 조사 보정
- 글을 고친 뒤 다시 찾기가 끝날 때까지 가린 글이 어긋나지 않고, 복사 버튼이 막히는지
- 다른 사이트로 나가는 요청이 없는지, 모델 워커가 페이지 CSP 아래에서 도는지
- 모델과 실행 파일을 한 번만 받는지, 서버가 꺼져도 다시 열리고 탐지되는지
- 서비스 워커가 없을 때도 모델을 한 번만 받는지
- 탐지 모델을 불러오지 못하면 가린 글 아래에 경고가 뜨는지

## 규칙 더하기

규칙은 `packages/ko/src/rules.json`에 데이터로 적는다. 정규식, 검증 함수 이름(체크섬 등), 앞뒤 낱말 조건을 쓸 수 있어서 새 번호 꼴은 대부분 JSON만 고쳐서 더한다.

## 폴더 구성

```
packages/core/   엔진: 탐지기 인터페이스, 겹침 정리, 규칙·사전 탐지기, 가리기·되돌리기 (언어를 모른다)
packages/ko/     한국어 팩: rules.json, 검증 함수, 조사 보정, 탐지 모델 연결
apps/web/        데모 페이지 (Vite): 화면, 모델 워커, 오프라인용 서비스 워커
eval/            평가 세트(data/), 채점(score.ts, run.ts, kdpii.ts), 결과(results/)
scripts/         fetch-model.mjs: 탐지 모델과 WASM 실행 파일 받기
docs/            동작 방식, 평가, 개발 문서
```
