//! What only macOS has: its clipboard, its keys, its boxes and the menu bar.

pub mod clipboard;
#[path = "../installer.rs"]
mod installer;
pub mod keys;
#[path = "../place.rs"]
pub mod place;
pub mod sign_in;

use objc2_foundation::NSString;
use std::{ffi::c_void, process::Command, ptr::null};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    ActivationPolicy, AppHandle, Manager, WebviewWindow,
};

/// The clipboard belongs to the main thread, which the program itself leads to
pub fn owner(app: &AppHandle) -> AppHandle {
    app.clone()
}

/// Once, when the window is there: the program lives in the menu bar and has no icon in the Dock
pub fn set_up(window: &WebviewWindow) -> tauri::Result<()> {
    let app = window.app_handle();
    // Nobody sees this menu, but its keys work in the window. Tauri's own has a Command+Q that does not ask before the
    // mapping is gone: this one goes the way of the item in the menu bar (build_tray in main.rs).
    let quit = MenuItem::with_id(app, "quit", "끝내기", true, Some("Cmd+Q"))?;
    let hahoe = Submenu::with_items(app, "Hahoe", true, &[&PredefinedMenuItem::minimize(app, None)?, &PredefinedMenuItem::close_window(app, None)?, &quit])?;
    let edit = Submenu::with_items(
        app,
        "편집",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    app.set_menu(Menu::with_items(app, &[&hahoe, &edit])?)?;
    app.set_activation_policy(ActivationPolicy::Accessory)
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

/// Runs the command from the README in the user's terminal
pub fn open_installer(app: &AppHandle) -> Result<(), String> {
    Command::new("/usr/bin/open").arg(installer::script(app)?).spawn().map(drop).map_err(|e| e.to_string())
}
