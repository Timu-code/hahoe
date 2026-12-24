//! What only macOS has: its clipboard, its keys, its boxes and the menu bar.

pub mod clipboard;
pub mod keys;
#[path = "../place.rs"]
pub mod place;
pub mod sign_in;

use objc2_foundation::NSString;
use std::{ffi::c_void, process::Command, ptr::null};
use tauri::{ActivationPolicy, AppHandle, Manager, WebviewWindow};

/// The clipboard belongs to the main thread, which the program itself leads to
pub fn owner(app: &AppHandle) -> AppHandle {
    app.clone()
}

/// Once, when the window is there: the program lives in the menu bar and has no icon in the Dock
pub fn set_up(window: &WebviewWindow) -> tauri::Result<()> {
    window.app_handle().set_activation_policy(ActivationPolicy::Accessory)
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    /// The strings are CFStrings, which every NSString is
    fn CFUserNotificationDisplayAlert(
        timeout: f64,
        flags: usize,
        icon: *const c_void,
        sound: *const c_void,
        localization: *const c_void,
        header: *const NSString,
        message: *const NSString,
        default_button: *const NSString,
        alternate_button: *const NSString,
        other_button: *const NSString,
        response: *mut usize,
    ) -> i32;
}

/// Asks in a box of the system, as the page does not answer. It waits for the user on this thread only.
pub fn ask_restart(_: &AppHandle) -> bool {
    const CAUTION: usize = 2;
    let [title, message, yes, no] = [
        "Hahoe가 응답하지 않습니다",
        "아무것도 붙여넣거나 복사하지 않았습니다. 지금 ⌘V를 누르면 원문이 그대로 붙습니다.\n\nHahoe를 다시 켤까요? 대응표는 지워집니다.",
        "다시 켜기",
        "그대로 두기",
    ]
    .map(NSString::from_str);
    let mut answer = usize::MAX;
    let shown = unsafe { CFUserNotificationDisplayAlert(0.0, CAUTION, null(), null(), null(), &*title, &*message, &*yes, &*no, null(), &mut answer) };
    // The lowest two bits are the button: 0 is the first one
    shown == 0 && answer & 3 == 0
}

/// Opens a web address in the user's browser
pub fn open(url: &str) {
    let _ = Command::new("/usr/bin/open").arg(url).spawn();
}

pub fn open_installer() -> Result<(), String> {
    Err("there is no installer for macOS yet".into())
}
