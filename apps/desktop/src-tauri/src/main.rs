//! Hahoe for Windows. The page of the web demo runs in the window and does the masking and restoring; this
//! side only has what a page cannot do: the tray, the two shortcuts, the clipboard and the paste.
//!
//! Mask (Ctrl+Alt+V): the text on the clipboard goes to the page, comes back masked and is pasted where the user is.
//! Restore (Ctrl+Alt+C): the answer on the clipboard is replaced by the restored one.

// No console window beside the program in a release build
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod clipboard;
mod keys;
mod place;
mod sign_in;

use std::{
    os::windows::process::CommandExt,
    process::Command,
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
    webview::NewWindowResponse,
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::{
        Foundation::HWND,
        UI::{
            Shell::ShellExecuteW,
            WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONWARNING, MB_SETFOREGROUND, MB_TOPMOST, MB_YESNO, SW_SHOWNORMAL},
        },
    },
};

/// What a shortcut asked the page for
#[derive(Clone, serde::Serialize)]
struct Job {
    id: u64,
    text: String,
    /// The HTML beside it, for an answer
    html: String,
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

/// Whether the screens are in English. Only the page knows, and says so when it starts.
static IN_ENGLISH: AtomicBool = AtomicBool::new(false);

/// What the program says by itself, in the language of the screens
fn say(korean: &'static str, english: &'static str) -> &'static str {
    if IN_ENGLISH.load(Ordering::SeqCst) { english } else { korean }
}

#[tauri::command]
fn speak_english(app: AppHandle) -> tauri::Result<()> {
    IN_ENGLISH.store(true, Ordering::SeqCst);
    // The page may be faster than the tray, which then finds the language set
    app.try_state::<Tray>().map_or(Ok(()), |tray| tray.name(&app))
}

/// Whether the page may open: at the start, and again when it asks for it
struct MayOpen(AtomicBool);

/// Opens the page again in another language. It asks only while the mapping is empty, as this clears it.
#[tauri::command]
fn reopen(app: AppHandle) -> tauri::Result<()> {
    // The page says when it is in English
    IN_ENGLISH.store(false, Ordering::SeqCst);
    app.try_state::<Tray>().map_or(Ok(()), |tray| tray.name(&app))?;
    app.state::<MayOpen>().0.store(true, Ordering::SeqCst);
    main_window(&app).reload()
}

fn main_window(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("the main window lives as long as the program")
}

