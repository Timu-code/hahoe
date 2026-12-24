//! What only Linux has: its clipboard, its keys and its boxes. All of it speaks X11. On Wayland neither the clipboard
//! nor the keys are given to a program that is not in front.

pub mod clipboard;
pub mod keys;
#[path = "../place.rs"]
pub mod place;
pub mod sign_in;

use gtk::{prelude::*, ButtonsType, DialogFlags, MessageDialog, MessageType, ResponseType};
use std::{
    process::Command,
    sync::{mpsc::channel, OnceLock},
};
use tauri::{AppHandle, WebviewWindow};
use x11rb::{connection::Connection, protocol::xproto::Window, rust_connection::RustConnection};

/// The clipboard belongs to the main thread, the only one that may speak to GTK
pub fn owner(app: &AppHandle) -> AppHandle {
    app.clone()
}

/// Once, when the window is there. An error keeps the program from starting where it could do nothing.
pub fn set_up(_: &WebviewWindow) -> tauri::Result<()> {
    clipboard::watch().map_err(|why| std::io::Error::other(why.to_string()).into())
}

/// A connection of its own to the X server, for what GTK has no calls for, and the window of the whole screen
fn x11() -> Option<&'static (RustConnection, Window)> {
    static X11: OnceLock<Option<(RustConnection, Window)>> = OnceLock::new();
    X11.get_or_init(|| {
        let (server, screen) = x11rb::connect(None).ok()?;
        let root = server.setup().roots[screen].root;
        Some((server, root))
    })
    .as_ref()
}

/// Runs on the main thread and waits for the answer
fn on_main<T: Send + 'static>(app: &AppHandle, work: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    let (tell, done) = channel();
    app.run_on_main_thread(move || drop(tell.send(work()))).ok()?;
    done.recv().ok()
}

/// Asks in a box of the system, as the page does not answer. The page runs in a process of its own: this one still can.
pub fn ask_restart(app: &AppHandle) -> bool {
    on_main(app, || {
        let text = "Hahoe가 응답하지 않아 아무것도 붙여넣거나 복사하지 않았습니다.\n지금 Ctrl+V를 누르면 원문이 그대로 붙습니다.\n\nHahoe를 다시 켤까요? 대응표는 지워집니다.";
        let ask = MessageDialog::new(None::<&gtk::Window>, DialogFlags::empty(), MessageType::Warning, ButtonsType::YesNo, text);
        ask.set_title("Hahoe");
        ask.set_keep_above(true);
        let answer = ask.run();
        ask.close();
        answer == ResponseType::Yes
    })
    .unwrap_or(false)
}

/// Opens a web address in the user's browser
pub fn open(url: &str) {
    let _ = Command::new("xdg-open").arg(url).spawn();
}

pub fn open_installer() -> Result<(), String> {
    Err("there is no installer for Linux yet".into())
}
