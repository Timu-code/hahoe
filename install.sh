#!/bin/sh
# Hahoe for macOS and Linux: install, update, remove.
#   curl -fsSL https://raw.githubusercontent.com/Timu-code/hahoe/main/install.sh | sh
#
# For the user who runs it only: no sudo, and nothing outside the home folder. It talks to GitHub, and only to list the
# releases and fetch one file. For the plain sh of both systems: bash 3.2 on macOS, dash on Ubuntu.
#
#   install, remove     goes straight to that job
#   --yes, --from URL   are for the tests (apps/desktop/test/install-unix.py)
#
# All of it is in functions that the last line starts, so a download that is cut short does nothing.
set -u

ID=io.github.timu-code.hahoe
SITE=https://github.com/Timu-code/hahoe

# --- Where things are ------------------------------------------------------------------------------------------

# Where the user's programs keep their files. A relative folder does not count, here as in the program.
folder() { case $1 in /*) echo "$1" ;; *) echo "$HOME/$2" ;; esac; }

places() {
  : "${HOME:?}"
  chip=$(uname -m)
  case $(uname -s) in
    Darwin)
      system=mac here=Mac mask='⌃ ⌥ V' restore='⌃ ⌥ C' tray='메뉴 막대' menu='Spotlight에서 Hahoe'
      # A shell that runs translated tells the chip it was made for
      [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] && chip=arm64
      App=$HOME/Applications/Hahoe.app
      Program=$App/Contents/MacOS/hahoe-desktop
      Start=$HOME/Library/LaunchAgents/$ID.plist
      ;;
    Linux)
      system=linux here=PC mask='Ctrl Alt V' restore='Ctrl Alt C' tray='트레이' menu='앱 목록에서 Hahoe'
      Data=$(folder "${XDG_DATA_HOME:-}" .local/share)
      App=$HOME/.local/bin/hahoe
      Program=$App
      Entry=$Data/applications/$ID.desktop
      Icon=$Data/icons/hicolor/512x512/apps/$ID.png
      Start=$(folder "${XDG_CONFIG_HOME:-}" .config)/autostart/$ID.desktop
      Cache=$(folder "${XDG_CACHE_HOME:-}" .cache)
      ;;
    *)
      say "  Mac과 Linux에서 쓰는 설치 도구입니다. 윈도우에서 쓰는 명령은 $SITE 에 있습니다." >&2
      exit 1
      ;;
  esac
  case $chip in arm64 | aarch64) chip=arm64 ;; x86_64 | amd64) chip=x64 ;; esac
  if [ $system = mac ]; then File=Hahoe-macos-$chip.tar.gz; else File=Hahoe-linux-$chip.tar.gz; fi
}

# --- Looks -----------------------------------------------------------------------------------------------------

E=$(printf '\033')
N='' B='' DIM='' ACCENT='' GOOD='' BAD='' BLUE='' SKY='' BUTTER='' FULL='' EMPTY=''

# colour 38 R G B is for letters, 48 for what is behind them: exact where the terminal can, else the nearest of its 256
colour() {
  if [ "$deep" ]; then
    printf '%s;2;%s;%s;%s' "$1" "$2" "$3" "$4"
  else
    echo "$@" | awk '{
      grey = int((($2 + $3 + $4) / 3 - 3) / 10); if (grey > 23) grey = 23
      for (i = 2; i < 5; i++) {
        step[i] = $i < 48 ? 0 : $i < 115 ? 1 : int(($i - 35) / 40)
        off = $i - (step[i] ? 55 + 40 * step[i] : 0); cube += off * off
        off = $i - 8 - 10 * grey; ramp += off * off
      }
      printf "%s;5;%d", $1, ramp < cube ? 232 + grey : 16 + 36 * step[2] + 6 * step[3] + step[4] }'
  fi
}

looks() {
  colours='' moves='' keys='' deep='' back='' rows=0 columns=80
  [ -t 1 ] && [ "${TERM:-dumb}" != dumb ] && colours=1
  # The keys come from the terminal: this script itself comes through the usual way in
  if [ -z "$yes" ] && (: </dev/tty) 2>/dev/null; then
    exec 3</dev/tty
    keys=1 modes=$(stty -g <&3)
    size=$(stty size <&3)
    rows=${size% *} columns=${size#* }
    # Drawing over what is there needs room: a line that wraps or scrolls away would be left behind
    [ "$colours" ] && [ "$columns" -ge 60 ] && [ "$rows" -ge 20 ] && moves=1
  fi
  [ "$colours" ] || return 0
  N="${E}[0m"
  # Who asks for no colour gets the same screen in the two colours the terminal has: turned round or underlined
  if [ "${NO_COLOR:-}" ]; then
    SKY="${E}[7m" FULL="${E}[7m" BUTTER="${E}[4m" EMPTY="${E}[4m"
    amber=7 letter=7 indigo=7 amber2=7 letter2=7 indigo2=7
    return 0
  fi
  case ${COLORTERM:-} in truecolor | 24bit) deep=1 ;; esac
  [ "$moves" ] && ask_back
  B="${E}[1m"
  # Sky is what goes to the AI, butter is what stays here, as in the program
  SKY="${E}[1;$(colour 48 225 230 250);$(colour 38 42 49 88)m" BUTTER="${E}[$(colour 48 246 223 167);$(colour 38 74 53 8)m"
  case $back in
    light)
      DIM="${E}[$(colour 38 98 102 120)m" ACCENT="${E}[$(colour 38 138 92 0)m" BLUE="${E}[$(colour 38 79 93 159)m"
      GOOD="${E}[$(colour 38 31 116 74)m" BAD="${E}[$(colour 38 176 46 38)m" FULL="${E}[$(colour 48 79 93 159)m" EMPTY="${E}[$(colour 48 205 210 228)m"
      ;;
    dark)
      DIM="${E}[$(colour 38 158 163 180)m" ACCENT="${E}[$(colour 38 226 178 86)m" BLUE="${E}[$(colour 38 150 163 228)m"
      GOOD="${E}[$(colour 38 98 184 141)m" BAD="${E}[$(colour 38 236 112 102)m" FULL="${E}[$(colour 48 150 163 228)m" EMPTY="${E}[$(colour 48 62 68 94)m"
      ;;
    # Not told: the colours of the terminal's own theme can be read on it
    *) DIM="${E}[2m" ACCENT="${E}[33m" BLUE="${E}[34m" GOOD="${E}[32m" BAD="${E}[31m" FULL="${E}[7m" EMPTY="${E}[4m" ;;
  esac
  amber=$(colour 48 217 171 85) letter=$(colour 48 124 138 208) indigo=$(colour 48 79 93 159)
  amber2=$(colour 48 240 203 124) letter2=$(colour 48 169 181 238) indigo2=$(colour 48 101 117 192)
}

# Whether the terminal is light or dark. Every terminal answers the second question, so its answer ends the wait and
# nothing is left to be taken for a key.
ask_back() {
  stty -icanon -echo min 0 time 3 <&3
  printf '\033]11;?\007\033[c'
  said='' tries=0
  while [ $tries -lt 4 ]; do
    case $said in *'[?'*c) break ;; esac
    said=$said$(dd bs=64 count=1 2>/dev/null <&3)
    tries=$((tries + 1))
  done
  stty "$modes" <&3
  case $said in
    *rgb:*/*/*)
      # rgb:1e1e/1e1e/2e2e, of which the first two signs of each are enough
      said=${said#*rgb:} rest=${said#*/}
      back=$(printf '%d %d %d' "0x$(two "$said")" "0x$(two "$rest")" "0x$(two "${rest#*/}")" 2>/dev/null | awk '{ print (0.3 * $1 + 0.59 * $2 + 0.11 * $3 > 128 ? "light" : "dark") }')
      ;;
  esac
}
two() { printf %.2s "$1"; }

say() { printf '%s\n' "${1-}"; }
# Over what was there
line() { if [ "$moves" ]; then printf '\r%s\033[K\n' "${1-}"; else say "${1-}"; fi; }
up() { if [ "$moves" ] && [ "$1" -gt 0 ]; then printf '\033[%sA' "$1"; fi; }
wipe() { if [ "$moves" ]; then printf '\033[J'; fi; }

# Breaks a text between its words. Korean letters take two cells; some awks count their bytes, others the letters.
wrap() {
  printf '%s\n' "$1" | LC_ALL=C awk -v wide=$((columns - 4)) -v dim="${2-}" -v end="$N" '
    function cells(s,   narrow) { narrow = gsub(/[ -~]/, "", s); return narrow + 2 * length(s) / length("가") }
    { row = $1
      for (i = 2; i <= NF; i++) if (cells(row " " $i) > wide) { print "  " dim row end; row = $i } else row = row " " $i
      print "  " dim row end }'
}

# The mark is two brackets that close into a speech bubble; here they hold the name. Drawn with coloured spaces.
mark() {
  awk -v many="$1" -v a="$amber" -v l="$letter" -v i="$indigo" -v a2="$amber2" -v l2="$letter2" -v i2="$indigo2" '
    function twice(s) { gsub(/./, "  ", s); return s }
    function draw(row, how,   out) {
      while (match(row, /#+/)) {
        out = out twice(substr(row, 1, RSTART - 1)) "\033[" how "m" twice(substr(row, RSTART, RLENGTH)) "\033[0m"
        row = substr(row, RSTART + RLENGTH)
      }
      return out twice(row)
    }
    BEGIN {
      split("###|## |## |## |## |## |###| # ", left, "|")
      split("###| ##| ##| ##| ##| ##|###|   ", right, "|")
      of["H"] = "## ##|## ##|#####|## ##|## ##"; of["A"] = " ### |## ##|#####|## ##|## ##"
      of["O"] = " ### |## ##|## ##|## ##| ### "; of["E"] = "#####|##   |#### |##   |#####"
      for (r = 1; r <= 8; r++) {
        bright = r > 2 && r < 6
        row = draw(left[r], bright ? a2 : a)
        for (n = 1; n <= many; n++) {
          split(of[substr("HAHOE", n, 1)], rows, "|")
          row = row "  " draw(r > 1 && r < 7 ? rows[r - 1] : "     ", bright ? l2 : l)
        }
        printf "\r  %s  %s\033[K\n", row, draw(right[r], bright ? i2 : i)
      }
    }'
}

SLOGAN='이름은 여기 두고, 자리표시자만 보내세요'

banner() {
  if [ -z "$moves" ] || [ "$rows" -ge 28 ]; then say; fi
  if [ -z "$colours" ] || [ "$columns" -lt 78 ] || { [ "$moves" ] && [ "$rows" -lt 24 ]; }; then
    say "  ${B}${ACCENT}[하회] Hahoe${N}"
    say "  ${DIM}${SLOGAN}${N}"
    say
    return
  fi
  # The first time the brackets open and let the name out, letter by letter
  if [ "$moves" ] && [ -z "$seen" ]; then
    for many in 0 1 2 3 4; do mark $many; sleep 0.05; up 8; done
  fi
  mark 5
  # Under the middle of the letters, beside the tail of the bubble
  printf '\033[1A\033[16C%s\n\n' "${ACCENT}Hahoe : ${SLOGAN}${N}"
}

# The menu has a screen of its own, drawn anew at each turn, so nothing piles up. The user's screen comes back at the end,
# with what is noted here below their command. Without a terminal to draw on, everything is just said in order.
seen='' open='' note=''
page() {
  if [ "$seen" ] && [ -z "$moves" ]; then return; fi
  if [ "$moves" ]; then
    if [ -z "$open" ]; then
      open=1
      # Keys come one by one from here on, and do not show
      stty -icanon -echo -icrnl min 1 time 0 <&3
      printf '\033[?1049h\033[?25l'
    fi
    printf '\033[H\033[2J'
  fi
  banner
  seen=1
}
job() {
  page
  if [ "$moves" ]; then printf '  %s\n\n' "${B}$1${N}"; fi
}
# What came of a job: above the next question, or on the user's own screen when it was the last one
tell() {
  if [ "$moves" ]; then note=$1; else printf '\n%s\n\n' "$1"; fi
}

# Whatever happens, the terminal is left as it was, nothing is left behind, and a program that was set aside comes back
Work='' loader=''
leave() {
  trap - EXIT
  [ "$keys" ] && stty "$modes" <&3
  if [ "$open" ]; then
    printf '%s\033[?25h\033[?1049l' "$N"
    [ -z "$note" ] || printf '\n%s\n\n' "$note"
  fi
  [ -z "$loader" ] || kill "$loader" 2>/dev/null
  clear_work
}
clear_work() {
  [ "$Work" ] || return 0
  if [ -e "$Work/old" ] && [ ! -e "$App" ]; then mv "$Work/old" "$App"; fi
  rm -rf "$Work"
  Work=''
}

# --- Choosing --------------------------------------------------------------------------------------------------

sign() { dd bs=1 count=1 2>/dev/null <&3; }
# up, down, enter, out, or the key itself
key() {
  pressed=$(sign)
  case $pressed in
    "$E")
      # Esc, or the start of a key that has more signs, such as [A. They are read to the last, which tells the key.
      stty min 0 time 1 <&3
      if [ "$(sign)" ]; then
        pressed=$(sign)
        while case $pressed in [0-9\;]) ;; *) false ;; esac do pressed=$(sign); done
        case $pressed in A) pressed=up ;; B) pressed=down ;; *) pressed=other ;; esac
      else pressed=out; fi
      stty min 1 time 0 <&3
      ;;
    "$(printf '\r')") pressed=enter ;;
    # Nothing comes from a terminal that is gone
    q | Q | '') pressed=out ;;
  esac
}

