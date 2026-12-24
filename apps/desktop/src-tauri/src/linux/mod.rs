//! What only Linux has: its clipboard, its keys and its boxes. All of it speaks X11. On Wayland neither the clipboard
//! nor the keys are given to a program that is not in front.

pub mod clipboard;
#[path = "../installer.rs"]
mod installer;
pub mod keys;
#[path = "../place.rs"]
pub mod place;
pub mod sign_in;

use gtk::{prelude::*, ButtonsType, DialogFlags, MessageDialog, MessageType, ResponseType};
use std::{
    env,
    process::{exit, Command},
    sync::{mpsc::channel, OnceLock},
};
use tauri::{AppHandle, WebviewWindow};
use x11rb::{connection::Connection, protocol::xproto::Window, rust_connection::RustConnection};

/// The clipboard belongs to the main thread, the only one that may speak to GTK
pub fn owner(app: &AppHandle) -> AppHandle {
    app.clone()
}

/// Once, when the window is there. The program ends where it could do nothing: who counts on a shortcut that does not
/// work pastes the original.
pub fn set_up(_: &WebviewWindow) -> tauri::Result<()> {
    let wayland = env::var("XDG_SESSION_TYPE").is_ok_and(|kind| kind == "wayland") || env::var_os("WAYLAND_DISPLAY").is_some_and(|name| !name.is_empty());
    if wayland || clipboard::watch().is_err() {
        let text = "이 화면에서는 Hahoe를 쓸 수 없습니다.\n\n다른 창에서 누른 단축키와 클립보드는 X11에서만 알 수 있습니다. 로그인 화면에서 X11(Xorg) 세션을 고르거나, 크롬 확장을 쓰세요.";
        MessageDialog::new(None::<&gtk::Window>, DialogFlags::empty(), MessageType::Error, ButtonsType::Close, text).run();
        exit(1);
    }
    Ok(())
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

/// Runs the command from the README in a terminal of its own, whichever is there
pub fn open_installer(app: &AppHandle) -> Result<(), String> {
    const TERMINALS: [(&str, &str); 6] =
        [("x-terminal-emulator", "-e"), ("gnome-terminal", "--"), ("konsole", "-e"), ("xfce4-terminal", "-x"), ("mate-terminal", "-x"), ("xterm", "-e")];
    let script = installer::script(app)?;
    let opened = TERMINALS.iter().any(|(name, run)| Command::new(name).arg(run).arg(&script).spawn().is_ok());
    opened.then_some(()).ok_or("no terminal was found".into())
}
