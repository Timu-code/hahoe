# Hahoe for Windows: install, update, remove.
#   irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex
# In use as soon as it is on main, also by programs already installed (open_installer in main.rs).
#
# For the user who runs it only: no administrator, no change to the execution policy. It talks to GitHub, and only to
# list the releases and fetch one file. Runs in Windows PowerShell 5.1 and in PowerShell 7, inside the user's own
# session: never "exit", which would close their window, and in a block of its own, so nothing is left behind in it.
#
#   -Do        goes straight to one job: install or remove (the list of apps in Windows uses remove)
#   -Language  ko or en. The program says which of them its user chose.
#   the rest are for the tests, which run on folders and keys of their own (apps/desktop/test/install.mjs)
& {
param(
  [ValidateSet('', 'install', 'remove')] [string] $Do = '',
  [switch] $Yes,
  [ValidateSet('', 'ko', 'en')] [string] $Language = '',
  [string] $From = 'https://api.github.com/repos/Timu-code/hahoe/releases?per_page=20',
  [string] $Dir = (Join-Path $env:LOCALAPPDATA 'Programs\Hahoe'),
  [string] $Data = (Join-Path $env:LOCALAPPDATA 'io.github.timu-code.hahoe'),
  [string] $Menu = [Environment]::GetFolderPath('Programs'),
  [string] $Keys = 'HKCU:\Software\Microsoft\Windows\CurrentVersion'
)

# Whatever the session of the user is set to
Set-StrictMode -Off
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$File = 'Hahoe-windows-x64.exe'
$Exe = Join-Path $Dir 'Hahoe.exe'
# The installer's own files, in a folder of their own: nothing the user may have put beside the program is touched
$Own = Join-Path $Dir 'setup'
$Script = Join-Path $Own 'menu.ps1'
$New = Join-Path $Own 'new.exe'
$Old = Join-Path $Own 'old.exe'
$Link = Join-Path $Menu 'Hahoe.lnk'
$AppKey = Join-Path $Keys 'Uninstall\Hahoe'
$RunKey = Join-Path $Keys 'Run'
# The text of this block: a copy stays beside the program, so it can be removed without a connection
$Me = $MyInvocation.MyCommand.ScriptBlock.ToString()

# --- Words -----------------------------------------------------------------------------------------------------

# Korean on a Korean Windows, English on any other, as on the screens. The program says which it is in.
$English = if ($Language) { $Language -eq 'en' } else { $PSUICulture -notlike 'ko*' }

# The English of each text, by the Korean where it is said. No apostrophes: PowerShell takes the curly ones for quotes too.
$InEnglish = @{
  # The state of a step, in four cells each
  '진행' = ' .. '
  '완료' = 'done'
  '실패' = 'fail'
  '대기' = 'wait'
  # The head, and what Hahoe does on the way
  '이름은 여기 두고, 자리표시자만 보내세요' = 'Names stay here, placeholders go to the AI'
  '{0} 고객님, 전화 {1}, 받는 곳 {2}' = '{0}, phone {1}, ship to {2}'
  # Choosing
  '무엇을 할까요?' = 'What would you like to do?'
  '번호' = 'Number'
  '위/아래 고르기' = 'Up/Down to choose'
  'Enter 확인' = 'Enter to confirm'
  'Esc/Q 그만두기' = 'Esc/Q to cancel'
  # Downloading
  '알 수 없음' = 'unknown'
  '받은 파일이 알려진 크기보다 큽니다. 설치하지 않았습니다.' = 'The downloaded file is larger than it should be. Nothing was installed.'
  '{0}초 남음' = '{0} s left'
  '받는 중에 연결이 끊겼습니다. 설치하지 않았습니다. 인터넷 연결을 확인하고 다시 해 주세요.' = 'The connection was lost during the download. Nothing was installed. Check your internet connection and try again.'
  # Ending the program that runs
  'Hahoe 끝내기' = 'Quit Hahoe'
  '작업 표시줄 오른쪽 Hahoe 아이콘을 오른쪽 클릭하고 끝내기를 눌러 주세요.' = 'Right-click the Hahoe icon at the right end of the taskbar and choose Quit.'
  'Hahoe가 아직 켜져 있습니다. 끝낸 뒤 다시 해 주세요.' = 'Hahoe is still running. Quit it and try again.'
  'Hahoe가 켜져 있습니다' = 'Hahoe is running'
  '끝내면 지금 대응표가 사라져, 이미 받은 AI 답변을 되돌릴 수 없습니다.' = 'Quitting clears the mapping, and AI answers you already have cannot be restored.'
  '끝내고 설치하기' = 'Quit and install'
  '그만두기' = 'Cancel'
  '되돌릴 답변이 남아 있을 때' = 'If you still have AI answers to restore'
  '끝내도 될까요?' = 'Quit Hahoe?'
  # Installing
  '아직 받을 수 있는 윈도우 프로그램이 없습니다. https://github.com/Timu-code/hahoe/releases 에서 소식을 볼 수 있습니다.' = 'There is no Windows program to download yet. For news, see https://github.com/Timu-code/hahoe/releases'
  'Hahoe {0} 설치' = 'Install Hahoe {0}'
  '이 PC 확인' = 'Check this PC'
  '64비트 윈도우에서만 쓸 수 있습니다.' = 'Hahoe needs 64-bit Windows.'
  '윈도우 10 1809 이상이 필요합니다.' = 'Hahoe needs Windows 10, version 1809 or later.'
  'Microsoft Edge WebView2 런타임이 필요합니다. https://developer.microsoft.com/microsoft-edge/webview2 에서 설치한 뒤 다시 해 주세요.' = 'Hahoe needs the Microsoft Edge WebView2 Runtime. Install it from https://developer.microsoft.com/microsoft-edge/webview2 and try again.'
  '윈도우와 WebView2 준비됨' = 'Windows and WebView2 are ready'
  'Hahoe {0} 받기' = 'Download Hahoe {0}'
  'Hahoe {0} 받는 중 ({1})' = 'Downloading Hahoe {0} ({1})'
  '받은 파일 확인' = 'Check the download'
  '받은 파일이 GitHub에 올린 것과 다릅니다. 설치하지 않았습니다. 잠시 뒤 다시 해 주세요.' = 'The downloaded file is not the same as the one on GitHub. Nothing was installed. Try again in a moment.'
  '윈도우나 백신이 실행을 막았습니다. 설치하지 않았습니다. 회사나 학교 PC라면 관리자에게 문의하세요. 설치 없이 쓰려면 https://timu-code.github.io/hahoe/ 를 여세요. ({0})' = 'Windows or your antivirus did not let the program run. Nothing was installed. On a work or school PC, ask your administrator. To use Hahoe without installing it, open https://timu-code.github.io/hahoe/ ({0})'
  '받은 프로그램이 이 PC에서 켜지지 않습니다. 설치하지 않았습니다.' = 'The downloaded program does not start on this PC. Nothing was installed.'
  'SHA-256 {0}… 일치' = 'SHA-256 {0}… matches'
  '바꾼 것이 없습니다.' = 'Nothing was changed.'
  '설치' = 'Install'
  'AI에게 보내는 글의 개인정보 가리기' = 'Masks personal data in what you send to an AI'
  # What came of it
  '{0} 에서 {1} 로 바꿨습니다.' = 'Updated {0} to {1}'
  '{0} 설치를 마쳤습니다.' = '{0} is installed.'
  '단축키와 설정은 쓰던 그대로입니다.' = 'Your keyboard shortcuts and settings are as they were.'
  '가려서 붙여넣기' = 'Masked paste'
  '글을 복사하고 AI 입력란에서' = 'In the AI message box, after copying'
  '되돌려 복사' = 'Restored copy'
  'AI 답변을 복사한 뒤 어디서나' = 'Anywhere, after copying the AI answer'
  '지금 열기' = 'Open now'
  '열고, 윈도우를 켤 때도 함께 켜기' = 'Open now, and start with Windows'
  '창 없이 작업 표시줄 오른쪽에서 기다립니다' = 'Only an icon at the right end of the taskbar'
  '나중에' = 'Later'
  '시작 메뉴에서 Hahoe' = 'Hahoe is in the Start menu'
  '지금 열어 볼까요?' = 'Open Hahoe now?'
  # Removing
  '설치된 Hahoe가 없습니다.' = 'Hahoe is not installed.'
  'Hahoe가 켜져 있습니다. 지우면 지금 대응표도 사라져, 이미 받은 AI 답변을 되돌릴 수 없습니다.' = 'Hahoe is running. Removing it clears the mapping, and AI answers you already have cannot be restored.'
  '모두 지우기' = 'Remove everything'
  '설정과 항상 가릴 말까지' = 'Also your settings and the words to always mask'
  '설정은 남기고 지우기' = 'Remove, but keep the settings'
  '다시 설치하면 그대로 씁니다' = 'They are used again when you reinstall'
  '무엇을 지울까요?' = 'What do you want to remove?'
  'Hahoe 삭제' = 'Remove Hahoe'
  '프로그램 지우기' = 'Remove the program'
  '설정 지우기' = 'Remove the settings'
  '앱 목록에서 빼기' = 'Remove from the app list'
  '남겨 두었습니다' = 'Kept'
  'Hahoe를 지웠습니다. 다시 쓰려면 같은 명령을 실행하면 됩니다.' = 'Hahoe was removed. To use it again, run the same command.'
  # What went wrong
  'GitHub이 이 네트워크를 잠시 막았습니다. 한 시간 안에 풀립니다.' = 'GitHub has blocked this network for a short while. The block ends within an hour.'
  '이 네트워크에서 GitHub 접속이 막혀 있습니다. 네트워크 관리자에게 문의하세요.' = 'GitHub is blocked on this network. Ask your network administrator.'
  '프록시가 로그인을 요구합니다. 네트워크 관리자에게 문의하세요.' = 'The proxy asks you to sign in. Ask your network administrator.'
  '인터넷 연결을 확인해 주세요.' = 'Check your internet connection.'
  'GitHub에 연결하지 못했습니다. {0}' = 'Could not connect to GitHub. {0}'
  '끝까지 하지 못했습니다. 다시 해도 같으면 아래 내용을 알려 주세요.' = 'This could not be finished. If it fails again, please report the lines below.'
  # The menu
  '다른 창에서 Hahoe를 설치하거나 지우는 중입니다.' = 'Hahoe is being installed or removed in another window.'
  'Hahoe 설치' = 'Hahoe setup'
  '아무 키나 누르면 닫힙니다' = 'Press any key to close'
  '최신 판 확인' = 'Find the latest version'
  '다시 확인하지 못했습니다. {0}' = 'Could not check again. {0}'
  '다시 확인했습니다. 아직 새 소식이 없습니다.' = 'Checked again. There is still nothing new.'
  'Hahoe가 설치되어 있습니다 ({0}). 새 판은 {1}' = 'Hahoe is installed ({0}). The new version is {1}'
  'Hahoe가 설치되어 있습니다 ({0}). 최신 판입니다' = 'Hahoe is installed ({0}). It is the latest version'
  'Hahoe가 설치되어 있습니다 ({0})' = 'Hahoe is installed ({0})'
  'Hahoe가 아직 설치되어 있지 않습니다 (최신 판 {0})' = 'Hahoe is not installed yet (latest version {0})'
  'Hahoe가 아직 설치되어 있지 않습니다' = 'Hahoe is not installed yet'
  '최신 판은 확인하지 못했습니다. {0}' = 'Could not check for the latest version. {0}'
  '윈도우 프로그램은 아직 나오지 않았습니다.' = 'The Windows program is not out yet.'
  '관리자 권한 없이 내 계정에만' = 'For your account only, without admin rights'
  '업데이트' = 'Update'
  '지금 {0}, 새 판 {1}' = 'From {0} to {1}'
  '열기' = 'Open'
  '프로그램 창을 엽니다' = 'Opens the Hahoe window'
  '다시 설치' = 'Reinstall'
  '프로그램이 켜지지 않을 때' = 'If the program does not start'
  '윈도우를 켤 때 함께 켜지 않기' = 'Do not start with Windows'
  '윈도우를 켤 때 함께 켜기' = 'Start with Windows'
  '필요할 때 직접 엽니다' = 'You open it when you need it'
  '바뀐 것 보기' = 'See what is new'
  '브라우저에서 릴리스 노트' = 'Release notes, in your browser'
  '다시 확인' = 'Check again'
  '최신 판을 다시 찾습니다' = 'Looks for the latest version again'
  '소식 보기' = 'See the releases'
  '브라우저에서 GitHub 릴리스' = 'GitHub releases, in your browser'
  '남은 것 지우기' = 'Remove what is left'
  '삭제' = 'Remove'
  '프로그램만, 또는 설정까지' = 'Only the program, or its settings too'
  '나가기' = 'Close this menu'
  'Hahoe를 열었습니다.' = 'Hahoe is open.'
  '이제 윈도우를 켤 때 함께 켜지지 않습니다.' = 'Hahoe no longer starts with Windows.'
  '이제 윈도우를 켤 때 함께 켜집니다.' = 'Hahoe now starts with Windows.'
  '브라우저에서 릴리스 노트를 열었습니다.' = 'The release notes are open in your browser.'
  '브라우저에서 GitHub 릴리스를 열었습니다.' = 'The GitHub page with the releases is open in your browser.'
}
# A text in the language of the user, with what goes into its {0}, {1}
function Text([string] $Text) {
  $say = if ($English) { $InEnglish[$Text] } else { $Text }
  if ($args.Count) { $say -f $args } else { $say }
}

# --- Looks -----------------------------------------------------------------------------------------------------

$Esc = [string][char]27
$Colour = $Host.UI.SupportsVirtualTerminal -and -not [Console]::IsOutputRedirected
# Drawing over what is there needs room: a line that wraps or scrolls away would be left behind
$Moves = $Colour -and $(try { $s = $Host.UI.RawUI.WindowSize; $s.Width -ge 60 -and $s.Height -ge 20 } catch { $false })
$KeysWork = $true
try { $KeysWork = -not [Console]::IsInputRedirected -and $Host.Name -eq 'ConsoleHost' } catch { $KeysWork = $false }

# The colours of the program: sky for what goes to the AI, butter for what stays on the PC
$Ink = @{
  text = '38;2;42;49;88'; sky = '48;2;225;230;250'; butter = '48;2;246;223;167'; brown = '38;2;74;53;8'
  amber = '48;2;217;171;85'; indigo = '48;2;79;93;159'; white = '38;2;255;255;255'; onIndigo = '38;2;240;203;124'
  full = '48;2;79;93;159'; empty = '48;2;130;139;178'; dim = '90'; bold = '1'
  # Words and signs on the terminal's own background, taken for a dark one
  accent = '38;2;226;178;86'; blue = '38;2;150;163;228'; good = '38;2;98;184;141'; bad = '38;2;236;112;102'
  # The large letters: each colour, and a brighter one for the rows in the middle
  letter = '48;2;124;138;208'; letterBright = '48;2;169;181;238'; amberBright = '48;2;240;203;124'; indigoBright = '48;2;101;117;192'
}

# Who asks for no colour gets the same screen in the two colours the terminal has: turned round or underlined.
# Not bold or faint, which come out as greys that are hard to read.
$Mono = [bool]$env:NO_COLOR
if ($Mono) {
  foreach ($k in 'text', 'brown', 'white', 'onIndigo', 'accent', 'blue', 'good', 'bad', 'bold', 'dim') { $Ink[$k] = '' }
  foreach ($k in 'sky', 'amber', 'amberBright', 'indigo', 'indigoBright', 'letter', 'letterBright', 'full') { $Ink[$k] = '7' }
  $Ink.butter = '4'; $Ink.empty = '4'
}

function Clear-Keys { while ([Console]::KeyAvailable) { $null = [Console]::ReadKey($true) } }

# The background: 'light', 'dark', or nothing when it cannot be told. The old console has it as a setting. Windows Terminal
# has to be asked; the second question is one that every terminal answers, so its answer ends the wait and none of this is
# left to be taken for a key.
function Get-Back {
  if (-not ($Moves -and $KeysWork)) { return }
  if ("$($Host.UI.RawUI.BackgroundColor)" -in 'White', 'Gray', 'Yellow', 'Cyan') { return 'light' }
  Clear-Keys
  Write-Host "$Esc]11;?$([char]7)$Esc[c" -NoNewline
  $said = ''; $clock = [Diagnostics.Stopwatch]::StartNew()
  while ($clock.ElapsedMilliseconds -lt 1000 -and $said -notmatch '\[\?[\d;]*c') {
    if ([Console]::KeyAvailable) { $said += [Console]::ReadKey($true).KeyChar } else { Start-Sleep -Milliseconds 5 }
  }
  if ($said -notmatch 'rgb:([0-9a-f]{2})[0-9a-f]*/([0-9a-f]{2})[0-9a-f]*/([0-9a-f]{2})') { return }
  $r, $g, $b = $Matches[1, 2, 3] | ForEach-Object { [Convert]::ToInt32($_, 16) }
  if (0.3 * $r + 0.59 * $g + 0.11 * $b -gt 128) { 'light' } else { 'dark' }
}
switch ($(if (-not $Mono) { Get-Back })) {
  # Bold alone turns black into grey on a light console
  'light' { $Ink.empty = '48;2;205;210;228'; $Ink.accent = '38;2;138;92;0'; $Ink.blue = '38;2;79;93;159'; $Ink.good = '38;2;31;116;74'; $Ink.bad = '38;2;176;46;38'; $Ink.dim = '38;2;98;102;120'; $Ink.bold = '1;38;2;24;28;56' }
  'dark' { $Ink.full = '48;2;150;163;228'; $Ink.empty = '48;2;62;68;94'; $Ink.dim = '38;2;158;163;180'; $Ink.bold = '1;38;2;255;255;255' }
}

# Later ones win: bold brings a colour of its own, so it goes before the colour of the text
function Paint([string] $Text, [string[]] $With) {
  if (-not $Colour) { return $Text }
  $how = ($With | ForEach-Object { $Ink[$_] } | Where-Object { $_ }) -join ';'
  if ($how) { "$Esc[${how}m$Text$Esc[0m" } else { $Text }
}

function Say([string] $Text = '') { Write-Host $Text }

# Korean letters take two cells of a terminal
function Get-Width([string] $Text) {
  $n = 0
  foreach ($c in $Text.ToCharArray()) { if ([int]$c -ge 0x1100) { $n += 2 } else { $n++ } }
  $n
}
function Fit([string] $Text, [int] $Width) { $Text + ' ' * [Math]::Max(0, $Width - (Get-Width $Text)) }

function Chip([string] $Word) {
  Paint "[$(Text $Word)]" $(switch ($Word) { '완료' { 'good' } '실패' { 'bad' } '진행' { 'blue' } default { 'accent' } })
}

function Up([int] $Lines) { if ($Moves -and $Lines -gt 0) { Write-Host "$Esc[${Lines}A" -NoNewline } }
function Line([string] $Text) { if ($Moves) { Write-Host "`r$Text$Esc[K" } else { Write-Host $Text } }

# The mark is two brackets that close into a speech bubble; here they hold the name. Drawn with coloured spaces, which
# every console font has. No letters made of slashes: a Korean console shows a backslash as a won sign.
$ArtLeft = '###', '## ', '## ', '## ', '## ', '## ', '###', ' # '
$ArtRight = '###', ' ##', ' ##', ' ##', ' ##', ' ##', '###', '   '
$Letters = @{
  H = '## ##', '## ##', '#####', '## ##', '## ##'
  A = ' ### ', '## ##', '#####', '## ##', '## ##'
  O = ' ### ', '## ##', '## ##', '## ##', ' ### '
  E = '#####', '##   ', '#### ', '##   ', '#####'
}
$ArtName = 'HAHOE'
$Slogan = Text '이름은 여기 두고, 자리표시자만 보내세요'

# A pixel is two cells wide
function Pixels([string] $Row, [string] $With) {
  $out = ''
  foreach ($m in [regex]::Matches($Row, '#+| +')) {
    $wide = $m.Value * 2
    if ($Colour -and $wide[0] -eq '#') { $out += Paint (' ' * $wide.Length) $With } else { $out += $wide }
  }
  $out
}

# A line that wraps would take two rows, and what is drawn over it would leave the second one behind
function Get-Columns { try { $Host.UI.RawUI.WindowSize.Width } catch { 80 } }

function Show-Mark([int] $Many) {
  for ($i = 0; $i -lt $ArtLeft.Count; $i++) {
    $bright = if ($i -ge 2 -and $i -le 4) { 'Bright' } else { '' }
    $row = '  ' + (Pixels $ArtLeft[$i] "amber$bright")
    foreach ($c in $ArtName.Substring(0, $Many).ToCharArray()) {
      $row += '  ' + $(if ($i -ge 1 -and $i -le 5) { Pixels $Letters["$c"][$i - 1] "letter$bright" } else { ' ' * 10 })
    }
    Line ($row + '  ' + (Pixels $ArtRight[$i] "indigo$bright"))
  }
}

# A terminal is often 80 by 24. The name takes 78 cells, and up to 28 rows the empty lines go so that the menu fits below it.
function Test-Low([int] $Rows = 28) { $Moves -and $Host.UI.RawUI.WindowSize.Height -lt $Rows }

function Show-Head {
  if (-not (Test-Low)) { Say }
  if ((Get-Columns) -lt 78 -or (Test-Low 24)) { Say ('  ' + (Paint '[하회] Hahoe' bold, accent)); Say ('  ' + (Paint $Slogan dim)); Say; return }
  # The first time the brackets open and let the name out, letter by letter
  if ($Moves -and -not $Page.Seen) { for ($n = 0; $n -lt $ArtName.Length; $n++) { Show-Mark $n; Start-Sleep -Milliseconds 55; Up $ArtLeft.Count } }
  Show-Mark $ArtName.Length
  # Under the middle of the letters, beside the tail of the bubble
  Up 1
  $words = "Hahoe : $Slogan"
  if ($Moves) { Write-Host "$Esc[$([int](39 - (Get-Width $words) / 2))C$(Paint $words accent)" } else { Say (' ' * 20 + $words) }
  Say
}

# The installer has a screen of its own, drawn anew at each turn, so nothing piles up. The user's screen comes back at the
# end, with what is noted here below their command. Without a terminal to draw on, everything is just said in order.
$Page = @{ Seen = $false; Open = $false; Note = @() }

function Show-Page {
  if ($Page.Seen -and -not $Moves) { return }
  if ($Moves) {
    if (-not $Page.Open) { Write-Host "$Esc[?1049h" -NoNewline; $Page.Open = $true }
    Write-Host "$Esc[H$Esc[2J" -NoNewline
  }
  Show-Head
  $Page.Seen = $true
}
function Show-Job([string] $Title) {
  Show-Page
  if ($Moves) { Say ('  ' + (Paint $Title bold)); Say }
}

# What came of a job: above the next question, or on the user's own screen when it was the last one
function Tell([string[]] $Lines) {
  if ($Moves) { $Page.Note = $Lines } else { Say; $Lines | ForEach-Object { Say "  $_" }; Say }
}
# Between words, not inside one
function Wrap([string] $Text) {
  $row = ''
  foreach ($word in $Text -split ' ') {
    if ($row -and -not $Text.Contains($Esc) -and (Get-Width "$row $word") + 4 -gt (Get-Columns)) { $row; $row = $word } else { $row = if ($row) { "$row $word" } else { $word } }
  }
  $row
}
function Show-Note { if ($Page.Note) { $Page.Note | Where-Object { $_ -or -not ($Page.Open -and (Test-Low)) } | ForEach-Object { Wrap $_ } | ForEach-Object { Say "  $_" }; Say } }

function Close-Page {
  if (-not $Page.Open) { return }
  Write-Host "$Esc[0m$Esc[?1049l" -NoNewline
  $Page.Open = $false
  if ($Page.Note) { Say; Show-Note }
}

# --- Choosing --------------------------------------------------------------------------------------------------

# Arrows, a number or Enter. Gives the place of the choice, or -1 for Esc. Without a keyboard to read, asks for a number.
function Choose([object[]] $Items, [int] $At = 0, [string] $Ask = (Text '무엇을 할까요?')) {
  Say ('  ' + (Paint $Ask bold))
  Say
  if (-not ($KeysWork -and $Moves)) {
    for ($i = 0; $i -lt $Items.Count; $i++) { Say "   [$($i + 1)] $($Items[$i].Name)  $($Items[$i].Hint)" }
    $n = 0
    if ([int]::TryParse((Read-Host "   $(Text '번호')"), [ref] $n) -and $n -ge 1 -and $n -le $Items.Count) { return $n - 1 }
    return -1
  }
  # An answer of the terminal that came late would be taken for a number
  Clear-Keys
  # When the rest of the window is too low only the choice in hand is explained, or the name would scroll away
  $ui = $Host.UI.RawUI
  $room = $ui.WindowSize.Height - ($ui.CursorPosition.Y - $ui.WindowPosition.Y)
  $all = $room -gt 3 + $Items.Count + @($Items | Where-Object { $_.Hint }).Count
  while ($true) {
    $lines = 3
    for ($i = 0; $i -lt $Items.Count; $i++) {
      $name = $Items[$i].Name
      Line $(if ($i -eq $At) { '  ' + (Paint '> [O] ' bold, accent) + (Paint $name bold) } else { '    ' + (Paint '[ ] ' dim) + $name })
      $lines++
      if ($Items[$i].Hint -and ($all -or $i -eq $At)) { Line ('          ' + (Paint $Items[$i].Hint dim)); $lines++ }
    }
    Line
    Line ('  ' + (Paint ('_' * 52) dim))
    $bar = Paint ' | ' accent
    Line ('    ' + (Paint (Text '위/아래 고르기') dim) + $bar + (Paint (Text 'Enter 확인') dim) + $bar + (Paint (Text 'Esc/Q 그만두기') dim))
    Write-Host "$Esc[J" -NoNewline
    $key = [Console]::ReadKey($true)
    Up $lines
    $pick = [int]$key.KeyChar - [int][char]'1'
    $out = $key.Key -in 'Escape', 'Q'
    if ($key.Key -eq 'UpArrow') { $At = ($At + $Items.Count - 1) % $Items.Count }
    elseif ($key.Key -eq 'DownArrow') { $At = ($At + 1) % $Items.Count }
    elseif ($out -or $key.Key -eq 'Enter' -or ($pick -ge 0 -and $pick -lt $Items.Count)) {
      if ($out) { $At = -1 } elseif ($key.Key -ne 'Enter') { $At = $pick }
      return $At
    }
  }
}

function New-Choice([string] $Name, [string] $Hint = '', [string] $Does = '') { [pscustomobject]@{ Name = $Name; Hint = $Hint; Does = $Does } }

# --- Steps and progress ----------------------------------------------------------------------------------------

$Now = @{ Name = ''; Lines = 0 }

function Begin([string] $Step) {
  $Now.Name = $Step; $Now.Lines = 0
  if ($Moves) { Line "  $(Chip '진행') $Step"; $Now.Lines = 1 }
}

function Done([string] $Detail = '', [string] $How = '완료') {
  if (-not $Now.Name) { return }
  Up $Now.Lines
  if ($Moves) { Write-Host "$Esc[J" -NoNewline }
  if ($Colour -and (Get-Width $Detail) + 38 -ge (Get-Columns)) { $Detail = '' }
  Line ("  $(Chip $How) " + (Fit $Now.Name 26) + ' ' + (Paint $Detail dim))
  $Now.Name = ''; $Now.Lines = 0
}

# What Hahoe does, on the way: each value turns into its placeholder, or back when the program is removed
$Values = if ($English) { @('Emily Carter', '[NAME1]'), @('212-555-0147', '[PHONE1]'), @('214 Maple Street, Springfield', '[ADDRESS1]') }
else { @('김철수', '[이름1]'), @('010-1234-5678', '[전화1]'), @('서울 마포구 독막로 999', '[주소1]') }
function Get-Sentence([int] $Masked) {
  $v = for ($i = 0; $i -lt 3; $i++) { if ($i -lt $Masked) { Paint " $($Values[$i][1]) " sky, bold, text } else { Paint " $($Values[$i][0]) " butter, brown } }
  Text '{0} 고객님, 전화 {1}, 받는 곳 {2}' $v[0] $v[1] $v[2]
}

function Show-Progress([double] $Part, [string] $Detail, [int] $Masked) {
  if (-not $Moves) { return }
  $columns = Get-Columns
  # Shorter where that leaves room for the size and the speed beside it
  $wide = [Math]::Max(10, [Math]::Min(40, $columns - $(if ($columns -ge 76) { 56 } else { 12 })))
  $cells = [int][Math]::Round($wide * $Part)
  if ((Get-Width $Detail) + $wide + 12 -ge $columns) { $Detail = '' }
  Up $Now.Lines
  Line "  $(Chip '진행') $($Now.Name)"
  Line
  Line ('  ' + (Paint (' ' * $cells) full) + (Paint (' ' * ($wide - $cells)) empty) + ('{0,5:P0}  ' -f $Part).Replace(' %', '%') + (Paint $Detail dim))
  Line
  Line $(if ($columns -ge 80) { '  ' + (Get-Sentence $Masked) })
  $Now.Lines = 5
  # The icon on the taskbar fills too
  if ($env:WT_SESSION) { Write-Host "$Esc]9;4;1;$([int]($Part * 100))$([char]7)" -NoNewline }
}
function Clear-Taskbar { if ($Colour -and $env:WT_SESSION) { Write-Host "$Esc]9;4;0;0$([char]7)" -NoNewline } }

function Get-Size([double] $Bytes) { '{0:N1} MB' -f ($Bytes / 1MB) }

# --- What is there ---------------------------------------------------------------------------------------------

function Get-Value([string] $Key, [string] $Name) { (Get-ItemProperty -LiteralPath $Key -Name $Name -ErrorAction SilentlyContinue).$Name }

function Get-Installed {
  if (-not (Test-Path -LiteralPath $Exe)) { return $null }
  # The program itself first: an installation that was cut off may have left the version of the one before in the registry
  $v = (Get-Item -LiteralPath $Exe).VersionInfo.ProductVersion
  if (-not $v) { $v = Get-Value $AppKey 'DisplayVersion' }
  if ($v) { "$v" } else { Text '알 수 없음' }
}

function Get-Running { @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Exe }) }