# choose FIRST QUESTION does|name|hint …: arrows, a number or Enter. What the choice does is in $picked, or nothing.
choose() {
  at=1 i=0 first=$1 picked=''
  printf '  %s\n\n' "${B}$2${N}"
  shift 2
  for item; do
    i=$((i + 1))
    [ "${item%%|*}" = "$first" ] && at=$i
  done
  if [ -z "$moves" ]; then
    i=0
    for item; do i=$((i + 1)) item=${item#*|}; say "   [$i] ${item%%|*}  ${item#*|}"; done
    printf '   번호: '
    read -r at <&3 || at=0
  else
    # Keys that were pressed before the question was there are no answer to it
    stty min 0 time 0 <&3
    dd bs=1024 count=1 >/dev/null 2>&1 <&3
    stty min 1 time 0 <&3
    while :; do
      i=0 lines=3
      for item; do
        i=$((i + 1)) item=${item#*|} lines=$((lines + 1))
        if [ $i = "$at" ]; then line "  ${B}${ACCENT}> [O] ${N}${B}${item%%|*}${N}"; else line "    ${DIM}[ ]${N} ${item%%|*}"; fi
        # In a low window only the choice in hand is explained
        if [ "${item#*|}" ] && { [ "$rows" -ge 28 ] || [ $i = "$at" ]; }; then line "          ${DIM}${item#*|}${N}"; lines=$((lines + 1)); fi
      done
      line
      line "  ${DIM}____________________________________________________${N}"
      line "    ${DIM}위/아래 고르기${N}${ACCENT} | ${N}${DIM}Enter 확인${N}${ACCENT} | ${N}${DIM}Esc/Q 그만두기${N}"
      wipe
      key
      up $lines
      case $pressed in
        up) at=$(((at + $# - 2) % $# + 1)) ;;
        down) at=$((at % $# + 1)) ;;
        enter) break ;;
        out) at=0 && break ;;
        [1-9]) if [ "$pressed" -le $# ]; then at=$pressed && break; fi ;;
      esac
    done
  fi
  case $at in '' | *[!0-9]*) at=0 ;; esac
  if [ "$at" -ge 1 ] && [ "$at" -le $# ]; then
    shift $((at - 1))
    picked=${1%%|*}
  fi
}

# --- Steps and progress ----------------------------------------------------------------------------------------

step='' drawn=0
begin() {
  step=$1 drawn=0
  if [ "$moves" ]; then line "  ${BLUE}[진행]${N} $step" && drawn=1; fi
}
finish() {
  up $drawn
  wipe
  if [ "$colours" ]; then line "  ${GOOD}[완료]${N} $step${E}[36G ${DIM}${1-}${N}"; else say "  [완료] $step  ${1-}"; fi
  step='' drawn=0
}
# What the user reads when something went wrong. The job ends with it.
fail() {
  text=$(wrap "$1")
  [ -z "$step" ] || text="  ${BAD}[실패]${N} $step
$text"
  step='' drawn=0
  tell "$text"
  return 1
}

# What Hahoe does, on the way: each value turns into its placeholder, or back when the program is removed
sentence() {
  name="${BUTTER} 김철수 ${N}" phone="${BUTTER} 010-1234-5678 ${N}" address="${BUTTER} 서울 마포구 독막로 999 ${N}"
  [ "$1" -gt 0 ] && name="${SKY} [이름1] ${N}"
  [ "$1" -gt 1 ] && phone="${SKY} [전화1] ${N}"
  [ "$1" -gt 2 ] && address="${SKY} [주소1] ${N}"
  printf '%s' "$name 고객님, 전화 $phone, 받는 곳 $address"
}

# progress DONE OF DETAIL MASKED
progress() {
  [ "$moves" ] || return 0
  up $drawn
  line "  ${BLUE}[진행]${N} $step"
  line
  line "$(awk -v part="$1" -v whole="$2" -v detail="$3" -v full="$FULL" -v empty="$EMPTY" -v end="$N" -v dim="$DIM" -v wide=$((columns < 76 ? 20 : 34)) '
    function blank(n,   s) { while (n-- > 0) s = s " "; return s }
    BEGIN { part = part / whole; if (part > 1) part = 1; done = int(wide * part + 0.5)
      printf "  %s%s%s%s%s%s %4d%%  %s%s%s", full, blank(done), end, empty, blank(wide - done), end, part * 100, dim, detail, end }')"
  line
  if [ "$columns" -ge 80 ]; then line "  $(sentence "$4")"; else line; fi
  drawn=5
}

size() { awk -v n="$1" 'BEGIN { printf "%.1f MB", n / 1048576 }'; }

# --- What is there ---------------------------------------------------------------------------------------------

installed() {
  have=''
  [ -e "$Program" ] || return 0
  if [ $system = mac ]; then have=$(plutil -extract CFBundleShortVersionString raw "$App/Contents/Info.plist" 2>/dev/null)
  else have=$(sed -n 's/^X-Hahoe-Version=//p' "$Entry" 2>/dev/null); fi
  [ "$have" ] || have='알 수 없음'
}

# Only the user's own: another one who is signed in may have Hahoe open too
running() {
  if [ $system = mac ]; then ps -xo comm= | grep -q '/Hahoe\.app/Contents/MacOS/hahoe-desktop$'; return; fi
  real=$(readlink -f "$Program") || return 1
  for link in /proc/[0-9]*/exe; do [ "$(readlink "$link" 2>/dev/null)" = "$real" ] && return 0; done
  return 1
}

# The newest release that has the program. GitHub gives the SHA-256 of each file.
newest() {
  new='' url='' bytes=0 hash='' trouble=''
  list=$(curl -fsSL --connect-timeout 20 --max-time 40 -w '\n%{http_code}' "$from" 2>/dev/null) || {
    case ${list##*
} in
      403 | 429) trouble='GitHub이 이 네트워크를 잠시 막았습니다. 한 시간 안에 풀립니다.' ;;
      *) trouble='인터넷 연결을 확인해 주세요.' ;;
    esac
    return
  }
  # One value on each line. A quote inside a text comes as \", so no text can look like one of these.
  found=$(printf '%s\n' "$list" | LC_ALL=C tr '{},' '\n\n\n' | LC_ALL=C awk -v file="$File" '
    function value() { sub(/^"[a-z_]*": *"?/, ""); sub(/"$/, ""); return $0 }
    { sub(/^[ \t]*/, ""); sub(/[ \t\r]*$/, "") }
    /^"tag_name":/ { tag = value(); hidden = 0; mine = 0; next }
    /^"(draft|prerelease)": *true$/ { hidden = 1 }
    /^"name":/ { mine = value() == file; hash = ""; bytes = 0; next }
    mine && /^"size":/ { bytes = value() + 0; next }
    mine && /^"digest": *"sha256:/ { hash = value(); sub(/^sha256:/, "", hash); next }
    mine && !hidden && /^"browser_download_url":/ && length(hash) == 64 && bytes > 0 { sub(/^v/, "", tag); print tag, value(), bytes, hash; exit }')
  # shellcheck disable=SC2086 # four words
  set -- $found
  if [ $# = 4 ]; then new=$1 url=$2 bytes=$3 hash=$4; fi
}

# Whether version $1 is newer than $2
newer() {
  echo "$1 $2" | awk '{ split($1, a, "."); split($2, b, "."); for (i = 1; i < 4; i++) if (a[i] + 0 != b[i] + 0) exit !(a[i] + 0 > b[i] + 0); exit 1 }'
}

starts() { [ -e "$Start" ]; }

# --- The jobs --------------------------------------------------------------------------------------------------

# Whether the program can do its work here
fits() {
  if [ $system = mac ]; then
    version=$(sw_vers -productVersion)
    [ "${version%%.*}" -ge 15 ] || fail 'macOS 15 이상이 필요합니다.' || return
    finish "macOS $version"
    return
  fi
  if [ "${XDG_SESSION_TYPE:-}" = wayland ] || [ "${WAYLAND_DISPLAY:-}" ]; then
    case ":${XDG_CURRENT_DESKTOP:-}:" in
      *:GNOME:*) [ -n "${DISPLAY:-}" ] || { fail 'GNOME에서 XWayland를 켜고 다시 해 주세요.'; return; } ;;
      *) fail 'Wayland에서는 GNOME이 필요합니다. X11(Xorg) 세션을 고르거나 크롬 확장을 쓰세요.'; return ;;
    esac
    say '  처음 켜면 단축키 추가와 원격 제어를 차례로 묻습니다. 원격 제어는 가린 글을 붙여넣을 때 Ctrl+V를 누르는 데 씁니다.'
  fi
  # The program does not say what it lacks: without the first it does not start, without the second, of either name,
  # it stops at once
  libraries=$(PATH=$PATH:/sbin:/usr/sbin ldconfig -p 2>/dev/null)
  for one in libwebkit2gtk-4.1.so.0 appindicator3.so.1; do
    case $libraries in *"$one"*) continue ;; esac
    if command -v apt-get >/dev/null; then lacks='sudo apt install libwebkit2gtk-4.1-0 libayatana-appindicator3-1'
    elif command -v dnf >/dev/null; then lacks='sudo dnf install webkit2gtk4.1 libayatana-appindicator-gtk3'
    elif command -v pacman >/dev/null; then lacks='sudo pacman -S webkit2gtk-4.1 libayatana-appindicator'
    else lacks='WebKitGTK 4.1, libayatana-appindicator3'; fi
    fail "필요한 라이브러리가 없습니다. 아래 것을 설치한 뒤 다시 해 주세요.

$lacks"
    return
  done
  finish '필요한 라이브러리 있음'
}

