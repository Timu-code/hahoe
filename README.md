<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**AI 채팅에 보내는 글과 파일의 한국어 개인정보를 내 기기 안에서 가리고,<br>답변은 조사까지 맞춰 되돌린다.**

**[데모 열기](https://timu-code.github.io/hahoe/)** · [크롬 확장](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [윈도우 프로그램](#윈도우-프로그램) · [쓰는 법](docs/usage.md) · [English](README.en.md)

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![크롬 웹 스토어](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=%ED%81%AC%EB%A1%AC%20%EC%9B%B9%20%EC%8A%A4%ED%86%A0%EC%96%B4)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![탐지 모델](https://img.shields.io/badge/%ED%83%90%EC%A7%80%20%EB%AA%A8%EB%8D%B8-hahoe--ko--pii--ner-ffd21e)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src="docs/assets/demo.webp" alt="데모 페이지에 고객 문의를 붙여넣고 가리기를 누르자 이름, 전화번호, 이메일이 대응표로 내려가고, [이름1]로 온 AI 답변이 원래 값과 맞는 조사로 되돌아오는 화면" width="880">

</div>

<p align="center">
<picture>
  <source media="(max-width: 700px)" width="400" srcset="docs/assets/example-narrow.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.svg">
  <img src="docs/assets/example.svg" width="880" alt="내가 쓴 글: 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. AI가 받는 글: [이름1] 고객님([전화1])께서 환불을 요청하셨습니다. AI의 답변: [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. 되돌린 답변: 김철수가 환불을 요청했습니다. 연락처는 010-1234-5678입니다.">
</picture>
</p>

Hahoe(하회)는 안동 하회탈에서 따온 이름이다. 개인정보에 탈을 씌워 AI에게 묻고, 답이 오면 탈을 벗긴다.

## 시작하기

| 쓰는 곳 | 쓰는 방법 |
|---|---|
| ChatGPT, Claude, Gemini 웹 | **[크롬 확장](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)**<br>평소처럼 붙여넣고, 답변을 복사한다 |
| 데스크톱 앱, 카카오톡 | **[윈도우 프로그램](#윈도우-프로그램)**<br>Ctrl+Alt+V로 가려서 붙여넣고, Ctrl+Alt+C로 되돌려 복사한다 |
| 휴대폰, 다른 AI 서비스 | **[데모](https://timu-code.github.io/hahoe/)**<br>설치 없이 페이지에서 가리고 되돌린다. 앱으로 설치해도 된다 |

파일 올리기, 설정, 알아 둘 것은 [쓰는 법](docs/usage.md)에 있다.

### 윈도우 프로그램

시작 메뉴에서 PowerShell을 열어 이 명령을 붙여넣고 Enter를 누르면 설치 메뉴가 열린다.\
업데이트와 삭제도 같은 메뉴에서 한다.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## 특징

- **조사까지 맞춰 되돌린다.** `[이름1]이`는 김철수**가**로 돌아온다. AI가 `[NAME1]`처럼 바꿔 써도 알아본다.
- **서버가 없다.** 찾기, 가리기, 되돌리기를 모두 내 기기 안에서 하고, 이용 통계도 모으지 않는다.
- **이름과 주소도 찾는다.** 번호는 규칙이, 이름과 주소는 14.7MB짜리 [한국어 NER 모델](https://huggingface.co/Timu-code/hahoe-ko-pii-ner)이 찾는다.
- **파일도 된다.** DOCX, HWPX, PDF, 그림, 텍스트 파일은 가린 사본으로 바꾸고, AI가 만든 문서는 되돌린다.
- **AI 서비스의 설정과 다르다.** 학습에 쓰지 않기, 임시 채팅은 글이 서버에 닿은 뒤를, Hahoe는 닿기 전을 맡는다.

## 정확도와 한계

공개 한국어 대화 458개([KDPII](https://zenodo.org/records/10968609) test)의 개인정보 906곳 가운데 **97.8%를 다 가렸고**, 개인정보가 아닌 44곳도 가렸다.\
탐지 모델이 배운 것과 같은 종류의 대화라, 다른 글에서는 더 놓칠 수 있다. 자세한 결과는 [평가](docs/evaluation.md)에 있다.

- **모든 개인정보를 찾는다고 보장하지 않는다.** 보내기 전에 가린 글을 직접 확인해야 한다.
- 그림과 스캔한 PDF는 글자를 잘못 읽어 놓칠 수 있다. HWP, GIF 파일과 문서 속 그림은 가리지 못한다.
- 지금은 한국어 개인정보만 찾고, 화면도 한국어다. 앞으로 영어, 일본어 등의 탐지 모델과 화면을 더할 예정이다.

## 문서

- [쓰는 법](docs/usage.md): 확장, 윈도우 프로그램, 데모와 앱, 설정, 대응표
- [동작 원리](docs/how-it-works.md): 찾는 개인정보, 자리표시자, 대응표를 두는 곳
- [평가](docs/evaluation.md): 데이터, 숫자 읽는 법, 남은 약점
- [개발](docs/development.md), [규칙 더하기](docs/rules.md), [탐지 모델 학습](train/README.md)
- [개인정보처리방침](https://timu-code.github.io/hahoe/privacy.html), [보안 정책](SECURITY.md), [변경 기록](CHANGELOG.md), [로드맵](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc)

## 이슈와 기여

놓친 곳, 잘못 가린 곳, 버그는 [이슈](https://github.com/Timu-code/hahoe/issues/new/choose)로 알려 주면 된다. **실제 개인정보 대신 같은 꼴의 가짜 값으로 적어 주기 바란다.**\
보안 문제는 공개 이슈 대신 [보안 정책](SECURITY.md)에 적힌 대로 알려 주고, 코드나 규칙을 보내려면 [기여 안내](CONTRIBUTING.md)를 먼저 본다.

## 라이선스

코드는 [MIT](LICENSE)다. 함께 담은 탐지 모델(Apache-2.0)과 라이브러리의 라이선스는 [NOTICE](NOTICE)에 있다.\
ChatGPT, Claude, Gemini는 각 회사의 상표이며, Hahoe는 이 회사들과 관계없는 개인 프로젝트다.