$Approved = Join-Path $Keys 'Explorer\StartupApproved\Run'
function Test-Starts {
  # Turned off in the Task Manager, the value stays and an odd first byte is noted elsewhere
  $noted = Get-Value $Approved 'Hahoe'
  [bool](Get-Value $RunKey 'Hahoe') -and -not ($noted -and ($noted[0] -band 1))
}
function Set-Starts([bool] $On) {
  Remove-ItemProperty -LiteralPath $Approved -Name 'Hahoe' -ErrorAction SilentlyContinue
  if ($On) {
    if (-not (Test-Path -LiteralPath $RunKey)) { New-Item -Path $RunKey -Force | Out-Null }
    Set-ItemProperty -LiteralPath $RunKey -Name 'Hahoe' -Value "`"$Exe`" --hidden"
  } else { Remove-ItemProperty -LiteralPath $RunKey -Name 'Hahoe' -ErrorAction SilentlyContinue }
}

# The newest release that has the program. GitHub gives the SHA-256 of each file.
function Get-Release {
  $list = Invoke-RestMethod -Uri $From -UseBasicParsing -TimeoutSec 20
  foreach ($r in $list) {
    if ($r.draft -or $r.prerelease) { continue }
    $a = $r.assets | Where-Object { $_.name -eq $File -and $_.digest -match '^sha256:[0-9a-f]{64}$' } | Select-Object -First 1
    if ($a) { return [pscustomobject]@{ Version = "$($r.tag_name)".TrimStart('v'); Url = $a.browser_download_url; Size = [long]$a.size; Hash = $a.digest.Substring(7); Page = $r.html_url } }
  }
}

function Test-Newer([string] $New, [string] $Old) {
  $n = $null; $o = $null
  if (-not [version]::TryParse($New, [ref] $n) -or -not [version]::TryParse($Old, [ref] $o)) { return $New -ne $Old }
  $n -gt $o
}

function Test-WebView {
  $id = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
  foreach ($k in 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients', 'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients', 'HKCU:\Software\Microsoft\EdgeUpdate\Clients') {
    $v = Get-Value (Join-Path $k $id) 'pv'
    if ($v -and $v -ne '0.0.0.0') { return $true }
  }
  $false
}

# --- The jobs --------------------------------------------------------------------------------------------------

# Said to the user as it is. Anything else that goes wrong is shown with a word on what to do.
function Stop-Here([string] $Why) { throw [InvalidOperationException]::new($Why) }

function Receive-File([string] $Url, [string] $To, [long] $Size) {
  $request = [Net.WebRequest]::Create($Url)
  # A company proxy may ask who the user is
  if ($request.Proxy) { $request.Proxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials }
  $request.UserAgent = 'Hahoe-setup'; $request.Timeout = 20000; $request.ReadWriteTimeout = 20000
  $answer = $request.GetResponse()
  $in = $answer.GetResponseStream(); $out = [IO.File]::Create($To)
  try {
    $piece = New-Object byte[] 131072
    $got = 0L; $clock = [Diagnostics.Stopwatch]::StartNew(); $drawn = -1000
    while ($true) {
      try { $n = $in.Read($piece, 0, $piece.Length) } catch { break }
      if ($n -le 0) { break }
      $out.Write($piece, 0, $n); $got += $n
      if ($got -gt $Size) { Stop-Here (Text '받은 파일이 알려진 크기보다 큽니다. 설치하지 않았습니다.') }
      if ($clock.ElapsedMilliseconds - $drawn -ge 80 -or $got -eq $Size) {
        $drawn = $clock.ElapsedMilliseconds; $part = $got / $Size
        $speed = $got / [Math]::Max(0.05, $clock.Elapsed.TotalSeconds)
        $left = [Math]::Ceiling(($Size - $got) / $speed)
        Show-Progress $part "$(Get-Size $got) / $(Get-Size $Size)  $(Get-Size $speed)/s$(if ($left -ge 1) { "  $(Text '{0}초 남음' $left)" })" ([int][Math]::Floor($part * 3.4))
      }
    }
  } finally { $out.Close(); $in.Close(); $answer.Close(); Clear-Taskbar }
  # A connection that is lost is an error or looks like the end of the file
  if ($got -lt $Size) { Stop-Here (Text '받는 중에 연결이 끊겼습니다. 설치하지 않았습니다. 인터넷 연결을 확인하고 다시 해 주세요.') }
}

# Ends the program as its own tray menu does. Never by force: the user is asked to.
function Stop-Program {
  if (-not (Get-Running)) { return }
  Begin (Text 'Hahoe 끝내기')
  Start-Process -FilePath $Exe -ArgumentList '--quit'
  for ($i = 0; $i -lt 300; $i++) {
    if (-not (Get-Running)) { Done; return }
    if ($i -eq 50) { Done (Text '작업 표시줄 오른쪽 Hahoe 아이콘을 오른쪽 클릭하고 끝내기를 눌러 주세요.') '대기'; Begin (Text 'Hahoe 끝내기') }
    Start-Sleep -Milliseconds 200
  }
  Stop-Here (Text 'Hahoe가 아직 켜져 있습니다. 끝낸 뒤 다시 해 주세요.')
}

# A running program holds the mapping in memory only
function Confirm-Stop([string] $Title) {
  if (-not (Get-Running) -or $Yes) { return $true }
  Show-Page
  Say ('  ' + (Paint (Text 'Hahoe가 켜져 있습니다') accent))
  Wrap (Text '끝내면 지금 대응표가 사라져, 이미 받은 AI 답변을 되돌릴 수 없습니다.') | ForEach-Object { Say "  $_" }
  Say
  $go = (Choose @((New-Choice (Text '끝내고 설치하기')), (New-Choice (Text '그만두기') (Text '되돌릴 답변이 남아 있을 때'))) 1 (Text '끝내도 될까요?')) -eq 0
  if ($go) { Show-Job $Title }
  $go
}

# Windows PowerShell has no Get-FileHash when something in PowerShell 7 started it: it finds the modules of 7 first
function Get-Hash([string] $Path) {
  $stream = [IO.File]::OpenRead($Path)
  try { [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($stream)) -replace '-' } finally { $stream.Dispose() }
}

function Remove-File([string] $Path) { if (Test-Path -LiteralPath $Path -PathType Leaf) { Remove-Item -LiteralPath $Path -Force } }
function Remove-Empty([string] $Folder) {
  if ((Test-Path -LiteralPath $Folder -PathType Container) -and -not @(Get-ChildItem -LiteralPath $Folder -Force).Count) { Remove-Item -LiteralPath $Folder -Force }
}

# Puts the program back that an update set aside, after a failure, Ctrl+C, or at the next start when the PC went off
function Restore-Old {
  if (-not (Test-Path -LiteralPath $Old -PathType Leaf)) { return }
  Remove-File $Exe
  Move-Item -LiteralPath $Old -Destination $Exe
}

function Install([object] $Release) {
  if (-not $Release) { Stop-Here (Text '아직 받을 수 있는 윈도우 프로그램이 없습니다. https://github.com/Timu-code/hahoe/releases 에서 소식을 볼 수 있습니다.') }
  $before = Get-Installed
  $title = Text 'Hahoe {0} 설치' $Release.Version
  # What a first installation that fails must not leave behind: it would look installed
  $added = @(@($Exe, $Script, $Link) | Where-Object { -not (Test-Path -LiteralPath $_) })
  $listed = Test-Path -LiteralPath $AppKey
  $stays = $false
  Show-Job $title

  Begin (Text '이 PC 확인')
  if (-not [Environment]::Is64BitOperatingSystem) { Stop-Here (Text '64비트 윈도우에서만 쓸 수 있습니다.') }
  if ([Environment]::OSVersion.Version.Build -lt 17763) { Stop-Here (Text '윈도우 10 1809 이상이 필요합니다.') }
  if (-not (Test-WebView)) { Stop-Here (Text 'Microsoft Edge WebView2 런타임이 필요합니다. https://developer.microsoft.com/microsoft-edge/webview2 에서 설치한 뒤 다시 해 주세요.') }
  Done (Text '윈도우와 WebView2 준비됨')

  if (-not (Test-Path -LiteralPath $Own)) { New-Item -ItemType Directory -Path $Own -Force | Out-Null }
  try {
    Begin (Text 'Hahoe {0} 받기' $Release.Version)
    if (-not $Moves) { Say "  $(Text 'Hahoe {0} 받는 중 ({1})' $Release.Version (Get-Size $Release.Size))" }
    Receive-File $Release.Url $New $Release.Size
    Done (Get-Size $Release.Size)

    Begin (Text '받은 파일 확인')
    if ((Get-Hash $New) -ne $Release.Hash) { Stop-Here (Text '받은 파일이 GitHub에 올린 것과 다릅니다. 설치하지 않았습니다. 잠시 뒤 다시 해 주세요.') }
    # No signature yet: Smart App Control, an antivirus or a rule of a company may refuse it
    try { $try = Start-Process -FilePath $New -ArgumentList '--check' -PassThru -Wait -ErrorAction Stop }
    catch { Stop-Here (Text '윈도우나 백신이 실행을 막았습니다. 설치하지 않았습니다. 회사나 학교 PC라면 관리자에게 문의하세요. 설치 없이 쓰려면 https://timu-code.github.io/hahoe/ 를 여세요. ({0})' $_.Exception.Message) }
    if ($try.ExitCode -ne 0) { Stop-Here (Text '받은 프로그램이 이 PC에서 켜지지 않습니다. 설치하지 않았습니다.') }
    # Written now, while a full disk still changes nothing
    [IO.File]::WriteAllText("$Script.new", $Me, (New-Object Text.UTF8Encoding $true))
    Done (Text 'SHA-256 {0}… 일치' $Release.Hash.Substring(0, 12))

    # Only now, with a good file at hand
    if (-not (Confirm-Stop $title)) { Tell (Text '바꾼 것이 없습니다.'); return $false }
    Stop-Program

    Begin (Text '설치')
    if (Test-Path -LiteralPath $Exe) { Move-Item -LiteralPath $Exe -Destination $Old }
    Move-Item -LiteralPath $New -Destination $Exe
    Move-Item -LiteralPath "$Script.new" -Destination $Script -Force
    # Not CreateShortcut of WScript.Shell: it knows only the letters in the code page of the PC, and the name of a user may
    # hold others. This one opens a link that is there, so a new one begins as an empty file.
    if (-not (Test-Path -LiteralPath $Link)) { [IO.File]::Create($Link).Close() }
    $made = (New-Object -ComObject Shell.Application).NameSpace($Menu).ParseName('Hahoe.lnk').GetLink
    $made.Path = $Exe; $made.WorkingDirectory = $Dir; $made.Description = Text 'AI에게 보내는 글의 개인정보 가리기'; $made.Save()
    if (-not (Test-Path -LiteralPath $AppKey)) { New-Item -Path $AppKey -Force | Out-Null }
    $say = @{
      DisplayName = 'Hahoe'; Publisher = 'Timu-code'; DisplayIcon = $Exe; InstallLocation = $Dir
      URLInfoAbout = 'https://github.com/Timu-code/hahoe'
      # The folder is read from the registry, not written into the command: a name may hold any kind of quote
      UninstallString = "powershell.exe -NoProfile -Command `"& ([scriptblock]::Create([IO.File]::ReadAllText((Get-ItemProperty '$AppKey').InstallLocation + '\setup\menu.ps1'))) -Do remove$(if ($Language) { " -Language $Language" })`""
    }
    foreach ($k in $say.Keys) { Set-ItemProperty -LiteralPath $AppKey -Name $k -Value $say[$k] }
    foreach ($k in 'NoModify', 'NoRepair') { Set-ItemProperty -LiteralPath $AppKey -Name $k -Value 1 -Type DWord }
    Set-ItemProperty -LiteralPath $AppKey -Name 'EstimatedSize' -Value ([int]($Release.Size / 1KB)) -Type DWord
    # From here on the new one stays. Its version comes after: the old program may still be put back until then.
    Remove-File $Old
    Set-ItemProperty -LiteralPath $AppKey -Name 'DisplayVersion' -Value $Release.Version
    $stays = $true
    Done $Dir
  } finally {
    # Also after Ctrl+C
    Restore-Old
    if (-not $stays) {
      foreach ($f in $added) { try { Remove-File $f } catch { } }
      if (-not $listed -and (Test-Path -LiteralPath $AppKey)) { try { Remove-Item -LiteralPath $AppKey -Recurse -Force } catch { } }
    }
    foreach ($f in $New, "$Script.new") { try { Remove-File $f } catch { } }
    foreach ($f in $Own, $Dir) { try { Remove-Empty $f } catch { } }
  }
  Tell (Get-Finished $before $Release.Version)
  $true
}

