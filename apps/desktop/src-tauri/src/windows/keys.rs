//! The keyboard: wait for the shortcut to be let go, then press Ctrl+V in the program the user is in.

use std::{
    thread,
    time::{Duration, Instant},
};
use windows::Win32::{
    Foundation::{HWND, LPARAM, RECT, WPARAM},
    System::Threading::{AttachThreadInput, GetCurrentThreadId},
    UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, SendInput, SetFocus, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP,
            VIRTUAL_KEY, VK_CONTROL, VK_F1, VK_F24, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT, VK_V,
        },
        WindowsAndMessaging::{
            GetForegroundWindow, GetGUIThreadInfo, GetWindowRect, GetWindowThreadProcessId, SendMessageTimeoutW, GUITHREADINFO, GUI_INMENUMODE, SMTO_NORMAL,
            WM_NULL,
        },
    },
};

/// The middle of the window in front, to say something on the screen the user looks at
pub fn front_middle() -> Option<(f64, f64)> {
    let mut r = RECT::default();
    unsafe { GetWindowRect(GetForegroundWindow(), &mut r) }.ok()?;
    Some(((r.left + r.right) as f64 / 2.0, (r.top + r.bottom) as f64 / 2.0))
}

/// Where the user is: the window in front and the part of it that takes the keys, 0 when that is not known.
/// Numbers, which can go between threads.
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Place {
    window: isize,
    focus: isize,
}

impl Place {
    pub fn now() -> Place {
        let window = unsafe { GetForegroundWindow() };
        let mut info = GUITHREADINFO { cbSize: size_of::<GUITHREADINFO>() as u32, ..Default::default() };
        let known = unsafe { GetGUIThreadInfo(GetWindowThreadProcessId(window, None), &mut info) }.is_ok();
        // An open menu takes the keys, whatever has the focus
        let focus = if known && !info.flags.contains(GUI_INMENUMODE) { info.hwndFocus.0 as isize } else { 0 };
        Place { window: window.0 as isize, focus }
    }

    /// The keys still go where the user pressed the shortcut
    pub fn is_here(&self) -> bool {
        let now = Place::now();
        now.window == self.window && (self.focus == 0 || now.focus == self.focus)
    }

    /// The process of the window in front
    pub fn process(&self) -> u32 {
        let mut id = 0;
        unsafe { GetWindowThreadProcessId(HWND(self.window as _), Some(&mut id)) };
        id
    }

    /// Waits until the program answers. False when it does not in a long while.
    pub fn answers(&self) -> bool {
        unsafe { SendMessageTimeoutW(HWND(self.window as _), WM_NULL, WPARAM(0), LPARAM(0), SMTO_NORMAL, 10_000, None) }.0 != 0
    }

    /// Alt let go can move the focus to the menu of the window (Notepad), where a paste is lost without a word.
    /// Puts it back in the text. Only right after the shortcut: later the user may have moved it.
    pub fn return_to(&self) {
        // The menu answers a moment after the key
        thread::sleep(Duration::from_millis(50));
        if !self.is_here() && Place::now().window == self.window {
            unsafe {
                let (theirs, ours) = (GetWindowThreadProcessId(HWND(self.window as _), None), GetCurrentThreadId());
                if AttachThreadInput(ours, theirs, true).as_bool() {
                    let _ = SetFocus(Some(HWND(self.focus as _)));
                    let _ = AttachThreadInput(ours, theirs, false);
                }
            }
            thread::sleep(Duration::from_millis(30));
        }
    }
}

/// Waits until no key of a shortcut is down, whatever the user chose: Ctrl+V with Alt still held is another shortcut
pub fn wait_until_released() -> bool {
    let end = Instant::now() + Duration::from_secs(3);
    let down = |key: u16| unsafe { GetAsyncKeyState(key as i32) } < 0;
    let digits_and_letters = 0x30..=0x5A;
    let function_keys = VK_F1.0..=VK_F24.0;
    while [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN].into_iter().map(|key| key.0).chain(digits_and_letters.clone()).chain(function_keys.clone()).any(down) {
        if Instant::now() > end {
            return false;
        }
        thread::sleep(Duration::from_millis(10));
    }
    true
}

/// Windows keeps the letter of a shortcut from the program in front, which then sees Alt go down and up alone
/// and may move to its menu. A key with no meaning in between prevents that, unless something else on the PC
/// lets the keys go sooner (Place::return_to). Call it while the shortcut is still down.
pub fn keep_menu_shut() {
    const UNASSIGNED: VIRTUAL_KEY = VIRTUAL_KEY(0xE8);
    send(&[(UNASSIGNED, DOWN), (UNASSIGNED, KEYEVENTF_KEYUP)]);
}

pub fn press_paste() -> Result<(), &'static str> {
    send(&[(VK_CONTROL, DOWN), (VK_V, DOWN), (VK_V, KEYEVENTF_KEYUP), (VK_CONTROL, KEYEVENTF_KEYUP)]).then_some(()).ok_or("unread")
}

const DOWN: KEYBD_EVENT_FLAGS = KEYBD_EVENT_FLAGS(0);

fn send(keys: &[(VIRTUAL_KEY, KEYBD_EVENT_FLAGS)]) -> bool {
    let inputs: Vec<INPUT> = keys
        .iter()
        .map(|&(key, flags)| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: key, dwFlags: flags, ..Default::default() } },
        })
        .collect();
    unsafe { SendInput(&inputs, size_of::<INPUT>() as i32) == inputs.len() as u32 }
}
