//! Where the window was and how large, so it opens there the next time. Windows keeps it on a screen that is there.

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{Manager, WebviewWindow};
use windows::Win32::{
    Foundation::RECT,
    UI::WindowsAndMessaging::{GetWindowPlacement, SetWindowPlacement, SW_SHOWMAXIMIZED, SW_SHOWNORMAL, WINDOWPLACEMENT, WPF_RESTORETOMAXIMIZED},
};

fn file(window: &WebviewWindow) -> Option<PathBuf> {
    // A build under development leaves the place of the installed one alone
    let name = if cfg!(debug_assertions) { "window-debug.txt" } else { "window.txt" };
    Some(window.app_handle().path().app_local_data_dir().ok()?.join(name))
}

fn empty() -> WINDOWPLACEMENT {
    WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() }
}

/// left, top, right, bottom, and 1 for a maximized window
fn read(text: &str) -> Option<(RECT, bool)> {
    let n: Vec<i32> = text.split_whitespace().map(|n| n.parse().ok()).collect::<Option<_>>()?;
    let [left, top, right, bottom, full] = n[..] else { return None };
    // Anything else was not written here
    let sane = |from: i32, to: i32| from.unsigned_abs() < 100_000 && to.unsigned_abs() < 100_000 && to - from >= 100;
    (sane(left, right) && sane(top, bottom)).then_some((RECT { left, top, right, bottom }, full == 1))
}

/// The window has been put where it was. One that only waits in the tray has no place of its own yet.
static PLACED: AtomicBool = AtomicBool::new(false);

pub fn keep(window: &WebviewWindow) {
    let mut now = empty();
    let (true, Ok(handle), Some(file)) = (PLACED.load(Ordering::SeqCst), window.hwnd(), file(window)) else { return };
    if unsafe { GetWindowPlacement(handle, &mut now) }.is_err() {
        return;
    }
    let r = now.rcNormalPosition;
    let full = now.showCmd == SW_SHOWMAXIMIZED.0 as u32 || now.flags.contains(WPF_RESTORETOMAXIMIZED);
    // Without it the window opens where Windows puts it
    let _ = fs::write(file, format!("{} {} {} {} {}", r.left, r.top, r.right, r.bottom, full as i32));
}

/// Puts the window where it was, the first time it shows
pub fn restore(window: &WebviewWindow) {
    if PLACED.swap(true, Ordering::SeqCst) {
        return;
    }
    let kept = file(window).and_then(|file| fs::read_to_string(file).ok()).and_then(|text| read(&text));
    if let (Some((place, full)), Ok(handle)) = (kept, window.hwnd()) {
        let show = if full { SW_SHOWMAXIMIZED } else { SW_SHOWNORMAL };
        let _ = unsafe { SetWindowPlacement(handle, &WINDOWPLACEMENT { rcNormalPosition: place, showCmd: show.0 as u32, ..empty() }) };
    }
}

#[cfg(test)]
mod tests {
    use super::read;

    #[test]
    fn reads_only_what_it_wrote() {
        let (place, full) = read("-1500 20 -1080 720 1").unwrap();
        assert_eq!((place.left, place.top, place.right, place.bottom, full), (-1500, 20, -1080, 720, true));
        assert!(!read("0 0 420 700 0").unwrap().1);
        for broken in ["", "1 2 3", "a b c d e", "0 0 10 10 0", "0 0 420 700 0 9", "-2147483648 0 2147483647 700 0"] {
            assert!(read(broken).is_none(), "{broken}");
        }
    }
}