# Where to press the shortcut, if that fits beside its keys
function Hint([string] $Where) { if ((Get-Width $Where) + 39 -lt (Get-Columns)) { '   ' + (Paint $Where dim) } }

function Get-Finished([string] $Before, [string] $Version) {
  if ($Before -and $Before -ne $Version) { Text '{0} 에서 {1} 로 바꿨습니다.' (Paint " Hahoe $Before " butter, brown) (Paint " $Version " sky, bold, text) }
  else { Text '{0} 설치를 마쳤습니다.' (Paint " Hahoe $Version " sky, bold, text) }
  ''
  # The user may have changed the shortcuts
  if ($Before) { Text '단축키와 설정은 쓰던 그대로입니다.'; return }
  (Fit (Text '가려서 붙여넣기') 18) + ((('Ctrl', 'Alt', 'V') | ForEach-Object { Paint " $_ " sky, text }) -join ' ') + (Hint (Text '글을 복사하고 AI 입력란에서'))
  (Fit (Text '되돌려 복사') 18) + ((('Ctrl', 'Alt', 'C') | ForEach-Object { Paint " $_ " butter, brown }) -join ' ') + (Hint (Text 'AI 답변을 복사한 뒤 어디서나'))
}

function Open-Program { Start-Process -FilePath $Exe -WorkingDirectory $Dir }

