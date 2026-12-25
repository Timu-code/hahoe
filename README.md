<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**AI에게 보낼 글에서 이름, 전화번호 같은 개인정보를 가리고,<br>받은 답변은 원래 이름과 번호로 되돌린다. 모두 내 기기 안에서 한다.**

**[설치 없이 써 보기](https://timu-code.github.io/hahoe/)** · [크롬 확장 프로그램](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [윈도우 프로그램](#윈도우-프로그램) · [쓰는 법](docs/usage.md) · [English](README.en.md)

<img src="docs/assets/demo.webp" alt="데모 페이지에 고객 문의를 붙여넣고 가리기를 누르자 이름, 전화번호, 이메일이 대응표로 내려가고, [이름1]로 온 AI 답변이 원래 값과 맞는 조사로 되돌아오는 화면" width="880">

</div>

<p align="center">
<picture>
  <source media="(max-width: 700px)" width="400" srcset="docs/assets/example-narrow.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.svg">
  <img src="docs/assets/example.svg" width="880" alt="내가 쓴 글: 김철수 고객님(010-1234-5678)께서 환불을 요청하셨습니다. AI가 받는 글: [이름1] 고객님([전화1])께서 환불을 요청하셨습니다. AI의 답변: [이름1]이 환불을 요청했습니다. 연락처는 [전화1]입니다. 되돌린 답변: 김철수가 환불을 요청했습니다. 연락처는 010-1234-5678입니다.">
</picture>
</p>

Hahoe(하회)라는 이름은 안동 하회탈에서 따왔다. 개인정보에 탈을 씌워 보낸다는 뜻이다.

## 시작하기

| 쓰는 곳 | 필요한 것 |
|---|---|
| 브라우저로 여는<br>ChatGPT, Claude, Gemini | **[크롬 확장 프로그램](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)**<br>평소처럼 붙여넣으면 가려지고, 답변을 복사하면 원래대로 돌아온다 |
| ChatGPT·Claude 데스크톱 앱,<br>카카오톡 | **[윈도우 프로그램](#윈도우-프로그램)**<br>복사한 글을 Ctrl+Alt+V로 가려서 붙여넣고, 답변은 Ctrl+Alt+C로 되돌린다 |
| 휴대폰, 다른 AI 서비스 | **[데모](https://timu-code.github.io/hahoe/)**<br>설치하지 않고 웹 페이지에서 가리고 되돌린다 |

### 윈도우 프로그램

시작 메뉴에서 PowerShell을 열어 이 명령을 붙여넣고 Enter를 누른다. 메뉴가 나오면 설치를 고른다.\
64비트 윈도우 10 이상에서 되고, 관리자 권한은 필요 없다. 업데이트하거나 지울 때도 같은 명령을 쓴다.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## 특징

- **'이/가' 같은 조사까지 맞춘다.** 답변에 `[이름1]이`라고 와도 `김철수가`로 바꾼다.
- **서버가 없다.** 찾고 가리고 되돌리는 일을 모두 내 기기에서 하고, 이용 통계도 모으지 않는다.
- **이름과 주소도 찾는다.**\
  번호는 정해진 형식을 보고 찾고, 이름과 주소는 내 기기에서 도는 [한국어 AI 모델](https://huggingface.co/Timu-code/hahoe-ko-pii-ner)로 찾는다.
- **파일도 가린다.** Word(DOCX), 한글(HWPX), PDF, 그림, 텍스트 파일에서 개인정보를 가린 사본을 만든다.

## 알아 둘 것

- **보내기 전에 가린 글을 직접 확인해야 한다.** 모두 찾아 준다고 보장하지 않는다.\
  공개된 한국어 대화로 재 보니, 개인정보 906곳 가운데 886곳(97.8%)을 다 가리고 13곳을 놓쳤다.\
  7곳은 일부만 가렸다. 개인정보가 아닌 말도 44곳 가렸다([평가](docs/evaluation.md)).
- **엑셀, HWP, DOC, GIF 파일은 가리지 못한다.** 확장 프로그램이 있어도 원본이 그대로 올라간다.\
  엑셀은 CSV로, HWP는 HWPX로, DOC는 DOCX로 저장하면 가릴 수 있다.\
  문서에 넣은 그림은 가려지지 않고 남는다.
- 지금은 한국어 글에 맞춰져 있고, 화면도 한국어다. 영어, 일본어 등은 앞으로 더한다.

## 더 보기

- [쓰는 법](docs/usage.md), [개인정보처리방침](https://timu-code.github.io/hahoe/privacy.html), [변경 기록](CHANGELOG.md), [로드맵](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc)
- 놓친 곳이나 버그는 [이슈](https://github.com/Timu-code/hahoe/issues/new/choose)에 적고, 보안 문제는 [비공개로](SECURITY.md) 알려 주면 된다.
- 직접 고치거나 보태고 싶다면 [기여 안내](CONTRIBUTING.md)와 [탐지 모델 학습](train/README.md)을 본다.

## 라이선스

코드는 [MIT](LICENSE)다. 함께 담은 탐지 모델(Apache-2.0)과 라이브러리의 라이선스는 [NOTICE](NOTICE)에 있다.\
ChatGPT, Claude, Gemini는 각 회사의 상표이며, Hahoe는 이 회사들과 관계없는 개인 프로젝트다.
