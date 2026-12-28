/**
 * The texts of index.html in English, by the Korean written there with every run of spaces as one space.
 * A sentence cut by an element is written in its pieces, in the order they stand on the page.
 * test/page-texts.test.ts fails when the page has a text that is not here.
 */
export const PAGE_IN_ENGLISH: Readonly<Record<string, string>> = {
  // The head and the header
  'Hahoe · 붙여넣기 전에 개인정보 가리기': 'Hahoe · Mask personal data before you paste',
  'AI 채팅에 보내는 글과 파일의 한국어 개인정보를 브라우저 안에서 가리고, 답변은 조사까지 맞춰 되돌립니다.':
    'Masks personal data inside your browser, in the English and Korean text and files you send to an AI chat, and puts it back in the answer.',
  '본문으로 건너뛰기': 'Skip to the main content',
  '이 페이지': 'This page',
  '쓰는 법': 'How to use',
  '쓰는 곳': 'Where to use it',
  정확도: 'Accuracy',
  '자주 묻는 질문': 'Questions',
  화면: 'Screens',
  '방금 한 일': 'Last action',
  '직접 가리기': 'Mask by hand',
  단축키: 'Shortcuts',
  켜짐: 'on',
  대응표: 'Mapping',
  'GitHub에서 소스 코드 보기': 'See the source code on GitHub',
  '어두운 화면': 'Dark mode',
  '어두운 화면으로 바꾸기': 'Switch to dark mode',
  '이 페이지를 앱으로 설치하기': 'Install this page as an app',
  '앱 설치': 'Install app',
  '크롬에 추가': 'Add to Chrome',

  // The first screen
  '이름은 여기 두고,': 'Keep the names here,',
  '대화만 보내세요': 'send only the chat',
  '[이름1]': '[NAME1]',
  // Readers of other languages get this page too, so it says which ones Hahoe reads
  'AI 답변이 오면 이름도 조사도 원래대로 되돌립니다.': 'Hahoe masks personal data in English and Korean text and puts it back in the answer.',
  '입력한 글은': 'What you type stays',
  '이 브라우저': 'in this browser',
  '이 기기': 'on this device',
  '이 PC': 'on this PC',
  '밖으로 나가지 않습니다.': 'and is not sent anywhere.',

  // Where else it works
  '이 페이지에서': 'On this page',
  '크롬 확장으로': 'With the Chrome extension',
  '윈도우 프로그램으로': 'With the Windows program',
  'AI 채팅 사이트': 'AI chat site',
  '메일에 붙여넣은 답변': 'Answer pasted into an email',
  '사이드 패널에 쌓입니다. 브라우저를 닫으면 사라집니다.': 'Kept in the side panel. Gone when you close the browser.',
  'ChatGPT 앱, 카카오톡, 메일 등': 'Such as the ChatGPT app, Slack or email',
  '설치 명령 보기': 'See the install command',
  '카카오톡에 붙여넣은 답변': 'Answer pasted into Slack',
  '프로그램 창에 쌓입니다. 프로그램을 끝내면 사라집니다.': 'Kept in the window of the program. Gone when you quit it.',
  '다시 보기': 'Play again',

  // The Windows program
  '단축키 두 개로 씁니다': 'Two shortcuts do it all',
  '가려서 붙여넣기': 'Masked paste',
  '글을 복사하고 AI 입력란에서': 'Copy your text, then press these keys in the AI’s message box',
  '되돌려 복사': 'Restored copy',
  'AI 답변을 복사한 뒤 어디서나': 'Copy the AI answer, then press these keys anywhere',
  '연습용 글 복사': 'Copy a practice text',
  '지어낸 글로 먼저 해 보세요.': 'Try it first with a made-up text.',
  '그냥 Ctrl+V를 누르면 원문이 그대로 붙습니다.': 'Plain Ctrl+V pastes the original text as it is.',
  '다 찾지는 못하니 보내기 전에 확인해 주세요.': 'Not everything is found, so check before you send.',
  '알아 둘 것': 'Good to know',
  '창을 닫아도 단축키는 켜져 있습니다. 끝내기는 작업 표시줄 오른쪽 아이콘에 있습니다.': 'The shortcuts stay on when you close the window. To quit, use the icon at the right end of the taskbar.',
  '끝내면 대응표가 지워져, 그 전에 받은 답변은 되돌릴 수 없습니다.': 'Quitting clears the mapping, and answers you got before that cannot be restored.',
  '방금 붙여넣은 글': 'The text just pasted',
  '놓친 말은 끌어서 고르고, 잘못 가린 값은 누르세요.': 'Drag over anything that was missed, and click a value that was masked by mistake.',

  // Masking
  '예시 보기': 'See an example',
  '내 글': 'Your text',
  'AI에 보낼 글': 'Text for the AI',
  '가린 글이 여기에 나옵니다': 'The masked text appears here',
  복사: 'Copy',
  'AI에게 보낼 글을 붙여넣으세요': 'Paste the text you want to send to the AI',
  'Enter로 가리기를 끄거나 켜고, 화살표 키로 옆 값으로 옮깁니다.': 'Enter unmasks or masks a value, and the arrow keys move to the next one.',
  지우기: 'Clear',
  '파일 열기': 'Open file',
  'DOCX, HWPX, PDF, 그림, 텍스트 파일의 글을 꺼내 넣습니다. 파일은 어디에도 보내지 않습니다.':
    'Copies the text of a DOCX, PDF, picture, text or HWPX (Korea’s Hancom Office) file into the box. The file is not sent anywhere.',
  '파일로 저장': 'Save as file',
  '연 파일과 같은 형식으로 가린 사본을 저장합니다. 이 기기 안에서 만듭니다.': 'Saves a masked copy in the same format as the opened file. It is made on this device.',
  가리기: 'Mask',
  '가린 글 복사': 'Copy masked text',

  // The mapping
  '이 탭에만 남고, 닫으면 사라집니다': 'Kept only in this tab, gone when you close it',
  '이 기기에만 남고, 앱을 닫으면 사라집니다': 'Kept only on this device, gone when you close the app',
  '이 PC에만 남고, 프로그램을 끝내면 사라집니다': 'Kept only on this PC, gone when you quit the program',
  '값을 누르면 가리기를 끕니다': 'Click a value to unmask it',
  '가린 값이 여기에 모입니다. 누르면 가리기를 끕니다.': 'Masked values are listed here. Click one to unmask it.',
  '가린 값이 여기에 모입니다.': 'Masked values are listed here.',
  '새로 시작': 'Start over',
  '지운 것 되살리기': 'Bring back what was cleared',
  '글과 대응표를 지우고 새로 시작할까요? 지우면 이미 받은 답변의 자리표시자를 원래 값으로 되돌릴 수 없습니다.':
    'Clear the text and the mapping and start over? After that, placeholders in answers you already have cannot be turned back into the original values.',
  취소: 'Cancel',
  내보내기: 'Export',
  가져오기: 'Import',
  '암호 (8자 이상)': 'Password (8 characters or more)',
  '암호 다시 입력': 'Password again',
  내려받기: 'Download',
  '앱을 오가도 대응표 유지': 'Keep the mapping while I switch apps',
  'AI 앱에 다녀오는 사이 이 앱이 다시 열려도 대응표가 남습니다. 켜면 대응표를 이 기기에 저장하고, 앱 창을 닫거나 새로 시작하면 지웁니다.':
    'The mapping stays even if this app gets reloaded while you are in the AI app. When this is on, the mapping is saved on this device, and it is cleared when you close the app window or start over.',

  // Restoring
  '받은 답변을 붙여넣으세요': 'Paste the answer you got',
  '되돌린 답변': 'Restored answer',
  '되돌린 답변이 여기에 나옵니다': 'The restored answer appears here',
  'AI 답변': 'AI answer',
  '새 답변': 'New answer',
  '파일 되돌리기': 'Restore file',
  'AI가 만든 파일(DOCX, XLSX, PPTX, HWPX, 텍스트)의 자리표시자를 원래 값으로 바꾼 사본을 저장합니다. 파일은 어디에도 보내지 않습니다.':
    'Saves a copy of a file the AI made (DOCX, XLSX, PPTX, text, or HWPX from Korea’s Hancom Office) with the original values in place of the placeholders. The file is not sent anywhere.',
  되돌리기: 'Restore',
  '되돌린 답변 복사': 'Copy restored answer',

  // The state
  '탐지 모델 준비 중': 'Getting the detection model ready',
  '처음 한 번은 탐지 모델(14.7MB)을 받아': 'The detection model (18 MB) is downloaded once and kept',
  '이 브라우저에': 'in this browser',
  '이 기기에': 'on this device',
  '저장합니다. 그동안에도 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로 가리고, 이름과 주소는 탐지 모델이 준비되면 찾습니다.':
    '. Until it is ready, rules still mask values with a fixed format, such as phone numbers, emails, Social Security numbers and card numbers. Names and addresses are found once the detection model is ready.',
  설정: 'Settings',
  '모든 개인정보를 찾지는 못합니다. 보내기 전에 한 번 확인해 주세요.': 'Hahoe looks for personal data in English and Korean text, and it can miss some. Check the text before you send it.',

  // Below the tool: when to use it
  'Hahoe를 쓰는 때': 'When to use Hahoe',
  'AI에게 묻고 싶은데': 'Want to ask an AI,',
  이야기라서: 'is in the story,',
  망설였다면: 'so you held back?',
  '이름과 번호만 가리고 나머지는 그대로 물어보세요': 'Mask only the names and numbers, and send the rest as it is',
  // Korean shows its particles here. English has none, so it shows the placeholder written in several ways (setUpParticles).
  '이름이 바뀌면': 'Even if the AI writes [name 1],',
  '조사도 바뀝니다': 'the name comes back',
  '되돌릴 이름': 'Name to restore',

  // Below the tool: what it does
  '쓰던 AI 채팅에서 그대로': 'Right in the AI chat you already use',
  '크롬 확장': 'Chrome extension',
  '웹과 크롬 확장': 'Web and Chrome extension',
  '설치한 앱': 'Installed app',
  '붙여넣으면 가려집니다': 'Paste, and it is masked',
  'ChatGPT, Claude, Gemini에 평소처럼 붙여넣으면 사이트에 닿기 전에 가립니다.': 'Paste into ChatGPT, Claude or Gemini as usual, and the text is masked before it reaches the site.',
  '복사하면 돌아옵니다': 'Copy, and it comes back',
  '답변을 복사하면 원래 값으로 바꿔 클립보드에 넣습니다. 조사도 맞춥니다.': 'When you copy an answer, the placeholders in it turn back into the original values.',
  '보내기 전에 알려 줍니다': 'Tells you before you send',
  '직접 친 글에 개인정보가 있으면 보내기 전에 가릴지 묻습니다.': 'If text you typed has personal data in it, it asks before sending whether to mask it.',
  '파일도 가립니다': 'Masks files too',
  'Word, 한글(HWPX), PDF, 그림, 텍스트 파일을 가린 사본으로 바꾸고, AI가 만든 문서 파일은 되돌립니다.':
    'Word, PDF, picture, text and Hancom Office (HWPX) files become masked copies, and documents the AI makes are restored.',
  '휴대폰에서도 씁니다': 'Works on a phone too',
  '안드로이드에 앱으로 설치하면 공유 메뉴에 나타납니다. 한 번 열어 두면 인터넷이 없어도 됩니다.':
    'Installed as an app on Android, it shows up in the share menu. Once you have opened it, it works without the internet.',

  // The people made up for the page, and a number that is set aside for made-up people
  김철수: 'Emily Carter',
  이서연: 'John Smith',
  박지민: 'Maria Garcia',
  '010-1234-5678': '212-555-0147',

  // The drawings beside it
  '고객님(': '(',
  ')께 보낼 안내 메일을 써 줘': ') is waiting for a refund. Write an email about it',
  '이 요청한 환불이 끝났습니다.': '’s refund is complete.',
  '가 요청한 환불이 끝났습니다.': '’s refund is complete.',
  '무엇을 도와드릴까요?': 'How can I help you?',
  씨: '’s number is',
  '로 보낼 문자 써 줘': '. Write a text to confirm the meeting',
  '환불 안내.docx': 'Refund notice.docx',
  '환불 안내': 'Refund notice',
  고객님께: ',',
  '계좌로 환불 금액을 입금했습니다.': 'is where we sent your refund.',
  '님, 예약이 확인됐습니다.': ', your booking is confirmed.',
  'AI 채팅': 'AI chat',
  '지어낸 값': 'Made-up values',
  '붙여넣은 글': 'Pasted text',
  '개인정보 2곳을 가렸습니다.': 'Masked personal data in 2 places.',
  '[전화1]': '[PHONE1]',
  '[계좌번호1]': '[ACCOUNT_NUMBER1]',
  '복사한 글에서 1곳을 원래 값으로 되돌렸습니다.': 'Restored the original values in 1 place in the copied text.',
  '클립보드에 들어간 글': 'Text in the clipboard',
  '보내기 전에 확인': 'Check before sending',
  '가리지 않은 개인정보 2곳이 있습니다.': 'There is unmasked personal data in 2 places.',
  고치기: 'Edit',
  '그대로 보내기': 'Send as it is',
  '가려서 보내기': 'Mask and send',
  복사했습니다: 'Copied',

  // Below the tool: which one to take
  '쓰는 곳에 맞게 고르세요': 'Pick what fits where you work',
  '설치 없이': 'Nothing to install',
  'AI 사이트에서 저절로': 'Masks automatically on AI sites',
  '윈도우 프로그램': 'Windows program',
  '어디서나 단축키로': 'Shortcuts that work anywhere',
  '쓸 수 있는 곳': 'Where it works',
  '어느 AI든, 휴대폰에서도': 'With any AI, on a phone too',
  '웹에서 여는 ChatGPT, Claude, Gemini': 'ChatGPT, Claude and Gemini on the web',
  '글을 붙여넣는 프로그램 어디나': 'Any program you can paste text into',
  '가릴 때': 'To mask',
  '글을 넣고 복사': 'Put in your text and copy',
  '평소처럼 붙여넣기': 'Paste as usual',
  '되돌릴 때': 'To restore',
  '답변을 넣고 복사': 'Put in the answer and copy',
  '평소처럼 복사': 'Copy as usual',
  '복사한 뒤': 'Copy, then',
  '파일': 'Files',
  '열어서 가린 사본을 저장': 'Open one and save a masked copy',
  '올릴 때 가린 사본으로 바꿈': 'Swapped for a masked copy on upload',
  '창에서 열어 가린 사본을 저장': 'Open one in the window and save a masked copy',
  '직접 친 글': 'Text you type',
  '그대로 넣으면 됩니다': 'Type it right in',
  '복사해서 단축키로': 'Copy it, then use the shortcut',
  '대응표가 지워질 때': 'When the mapping is cleared',
  '탭을 닫거나 새로 고칠 때': 'When you close or reload the tab',
  '브라우저를 닫거나 확장이 업데이트될 때': 'When you close the browser or the extension is updated',
  '프로그램을 끝낼 때': 'When you quit the program',
  '위에서 써 보기': 'Try it above',

  // How much is missed. These are no translations: on English texts it misses other things, and eval/results/en3.md and
  // wnut17.md have the numbers. How far the bar goes is in style.css.
  '얼마나 놓치는지도 공개합니다': 'We also show how much it misses',
  '개인정보 906곳 가운데': 'Of 524 places with personal data,',
  '23곳': '20',
  '을 놓치거나 일부만 가렸습니다': ' were missed or only partly masked',
  '다 가린 곳 883 (97.5%)': 'Fully masked: 504 (96.2%)',
  '다 가리지 못한 곳 23': 'Not fully masked: 20',
  '무엇을 놓쳤나': 'What was not fully masked',
  생년월일: 'Customer and employee numbers',
  '8곳': '7',
  '주로 생일이라는 말 없이 쓴 날짜': 'of 56, including similar ID numbers',
  이름: 'Card, plate and license numbers',
  '7곳': '6',
  '주로 ‘지민’처럼 성 없이 부른 이름': 'of 41, including passport and national ID numbers',
  '혈액형·종교': 'Links and usernames',
  '5곳': '3',
  '‘RH-O형’이나 ‘절’ 같은 말': 'of 32',
  '번호·주소': 'Names and other data',
  '3곳': '4',
  '차량번호, 계좌번호, 주소가 한 곳씩': '1 of 220 names, 1 of 19 dates of birth, 1 of 17 passwords and codes, 1 of 9 blood types and religions',
  '무엇을 잘못 가렸나': 'What was masked by mistake',
  '개인정보가 아닌 말': 'Not personal data',
  '46곳': '28',
  '주로 ‘명세서’ 같은 낱말을 이름으로 본 것': '18 of them taken for names',
  '다른 글에서는': 'On other texts',
  '까다롭게 지어낸 문서 24개': '1,287 public posts and comments',
  '95.2%': '84.6%',
  '105곳 가운데 100곳을 다 가림': 'names only: 363 of 429 fully masked',
  '공개 한국어 대화 458개로 쟀습니다. 탐지 모델이 배운 것과 같은 종류의 대화라, 다른 글에서는 더 놓칠 수 있습니다.':
    'The 96.2% was measured on 122 made-up English texts that were kept aside while the rules and the model were made. What people really write is more varied, so it may miss more in other texts. In public Korean conversations it fully masked 883 of 906 places (97.5%).',
  '보내기 전에 생년월일과 이름을 한 번 더 확인해 주세요.': 'Check names and numbers once more before you send.',
  '어떻게 쟀는지 보기': 'See how it was measured',
  'https://github.com/Timu-code/hahoe/blob/main/docs/evaluation.md': 'https://github.com/Timu-code/hahoe/blob/main/docs/en/evaluation.md',

  // The foot of the page
  '다음 붙여넣기부터': 'From your next paste on,',
  '바로 가려 드립니다': 'it is masked right away',
  '크롬에 추가하면 ChatGPT, Claude, Gemini에 붙여넣는 글을 가리고, 답변을 복사할 때 원래 값으로 되돌립니다.':
    'Once added to Chrome, Hahoe masks the text you paste into ChatGPT, Claude and Gemini, and restores the original values when you copy the answer.',
  '홈 화면에 두면': 'On your home screen,',
  '앱처럼 열립니다': 'it opens like an app',
  '여기서 가린 글을 AI 앱에 붙여넣으세요. 한 번 열어 두면 인터넷이 없어도 됩니다.': 'Paste the text you masked here into the AI app. Once you have opened it, it works without the internet.',
  '앱으로 설치': 'Install as an app',
  '브라우저 메뉴에서 ‘홈 화면에 추가’⁠를 누르세요.': 'Choose ‘Add to Home Screen’ in the browser menu.',
  '입력한 글은 어디에도 보내지 않습니다': 'What you type is not sent anywhere',
  '모든 처리는 이 브라우저 안에서 합니다. 개발자 도구의 네트워크 탭에서 직접 확인할 수 있습니다.':
    'Everything happens in this browser. You can check for yourself in the network tab of the developer tools.',
  '모든 처리는 이 기기 안에서 합니다.': 'Everything happens on this device.',
  '모든 처리는 이 PC 안에서 합니다.': 'Everything happens on this PC.',
  '처음 한 번만 내려받습니다': 'Downloads only the first time',
  '인터넷 없이도 됩니다': 'Works without the internet',
  '탐지 모델(14.7MB)과 실행 파일을 이 사이트에서 받아 브라우저에 저장합니다. 다음부터는 인터넷 없이도 열립니다.':
    'The program files and the detection models come from this site and are kept in the browser. Each model is downloaded the first time a text needs it: 18 MB for English, 14.7 MB for Korean. Once downloaded, they work without the internet.',
  '탐지 모델(14.7MB)과 실행 파일을 받아 이 기기에 저장합니다. 다음부터는 인터넷 없이도 열립니다.':
    'The program files and the detection models are kept on this device. Each model is downloaded the first time a text needs it: 18 MB for English, 14.7 MB for Korean. Once downloaded, they work without the internet.',
  '탐지 모델과 실행 파일이 프로그램에 들어 있어 따로 내려받지 않습니다.': 'The program comes with the detection model for Korean and every file it needs to run. The one for English (18 MB) is downloaded once, when it is first needed. After that, it works without the internet.',
  '모든 개인정보를 찾는다고 보장하지 않습니다': 'There is no guarantee that all personal data is found',
  '보내기 전에 가린 글을 한 번 더 확인하세요.': 'Check the masked text once more before you send it.',
  '소스 코드를 공개합니다': 'The source code is public',
  '무엇을 하는지 누구나 읽어 볼 수 있습니다. MIT 라이선스로': 'Anyone can read how it works, under the MIT license, on',
  '에 있습니다.': '.',
  '브라우저 밖에서도 가립니다': 'Masks outside the browser too',
  '윈도우 프로그램은 글을 붙여넣는 곳이면 어디서나 단축키로 가리고 되돌립니다. ChatGPT 앱, 카카오톡, 메일에서도 됩니다.':
    'The Windows program masks and restores with keyboard shortcuts anywhere you paste text, including the ChatGPT app, Slack and email.',
  '명령 복사': 'Copy command',
  '시작 메뉴에서 PowerShell을 열어 붙여넣고 Enter를 누르면 설치 메뉴가 열립니다. 64비트 윈도우 10 이상에서, 관리자 권한 없이 설치합니다.':
    'Open PowerShell from the Start menu, paste the command and press Enter to open the installer menu. It installs on 64-bit Windows 10 or later, without administrator rights.',

  // Questions
  '가린 글은 어디로 가나요?': 'Where does the masked text go?',
  'Hahoe는 아무 데도 보내지 않습니다. 가린 글을 AI 채팅에 넣고 보내면 그 글은 AI 회사의 서버로 갑니다. 이름과 번호는 자리표시자로 바뀐 채로 갑니다.':
    'Hahoe does not send it anywhere. When you put the masked text into an AI chat and send it, that text goes to the AI company’s servers, with placeholders in place of the names and numbers.',
  '모든 개인정보를 찾아 주나요?': 'Does it find all personal data?',
  '아닙니다. 공개 한국어 대화에서 906곳 가운데 883곳(97.5%)을 다 가렸습니다. 영어로 쓴 이름이나 날짜만 적은 생년월일은 놓치기 쉬우니, 보내기 전에 한 번 확인해 주세요.':
    'No. In 122 made-up English texts it fully masked 504 of 524 places (96.2%). Customer, employee and license numbers are the easiest to miss, so check the text before you send it.',
  '답변을 나중에 되돌릴 수 있나요?': 'Can I restore an answer later?',
  '대응표가 남아 있어야 합니다. 나중에 쓰려면 대응표의 ‘내보내기’로 암호를 건 파일을 저장해 두고, 되돌릴 때 ‘가져오기’로 여세요. 암호를 잊으면 열 수 없습니다.':
    'Yes, if you still have the mapping, the list that links placeholders to the original values. To keep it for later, save it as a password-locked file with ‘Export’, and open that file with ‘Import’ when you want to restore. If you forget the password, the file cannot be opened.',
  '어떤 파일을 가릴 수 있나요?': 'Which files can it mask?',
  'Word(DOCX), 한글(HWPX), PDF, 그림, 텍스트 파일입니다. 엑셀은 CSV로, HWP는 HWPX로, DOC는 DOCX로 저장하면 가릴 수 있습니다. 문서에 넣은 그림은 가리지 못합니다.':
    'Word (DOCX), PDF, picture and text files, and HWPX files from Korea’s Hancom Office. Save an Excel file as CSV or an old DOC file as DOCX, and it can be masked too. Pictures inside a document are not masked.',
  '인터넷 없이도 되나요?': 'Does it work without the internet?',
  '됩니다. 이 페이지는 처음 한 번 탐지 모델(14.7MB)을 받아 두고, 크롬 확장과 윈도우 프로그램에는 들어 있습니다. 그림과 PDF의 글자를 읽는 파일(약 15MB)은 처음 열 때 받습니다.':
    'Yes, once the detection model for English (18 MB) has been downloaded the first time it is needed. The files that read text in pictures and PDFs (about 15 MB) are downloaded when you first open one.',
  '영어로 쓴 글도 되나요?': 'Which languages does it read?',
  '전화번호나 이메일처럼 모양이 정해진 값은 가립니다. 이름과 주소는 지금 한국어 글에 맞춰져 있습니다.':
    'English and Korean, also mixed in one text. In other languages it still finds values with a fixed format, such as emails, but may miss names and addresses.',
  '윈도우가 설치를 막으면 어떻게 하나요?': 'What if Windows blocks the install?',
  '만든 사람을 증명하는 코드 서명이 없어서 윈도우나 백신이 막을 수 있습니다. 그때는 이 페이지나 크롬 확장을 쓰세요.':
    'The program has no code signature to prove who made it, so Windows or an antivirus program may block it. In that case, use this page or the Chrome extension.',

  // The links
  개인정보처리방침: 'Privacy policy',
  'privacy.html': 'privacy.en.html',
  '제3자 라이선스': 'Third-party licenses',
  'Rust 라이브러리 라이선스': 'Rust library licenses',
  '문제 알리기': 'Report a problem',
  '탐지 모델': 'Detection model',

  // The installed app on a phone
  붙여넣기: 'Paste',
  공유: 'Share',
  '답변 붙여넣기': 'Paste answer',

  // Settings
  닫기: 'Close',
  '바꾸려면 위의 단축키 칸을 누르세요.': 'To change a shortcut, click its box above.',
  '단축키를 쓸 때 알림 보기': 'Show a notice when I use a shortcut',
  '경고와 오류 알림은 꺼도 보입니다.': 'Warnings and errors show even when this is off.',
  '윈도우를 켤 때 함께 켜기': 'Start with Windows',
  '창은 띄우지 않고, 작업 표시줄 오른쪽에 아이콘만 둡니다.': 'No window opens. There is only the icon at the right end of the taskbar.',
  '창을 항상 위에 두기': 'Keep the window on top',
  '대응표도 늘 보이니, 화면을 공유할 때는 꺼 두세요.': 'The mapping is always in view too, so turn this off while you share your screen.',
  '이름과 주소를 탐지 모델로 찾기': 'Find names and addresses with the detection model',
  '전화번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소는 탐지 모델로 찾습니다.':
    'Rules find values with a fixed format, such as phone numbers. The detection model finds names and addresses.',
  '항상 가릴 말': 'Words to always mask',
  '예: 새벽 프로젝트, 한빛상사': 'e.g. Project Dawn, Bluebird Trading',
  '쉼표로 나눠 적으면 [비공개1]처럼 가립니다. 글에서 놓친 말을 선택해 더할 수도 있습니다.':
    'Separate them with commas. They are masked like [PRIVATE1]. You can also select a missed word in the text to add it.',
  '쉼표로 나눠 적으면 [비공개1]처럼 가립니다.': 'Separate them with commas. They are masked like [PRIVATE1].',
  '항상 가릴 말을 이 PC에 저장': 'Save the words to always mask on this PC',
  '암호화하지 않고 저장합니다.': 'They are saved without encryption.',
  '기본값으로 되돌리기': 'Back to the defaults',
  업데이트: 'Update',
  '업데이트와 삭제는 터미널에 열리는 메뉴에서 합니다.': 'You update or remove Hahoe in a menu that opens in the terminal.',
  'Hahoe 정보와 개인정보처리방침': 'About Hahoe, privacy policy',
  정보: 'About',

  // The picture or PDF before it is saved
  '저장할 모습': 'How it will look when saved',
  '글자를 잘못 읽어 놓친 곳이 있을 수 있습니다. 남은 개인정보가 보이면 끌어서 칠하세요.': 'Text can be misread, so some personal data may have been missed. If you see any left, drag over it to cover it.',
  '글자가 작으면 두 손가락으로 키워 보세요.': 'If the text is small, zoom in with two fingers.',
  'Enter로 칸을 놓고 화살표 키로 옮깁니다. Shift와 화살표 키로 크기를 바꾸고, 다시 Enter를 누르면 칠합니다.':
    'Press Enter to place a box, move it with the arrow keys, and resize it with Shift + arrow keys. Press Enter again to cover what is in it.',
  '칠한 것 취소': 'Undo last box',
  '이전 쪽': 'Previous page',
  '다음 쪽': 'Next page',
  저장: 'Save',

  // Quitting the program, and its window
  'Hahoe를 끝낼까요?': 'Quit Hahoe?',
  '대응표의 값': 'The mapping holds',
  '가 지워져, 이미 받은 답변을 원래 값으로 되돌릴 수 없습니다.': ', and quitting clears it. Answers you already have can then no longer be restored.',
  끝내기: 'Quit',
  최소화: 'Minimize',
  최대화: 'Maximize',
  '창 닫기': 'Close window',
  '창 닫기 (작업 표시줄 오른쪽에 남습니다)': 'Close window (Hahoe stays at the right end of the taskbar)',
};