function Ask-ToOpen {
  if ($Yes) { return }
  $items = @((New-Choice (Text '지금 열기') '' 'open'))
  if (-not (Test-Starts)) { $items += New-Choice (Text '열고, 윈도우를 켤 때도 함께 켜기') (Text '창 없이 작업 표시줄 오른쪽에서 기다립니다') 'both' }
  $items += New-Choice (Text '나중에') (Text '시작 메뉴에서 Hahoe') 'later'
  # Said again when the screen of the user comes back
  if ($Moves) { Show-Page; Show-Note }
  $n = Choose $items 0 (Text '지금 열어 볼까요?')
  if ($n -lt 0 -or $items[$n].Does -eq 'later') { return }
  if ($items[$n].Does -eq 'both') { Set-Starts $true }
  Open-Program
}

function Uninstall {
  if (-not (Test-Path -LiteralPath $Exe) -and -not (Test-Path -LiteralPath $AppKey)) { Tell (Text '설치된 Hahoe가 없습니다.'); return $false }
  $all = $true
  if (-not $Yes) {
    Show-Page
    if (Get-Running) { Wrap (Text 'Hahoe가 켜져 있습니다. 지우면 지금 대응표도 사라져, 이미 받은 AI 답변을 되돌릴 수 없습니다.') | ForEach-Object { Say "  $_" }; Say }
    $n = Choose @((New-Choice (Text '모두 지우기') (Text '설정과 항상 가릴 말까지')), (New-Choice (Text '설정은 남기고 지우기') (Text '다시 설치하면 그대로 씁니다')), (New-Choice (Text '그만두기'))) 2 (Text '무엇을 지울까요?')
    if ($n -lt 0 -or $n -eq 2) { Tell (Text '바꾼 것이 없습니다.'); return $false }
    $all = $n -eq 0
  }
  Show-Job (Text 'Hahoe 삭제')
  Stop-Program
  $jobs = @(
    @((Text '프로그램 지우기'), {
      Set-Starts $false
      Remove-File $Link
      foreach ($f in $Exe, $New, $Old, "$Script.new") { Repeat { Remove-File $f } }
    }),
    @((Text '설정 지우기'), { if ($all -and (Split-Path $Data -Leaf) -like '*hahoe*' -and (Test-Path -LiteralPath $Data)) { Repeat { Remove-Item -LiteralPath $Data -Recurse -Force } } }),
    # Last, so that a removal that was cut short can be done again from there
    @((Text '앱 목록에서 빼기'), {
      Remove-File $Script
      # Only empty folders: what the user put there stays
      Remove-Empty $Own; Remove-Empty $Dir
      if (Test-Path -LiteralPath $AppKey) { Remove-Item -LiteralPath $AppKey -Recurse -Force }
    })
  )
  for ($i = 0; $i -lt $jobs.Count; $i++) {
    Begin $jobs[$i][0]
    Show-Progress (($i + 1) / $jobs.Count) '' (2 - $i)
    & $jobs[$i][1]
    if ($Moves) { Start-Sleep -Milliseconds 350 }
    Done $(if ($i -eq 1 -and -not $all) { Text '남겨 두었습니다' })
  }
  Clear-Taskbar
  Tell @(if ((Get-Columns) -ge 80) { (Get-Sentence 0), '' }; Text 'Hahoe를 지웠습니다. 다시 쓰려면 같은 명령을 실행하면 됩니다.')
  $true
}