fetch() {
  [ "$moves" ] || say "  Hahoe $new 받는 중 ($(size "$bytes"))"
  got=0 before=$(date +%s)
  # How it ended goes to a file: one that is done but not waited for would still count as running
  (
    trap 'kill "$curl" 2>/dev/null' TERM
    curl -fsSL --connect-timeout 20 --speed-limit 1 --speed-time 30 --max-filesize "$bytes" -o "$Work/new.tar.gz" "$url" 2>/dev/null &
    curl=$!
    wait "$curl"
    echo $? >"$Work/ended"
  ) &
  loader=$!
  until [ -s "$Work/ended" ]; do
    [ -e "$Work/new.tar.gz" ] && got=$(($(wc -c <"$Work/new.tar.gz")))
    took=$(($(date +%s) - before)) left=''
    [ $took -gt 1 ] && [ $got -gt 0 ] && left="  $(((bytes - got) * took / got + 1))초 남음"
    progress $got "$bytes" "$(size $got) / $(size "$bytes")$left" $((got * 34 / bytes / 10))
    sleep 0.1
  done
  wait "$loader"
  loader=''
  case $(cat "$Work/ended") in
    0) ;;
    23) fail '받은 파일을 쓰지 못했습니다. 설치하지 않았습니다. 디스크에 빈 곳이 있는지 확인해 주세요.'; return ;;
    *) fail '받는 중에 연결이 끊겼습니다. 설치하지 않았습니다. 인터넷 연결을 확인하고 다시 해 주세요.'; return ;;
  esac
  progress "$bytes" "$bytes" '' 3
}

