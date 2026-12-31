/**
 * What Hahoe says on screen, in Korean: the demo page and app, the browser extension and the Windows program.
 * One place for all of it, so a language can be added by writing this file once more. Texts that stand in
 * the HTML pages, and what the Windows program says without its page (main.rs), are still where they are shown.
 * \u00a0 is a space the line does not break at.
 */

/** Said in more than one place */
export const SHARED = {
  // In both languages, for someone who cannot read this one
  language: '언어 (Language)',
  /** The language or the theme that the device is set to */
  system: '시스템 설정',
  languageNow: '지금 바꾸기',
  languageSwitch: '바꾸기',
  settings: '설정',
  back: '돌아가기',
  cancel: '취소',
  copy: '복사',
  copied: '복사됨',
  copyFailed: '복사하지 못했습니다. 글을 선택해 직접 복사해 주세요.',
  maskedCopied: '가린 글을 복사했습니다',
  restoredCopied: '되돌린 답변을 복사했습니다',
  answerCopied: '답변을 복사했습니다',
  cleared: '글과 대응표를 지웠습니다',
  bringBack: '지운 것 되살리기',
  broughtBack: '글과 대응표를 되살렸습니다',
  dropHere: '여기에 놓으세요',
  toLight: '밝은 화면으로 바꾸기',
  toDark: '어두운 화면으로 바꾸기',
  example: '예시',
  aiAnswer: 'AI 답변',
  restoredAnswer: '되돌린 답변',
  mapping: '대응표',
  partial: '일부만 가리기',
  /** Under a kind that can be masked in part, while it is not masked at all */
  kindIsOff: '‘가릴 종류’에서 꺼 두어 지금은 쓸 수 없습니다.',
  standIns: '가명으로 바꾸기',
  standInsNote: '이름, 전화번호, 이메일을 가짜\u00a0값으로 바꿉니다. 예:\u00a0[이름1]\u00a0대신\u00a0탁도헌. AI가 이름을 영어나 별명으로 바꿔 쓰면 되돌리지\u00a0못합니다.',
  typesReset: '가릴 종류를 기본값으로 되돌렸습니다',
  waysReset: '바꾸는 방식을 기본값으로 되돌렸습니다',
  // Under the name of each part of the settings
  findsWith: (model: boolean, words: number) => `탐지 모델 ${model ? '켬' : '끔'}${words ? `, 항상 가릴 말 ${words}개` : ''}`,
  kinds: (types: number) => `${types}종류`,
  placeholders: '자리표시자',
  madeUp: '가명',
  thisBrowser: '이\u00a0브라우저',

  // The detection model
  howFound: '전화번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소는 탐지 모델로 찾습니다.',
  modelLoading: '탐지 모델 준비 중',
  modelFailed: '탐지 모델을 불러오지 못함',
  readyDetail: (where: string) => `전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로, 이름과 주소처럼 문맥을 봐야 하는 값은 탐지 모델로 찾습니다. 모두 ${where} 안에서 처리합니다.`,
  rulesOnlyDetail: '규칙으로만 찾습니다. 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 그대로 가리지만 이름과 주소는 놓칠 수 있으니, 보내기 전에 직접 확인하세요.',
  modelNotDownloaded: '영어 탐지 모델을 받지 못했습니다. 인터넷 연결을 확인하고 1분쯤 뒤에 글을 고치면 다시 받습니다.',
  foundLate: (n: number) => `${n > 0 ? `복사한 뒤 ${n}곳을 더 가렸습니다` : '복사한 뒤 가린 글이 달라졌습니다'}. 다시 복사해 주세요.`,
  loadingNote: '탐지 모델이 준비되면 이름과 주소도 이어서 가립니다. 그\u00a0전에 보내려면 꼭 직접 확인하세요.',
  failedNote: '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등은 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.',

  // Found values
  maskedOf: (found: number, masked: number) => `${found}곳 중 ${masked}곳 가림`,
  alwaysMask: (word: string) => `‘${word}’ 항상 가리기`,
  alwaysAdded: (word: string) => `‘${word}’도 가립니다. 설정의 항상 가릴 말에 넣었습니다.`,
  byModel: (percent: number) => `탐지 모델이 찾음 (확신도 ${percent}%)`,
  byRule: '규칙으로 찾음',
  byAlways: '항상 가릴 말에 넣은 말',
  spanTitle: (value: string, kind: string, how: string, on: boolean) =>
    `${value}\n${kind}, ${how}\n누르면 같은 값을 모두 ${on ? '가리지 않습니다' : '가립니다'}`,

  // Restoring an answer or a file the AI made
  emptyMapping: '대응표가 비어 있어 되돌리지 못했습니다.',
  nothingToRestore: '되돌릴 자리표시자가 없습니다.',
  leftAsIs: (tags: string) => `대응표에 없는 자리표시자는 그대로 두었습니다: ${tags}`,
  fromEarlier: (values: readonly string[]) =>
    `앞에서 보낸 글의 개인정보가 들어 있습니다. 이 답변에 맞는지 확인하세요: ${values.slice(0, 3).join(', ')}${values.length > 3 ? ` 외 ${values.length - 3}개` : ''}`,
  nextText: '다음 글',
  nextTextTip: '글과 답변을 비웁니다. 대응표는 그대로 둡니다.',
  fileRestored: (name: string, n: number, more: string) => `${name}의 자리표시자 ${n}곳을 되돌려 저장했습니다.${more}`,
  fileNothing: (name: string, more: string) => `${name}에 되돌릴 자리표시자가 없습니다.${more}`,
  restorePdf: 'PDF 파일은 되돌리지 못합니다. AI에게 DOCX 파일로 만들어 달라고 하세요.',
  restoreHwp: 'HWP 파일은 되돌리지 못합니다. 한글에서 HWPX로 저장해 여세요.',
  restoreDoc: '예전 Word 파일(DOC)은 되돌리지 못합니다. Word에서 DOCX로 저장해 여세요.',
  restoreTypes: 'DOCX, XLSX, PPTX, HWPX, 텍스트 파일만 되돌릴 수 있습니다.',
  unreadable: '파일을 읽지 못했습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.',

  // What a masked file still holds
  pictures: (n: number) => `그림 ${n}개`,
  objects: (n: number) => `삽입한 개체 ${n}개`,
  and: '와 ',

  // The mapping as a file
  mappingFile: (when: string) => `Hahoe 대응표 ${when}.json`,
  /** On the button that saves the mapping, while nothing is kept in it */
  nothingToSave: '가린 글을 복사하면 내보낼 수 있습니다',
  saveMapping: '대응표를 암호 건 파일로 내려받습니다. 암호를 잊으면 아무도 열 수 없습니다. 파일은 내려받기 폴더에 남으니, 다 쓰면 지워 주세요.',
  openMapping: (name: string) => `이 파일을 열 암호를 입력하세요: ${name}`,
  download: '내려받기',
  open: '열기',
  replaceMapping: '지우고 가져오기',
  shortPassword: (min: number) => `암호는 ${min}자 이상이어야 합니다.`,
  otherPassword: '두 암호가 다릅니다.',
  wrongPassword: '암호가 맞지 않습니다.',
  tooBig: (mb: number) => `파일이 너무 큽니다. ${mb}MB까지 열 수 있습니다.`,
  notMapping: 'Hahoe가 내보낸 대응표 파일이 아닙니다.',
  mappingSaved: '대응표를 내려받았습니다.',
  imported: (n: number) => `대응표에 값 ${n}개를 가져왔습니다.`,
  importedNothing: '가져온 값이 모두 대응표에 있습니다.',
};

