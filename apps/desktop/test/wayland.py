"""Run only in a private GNOME session on a disposable GitHub runner."""

import json
import os
import re
import subprocess
import sys
import time
from contextlib import ExitStack
from pathlib import Path

import dbus


def wait_for(what, look, timeout=30):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if shell.poll() is not None:
            raise RuntimeError("GNOME stopped")
        if look():
            return
        time.sleep(0.25)
    raise TimeoutError(what)


def start(*args, **kwargs):
    process = subprocess.Popen(args, **kwargs)
    cleanup.callback(process.wait, timeout=10)
    cleanup.callback(process.terminate)
    return process


def chord(*held, key, meanwhile=None):
    for down in (*held, key):
        session.NotifyKeyboardKeysym(dbus.UInt32(down), True)
    session.NotifyKeyboardKeysym(dbus.UInt32(key), False)
    if meanwhile:
        meanwhile()
    for down in reversed(held):
        session.NotifyKeyboardKeysym(dbus.UInt32(down), False)
    time.sleep(0.6)


def picture(name):
    shot = dbus.Interface(bus.get_object("org.gnome.Shell.Screenshot", "/org/gnome/Shell/Screenshot"), "org.gnome.Shell.Screenshot")
    shot.Screenshot(False, False, str(Path("pictures", name + ".png").resolve()))


def gnome(script):
    """Runs a script in GNOME Shell, which --unsafe-mode allows."""
    done, answer = dbus.Interface(bus.get_object("org.gnome.Shell", "/org/gnome/Shell"), "org.gnome.Shell").Eval(script, timeout=10)
    if not done:
        raise RuntimeError(answer)
    return json.loads(answer or "null")


def mode():
    """What GNOME Shell takes keys for (Shell.ActionMode): 0 nothing yet, 1 the windows, 2 its overview."""
    try:
        return gnome("Main.actionMode")
    except dbus.DBusException:
        # It cannot be asked yet
        return 0


def in_front():
    return gnome("global.display.focus_window?.title ?? ''")


def front_of_x11():
    return subprocess.run(["xprop", "-root", "_NET_ACTIVE_WINDOW"], capture_output=True, text=True, timeout=5).stdout.strip()


def go_to(title):
    gnome(f"global.get_window_actors().map((actor) => actor.meta_window).find((window) => window.title === '{title}').activate(global.display.get_current_time_roundtrip())")
    wait_for(f"{title} in front", lambda: in_front() == title)


def clipboard():
    """Opens a window for a moment, since GNOME gives the clipboard only to the one with the keys."""
    return subprocess.run(["wl-paste", "--no-newline"], capture_output=True, text=True, timeout=5).stdout


def copy(text):
    subprocess.run(["wl-copy", text], check=True, timeout=10)
    wait_for(f"{text} on the clipboard", lambda: clipboard() == text)
    wait_for("Editor in front again", lambda: in_front() == "Target")


def edit(file, title):
    """Opens a native editor, which keeps its text in this file."""
    start(sys.executable, Path(__file__).with_name("target.py"), file, title, env={**os.environ, "GDK_BACKEND": "wayland"})
    wait_for(f"{title} open", lambda: file.exists() and file.read_text() == "ready" and in_front() == title)


def explain():
    """Says what happened until now. The permission that the desktop gave is left out."""

    def tell(what, look):
        # One that cannot be had hides none of the others
        try:
            print(f"{what}: {look()}", flush=True)
        except Exception as error:
            print(f"{what}: unknown, {error!r}", flush=True)

    def bare(text):
        return re.sub(r'(string "restore_token"\s+variant\s+string ")[^"]*', r"\1...", text)

    tell("Picture", lambda: picture("wayland-failed"))
    tell("Program", lambda: "\n" + steps.read_text(errors="replace"))
    tell("Text in the editor", lambda: repr(written.read_text()))
    tell("Text in the other editor", lambda: repr(other.read_text()))
    tell("Shortcuts held", lambda: gnome("this._grabbedAccelerators.size"))
    tell("Mode of the shell", mode)
    tell("Windows", lambda: gnome("global.get_window_actors().map((actor) => actor.meta_window.title)"))
    tell("Front window of X11", front_of_x11)
    tell("Permission", lambda: "not asked" if not kept.exists() else "given" if kept.stat().st_size else "refused")
    tell("Seen", lambda: "\n" + "\n".join(gnome("globalThis.seen ?? []")))
    tell("Bus", lambda: "\n" + bare(said.read_text(errors="replace")))
    # Last, since it takes the keys from the front window
    tell("Clipboard", clipboard)


if os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("RUNNER_ENVIRONMENT") != "github-hosted" or os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY"):
    raise RuntimeError("Use an isolated GitHub-hosted runner without a display")

