/** The texts of the options and welcome pages in English, by the Korean in their HTML (translatePage in packages/ui/src/language.ts) */
export const OPTIONS_IN_ENGLISH: Readonly<Record<string, string>> = {
  'Hahoe 설정': 'Hahoe settings',
  설정: 'Settings',
  '사이드 패널의 톱니바퀴 버튼에서 여는 설정과 같습니다. 바꾸면 바로 저장됩니다.': 'These are the same settings that open from the gear button in the side panel. Changes are saved right away.',
};

export const WELCOME_IN_ENGLISH: Readonly<Record<string, string>> = {
  'Hahoe를 설치했습니다': 'Hahoe is installed',
  'ChatGPT, Claude, Gemini에 붙여넣는 글과 올리는 파일의 개인정보를 가리고,': 'Hahoe masks personal data in the English and Korean text you paste and the files you upload to ChatGPT, Claude and Gemini,',
  '답변을 복사하면 원래 값으로 되돌립니다.': 'and restores the original values when you copy the answer.',
  '내가 쓴 글': 'What you write',
  'AI가 보는 글': 'What the AI sees',
  김철수: 'Emily Carter',
  '010-1234-5678': '212-555-0147',
  '고객님(': '(',
  ')께서 환불을 요청하셨습니다.': ') asked for a refund.',
  이름1: 'NAME1',
  전화1: 'PHONE1',
  시작하기: 'Getting started',
  '열어 둔 ChatGPT, Claude, Gemini 탭을 새로고침해 주세요.': 'Reload the ChatGPT, Claude and Gemini tabs you have open.',
  '새로고침하기 전에는 그 탭에서 단축키로 붙여넣는 것과 파일 올리기를 막습니다.': 'Until you reload them, pasting with a keyboard shortcut and uploading files are blocked in those tabs.',
  '평소처럼 붙여넣거나 파일을 올리세요.': 'Paste text or upload files as usual.',
  '개인정보가 자리표시자로 바뀌어 들어가고, 직접 친 글은 보내기 전에 확인합니다.':
    'Personal data is replaced with placeholders, and text you type into the chat is checked before it is sent.',
  '모든 개인정보를 찾는다고 보장하지는 않으니, 보내기 전에 가린 글과 그림을 확인해 주세요.': 'There is no guarantee that all personal data is found, so check the masked text and pictures before you send them.',
  '답변을 복사하면 원래 값으로 돌아옵니다.': 'Copy an answer to get the original values back.',
  '자리표시자에 마우스를 올리면 원래 값이 보입니다.': 'Hover over a placeholder to see its original value.',
  '툴바의 Hahoe 아이콘을 누르면 사이드 패널이 열립니다.': 'The Hahoe icon in the toolbar opens the side panel.',
  '패널에서 글을 직접 가리고, 톱니바퀴 버튼에서 사이트별 켜기와 자동 가리기 같은 설정을 바꿀 수 있습니다.':
    'You can also mask text in the panel. Use the gear button to change settings, such as the sites to use it on and automatic masking.',
  '아이콘이 보이지 않으면 확장 프로그램 버튼(퍼즐 모양)에서 고정해 두세요.': 'If you do not see the icon, pin it from the extensions button (the puzzle piece).',
  '다루는 글과 두는 곳': 'Which text it handles, and where it is kept',
  '세 사이트와 사이드 패널의 글만 다룹니다': 'Only text on the three sites and in the side panel',
  '세 사이트에 붙여넣거나 끌어다 놓는 글, 직접 쳐서 보내는 글, 올리는 파일, 그 사이트에서 복사하는 글, 사이드 패널에 넣는 글입니다.':
    'That is text you paste, drop or type and send on the three sites, files you upload there, text you copy from them, and text you put in the side panel.',
  '어디에도 보내지 않습니다': 'It is not sent anywhere',
  '이 브라우저 안에서만 처리하고, Hahoe를 만든 사람을 포함해 누구에게도 보내지 않습니다.': 'Everything happens in this browser only, and nothing is sent to anyone, including the maker of Hahoe.',
  '대응표는 메모리에만 둡니다': 'The mapping is only in memory',
  '자리표시자와 원래 값을 잇는 표입니다. 브라우저를 닫거나 확장이 업데이트되면 사라지니, 답변은 그 전에 되돌려 두세요.':
    'It is the table that links placeholders to original values. It is gone when you close the browser or the extension is updated, so restore your answers before that.',
  '항상 가릴 말은 원할 때만 저장합니다': 'Words to always mask are saved only if you want',
  '사이드 패널에서 "항상 가릴 말을 이 기기에 저장"을 켰을 때만 이 기기의 디스크에 둡니다(암호화하지 않음).':
    'The words are kept on this device’s disk only when you turn on "Save the words to always mask on this device" in the side panel (not encrypted).',
  '읽지 못하는 파일은 그대로 올라갑니다': 'Files it cannot read are uploaded as they are',
  'DOCX, HWPX, PDF, 그림, 텍스트 파일은 가린 사본으로 바꿔 올리지만, HWP나 GIF 같은 다른 파일은 가리지 않습니다.':
    'DOCX, PDF, picture, text and HWPX (Korea’s Hancom Office) files are swapped for a masked copy, but other files, such as GIF or the older HWP, are not masked.',
  '자세한 내용은': 'You can read more in the',
  개인정보처리방침: 'privacy policy',
  'https://timu-code.github.io/hahoe/privacy.html': 'https://timu-code.github.io/hahoe/privacy.en.html',
  '에 있습니다.': '.',
  '이 페이지는 설치할 때 한 번만 열립니다.': 'This page opens only once, when you install.',
};