sum() { if [ $system = mac ]; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -c 1-64; }

# Unpacks the program and sees whether it starts here
unpack() {
  [ "$(sum "$Work/new.tar.gz")" = "$hash" ] || fail '받은 파일이 GitHub에 올린 것과 다릅니다. 설치하지 않았습니다. 잠시 뒤 다시 해 주세요.' || return
  mkdir "$Work/new" && tar -xzf "$Work/new.tar.gz" -C "$Work/new" || fail '받은 파일을 풀지 못했습니다. 설치하지 않았습니다. 디스크에 빈 곳이 있는지 확인해 주세요.' || return
  if [ $system = mac ]; then try=$Work/new/Hahoe.app/Contents/MacOS/hahoe-desktop; else try=$Work/new/hahoe; fi
  "$try" --check </dev/null >/dev/null 2>&1 || fail "받은 프로그램이 이 ${here}에서 켜지지 않습니다. 설치하지 않았습니다. 설치 없이 쓰려면 https://timu-code.github.io/hahoe/ 를 여세요."
}

# A running program holds the mapping in memory only
may_stop() {
  if [ "$yes" ] || ! running; then return 0; fi
  page
  say "  ${ACCENT}Hahoe가 켜져 있습니다${N}"
  wrap '끝내면 지금 대응표가 사라져, 이미 받은 AI 답변을 되돌릴 수 없습니다.'
  say
  choose no '끝내도 될까요?' "yes|끝내고 $1|" 'no|그만두기|되돌릴 답변이 남아 있을 때'
  [ "$picked" = yes ] || return
  job "$2"
}

