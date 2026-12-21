//! The keyboard: wait for the shortcut to be let go, then press Ctrl+V in the program the user is in.

use std::{
    thread,
    time::{Duration, Instant},
};
use windows::Win32::UI::{
    Input::KeyboardAndMouse::{
        GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY,
        VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT, VK_V,
    },
    WindowsAndMessaging::GetForegroundWindow,
};

/// The window the user is in, as a number that can go between threads
pub fn foreground() -> isize {
    unsafe { GetForegroundWindow() }.0 as isize
}

/// Waits until no key of a shortcut is down: Ctrl+V with Alt still held is another shortcut
pub fn wait_until_released() -> bool {
    let end = Instant::now() + Duration::from_secs(3);
    let down = |key: VIRTUAL_KEY| unsafe { GetAsyncKeyState(key.0 as i32) } < 0;
    while [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN, VK_V].into_iter().any(down) {
        if Instant::now() > end {
            return false;
        }
        thread::sleep(Duration::from_millis(10));
    }
    true
}

/// Windows keeps the letter of a shortcut from the program in front, which then sees Alt go down and up alone
/// and may move to its menu, where a paste is lost (Notepad). A key with no meaning in between prevents that.
/// Call it while the shortcut is still down.
pub fn keep_menu_shut() {
    const UNASSIGNED: VIRTUAL_KEY = VIRTUAL_KEY(0xE8);
    send(&[(UNASSIGNED, DOWN), (UNASSIGNED, KEYEVENTF_KEYUP)]);
}

pub fn press_paste() -> bool {
    send(&[(VK_CONTROL, DOWN), (VK_V, DOWN), (VK_V, KEYEVENTF_KEYUP), (VK_CONTROL, KEYEVENTF_KEYUP)])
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