/** A conversation that is only drawn. The values are in the order in which they stand in the text. */
interface DrawnTalk {
  text: string;
  values: [value: string, type: string][];
  answer: (tags: readonly string[]) => string;
}

/** The demo page, the installed app and the page in the Windows program */
export const PAGE = {
  languageLater: '이 페이지를 다음에 열 때 바뀝니다. 지금 바꾸면 적은 글이 지워지고, 저장하지 않은 대응표도 사라집니다.',
  languageAsk: '한국어로 바꿀까요?\n적은 글과 대응표가 지워집니다.',
  languageNotKept: '브라우저가 저장을 막아 언어를 바꾸지 못했습니다.',
  example: `아래 고객 문의에 보낼 답장을 써 줘.
안녕하세요, 지난주에 환불을 신청한 김철수입니다. 환불은 국민은행 123456-78-901234 계좌로 부탁드려요.
연락은 010-1234-5678로 주세요.`,
  /** The values in it, which the answer below needs: the name, where the refund goes, the phone number */
  exampleValues: ['김철수', '123456-78-901234', '010-1234-5678'],
  // "으로" is what goes with the placeholder. It turns into "로" with the number, so the example shows that too.
  exampleAnswer: (customer: string, paidTo: string, phone: string) =>
    `${customer} 고객님, 안녕하세요.\n말씀하신 국민은행 ${paidTo} 계좌로 환불해 드리겠습니다.\n처리가 끝나면 ${phone}${phone.startsWith('[') ? '으로' : '로'} 알려 드리겠습니다.`,
  /** The conversations that are only drawn (places.ts): the text, all that is personal in it, and an answer with the placeholders of those in their order */
  onChrome: {
    text: `최유나 지원자에게 보낼 면접 안내 메일을 써 줘.
면접은 3월 12일 오후 2시이고, 지원자 이메일은 yuna@example.com이야.
문의는 인사팀 정민준 매니저(010-1234-5678)가 받아.`,
    values: [['최유나', 'NAME'], ['yuna@example.com', 'EMAIL'], ['정민준', 'NAME'], ['010-1234-5678', 'PHONE']],
    answer: ([applicant, , contact, phone]) =>
      `${applicant} 님, 안녕하세요.\n면접은 3월 12일 오후 2시에 진행합니다.\n궁금한 점은 인사팀 ${contact} 매니저(${phone})에게 문의해 주세요.`,
  } as DrawnTalk,
  onWindows: {
    text: `박서윤 님께 보낼 방문 안내 카톡을 써 줘.
내일 오후 2시에 한지우 기사가 갈 거고, 주소는 서울 마포구 독막로 999야.
도착하기 전에 010-1234-5678로 전화한다는 말도 넣어 줘.`,
    values: [['박서윤', 'NAME'], ['한지우', 'NAME'], ['서울 마포구 독막로 999', 'ADDRESS'], ['010-1234-5678', 'PHONE']],
    answer: ([customer, visitor, address, phone]) =>
      `${customer} 님, 안녕하세요.\n내일 오후 2시에 ${visitor} 기사가 ${address}로 방문합니다.\n도착하기 전에 ${phone}로 전화드리겠습니다.`,
  } as DrawnTalk,
  /** Names to put back into one answer, here about a contest: the particle after them changes */
  names: ['김철수', '이서연', '정민준', '최유나'],
  namesAnswer: '심사위원 전원의 추천으로 [이름1]이 대상을 받았습니다.',
  thisPc: '이\u00a0PC',
  thisDevice: '이\u00a0기기',

  // The detection model
  restartToLoad: '프로그램을 끝냈다가 다시 켜면 다시 불러옵니다.',
  refreshToLoad: '새로고침하면 다시 불러옵니다.',
  modelOpening: '탐지 모델을 여는 중입니다.',
  modelDownload: (where: string, megabytes: number) => `처음 한\u00a0번은 탐지 모델(${megabytes}MB)을 받아 ${where}에 저장합니다.`,
  meanwhile: '그동안에도 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로 가리고, 이름과 주소는 탐지 모델이 준비되면 찾습니다.',
  modelReady: '탐지 모델 준비됨',
  modelReadyOffline: '인터넷 없이 준비됨',
  tryOffline: '인터넷을 끊고 글을 넣어도 그대로 가려지니, 직접 확인해 보세요.',
  maskedOffline: '인터넷 연결 없이 가렸습니다.',
  modelOff: '탐지 모델 꺼 둠',
  modelOffDetail: '전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값을 규칙으로 가립니다. 이름과 주소는 대부분 놓치니 보내기 전에 직접 확인하세요.',
  modelStopped: '탐지 모델이 멈춤',
  modelStoppedDetail: '규칙으로만 찾습니다. 이름과 주소는 놓칠 수 있으니 보내기 전에 직접 확인하세요.',
  modelHintProgram: '끄면 이름과 주소를 대부분 놓칩니다.',
  modelsInProgram: '한국어 모델은 프로그램 안에 들어 있고, 영어 모델(18MB)은 처음 필요할 때 데모 사이트에서 한\u00a0번 받습니다.',
  rulesHintProgram: '규칙으로만 찾아서 메모리를 덜 쓰지만, 이름과 주소는 대부분 놓칩니다. 보내기 전에 직접 확인하세요.',
  rulesHint: '규칙으로만 찾아서 탐지 모델(한국어 14.7MB, 영어 18MB)을 받지 않고 메모리도 덜 쓰지만, 이름과 주소는 대부분 놓칩니다. 보내기 전에 직접 확인하세요.',

  // Masking
  copyMaskedText: '가린 글 복사',
  insertOwn: '내 글 넣기',
  clearText: '지우기',
  tryExample: '예시 넣어 보기',
  playAgain: '다시 보기',
  scanning: '글에서 개인정보를 찾는 중입니다. 끝나면 복사할 수 있습니다.',
  modelOffNote: '탐지 모델을 꺼서 이름·주소 등은 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.',
  nextInApp: 'AI 앱에 붙여넣고, 답변을 받으면 되돌리기에 넣으세요.',
  nextInChat: 'AI 채팅에 붙여넣고, 받은 답변을 아래 AI 답변에 넣으세요.',
  keepTab: '이\u00a0탭을 닫으면 답변을 되돌릴 수 없으니 열어\u00a0두세요.',
  addMissed: '놓친 말이 있으면 그 말을 선택해 더할 수 있습니다.',
  commandCopied: '설치 명령을 복사했습니다. PowerShell에 붙여넣고 Enter를 누르세요.',
  nothingFound: '찾은 곳 없음',
  keptValue: (value: string) => `${value}\n앞에서 보낸 값입니다. 답변을 되돌릴 때 씁니다`,
  maskedValue: (value: string) => `${value}\n누르면 가리기를 끕니다`,
  typesAndWords: (types: number, words: number) => `${types}종류와 말 ${words}개 가림`,
  types: (types: number) => `${types}종류 가림`,
  withoutModel: (masked: string) => `${masked}, 탐지 모델 끔`,

  // Restoring
  restored: (n: number) => `${n}곳을 되돌렸습니다`,
  keepTip: '대응표 아래의 "앱을 오가도 대응표 유지"를 켜 두면 AI 앱에 다녀와도 되돌릴 수 있습니다.',

  // Opening a file
  readHwp: 'HWP 파일은 아직 읽지 못합니다. 한글에서 HWPX로 저장해 열거나, 글을 복사해 붙여넣으세요.',
  readPdf: 'PDF 파일을 읽지 못했습니다. 글을 복사해 붙여넣으세요.',
  readDoc: '예전 Word 파일(DOC)은 읽지 못합니다. Word에서 DOCX로 저장해 여세요.',
  readTypes: 'DOCX, HWPX, PDF, 그림, 텍스트 파일만 열 수 있습니다.',
  tooBig: (mb: number) => `파일이 너무 큽니다. ${mb}MB까지, PDF는 200쪽까지 열 수 있습니다.`,
  readingPicture: '그림에서 글자를 읽는 중입니다.',
  readingPdf: 'PDF에서 글자를 읽는 중입니다.',
  readingDownload: '처음 한\u00a0번은 읽는 데 필요한 파일(약 15MB)을 받습니다.',
  reading: (at: string) => `글자를 읽는 중입니다. ${at}`,
  pageOf: (pages: number, page: number) => `${pages}쪽 중 ${page}쪽`,
  lineOf: (lines: number, line: number) => `${lines}줄 중 ${line}줄`,
  noLetters: '글자를 찾지 못했습니다.',
  noText: '꺼낼 글이 없습니다. 글자 대신 그림으로 된 문서일 수 있습니다.',
  textTaken: (name: string, letters: string) => `${name}에서 글 ${letters}자를 꺼냈습니다.`,
  longText: '글이 길어 찾는 데 시간이 걸립니다.',
  checkLetters: '잘못 읽은 글자가 있을 수 있으니 확인하세요.',
  readFailedProgram: '파일을 읽지 못했습니다. Hahoe를 끝내고 다시 켜 보세요.',
  readFailed: '파일을 읽지 못했습니다. 인터넷 연결을 확인하고 다시 열어 보세요.',

  // The answer. With nothing put back in it, the button does not say so
  copyRestored: '되돌린 답변 복사',
  copyAnswer: '답변 복사',

  // Saving the masked file
  checkAndSave: '확인하고 저장',
  saveFile: '파일로 저장',
  maskedPage: (page: number) => `가린 모습 ${page}쪽`,
  savedOver: '저장하는 사이에 글이나 가릴 것이 바뀌어 앞 파일은 저장하지 않았습니다.',
  fileKept: (what: string) => `가린 파일을 저장했습니다. ${what}는 그대로 들어 있어 그 안의 개인정보는 가리지 못했습니다. 보내기 전에 확인하세요.`,
  fileSavedForApp: '가린 파일을 저장했습니다. AI 앱에 이\u00a0파일을 올리세요.',
  fileNameByRules: '파일 이름은 탐지 모델 없이 찾았으니, 사람 이름이 남아 있지 않은지 확인하세요.',
  fileSavedForChat: '가린 파일을 저장했습니다. AI 채팅에 이\u00a0파일을 올리세요.',
  saveFailed: '파일을 저장하지 못했습니다. 가린 글을 복사해 쓰세요.',

  // The mapping
  mappingOf: (n: number) => `대응표, ${n}개`,
  mappingSavedTitle: '대응표를 내려받았습니다',
  mappingClash: (n: number) =>
    `가져온 대응표와 지금 대응표에서 같은 자리표시자나 값이 서로 다른 곳이 ${n}곳 있습니다. ` +
    '지금 글과 대응표를 지우고 가져올까요? 지우면 지금 대응표로 받은 답변은 되돌릴 수 없습니다.',

  // The installed app on a phone
  clipboardEmpty: '클립보드가 비어 있습니다.',
  pasteByHand: '글 상자를 길게 눌러 붙여넣으세요.',
  shareFailed: '공유하지 못했습니다. 복사해서 붙여넣으세요.',
};

