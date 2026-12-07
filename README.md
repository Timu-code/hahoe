<div align="center">

# Hahoe

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**AI 채팅에 붙여넣기 전에 한국어 개인정보를 브라우저 안에서 가리고, 답변은 원래대로 되돌리는 도구**

**[데모 열기](https://timu-code.github.io/hahoe/)**

[써 보기](#써-보기) · [동작 방식](#동작-방식) · [찾는 개인정보](#찾는-개인정보) · [평가](#평가) · [개발](#개발) · [한계](#한계) · [폴더 구성](#폴더-구성)

</div>

이름은 하회탈에서 따왔다. 탈이 얼굴을 가리듯, AI는 가린 글만 보고 원래 값은 내 브라우저에만 남는다.

```
원문     홍길동 고객님(010-1234-5678)께서 환불을 요청하셨습니다.
가린 글  [이름1] 고객님([전화1])께서 환불을 요청하셨습니다.        → AI 채팅에 붙여넣는다
AI 답변  [이름1]는 [전화1]로 안내 문자를 받으시게 됩니다.
되돌림   홍길동은 010-1234-5678로 안내 문자를 받으시게 됩니다.      ← 조사도 받침에 맞춘다
```

- **브라우저 안에서만:** 서버가 없다. 탐지 모델(14.7MB)과 실행 파일도 페이지와 같은 곳에서 받고, CSP로 외부 요청을 막는다. 한 번 열면 서비스 워커가 페이지와 모델을 브라우저에 저장해서, 다음부터는 인터넷 없이도 열린다.
- **규칙 + 모델:** 체크섬으로 확인할 수 있는 번호는 규칙으로, 이름·주소처럼 꼴이 정해지지 않은 것은 한국어 개인정보 NER 모델로 찾는다.
- **조사까지 되돌린다:** AI는 자리표시자를 보고 조사를 고른다(`[이름1]`은 '일'로 끝나 받침이 있다). 원래 값으로 되돌릴 때 받침에 맞게 고친다.
- **언어와 엔진을 나눴다:** 엔진(`packages/core`)은 언어를 모르고, 한국어는 언어 팩(`packages/ko`)이다. 다른 언어는 팩을 더해 넓힌다.

## 써 보기

[데모 페이지](https://timu-code.github.io/hahoe/)를 열면 설치 없이 바로 쓸 수 있다. 첫 방문에 페이지, 탐지 모델, 실행 파일(약 30MB)을 받아 브라우저에 저장하고, 다음부터는 인터넷 없이도 열린다.

1. 원문을 붙여넣는다(`예시` 버튼으로 바로 해 볼 수 있다).
2. 찾은 곳을 확인한다. 누르면 가리기를 끄거나 켠다. 같은 값은 함께 바뀐다.
3. 가린 글을 복사해 AI 채팅에 붙여넣는다. 이때 대응표가 확정된다.
4. AI 답변을 붙여넣고, 되돌린 답변을 복사한다.

대응표는 탭의 메모리에만 있고 탭을 닫으면 사라진다. 그래서 새 버전이 배포되어도 쓰던 탭을 새로 고치지 않고, 이 페이지의 탭을 모두 닫았다가 다시 열 때 바뀐다.

### 직접 실행하기

[Node.js](https://nodejs.org) 22.12 이상이 필요하다(최신 LTS 권장).

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # 탐지 모델(약 15MB)을 받고 WASM 실행 파일을 복사한다(처음 한 번)
npm run dev           # http://localhost:5173
```

`npm run fetch-model`은 Hugging Face의 고정된 revision에서 모델을 받고 SHA-256으로 확인한다. Hugging Face에서 받지 못하면 이 저장소의 [릴리스](https://github.com/Timu-code/hahoe/releases/tag/model-koelectra-ko-pii-ner-1e75c01)에 올려 둔 같은 파일을 받는다.

Linux(x64)에서는 `npm install`이 onnxruntime-node의 CUDA 파일(236MB)까지 받는다. Hahoe는 CPU로만 돌려서 필요 없으니 `ONNXRUNTIME_NODE_INSTALL=skip npm install`로 건너뛰어도 된다.

## 동작 방식

1. **찾기:** 사용자 사전, 규칙(`packages/ko/src/rules.json`), 탐지 모델을 함께 돌린다. 같은 곳을 여럿이 찾으면 사용자 사전 > 규칙 > 모델 순서로 하나만 남긴다.
2. **가리기:** 같은 값은 같은 자리표시자를 받고, 번호는 글에 나오는 순서대로 붙는다.
3. **되돌리기:** AI가 바꿔 쓴 꼴(`[이름 1]`, `【이름1】`)도 찾는다. 대응표에 없는 자리표시자는 그대로 두고 알려 준다. 되돌린 값 바로 뒤의 조사(이/가, 은/는, 을/를, 과/와, (으)로 등)를 받침에 맞춘다.

탐지 모델은 [atonlee/koelectra-ko-pii-ner](https://huggingface.co/atonlee/koelectra-ko-pii-ner)(KoELECTRA-small, 파라미터 1,400만 개, Apache-2.0)의 uint8 ONNX 판을 [Transformers.js](https://github.com/huggingface/transformers.js)로 돌린다. 브라우저 실행 파일은 WebGPU가 빠진 onnxruntime-web WASM 판(14.3MB, gzip 3.7MB)을 쓴다. 이 크기의 모델에는 WebGPU가 필요 없어서 Transformers.js가 기본으로 쓰는 WebGPU 판(26.9MB)의 절반 남짓으로 줄였다.

- **Web Worker:** 모델은 별도 스레드에서 돌아서, 긴 글을 넣어도 입력이 끊기지 않는다. 모델을 불러오는 동안에는 규칙으로 먼저 찾는다.
- **워커에도 CSP:** GitHub Pages는 응답 헤더를 바꿀 수 없어 CSP를 `<meta>`로 넣는데, 따로 띄운 워커에는 이 CSP가 걸리지 않는다. 그래서 워커를 blob URL로 띄워 페이지의 CSP를 물려받게 했다.
- **오프라인:** 서비스 워커([vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa))가 페이지, 모델, 실행 파일(30.3MB)을 저장한다. 첫 방문에는 저장이 끝난 뒤 모델을 불러서 큰 파일을 한 번만 받는다.

## 찾는 개인정보

| 종류 | 규칙 | 모델 | 기본으로 가림 |
|---|:---:|:---:|:---:|
| 주민등록번호, 외국인등록번호 | ✓ (체크섬) | ✓ | ✓ |
| 전화번호, 이메일, IP | ✓ | ✓ | ✓ |
| 카드번호 | ✓ (Luhn) | ✓ | ✓ |
| 사업자등록번호 | ✓ (체크섬) | | ✓ |
| 계좌번호 | ✓ (앞에 은행·계좌 낱말이 있거나 뒤에 은행 이름이 있을 때) | ✓ | ✓ |
| 운전면허, 여권(앞에 '여권'이 있을 때), 차량번호 | ✓ | ✓ | ✓ |
| 이름 | 라벨 뒤만(`성명: 홍길동`, `영문 HONG GILDONG`) | ✓ | ✓ |
| 생년월일 | ✓ (생일·태어남 같은 낱말 곁, `98년 4월 22일생`. 오늘 이후 날짜는 뺀다) | ✓ | ✓ |
| 아이디, 비밀번호, 카드 유효기간·CVC, 회원번호 | 라벨이나 단서 낱말 곁 | ✓ | ✓ |
| 혈액형, 종교(속성) | ✓ (종교는 믿음·다님 같은 낱말 곁) | ✓ | ✓ |
| 주소, 우편번호, 개인 링크 | | ✓ | ✓ |
| 부서, 직책 | | ✓ | 끔 |
| 전공 | ✓ (`경영학과`, `기계과 2학년`) | ✓ | 끔 |
| 기관, 장소, 날짜, 시간, 수량 | | ✓ | 끔 |

부서, 직책, 전공은 가리면 AI의 답이 쓸모없어지는 일이 많아서 기본으로 끈다. 페이지에서 종류마다 켜고 끌 수 있다.

2020년 10월부터 새로 받는 주민등록번호는 끝자리 체크섬을 따르지 않는다. 그래서 하이픈이 있는 꼴은 체크섬이 틀려도 낮은 점수로 남긴다.

모델이 찾은 곳은 한 번 거른다(`packages/ko/src/refine.ts`). 낱말 중간에서 시작하는 이름(`지갑`의 `갑`), 감탄사(`에휴`), 해시처럼 생긴 아이디, 다섯 자리가 아닌 우편번호 등은 버린다. 낱말 중간에서 끊긴 영문·숫자는 끝까지 넓힌다.

## 평가

세 가지로 잰다. 기본으로 가리는 종류만 세고, 아래 숫자는 규칙과 모델을 함께 쓰는 기본 설정의 결과다.

| 세트 | 내용 | 가려야 할 곳 | 다 가림 | 잘못 가림 |
|---|---|---:|---:|---:|
| [KDPII](https://zenodo.org/records/10968609) test | 공개된 한국어 대화 데이터, 대화 458개 | 906 | **95.5% (865)** | 62 |
| v1 | 합성 문서 24개: 영문 이름, 표 안의 생년월일, 띄어 쓴 번호, 개인정보처럼 보이는 주문번호·버전·코드 | 105 | 94.3% (99) | 5 |
| v0 | 합성 문서 16개: 고객 문의, 회의록, 서버 로그, 계약서 등 | 78 | 100% (78) | 0 |

- **KDPII test의 숫자가 가장 믿을 만하다.** v0, v1과 KDPII valid는 틀린 곳을 보면서 규칙을 고친 세트라 실제보다 좋게 나온다. KDPII test는 라벨을 옮기는 방법을 정할 때 훑어봤을 뿐이고, 규칙을 고칠 때는 valid에서 틀린 곳만 봤다. 그래도 완전히 처음 보는 데이터는 아니다.
- 규칙과 모델 후처리를 손보기 전과 견주면(KDPII test) 다 가린 곳이 80.2%에서 95.5%로 늘고, 잘못 가린 곳이 79곳에서 62곳으로 줄었다. 생년월일(3/70 → 57/70)과 혈액형·종교(3/92 → 75/92)를 규칙으로 찾게 된 몫이 크다.
- 남은 약점: 잘못 가린 곳은 대부분 모델이 흔한 낱말(`자소서`, `코로나`, `종강`)을 이름으로 본 것이다. 놓친 곳은 주로 단서 없이 나온 종교(`기독교`, `절`)와 생일이라는 말 없이 나온 생년월일이다. 세트별 결과와 틀린 곳 목록은 [eval/results/](eval/results/)에 있다.
- 합성 세트의 번호는 모두 체크섬만 맞춘 가짜 값이다.

KDPII의 라벨은 Hahoe의 종류로 이렇게 옮겼다.

- 이름, 아이디, 이메일, 전화, 카드·계좌·주민·외국인·여권·면허·차량 번호, IP, 생년월일은 그대로 옮긴다. 혈액형, 종교는 속성으로 센다.
- 주소는 번지가 있는 것만 센다. `부산`, `캐나다` 같은 지역은 Hahoe가 장소로 보고 가리지 않는다.
- 직장, 학교, 전공, 나이, 키 같은 나머지 라벨은 Hahoe가 기본으로 가리지 않으므로 세지 않는다. 그곳을 가려도 잘못 가림으로 치지 않는다.
- 번호 앞뒤에 붙은 은행·카드사·지역 이름은 빼고 숫자만 본다. KDPII에는 비밀번호 라벨이 없어서 비밀번호를 가린 곳은 잘못 가림으로 치지 않는다.

KDPII는 연세대학교 김한샘 연구실과 TSCIENTIFIC이 만들어 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)으로 공개한 데이터다. 저장소에는 넣지 않고, 평가할 때 Zenodo에서 받아 MD5를 확인한다.

```
npm run eval                  # v0
npm run eval -- v1            # v1
npm run eval:kdpii            # KDPII test (처음 한 번 6MB를 받는다)
npm run eval:kdpii -- valid   # KDPII valid (틀린 곳을 볼 때)
```

결과는 `eval/results/`에 쓰인다.

## 개발

```
npm test            # 단위 테스트 + 실제 모델 테스트(모델이 있을 때)
npm run typecheck
npm run eval        # 평가 (세트와 KDPII는 위 평가 절 참고)
npm run build       # apps/web/dist (배포본에만 CSP가 들어간다)
npm run preview     # 빌드한 페이지 열기
npm run e2e         # 빌드한 페이지를 Chrome, Firefox, WebKit으로 끝까지 시험(먼저 npm run build)
```

E2E 테스트(`e2e/`)는 설치된 Google Chrome과 Playwright의 Firefox, WebKit(Safari의 엔진)을 쓴다. Firefox와 WebKit은 처음 한 번 `npx playwright install firefox webkit`으로 받는다. 한 브라우저만 돌리려면 `npm run e2e -- --project=chrome`처럼 쓴다. 테스트는 다음을 확인한다.

- 가리기 → 복사 → AI 답변 되돌리기와 조사 보정
- 다른 사이트로 나가는 요청이 없는지, 모델 워커가 페이지 CSP 아래에서 도는지
- 모델과 실행 파일을 한 번만 받는지, 서버가 꺼져도 다시 열리고 탐지되는지
- 서비스 워커가 없을 때도 모델을 한 번만 받는지

규칙은 `packages/ko/src/rules.json`에 데이터로 적는다. 정규식, 검증 함수 이름(체크섬 등), 앞뒤 낱말 조건을 쓸 수 있어서 새 번호 꼴은 대부분 JSON만 고쳐서 더한다.

## 한계

- **모든 개인정보를 찾는다고 보장하지 않는다.** 보내기 전에 가린 글을 직접 확인해야 한다.
- 라벨 없이 쓴 영문 이름, 문맥으로만 알 수 있는 정보(별명, 직함만으로 특정되는 사람 등)는 놓치기 쉽다. 흔한 낱말을 이름으로 잘못 가리기도 한다.
- 데스크톱 Chrome, Firefox와 Safari의 엔진(Playwright의 WebKit)에서 시험했다. 실제 Safari(macOS·iOS)와 모바일 브라우저에서는 아직 시험하지 않았다.
- 아직 웹 페이지뿐이다. AI 채팅 입력창에서 바로 가리는 브라우저 확장은 다음 단계다.
- 파일(PDF, HWP 등)은 아직 읽지 못한다.

## 폴더 구성

```
packages/core/   엔진: 탐지기 인터페이스, 겹침 정리, 규칙·사전 탐지기, 가리기·되돌리기 (언어를 모른다)
packages/ko/     한국어 팩: rules.json, 검증 함수, 조사 보정, 탐지 모델 연결
apps/web/        데모 페이지 (Vite): 화면, 모델 워커, 오프라인용 서비스 워커
eval/            평가 세트(data/), 채점(score.ts, run.ts, kdpii.ts), 결과(results/)
scripts/         fetch-model.mjs: 탐지 모델과 WASM 실행 파일 받기
```

## 비슷한 프로젝트

- [maskingtape](https://github.com/ChoHyeonChan/maskingtape): 한국어 개인정보 비식별화 엔진(Python, 규칙 + 로컬 LLM). 라이브러리·CLI·MCP 서버로 쓴다.
- [가림](https://github.com/antaemong/garim): AI 채팅용 크롬 확장. 붙여넣을 때 번호류를 가리고 답변에서 되돌린다.
- [Microsoft Presidio](https://github.com/microsoft/presidio): 영어 중심의 개인정보 탐지·비식별화 프레임워크.

Hahoe는 브라우저 안에서 도는 경량 모델, 조사 보정, 언어 팩 구조에 집중한다.

## 라이선스

코드는 [MIT](LICENSE). 탐지 모델과 실행 파일의 라이선스는 [NOTICE](NOTICE)와 [apps/web/public/third-party-notices.txt](apps/web/public/third-party-notices.txt)에 있다.
