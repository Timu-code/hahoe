//! The keyboard of X11: wait for the shortcut to be let go, then press Ctrl+V in the window the user is in.

use super::x11;
use std::{
    error::Error,
    thread,
    time::{Duration, Instant},
};
use x11rb::{
    connection::Connection,
    protocol::{
        xproto::{AtomEnum, ConnectionExt as _, Window, KEY_PRESS_EVENT, KEY_RELEASE_EVENT},
        xtest::ConnectionExt as _,
    },
    rust_connection::RustConnection,
    CURRENT_TIME,
};

/// The middle of the window in front, so a notice appears on the screen the user looks at
pub fn front_middle() -> Option<(f64, f64)> {
    let (server, root) = x11()?;
    let window = Place::now().window;
    let size = server.get_geometry(window).ok()?.reply().ok()?;
    let at = server.translate_coordinates(window, *root, (size.width / 2) as i16, (size.height / 2) as i16).ok()?.reply().ok()?;
    Some((at.dst_x.into(), at.dst_y.into()))
}

/// Where the user is: the window in front and the part of it that has the keys, 0 when there is none
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Place {
    window: Window,
    focus: Window,
}

impl Place {
    pub fn now() -> Place {
        let look = || -> Result<Place, Box<dyn Error>> {
            let (server, root) = x11().ok_or("there is no X server")?;
            let name = server.intern_atom(false, b"_NET_ACTIVE_WINDOW")?.reply()?.atom;
            let front = server.get_property(false, *root, name, AtomEnum::WINDOW, 0, 1)?.reply()?;
            let window = front.value32().and_then(|mut value| value.next()).unwrap_or(0);
            Ok(Place { window, focus: server.get_input_focus()?.reply()?.focus })
        };
        look().unwrap_or_default()
    }

    /// The keys still go to the window where the user pressed the shortcut
    pub fn is_here(&self) -> bool {
        self.window != 0 && Place::now() == *self
    }

    /// Not asked for: X11 does not say either which process reads the clipboard
    pub fn process(&self) -> u32 {
        0
    }

    /// Not known without waiting for its answer. The clipboard is then given back after the longer wait.
    pub fn answers(&self) -> bool {
        true
    }

    /// The shortcut leaves the focus where it was
    pub fn return_to(&self) {}
}

/// Waits until no key is down: Ctrl+V with Alt still held is another shortcut
pub fn wait_until_released() -> bool {
    let Some((server, _)) = x11() else { return true };
    let held = || Some(server.query_keymap().ok()?.reply().ok()?.keys.iter().any(|eight| *eight != 0));
    let end = Instant::now() + Duration::from_secs(3);
    while held() == Some(true) {
        if Instant::now() > end {
            return false;
        }
        thread::sleep(Duration::from_millis(10));
    }
    true
}

/// Only Windows moves to a menu when Alt is let go
pub fn keep_menu_shut() {}

pub fn press_paste() -> Result<(), &'static str> {
    const CONTROL: u32 = 0xffe3;
    const V: u32 = 0x76;
    let press = || -> Result<(), Box<dyn Error>> {
        let (server, root) = x11().ok_or("there is no X server")?;
        let (control, v) = (key_of(server, CONTROL)?, key_of(server, V)?);
        for (what, key) in [(KEY_PRESS_EVENT, control), (KEY_PRESS_EVENT, v), (KEY_RELEASE_EVENT, v), (KEY_RELEASE_EVENT, control)] {
            server.xtest_fake_input(what, key, CURRENT_TIME, *root, 0, 0, 0)?.check()?;
        }
        Ok(())
    };
    // The X server would not take the keys
    press().map_err(|_| "unread")
}

/// The key that writes this sign, whatever the layout
fn key_of(server: &RustConnection, sign: u32) -> Result<u8, Box<dyn Error>> {
    let (first, last) = (server.setup().min_keycode, server.setup().max_keycode);
    let map = server.get_keyboard_mapping(first, last - first + 1)?.reply()?;
    let at = map.keysyms.chunks(map.keysyms_per_keycode.max(1).into()).position(|signs| signs.contains(&sign));
    Ok(first + at.ok_or("no key writes it")? as u8)
}