/** The side panel and the options page of the extension */
export const PANEL = {
  languageLater: '사이드\u00a0패널을 다음에 열 때 바뀝니다. 지금 바꾸면 패널에 적은 글이\u00a0지워집니다.',
  example: `안녕하세요, 고객지원팀 이서연입니다. 아래 고객 메일에 보낼 답장 초안을 써 주세요.

홍길동입니다. 3월 12일에 주문한 상품을 환불받고 싶습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)
반품 수거 주소: 서울특별시 마포구 독막로 999 3층
연락처: 010-1234-5678, gildong.hong@example.com`,

  // The steps
  source: '보낼 글',
  tryExample: '예시 넣어 보기',
  news: '이제 영어 글도 가립니다',
  newsNote: '영어 글의 이름과 주소도 찾습니다. 영어 탐지 모델(18MB)은 영어 글에 처음 필요할 때 한 번만 받습니다.',
  newsTry: '영어 예시 넣어 보기',
  newsClose: '닫기',
  masked: '가린 글',
  clear: '지우기',
  pasteSource: 'AI에게 보낼 글을 붙여넣으세요',
  change: '바꾸기',
  typesAndWords: (types: number, words: number) => `${types}종류와 항상 가릴 말 ${words}개를 가립니다.`,
  types: (types: number) => `${types}종류를 가립니다.`,
  finding: '찾는 중입니다',
  clickHint: '누르면 가리기를 끄거나 켭니다. 놓친 말은 선택해 더합니다.',
  keysHint: 'Enter로 끄거나 켜고, 화살표 키로 옆 값으로 옮깁니다.',
  pasteAnswer: 'AI 답변을 붙여넣으세요',
  restoresItself: (sites: string) => `${sites}에서 복사하면 저절로 되돌아갑니다. 다른 곳의 답변만 여기에 넣으세요.`,
  restoreOff: '복사할 때 되돌리기가 꺼져 있습니다. AI 답변을 여기에 붙여넣으세요.',
  restore: '되돌리기',
  restoreFile: '파일 되돌리기',
  restoreFileTip: 'AI가 만든 파일(DOCX, XLSX, PPTX, HWPX, 텍스트)의 자리표시자를 원래 값으로 바꾼 사본을 저장합니다. 파일은 어디에도 보내지 않습니다.',
  restoredCount: (n: number, some: boolean) => `${some ? '일부 남음, ' : ''}${n}곳 되돌림`,
  notRestored: '되돌리지 못함',
  newAnswer: '새 답변',
  stays: '글은 이\u00a0브라우저에만 있습니다',

  // The mapping
  countUnit: '개',
  startOver: '새로 시작',
  askStartOver: '글과 대응표를 지우고 새로 시작할까요? 지우면 이미 받은 답변의 자리표시자를 원래 값으로 되돌릴 수 없습니다.',
  notBroughtBack: '대응표를 되살리지 못했습니다. 글만 되살렸습니다.',
  notCleared: '대응표를 지우지 못해 원래 값이 아직 남아 있습니다. 다시 지우거나, 패널을 다시 열고 새로 시작해 주세요.',
  mappingEmpty: '아직 없습니다. 가린 글을 복사하거나 AI 사이트에 붙여넣으면 여기에 쌓입니다.',
  mappingHint: '이\u00a0브라우저의 메모리에만 있습니다. 브라우저를 닫거나 Hahoe가 업데이트되면 사라지니, 받은 답변은 그\u00a0전에 되돌리거나 대응표를 내보내 두세요.',
  password: '암호 (8자 이상)',
  passwordAgain: '암호 다시 입력',
  exportFile: '내보내기',
  importFile: '가져오기',
  notTakenIn: '대응표를 가져오지 못했습니다. 패널을 다시 열고 다시 가져와 주세요.',
  pickMapping: '가져올 대응표 파일',
  mappingClash: (n: number) => `가져온 대응표와 지금 대응표에서 같은 자리표시자나 값이 서로 다른 곳이 ${n}곳 있습니다. 지금 대응표를 지우고 가져올까요? 지우면 지금 대응표로 받은 답변은 되돌릴 수 없습니다.`,

  // What is going on
  rulesOnly: '규칙만 사용',
  rulesOnlyDetail: '설정에서 탐지 모델을 껐습니다. 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값을 규칙으로 찾고, 이름과 주소는 대부분 놓칩니다.',
  ready: '준비됨',
  loadingDetail: '지금 붙여넣어도 전화번호, 이메일, 주민번호, 계좌번호처럼 형식이 정해진 값은 규칙으로 가립니다. 이름과 주소는 탐지 모델이 준비되면 찾습니다.',
  modelDownload: '영어 글을 읽는 탐지 모델(18MB)은 처음 한\u00a0번 데모 사이트에서 받습니다.',
  failed: '찾는 중에 문제가 생겼습니다. 글을 다시 고치거나 패널을 다시 열어 주세요.',
  findingAgain: '고친 글에서 다시 찾는 중입니다. 끝나면 복사할 수 있습니다.',
  modelOffNote: '탐지 모델을 꺼 두어 규칙으로만 찾았습니다. 이름·주소 등은 대부분 놓치니 보내기 전에 꼭\u00a0확인하세요.',
  checkNote: '모든 개인정보를 찾지는 못합니다. 확인한 뒤 복사해 AI 채팅에 붙여넣으세요.',
  notStored: '대응표에 저장하지 못했습니다. 지금 복사한 글로 받은 답변은 되돌릴 수 없으니, 패널을 다시 열고 다시 복사해 주세요.',
  copyConflict: '대응표가 그사이 바뀌어 다른 자리표시자가 붙었습니다. 복사 버튼으로 다시 복사해 주세요.',

  // The top and the foot
  sourceCode: 'GitHub에서 소스 코드 보기',
  darkScreen: '어두운 화면',
  nothingSent: '입력한 글은 어디에도 보내지 않습니다',
  nothingSentWhy: '모든 처리는 이\u00a0브라우저 안에서 합니다.',
  downloads: '모델만 한\u00a0번씩 내려받습니다',
  downloadsWhy: '데모 사이트에서 받습니다. 영어 글을 읽는 탐지\u00a0모델은 처음 필요할 때, 그림의 글자를 읽는 모델은 그림이나 PDF를 처음 올릴 때 받고, 글이나 파일은 보내지 않습니다. 한국어 탐지\u00a0모델과 실행\u00a0파일은 확장 안에 들어 있습니다.',
  filesToo: '올리는 파일도 가립니다',
  filesTooWhy: 'DOCX, HWPX, PDF, 그림, 텍스트 파일은 가린 사본으로 바꿔 올립니다. 그림은 글자를 잘못 읽을 수 있으니 올린 그림을 확인하세요. HWP나 GIF 같은 다른 파일은 그대로 올라갑니다.',
  noPromise: '모든 개인정보를 찾는다고 보장하지 않습니다',
  noPromiseWhy: '보내기 전에 가린 글을 한\u00a0번\u00a0더 확인하세요.',
  privacy: '개인정보처리방침',
  privacyPage: 'https://timu-code.github.io/hahoe/privacy.html',
  licenses: '제3자 라이선스',
  report: '문제 알리기',

  // Settings: the parts, and under the name of each what is chosen there
  sites: '켜 둘 사이트',
  sitesOn: (names: string) => names || '모두 꺼짐',
  itself: (on: boolean) => `자동으로 가리기 ${on ? '켬' : '끔'}`,
  find: '찾기',
  ways: '바꾸는 방식',
  screen: '화면',
  theme: '화면 색',
  light: '밝게',
  dark: '어둡게',
  keysAndFile: '단축키와 설정 파일',
  keysAndFileSays: '내보내기, 가져오기, 기본값',
  sitesHint: '끈 사이트에서는 붙여넣은 글과 올린 파일을 가리지 않고, 복사한 글도 되돌리지 않습니다.',
  onSites: 'AI 사이트에서',
  autoMask: '붙여넣거나 파일을 올릴 때 자동으로 가리기',
  autoMaskHint: 'HWP나 GIF처럼 읽지 못하는 파일은 그대로 올라갑니다.',
  showFirst: '넣거나 올리기 전에 가린 글 보기',
  showFirstHint: '사이트가 글이나 파일을 받기 전에 가린 결과를 보여 줍니다. 넣기, 올리기나 Enter를 눌러야 들어갑니다.',
  checkTyped: '보내기 전에 직접 친 글 확인하기',
  checkTypedHint: '가리지 않은 개인정보가 있으면 보내기 전에 가려서 보낼지 묻습니다.',
  restoreOnCopy: '복사할 때 원래 값으로 되돌리기',
  peek: '자리표시자에 마우스를 올리면 원래 값 보기',
  peekHint: '자리표시자를 선택해도 보입니다. 화면을 공유할 때는 꺼 두세요.',
  notices: '가리거나 되돌린 뒤 알림 보이기',
  noticesHint: '경고와 오류 알림은 꺼도 보입니다.',
  useModel: '이름과 주소를 탐지 모델로 찾기',
  modelsFrom: '한국어 모델은 확장 안에 들어 있고, 영어 모델(18MB)은 처음 필요할 때 데모 사이트에서 한\u00a0번 받습니다.',
  rulesHint: '규칙으로만 찾아서 빠르고 메모리를 덜 쓰지만, 이름과 주소는 대부분 놓칩니다. 보내기 전에 직접 확인하세요.',
  typesTitle: '가릴 종류',
  defaults: '기본값으로 되돌리기',
  always: '항상 가릴 말',
  alwaysExample: '예: 새벽 프로젝트, 한빛상사',
  alwaysHint: '쉼표로 나눠 적으면 [비공개1]처럼 가립니다.',
  keep: '항상 가릴 말을 이\u00a0기기에 저장',
  kept: '브라우저를 닫아도 남습니다. 이\u00a0기기의 브라우저 프로필에 암호화하지 않은 채로 저장됩니다.',
  notKept: '브라우저를 닫으면 지워집니다.',
  shortcut: '단축키',
  shortcutHint: 'Hahoe를 여는 단축키는 브라우저의 확장 프로그램 단축키 화면에서 정합니다.',
  setShortcut: '단축키 정하기',
  move: '설정 옮기기',
  moveHint: '설정을 파일로 내보내 두면 다른 브라우저나 기기에서 가져올 수 있습니다. 가져오면 지금 설정을 바꿉니다. 언어와 어두운 화면은 기기마다 따로 정합니다.',
  withWords: '항상 가릴 말도 넣기',
  notEncrypted: '파일은 암호화하지 않으니 둘 곳을 조심해서 고르세요.',
  pickSettings: '가져올 설정 파일',
  settingsImported: (name: string, more: string) => `${name}에서 설정을 가져왔습니다.${more}`,
  wordsImported: '항상 가릴 말도 파일에 있던 것으로 바꿨습니다.',
  notSettings: (name: string) => `${name}은 Hahoe 설정 파일이 아니라서 가져오지 않았습니다.`,
  askDefaults: '켜 둘 사이트, 가릴 종류, 언어, 어두운 화면까지 모든 설정을 기본값으로 되돌릴까요?',
  allDefaults: '모든 설정을 기본값으로',
  wordsStay: '항상 가릴 말은 지우지 않습니다.',
  settingsReset: '설정을 기본값으로 되돌렸습니다',
};

