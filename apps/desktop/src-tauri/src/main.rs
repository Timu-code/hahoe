//! Hahoe on the desktop. The page of the web demo runs in the window and does the masking and restoring; this
//! side only has what a page cannot do: the tray, the two shortcuts, the clipboard and the paste. What differs
//! between the systems is in a folder for each of them, under the same names.
//!
//! Mask (Ctrl+Alt+V): the text on the clipboard goes to the page, comes back masked and is pasted where the user is.
//! Restore (Ctrl+Alt+C): the answer on the clipboard is replaced by the restored one.

// No console window beside the program in a release build
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg_attr(windows, path = "windows/mod.rs")]
#[cfg_attr(target_os = "macos", path = "macos/mod.rs")]
#[cfg_attr(target_os = "linux", path = "linux/mod.rs")]
mod system;

use std::{
    sync::{
        atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{
    http::Response,
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    utils::config::BackgroundThrottlingPolicy,
    webview::NewWindowResponse,
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry,
};
use system::{clipboard, keys, owner, place, sign_in};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// What a shortcut asked the page for
#[derive(Clone, serde::Serialize)]
struct Job {
    id: u64,
    text: String,
    /// Another program held the clipboard, so it could not be read
    busy: bool,
}

#[derive(Default)]
struct Jobs {
    /// The number of the last one. The answer to an older one is dropped.
    last: AtomicU64,
    /// The last one the page has said it heard
    heard: AtomicU64,
    /// The clipboard as the last one was read from it (clipboard::sequence)
    read: AtomicU32,
    /// Where the user was when they asked
    target: Mutex<keys::Place>,
    notices: AtomicU64,
}

/// Says the steps of a shortcut in the log of a test, and nothing in a program that is released. Never a value.
fn step(what: impl std::fmt::Display) {
    if cfg!(debug_assertions) {
        eprintln!("Hahoe: {what}");
    }
}

fn main_window(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("the main window lives as long as the program")
}

fn show(app: &AppHandle) {
    let window = main_window(app);
    place::restore(&window);
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Shows the window with what was done last, whichever tab was open
fn show_last(app: &AppHandle) {
    show(app);
    let _ = app.emit_to("main", "recent", ());
}

/// Reads the clipboard and hands its text to the page, once the user has let the shortcut go
fn ask_page(app: &AppHandle, event: &'static str) {
    let jobs = app.state::<Jobs>();
    let id = jobs.last.fetch_add(1, Ordering::SeqCst) + 1;
    let target = keys::Place::now();
    *jobs.target.lock().unwrap() = target;
    #[cfg(target_os = "linux")]
    if event == "mask" {
        if let Some(portal) = system::portal::get() {
            thread::spawn(move || {
                let opened = portal.keys().map(drop);
                step(format_args!("keyboard for {id}: {opened:?}"));
            });
        }
    }
    let app = app.clone();
    // The program that has the clipboard may be slow to give it
    thread::spawn(move || {
        // On Wayland a permission dialog can still be open. Read the text without waiting for it.
        #[cfg(target_os = "linux")]
        let wait = !system::wayland();
        #[cfg(not(target_os = "linux"))]
        let wait = true;
        if wait && keys::wait_until_released() {
            target.return_to();
        }
        // Pressed twice in a row: the first paste gives the clipboard back before it is read again
        let lending = app.state::<Lending>();
        let text = {
            let _done = lending.0.lock().unwrap();
            // Before the text: a copy made in between is then seen as newer, not as the one that was read
            app.state::<Jobs>().read.store(clipboard::sequence(), Ordering::SeqCst);
            clipboard::read_text(owner(&app))
        };
        step(format_args!("{event} {id}: clipboard {}", text.as_ref().map_or("busy", |text| if text.is_empty() { "without a text" } else { "read" })));
        let _ = app.emit_to("main", event, Job { id, busy: text.is_err(), text: text.unwrap_or_default() });
        thread::sleep(PATIENCE);
        // A newer press looks after itself
        let jobs = app.state::<Jobs>();
        if jobs.heard.load(Ordering::SeqCst) < id && jobs.last.compare_exchange(id, id + 1, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
            offer_restart(&app);
        }
    });
}

/// How long the page may take to say that it heard a shortcut. It says so before it starts to work.
const PATIENCE: Duration = Duration::from_secs(5);

#[tauri::command]
fn heard(jobs: State<Jobs>, id: u64) {
    jobs.heard.fetch_max(id, Ordering::SeqCst);
    step(format_args!("heard {id}"));
}

/// The page stands still or is gone, and with it every shortcut. A box of the system says so: the notices are pages
/// too. Without it a user who sees nothing happen may press Ctrl+V, which pastes the original.
fn offer_restart(app: &AppHandle) {
    static OPEN: AtomicBool = AtomicBool::new(false);
    if OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    let yes = system::ask_restart(app);
    OPEN.store(false, Ordering::SeqCst);
    if yes {
        app.restart();
    }
}

/// Held while the clipboard has a masked text that will be taken back
#[derive(Default)]
struct Lending(Mutex<()>);

/// Pastes the masked text where the user was, then gives the clipboard back. An error says why nothing was pasted.
#[tauri::command(async)]
fn paste(app: AppHandle, id: u64, text: String) -> Result<(), &'static str> {
    let (tell, told) = mpsc::channel();
    // The answer comes once the text is read, while the clipboard is given back a moment later
    thread::spawn(move || {
        let done = lend(&app, id, &text, &tell);
        step(format_args!("paste {id}: {done:?}"));
        if done.is_err() {
            let _ = tell.send(done);
        }
    });
    told.recv().unwrap_or(Err("clipboard"))
}

fn lend(app: &AppHandle, id: u64, text: &str, tell: &mpsc::Sender<Result<(), &'static str>>) -> Result<(), &'static str> {
    let jobs = app.state::<Jobs>();
    let target = *jobs.target.lock().unwrap();
    let check = |there: bool| {
        if jobs.last.load(Ordering::SeqCst) != id {
            return Err("replaced");
        }
        if there { Ok(()) } else { Err("moved") }
    };
    check(true)?;
    #[cfg(target_os = "linux")]
    let keyboard = system::portal::get().map(|portal| portal.keys());
    if !keys::wait_until_released() {
        return Err("keys");
    }
    check(target.is_here())?;
    let lending = app.state::<Lending>();
    let _until_given_back = lending.0.lock().unwrap();
    #[cfg(target_os = "linux")]
    if keyboard.is_some() {
        check(target.is_here())?;
        if clipboard::sequence() != jobs.read.load(Ordering::SeqCst) {
            return Err("newer");
        }
    }
    let (before, ours, read) = clipboard::lend_text(owner(app), text).ok_or("clipboard")?;
    #[cfg(target_os = "linux")]
    if system::gnome() && !clipboard::is_handed_over(&read, system::wayland()) {
        // Never left there: the user would be told to press Ctrl+V, which may still paste the original
        clipboard::give_back(owner(app), &before, ours);
        return Err("clipboard");
    }
    #[cfg(target_os = "linux")]
    if clipboard::sequence() != ours {
        return Err("newer");
    }
    // The last look, right before the keys: they go to whatever window is in front
    if let Err(why) = check(target.is_here()) {
        clipboard::give_back(owner(app), &before, ours);
        return Err(why);
    }
    // Windows keeps the keys from a program that runs as administrator, and does not always say so. macOS keeps them
    // until the user allows them. Either way the text is not read, and the user can paste it.
    #[cfg(target_os = "linux")]
    match keyboard {
        Some(Ok(keyboard)) => keys::press_with(&keyboard)?,
        Some(Err(_)) => return Err("not allowed"),
        None => keys::press_paste()?,
    }
    #[cfg(not(target_os = "linux"))]
    keys::press_paste()?;
    // Not read: the program stands still, or has nowhere to put a text. The masked text stays on the clipboard, since
    // the original would be pasted if it reads it after all.
    let reader = read.recv_timeout(Duration::from_secs(3)).map_err(|_| "unread")?;
    let _ = tell.send(Ok(()));
    // Some programs read it twice. When it was another program that read it, such as a clipboard manager, or the system
    // does not tell which one, it is not known when the one in front does: it gets more time, and must at least answer.
    let theirs = reader != 0 && reader == target.process();
    if theirs || target.answers() {
        // Over at once when the user copies something else: the next shortcut waits for this
        let until = Instant::now() + Duration::from_millis(if theirs { 1000 } else { 4000 });
        while Instant::now() < until && clipboard::sequence() == ours {
            thread::sleep(Duration::from_millis(50));
        }
        clipboard::give_back(owner(app), &before, ours);
    }
    Ok(())
}

/// Puts a text on the clipboard: the restored answer in the place of the one that was copied, or, with no id, a
/// text the user copies in the window
#[tauri::command(async)]
fn copy(app: AppHandle, jobs: State<Jobs>, id: Option<u64>, text: String) -> Result<(), &'static str> {
    if id.is_some_and(|id| jobs.last.load(Ordering::SeqCst) != id) {
        return Err("replaced");
    }
    // The user copied something else meanwhile: that is not taken from them
    let since = id.map(|_| jobs.read.load(Ordering::SeqCst));
    clipboard::replace_text(owner(&app), &text, since).map(drop).map_err(|why| match why {
        clipboard::Refused::Newer => "newer",
        clipboard::Refused::Busy => "clipboard",
    })
}

/// What the page says in the corner of the screen. Never a value of the user.
#[derive(serde::Deserialize, serde::Serialize)]
struct Note {
    title: String,
    detail: String,
    /// The colour and the sign (notice.html): mask, restore, info, busy, warn or fail
    kind: String,
    dark: bool,
}

const NOTICE_WIDTH: f64 = 356.0;
/// Around the notice, for its shadow: the window itself cannot be seen (the padding in notice.html)
const ROOM: f64 = 16.0;

/// Shows a note without taking the focus. A press on it opens the window.
#[tauri::command(async)]
fn notice(app: AppHandle, jobs: State<Jobs>, note: Note) -> Result<(), String> {
    let n = jobs.notices.fetch_add(1, Ordering::SeqCst) + 1;
    step(format_args!("notice: {}. {}", note.title, note.detail));
    let window = app.get_webview_window("notice").ok_or("no notice window")?;
    // On Linux the page does not know how wide it is before the first notice shows, and would break the lines too early
    let width = if cfg!(target_os = "linux") { format!("{NOTICE_WIDTH}px") } else { String::new() };
    let say = format!(
        "((n) => {{ const b = document.body; b.dataset.kind = n.kind; b.toggleAttribute('data-dark', n.dark); title.textContent = n.title; detail.textContent = n.detail; card.style.width = '{width}'; return card.offsetHeight; }})({})",
        serde_json::to_string(&note).map_err(|e| e.to_string())?
    );
    let (tell, height) = mpsc::channel();
    window.eval_with_callback(say, move |height| drop(tell.send(height))).map_err(|e| e.to_string())?;
    let height = height.recv_timeout(Duration::from_millis(500)).ok().and_then(|h| h.parse().ok()).unwrap_or(68.0);

    // Where the window in front is not known, the pointer tells the screen the user looks at
    let at = keys::front_middle().or_else(|| app.cursor_position().ok().map(|p| (p.x, p.y)));
    let screen = at.and_then(|(x, y)| app.monitor_from_point(x, y).ok().flatten()).or(app.primary_monitor().ok().flatten());
    if let Some(screen) = screen {
        let (area, scale) = (screen.work_area(), screen.scale_factor());
        let (w, h) = (((NOTICE_WIDTH + 2.0 * ROOM) * scale) as i32, ((height + 2.0 * ROOM) * scale).ceil() as i32);
        let _ = window.set_position(PhysicalPosition::new(area.position.x + area.size.width as i32 - w, area.position.y + area.size.height as i32 - h));
        let _ = window.set_size(PhysicalSize::new(w, h));
    }
    window.show().map_err(|e| e.to_string())?;
    // It springs up once it can be seen; one that takes the place of another only changes its words
    window.eval("document.body.dataset.in = ''").map_err(|e| e.to_string())?;
    thread::sleep(Duration::from_millis(if matches!(note.kind.as_str(), "warn" | "fail") { 6000 } else { 3000 }));
    if jobs.notices.load(Ordering::SeqCst) == n {
        window.eval("delete document.body.dataset.in").map_err(|e| e.to_string())?;
        // As long as it takes to go down (notice.html), unless a newer one brings it up again
        thread::sleep(Duration::from_millis(250));
    }
    if jobs.notices.load(Ordering::SeqCst) == n {
        let _ = window.hide();
    }
    Ok(())
}

/// Whether Hahoe starts when the user signs in. Given a value, sets it first.
#[tauri::command(async)]
fn starts_with_windows(on: Option<bool>) -> Result<bool, String> {
    if let Some(on) = on {
        sign_in::set(on)?;
    }
    Ok(sign_in::is_on())
}

/// The two shortcuts as the page has them. Nothing is set until the page is up and listens.
#[derive(Default)]
struct Shortcuts(Mutex<Option<(Shortcut, Shortcut)>>);

/// Turns the shortcuts on as given ("Ctrl+Alt+V"), or off. Returns the ones another program already has.
#[tauri::command(async)]
fn set_shortcuts(app: AppHandle, now: State<Shortcuts>, mask: String, restore: String, on: bool) -> Result<Vec<String>, String> {
    let read = |s: &str| s.parse::<Shortcut>().map_err(|e| e.to_string());
    let (m, r) = (read(&mask)?, read(&restore)?);
    #[cfg(target_os = "linux")]
    if let Some(portal) = system::portal::get() {
        let wanted = [("mask", mask.as_str(), "가려서 붙여넣기"), ("restore", restore.as_str(), "되돌려 복사")];
        if !on {
            let _ = portal.set_shortcuts(&[]);
            portal.forget_the_no();
            show_state(&app, false, false, "Hahoe\n단축키 꺼짐".into()).map_err(|e| e.to_string())?;
            return Ok(vec![]);
        }
        let keys = portal.set_shortcuts(&wanted).unwrap_or_default();
        show_keys(&app, &keys).map_err(|e| e.to_string())?;
        if !keys.is_empty() {
            portal.ask_for_keys();
        }
        return Ok(wanted.iter().filter(|(name, ..)| !keys.contains_key(*name)).map(|(_, asked, _)| asked.to_string()).collect());
    }
    // Set before they are registered, and not held meanwhile: that waits for the main thread, which reads it on a press
    *now.0.lock().unwrap() = Some((m, r));
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(|e| e.to_string())?;
    let mut taken = vec![];
    let mut tip = String::from("Hahoe");
    for (shortcut, name, what) in [(m, mask, "가려서 붙여넣기"), (r, restore, "되돌려 복사")] {
        if on && shortcuts.register(shortcut).is_err() {
            taken.push(name);
        } else if on {
            // As the keys are named on this keyboard
            let name = if cfg!(target_os = "macos") { name.replace("Ctrl", "Control").replace("Alt", "Option") } else { name };
            tip += &format!("\n{what} {name}");
        }
    }
    let works = on && taken.len() < 2;
    show_state(&app, on, works, if works { tip } else { "Hahoe\n단축키 꺼짐".into() }).map_err(|e| e.to_string())?;
    Ok(taken)
}

/// On GNOME the user decides which keys the shortcuts have, when it asks and at any time in its settings
#[cfg(target_os = "linux")]
fn show_keys(app: &AppHandle, keys: &system::portal::Chosen) -> tauri::Result<()> {
    step(format_args!("keys {keys:?}"));
    let mut tip = String::from("Hahoe");
    for (name, what) in [("mask", "가려서 붙여넣기"), ("restore", "되돌려 복사")] {
        if let Some(keys) = keys.get(name) {
            tip += &format!("\n{what} {keys}");
        }
    }
    let works = !keys.is_empty();
    show_state(app, true, works, if works { tip } else { "Hahoe\n단축키 꺼짐".into() })?;
    app.emit_to("main", "keys", keys)
}

/// The tray tells whether the shortcuts are on: a tick in its menu, and a faded icon while none works
fn show_state(app: &AppHandle, on: bool, works: bool, tip: String) -> tauri::Result<()> {
    app.state::<CheckMenuItem<Wry>>().set_checked(on)?;
    let Some(tray) = app.tray_by_id("tray") else { return Ok(()) };
    let icon = app.default_window_icon().expect("the program has an icon");
    let mut pixels = icon.rgba().to_vec();
    if !works {
        pixels.chunks_exact_mut(4).for_each(|p| p[3] = (p[3] as u16 * 2 / 5) as u8);
    }
    tray.set_icon(Some(Image::new_owned(pixels, icon.width(), icon.height())))?;
    tray.set_tooltip(Some(tip))
}

/// Opens the menu of the installer in a terminal: it updates and removes the program. The program itself never asks
/// GitHub for anything; this runs the command from the README, once the user presses the button.
#[tauri::command(async)]
fn open_installer(app: AppHandle) -> Result<(), String> {
    system::open_installer(&app)
}

/// Links of the page open in the user's browser: only web addresses, never a file or a program
fn open_in_browser(url: &str) {
    if url.starts_with("https://") {
        system::open(url);
    }
}

/// The address of the page: http://tauri.localhost on Windows, tauri://localhost elsewhere
fn is_page(url: &Url) -> bool {
    matches!((url.scheme(), url.host_str()), ("http", Some("tauri.localhost")) | ("tauri", Some("localhost")))
}

fn build_windows(app: &AppHandle) -> tauri::Result<()> {
    let opened = AtomicBool::new(false);
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Hahoe")
        .inner_size(420.0, 700.0)
        // The names of the keys are longer on a Mac
        .min_inner_size(if cfg!(target_os = "macos") { 400.0 } else { 360.0 }, 520.0)
        // Files dropped on the panels are for the page
        .disable_drag_drop_handler()
        // Shown below, once it is where it was
        .visible(false)
        // macOS stops a page that cannot be seen, and the shortcuts need this one while only the tray is there
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        // Only the first load: a refresh would clear the mapping, and then no answer could be restored
        .on_navigation(move |url| is_page(url) && !opened.swap(true, Ordering::SeqCst))
        .on_new_window(|url, _| {
            open_in_browser(url.as_str());
            NewWindowResponse::Deny
        });
    // The header of the page is the title bar (apps/web/src/program-screen.ts), on a Mac with the system's own buttons on it
    #[cfg(not(target_os = "macos"))]
    let window = window.decorations(false);
    #[cfg(target_os = "macos")]
    let window = window.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(tauri::LogicalPosition::new(16.0, 24.0));
    let window = window.build()?;
    system::set_up(&window)?;
    // Closing only puts the window away: the shortcuts need the page
    window.clone().on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            place::keep(&window);
            let _ = window.hide();
            let _ = window.emit("hidden", ());
        }
        // Also before the computer shuts down, when nothing asks the window
        WindowEvent::Focused(false) => place::keep(&window),
        _ => {}
    });
    if !std::env::args().any(|a| a == sign_in::HIDDEN) {
        show(app);
    }

    let handle = app.clone();
    WebviewWindowBuilder::new(app, "notice", WebviewUrl::CustomProtocol("notice://localhost/".parse().expect("a fixed address")))
        .title("Hahoe 알림")
        .inner_size(NOTICE_WIDTH + 2.0 * ROOM, 68.0 + 2.0 * ROOM)
        // The page draws the round corners and the shadow
        .transparent(true)
        .shadow(false)
        .visible(false)
        // It is measured before it shows
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .focused(false)
        .focusable(false)
        .decorations(false)
        .always_on_top(true)
        // Also over a program that fills the screen, which has a space of its own on a Mac
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .on_navigation(move |url| {
            if url.path() == "/open" {
                show_last(&handle);
            }
            url.path() == "/"
        })
        .build()?;
    Ok(())
}

