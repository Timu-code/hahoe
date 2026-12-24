"""Tests the installer for macOS and Linux (install.sh), in a home folder of its own:
    python3 apps/desktop/test/install-unix.py <Hahoe.app, or the program on Linux> [folder for what the terminal showed]
A small server stands in for GitHub. The program is a real build, since the installer starts it to see that it runs."""

import fcntl
import hashlib
import http.server
import json
import os
import pty
import re
import select
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import termios
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
INSTALLER = HERE.parents[2] / 'install.sh'
ICON = HERE.parent / 'src-tauri/icons/icon.png'
PROGRAM = Path(sys.argv[1]).resolve()
SHOWN = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
ID = 'io.github.timu-code.hahoe'
MAC = sys.platform == 'darwin'

root = Path(tempfile.mkdtemp(prefix='hahoe 설치-')).resolve()
home = root / 'home'
home.mkdir()
# What would go to the wrong place stays in here
os.chdir(root)
if MAC:
    FILE = f'Hahoe-macos-{"arm64" if os.uname().machine == "arm64" else "x64"}.tar.gz'
    app = home / 'Applications/Hahoe.app'
    program = app / 'Contents/MacOS/hahoe-desktop'
    start = home / f'Library/LaunchAgents/{ID}.plist'
    data = home / 'Library/Application Support' / ID
else:
    FILE = f'Hahoe-linux-{"arm64" if os.uname().machine == "aarch64" else "x64"}.tar.gz'
    app = program = home / '.local/bin/hahoe'
    entry = home / f'.local/share/applications/{ID}.desktop'
    icon = home / f'.local/share/icons/hicolor/512x512/apps/{ID}.png'
    start = home / f'.config/autostart/{ID}.desktop'
    data = home / '.local/share' / ID
env = {name: value for name, value in os.environ.items() if not name.startswith('XDG_') and name not in ('WAYLAND_DISPLAY', 'NO_COLOR')}
# Only a folder that is given in full counts, for the program too
env |= {'HOME': str(home), 'TERM': 'xterm-256color', 'COLORTERM': 'truecolor', 'XDG_DATA_HOME': 'elsewhere', 'XDG_CACHE_HOME': '.'}


# --- What GitHub has ----------------------------------------------------------------------------------------------------


def pack(version, broken=False):
    """The archive of a release"""
    folder = root / f'pack-{version}{broken}'
    folder.mkdir()
    if MAC:
        copy = folder / 'Hahoe.app'
        shutil.copytree(PROGRAM, copy, symlinks=True)
        subprocess.run(['plutil', '-replace', 'CFBundleShortVersionString', '-string', version, copy / 'Contents/Info.plist'], check=True)
        if broken:
            (copy / 'Contents/MacOS/hahoe-desktop').write_text('not a program')
        else:
            subprocess.run(['codesign', '--force', '--sign', '-', copy], check=True, stderr=subprocess.DEVNULL)
    else:
        shutil.copy(PROGRAM, folder / 'hahoe')
        shutil.copy(ICON, folder / 'hahoe.png')
        if broken:
            (folder / 'hahoe').write_text('not a program')
    out = root / f'{folder.name}.tar.gz'
    subprocess.run(['tar', '-czf', out, '-C', folder, *(p.name for p in folder.iterdir())], check=True, env={**env, 'COPYFILE_DISABLE': '1'})
    return out.read_bytes()


class offer:
    """What the server gives next"""

    version = '0.7.0'
    file = b''
    digest = None
    cut = False
    slow = 0.0


