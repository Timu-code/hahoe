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
    explain()
    raise TimeoutError(what)


def start(*args, **kwargs):
    process = subprocess.Popen(args, **kwargs)
    cleanup.callback(process.wait, timeout=10)
    cleanup.callback(process.terminate)
    return process


def chord(*keys):
    for key in keys:
        session.NotifyKeyboardKeysym(dbus.UInt32(key), True)
    for key in reversed(keys):
        session.NotifyKeyboardKeysym(dbus.UInt32(key), False)
    time.sleep(0.6)


def picture(name):
    shot = dbus.Interface(bus.get_object("org.gnome.Shell.Screenshot", "/org/gnome/Shell/Screenshot"), "org.gnome.Shell.Screenshot")
    shot.Screenshot(False, False, str(Path("pictures", name + ".png").resolve()))


def gnome(script):
    """Runs a script in GNOME Shell, which --unsafe-mode allows."""
    done, answer = dbus.Interface(bus.get_object("org.gnome.Shell", "/org/gnome/Shell"), "org.gnome.Shell").Eval(script)
    if not done:
        raise RuntimeError(answer)
    return json.loads(answer or "null")


def in_front():
    return gnome("global.display.focus_window?.title ?? ''")


def clipboard():
    """Opens a window for a moment, since GNOME gives the clipboard only to the one with the keys."""
    return subprocess.run(["wl-paste", "--no-newline"], capture_output=True, text=True, timeout=5).stdout


def copy(text):
    subprocess.run(["wl-copy", text], check=True)
    wait_for(f"{text} on the clipboard", lambda: clipboard() == text)
    wait_for("Editor in front again", lambda: in_front() == "Target")


def explain():
    """Says what happened until now. The permission that the desktop gave is left out."""
    if not bus.name_has_owner("org.gnome.Shell"):
        return
    picture("wayland-failed")
    print("Shortcuts held:", gnome("this._grabbedAccelerators.size"), "in mode", gnome("Main.actionMode"))
    print("Windows:", gnome("global.get_window_actors().map((actor) => actor.meta_window.title)"))
    print("Front window of X11:", subprocess.run(["xprop", "-root", "_NET_ACTIVE_WINDOW"], capture_output=True, text=True).stdout.strip())
    print("Permission:", "not asked" if not kept.exists() else "given" if kept.stat().st_size else "refused")
    print(*gnome("globalThis.seen ?? []"), sep="\n")
    print(re.sub(r'(string "restore_token"\s+variant\s+string ")[^"]*', r"\1...", said.read_text(errors="replace")), flush=True)
    # Last, since it takes the keys from the front window
    print("Clipboard:", clipboard(), flush=True)


if os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("RUNNER_ENVIRONMENT") != "github-hosted" or os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY"):
    raise RuntimeError("Use an isolated GitHub-hosted runner without a display")

program = Path(sys.argv[1]).resolve()
runtime = Path(os.environ["XDG_RUNTIME_DIR"])
said = runtime / "bus.txt"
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
    remote = "org.gnome.Mutter.RemoteDesktop"
    desktop = dbus.Interface(bus.get_object(remote, "/org/gnome/Mutter/RemoteDesktop"), remote)
    session = dbus.Interface(bus.get_object(remote, desktop.CreateSession()), remote + ".Session")
    session.Start()
    cleanup.callback(session.Stop)
    alt, ctrl = 0xFFE9, 0xFFE3
    chord(0xFF1B)
    # What explain() prints: the front window, the shortcuts and the portals, each with its time
    gnome("""
        globalThis.seen = [];
        const note = (what) => seen.push(`${(Date.now() / 1000).toFixed(3)} ${what}`);
        global.display.connect('notify::focus-window', () => note(`front: ${global.display.focus_window?.title}`));
        global.display.connect('accelerator-activated', (_, action) => note(`shortcut ${action}`));
    """)
    portals = [f"interface='org.freedesktop.portal.{name}'" for name in ("GlobalShortcuts", "RemoteDesktop", "Request", "Session")]
    with said.open("w") as file:
        start("stdbuf", "-oL", "dbus-monitor", "--session", *portals, stdout=file)
    hahoe = start(program, "--hidden")
    wait_for("Dialog for the shortcuts", in_front)
    time.sleep(1)
    picture("wayland-shortcuts")
    chord(alt, ord("a"))
    wait_for("Dialog for the keys", lambda: in_front() == "Remote Desktop")
    time.sleep(1)
    picture("wayland-keys")
    chord(alt, ord("i"))
    picture("wayland-keys-on")
    chord(alt, ord("s"))
    wait_for("Permission for the keys", lambda: kept.exists() and kept.stat().st_size)
    written = runtime / "typed.txt"
    start(sys.executable, Path(__file__).with_name("target.py"), written, env={**os.environ, "GDK_BACKEND": "wayland"})
    wait_for("Native text editor", lambda: written.exists() and written.read_text() == "ready")
    original = "연락처 010-1234-5678"
    copy(original)
    chord(ctrl, alt, ord("v"))
    # A notice says why nothing was pasted, and does not stay
    for second in range(1, 6):
        if written.read_text() != "ready":
            break
        time.sleep(1)
        picture(f"wayland-mask-{second}")
    wait_for("Masked paste", lambda: written.read_text() not in ("", "ready"))
    assert written.read_text() == "연락처 [전화1]", written.read_text()
    wait_for("Original returned", lambda: clipboard() == original)
    copy("[전화1]")
    chord(ctrl, alt, ord("c"))
    wait_for("Restored copy", lambda: clipboard() == "010-1234-5678")
    picture("wayland-masked")
    subprocess.run([program, "--quit"], check=True, timeout=15)
    assert hahoe.wait(timeout=15) == 0