fn owner(app: &AppHandle) -> HWND {
    main_window(app).hwnd().unwrap_or_default()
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
    let app = app.clone();
    // The program that has the clipboard may be slow to give it
    thread::spawn(move || {
        if keys::wait_until_released() {
            target.return_to();
        }
        // Pressed twice in a row: the first paste gives the clipboard back before it is read again
        let lending = app.state::<Lending>();
        let (text, html) = {
            let _done = lending.0.lock().unwrap();
            // Before the text: a copy made in between is then seen as newer, not as the one that was read
            app.state::<Jobs>().read.store(clipboard::sequence(), Ordering::SeqCst);
            let text = clipboard::read_text(owner(&app));
            // Only an answer needs it: a link may hide a placeholder
            let html = if event == "restore" { clipboard::read_html(owner(&app)) } else { String::new() };
            (text, html)
        };
        let _ = app.emit_to("main", event, Job { id, busy: text.is_err(), text: text.unwrap_or_default(), html });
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
}

/// The page stands still or is gone, and with it every shortcut. A box of Windows says so: the notices are pages too.
/// Without it a user who sees nothing happen may press Ctrl+V, which pastes the original.
fn offer_restart(app: &AppHandle) {
    static OPEN: AtomicBool = AtomicBool::new(false);
    if OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    let answer = unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(say(
                "Hahoe가 응답하지 않아 아무것도 붙여넣거나 복사하지 않았습니다.\n지금 Ctrl+V를 누르면 원문이 그대로 붙습니다.\n\nHahoe를 다시 켤까요? 대응표는 지워집니다.",
                "Hahoe is not responding, so nothing was pasted or copied.\nIf you press Ctrl+V now, the original text is pasted unmasked.\n\nRestart Hahoe? This clears the mapping.",
            )),
            w!("Hahoe"),
            MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND | MB_TOPMOST,
        )
    };
    OPEN.store(false, Ordering::SeqCst);
    if answer == IDYES {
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
        if let Err(why) = lend(&app, id, &text, &tell) {
            let _ = tell.send(Err(why));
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
    if !keys::wait_until_released() {
        return Err("keys");
    }
    check(target.is_here())?;
    let lending = app.state::<Lending>();
    let _until_given_back = lending.0.lock().unwrap();
    let owner = owner(app);
    let (before, ours, read) = clipboard::lend_text(owner, text).ok_or("clipboard")?;
    // The last look, right before the keys: they go to whatever window is in front
    if let Err(why) = check(target.is_here()) {
        clipboard::give_back(owner, &before, ours);
        return Err(why);
    }
    // Windows keeps the keys from a program that runs as administrator, and does not always say so. Either way the
    // text is not read, and the user can paste it. Not when they copied something else since: that would be pasted, unmasked.
    let unread = || if clipboard::sequence() == ours { "unread" } else { "taken" };
    if !keys::press_paste() {
        return Err(unread());
    }
    // Not read: the program stands still, or has nowhere to put a text. The masked text stays on the clipboard, since
    // the original would be pasted if it reads it after all.
    let reader = read.recv_timeout(Duration::from_secs(3)).map_err(|_| unread())?;
    let _ = tell.send(Ok(()));
    // Some programs read it twice. When it was another program that read it, such as a clipboard manager, it is not
    // known when the one in front does: it gets more time, and must at least answer.
    let theirs = reader == target.process();
    if theirs || target.answers() {
        // Over at once when the user copies something else: the next shortcut waits for this
        let until = Instant::now() + Duration::from_millis(if theirs { 1000 } else { 4000 });
        while Instant::now() < until && clipboard::sequence() == ours {
            thread::sleep(Duration::from_millis(50));
        }
        clipboard::give_back(owner, &before, ours);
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
    /// The sign (notice.html): mask, restore, info, busy, warn or fail
    kind: String,
    dark: bool,
}

const NOTICE_WIDTH: f64 = 356.0;
/// Around the notice, for its shadow: the window itself cannot be seen (the padding in notice.html)
const ROOM: f64 = 16.0;

/// How long a note stays, if no other takes its place. The page always says what came of its work, which takes as long as
/// a model takes to download the first time.
fn stays(kind: &str) -> Duration {
    Duration::from_secs(match kind {
        "busy" => 120,
        "warn" | "fail" => 6,
        _ => 3,
    })
}

/// Shows a note without taking the focus. A press on it opens the window.
#[tauri::command(async)]
fn notice(app: AppHandle, jobs: State<Jobs>, note: Note) -> Result<(), String> {
    let n = jobs.notices.fetch_add(1, Ordering::SeqCst) + 1;
    let window = app.get_webview_window("notice").ok_or("no notice window")?;
    let say = format!(
        "((n) => {{ document.documentElement.lang = '{}'; const b = document.body; b.dataset.kind = n.kind; b.toggleAttribute('data-dark', n.dark); title.textContent = n.title; detail.textContent = n.detail; return card.offsetHeight; }})({})",
        say("ko", "en"),
        serde_json::to_string(&note).map_err(|e| e.to_string())?
    );
    let (tell, height) = mpsc::channel();
    window.eval_with_callback(say, move |height| drop(tell.send(height))).map_err(|e| e.to_string())?;
    let height = height.recv_timeout(Duration::from_millis(500)).ok().and_then(|h| h.parse().ok()).unwrap_or(68.0);

    let screen = keys::front_middle().and_then(|(x, y)| app.monitor_from_point(x, y).ok().flatten()).or(app.primary_monitor().ok().flatten());
    if let Some(screen) = screen {
        let (area, scale) = (screen.work_area(), screen.scale_factor());
        let (w, h) = (((NOTICE_WIDTH + 2.0 * ROOM) * scale) as i32, ((height + 2.0 * ROOM) * scale).ceil() as i32);
        let _ = window.set_position(PhysicalPosition::new(area.position.x + area.size.width as i32 - w, area.position.y + area.size.height as i32 - h));
        let _ = window.set_size(PhysicalSize::new(w, h));
    }
    window.show().map_err(|e| e.to_string())?;
    // It springs up once it can be seen; one that takes the place of another only changes its words
    window.eval("document.body.dataset.in = ''").map_err(|e| e.to_string())?;
    // On a thread of its own: the commands share as many threads as there are processors, and the paste must not wait for this
    thread::spawn(move || {
        let jobs = app.state::<Jobs>();
        let newest = || jobs.notices.load(Ordering::SeqCst) == n;
        let until = Instant::now() + stays(&note.kind);
        while newest() && Instant::now() < until {
            thread::sleep(Duration::from_millis(50));
        }
        if newest() {
            let _ = window.eval("delete document.body.dataset.in");
            // As long as it takes to go down (notice.html), unless a newer one brings it up again
            thread::sleep(Duration::from_millis(250));
        }
        if newest() {
            let _ = window.hide();
        }
    });
    Ok(())
}

/// Whether Hahoe starts with Windows. Given a value, sets it first.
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
    // Set before they are registered, and not held meanwhile: that waits for the main thread, which reads it on a press
    *now.0.lock().unwrap() = Some((m, r));
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(|e| e.to_string())?;
    let mut taken = vec![];
    let mut tip = String::from("Hahoe");
    for (shortcut, name, what) in [(m, mask, say("가려서 붙여넣기", "Masked paste")), (r, restore, say("되돌려 복사", "Restored copy"))] {
        if on && shortcuts.register(shortcut).is_err() {
            taken.push(name);
        } else if on {
            tip += &format!("\n{what} {name}");
        }
    }
    let works = on && taken.len() < 2;
    show_state(&app, on, works, if works { tip } else { say("Hahoe\n단축키 꺼짐", "Hahoe\nShortcuts off").into() }).map_err(|e| e.to_string())?;
    Ok(taken)
}

/// The tray tells whether the shortcuts are on: a tick in its menu, and a faded icon while none works
fn show_state(app: &AppHandle, on: bool, works: bool, tip: String) -> tauri::Result<()> {
    app.state::<Tray>().on.set_checked(on)?;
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
/// GitHub for anything; this runs the command from the README, once the user presses the button, in the language of the screens.
#[tauri::command(async)]
fn open_installer() -> Result<(), String> {
    const CREATE_NEW_CONSOLE: u32 = 0x10;
    let menu = format!(
        "try {{ & ([scriptblock]::Create((irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1))) -Language {} }} \
        catch {{ Write-Host '{}'; Write-Host $_.Exception.Message }} \
        $null = Read-Host '{}'",
        say("ko", "en"),
        say("설치 메뉴를 열지 못했습니다. 인터넷 연결을 확인해 주세요.", "The installer menu could not be opened. Check your internet connection."),
        say("Enter를 누르면 창을 닫습니다", "Press Enter to close this window"),
    );
    let windows = std::env::var("SystemRoot").map_err(|e| e.to_string())?;
    Command::new(format!(r"{windows}\System32\WindowsPowerShell\v1.0\powershell.exe"))
        .args(["-NoProfile", "-Command", &menu])
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn()
        .map(drop)
        .map_err(|e| e.to_string())
}

/// Links of the page open in the user's browser: only web addresses, never a file or a program
fn open_in_browser(url: &str) {
    if url.starts_with("https://") {
        unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
    }
}

fn build_windows(app: &AppHandle) -> tauri::Result<()> {
    let handle = app.clone();
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Hahoe")
        .inner_size(420.0, 700.0)
        .min_inner_size(360.0, 520.0)
        // The header of the page is the title bar (apps/web/src/program-screen.ts)
        .decorations(false)
        // Files dropped on the panels are for the page
        .disable_drag_drop_handler()
        // Shown below, once it is where it was
        .visible(false)
        // Not a refresh by the user: it would clear the mapping, and then no answer could be restored
        .on_navigation(move |url| url.host_str() == Some("tauri.localhost") && handle.state::<MayOpen>().0.swap(false, Ordering::SeqCst))
        .on_new_window(|url, _| {
            open_in_browser(url.as_str());
            NewWindowResponse::Deny
        })
        .build()?;
    clipboard::hand_over(window.hwnd()?);
    // Closing only puts the window away: the shortcuts need the page
    window.clone().on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            place::keep(&window);
            let _ = window.hide();
            let _ = window.emit("hidden", ());
        }
        // Also before Windows shuts down, when nothing asks the window
        WindowEvent::Focused(false) => place::keep(&window),
        _ => {}
    });
    if !std::env::args().any(|a| a == sign_in::HIDDEN) {
        show(app);
    }

    let handle = app.clone();
    WebviewWindowBuilder::new(app, "notice", WebviewUrl::CustomProtocol("notice://localhost/".parse().expect("a fixed address")))
        .title("Hahoe")
        .inner_size(NOTICE_WIDTH + 2.0 * ROOM, 68.0 + 2.0 * ROOM)
        // The page draws the round corners and the shadow
        .transparent(true)
        .shadow(false)
        .visible(false)
        .focused(false)
        .focusable(false)
        .decorations(false)
        .always_on_top(true)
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

/// The items of the tray's menu
struct Tray {
    open: MenuItem<Wry>,
    on: CheckMenuItem<Wry>,
    reset: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

impl Tray {
    /// Gives them and the window of the notices their names, in the language of the screens
    fn name(&self, app: &AppHandle) -> tauri::Result<()> {
        self.open.set_text(say("대응표 보기", "Show the mapping"))?;
        self.on.set_text(say("단축키 켜기", "Turn on shortcuts"))?;
        self.reset.set_text(say("새로 시작", "Start over"))?;
        self.quit.set_text(say("끝내기", "Quit"))?;
        app.get_webview_window("notice").map_or(Ok(()), |window| window.set_title(say("Hahoe 알림", "Hahoe notice")))
    }
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id| MenuItem::with_id(app, id, "", true, None::<&str>);
    let tray = Tray { open: item("open")?, on: CheckMenuItem::with_id(app, "on", "", true, true, None::<&str>)?, reset: item("reset")?, quit: item("quit")? };
    let line = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&tray.open, &tray.on, &tray.reset, &line, &tray.quit])?;
    app.manage(tray);
    // After it is there to be found, so that a page that speaks up meanwhile is not missed
    app.state::<Tray>().name(app)?;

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
            "open" => show_last(app),
            // The page has the switch too, and knows the shortcuts
            "on" => {
                let on = app.state::<Tray>().on.is_checked().unwrap_or(true);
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

/// For the installer (install.ps1): ends the program that runs, as the tray does
const QUIT: &str = "--quit";
/// And whether this file starts at all on this PC
const CHECK: &str = "--check";

fn main() {
    if std::env::args().any(|a| a == CHECK) {
        return;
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
        .manage(MayOpen(AtomicBool::new(true)))
        .manage(Jobs::default())
        .manage(Lending::default())
        .manage(Shortcuts::default())
        .manage(Asked::default())
        .invoke_handler(tauri::generate_handler![speak_english, reopen, heard, set_shortcuts, paste, copy, notice, starts_with_windows, open_installer, quit])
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
        .run(tauri::generate_context!())
        .expect("Hahoe could not start");
}