/** What Hahoe says on the AI sites */
export const SITE = {
  reload: '이\u00a0탭에서는 글을 가릴 수 없어서 넣지 않았습니다. 탭을 새로고침한 뒤 다시 넣어 주세요.',
  reloadFiles: '이\u00a0탭에서는 파일을 가릴 수 없어서 올리지 않았습니다. 탭을 새로고침한 뒤 다시 올려 주세요.',
  lateFiles: '이\u00a0탭에서는 파일을 가릴 수 없어서 막았습니다. 이미 올라간 파일이 있다면 지우고, 탭을 새로고침한 뒤 다시 올려 주세요.',
  stray: '입력란 밖에서 붙여넣은 글은 넣지 않았습니다. 입력란을 누른 뒤 다시 붙여넣어 주세요.',
  filesElsewhere: '파일을 가리는 동안 대화가 바뀌어 올리지 않았습니다. 파일을 넣을 대화에서 다시 올려 주세요.',
  strayDrop: '입력란 밖에 놓은 글은 넣지 않았습니다. 입력란 위에 놓아 주세요.',
  masking: '개인정보를 가리는 중입니다…',
  maskingPdf: 'PDF에서 개인정보를 찾아 가리는 중입니다. 한 쪽에 몇 초씩 걸립니다…',
  downloading: '그림과 PDF의 글자를 읽는 모델을 처음 한\u00a0번 받는 중입니다(약 15MB)…',
  downloadingModel: '영어 글을 읽는 탐지 모델을 처음 한\u00a0번 받는 중입니다(18MB)…',
  notDownloaded: '영어 탐지 모델을 아직 받지 못해서 이름·주소 등이 남아 있을 수 있습니다. 인터넷 연결을 확인하고, 가린 결과도 보내기 전에 확인하세요.',
  close: '닫기',
  openPanel: '사이드 패널 열기',

  // A paste
  masked: (n: number) => (n > 0 ? `개인정보 ${n}곳을 가렸습니다.` : '가릴 개인정보를 찾지 못했습니다.'),
  maskedByRules: (n: number) => (n > 0 ? `규칙으로 ${n}곳을 가렸습니다.` : '규칙으로 가릴 곳을 찾지 못했습니다.'),
  pastedAsIs: '가릴 개인정보를 찾지 못해 그대로 붙여넣었습니다.',
  pastedAsIsByRules: '규칙으로 가릴 곳을 찾지 못해 그대로 붙여넣었습니다.',
  modelOff: '탐지 모델을 꺼 두어 이름·주소 등이 남아 있을 수 있습니다.',
  noModel: '탐지 모델 없이 찾아서 이름·주소 등이 남아 있을 수 있습니다.',
  noModelPasted: '탐지 모델 없이 규칙으로만 가렸습니다. 이름·주소 등이 남아 있을 수 있으니 보내기 전에 확인하세요.',
  restoresOnCopy: '답변을 복사하면 원래 값으로 되돌아갑니다.',
  restoreInPanel: '답변은 사이드 패널에서 되돌릴 수 있습니다.',
  notPasted: '가리지 못해서 넣지 않았습니다. 사이드 패널에서 가려 주세요.',

  // Uploaded files
  filesMasked: (files: number, n: number) =>
    n > 0 ? `파일 ${files}개에서 개인정보 ${n}곳을 가렸습니다.` : '파일에서 가릴 개인정보를 찾지 못했습니다.',
  filesMaskedByRules: (files: number, n: number) =>
    n > 0 ? `규칙으로 파일 ${files}개에서 ${n}곳을 가렸습니다.` : '규칙으로 파일에서 가릴 곳을 찾지 못했습니다.',
  filesUploaded: (files: number, n: number) =>
    n > 0 ? `파일 ${files}개에서 개인정보 ${n}곳을 가려 올렸습니다.` : '파일에서 가릴 개인정보를 찾지 못했습니다.',
  filesUploadedByRules: (files: number, n: number) =>
    n > 0 ? `규칙으로 파일 ${files}개에서 ${n}곳을 가려 올렸습니다.` : '규칙으로 파일에서 가릴 곳을 찾지 못했습니다.',
  noModelUploaded: '탐지 모델 없이 규칙으로만 파일을 가려 올렸습니다. 이름·주소 등이 남아 있을 수 있으니 보내기 전에 확인하세요.',
  notUploaded: '파일을 가리지 못해서 올리지 않았습니다.',
  fileFailed: (why: string, file: string) => `파일을 가리지 못해서 올리지 않았습니다. ${why} (${file})`,
  tooBig: '50MB까지, PDF는 40쪽까지 가릴 수 있습니다. 파일을 나누거나, 가리지 않아도 되면 설정에서 자동으로 가리기를 끄고 올려 주세요.',
  broken: '파일이 손상되었거나 암호가 걸려 있어 읽지 못했습니다.',
  hwp: 'HWP 파일은 읽지 못합니다. 한글에서 HWPX로 저장해 올려 주세요.',
  doc: '예전 Word 파일(DOC)은 읽지 못합니다. Word에서 DOCX로 저장해 올려 주세요.',
  pdf: 'PDF 파일을 읽지 못했습니다.',
  unknown: '이름과 달리 읽을 수 없는 파일입니다.',
  wentWrong: '가리는 중에 문제가 생겼습니다.',
  noDownload: '그림과 PDF의 글자를 읽는 모델을 받지 못했습니다. 인터넷 연결을 확인하고 다시 올려 주세요.',
  /** before: in the preview, where nothing has gone up yet */
  filesKept: (names: string, before: boolean) => `가리지 못하는 파일은 그대로 ${before ? '올라갑니다' : '올렸습니다'}: ${names}.`,
  insideKept: (what: string, before: boolean) => `파일 속 ${what}는 ${before ? '가리지 못해 그대로 올라갑니다' : '가리지 못하고 그대로 올렸습니다'}.`,
  checkInside: '그 안에 개인정보가 없는지 확인하세요.',
  checkPainted: (before: boolean) => `그림과 PDF의 글자는 잘못 읽을 수 있으니, ${before ? '가린' : '올린'} 파일에 남은 개인정보가 없는지 확인하세요.`,

  // A copied answer
  copyRestored: (n: number) => `복사한 글에서 ${n}곳을 원래 값으로 되돌렸습니다.`,
  copyUnknown: (n: number) => `대응표에 없는 자리표시자 ${n}곳은 그대로 두었습니다.`,
  copyUpdated: 'Hahoe가 업데이트되어 이\u00a0탭에서는 되돌리지 못했습니다. 탭을 새로고침해 주세요.',
  copyWatched: '이\u00a0사이트는 클립보드를 읽을 수 있어서 원래 값으로 되돌리지 않았습니다. 사이드 패널에서 되돌리거나, 사이트 설정에서 클립보드 권한을 꺼 주세요.',
  copyUnmapped: '대응표에 없는 자리표시자라 되돌리지 못했습니다. 대응표는 브라우저를 닫거나 Hahoe가 업데이트되면 사라집니다.',
  copyFailed: '복사한 글을 원래 값으로 되돌리지 못했습니다. 사이드 패널에서 되돌려 주세요.',

  // The preview before a paste or an upload
  textTitle: '가린 글 미리보기',
  textHint: 'Enter 넣기, Esc 취소',
  textKeys: 'Enter를 누르면 넣고, Esc를 누르면 넣지 않습니다.',
  filesTitle: '가린 파일 미리보기',
  filesHint: 'Enter 올리기, Esc 취소',
  filesKeys: 'Enter를 누르면 올리고, Esc를 누르면 올리지 않습니다.',
  upload: '올리기',
  insert: '넣기',

  // The check before a message is sent
  checking: '보내기 전에 개인정보를 확인하는 중입니다…',
  checkingAgain: '고친 글을 이어서 확인하고 있습니다…',
  maskedByRulesSent: '탐지 모델 없이 규칙으로만 가려서 보냈습니다. 이름·주소 등이 남아 있을 수 있습니다.',
  notReplaced: '입력창의 글을 가린 글로 바꾸지 못해서 보내지 않았습니다. 글을 확인해 주세요.',
  unmasked: (n: number) => `가리지 않은 개인정보 ${n}곳이 있습니다.`,
  maybeMore: '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등이 더 있을 수 있습니다.',
  sendTitle: '보내기 전에 확인',
  sendHint: 'Enter 가려서 보내기, Esc 고치기',
  sendKeys: 'Enter를 누르면 가려서 보내고, Esc를 누르면 보내지 않습니다.',
  edit: '고치기',
  sendUnmasked: '개인정보 포함해 보내기',
  /** Where the check did not end, so nobody knows what is in it */
  sendAsIs: '그대로 보내기',
  maskAndSend: '가려서 보내기',
  uncheckedTitle: '확인하지 못했습니다',
  uncheckedHint: 'Enter 다시 확인, Esc 고치기',
  uncheckedKeys: 'Enter를 누르면 다시 확인하고, Esc를 누르면 보내지 않습니다.',
  notSentYet: '개인정보 확인을 마치지 못해서 아직 보내지 않았습니다.',
  namesNotChecked: '탐지 모델이 준비되지 않아 이름·주소 등은 확인하지 못했습니다. 글을 살펴본 뒤에 보내세요.',
  checkAgain: '다시 확인',
};