# Ends the program as its own menu does. Never by force: the user is asked to.
stop_program() {
  running || return 0
  begin 'Hahoe 끝내기'
  "$Program" --quit </dev/null >/dev/null 2>&1 &
  waited=0
  while running; do
    waited=$((waited + 1))
    if [ $waited = 50 ] && [ "$moves" ]; then line "  ${DIM}${tray} Hahoe 아이콘에서 끝내기를 눌러 주세요.${N}" && drawn=2; fi
    [ $waited -lt 300 ] || fail 'Hahoe가 아직 켜져 있습니다. 끝낸 뒤 다시 해 주세요.' || return
    sleep 0.2
  done
  finish
}

# What macOS knows the program by. Without a certificate it is another one with every build.
known_by() { codesign -d -r- "$1" 2>/dev/null; }
# The leave to press keys that the user gave to a build before is of no use to the next, but would look as if it were
forget() { tccutil reset Accessibility $ID >/dev/null 2>&1; }

put() {
  if [ $system = mac ]; then
    if [ -e "$App" ]; then mv "$App" "$Work/old" || return; fi
    mv "$Work/new/Hahoe.app" "$App" || return
    if [ ! -e "$Work/old" ] || [ "$(known_by "$Work/old")" != "$(known_by "$App")" ]; then asks=1 && forget; fi
    return 0
  fi
  mkdir -p "$(dirname "$Entry")" "$(dirname "$Icon")" && mv "$Work/new/hahoe.png" "$Icon" && mv "$Work/new/hahoe" "$App" || return
  printf '%s\n' '[Desktop Entry]' Type=Application Name=Hahoe 'Comment=AI에게 보내는 글의 개인정보 가리기' "Exec=\"$App\"" "Icon=$ID" 'Categories=Utility;' StartupWMClass=hahoe "X-Hahoe-Version=$new" >"$Entry"
}

