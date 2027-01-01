//! The clipboard: read its text, put text on it that Windows neither lists in its history nor syncs, and
//! give back what was there before.

use std::{
    sync::{
        mpsc::{channel, Receiver, Sender},
        Mutex,
    },
    thread,
    time::Duration,
};
use windows::{
    core::{w, PCWSTR},
    Win32::{
        Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM},
        System::{
            DataExchange::{
                CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData, GetClipboardFormatNameW,
                GetClipboardSequenceNumber, GetOpenClipboardWindow, IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
            },
            Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE},
        },
        UI::{
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::{GetWindowThreadProcessId, WM_RENDERFORMAT},
        },
    },
};

const CF_UNICODETEXT: u32 = 13;
/// More than this is not worth holding twice: the formats past it are left out
const MOST_KEPT: usize = 64 << 20;

/// The clipboard, open until this is dropped
struct Open;

impl Open {
    /// Another program may hold the clipboard for a moment
    fn new(owner: HWND) -> Option<Self> {
        for _ in 0..20 {
            if unsafe { OpenClipboard(Some(owner)) }.is_ok() {
                return Some(Self);
            }
            thread::sleep(Duration::from_millis(15));
        }
        None
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}

/// What was on the clipboard, by format
pub struct Snapshot(Vec<(u32, Vec<u8>)>);

/// Changes with every change of the clipboard, by any program
pub fn sequence() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

/// Another program holds the clipboard
#[derive(Debug, PartialEq)]
pub struct Busy;

/// The text on the clipboard, empty when there is none
pub fn read_text(owner: HWND) -> Result<String, Busy> {
    let _open = Open::new(owner).ok_or(Busy)?;
    let bytes = get(CF_UNICODETEXT).unwrap_or_default();
    let units: Vec<u16> = bytes.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).take_while(|&u| u != 0).collect();
    Ok(String::from_utf16_lossy(&units))
}

/// The HTML on the clipboard, with the lines Windows puts above it, empty when there is none
pub fn read_html(owner: HWND) -> String {
    let Some(_open) = Open::new(owner) else { return String::new() };
    let bytes = get(unsafe { RegisterClipboardFormatW(w!("HTML Format")) }).unwrap_or_default();
    String::from_utf8_lossy(&bytes).trim_end_matches('\0').to_owned()
}

/// Why nothing was put on the clipboard
#[derive(Debug, PartialEq)]
pub enum Refused {
    /// Another program holds it, or it would not take the text
    Busy,
    /// Something else was copied since
    Newer,
}

/// Puts text on the clipboard, with `since` only when nothing was copied after that sequence number.
/// Returns what was there and the new sequence number.
pub fn replace_text(owner: HWND, text: &str, since: Option<u32>) -> Result<(Snapshot, u32), Refused> {
    replace(owner, since, || put(CF_UNICODETEXT, &units(text)))
}

/// Puts text on the clipboard that is only handed over once a program asks for it. The receiver tells the process
/// that asked, 0 when that is not known.
/// So it is known when a paste has been read, and the clipboard is not given back too early: the program would then
/// paste the original. The owner is a window that `hand_over` looks after.
pub fn lend_text(owner: HWND, text: &str) -> Option<(Snapshot, u32, Receiver<u32>)> {
    let (tell, read) = channel();
    let (before, ours) = replace(owner, None, || {
        *LENT.lock().unwrap() = Some((units(text), tell));
        // Without data: Windows asks the owner for it with WM_RENDERFORMAT. Its answer is no handle, which reads as an error
        let _ = unsafe { SetClipboardData(CF_UNICODETEXT, None) };
        unsafe { IsClipboardFormatAvailable(CF_UNICODETEXT) }.is_ok()
    })
    .ok()?;
    Some((before, ours, read))
}

static LENT: Mutex<Option<(Vec<u8>, Sender<u32>)>> = Mutex::new(None);

/// Lets a window hand over the text that was lent. Call it on the thread of the window.
pub fn hand_over(window: HWND) -> bool {
    unsafe extern "system" fn answer(window: HWND, message: u32, format: WPARAM, l: LPARAM, _: usize, _: usize) -> LRESULT {
        if message == WM_RENDERFORMAT && format.0 as u32 == CF_UNICODETEXT {
            // The program that asks holds the clipboard open
            if let Some((text, tell)) = LENT.lock().unwrap().take() {
                put(CF_UNICODETEXT, &text);
                let mut process = 0;
                if let Ok(reader) = unsafe { GetOpenClipboardWindow() } {
                    unsafe { GetWindowThreadProcessId(reader, Some(&mut process)) };
                }
                let _ = tell.send(process);
            }
            return LRESULT(0);
        }
        unsafe { DefSubclassProc(window, message, format, l) }
    }
    unsafe { SetWindowSubclass(window, Some(answer), 1, 0) }.as_bool()
}

