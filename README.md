<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![크롬 웹 스토어](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=%ED%81%AC%EB%A1%AC%20%EC%9B%B9%20%EC%8A%A4%ED%86%A0%EC%96%B4)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![탐지 모델](https://img.shields.io/badge/%ED%83%90%EC%A7%80%20%EB%AA%A8%EB%8D%B8-hahoe--ko--pii--ner-ffd21e)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

한국어 · [English](README.en.md)

**AI 채팅에 보내는 글과 파일의 한국어 개인정보를 내 기기 안에서 가리고,<br>답변은 조사까지 맞춰 되돌린다.**

**[데모 열기](https://timu-code.github.io/hahoe/)** · [크롬 확장](#크롬-확장) · [윈도우 프로그램](#윈도우-프로그램) · [동작 원리](docs/how-it-works.md) · [평가](docs/evaluation.md) · [변경 기록](CHANGELOG.md) · [로드맵](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc)

<img src="docs/assets/demo.webp" alt="데모 페이지에 고객 문의를 붙여넣고 가리기를 누르자 이름, 전화번호, 이메일이 대응표로 내려가고, [이름1]로 온 AI 답변이 원래 값과 맞는 조사로 되돌아오는 화면" width="880">

<sub>지어낸 값으로 해 본 데모</sub>

</div>

| | 글 |
|---|---|
| 내가 쓴 글 | 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. |
| AI가 받는 글 | **[이름1]** 고객님(**[전화1]**)께서 환불을 요청하셨습니다. |
| AI의 답변 | [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. |
| 되돌린 답변 | 김철수**가** 환불을 요청했습니다. 연락처는 010-1234-5678입니다. |

`[이름1]`처럼 원래 값 대신 넣는 말을 자리표시자라고 부른다. 원래 값은 이 기기에만 남는다.

Hahoe(하회)는 안동 하회탈에서 따온 이름이다.\
글 속 개인정보에 탈을 씌워 AI에게 마음 놓고 묻고, 답이 오면 탈을 벗겨 원래 값으로 되돌린다.

## 특징

- **조사까지 맞춰 되돌린다.** `[이름1]이`는 받침에 맞춰 김철수**가**로 돌아온다.\
  AI가 `[이름 1]`이나 `[NAME1]`처럼 바꿔 써도 알아본다.
- **서버가 없다.** 찾기, 가리기, 되돌리기를 모두 내 기기 안에서 하고, 이용 통계도 모으지 않는다.
- **이름과 주소도 찾는다.** 번호는 규칙이, 이름과 주소는 14.7MB짜리 [한국어 NER 모델](https://huggingface.co/Timu-code/hahoe-ko-pii-ner)이 찾는다.
- **파일도 된다.** DOCX, HWPX, PDF, 그림, 텍스트 파일은 가린 사본으로 바꾸고, AI가 만든 문서 파일은 되돌린다.
- **가명으로도 바꾼다.** 설정에서 고르면 이름, 전화번호, 이메일에 `[이름1]` 대신 김도윤 같은 지어낸 값을 넣는다.
- **나중에도 되돌린다.** 대응표를 암호 건 파일로 내보내 두면 다른 날, 다른 기기에서도 답변을 되돌린다.
- **얼마나 놓치는지 공개한다.** 공개 데이터로 잰 [평가](#평가)와 틀린 곳을 함께 적는다.

지금은 한국어 개인정보만 찾고, 화면도 한국어다. 앞으로 영어, 일본어 등의 탐지 모델과 화면을 더할 예정이다.

## 크롬 확장

ChatGPT, Claude, Gemini에 평소처럼 붙여넣고 답변을 복사하면 된다. 가리고 되돌리는 일은 확장이 한다.\
[크롬 웹 스토어](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)에서 설치한다(Chrome 119 이상). Edge와 네이버 웨일에서도 같은 페이지에서 설치할 수 있다.

| 기능 | 하는 일 |
|---|---|
| 가리기 | 붙여넣는 글과 올리는 DOCX, HWPX, PDF, 그림, 텍스트 파일을 사이트에 닿기 전에 가린다 |
| 보내기 전 확인 | 직접 친 글에 개인정보가 있으면 보내기 전에 가려서 보낼지 묻는다 |
| 복사 되돌리기 | 답변을 복사하면 자리표시자를 원래 값으로 바꿔 클립보드에 넣는다 |
| 원래 값 보기 | 답변 속 자리표시자에 마우스를 올리거나 선택하면 원래 값을 말풍선으로 보여 준다 |

- 툴바의 Hahoe 아이콘을 누르면 사이드 패널이 열린다.\
  글을 직접 가리고, AI가 만든 파일을 되돌리고, 설정을 바꾸는 곳이다.
- 설치나 업데이트 전부터 열려 있던 AI 사이트 탭은 새로고침해야 한다.\
  그 전에는 가릴 수 없어서 붙여넣기와 파일 올리기를 막는다.
- 그림이나 PDF를 처음 올릴 때는 글자를 읽는 모델 약 15MB를 데모 사이트에서 한 번 받는다.

## 윈도우 프로그램

ChatGPT·Claude 데스크톱 앱이나 카카오톡처럼 브라우저 밖에서 글을 보낼 때 쓴다.\
단축키 두 개로 가리고 되돌린다.

| 단축키 | 하는 일 |
|---|---|
| Ctrl+Alt+V | 복사해 둔 글을 가려서 붙여넣고, 클립보드는 원래대로 돌려놓는다 |
| Ctrl+Alt+C | 복사한 AI 답변을 원래 값으로 되돌려 클립보드에 넣는다 |

시작 메뉴에서 PowerShell을 열어 이 명령을 붙여넣고 Enter를 누르면 설치 메뉴가 열린다.\
업데이트와 삭제도 같은 메뉴에서 한다.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

- 64비트 윈도우 10(1809) 이상과 Microsoft Edge WebView2가 필요하다. 관리자 권한은 필요 없다.
- 코드 서명이 없어 윈도우나 백신이 실행을 막을 수 있다. 그때는 설치하지 않고 이유를 알려 준다.
- 탐지 모델까지 모두 들어 있어 인터넷 없이도 된다. 글과 파일은 이 PC 밖으로 보내지 않는다.
- 그냥 Ctrl+V를 누르면 원문이 그대로 붙는다. 단축키는 설정에서 바꿀 수 있다.

## 데모와 앱

[데모](https://timu-code.github.io/hahoe/)를 열면 설치 없이 쓸 수 있다. 첫 방문에 약 17MB를 받고, 그 뒤로는 인터넷 없이도 된다.\
그림이나 PDF를 처음 열 때는 글자를 읽는 모델 약 15MB를 더 받는다.

1. 글을 붙여넣거나 DOCX·HWPX·PDF·그림 파일을 열고 가린 글을 확인한다. 누르면 가리기를 끄고 켜고, 놓친 말은 선택해 더한다.
2. 가린 글을 복사해 AI 채팅에 붙여넣는다. 파일은 가린 사본으로 저장해 올린다.
3. AI 답변을 붙여넣고 되돌린 답변을 복사한다. AI가 만든 파일은 파일 되돌리기로 연다.

PC와 휴대폰에 앱으로 설치할 수도 있다.

- 크롬·Edge: 페이지 위쪽의 앱 설치 버튼을 누른다.
- iPhone·iPad: Safari의 공유 메뉴에서 홈 화면에 추가를 누른다.
- 안드로이드: 설치한 앱이 공유 메뉴에 나타나, 다른 앱의 글은 가리고 AI 앱의 답변은 되돌린다.

## AI 서비스의 설정과 다른 점

학습에 쓰지 않기, 임시 채팅, 대화 삭제 같은 설정은 글이 서버에 닿은 뒤를 맡고, Hahoe는 닿기 전을 맡는다.\
어떤 설정을 골라도 보낸 글은 서버로 가고, 안전 점검이나 법적 보존을 위해 남을 수 있다.\
Hahoe로 가린 부분은 대화가 남거나 유출돼도 자리표시자뿐이다. 둘은 함께 쓰면 된다.

## 평가

| 데이터 | 가릴 곳(개) | 다 가린 비율 | 잘못 가린 곳(개) |
|---|---:|---:|---:|
| [KDPII](https://zenodo.org/records/10968609) test: 공개 한국어 대화 458개 | 906 | **97.8%** | 44 |
| 합성 문서 v1: 24개 | 105 | 95.2% | 2 |

규칙과 모델을 함께 쓰는 기본 설정의 결과다.\
탐지 모델은 KDPII train으로 더 학습해서, test는 모델이 배운 것과 같은 종류의 대화다.\
세트별 결과와 틀린 곳은 [평가 문서](docs/evaluation.md)에, 학습 방법은 [train/README.md](train/README.md)에 있다.

## 한계

- **모든 개인정보를 찾는다고 보장하지 않는다.** 보내기 전에 가린 글을 직접 확인해야 한다.
- 단서 없이 쓴 영문 이름과 생년월일은 놓치기 쉽고, 흔한 낱말을 이름으로 잘못 가리기도 한다.
- 그림과 스캔한 PDF는 글자를 잘못 읽어 놓칠 수 있다. 작은 글씨, 손글씨, 기울어진 사진에서 더 그렇다.
- HWP, GIF 파일과 문서 속 그림은 가리지 못한다.
- 되돌린 글을 복사하면 원래 개인정보가 클립보드에 들어간다.\
  Windows 클립보드 기록(Win+V)이나 동기화를 켜 두었다면 운영체제가 따로 보관하거나 다른 기기로 보낸다.\
  윈도우 프로그램이 클립보드에 넣은 글은 기록과 동기화에서 빠진다.

## 문서

- [동작 원리](docs/how-it-works.md): 찾는 개인정보, 자리표시자, 대응표를 두는 곳
- [평가](docs/evaluation.md): 세트, 숫자 읽는 법, 남은 약점
- [개발](docs/development.md): 받아서 돌리기, 명령, 폴더 구성
- [규칙 더하기](docs/rules.md): rules.json의 필드와 고친 뒤 할 일
- [탐지 모델 학습](train/README.md)
- [개인정보처리방침](https://timu-code.github.io/hahoe/privacy.html), [보안 정책](SECURITY.md), [변경 기록](CHANGELOG.md)

## 이슈와 기여

- 놓친 곳, 잘못 가린 곳, 버그는 [이슈](https://github.com/Timu-code/hahoe/issues/new/choose)로 알려 주면 된다.\
  **실제 개인정보 대신 같은 꼴의 가짜 값으로 적어 주기 바란다.**
- 원문이 브라우저 밖으로 나가는 것 같은 보안 문제는 공개 이슈 대신 [보안 정책](SECURITY.md)에 적힌 대로 비공개로 알려 주기 바란다.
- 코드나 규칙을 보내려면 [기여 안내](CONTRIBUTING.md)를 먼저 본다.

## 라이선스

- 코드: [MIT](LICENSE)
- 함께 담은 탐지 모델(Apache-2.0)과 라이브러리: [NOTICE](NOTICE)
- 라이선스 전문: 제3자 고지 [데모](apps/web/public/third-party-notices.txt) · [확장](apps/extension/src/public/third-party-notices.txt) · [윈도우 프로그램](apps/web/public/program-third-party-notices.txt)

ChatGPT, Claude, Gemini는 각 회사의 상표이며, Hahoe는 이 회사들과 관계없는 개인 프로젝트다.
