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
        xproto::{AtomEnum, ChangeWindowAttributesAux, ClientMessageEvent, ConnectionExt as _, EventMask, Window, KEY_PRESS_EVENT, KEY_RELEASE_EVENT},
        xtest::ConnectionExt as _,
        Event,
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
#[derive(Clone, Copy, Default)]
pub struct Place {
    window: Window,
    focus: Window,
    /// Of the windows of Wayland X11 only knows that one is in front: this tells when it is another (portal::moves)
    moves: u32,
    started: Option<Instant>,
}

impl Place {
    pub fn now() -> Place {
        let look = || -> Result<Place, Box<dyn Error>> {
            let (server, root) = x11().ok_or("there is no X server")?;
            let name = server.intern_atom(false, b"_NET_ACTIVE_WINDOW")?.reply()?.atom;
            let front = server.get_property(false, *root, name, AtomEnum::WINDOW, 0, 1)?.reply()?;
            let window = front.value32().and_then(|mut value| value.next()).unwrap_or(0);
            let focus = server.get_input_focus()?.reply()?.focus;
            Ok(Place { window, focus, moves: super::portal::moves(), started: Some(Instant::now()) })
        };
        look().unwrap_or_default()
    }

    /// The keys still go to the window where the user pressed the shortcut
    pub fn is_here(&self) -> bool {
        self.matches(Place::now(), super::wayland())
    }

    fn matches(&self, here: Place, wayland: bool) -> bool {
        let Some(started) = self.started else { return false };
        if here.started.is_none() || (self.window, self.focus, self.moves) != (here.window, here.focus, here.moves) {
            return false;
        }
        // Two windows of one program cannot be told apart on Wayland. Never send delayed keys after a long prompt.
        if wayland { started.elapsed() < Duration::from_secs(10) } else { self.window != 0 }
    }

    /// Not asked for: X11 does not say either which process reads the clipboard
    pub fn process(&self) -> u32 {
        0
    }

    /// Waits until the program answers what window managers ask to find one that stands still. False when it does not
    /// in a long while. One that does not know the question counts as one that answers.
    pub fn answers(&self) -> bool {
        let ask = || -> Result<bool, Box<dyn Error>> {
            // A connection of its own: the events of the other one are about the clipboard
            let (server, screen) = x11rb::connect(None)?;
            let root = server.setup().roots[screen].root;
            let (protocols, ping) = (server.intern_atom(false, b"WM_PROTOCOLS")?.reply()?.atom, server.intern_atom(false, b"_NET_WM_PING")?.reply()?.atom);
            let known = server.get_property(false, self.window, protocols, AtomEnum::ATOM, 0, 64)?.reply()?;
            if !known.value32().is_some_and(|mut all| all.any(|one| one == ping)) {
                return Ok(true);
            }
            // The answer is the question, sent on to the window of the whole screen
            server.change_window_attributes(root, &ChangeWindowAttributesAux::new().event_mask(EventMask::SUBSTRUCTURE_NOTIFY))?.check()?;
            let question = ClientMessageEvent::new(32, self.window, protocols, [ping, CURRENT_TIME, self.window, 0, 0]);
            server.send_event(false, self.window, EventMask::NO_EVENT, question)?.check()?;
            let end = Instant::now() + Duration::from_secs(10);
            while Instant::now() < end {
                while let Some(event) = server.poll_for_event()? {
                    if matches!(event, Event::ClientMessage(answer) if answer.type_ == protocols && matches!(answer.data.as_data32(), [what, _, who, ..] if what == ping && who == self.window)) {
                        return Ok(true);
                    }
                }
                thread::sleep(Duration::from_millis(50));
            }
            Ok(false)
        };
        ask().unwrap_or(true)
    }

    /// The shortcut leaves the focus where it was
    pub fn return_to(&self) {}
}

/// Waits until no key is down: Ctrl+V with Alt still held is another shortcut
pub fn wait_until_released() -> bool {
    if let Some(portal) = super::portal::get() {
        return portal.open_keys().is_none_or(|keys| keys.wait_until_released(Duration::from_secs(3)));
    }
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

pub fn press_with(keys: &super::ei::Keys) -> Result<(), &'static str> {
    let (server, _) = x11().ok_or("unread")?;
    // X keycodes start eight above the Linux input codes used by EI.
    let code = |sign| key_of(server, sign).ok().and_then(|key| key.checked_sub(8)).map(u32::from).ok_or("unread");
    keys.press(&[code(0xffe3)?, code(0x76)?], || gtk::glib::monotonic_time() as u64).map_err(|_| "unread")
}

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distinguishes_native_windows_from_failed_queries_and_times_out() {
        let now = Instant::now();
        let native = Place { window: 0, focus: 1, moves: 7, started: Some(now) };
        let old = Place { started: Some(now - Duration::from_secs(11)), ..native };
        assert!(native.matches(native, true));
        assert!(!native.matches(native, false));
        assert!(!old.matches(native, true));
        assert!(!native.matches(Place::default(), true));
        assert!(!native.matches(Place { focus: 2, ..native }, true));
        assert!(!native.matches(Place { moves: 8, ..native }, true), "another program of Wayland came to the front");
        let x11 = Place { window: 5, ..old };
        assert!(x11.matches(x11, false));
        assert!(!x11.matches(native, true));
    }
}
