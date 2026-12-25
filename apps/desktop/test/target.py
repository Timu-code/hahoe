"""The other program for keys.mjs on Linux: a window with a text, which it writes to the file it was started with."""

import sys

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk  # noqa: E402


def write(now):
    with open(sys.argv[1], "w", encoding="utf-8") as file:
        file.write(now)


window = Gtk.Window(title=sys.argv[2] if len(sys.argv) > 2 else "Target")
window.set_default_size(520, 240)
window.connect("destroy", Gtk.main_quit)
text = Gtk.TextView(wrap_mode=Gtk.WrapMode.WORD_CHAR)
text.get_buffer().connect("changed", lambda now: write(now.get_text(*now.get_bounds(), True)))
window.add(text)
window.show_all()
window.present()
write("ready")
Gtk.main()