install() {
  was=$have asks='' title="Hahoe $new 설치"
  job "$title"
  begin "이 $here 확인"
  fits || return
  # Beside the program, so that it is put in its place at once, and never half
  into=$(dirname "$App")
  cannot="$into 폴더에 넣지 못했습니다. 디스크에 빈 곳이 있는지, 그 폴더에 쓸 수 있는지 확인해 주세요."
  { mkdir -p "$into" && Work=$(mktemp -d "$into/.hahoe-setup.XXXXXX"); } 2>/dev/null || fail "$cannot" || return
  begin "Hahoe $new 받기"
  fetch || return
  finish "$(size "$bytes")"
  begin '받은 파일 확인'
  unpack || return
  finish "SHA-256 $(printf %.12s "$hash")… 일치"
  # Only now, with a good file at hand
  may_stop 설치하기 "$title" || { tell '  바꾼 것이 없습니다.'; return 1; }
  stop_program || return
  begin 설치
  put || fail "$cannot" || return
  finish "$(echo "$App" | sed "s|^$HOME|~|")"
  clear_work
  installed
  text="  ${SKY} Hahoe $new ${N} 설치를 마쳤습니다."
  if [ "$was" ]; then
    [ "$was" = "$new" ] || text="  ${BUTTER} Hahoe $was ${N} 에서 ${SKY} $new ${N} 로 바꿨습니다."
    text="$text

  단축키와 설정은 쓰던 그대로입니다."
  else
    text="$text

  가려서 붙여넣기   ${SKY} $mask ${N}   ${DIM}글을 복사하고 AI 입력란에서${N}
  되돌려 복사       ${BUTTER} $restore ${N}   ${DIM}AI 답변을 복사한 뒤 어디서나${N}"
  fi
  [ -z "$asks" ] || text="$text

$(wrap "단축키를 처음 누르면 Mac이 '손쉬운 사용' 권한을 묻습니다. 시스템 설정에서 Hahoe를 켜야 붙여넣을 수 있습니다." "$DIM")"
  tell "$text"
}

