//! Hahoe for Windows. The page of the web demo runs in the window and does the masking and restoring; this
//! side only has what a page cannot do: the tray, the two shortcuts, the clipboard and the paste.
//!
//! Mask (Ctrl+Alt+V): the text on the clipboard goes to the page, comes back masked and is pasted where the user is.
//! Restore (Ctrl+Alt+C): the answer on the clipboard is replaced by the restored one.

// No console window beside the program in a release build
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod clipboard;
mod keys;

use std::{
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{
    http::Response,
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::{
        Foundation::HWND,
        UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    },
};

/// What a shortcut asked the page for
#[derive(Clone, serde::Serialize)]
struct Job {
    id: u64,
    text: String,
}

#[derive(Default)]
struct Jobs {
    /// The number of the last one. The answer to an older one is dropped.
    last: AtomicU64,
    /// Where the user was when they asked
    target: Mutex<keys::Place>,
    notices: AtomicU64,
}

fn main_window(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("the main window lives as long as the program")
}

fn owner(app: &AppHandle) -> HWND {
    main_window(app).hwnd().unwrap_or_default()
}

fn show(app: &AppHandle) {
    let window = main_window(app);
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Reads the clipboard and hands its text to the page. The text is empty when there is none.
fn ask_page(app: &AppHandle, event: &'static str) {
    let jobs = app.state::<Jobs>();
    let id = jobs.last.fetch_add(1, Ordering::SeqCst) + 1;
    *jobs.target.lock().unwrap() = keys::Place::now();
    let app = app.clone();
    // The program that has the clipboard may be slow to give it
    thread::spawn(move || {
        let text = clipboard::read_text(owner(&app)).unwrap_or_default();
        let _ = app.emit_to("main", event, Job { id, text });
    });
}

/// Pastes the masked text where the user was, then gives the clipboard back. An error says why nothing was pasted.
#[tauri::command(async)]
fn paste(app: AppHandle, jobs: State<Jobs>, id: u64, text: String) -> Result<(), &'static str> {
    let target = *jobs.target.lock().unwrap();
    let check = |there: bool| {
        if jobs.last.load(Ordering::SeqCst) != id {
            return Err("replaced");
        }
        if there { Ok(()) } else { Err("moved") }
    };
    check(true)?;
    if !keys::wait_until_released() {
        return Err("keys");
    }
    check(target.return_to())?;
    let owner = owner(&app);
    let (before, ours) = clipboard::replace_text(owner, &text).ok_or("clipboard")?;
    // The last look, right before the keys: they go to whatever window is in front
    let pasted = check(target.is_here()).and_then(|()| if keys::press_paste() { Ok(()) } else { Err("keys") });
    if pasted.is_ok() {
        // The other program reads the clipboard in its own time
        thread::sleep(Duration::from_millis(600));
    }
    clipboard::give_back(owner, &before, ours);
    pasted
}

/// Puts a text on the clipboard: the restored answer in the place of the one that was copied, or, with no id, a
/// text the user copies in the window
#[tauri::command(async)]
fn copy(app: AppHandle, jobs: State<Jobs>, id: Option<u64>, text: String) -> Result<(), &'static str> {
    if id.is_some_and(|id| jobs.last.load(Ordering::SeqCst) != id) {
        return Err("replaced");
    }
    clipboard::replace_text(owner(&app), &text).map(drop).ok_or("clipboard")
}

