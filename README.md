<div align="center">

<img src="apps/web/src/assets/hahoe-mask.webp" alt="" width="120">

# Hahoe

**AI 채팅에 붙여넣기 전에 한국어 개인정보를 브라우저 안에서 가리고,<br>답변은 원래대로 되돌린다.**

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[데모 열기](https://timu-code.github.io/hahoe/)** · [동작 방식](docs/how-it-works.md) · [평가](docs/evaluation.md) · [개발](docs/development.md)

</div>

Hahoe(하회)는 경북 안동 하회마을에 전해 오는 하회탈에서 따온 이름이다.\
탈놀이에서 사람들은 탈로 얼굴을 가린 채, 맨얼굴로는 하기 어려운 말을 했다.

Hahoe도 글 속 개인정보에 탈을 씌워 AI에게 마음 놓고 묻게 하고, 답이 오면 탈을 벗겨 원래 값으로 되돌린다.

| 단계 | 글 |
|---|---|
| 원문 | 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. |
| 가린 글 | [이름1] 고객님([전화1])께서 환불을 요청하셨습니다. |
| AI 답변 | [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. |
| 되돌린 답변 | 김철수**가** 환불을 요청했습니다. 연락처는 010-1234-5678입니다. |

## 특징

- **브라우저 안에서만 돈다.** 원문은 기기 밖으로 나가지 않고, 한 번 열면 인터넷 없이도 쓸 수 있다.
- **규칙과 경량 모델을 함께 쓴다.** 번호는 체크섬으로 확인하고, 이름·주소는 14.7MB 한국어 NER 모델이 찾는다.
- **조사까지 맞춘다.** 되돌린 값의 받침에 맞게 조사를 고친다(`[이름1]이` → 김철수가).
- **언어 팩으로 넓힌다.** 엔진은 언어를 모르고, 한국어는 언어 팩으로 붙는다.

## 사용법

[데모](https://timu-code.github.io/hahoe/)를 열면 설치 없이 쓸 수 있다.
첫 방문에 약 33MB를 받아 브라우저에 저장한다.

1. 원문을 붙여넣고 찾은 곳을 확인한다. 누르면 가리기를 끄거나 켠다.
2. 가린 글을 복사해 AI 채팅에 붙여넣는다.
3. AI 답변을 붙여넣고, 되돌린 답변을 복사한다.

자리표시자와 원래 값을 잇는 대응표는 탭의 메모리에만 있고, 탭을 닫으면 사라진다.

## 크롬 확장

같은 엔진을 크롬 확장에도 담았다. 페이지를 오가며 복사하지 않아도 된다.

- **사이드 패널:** 툴바의 Hahoe 아이콘을 누르면 데모 페이지와 같은 화면이 옆에 열린다.
- **붙여넣기 가리기:** ChatGPT, Claude, Gemini에 붙여넣거나 끌어다 놓는 글은 사이트에 닿기 전에 가린다.
- **복사 되돌리기:** 그 사이트에서 답변을 복사하면 자리표시자를 원래 값으로 바꿔 클립보드에 넣는다.
- 대응표는 브라우저 메모리에만 있어서, 브라우저를 닫거나 확장이 업데이트되면 사라진다.
- 파일(문서, 이미지) 속 글은 가리지 않는다. 파일을 올리면 그때마다 알린다.

아직 크롬 웹 스토어에는 없다.\
[직접 실행](#직접-실행)처럼 내려받은 뒤 `npm run build:extension`으로 만들고,
`chrome://extensions`에서 개발자 모드를 켠 다음 "압축해제된 확장 프로그램을 로드합니다"로 `apps/extension/.output/chrome-mv3`를 고른다.
Chrome 116 이상이 필요하다.
확장이 다루는 글과 두는 곳은 [개인정보처리방침](https://timu-code.github.io/hahoe/privacy.html)에 적었다.

## 찾는 개인정보

| 분류 | 기본으로 가리는 것 |
|---|---|
| 사람 | 이름, 생년월일, 혈액형, 종교 |
| 연락처 | 전화번호, 이메일, 주소, 우편번호, 개인 링크 |
| 신분 번호 | 주민·외국인등록번호, 여권·운전면허·차량·사업자등록번호 |
| 금융 | 카드번호·유효기간·CVC, 계좌번호 |
| 계정 | 아이디, 비밀번호, 회원번호, IP |

- 직접 적은 말(프로젝트 이름, 거래처 등)도 항상 가린다.
- 부서, 직책, 전공, 기관, 장소, 날짜, 시간, 수량은 기본으로 끈다. 페이지에서 켤 수 있다.

종류별로 찾는 방법은 [동작 방식](docs/how-it-works.md#찾는-개인정보)에 있다.

## 평가

| 데이터 | 가릴 곳 | 다 가림 | 잘못 가림 |
|---|---:|---:|---:|
| [KDPII](https://zenodo.org/records/10968609) test: 공개 한국어 대화 458개 | 906 | **95.5%** | 62 |
| 합성 문서 v1: 24개 | 105 | 94.3% | 5 |

규칙과 모델을 함께 쓰는 기본 설정의 결과다.
평가 방법과 틀린 곳 목록은 [평가 문서](docs/evaluation.md)에 있다.

## 한계

- **모든 개인정보를 찾는다고 보장하지 않는다.** 보내기 전에 가린 글을 직접 확인해야 한다.
- 흔한 낱말을 이름으로 잘못 가리기도 한다.
- 라벨 없이 쓴 영문 이름, 생일이라는 말 없이 쓴 생년월일은 놓치기 쉽다.
- 탐지 모델을 불러오는 동안에는 규칙으로만 찾아서 이름·주소를 놓친다. 이때는 가린 글 아래에 경고가 뜬다.

## 직접 실행

[Node.js](https://nodejs.org) 22.12 이상이 필요하다.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # 탐지 모델과 WASM 실행 파일 받기 (처음 한 번)
npm run dev           # http://localhost:5173
```

테스트, 평가, 빌드 명령과 폴더 구성은 [개발 문서](docs/development.md)에 있다.

## 이슈

- 놓친 곳, 잘못 가린 곳, 버그는 [이슈](https://github.com/Timu-code/hahoe/issues/new/choose)로 알려 주면 된다.\
  **실제 개인정보 대신 같은 꼴의 가짜 값으로 적어 주기 바란다.**
- 원문이 브라우저 밖으로 나가는 것 같은 보안 문제는 공개 이슈 대신 [보안 정책](SECURITY.md)을 따른다.

## 라이선스

코드는 [MIT](LICENSE).
탐지 모델(Apache-2.0)과 실행 파일의 라이선스는 [NOTICE](NOTICE)와 제3자 고지(데모 [third-party-notices.txt](apps/web/public/third-party-notices.txt), 확장 [third-party-notices.txt](apps/extension/src/public/third-party-notices.txt))에 있다.