open_program() {
  if [ $system = mac ]; then open "$App"; else setsid "$Program" </dev/null >/dev/null 2>&1 & fi
}
set_starts() { "$Program" "--sign-in=$1" </dev/null >/dev/null 2>&1; }

ask_to_open() {
  [ -z "$yes" ] || return 0
  # Said again when the screen of the user comes back
  if [ "$moves" ]; then page && printf '%s\n\n' "$note"; fi
  if starts; then choose open '지금 열어 볼까요?' 'open|지금 열기|' "later|나중에|$menu"
  else choose open '지금 열어 볼까요?' 'open|지금 열기|' "both|열고, 로그인할 때도 함께 켜기|창 없이 ${tray}에서 기다립니다" "later|나중에|$menu"; fi
  case $picked in
    open) open_program ;;
    both) set_starts on && open_program ;;
  esac
}

uninstall() {
  all=1
  if [ -z "$yes" ]; then
    page
    if running; then wrap 'Hahoe가 켜져 있습니다. 지우면 지금 대응표도 사라져, 이미 받은 AI 답변을 되돌릴 수 없습니다.' && say; fi
    choose no '무엇을 지울까요?' 'all|모두 지우기|설정과 항상 가릴 말까지' 'program|설정은 남기고 지우기|다시 설치하면 그대로 씁니다' 'no|그만두기|'
    case $picked in all) ;; program) all='' ;; *) tell '  바꾼 것이 없습니다.'; return 1 ;; esac
  fi
  job 'Hahoe 삭제'
  if [ -e "$Program" ]; then stop_program || return; fi
  begin '프로그램 지우기'
  progress 1 2 '' 1
  if [ $system = mac ]; then
    launchctl bootout "gui/$(id -u)/$ID" 2>/dev/null
    rm -rf "$App" "$Start"
    forget
  else rm -f "$App" "$Start" "$Entry" "$Icon"; fi
  [ ! -e "$App" ] || fail "$App 을 지우지 못했습니다." || return
  finish
  begin '설정 지우기'
  progress 2 2 '' 0
  if [ -z "$all" ]; then finish '남겨 두었습니다'
  else
    if [ $system = mac ]; then
      for one in "Application Support/$ID" "WebKit/$ID" "Caches/$ID" "HTTPStorages/$ID" "HTTPStorages/$ID.binarycookies" "Preferences/$ID.plist" "Saved Application State/$ID.savedState"; do rm -rf "$HOME/Library/$one"; done
    else rm -rf "$Data/$ID" "$Cache/$ID"; fi
    finish
  fi
  tell "  $(sentence 0)

  Hahoe를 지웠습니다. 다시 쓰려면 같은 명령을 실행하면 됩니다."
}