/// Says in the corner of the screen what a shortcut did, without taking the focus. Never holds a value.
#[tauri::command(async)]
fn notice(app: AppHandle, jobs: State<Jobs>, text: String, warn: bool) -> Result<(), String> {
    let n = jobs.notices.fetch_add(1, Ordering::SeqCst) + 1;
    let window = app.get_webview_window("notice").ok_or("no notice window")?;
    let text = serde_json::to_string(&text).map_err(|e| e.to_string())?;
    let say = format!("document.getElementById('text').textContent = {text}; document.body.className = {}", if warn { "'warn'" } else { "''" });
    window.eval(say).map_err(|e| e.to_string())?;
    if let (Ok(Some(screen)), Ok(size)) = (app.primary_monitor(), window.outer_size()) {
        let area = screen.work_area();
        let gap = (16.0 * screen.scale_factor()) as i32;
        let x = area.position.x + area.size.width as i32 - size.width as i32 - gap;
        let y = area.position.y + area.size.height as i32 - size.height as i32 - gap;
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    window.show().map_err(|e| e.to_string())?;
    thread::sleep(Duration::from_millis(if warn { 6000 } else { 2500 }));
    if jobs.notices.load(Ordering::SeqCst) == n {
        let _ = window.hide();
    }
    Ok(())
}

/// The two shortcuts as the page has them. Nothing is set until the page is up and listens.
#[derive(Default)]
struct Shortcuts(Mutex<Option<(Shortcut, Shortcut)>>);

/// Turns the shortcuts on as given ("Ctrl+Alt+V"), or off. Returns the ones another program already has.
#[tauri::command(async)]
fn set_shortcuts(app: AppHandle, now: State<Shortcuts>, mask: String, restore: String, on: bool) -> Result<Vec<String>, String> {
    let read = |s: &str| s.parse::<Shortcut>().map_err(|e| e.to_string());
    let (m, r) = (read(&mask)?, read(&restore)?);
    // Set before they are registered, and not held meanwhile: that waits for the main thread, which reads it on a press
    *now.0.lock().unwrap() = Some((m, r));
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(|e| e.to_string())?;
    show_state(&app, on, &mask, &restore).map_err(|e| e.to_string())?;
    if !on {
        return Ok(vec![]);
    }
    Ok([(m, mask), (r, restore)].into_iter().filter(|(s, _)| shortcuts.register(*s).is_err()).map(|(_, name)| name).collect())
}

/// The tray tells whether the shortcuts are on: a tick in its menu, and a faded icon while they are off
fn show_state(app: &AppHandle, on: bool, mask: &str, restore: &str) -> tauri::Result<()> {
    app.state::<CheckMenuItem<Wry>>().set_checked(on)?;
    let Some(tray) = app.tray_by_id("tray") else { return Ok(()) };
    let icon = app.default_window_icon().expect("the program has an icon");
    let mut pixels = icon.rgba().to_vec();
    if !on {
        pixels.chunks_exact_mut(4).for_each(|p| p[3] = (p[3] as u16 * 2 / 5) as u8);
    }
    tray.set_icon(Some(Image::new_owned(pixels, icon.width(), icon.height())))?;
    tray.set_tooltip(Some(if on { format!("Hahoe\n가려서 붙여넣기 {mask}\n되돌려 복사 {restore}") } else { "Hahoe\n단축키 꺼짐".into() }))
}

/// Links of the page open in the user's browser: only web addresses, never a file or a program
fn open_in_browser(url: &str) {
    if url.starts_with("https://") {
        unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    }
}

fn build_windows(app: &AppHandle) -> tauri::Result<()> {
    let opened = AtomicBool::new(false);
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Hahoe")
        .inner_size(420.0, 700.0)
        .min_inner_size(360.0, 520.0)
        // Only the first load: a refresh would clear the mapping, and then no answer could be restored
        .on_navigation(move |url| url.host_str() == Some("tauri.localhost") && !opened.swap(true, Ordering::SeqCst))
        .on_new_window(|url, _| {
            open_in_browser(url.as_str());
            NewWindowResponse::Deny
        })
        .build()?;
    // Closing only puts the window away: the shortcuts need the page
    window.clone().on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    });

    WebviewWindowBuilder::new(app, "notice", WebviewUrl::CustomProtocol("notice://localhost/".parse().expect("a fixed address")))
        .title("Hahoe 알림")
        .inner_size(340.0, 64.0)
        .visible(false)
        .focused(false)
        .focusable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .build()?;
    Ok(())
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "대응표 보기", true, None::<&str>)?;
    let on = CheckMenuItem::with_id(app, "on", "단축키 켜기", true, true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "새로 시작", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "끝내기", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &on, &reset, &line, &quit])?;
    app.manage(on);

    TrayIconBuilder::with_id("tray")
        .icon(app.default_window_icon().expect("the program has an icon").clone())
        .tooltip("Hahoe")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show(app),
            // The page has the switch too, and knows the shortcuts
            "on" => {
                let on = app.state::<CheckMenuItem<Wry>>().is_checked().unwrap_or(true);
                let _ = app.emit_to("main", "switch", on);
            }
            // The page asks first, as its own button does
            "reset" => {
                show(app);
                let _ = app.emit_to("main", "reset", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        // Opening it again shows the one that runs
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        keys::keep_menu_shut();
                        let set = *app.state::<Shortcuts>().0.lock().unwrap();
                        if let Some((mask, _)) = set {
                            ask_page(app, if *shortcut == mask { "mask" } else { "restore" });
                        }
                    }
                })
                .build(),
        )
        .register_uri_scheme_protocol("notice", |_, _| {
            Response::builder()
                .header("Content-Type", "text/html; charset=utf-8")
                .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
                .body(include_bytes!("notice.html").to_vec())
                .expect("a fixed response")
        })
        .manage(Jobs::default())
        .manage(Shortcuts::default())
        .invoke_handler(tauri::generate_handler![set_shortcuts, paste, copy, notice])
        .setup(|app| {
            build_windows(app.handle())?;
            build_tray(app.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Hahoe could not start");
}