/// The user chose to end the program, and the page has not said yet whether it may
#[derive(Default)]
struct Asked(AtomicBool);

/// The page's answer to "quit": end it, or show the window, where the page asks the user
#[tauri::command]
fn quit(app: AppHandle, sure: bool) {
    if sure {
        return app.exit(0);
    }
    app.state::<Asked>().0.store(false, Ordering::SeqCst);
    show(&app);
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
        // As the icons beside it do on each system. Linux only knows the menu.
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } if !cfg!(target_os = "macos") => show(tray.app_handle()),
            _ => {}
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_last(app),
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
            // The page asks first when answers could no longer be restored. A page that does not answer cannot keep the
            // program open: asked again, it ends.
            "quit" => {
                if app.state::<Asked>().0.swap(true, Ordering::SeqCst) {
                    app.exit(0);
                } else {
                    let _ = app.emit_to("main", "quit", ());
                }
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}

/// For the installers (install.ps1 and install.sh): ends the program that runs, as the tray does
const QUIT: &str = "--quit";
/// And whether this file starts at all on this PC
const CHECK: &str = "--check";
/// And, for install.sh, starting at sign-in: --sign-in=on or --sign-in=off
const SIGN_IN: &str = "--sign-in=";

fn main() {
    if std::env::args().any(|a| a == CHECK) {
        return;
    }
    if let Some(on) = std::env::args().find_map(|a| a.strip_prefix(SIGN_IN).map(|on| on == "on")) {
        return sign_in::set(on).expect("starting at sign-in could not be changed");
    }
    #[cfg(target_os = "linux")]
    if system::wayland() {
        std::env::set_var("GDK_BACKEND", "x11");
    }
    tauri::Builder::default()
        // Opening it again shows the one that runs
        .plugin(tauri_plugin_single_instance::init(|app, args, _| if args.iter().any(|a| a == QUIT) { app.exit(0) } else { show(app) }))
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
        .register_uri_scheme_protocol("notice", |context, request| {
            let page = Response::builder().header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'");
            if request.uri().path() == "/font.woff2" {
                // The page's own font, under the name the build gave it
                let files = context.app_handle().asset_resolver();
                let name = files.iter().map(|(name, _)| name.into_owned()).find(|name| name.ends_with(".woff2"));
                let font = name.and_then(|name| files.get(name)).map(|file| file.bytes).unwrap_or_default();
                return page.header("Content-Type", "font/woff2").body(font).expect("a fixed response");
            }
            page.header("Content-Type", "text/html; charset=utf-8").body(include_bytes!("notice.html").to_vec()).expect("a fixed response")
        })
        .manage(Jobs::default())
        .manage(Lending::default())
        .manage(Shortcuts::default())
        .manage(Asked::default())
        .invoke_handler(tauri::generate_handler![heard, set_shortcuts, paste, copy, notice, starts_with_windows, open_installer, quit])
        .setup(|app| {
            // None was running
            if std::env::args().any(|a| a == QUIT) {
                app.handle().exit(0);
                return Ok(());
            }
            build_windows(app.handle())?;
            build_tray(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Hahoe could not start")
        .run(|_app, _event| {
            // Opened again while it runs: macOS does not start it once more, as the first plugin above expects
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show(_app);
            }
        });
}
