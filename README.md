<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark.svg">
  <img src="docs/assets/wordmark-on-light.svg" alt="하회 Hahoe" width="240">
</picture>

**AI에게 보낼 글에서 이름과 전화번호를 가리고,<br>받은 답변에서는 원래 값으로 되돌린다. 모두 내 기기에서 한다.**

**[설치 없이 웹에서 써 보기](https://hahoe.timu.kr/)** · [크롬 확장 프로그램](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) · [윈도우 프로그램](#윈도우-프로그램) · [쓰는 법](docs/usage.md) · [English](README.en.md)

[![CI](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml/badge.svg)](https://github.com/Timu-code/hahoe/actions/workflows/ci.yml) [![크롬 웹 스토어](https://img.shields.io/chrome-web-store/v/ganpmjmbefafefagmjfgibgimjifmaeg?label=%ED%81%AC%EB%A1%AC%20%EC%9B%B9%20%EC%8A%A4%ED%86%A0%EC%96%B4&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg) [![한국어 모델](https://img.shields.io/badge/%ED%95%9C%EA%B5%AD%EC%96%B4%20%EB%AA%A8%EB%8D%B8-hahoe--ko--pii--ner-e8b000?logo=huggingface)](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) [![영어 모델](https://img.shields.io/badge/%EC%98%81%EC%96%B4%20%EB%AA%A8%EB%8D%B8-hahoe--en--pii--ner-e8b000?logo=huggingface)](https://huggingface.co/Timu-code/hahoe-en-pii-ner) [![license](https://img.shields.io/badge/license-MIT-blue?logo=opensourceinitiative&logoColor=white)](LICENSE)

<img src="docs/assets/demo.webp" alt="데모 페이지에 글을 붙여넣자 이름, 계좌번호, 전화번호가 자리표시자로 바뀌어 대응표에 모이고, [이름1]로 온 AI 답변이 원래 값과 맞는 조사로 되돌아오는 화면" width="880">

</div>

Hahoe(하회)라는 이름은 안동 하회탈에서 따왔다. 개인정보에 탈을 씌워 보낸다는 뜻이다.

## 왜 필요한가

AI에 고객 문의나 메일을 맡기면 다른 사람의 이름과 전화번호도 함께 들어간다.\
[한국언론진흥재단의 2026년 조사](https://journalist.or.kr/news/article.html?no=61638)에서는 생성형 AI 이용자의 37.2%가 다른 사람의 이름, 사진, 대화 내용 같은 개인정보를 넣어 봤다고 답했다.

그렇게 넣은 정보가 문제가 된 일도 있다.

- 호주 뉴사우스웨일스주에서는 임시로 일하던 직원이 수해 주민 2,031명의 정보가 든 자료를 승인받지 않은 AI 도구에 올렸고, 주 정부가 이를 [개인정보 유출 사고로 알렸다](https://www.nsw.gov.au/departments-and-agencies/nsw-reconstruction-authority/resilient-homes-program-data-breach).
- 2026년 7월에는 공유 링크로 만든 Claude 대화가 [구글 검색에 나타났다](https://www.wikitree.co.kr/articles/1148780). 진료 기록이나 아이의 이름과 전화번호가 든 대화도 있었다고 보도됐다.

그렇다고 이름을 "고객 A"로 바꿔 보내면, 답변을 받은 뒤 고객 A가 누구인지 다시 찾아야 한다.\
Hahoe는 보낼 때 개인정보를 가리고, 답변에서 되돌리는 일까지 대신한다.

<p align="center">
<picture>
  <source media="(max-width: 700px)" width="400" srcset="docs/assets/example-narrow.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/example-dark.svg">
  <img src="docs/assets/example.svg" width="880" alt="내가 쓴 글: 김철수 님께 답장을 써 줘. 문의는 010-1234-5678로 받아. AI가 받는 글: [이름1] 님께 답장을 써 줘. 문의는 [전화1]로 받아. AI의 답변: [이름1] 님, 안녕하세요. 문의는 [전화1]으로 해 주세요. 되돌린 답변: 김철수 님, 안녕하세요. 문의는 010-1234-5678로 해 주세요.">
</picture>
</p>

## 시작하기

웹 데모에서는 한국어와 영어 개인정보를 찾는다. 크롬 확장과 윈도우 프로그램 0.7.2에서는 한국어 개인정보를 찾는다.

| 쓰는 곳 | 필요한 것 |
|---|---|
| 브라우저로 여는<br>ChatGPT, Claude, Gemini | **[크롬 확장 프로그램](https://chromewebstore.google.com/detail/hahoe/ganpmjmbefafefagmjfgibgimjifmaeg)**<br>평소처럼 붙여넣으면 가려지고, 답변을 복사하면 원래대로 돌아온다 |
| 윈도우에서 글을 붙여넣는 모든 곳<br>(ChatGPT 앱, 카카오톡, 메일 등) | **[윈도우 프로그램](#윈도우-프로그램)**<br>복사한 글을 Ctrl+Alt+V로 가려서 붙여넣고, 복사한 답변은 Ctrl+Alt+C로 되돌린다 |
| 휴대폰, 그 밖의 AI 서비스,<br>설치하고 싶지 않을 때 | **[데모](https://hahoe.timu.kr/)**<br>웹 페이지에 붙여넣어 가리고, 답변도 그 자리에서 되돌린다 |

어디서 쓰든, 보내기 전에 가린 글을 한번 확인한다. [놓치는 것](#알아-둘-것)도 있다.

### 윈도우 프로그램

시작 메뉴에서 PowerShell(윈도우의 명령 창)을 열고, 아래 명령을 붙여넣은 뒤 Enter를 누른다.\
설치 메뉴가 열리면 설치를 고른다. 업데이트하거나 지울 때도 같은 명령을 쓴다.\
64비트 윈도우 10 이상에서 되고, 관리자 권한은 필요 없다.

```powershell
irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
```

## 특징

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/particles-dark.svg">
  <img src="docs/assets/features/particles.svg" width="420" alt="AI의 답변 '[이름1]이 환불을 요청했습니다'가 '김철수가 환불을 요청했습니다'로 되돌아온다">
</picture>

**'이/가' 같은 조사까지 맞춘다.** 답변에 `[이름1]이`라고 와도 `김철수가`로 바꾼다.

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/no-server-dark.svg">
  <img src="docs/assets/features/no-server.svg" width="420" alt="찾기, 가리기, 되돌리기가 모두 내 기기 안에 있다">
</picture>

**서버가 없다.** 찾고 가리고 되돌리는 일을 모두 내 기기에서 하고, 이용 통계도 모으지 않는다. [인터넷을 끊고 쓰는 영상](docs/assets/offline.mp4)도 있다.

</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/finds-dark.svg">
  <img src="docs/assets/features/finds.svg" width="420" alt="전화번호는 규칙으로, 이름과 주소는 AI 모델로 찾아 자리표시자로 바꾼다">
</picture>

**이름과 주소도 찾는다.** 번호처럼 모양이 정해진 값은 규칙으로 찾는다. 이름과 주소는 기기 안에서 도는 AI 모델([한국어](https://huggingface.co/Timu-code/hahoe-ko-pii-ner), [영어](https://huggingface.co/Timu-code/hahoe-en-pii-ner))로 찾는다.

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/features/files-dark.svg">
  <img src="docs/assets/features/files.svg" width="420" alt="DOCX, HWPX, PDF, 그림, 텍스트 파일에서 개인정보가 있는 줄이 가려진다">
</picture>

**파일도 가린다.** Word(DOCX), 한글(HWPX), PDF, 그림, 텍스트 파일의 가린 사본을 만든다. [안 되는 파일](#알아-둘-것)도 있다.

</td>
</tr>
</table>

## 알아 둘 것

- **개인정보를 모두 찾지는 못한다.** 그래서 보내기 전에 직접 확인해야 한다.\
  공개된 한국어 대화에서는 개인정보 906곳 가운데 883곳(97.5%)을 온전히 가린다.\
  지어낸 영어 글에서는 524곳 가운데 504곳(96.2%)이다([평가](docs/evaluation.md)).
- **엑셀, HWP, DOC, GIF 파일은 가리지 못한다.** 확장 프로그램이 있어도 원본이 그대로 올라간다.\
  엑셀은 CSV로, HWP는 HWPX로, DOC는 DOCX로 저장하면 가릴 수 있다.\
  문서에 넣은 그림, 차트, 첨부 파일은 가리지 못한다.
- **브라우저나 프로그램을 끄면 그 전에 받은 답변은 되돌릴 수 없다.**\
  무엇을 무엇으로 바꿨는지 적어 둔 대응표가 지워지기 때문이다.\
  데모에서는 탭을 닫거나 새로 고쳐도 지워진다. 나중에 되돌리려면 [대응표를 파일로 저장해](docs/usage.md#대응표) 둔다.
- **한국어나 영어가 아닌 글에서는 이름과 주소를 놓칠 수 있다.** 일본어 등은 앞으로 더한다.

## 더 보기

- **더 알고 싶을 때:** [쓰는 법](docs/usage.md), [평가](docs/evaluation.md), [변경 기록](CHANGELOG.md), [로드맵](https://github.com/Timu-code/hahoe/milestones?sort=title&direction=asc), [개인정보처리방침](https://hahoe.timu.kr/privacy.html)
- **문제를 찾았을 때:** 놓친 곳이나 버그는 [이슈](https://github.com/Timu-code/hahoe/issues/new/choose)에 적고, 보안 문제는 [비공개로](SECURITY.md) 알려 주면 된다.
- **직접 고치고 싶을 때:** [기여 안내](CONTRIBUTING.md), [탐지 모델 학습](train/README.md)

## 라이선스

코드는 [MIT](LICENSE)다. 탐지 모델(Apache-2.0)과 라이브러리의 라이선스는 [NOTICE](NOTICE)에 있다.\
ChatGPT, Claude, Gemini는 각 회사의 상표이며, Hahoe는 이 회사들과 관계없는 개인 프로젝트다.