fn units(text: &str) -> Vec<u8> {
    text.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect()
}

fn replace(owner: HWND, since: Option<u32>, put_text: impl FnOnce() -> bool) -> Result<(Snapshot, u32), Refused> {
    let open = Open::new(owner).ok_or(Refused::Busy)?;
    // While it is open no program can copy, so nothing slips in after this look
    if since.is_some_and(|since| since != sequence()) {
        return Err(Refused::Newer);
    }
    let before = snapshot();
    unsafe { EmptyClipboard() }.map_err(|_| Refused::Busy)?;
    if !put_text() {
        fill(&before);
        return Err(Refused::Busy);
    }
    keep_private();
    drop(open);
    Ok((before, sequence()))
}

/// Gives the clipboard back, unless something else was copied since `ours`
pub fn give_back(owner: HWND, before: &Snapshot, ours: u32) {
    let Some(_open) = Open::new(owner) else { return };
    if sequence() != ours || unsafe { EmptyClipboard() }.is_err() {
        return;
    }
    fill(before);
    // It was listed when it was copied; it is not a new copy
    keep_private();
}

fn fill(before: &Snapshot) {
    for (format, bytes) in &before.0 {
        put(*format, bytes);
    }
}

/// Asks clipboard managers, the history (Win+V) and the sync between devices to leave this one out
fn keep_private() {
    for name in [
        w!("ExcludeClipboardContentFromMonitorProcessing"),
        w!("CanIncludeInClipboardHistory"),
        w!("CanUploadToCloudClipboard"),
    ] {
        put(unsafe { RegisterClipboardFormatW(PCWSTR(name.0)) }, &0u32.to_le_bytes());
    }
}

fn snapshot() -> Snapshot {
    let mut kept = Vec::new();
    let mut total = 0;
    let mut format = 0;
    loop {
        format = unsafe { EnumClipboardFormats(format) };
        if format == 0 {
            return Snapshot(kept);
        }
        if !is_memory(format) {
            continue;
        }
        if let Some(bytes) = get(format) {
            // Only this one is left out: the text may come after a big picture
            if total + bytes.len() > MOST_KEPT {
                continue;
            }
            total += bytes.len();
            kept.push((format, bytes));
        }
    }
}

/// Whether a format is a block of memory that can be copied. Windows makes the bitmap handles again from
/// the image data beside them, and the OLE ones only mean something to the program that put them there.
fn is_memory(format: u32) -> bool {
    match format {
        2 | 3 | 9 | 14 | 0x80..=0x8E | 0x200..=0x3FF => false,
        0xC000.. => {
            let mut name = [0u16; 64];
            let n = unsafe { GetClipboardFormatNameW(format, &mut name) } as usize;
            !matches!(String::from_utf16_lossy(&name[..n]).as_str(), "DataObject" | "Ole Private Data")
        }
        _ => true,
    }
}

fn get(format: u32) -> Option<Vec<u8>> {
    unsafe {
        let block = HGLOBAL(GetClipboardData(format).ok()?.0);
        let size = GlobalSize(block);
        let at = GlobalLock(block);
        if at.is_null() {
            return None;
        }
        let bytes = std::slice::from_raw_parts(at as *const u8, size).to_vec();
        let _ = GlobalUnlock(block);
        Some(bytes)
    }
}

