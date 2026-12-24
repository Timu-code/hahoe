# 보안 정책

한국어 · [English](docs/en/SECURITY.md)

Hahoe는 원문과 대응표를 이 기기 밖으로 보내지 않도록 만들었다.\
이를 깨는 문제는 공개 이슈 대신 비공개로 알려 주기 바란다.

## 알리는 방법

[비공개 신고 양식](https://github.com/Timu-code/hahoe/security/advisories/new)에 적는다. 저장소의 **Security** 탭에서 **Report a vulnerability**를 눌러도 열린다.\
GitHub의 [비공개 취약점 신고](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)를 쓰며, 알린 사람과 관리자만 볼 수 있다.

알릴 때 실제 개인정보는 넣지 말고, 가짜 값으로 다시 해 볼 수 있는 방법을 적어 주기 바란다.\
개인이 관리하는 프로젝트라 답이 늦을 수 있다.

## 대상 버전

[데모 페이지](https://timu-code.github.io/hahoe/), 최신 릴리스, 크롬 확장의 최신 버전만 고친다.

## 보안 문제로 보는 것

원문과 대응표를 어디에 두는지는 [동작 원리](docs/how-it-works.md#대응표)에 있다.

### 어디서나

- Hahoe가 원문이나 대응표를 기기 밖으로 보내는 경우
- 대응표나 원문이 디스크에 쓰이는 경우. 아래 셋은 사용자가 직접 고른 것이라 뺀다.
  - "내보내기"로 저장한 암호 건 파일
  - 이 기기에 저장하도록 켠 "항상 가릴 말"
  - 설치한 앱에서 "앱을 오가도 대응표 유지"를 켰을 때의 세션 저장소
- 내보낸 대응표 파일을 암호 없이 열 수 있는 경우

### 데모 페이지와 설치한 앱

- 가린 글이 다른 사이트로 나가거나, 페이지의 CSP를 우회해 외부로 요청을 보낼 수 있는 경우
- 탭을 닫은 뒤에도 대응표나 원문이 브라우저에 남는 경우
- 다른 사이트가 이 페이지 속 원문을 읽을 수 있는 경우

### 크롬 확장

- 자동 가리기가 켜져 있는데 붙여넣거나 끌어다 놓은 원문이 AI 사이트에 닿는 경우
- 자동 가리기가 켜져 있는데 올린 DOCX, HWPX, PDF, 그림, 텍스트 파일의 원본이 AI 사이트에 닿는 경우\
  HWP나 GIF처럼 Hahoe가 읽지 못하는 파일은 원본 그대로 올라간다.
- AI 사이트나 다른 사이트가 대응표, 또는 되돌린 원래 값을 읽을 수 있는 경우
- 확장이 확장 밖으로 요청을 보내는 경우\
  그림이나 PDF를 처음 올릴 때 데모 사이트에서 글자 읽는 모델을 받는 것은 뺀다.

### 윈도우 프로그램

- 프로그램이 외부로 요청을 보내는 경우
- 가리기 단축키를 눌렀는데 원문이 붙는 경우
- 단축키를 누르거나 창에서 복사하지 않았는데 클립보드를 읽는 경우
- 설치 도구가 GitHub가 알려 주는 SHA-256과 다른 파일을 설치하는 경우

## 보안 문제가 아닌 것

개인정보를 놓치거나 잘못 가린 것은 탐지 정확도의 문제다.\
가짜 값으로 바꿔 [놓친 곳 / 잘못 가린 곳](https://github.com/Timu-code/hahoe/issues/new?template=detection.yml) 이슈로 알려 주기 바란다.