class GitHub(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path == '/file':
            self.answer(offer.file)
            return
        at = f'http://127.0.0.1:{server.server_port}/file'
        digest = offer.digest or hashlib.sha256(offer.file).hexdigest()
        asset = {'name': FILE, 'uploader': {'login': 'name'}, 'size': len(offer.file), 'digest': f'sha256:{digest}', 'browser_download_url': at}
        # The newest release is one of the extension alone, and a draft is never offered
        fake = f'Text with "name": "{FILE}", "browser_download_url": "https://example.com/", {{}} and\nmore'
        releases = [
            {'tag_name': 'v9.0.0', 'draft': True, 'prerelease': False, 'assets': [asset], 'body': ''},
            {'tag_name': 'v0.9.0', 'name': FILE, 'draft': False, 'prerelease': False, 'assets': [{**asset, 'name': 'hahoe-chrome.zip'}], 'body': fake},
            {'tag_name': f'v{offer.version}', 'name': 'x', 'draft': False, 'prerelease': False, 'assets': [{**asset, 'name': 'other', 'digest': None}, asset], 'body': fake},
            {'tag_name': 'v0.1.0', 'draft': False, 'prerelease': False, 'assets': [asset], 'body': ''},
        ]
        self.answer(json.dumps(releases, ensure_ascii=False, indent=2 if offer.version == '0.7.0' else None).encode())

    def answer(self, body):
        self.send_response(200)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.path == '/file' and offer.cut:
            body = body[: len(body) // 2]
        parts = 40 if self.path == '/file' and offer.slow else 1
        for n in range(parts):
            self.wfile.write(body[len(body) * n // parts : len(body) * (n + 1) // parts])
            time.sleep(offer.slow / parts)
        self.close_connection = True


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), GitHub)
threading.Thread(target=server.serve_forever, daemon=True).start()
FROM = ['--from', f'http://127.0.0.1:{server.server_port}/releases']


# --- The installer ------------------------------------------------------------------------------------------------------


def setup(job, *more, right=True):
    """As in a script, where there is nobody to ask"""
    done = subprocess.run(['sh', '-c', 'sh -s -- "$@" < "$0"', INSTALLER, job, '--yes', *FROM, *more], env=env, capture_output=True, text=True, timeout=120)
    said = done.stdout + done.stderr
    assert (done.returncode == 0) == right, said
    assert '\x1b' not in said, 'no colours where nothing shows them'
    return said


class Terminal:
    """The installer as the user has it: its text through a pipe, and the keys from the terminal"""

    def __init__(self, name, *args, rows=40, columns=100, **more):
        self.name, self.size, self.said, self.seen, self.asked = name, (rows, columns), b'', 0, 0
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack('HHHH', rows, columns, 0, 0))
            os.execvpe('sh', ['sh', '-c', 'cat "$0" | sh -s -- "$@"; echo "ended $?"', str(INSTALLER), *FROM, *args], {**env, **more})

    def read(self, seconds):
        if not select.select([self.fd], [], [], seconds)[0]:
            return False
        try:
            more = os.read(self.fd, 65536)
        except OSError:
            # How Linux says that the other end is closed
            more = b''
        if not more:
            time.sleep(0.1)
            return False
        self.said += more
        # What every terminal answers: its background, and what it is
        if self.asked == 0 and b'\x1b]11;?' in self.said:
            self.asked = 1
            os.write(self.fd, b'\x1b]11;rgb:1e1e/1e1e/2e2e\x1b\\\x1b[?62;c')
        return True

    def until(self, text, still=True):
        """Reads on to a text, and then as long as more comes, unless the screen goes on moving"""
        end = time.time() + 40
        while text.encode() not in self.said[self.seen :]:
            assert self.read(1) or time.time() < end, f'{self.name}: no "{text}" in\n{plain(self.said[self.seen :])}'
        self.seen = self.said.index(text.encode(), self.seen) + len(text.encode())
        while still and self.read(0.2):
            pass
        return self

    def keep(self, step):
        """What came so far, to be drawn and looked at"""
        if SHOWN:
            SHOWN.mkdir(parents=True, exist_ok=True)
            (SHOWN / f'{self.name}-{step}.json').write_text(json.dumps({'rows': self.size[0], 'columns': self.size[1], 'said': self.said.decode(errors='replace')}))
        return self

    def press(self, keys):
        self.seen = len(self.said)
        os.write(self.fd, keys.encode())
        return self

    def ends(self, code=0):
        self.until(f'ended {code}')
        os.close(self.fd)
        os.waitpid(self.pid, 0)
        # What a tool or the shell itself complains about would be on the user's screen
        assert not re.search(r'(?m)^(sh|awk|[a-z]?awk|dd|stty|sed|\S*/\S+): ', plain(self.said)), plain(self.said)
        # As the user has it afterwards
        return plain(self.said[self.said.rfind(b'\x1b[?1049l') :])


def plain(said):
    return re.sub(r'\x1b(?:\[[0-9;?]*[A-Za-z]|\][^\x07\x1b]*(?:\x07|\x1b\\))', '', said.decode(errors='replace'))


DOWN, UP, ENTER, ESC = '\x1b[B', '\x1b[A', '\r', '\x1b'


def version():
    if MAC:
        return subprocess.run(['plutil', '-extract', 'CFBundleShortVersionString', 'raw', app / 'Contents/Info.plist'], capture_output=True, text=True).stdout.strip()
    return re.search('^X-Hahoe-Version=(.*)$', entry.read_text(), re.M)[1]


def nothing_left():
    """Nothing beside the program itself, whatever came of it"""
    left = [str(p) for p in app.parent.iterdir() if p != app] if app.parent.exists() else []
    assert not left, left


def begin():
    """Starts the program that is installed, as at sign-in"""
    opened = subprocess.Popen([program, '--hidden'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(5)
    assert opened.poll() is None, 'the program ended by itself'
    return opened


opened = None
try:
    first, second, broken = pack('0.7.0'), pack('0.7.1'), pack('0.7.2', broken=True)
    offer.file = first

    # Cut short, the script does nothing at all
    text = INSTALLER.read_text()
    assert text.endswith('\nmain "$@"\n')
    half = subprocess.run(['sh', '-s', '--', 'install', '--yes', *FROM], input=text[: text.rindex('main "$@"')], env=env, capture_output=True, text=True)
    assert (half.stdout, half.stderr, list(home.iterdir())) == ('', '', []), half

    offer.digest = '0' * 64
    assert '다릅니다' in setup('install', right=False)
    assert not app.exists(), 'a file that is not the one on GitHub leaves nothing behind'
    nothing_left()
    offer.digest, offer.cut = None, True
    assert '연결이 끊겼습니다' in setup('install', right=False)
    assert not app.exists()
    nothing_left()
    offer.cut = False

    # The menu, with the arrows, and a look at each screen. A key too early is no answer.
    offer.slow = 3.0
    t = Terminal('install')
    t.until('최신 판 0.7.0').until('나가기').keep('menu').press(DOWN).until('> [O]').press(UP + ENTER)
    t.until('초 남음', still=False).press(ENTER).keep('download')
    t.until('지금 열어 볼까요?').keep('done').press(DOWN + DOWN + ENTER)
    assert '설치를 마쳤습니다' in t.ends()
    t.keep('after')
    offer.slow = 0.0
    assert version() == '0.7.0'
    assert not start.exists(), 'it never starts at sign-in unasked'
    nothing_left()

    # An update that fails leaves the program as it was
    offer.version, offer.file, offer.digest = '0.7.1', second, '0' * 64
    before = hashlib.sha256(program.read_bytes()).hexdigest()
    setup('install', right=False)
    offer.version, offer.file, offer.digest = '0.7.2', broken, None
    assert '켜지지 않습니다' in setup('install', right=False)
    # Nor does one that has nowhere to go
    offer.version, offer.file = '0.7.1', second
    app.parent.chmod(0o500)
    if not os.access(app.parent, os.W_OK):
        assert '폴더에 넣지 못했습니다' in setup('install', right=False)
    app.parent.chmod(0o700)
    assert (version(), hashlib.sha256(program.read_bytes()).hexdigest()) == ('0.7.0', before)
    nothing_left()

    # A program that runs is ended first, as its own menu would, once the user agrees
    offer.version, offer.file = '0.7.1', second
    opened = begin()
    t = Terminal('update')
    t.until('새 판은 0.7.1').keep('menu').press('1').until('끝내도 될까요?').keep('running').press(ENTER)
    t.until('바꾼 것이 없습니다').press(ESC)
    t.ends()
    assert opened.poll() is None and version() == '0.7.0'
    assert '0.7.0  에서  0.7.1' in setup('install')
    assert opened.wait(10) == 0, 'it ends by itself, not by force'
    opened = None
    assert version() == '0.7.1'
    nothing_left()

    # Never an older one in the place of a newer one, and started at sign-in when asked to
    offer.version, offer.file = '0.7.0', first
    t = Terminal('again', rows=24, columns=80)
    t.until('설치되어 있습니다 (0.7.1)').keep('menu')
    assert '업데이트' not in plain(t.said) and '다시 설치' not in plain(t.said)
    t.press('2').until('함께 켜집니다').until('나가기')
    assert start.exists() and str(program) in start.read_text()
    t.press(ENTER).until('함께 켜지지 않습니다').until('나가기')
    assert not start.exists()
    t.press('2').until('함께 켜집니다').press('q')
    t.ends()

    # Removed while it runs: only the program first, then with everything
    data.mkdir(parents=True, exist_ok=True)
    (data / 'settings').write_text('')
    opened = begin()
    t = Terminal('remove')
    t.until('나가기').press(UP + UP + ENTER).until('무엇을 지울까요?').keep('ask').press('2')
    assert 'Hahoe를 지웠습니다' in t.ends()
    t.keep('after')
    assert opened.wait(10) == 0
    opened = None
    assert (app.exists(), start.exists(), (data / 'settings').exists()) == (False, False, True)
    setup('install')
    (home / 'mine.txt').write_text('')
    assert 'Hahoe를 지웠습니다' in setup('remove')
    assert '설치된 Hahoe가 없습니다' in setup('remove')
    assert not app.exists() and not data.exists()
    # What the graphics driver keeps for every program is not Hahoe's
    left = {str(p.relative_to(home)) for p in home.rglob('*') if not p.is_dir() and 'mesa_shader_cache' not in str(p)}
    assert left == {'mine.txt'}, left

    # Without a connection, and in a terminal without colours
    server.shutdown()
    server.server_close()
    t = Terminal('offline', NO_COLOR='1')
    t.until('연결하지 못했습니다').until('나가기').keep('menu').press('2')
    t.ends()
    assert '연결하지 못했습니다' in setup('install', right=False)
    print('The installer works.')
finally:
    if opened:
        opened.send_signal(signal.SIGKILL)
    shutil.rmtree(root, ignore_errors=True)