fn put(format: u32, bytes: &[u8]) -> bool {
    unsafe {
        let Ok(block) = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1)) else { return false };
        let at = GlobalLock(block);
        if at.is_null() {
            let _ = GlobalFree(Some(block));
            return false;
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), at as *mut u8, bytes.len());
        let _ = GlobalUnlock(block);
        // From here on the block belongs to Windows
        let done = SetClipboardData(format, Some(HANDLE(block.0))).is_ok();
        if !done {
            let _ = GlobalFree(Some(block));
        }
        done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::{
        System::StationsAndDesktops::{CreateDesktopW, CreateWindowStationW, SetProcessWindowStation, SetThreadDesktop, DESKTOP_CONTROL_FLAGS},
        UI::WindowsAndMessaging::{CreateWindowExW, DispatchMessageW, GetMessageW, HWND_MESSAGE, MSG, WINDOW_STYLE},
    };

    /// A window station has a clipboard of its own, so the test never touches the one in use. Windows may hand
    /// out the station of an earlier run, with what that run left on it.
    fn own_clipboard() {
        unsafe {
            const ALL_ACCESS: u32 = 0x37F;
            let station = CreateWindowStationW(PCWSTR::null(), 0, ALL_ACCESS, None).unwrap();
            SetProcessWindowStation(station).unwrap();
            let _open = Open::new(HWND::default()).unwrap();
            EmptyClipboard().unwrap();
        }
    }

    fn has(name: PCWSTR) -> bool {
        let _open = Open::new(HWND::default()).unwrap();
        get(unsafe { RegisterClipboardFormatW(name) }).is_some()
    }

    #[test]
    fn lends_the_clipboard_and_gives_it_back() {
        own_clipboard();
        let me = HWND::default();
        assert_eq!(read_text(me).as_deref(), Ok(""));

        // A copy with a format of its own beside the text, as a browser makes
        let html = unsafe { RegisterClipboardFormatW(w!("HTML Format")) };
        {
            let _open = Open::new(me).unwrap();
            unsafe { EmptyClipboard() }.unwrap();
            let text: Vec<u8> = "김하늘 😀\0".encode_utf16().flat_map(u16::to_le_bytes).collect();
            assert!(put(CF_UNICODETEXT, &text));
            assert!(put(html, "<b>김하늘</b>".as_bytes()));
        }
        assert_eq!(read_text(me).as_deref(), Ok("김하늘 😀"));
        assert_eq!(read_html(me), "<b>김하늘</b>");

        let (before, ours) = replace_text(me, "[이름1] 😀", None).unwrap();
        assert_eq!(read_text(me).as_deref(), Ok("[이름1] 😀"));
        assert!(has(w!("ExcludeClipboardContentFromMonitorProcessing")));
        assert!(has(w!("CanIncludeInClipboardHistory")));
        assert!(!has(w!("HTML Format")), "the original must not stay beside the masked text");

        give_back(me, &before, ours);
        assert_eq!(read_text(me).as_deref(), Ok("김하늘 😀"));
        {
            let _open = Open::new(me).unwrap();
            assert!(get(html).unwrap().starts_with("<b>김하늘</b>".as_bytes()));
        }

        // Something the user copied meanwhile stays
        let read = sequence();
        let (before, ours) = replace_text(me, "[이름1]", Some(read)).unwrap();
        replace_text(me, "새로 복사한 글", None).unwrap();
        assert_eq!(replace_text(me, "되돌린 답변", Some(read)).err(), Some(Refused::Newer));
        give_back(me, &before, ours);
        assert_eq!(read_text(me).as_deref(), Ok("새로 복사한 글"));

        // A format too big to keep does not take the ones after it along
        {
            let _open = Open::new(me).unwrap();
            unsafe { EmptyClipboard() }.unwrap();
            assert!(put(html, &vec![b' '; MOST_KEPT + 1]));
            assert!(put(CF_UNICODETEXT, &units("큰 그림 뒤의 글")));
        }
        let (before, ours) = replace_text(me, "[이름1]", None).unwrap();
        give_back(me, &before, ours);
        assert_eq!(read_text(me).as_deref(), Ok("큰 그림 뒤의 글"));
        assert!(!has(w!("HTML Format")));
        replace_text(me, "새로 복사한 글", None).unwrap();

        // Lent text is handed over when it is read, and that is known
        let owner = window_of_its_own();
        let (before, ours, read) = lend_text(owner, "[이름2]").unwrap();
        assert!(read.recv_timeout(Duration::from_millis(100)).is_err(), "nobody has read it yet");
        assert_eq!(read_text(me).as_deref(), Ok("[이름2]"));
        assert!(read.recv_timeout(Duration::from_secs(1)).is_ok());
        assert_eq!(read_text(me).as_deref(), Ok("[이름2]"), "some programs read it twice");
        give_back(owner, &before, ours);
        assert_eq!(read_text(me).as_deref(), Ok("새로 복사한 글"));
    }

    /// A window on the station of the test, with a thread that answers for it
    fn window_of_its_own() -> HWND {
        let (tell, window) = channel();
        thread::spawn(move || unsafe {
            const ALL_ACCESS: u32 = 0x1FF;
            let desktop = CreateDesktopW(w!("test"), None, None, DESKTOP_CONTROL_FLAGS(0), ALL_ACCESS, None).unwrap();
            SetThreadDesktop(desktop).unwrap();
            let window = CreateWindowExW(Default::default(), w!("STATIC"), None, WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None).unwrap();
            assert!(hand_over(window));
            tell.send(window.0 as isize).unwrap();
            let mut message = MSG::default();
            while GetMessageW(&mut message, None, 0, 0).as_bool() {
                DispatchMessageW(&message);
            }
        });
        HWND(window.recv().unwrap() as _)
    }
}