program = Path(sys.argv[1]).resolve()
runtime = Path(os.environ["XDG_RUNTIME_DIR"])
said = runtime / "bus.txt"
# The steps that a test build of the program tells (step in main.rs)
steps = runtime / "steps.txt"
written = runtime / "typed.txt"
other = runtime / "other.txt"
kept = Path(os.getenv("XDG_DATA_HOME") or Path.home() / ".local/share", "io.github.timu-code.hahoe/keyboard")
entry = Path.home() / ".local/share/applications/io.github.timu-code.hahoe.desktop"
entry.parent.mkdir(parents=True, exist_ok=True)
entry.write_text(f"[Desktop Entry]\nType=Application\nName=Hahoe\nExec={program}\n", encoding="utf-8")
Path("pictures").mkdir(exist_ok=True)
said.touch()
bus = dbus.SessionBus()
with ExitStack() as cleanup:
    sockets = Path("/tmp/.X11-unix")
    existing = set(sockets.glob("X[0-9]*"))
    shell = start("gnome-shell", "--headless", "--unsafe-mode", "--virtual-monitor", "1280x900")
    wait_for("Wayland socket", lambda: any(p.is_socket() for p in runtime.glob("wayland-*")))
    os.environ["WAYLAND_DISPLAY"] = next(p.name for p in runtime.glob("wayland-*") if p.is_socket())
    wait_for("GNOME Shell", lambda: bus.name_has_owner("org.gnome.Shell"))
    # This private session has one XWayland server, including when Mutter starts it on demand.
    wait_for("XWayland display", lambda: set(sockets.glob("X[0-9]*")) - existing and any(runtime.glob(".mutter-Xwaylandauth.*")))
    display = min(int(p.name[1:]) for p in set(sockets.glob("X[0-9]*")) - existing)
    os.environ["DISPLAY"] = f":{display}"
    os.environ["XAUTHORITY"] = str(next(runtime.glob(".mutter-Xwaylandauth.*")))
    subprocess.run(["dbus-update-activation-environment", "WAYLAND_DISPLAY", "DISPLAY", "XAUTHORITY"], check=True)
    try:
        # A session opens with the overview. Escape before that has come up stops the start of the shell half way, and
        # then it takes no shortcut as long as it runs.
        wait_for("Start of GNOME", mode)
        remote = "org.gnome.Mutter.RemoteDesktop"
        wait_for("Remote control of GNOME", lambda: bus.name_has_owner(remote))
        desktop = dbus.Interface(bus.get_object(remote, "/org/gnome/Mutter/RemoteDesktop"), remote)
        session = dbus.Interface(bus.get_object(remote, desktop.CreateSession()), remote + ".Session")
        session.Start()
        cleanup.callback(session.Stop)
        alt, ctrl = 0xFFE9, 0xFFE3
        chord(key=0xFF1B)
        wait_for("Windows of GNOME", lambda: mode() == 1)
        # What explain() prints: the front window, the shortcuts and the portals, each with its time
        gnome("""
            globalThis.seen = [];
            const note = (what) => seen.push(`${(Date.now() / 1000).toFixed(3)} ${what}`);
            global.display.connect('notify::focus-window', () => note(`front: ${global.display.focus_window?.title}`));
            global.display.connect('accelerator-activated', (_, action) => note(`shortcut ${action} in mode ${Main.actionMode}`));
        """)
        portals = [f"interface='org.freedesktop.portal.{name}'" for name in ("GlobalShortcuts", "RemoteDesktop", "Request", "Session")]
        with said.open("w") as file:
            # An answer that is an error does not say which interface it belongs to
            start("stdbuf", "-oL", "dbus-monitor", "--session", *portals, "interface='org.gnome.Shell.Introspect'", "type='error'", stdout=file)
        time.sleep(1)
        with steps.open("w") as file:
            hahoe = start(program, "--hidden", stderr=file)
        wait_for("Dialog for the shortcuts", in_front)
        time.sleep(1)
        picture("wayland-shortcuts")
        chord(alt, key=ord("a"))
        wait_for("Dialog for the keys", lambda: in_front() == "Remote Desktop")
        # What GNOME says about them, read before the user has answered
        assert '"mask": "Ctrl+Alt+V"' in steps.read_text() and '"restore": "Ctrl+Alt+C"' in steps.read_text(), steps.read_text()
        time.sleep(1)
        picture("wayland-keys")
        chord(alt, key=ord("i"))
        picture("wayland-keys-on")
        chord(alt, key=ord("s"))
        wait_for("Permission for the keys", lambda: kept.exists() and kept.stat().st_size)
        edit(written, "Target")
        original = "연락처 010-1234-5678"
        copy(original)
        chord(ctrl, alt, key=ord("v"))
        # A notice says why nothing was pasted, and does not stay
        for second in range(1, 6):
            if written.read_text() != "ready":
                break
            time.sleep(1)
            picture(f"wayland-mask-{second}")
        wait_for("Masked paste", lambda: written.read_text() not in ("", "ready"))
        # Any number: the program gives none twice, and the test on X11 has run before with the same home
        masked = written.read_text()
        assert re.fullmatch(r"연락처 \[전화\d+\]", masked), masked
        wait_for("Original returned", lambda: clipboard() == original)
        copy(masked.split()[1])
        chord(ctrl, alt, key=ord("c"))
        wait_for("Restored copy", lambda: clipboard() == "010-1234-5678")
        picture("wayland-masked")

        # The user goes to another program while the text is being masked: nothing is pasted there
        edit(other, "Other")
        go_to("Target")
        copy(original)

        def leave():
            wait_for("Shortcut heard", lambda: "mask 3: clipboard read" in steps.read_text(), 2)
            go_to("Other")

        pressed, before = time.monotonic(), front_of_x11()
        chord(ctrl, alt, key=ord("v"), meanwhile=leave)
        wait_for("No paste", lambda: "paste 3: " in steps.read_text())
        assert 'paste 3: Err("moved")' in steps.read_text() and other.read_text() == "ready", other.read_text()
        # X11 takes both for one window, and the ten seconds are not over (Place::matches): GNOME has told it
        assert front_of_x11() == before and time.monotonic() - pressed < 10, front_of_x11()
        assert clipboard() == original
        subprocess.run([program, "--quit"], check=True, timeout=15)
        assert hahoe.wait(timeout=15) == 0
    except BaseException:
        explain()
        raise
