<div align="center">

# Hahoe

**AI 채팅에 붙여넣기 전에 한국어 개인정보를 브라우저 안에서 가리고, 답변은 원래대로 되돌린다.**

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[데모 열기](https://timu-code.github.io/hahoe/)** · [동작 방식](docs/how-it-works.md) · [평가](docs/evaluation.md) · [개발](docs/development.md)

</div>

| 단계 | 글 |
|---|---|
| 원문 | 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. |
| 가린 글 | [이름1] 고객님([전화1])께서 환불을 요청하셨습니다. |
| AI 답변 | [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. |
| 되돌린 답변 | 김철수**가** 환불을 요청했습니다. 연락처는 010-1234-5678입니다. |

이름은 하회탈에서 따왔다. 탈이 얼굴을 가리듯, AI는 가린 글만 보고 원래 값은 내 브라우저에만 남는다.

## 특징

- **브라우저 안에서만 돈다.** 서버가 없고, CSP로 외부 요청을 막는다. 한 번 열면 인터넷 없이도 쓸 수 있다.
- **규칙과 경량 모델을 함께 쓴다.** 번호는 체크섬으로 확인하고, 이름·주소는 14.7MB짜리 한국어 NER 모델이 찾는다.
- **조사까지 되돌린다.** `[이름1]이`를 되돌릴 때 '김철수'의 받침에 맞춰 '김철수가'로 고친다.
- **엔진과 언어 팩을 나눴다.** 엔진은 언어를 모르고, 한국어는 언어 팩 하나다.

## 사용법

[데모](https://timu-code.github.io/hahoe/)를 열면 설치 없이 쓸 수 있다. 첫 방문에 약 30MB를 받아 브라우저에 저장한다.

1. 원문을 붙여넣고 찾은 곳을 확인한다. 누르면 가리기를 끄거나 켠다.
2. 가린 글을 복사해 AI 채팅에 붙여넣는다.
3. AI 답변을 붙여넣고, 되돌린 답변을 복사한다.

대응표는 탭의 메모리에만 있고, 탭을 닫으면 사라진다.

## 찾는 개인정보

- **기본으로 가린다:** 이름, 주민·외국인등록번호, 전화번호, 이메일, 주소, 우편번호, 생년월일, 카드·계좌·여권·운전면허·차량·사업자등록번호, IP, 아이디, 비밀번호, 혈액형·종교, 개인 링크
- **기본으로 끈다:** 부서, 직책, 전공, 기관, 장소, 날짜, 시간, 수량. 페이지에서 켤 수 있다.

종류별 찾는 방법은 [동작 방식](docs/how-it-works.md#찾는-개인정보)에 있다.

## 평가

| 데이터 | 다 가림 | 잘못 가림 |
|---|---:|---:|
| [KDPII](https://zenodo.org/records/10968609) test (공개 한국어 대화 458개, 가릴 곳 906곳) | **95.5%** | 62곳 |
| 합성 문서 v1 (24개, 가릴 곳 105곳) | 94.3% | 5곳 |

규칙과 모델을 함께 쓰는 기본 설정의 결과다. 방법과 틀린 곳 목록은 [평가](docs/evaluation.md)에 있다.

## 한계

- **모든 개인정보를 찾는다고 보장하지 않는다.** 보내기 전에 가린 글을 직접 확인해야 한다.
- 탐지 모델이 준비되기 전에는 규칙으로만 찾아서 이름·주소를 놓친다. 그동안은 가린 글 아래에 경고가 뜬다.
- 흔한 낱말을 이름으로 잘못 가리기도 하고, 라벨 없이 쓴 영문 이름이나 단서 없는 생년월일은 놓치기 쉽다.
- 데스크톱 Chrome, Firefox, WebKit에서 시험했다. 실제 Safari와 모바일 브라우저는 아직 시험하지 않았다.
- 아직 웹 페이지뿐이고(브라우저 확장은 다음 단계), 파일(PDF, HWP 등)은 읽지 못한다.

## 직접 실행

[Node.js](https://nodejs.org) 22.12 이상이 필요하다.

```
git clone https://github.com/Timu-code/hahoe.git
cd hahoe
npm install
npm run fetch-model   # 탐지 모델과 WASM 실행 파일 받기 (처음 한 번)
npm run dev           # http://localhost:5173
```

테스트, 평가, 빌드 명령과 폴더 구성은 [개발](docs/development.md)에 있다.

## 라이선스

코드는 [MIT](LICENSE). 탐지 모델(Apache-2.0)과 실행 파일의 라이선스는 [NOTICE](NOTICE)와 [third-party-notices.txt](apps/web/public/third-party-notices.txt)에 있다.