look_at() { if [ $system = mac ]; then open "$1"; else xdg-open "$1" </dev/null >/dev/null 2>&1; fi; }

# --- Start -----------------------------------------------------------------------------------------------------

main() {
  do='' yes='' from='https://api.github.com/repos/Timu-code/hahoe/releases?per_page=20'
  while [ $# -gt 0 ]; do
    case $1 in
      install | remove) do=$1 ;;
      --yes) yes=1 ;;
      --from) from=$2 && shift ;;
      *) say "  모르는 말입니다: $1. install 이나 remove 를 쓸 수 있습니다." >&2; exit 2 ;;
    esac
    shift
  done
  places
  looks
  trap leave EXIT
  trap 'exit 130' INT TERM HUP
  # Without a keyboard there is nobody to ask
  [ "$keys" ] || yes=1
  installed
  page
  if [ "$do" = remove ]; then
    if [ "$have" ] || starts; then uninstall; else tell '  설치된 Hahoe가 없습니다.'; fi
    return
  fi

  asked='' does=''
  while :; do
    if [ -z "$asked" ]; then
      begin '최신 판 확인'
      newest
      up $drawn
      wipe
      step='' drawn=0 asked=1
    fi
    if [ "$trouble" ]; then none="GitHub에 연결하지 못했습니다. $trouble"
    else none="이 ${here}에서 쓸 수 있는 프로그램이 아직 없습니다. 새 소식은 $SITE/releases 에 올라옵니다."; fi
    if [ "$do" = install ] || [ "$yes" ]; then
      [ "$url" ] || fail "$none" || return
      install && ask_to_open
      return
    fi

    # Never an older one in its place
    update='' older=''
    if [ "$have" ] && [ "$url" ]; then
      if newer "$new" "$have"; then update=1; elif newer "$have" "$new"; then older=1; fi
    fi
    if [ "$update" ]; then state="Hahoe가 설치되어 있습니다 ($have). 새 판은 $new"
    elif [ -z "$have" ]; then state="Hahoe가 아직 설치되어 있지 않습니다${new:+ (최신 판 $new)}"
    else
      state="Hahoe가 설치되어 있습니다 ($have)"
      [ -z "$url" ] || [ "$older" ] || state="$state. 최신 판입니다"
    fi
    say "  ${ACCENT}${state}${N}"
    [ "$url" ] || wrap "$none" "$DIM"
    say
    if [ "$moves" ] && [ "$note" ]; then printf '%s\n\n' "$note"; fi
    note=''

    set --
    if [ "$url" ] && [ -z "$have" ]; then set -- 'install|설치|관리자 권한 없이 내 계정에만'; fi
    if [ "$update" ]; then set -- "install|업데이트|지금 $have, 새 판 $new"; fi
    if [ "$have" ]; then
      set -- "$@" 'open|열기|프로그램 창을 엽니다'
      if [ "$url" ] && [ -z "$update$older" ]; then set -- "$@" 'install|다시 설치|프로그램이 켜지지 않을 때'; fi
      if starts; then set -- "$@" 'starts|로그인할 때 함께 켜지 않기|필요할 때 직접 엽니다'
      else set -- "$@" "starts|로그인할 때 함께 켜기|창 없이 ${tray}에서 기다립니다"; fi
    fi
    if [ "$url" ]; then set -- "$@" 'news|바뀐 것 보기|브라우저에서 릴리스 노트'; else set -- "$@" 'again|다시 확인|최신 판을 다시 찾습니다'; fi
    if [ "$have" ]; then set -- "$@" 'remove|삭제|프로그램만, 또는 설정까지'; fi
    set -- "$@" 'quit|나가기|'

    # Back on what was chosen last
    choose "$does" '무엇을 할까요?' "$@"
    does=$picked
    case $does in
      install) if install; then ask_to_open; return; fi ;;
      open) open_program; tell '  Hahoe를 열었습니다.'; return ;;
      starts)
        if starts; then set_starts off; tell '  이제 로그인할 때 함께 켜지지 않습니다.'
        else set_starts on; tell '  이제 로그인할 때 함께 켜집니다.'; fi
        ;;
      news) look_at "$SITE/releases/tag/v$new"; tell '  브라우저에서 릴리스 노트를 열었습니다.' ;;
      again) asked='' ;;
      remove) if uninstall; then return; fi ;;
      *) return 0 ;;
    esac
    clear_work
    page
  done
}

main "$@"
