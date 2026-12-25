"""Run only in a private GNOME session on a disposable GitHub runner."""

import os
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


def chord(*keys):
    for key in keys:
        session.NotifyKeyboardKeysym(dbus.UInt32(key), True)
    for key in reversed(keys):
        session.NotifyKeyboardKeysym(dbus.UInt32(key), False)
    time.sleep(0.6)


def picture(name):
    shot = dbus.Interface(bus.get_object("org.gnome.Shell.Screenshot", "/org/gnome/Shell/Screenshot"), "org.gnome.Shell.Screenshot")
    shot.Screenshot(False, False, str(Path("pictures", name + ".png").resolve()))


def clipboard():
    return subprocess.run(["wl-paste", "--no-newline"], capture_output=True, text=True, timeout=5).stdout


if os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("RUNNER_ENVIRONMENT") != "github-hosted" or os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY"):
    raise RuntimeError("Use an isolated GitHub-hosted runner without a display")

program = Path(sys.argv[1]).resolve()
runtime = Path(os.environ["XDG_RUNTIME_DIR"])
entry = Path.home() / ".local/share/applications/io.github.timu-code.hahoe.desktop"
entry.parent.mkdir(parents=True, exist_ok=True)
entry.write_text(f"[Desktop Entry]\nType=Application\nName=Hahoe\nExec={program}\n", encoding="utf-8")
Path("pictures").mkdir(exist_ok=True)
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
    hahoe = start(program, "--hidden")
    time.sleep(15)
    if hahoe.poll() is not None:
        raise RuntimeError("Hahoe stopped before the shortcuts were registered")
    picture("wayland-shortcuts")
    chord(alt, ord("a"))
    time.sleep(5)
    picture("wayland-keys")
    chord(alt, ord("i"))
    chord(alt, ord("s"))
    time.sleep(3)
    written = runtime / "typed.txt"
    start(sys.executable, Path(__file__).with_name("target.py"), written, env={**os.environ, "GDK_BACKEND": "wayland"})
    wait_for("Native text editor", lambda: written.exists() and written.read_text() == "ready")
    original = "연락처 010-1234-5678"
    subprocess.run(["wl-copy", original], check=True)
    wait_for("Original on clipboard", lambda: clipboard() == original)
    chord(ctrl, alt, ord("v"))
    wait_for("Masked paste", lambda: written.read_text() not in ("", "ready"), 60)
    assert written.read_text() == "연락처 [전화1]", written.read_text()
    wait_for("Original returned", lambda: clipboard() == original)
    subprocess.run(["wl-copy", "[전화1]"], check=True)
    chord(ctrl, alt, ord("c"))
    wait_for("Restored copy", lambda: clipboard() == "010-1234-5678")
    picture("wayland-masked")
    subprocess.run([program, "--quit"], check=True, timeout=15)
    assert hahoe.wait(timeout=15) == 0