# The parts of the program let their files go a moment after it ends
function Repeat([scriptblock] $Try) {
  for ($n = 0; ; $n++) {
    try { & $Try; return } catch { if ($n -ge 25) { throw } }
    Start-Sleep -Milliseconds 200
  }
}

# A failed call of .NET comes wrapped in one of PowerShell's own
function Get-Cause($Problem) {
  $why = $Problem.Exception
  while ($why -is [Management.Automation.MethodInvocationException] -and $why.InnerException) { $why = $why.InnerException }
  $why
}

# What the user can do about a connection that failed, or nothing when it was not one
function Get-Reason($Why) {
  $code = if ($Why.Response) { [int]$Why.Response.StatusCode } else { 0 }
  # GitHub counts the questions of a network by the hour. A 403 without its count comes from a company's own filter.
  $left = try { "$($Why.Response.Headers.GetValues('X-RateLimit-Remaining'))" } catch { '' }
  if ($code -eq 429 -or ($code -eq 403 -and $left -eq '0')) { Text 'GitHub이 이 네트워크를 잠시 막았습니다. 한 시간 안에 풀립니다.' }
  elseif ($code -eq 403) { Text '이 네트워크에서 GitHub 접속이 막혀 있습니다. 네트워크 관리자에게 문의하세요.' }
  elseif ($code -eq 407) { Text '프록시가 로그인을 요구합니다. 네트워크 관리자에게 문의하세요.' }
  elseif ($Why -is [Net.WebException] -or "$($Why.GetType())" -match 'Http') { Text '인터넷 연결을 확인해 주세요.' }
}