/** The Windows program */
export const PROGRAM = {
  startsAlong: (on: boolean) => `켤 때 함께 켜기 ${on ? '켬' : '끔'}`,
  languageLater: 'Hahoe를 끝내고 다시 켜면 바뀝니다.',
  /** Made up, for a first try */
  practice:
    '아래 문의에 보낼 답장을 써 줘.\n안녕하세요, 김하늘입니다. 이사를 해서 배송지를 바꾸고 싶어요. 새 주소는 서울시 마포구 월드컵로 12입니다. 바뀌면 010-1234-5678이나 haneul.kim@example.com으로 알려 주세요.',
  /** From the practice text, for the guide: a value with what stands for it */
  shown: [
    ['안녕하세요, '],
    ['김하늘', '[이름1]'],
    ['입니다. 이사를 해서 배송지를 바꾸고 싶어요. 새 주소는 '],
    ['서울시 마포구 월드컵로 12', '[주소1]'],
    ['입니다.'],
  ] as [text: string, tag?: string][],
  next: '다음',
  begin: '시작하기',
  kind: (kind: string, n: number) => `${kind} ${n}`,
  nothingToSave: '가린 글을 붙여넣거나 복사하면 내보낼 수 있습니다',

  // Why it did not paste or copy
  moved: '창이나 입력란이 바뀌었습니다. 붙여넣을 곳을 누르고 다시 해 보세요.',
  taken: '그사이 다른 글이 복사되었습니다. 보낼 글을 다시 복사하고 눌러 주세요.',
  newer: '그사이 다른 글이 복사되어 그대로 두었습니다. 답변을 다시 복사하고 눌러 주세요.',
  keysHeld: '키가 눌린 채로 있습니다. 단축키에서 손을 떼고 다시 해 보세요.',
  clipboardBusy: '다른 프로그램이 클립보드를 쓰고 있습니다. 잠시 뒤 다시 해 보세요.',
  clipboardFailed: '클립보드를 쓰지 못했습니다.',

  // The notices of the two shortcuts
  notYetPasted: '아직 붙여넣어지지 않았습니다',
  maskedWaits: '가린 글은 클립보드에 있습니다. 입력란을 누르고 Ctrl+V로 붙여넣어 보세요.',
  originalWaits: '가릴 것을 찾지 못한 원문이 클립보드에 있습니다. 입력란을 누르고 Ctrl+V로 붙여넣어 보세요.',
  notPasted: '붙여넣지 않았습니다',
  notCopied: '복사하지 못했습니다',
  clipboardUnread: '클립보드를 읽지 못했습니다',
  plainPaste: '. Ctrl+V로는 원문이 붙습니다.',
  nothingToMask: '클립보드에 가릴 글이 없습니다',
  copyFirst: '글을 먼저 복사하고 다시 눌러 주세요.',
  finding: '개인정보를 찾는 중입니다',
  modelNotOpened: '탐지 모델을 열지 못해 이름과 주소를 찾을 수 없습니다. 다시 눌러도 같으면 Hahoe를 끝냈다가 켜 보세요.',
  notChecked: '개인정보를 확인하지 못했습니다. 다시 눌러 보세요.',
  downloading: '영어 탐지 모델을 받는 중입니다',
  downloadingOnce: '처음 한\u00a0번만 받습니다(18MB). 다 받으면 가린 글을 붙여넣습니다.',
  notDownloaded: '영어 탐지 모델을 받지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.',
  stillDownloading: '영어 탐지 모델을 아직 받고 있습니다. 잠시 뒤 다시 눌러 주세요.',
  pasted: (n: number) => `${n}곳을 가려 붙여넣었습니다`,
  pastedAsIs: '가릴 것을 찾지 못해 그대로 붙여넣었습니다',
  mayHaveMissed: '탐지 모델 없이 찾아서 이름과 주소는 놓쳤을 수 있습니다.',
  withoutEnglish: '영어 탐지 모델을 아직 받지 못해 영어 이름과 주소는 놓쳤을 수 있습니다. 보내기 전에 확인하세요.',
  checkOnce: '보내기 전에 한 번 확인해 주세요.',
  notRestored: '되돌리지 못했습니다',
  unmapped: '대응표에 없는 자리표시자입니다. 새로 시작하거나 프로그램을 끝내면 그 전 값은 되돌릴 수 없습니다.',
  nothingToRestore: '되돌릴 자리표시자가 없습니다',
  copyAnswerFirst: 'AI 답변을 먼저 복사하고 다시 눌러 주세요.',
  restored: (n: number) => `${n}곳을 되돌려 복사했습니다`,
  leftAsIs: (n: number) => `${n}곳은 대응표에 없어 그대로 두었습니다.`,
  pasteAnywhere: '원하는 곳에 붙여넣으세요.',

  // The window
  smaller: '이전 크기로',
  larger: '최대화',
  closed: '창만 닫았습니다',
  stillListening: '단축키는 계속 듣습니다. 작업 표시줄 오른쪽 Hahoe 아이콘으로 다시 엽니다.',
  notListening: '단축키는 꺼져 있습니다. 작업 표시줄 오른쪽 Hahoe 아이콘으로 다시 엽니다.',
  values: (n: number) => `${n}개`,

  // The shortcuts
  off: '꺼짐',
  on: '켜짐',
  oneOn: '하나만 켜짐',
  noneOn: '안 켜짐',
  keysTaken: (keys: string) => `다른 프로그램이 쓰는 단축키라 켜지 못했습니다: ${keys}`,
  changeInSettings: '설정에서 바꿀 수 있습니다.',
  keysFailed: '단축키를 켜지 못했습니다',
  keysUsed: (keys: string) => `다른 프로그램이 쓰고 있습니다: ${keys}. 설정에서 바꿀 수 있습니다.`,
  sameAsExcel: '지금 단축키는 Excel과 Word의 ‘선택하여 붙여넣기’와 같아, 켜져 있는 동안 Hahoe가 먼저 받습니다.',
  pressKeys: '새 단축키 누르기',
  pressKeysHint: 'Ctrl, Alt, Shift 가운데 둘 이상과 글자를 함께 누르세요. Esc로 그만둡니다.',
  badKeys: (keys: string) => `쓸 수 없는 단축키입니다: ${keys}. Ctrl, Alt, Shift 가운데 둘 이상과 글자를 함께 누르세요.`,
  sameKeys: '다른 단축키와 같습니다. 다르게 눌러 주세요.',
  keysChanged: (keys: string) => `바꿨습니다: ${keys}`,

  // Settings
  startFailed: '바꾸지 못했습니다. 윈도우 설정의 시작 앱에서 바꿀 수 있습니다.',
  terminalFailed: '터미널을 열지 못했습니다. GitHub의 Hahoe 저장소에 있는 설치 명령을 PowerShell에 붙여넣으세요.',

  // The last paste
  now: '방금',
  minutesAgo: (n: number) => `${n}분 전`,
  hoursAgo: (n: number) => `${n}시간 전`,
  maskedCount: (n: number) => `${n}곳 가림`,
  maskedNone: '가린 곳 없음',
  recopyWithout: (word: string) => `‘${word}’ 가리지 않고 다시 복사`,
  recopyWith: (word: string) => `‘${word}’ 항상 가리고 다시 복사`,
  recopied: '다시 복사했습니다. 앞에 붙여넣은 글을 지우고 Ctrl+V로 붙여넣으세요.',
  recopiedWithout: (word: string, again: string) => `‘${word}’만 가리지 않고 ${again} 이 값은 새로 시작할 때까지 가리지 않습니다.`,
  recopiedWith: (word: string, again: string) => `‘${word}’도 가려 ${again}`,
  recopyFailed: '다시 복사하지 못했습니다. 잠시 뒤 다시 해 보세요.',

  // The first try
  tryAgain: '복사하지 못했습니다. 다시 눌러 보세요.',
  tryNow: (keys: string) => `복사했습니다. 메모장에서 ${keys}를 눌러 보세요.`,
  tryChange: '복사했습니다. 가려서 붙여넣기가 꺼져 있으니 설정에서 단축키를 바꾸고 눌러 보세요.',
  tryTurnOn: '복사했습니다. 가려서 붙여넣기가 꺼져 있으니 위에서 켜고 눌러 보세요.',
};

/** After the name of a saved copy: 계약서 (가림).docx */
export const FILES = {
  masked: '가림',
  restored: '되돌림',
};