function Tell-Failure($Problem) {
  $why = Get-Cause $Problem
  # Only what Stop-Here says: the errors of the network are of a kind of this one
  $own = $why.GetType() -eq [InvalidOperationException]
  $reason = Get-Reason $why
  $lines = @()
  if ($Now.Name) {
    if ($Moves) { $lines += "$(Chip '실패') $($Now.Name)"; $Now.Name = ''; $Now.Lines = 0 } else { Done '' '실패' }
  }
  $lines += if ($own) { $why.Message } elseif ($reason) { Text 'GitHub에 연결하지 못했습니다. {0}' $reason } else { Text '끝까지 하지 못했습니다. 다시 해도 같으면 아래 내용을 알려 주세요.' }
  if (-not $own) { $lines += (Paint $why.Message dim), 'https://github.com/Timu-code/hahoe/issues' }
  Tell $lines
}

# --- Start -----------------------------------------------------------------------------------------------------

$lock = New-Object Threading.Mutex $false, 'Local\HahoeSetup'
$mine = $false
$title = try { $Host.UI.RawUI.WindowTitle } catch { '' }
try {
  try { $mine = $lock.WaitOne(0) } catch [Threading.AbandonedMutexException] { $mine = $true }
  if (-not $mine) { Say "  $(Text '다른 창에서 Hahoe를 설치하거나 지우는 중입니다.')"; return }
  if ($KeysWork) { try { $Host.UI.RawUI.WindowTitle = Text 'Hahoe 설치'; [Console]::CursorVisible = $false } catch { } }

  Restore-Old
  Show-Page
  if ($Do -eq 'remove') {
    try { $null = Uninstall } catch { Tell-Failure $_ }
    # Opened from the list of apps, the window would close on the answer
    Close-Page; $Page.Note = @()
    if (-not $Yes -and $KeysWork) { Say ('  ' + (Paint (Text '아무 키나 누르면 닫힙니다') dim)); $null = [Console]::ReadKey($true) }
    return
  }

  $release = $null; $why = $null; $told = $false; $asked = $false; $does = ''
  while ($true) {
    if ($told) { Show-Page }
    if (-not $asked) {
      $asked = $true; $why = $null
      Begin (Text '최신 판 확인')
      try { $release = Get-Release } catch { $why = $_ }
      if ($Moves) { Up $Now.Lines; Write-Host "$Esc[J" -NoNewline }
      $Now.Name = ''; $Now.Lines = 0
      if ($does -eq 'again' -and -not $release) { Tell $(if ($why) { Text '다시 확인하지 못했습니다. {0}' (Get-Reason (Get-Cause $why)) } else { Text '다시 확인했습니다. 아직 새 소식이 없습니다.' }) }
    }

    if ($Do -eq 'install') {
      # Never an older one in its place
      $have = Get-Installed
      if (($have -as [version]) -and $release -and (Test-Newer $have $release.Version)) { Tell (Text 'Hahoe가 설치되어 있습니다 ({0}). 최신 판입니다' $have); return }
      try { if ($why) { throw $why }; if (Install $release) { Ask-ToOpen } } catch { Tell-Failure $_ }
      return
    }

    $have = Get-Installed
    $starts = Test-Starts
    $newest = if ($release) { $release.Version }
    $newer = $have -and $release -and (Test-Newer $release.Version $have)
    # Never an older one in its place
    $older = $have -and $release -and (Test-Newer $have $release.Version)
    $left = -not $have -and (Test-Path -LiteralPath $AppKey)
    # In a low window what came of the last choice takes the place of the state
    if (-not $told -or ($Moves -and -not ($Page.Note -and (Test-Low)))) {
      $state = if ($newer -and -not $older) { Text 'Hahoe가 설치되어 있습니다 ({0}). 새 판은 {1}' $have $newest }
      elseif ($have -and $release -and -not $older) { Text 'Hahoe가 설치되어 있습니다 ({0}). 최신 판입니다' $have }
      elseif ($have) { Text 'Hahoe가 설치되어 있습니다 ({0})' $have }
      elseif ($release) { Text 'Hahoe가 아직 설치되어 있지 않습니다 (최신 판 {0})' $newest }
      else { Text 'Hahoe가 아직 설치되어 있지 않습니다' }
      Say ('  ' + (Paint $state accent))
      if (-not $release) { Wrap $(if ($why) { Text '최신 판은 확인하지 못했습니다. {0}' (Get-Reason (Get-Cause $why)) } else { Text '윈도우 프로그램은 아직 나오지 않았습니다.' }) | ForEach-Object { Say ('  ' + (Paint $_ dim)) } }
      Say
      $told = $true
    }
    if ($Moves) { Show-Note; $Page.Note = @() }

    $items = @()
    if ($release -and -not $have) { $items += New-Choice (Text '설치') (Text '관리자 권한 없이 내 계정에만') 'install' }
    elseif ($newer) { $items += New-Choice (Text '업데이트') (Text '지금 {0}, 새 판 {1}' $have $release.Version) 'install' }
    if ($have) {
      $items += New-Choice (Text '열기') (Text '프로그램 창을 엽니다') 'open'
      if ($release -and -not $newer -and -not $older) { $items += New-Choice (Text '다시 설치') (Text '프로그램이 켜지지 않을 때') 'install' }
      $items += New-Choice $(if ($starts) { Text '윈도우를 켤 때 함께 켜지 않기' } else { Text '윈도우를 켤 때 함께 켜기' }) $(if ($starts) { Text '필요할 때 직접 엽니다' } else { Text '창 없이 작업 표시줄 오른쪽에서 기다립니다' }) 'starts'
    }
    if ($release) { $items += New-Choice (Text '바뀐 것 보기') (Text '브라우저에서 릴리스 노트') 'notes' }
    else {
      $items += New-Choice (Text '다시 확인') (Text '최신 판을 다시 찾습니다') 'again'
      if (-not $why) { $items += New-Choice (Text '소식 보기') (Text '브라우저에서 GitHub 릴리스') 'news' }
    }
    if ($have -or $left) { $items += New-Choice $(if ($left) { Text '남은 것 지우기' } else { Text '삭제' }) (Text '프로그램만, 또는 설정까지') 'remove' }
    $items += New-Choice (Text '나가기')

    # Back on what was chosen last, unless that is gone
    $n = Choose $items ([Math]::Max(0, [array]::IndexOf(@($items | ForEach-Object { $_.Does }), $(if ($does) { $does } else { $items[0].Does }))))
    $does = if ($n -ge 0) { $items[$n].Does } else { '' }
    try {
      switch ($does) {
        'install' { if (Install $release) { Ask-ToOpen; return } }
        'open' { Open-Program; Tell (Text 'Hahoe를 열었습니다.'); return }
        'starts' { Set-Starts (-not $starts); Tell $(if ($starts) { Text '이제 윈도우를 켤 때 함께 켜지지 않습니다.' } else { Text '이제 윈도우를 켤 때 함께 켜집니다.' }) }
        'notes' { Start-Process $release.Page; Tell (Text '브라우저에서 릴리스 노트를 열었습니다.') }
        'news' { Start-Process 'https://github.com/Timu-code/hahoe/releases'; Tell (Text '브라우저에서 GitHub 릴리스를 열었습니다.') }
        'again' { $asked = $false }
        'remove' { if (Uninstall) { return } }
        default { return }
      }
    } catch { Tell-Failure $_ }
  }
} finally {
  Clear-Taskbar
  # Also after Ctrl+C
  Close-Page
  if ($KeysWork) { try { [Console]::CursorVisible = $true; $Host.UI.RawUI.WindowTitle = $title } catch { } }
  if ($mine) { $lock.ReleaseMutex() }
  $lock.Dispose()
}
} @args
